import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import { recordAt } from "../../value-at.ts";

/** テスト用の registry のスクリプトを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadRegistry = () => import("../../../scripts/fake-npm-registry.ts");

const run = promisify(execFile);

// テストが作った一時フォルダと起動したサーバー（終わったら片付ける）
const tempDirs: string[] = [];
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve();
          });
        }),
    ),
  );
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

/** 一時フォルダを作る */
const makeTempDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "mdmark-fake-registry-"));
  tempDirs.push(dir);
  return dir;
};

/** サーバーを 127.0.0.1 の空きポートで待ち受けさせ、URL を返却する */
const listen = async (server: Server): Promise<string> => {
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("待ち受けのポートを取得できません");
  }
  return `http://127.0.0.1:${String(address.port)}`;
};

/** 公開するパッケージ名 */
const PACKAGE = "@shuhei_nishikawa/mdmark";

/** `npm publish` が送信するのと同じ構造の本文を、`dist/index.js` を持つ tarball から作る */
const makePublishBody = async ({
  version,
  workDir,
}: {
  version: string;
  workDir: string;
}): Promise<string> => {
  const packageDir = join(workDir, "package");
  await mkdir(join(packageDir, "dist"), { recursive: true });
  await writeFile(join(packageDir, "dist", "index.js"), "export {};\n");
  await writeFile(
    join(packageDir, "package.json"),
    JSON.stringify({ name: PACKAGE, version }),
  );
  const tarball = join(workDir, `mdmark-${version}.tgz`);
  await run("tar", ["-czf", tarball, "-C", workDir, "package"]);
  const data = await readFile(tarball);
  return JSON.stringify({
    _id: PACKAGE,
    name: PACKAGE,
    "dist-tags": { latest: version },
    versions: {
      [version]: {
        name: PACKAGE,
        version,
        dist: {
          tarball: `http://127.0.0.1/${PACKAGE}/-/mdmark-${version}.tgz`,
        },
      },
    },
    _attachments: {
      [`mdmark-${version}.tgz`]: {
        content_type: "application/octet-stream",
        data: data.toString("base64"),
        length: data.length,
      },
    },
  });
};

/** パッケージを PUT する */
const putPackage = ({ url, body }: { url: string; body: string }) =>
  fetch(`${url}/${encodeURIComponent(PACKAGE)}`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer dummy",
    },
    body,
  });

// npm publish と同じ本文の PUT を保存し GET で返却する（正常系）
test("test_fake_registry_publish", async () => {
  // 準備
  const { createFakeRegistry } = await loadRegistry();
  const stateDir = await makeTempDir();
  const url = await listen(createFakeRegistry({ mode: "accept", stateDir }));
  const body = await makePublishBody({
    version: "0.0.2",
    workDir: await makeTempDir(),
  });
  // 実行
  const put = await putPackage({ url, body });
  const get = await fetch(`${url}/${PACKAGE}`);
  // 検証
  expect(put.status).toBe(200);
  expect(get.status).toBe(200);
  const document: unknown = JSON.parse(await get.text());
  expect(document).toMatchObject({ "dist-tags": { latest: "0.0.2" } });
  expect(
    Object.keys(recordAt({ value: document, path: ["versions"] })),
  ).toEqual(["0.0.2"]);
  const registryJson: unknown = JSON.parse(
    await readFile(join(stateDir, "registry.json"), "utf8"),
  );
  expect(registryJson).toEqual(document);
  const files: unknown = JSON.parse(
    await readFile(join(stateDir, "files.json"), "utf8"),
  );
  expect(files).toEqual({ "0.0.2": ["dist/index.js", "package.json"] });
});

// 空の registry は 404（正常系）
test("test_fake_registry_when_not_found", async () => {
  // 準備
  const { createFakeRegistry } = await loadRegistry();
  const url = await listen(
    createFakeRegistry({ mode: "accept", stateDir: await makeTempDir() }),
  );
  // 実行
  const response = await fetch(`${url}/${PACKAGE}`);
  // 検証
  expect(response.status).toBe(404);
});

// reject は全ての PUT を拒否する（異常系）
test("test_fake_registry_when_reject", async () => {
  // 準備
  const { createFakeRegistry } = await loadRegistry();
  const url = await listen(
    createFakeRegistry({ mode: "reject", stateDir: await makeTempDir() }),
  );
  const body = await makePublishBody({
    version: "0.0.2",
    workDir: await makeTempDir(),
  });
  // 実行
  const put = await putPackage({ url, body });
  const get = await fetch(`${url}/${PACKAGE}`);
  // 検証
  expect(put.status).toBe(403);
  expect(get.status).toBe(404);
});

// 公開済みのバージョンの PUT を拒否する（異常系）
test("test_fake_registry_when_already_published", async () => {
  // 準備
  const { createFakeRegistry } = await loadRegistry();
  const stateDir = await makeTempDir();
  const url = await listen(createFakeRegistry({ mode: "accept", stateDir }));
  const body = await makePublishBody({
    version: "0.0.2",
    workDir: await makeTempDir(),
  });
  const first = await putPackage({ url, body });
  const before = await readFile(join(stateDir, "registry.json"), "utf8");
  // 実行
  const second = await putPackage({ url, body });
  // 検証
  expect(first.status).toBe(200);
  expect(second.status).toBe(403);
  expect(await readFile(join(stateDir, "registry.json"), "utf8")).toBe(before);
});

// lagging は公開を GET に出さず、同じバージョンの PUT を拒否する（正常系）
test("test_fake_registry_when_lagging", async () => {
  // 準備
  const { createFakeRegistry } = await loadRegistry();
  const stateDir = await makeTempDir();
  const url = await listen(createFakeRegistry({ mode: "lagging", stateDir }));
  const body = await makePublishBody({
    version: "0.0.2",
    workDir: await makeTempDir(),
  });
  const first = await putPackage({ url, body });
  // 実行
  const get = await fetch(`${url}/${PACKAGE}`);
  const second = await putPackage({ url, body });
  // 検証
  expect(first.status).toBe(200);
  expect(get.status).toBe(404);
  expect(second.status).toBe(403);
  expect(await second.text()).toContain(
    "You cannot publish over the previously published versions: 0.0.2.",
  );
  const registryJson: unknown = JSON.parse(
    await readFile(join(stateDir, "registry.json"), "utf8"),
  );
  expect(
    Object.keys(recordAt({ value: registryJson, path: ["versions"] })),
  ).toEqual(["0.0.2"]);
});

// 最後の値を latest にする（正常系）
test("test_seed_versions", async () => {
  // 準備
  const { seedVersions } = await loadRegistry();
  const stateDir = await makeTempDir();
  // 実行
  seedVersions({ stateDir, versions: ["0.0.1", "0.0.3"] });
  // 検証
  const registryJson: unknown = JSON.parse(
    await readFile(join(stateDir, "registry.json"), "utf8"),
  );
  expect(registryJson).toMatchObject({
    name: PACKAGE,
    "dist-tags": { latest: "0.0.3" },
  });
  expect(
    Object.keys(recordAt({ value: registryJson, path: ["versions"] })),
  ).toEqual(["0.0.1", "0.0.3"]);
});
