import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";

/** キャッシュの削除の代役のスクリプトを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadServer = () => import("../../../scripts/fake-purge-server.ts");

// 起動したサーバー（終わったら閉じる）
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

/** 空きポートで代役を起動し、URL の頭を返却する */
const start = async (mode: "flaky" | "reject"): Promise<string> => {
  const { createFakePurgeServer } = await loadServer();
  const server = createFakePurgeServer({ mode });
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${String(port)}`;
};

// パスごとに 2 回目から成功する（正常系）
test("test_fake_purge_server_when_flaky", async () => {
  // 準備
  const base = await start("flaky");
  // 実行・検証
  expect((await fetch(`${base}/`)).status).toBe(200);
  for (const path of [
    "/gh/a/b@develop/dist/x.js",
    "/gh/a/b@develop/dist/y.js",
  ]) {
    expect((await fetch(`${base}${path}`)).status).toBe(503);
    const second = await fetch(`${base}${path}`);
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({
      status: "finished",
      paths: { [path]: { throttled: false } },
    });
  }
});

// 常に失敗する（異常系）
test("test_fake_purge_server_when_reject", async () => {
  // 準備
  const base = await start("reject");
  // 実行
  const statuses: number[] = [];
  for (let count = 0; count < 3; count += 1)
    statuses.push((await fetch(`${base}/gh/a/b@develop/dist/x.js`)).status);
  // 検証
  expect(statuses).toEqual([503, 503, 503]);
});
