import {
  DEVELOP_VERSION,
  NPM_PACKAGE_NAME,
  toNpmVersion,
  VERSION_PATTERN,
} from "../../src/cli/versions.ts";
import { isRecord } from "../../src/shared/narrow.logic.ts";
import {
  type TimeoutLimit,
  withAbort,
} from "../../src/shared/timeout.logic.ts";
import type { Logger } from "./log.ts";
import { responseLimit } from "./settings.ts";

/** `mdmark.version` の既定で、registry の `dist-tags.latest` を使用する値 */
export const LATEST = "latest";

/** テストで差し替えないときの registry のパッケージの取得先 */
export const REGISTRY_URL = `https://registry.npmjs.org/${NPM_PACKAGE_NAME}`;

/** dist-tags の値として使用する npm の完全なバージョン（配布物の URL に入れてよい文字のみ） */
export const NPM_VERSION_PATTERN = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** registry の短いメタデータを求める `Accept` */
const ABBREVIATED_METADATA = "application/vnd.npm.install-v1+json";

/** 取得する dist-tag の名前 */
const DIST_TAG_NAMES = ["latest", "develop"] as const;

/** 取得した dist-tags（合う値のみを持つ） */
export type DistTags = { latest?: string; develop?: string };

/** 読み込むバージョンの決まり方 */
export type VersionDecision =
  | { kind: "decided"; version: string; lastVersion?: string }
  | { kind: "undecidable" };

/** registry から `latest`・`develop` の dist-tags を取る関数。取れなければ `undefined` */
export type FetchDistTags = () => Promise<DistTags | undefined>;

/** dist-tags から `latest`・`develop` のうち `NPM_VERSION_PATTERN` に合う値のみを取り出す */
const pickDistTags = ({
  distTags,
  log,
}: {
  distTags: Record<string, unknown>;
  log: Logger;
}): DistTags => {
  const result: DistTags = {};
  for (const name of DIST_TAG_NAMES) {
    const value = distTags[name];
    if (value === undefined) {
      continue;
    }
    if (typeof value === "string" && NPM_VERSION_PATTERN.test(value)) {
      result[name] = value;
    } else {
      log.warn("registry の dist-tag の値が不正", name, JSON.stringify(value));
    }
  }
  return result;
};

/** registry から dist-tags を 1 回取得し、`latest`・`develop` のうち `NPM_VERSION_PATTERN` に合う値を返却する。取れなければ例外を投げず `undefined` */
export const fetchDistTags = async ({
  url,
  limit,
  log,
  fetch: fetchOption,
}: {
  /** registry のパッケージの URL */
  url: string;
  /** 応答の本文を読み終えるまでの待ちの上限 */
  limit: TimeoutLimit;
  /** 要求に使用する `fetch` */
  fetch: typeof fetch;
  /** ログの出力先 */
  log: Logger;
}): Promise<DistTags | undefined> => {
  let response: Response;
  let body: unknown;
  try {
    ({ response, body } = await withAbort({
      limit,
      run: async (signal) => {
        const received = await fetchOption(url, {
          headers: { Accept: ABBREVIATED_METADATA },
          signal,
        });
        const json: unknown = received.ok ? await received.json() : undefined;
        return { response: received, body: json };
      },
    }));
  } catch (error) {
    const reason = error instanceof Error ? error : new Error(String(error));
    log.warn(
      "registry の dist-tags を取れない",
      url,
      reason.name,
      reason.message,
    );
    return undefined;
  }
  const distTags = isRecord(body) ? body["dist-tags"] : undefined;
  if (!response.ok || !isRecord(distTags)) {
    log.warn("registry の dist-tags を取れない", url, response.status);
    return undefined;
  }
  return pickDistTags({ distTags, log });
};

/** registry の応答を待つ上限を決める。`latest` で前回のバージョンがあれば代用できるため `versionCheckSec`、それ以外は `responseSec` */
export const registryLimit = ({
  setting,
  lastVersion,
  timeouts,
}: {
  /** `mdmark.version` の値 */
  setting: string;
  /** 前回のバージョン */
  lastVersion: string | undefined;
  /** `mdmark.timeouts` の値 */
  timeouts: { responseSec: number; versionCheckSec: number };
}): TimeoutLimit =>
  setting === LATEST && lastVersion !== undefined
    ? {
        sec: timeouts.versionCheckSec,
        key: "設定 mdmark.timeouts.versionCheckSec",
      }
    : responseLimit(timeouts);

/** `mdmark.version` が `latest` なら `dist-tags.latest` を、取れなければ前回のバージョンを、`develop` なら `dist-tags.develop` を、`v{X}.{Y}.{Z}` なら記載した値を npm のバージョンにして使用する */
export const decideVersion = async ({
  setting,
  lastVersion,
  fetchDistTags: fetchDistTagsOption,
  log,
}: {
  /** `mdmark.version` の値 */
  setting: string;
  /** `globalState` の `mdmark.lastVersion`（`v{X}.{Y}.{Z}`） */
  lastVersion: string | undefined;
  /** dist-tags を取る関数 */
  fetchDistTags: FetchDistTags;
  /** ログの出力先 */
  log: Logger;
}): Promise<VersionDecision> => {
  if (VERSION_PATTERN.test(setting)) {
    return { kind: "decided", version: toNpmVersion(setting) };
  }
  const distTags = await fetchDistTagsOption();
  if (setting === DEVELOP_VERSION) {
    if (distTags?.develop !== undefined) {
      return { kind: "decided", version: distTags.develop };
    }
    log.warn("develop のバージョンを決められない");
    return { kind: "undecidable" };
  }
  if (distTags?.latest !== undefined) {
    return {
      kind: "decided",
      version: distTags.latest,
      lastVersion: `v${distTags.latest}`,
    };
  }
  if (lastVersion !== undefined) {
    log.info("前回のバージョンで描く", lastVersion);
    return { kind: "decided", version: toNpmVersion(lastVersion) };
  }
  log.warn("読み込むバージョンを決められない");
  return { kind: "undecidable" };
};
