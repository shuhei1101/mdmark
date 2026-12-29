import { createServer, type RequestListener, type Server } from "node:http";
import { afterEach, expect, test } from "vitest";
import type { PurgeResult } from "../../../scripts/purge-cache.ts";
import { portOf } from "../../checked.ts";

/** キャッシュの削除のスクリプトを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPurge = () => import("../../../scripts/purge-cache.ts");

// 起動したサーバー（終わったら、開いたままの接続ごと閉じる）
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve();
          });
          server.closeAllConnections();
        }),
    ),
  );
});

/** 削除するファイルのパス */
const PATH = "/gh/shuhei1101/mdmark@develop/dist/index.js";

/** 空きポートで手元のサーバーを起動し、削除の URL を返却する */
const serve = async (listener: RequestListener): Promise<string> => {
  const server = createServer(listener);
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${String(portOf(server))}${PATH}`;
};

/** jsDelivr と同じ書式の応答の本文 */
const purgeBody = (paths: Record<string, { throttled: boolean }>): string =>
  JSON.stringify({
    id: "abc",
    status: "finished",
    timestamp: "2026-12-29T00:00:00.000Z",
    paths,
  });

/** 状態と本文を返却するサーバーの処理 */
const respond =
  ({ status, body }: { status: number; body: string }): RequestListener =>
  (...[, response]) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(body);
  };

// 削除できた応答（正常系）
test("test_request_purge", async () => {
  // 準備
  const { requestPurge } = await loadPurge();
  const url = await serve(
    respond({ status: 200, body: purgeBody({ [PATH]: { throttled: false } }) }),
  );
  // 実行
  const result = await requestPurge({ url, timeoutMs: 5000 });
  // 検証
  expect(result).toEqual({ status: 200, throttled: false, outcome: "purged" });
});

// 削除していない応答は再要求しない（異常系）
test("test_request_purge_when_throttled", async () => {
  // 準備
  const { requestPurge } = await loadPurge();
  const url = await serve(
    respond({ status: 200, body: purgeBody({ [PATH]: { throttled: true } }) }),
  );
  // 実行
  const result = await requestPurge({ url, timeoutMs: 5000 });
  // 検証
  expect(result).toEqual({ status: 200, throttled: true, outcome: "failed" });
});

// 5xx と通信の失敗は再要求する（異常系）
test("test_request_purge_when_server_error", async () => {
  // 準備
  const { requestPurge } = await loadPurge();
  const cases: Array<{
    listener: RequestListener;
    timeoutMs: number;
    status: number | undefined;
  }> = [
    {
      listener: respond({ status: 525, body: "error" }),
      timeoutMs: 5000,
      status: 525,
    },
    {
      listener: (request) => {
        request.socket.destroy();
      },
      timeoutMs: 5000,
      status: undefined,
    },
    { listener: () => undefined, timeoutMs: 50, status: undefined },
    {
      // 本文の途中で接続を切る
      listener: (...[request, response]) => {
        response.writeHead(200, { "content-length": "1000" });
        response.write("{", () => {
          request.socket.destroy();
        });
      },
      timeoutMs: 5000,
      status: undefined,
    },
    {
      // 本文の途中で止まる
      listener: (...[, response]) => {
        response.writeHead(200, { "content-length": "1000" });
        response.write("{");
      },
      timeoutMs: 50,
      status: undefined,
    },
  ];
  // 実行
  const results = await Promise.all(
    cases.map(async ({ listener, timeoutMs }) =>
      requestPurge({ url: await serve(listener), timeoutMs }),
    ),
  );
  // 検証
  expect(results.map(({ outcome }) => outcome)).toEqual(
    cases.map(() => "retryable"),
  );
  expect(results.map(({ status }) => status)).toEqual(
    cases.map(({ status }) => status),
  );
});

// 判定できない応答と 4xx（異常系）
test("test_request_purge_when_unreadable", async () => {
  // 準備
  const { requestPurge } = await loadPurge();
  const listeners = [
    respond({ status: 200, body: "<html></html>" }),
    respond({
      status: 200,
      body: purgeBody({ "/other.js": { throttled: false } }),
    }),
    respond({ status: 404, body: "not found" }),
  ];
  // 実行
  const results = await Promise.all(
    listeners.map(async (listener) =>
      requestPurge({ url: await serve(listener), timeoutMs: 5000 }),
    ),
  );
  // 検証
  expect(results).toEqual(
    [200, 200, 404].map((status) => ({
      status,
      throttled: "unknown",
      outcome: "failed",
    })),
  );
});

const PURGED: PurgeResult = {
  status: 200,
  throttled: false,
  outcome: "purged",
};
const RETRYABLE: PurgeResult = {
  status: 525,
  throttled: "unknown",
  outcome: "retryable",
};
const FAILED: PurgeResult = {
  status: 200,
  throttled: true,
  outcome: "failed",
};

/** ファイルごとの結果の並びを順に返却する要求で削除し、呼び出しを記録する */
const purgeWith = async ({
  results,
  random = 0,
  times = [0],
}: {
  /** ファイルごとの、何回目の要求かの順の結果（足りない回は最後の結果） */
  results: Record<string, PurgeResult[]>;
  random?: number;
  /** `now` が順に返却する時刻（足りない回は最後の時刻） */
  times?: number[];
}) => {
  const { purgeFiles } = await loadPurge();
  const requested: string[] = [];
  const waits: number[] = [];
  const logs: string[] = [];
  let ticks = 0;
  const result = await purgeFiles({
    files: Object.keys(results),
    request: (file) => {
      const count = requested.filter((item) => item === file).length;
      requested.push(file);
      const own = results[file] ?? [];
      return Promise.resolve(own[count] ?? own.at(-1) ?? FAILED);
    },
    wait: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
    random: () => random,
    now: () => {
      const time = times[ticks] ?? times.at(-1) ?? 0;
      ticks += 1;
      return time;
    },
    log: (line) => {
      logs.push(line);
    },
  });
  return { result, requested, waits, logs };
};

// 1 回目が 5xx、2 回目が成功（正常系）
test("test_purge_files_when_recovered", async () => {
  // 準備・実行
  const { result, requested, waits, logs } = await purgeWith({
    results: { a: [PURGED], b: [RETRYABLE, PURGED], c: [PURGED] },
    random: 0.5,
  });
  // 検証
  expect(result).toEqual({ failed: [], timedOut: false });
  expect(requested).toEqual(["a", "b", "c", "b"]);
  expect(waits).toEqual([12500]);
  expect(logs.filter((line) => line.startsWith("b:"))).toEqual([
    "b: 1 回目 HTTP 525 throttled=unknown",
    "b: 2 回目 HTTP 200 throttled=false",
  ]);
});

// 5xx が続く（異常系）
test("test_purge_files_when_unavailable", async () => {
  // 準備・実行
  const { result, requested, waits } = await purgeWith({
    results: { a: [RETRYABLE], b: [RETRYABLE] },
  });
  // 検証
  expect(result).toEqual({ failed: ["a", "b"], timedOut: false });
  expect(requested).toHaveLength(6);
  expect(waits).toEqual([10000, 20000]);
});

// 再要求しない失敗（異常系）
test("test_purge_files_when_not_retryable", async () => {
  // 準備・実行
  const { result, waits } = await purgeWith({
    results: { a: [PURGED], b: [FAILED], c: [PURGED] },
  });
  // 検証
  expect(result).toEqual({ failed: ["b"], timedOut: false });
  expect(waits).toEqual([]);
});

// 全体の上限（異常系）
test("test_purge_files_when_timed_out", async () => {
  // 準備・実行: 開始と 1 つ目の要求の前は 0、2 つ目の要求の前に上限を超える
  const { result, requested } = await purgeWith({
    results: { a: [PURGED], b: [PURGED], c: [PURGED] },
    times: [0, 0, 600001],
  });
  // 検証
  expect(requested).toEqual(["a"]);
  expect(result).toEqual({ failed: ["b", "c"], timedOut: true });
});
