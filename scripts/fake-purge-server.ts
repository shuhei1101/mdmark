import { createServer, type Server } from "node:http";
import { parseArgs } from "node:util";

/** 応答の種類（`flaky` はパスごとに 1 回目のみ 503、`reject` は常に 503） */
type Mode = "flaky" | "reject";

/** `GET {パス}` に、キャッシュの削除の応答を返却するサーバーを作る。`GET /` は起動の確認用で、常に 200 を返却する */
export const createFakePurgeServer = ({ mode }: { mode: Mode }): Server => {
  /** 1 回目の要求を受けたパス */
  const requested = new Set<string>();
  return createServer((...[request, response]) => {
    const path = request.url ?? "/";
    if (path === "/") {
      response.writeHead(200);
      response.end();
      return;
    }
    if (mode === "reject" || !requested.has(path)) {
      requested.add(path);
      response.writeHead(503);
      response.end();
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        id: "fake",
        status: "finished",
        timestamp: new Date().toISOString(),
        paths: { [path]: { throttled: false } },
      }),
    );
  });
};

/** 引数のとおりにキャッシュの削除の代役を起動する */
const main = (argv: readonly string[]): void => {
  const { values } = parseArgs({
    args: [...argv],
    options: { mode: { type: "string" }, port: { type: "string" } },
  });
  const { mode } = values;
  if (mode !== "flaky" && mode !== "reject")
    throw new Error(`--mode は flaky・reject のどちらかです: ${String(mode)}`);
  createFakePurgeServer({ mode }).listen(Number(values.port), "127.0.0.1");
};

// `node scripts/fake-purge-server.ts` で起点として実行された場合のみ実行する
if (import.meta.main) {
  main(process.argv.slice(2));
}
