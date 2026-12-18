import { copyFileSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  compareVersions,
  isDevelopBuild,
  parseVersion,
  releaseVersionOf,
  VERSION_PATTERN,
} from "../src/cli/versions.ts";
import { isRecord } from "../src/shared/narrow.logic.ts";

/** 公開するパッケージ名 */
export const NPM_PACKAGE_NAME = "@shuhei_nishikawa/mdmark";

/** 使用する dist-tag */
export const DIST_TAGS = {
  latest: "latest",
  previous: "previous",
  develop: "develop",
} as const;

/** 公開用の `package.json` の `repository` */
const REPOSITORY = {
  type: "git",
  url: "git+https://github.com/shuhei1101/mdmark.git",
} as const;

/** registry の短いメタデータを求める `Accept` */
const ABBREVIATED_METADATA = "application/vnd.npm.install-v1+json";

/** `{X.Y.Z}` の構造（プレリリースを持たない） */
const PLAIN_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

/** semver のプレリリースを持つバージョン（各識別子は英数字と `-`、数のみの識別子は先頭が 0 でない） */
const PRERELEASE_VERSION_PATTERN =
  /^\d+\.\d+\.\d+-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*$/;

/** develop のビルドの `+develop.` の後ろの短縮 SHA を取り出す */
const DEVELOP_SHA_PATTERN = /\+develop\.([0-9a-f]+)$/;

/** `--mdmark-version` の宣言 */
const CSS_VERSION_PATTERN = /--mdmark-version:"([^"]+)"/;

/** registry から JSON を取得する関数 */
export type FetchJson = (request: {
  url: string;
  headers: Record<string, string>;
}) => Promise<{ status: number; body: unknown }>;

/** 公開先の種類 */
type TestRegistry = "none" | "accept" | "reject";

/** 配布物の `--mdmark-version` の値を npm のバージョンにする */
export const toNpmVersion = (cssVersion: string): string => {
  if (VERSION_PATTERN.test(cssVersion)) {
    return cssVersion.slice(1);
  }
  if (isDevelopBuild(cssVersion)) {
    const sha = DEVELOP_SHA_PATTERN.exec(cssVersion)?.[1];
    const npmVersion = `${releaseVersionOf(cssVersion).slice(1)}-develop.g${sha ?? ""}`;
    if (!sha || !PRERELEASE_VERSION_PATTERN.test(npmVersion)) {
      throw new Error(`npm のバージョンにできません: ${cssVersion}`);
    }
    return npmVersion;
  }
  throw new Error(`配布物のバージョンの書式が違います: ${cssVersion}`);
};

/** 配布物の `index.css` から `--mdmark-version` の値を返却する */
export const readDistVersion = (distDir: string): string => {
  const css = readFileSync(join(distDir, "index.css"), "utf8");
  const version = CSS_VERSION_PATTERN.exec(css)?.[1];
  if (version === undefined) {
    throw new Error(
      `${join(distDir, "index.css")} に --mdmark-version がありません`,
    );
  }
  return version;
};

/** 公開先とタグの組み合わせを検証する */
export const checkPublishTarget = ({
  testRegistry,
  tag,
  version,
}: {
  testRegistry: TestRegistry;
  tag: string;
  version: string;
}): { ok: true } | { ok: false; message: string } => {
  if (!PLAIN_VERSION_PATTERN.test(version)) {
    return {
      ok: false,
      message: `公開するバージョンが {X.Y.Z} ではありません（タグ ${tag}・バージョン ${version}）`,
    };
  }
  if (
    testRegistry === "none" &&
    (!VERSION_PATTERN.test(tag) || tag !== `v${version}`)
  ) {
    return {
      ok: false,
      message: `本物の npm へは v{X.Y.Z} のタグのみ、そのバージョンで公開します（タグ ${tag}・バージョン ${version}）`,
    };
  }
  return { ok: true };
};

/** 公開先の registry に公開済みのバージョンを返却する（パッケージが無ければ空） */
export const fetchPublishedVersions = async ({
  registry,
  fetchJson,
}: {
  registry: string;
  fetchJson: FetchJson;
}): Promise<string[]> => {
  const url = `${registry.replace(/\/+$/, "")}/${NPM_PACKAGE_NAME}`;
  const { status, body } = await fetchJson({
    url,
    headers: { Accept: ABBREVIATED_METADATA },
  });
  if (status === 404) {
    return [];
  }
  if (status !== 200) {
    throw new Error(`${url} が ${String(status)} を返却しました`);
  }
  const versions = isRecord(body) ? body["versions"] : undefined;
  if (!isRecord(versions)) {
    throw new Error(`${url} の応答に versions がありません`);
  }
  return Object.keys(versions);
};

