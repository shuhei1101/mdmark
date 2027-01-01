import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { isRecord } from "../src/shared/narrow.logic.ts";

/** `--url-prefix` を省いた場合の、キャッシュの削除の URL の頭。後ろに `{ref}/{ファイル}` を続ける */
const PURGE_URL_PREFIX = "https://purge.jsdelivr.net/gh/shuhei1101/mdmark@";

/** 要求 1 回の、応答の本文を取得し終えるまでの上限（ミリ秒。外部の応答の下限値） */
const PURGE_REQUEST_TIMEOUT_MS = 60_000;

/** 再要求の前に空ける間隔（ミリ秒。並びの数が再要求の回数）と、それぞれに加える無作為の待ちの最大 */
const PURGE_RETRY = { delaysMs: [10_000, 20_000], jitterMs: 5000 } as const;

/** 始めてから、新規の要求を打ち切るまでの上限（ミリ秒。変わるファイルの数が最大の実行の実測 121 秒に、全てのファイルの再要求 2 回分と間隔を加えた 403 秒の約 1.5 倍） */
const PURGE_TOTAL_TIMEOUT_MS = 600_000;

/** 要求 1 回の結果 */
export type PurgeResult = {
  /** HTTP の状態（通信の失敗は `undefined`） */
  status: number | undefined;
  /** そのファイルの `throttled`（判定できない場合は `unknown`） */
  throttled: boolean | "unknown";
  /** 削除できた・再要求する・再要求せず失敗にする */
  outcome: "purged" | "retryable" | "failed";
};

/** 応答の本文から、URL のパスの `throttled` を取り出す */
const throttledOf = ({
  body,
  path,
}: {
  body: string;
  path: string;
}): boolean | "unknown" => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch (error) {
    if (error instanceof SyntaxError) return "unknown";
    throw error;
  }
  const paths = isRecord(parsed) ? parsed["paths"] : undefined;
  const entry = isRecord(paths) ? paths[path] : undefined;
  const throttled = isRecord(entry) ? entry["throttled"] : undefined;
  return typeof throttled === "boolean" ? throttled : "unknown";
};

/** URL を GET し、状態と本文を返却する。本文の途中の切断と時間切れを含む通信の失敗は `undefined` */
const fetchText = async ({
  url,
  timeoutMs,
}: {
  url: string;
  timeoutMs: number;
}): Promise<{ status: number; body: string } | undefined> => {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status, body: await response.text() };
  } catch {
    // 通信の失敗は、呼ぶ側が結果としてログに出し、再要求する
    return undefined;
  }
};

/** ファイル 1 つのキャッシュの削除を要求し、応答から次に取る扱いを決める */
export const requestPurge = async ({
  url,
  timeoutMs,
}: {
  url: string;
  timeoutMs: number;
}): Promise<PurgeResult> => {
  const response = await fetchText({ url, timeoutMs });
  if (response === undefined)
    return { status: undefined, throttled: "unknown", outcome: "retryable" };
  const { status, body } = response;
  const throttled = throttledOf({ body, path: new URL(url).pathname });
  if (status >= 500) return { status, throttled, outcome: "retryable" };
  return {
    status,
    throttled,
    outcome: status === 200 && throttled === false ? "purged" : "failed",
  };
};

/** ファイル 1 つのキャッシュの削除を要求する関数 */
type RequestFile = (file: string) => Promise<PurgeResult>;

/** ファイルを順に 1 回ずつ要求し、結果ごとのファイルを返却する。上限の時間を超えたら、残りを要求せずに終える */
const purgeRound = async ({
  files,
  round,
  request,
  expired,
  log,
}: {
  files: readonly string[];
  /** 何回目の要求か（1 から） */
  round: number;
  request: RequestFile;
  expired: () => boolean;
  log: (line: string) => void;
}): Promise<{ purged: string[]; retryable: string[]; timedOut: boolean }> => {
  const purged: string[] = [];
  const retryable: string[] = [];
  for (const file of files) {
    if (expired()) return { purged, retryable, timedOut: true };
    const { status, throttled, outcome } = await request(file);
    log(
      `${file}: ${String(round)} 回目 HTTP ${status === undefined ? "000" : String(status)} throttled=${String(throttled)}`,
    );
    if (outcome === "purged") purged.push(file);
    if (outcome === "retryable") retryable.push(file);
  }
  return { purged, retryable, timedOut: false };
};

/** 全てのファイルを順に要求し、再要求できる失敗のみを間隔を空けて再要求して、削除できなかったファイルを返却する */
export const purgeFiles = async ({
  files,
  request,
  wait,
  random,
  now,
  log,
}: {
  files: readonly string[];
  request: RequestFile;
  wait: (ms: number) => Promise<void>;
  /** 0 以上 1 未満の乱数 */
  random: () => number;
  /** 今の時刻（ミリ秒） */
  now: () => number;
  log: (line: string) => void;
}): Promise<{ failed: string[]; timedOut: boolean }> => {
  const startedAt = now();
  const expired = (): boolean => now() - startedAt > PURGE_TOTAL_TIMEOUT_MS;
  /** まだ削除できていないファイル */
  const remaining = new Set(files);
  let result = await purgeRound({ files, round: 1, request, expired, log });
  for (const file of result.purged) remaining.delete(file);
  for (const [index, delay] of PURGE_RETRY.delaysMs.entries()) {
    if (result.timedOut || result.retryable.length === 0) break;
    if (expired()) return { failed: [...remaining], timedOut: true };
    await wait(delay + random() * PURGE_RETRY.jitterMs);
    result = await purgeRound({
      files: result.retryable,
      round: index + 2,
      request,
      expired,
      log,
    });
    for (const file of result.purged) remaining.delete(file);
  }
  return { failed: [...remaining], timedOut: result.timedOut };
};

/** 引数の ref の、標準入力に 1 行に 1 つずつ並べたファイルのキャッシュを削除し、終了コードを返却する */
const main = async (argv: readonly string[]): Promise<number> => {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      ref: { type: "string" },
      "url-prefix": { type: "string", default: PURGE_URL_PREFIX },
      failed: { type: "string" },
    },
  });
  const { ref, failed: failedPath } = values;
  if (ref === undefined || ref === "")
    throw new Error("--ref を指定してください");
  const files = readFileSync(0, "utf8")
    .split("\n")
    .filter((line) => line !== "");
  const { failed, timedOut } = await purgeFiles({
    files,
    request: (file) =>
      requestPurge({
        url: `${values["url-prefix"]}${ref}/${file}`,
        timeoutMs: PURGE_REQUEST_TIMEOUT_MS,
      }),
    wait: async (ms) => {
      await sleep(ms);
    },
    random: Math.random,
    now: () => performance.now(),
    log: (line) => {
      console.log(line);
    },
  });
  if (failedPath !== undefined)
    writeFileSync(failedPath, failed.map((file) => `${file}\n`).join(""));
  if (timedOut)
    console.error(
      `キャッシュの削除が ${String(PURGE_TOTAL_TIMEOUT_MS / 1000)} 秒以内に終わらないため、残りの要求を打ち切りました`,
    );
  if (failed.length === 0) return 0;
  console.error(`キャッシュを削除できなかったファイル:\n${failed.join("\n")}`);
  return 1;
};

// `node scripts/purge-cache.ts` で起点として実行された場合のみ実行する
if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