/** タグの公開に付ける dist-tag を決める */
export const pickReleaseDistTag = ({
  version,
  publishedVersions,
}: {
  version: string;
  publishedVersions: readonly string[];
}): "latest" | "previous" => {
  const releases = publishedVersions
    .map((published) => `v${published}`)
    .filter((published) => parseVersion(published) !== undefined);
  const isLargest = releases.every(
    (published) => compareVersions({ a: `v${version}`, b: published }) === 1,
  );
  return isLargest ? DIST_TAGS.latest : DIST_TAGS.previous;
};

/** 公開用のパッケージを `outDir` に作る */
export const writePublishPackage = ({
  distDir,
  licensePath,
  version,
  outDir,
}: {
  distDir: string;
  licensePath: string;
  version: string;
  outDir: string;
}): void => {
  cpSync(distDir, join(outDir, "dist"), { recursive: true });
  copyFileSync(licensePath, join(outDir, "LICENSE"));
  const manifest = {
    name: NPM_PACKAGE_NAME,
    version,
    license: "MIT",
    repository: REPOSITORY,
    files: ["dist", "LICENSE"],
    // scoped のパッケージは既定で非公開の扱いのため、`npm publish` の引数に依らず公開にする
    publishConfig: { access: "public" },
  };
  writeFileSync(
    join(outDir, "package.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
};

/** `fetch` で registry の JSON を取得する */
const fetchJsonByFetch: FetchJson = async ({ url, headers }) => {
  const response = await fetch(url, { headers });
  const text = await response.text();
  const body: unknown = text === "" ? undefined : JSON.parse(text);
  return { status: response.status, body };
};

/** 公開先の種類を引数から決める */
const toTestRegistry = (value: string | undefined): TestRegistry => {
  if (value === "none" || value === "accept" || value === "reject") {
    return value;
  }
  throw new Error(
    `--test-registry は none・accept・reject のどれかです: ${String(value)}`,
  );
};

/** 必須の引数を返却する */
const required = ({
  values,
  name,
}: {
  values: Record<string, unknown>;
  name: string;
}): string => {
  const value = values[name];
  if (typeof value !== "string" || value === "") {
    throw new Error(`--${name} を指定してください`);
  }
  return value;
};

/** `check-target` を実行する */
const runCheckTarget = (argv: readonly string[]): number => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      "test-registry": { type: "string" },
      tag: { type: "string" },
      version: { type: "string" },
    },
  });
  const result = checkPublishTarget({
    testRegistry: toTestRegistry(values["test-registry"]),
    tag: values.tag ?? "",
    version: values.version ?? "",
  });
  if (!result.ok) {
    console.error(result.message);
    return 1;
  }
  return 0;
};

/** `prepare` を実行する */
const runPrepare = async (argv: readonly string[]): Promise<number> => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      channel: { type: "string" },
      dist: { type: "string" },
      license: { type: "string" },
      out: { type: "string" },
      registry: { type: "string" },
      version: { type: "string" },
      "check-only": { type: "boolean" },
    },
  });
  const channel = required({ values, name: "channel" });
  if (channel !== "release" && channel !== "develop") {
    throw new Error(`--channel は release か develop です: ${channel}`);
  }
  const distDir = required({ values, name: "dist" });
  const cssVersion = readDistVersion(distDir);
  const version = toNpmVersion(cssVersion);
  if (
    channel === "release" &&
    version !== required({ values, name: "version" })
  ) {
    console.error(
      `配布物のバージョン ${cssVersion} が v${String(values.version)} と合いません`,
    );
    return 1;
  }
  if (channel === "develop" && !isDevelopBuild(cssVersion)) {
    console.error(
      `配布物のバージョン ${cssVersion} は develop のビルドではありません`,
    );
    return 1;
  }
  console.log(`version=${version}`);
  if (values["check-only"] === true) {
    return 0;
  }
  const publishedVersions = await fetchPublishedVersions({
    registry: required({ values, name: "registry" }),
    fetchJson: fetchJsonByFetch,
  });
  if (publishedVersions.includes(version)) {
    console.log("published=true");
    return 0;
  }
  const distTag =
    channel === "develop"
      ? DIST_TAGS.develop
      : pickReleaseDistTag({ version, publishedVersions });
  writePublishPackage({
    distDir,
    licensePath: required({ values, name: "license" }),
    version,
    outDir: required({ values, name: "out" }),
  });
  console.log(`dist_tag=${distTag}`);
  console.log("published=false");
  return 0;
};

/** サブコマンドを実行し、終了コードを返却する */
const main = async (argv: readonly string[]): Promise<number> => {
  const [command, ...rest] = argv;
  if (command === "check-target") {
    return runCheckTarget(rest);
  }
  if (command === "prepare") {
    return runPrepare(rest);
  }
  console.error(
    `サブコマンドは check-target か prepare です: ${String(command)}`,
  );
  return 1;
};

// `node scripts/npm-package.ts` で入口として実行されたときだけ実行する
if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
