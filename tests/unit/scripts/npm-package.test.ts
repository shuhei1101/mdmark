import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, expect, test } from "vitest";

/** 公開の準備のスクリプトを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPackage = () => import("../../../scripts/npm-package.ts");

// テストが作った一時フォルダ（終わったら削除する）
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

/** 一時フォルダを作る */
const makeTempDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "mdmark-npm-package-"));
  tempDirs.push(dir);
  return dir;
};

/** フォルダの下の全てのファイルを、フォルダからの相対パスで並べる */
const listFiles = async (root: string): Promise<string[]> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .sort();
};

// タグのバージョンは `v` を除く（正常系）
test("test_to_npm_version_release", async () => {
  // 準備
  const { toNpmVersion } = await loadPackage();
  // 実行
  const version = toNpmVersion("v0.15.0");
  // 検証
  expect(version).toBe("0.15.0");
});

// develop のビルドは `g` 付きのプレリリースにする（正常系）
test("test_to_npm_version_develop", async () => {
  // 準備
  const { toNpmVersion } = await loadPackage();
  // 実行
  const versions = [
    toNpmVersion("v0.15.0+develop.f303255"),
    toNpmVersion("v0.15.0+develop.0123456"),
  ];
  // 検証
  expect(versions).toEqual([
    "0.15.0-develop.gf303255",
    "0.15.0-develop.g0123456",
  ]);
});

// 構造に合わない値は投げる（異常系）
test("test_to_npm_version_when_invalid", async () => {
  // 準備
  const { toNpmVersion } = await loadPackage();
  const values = ["0.15.0", "v0.15", "v0.15.0+main.f303255"];
  // 実行・検証
  for (const value of values) {
    expect(() => toNpmVersion(value)).toThrow(value);
  }
});

// CSS の先頭の宣言を参照する（正常系）
test("test_read_dist_version", async () => {
  // 準備
  const { readDistVersion } = await loadPackage();
  const distDir = await makeTempDir();
  await writeFile(
    join(distDir, "index.css"),
    ':root{--mdmark-version:"v0.0.2"}\n.mdmark{color:red}\n',
  );
  // 実行
  const version = readDistVersion(distDir);
  // 検証
  expect(version).toBe("v0.0.2");
});

// 宣言が無ければ投げる（異常系）
test("test_read_dist_version_when_missing", async () => {
  // 準備
  const { readDistVersion } = await loadPackage();
  const distDir = await makeTempDir();
  await writeFile(join(distDir, "index.css"), ".mdmark{color:red}\n");
  // 実行・検証
  expect(() => readDistVersion(distDir)).toThrow();
});

// 本物の npm へのバージョンのタグと、テスト用の registry へのテスト用のタグを合格にする（正常系）
test("test_check_publish_target", async () => {
  // 準備
  const { checkPublishTarget } = await loadPackage();
  // 実行
  const results = [
    checkPublishTarget({
      testRegistry: "none",
      tag: "v0.15.0",
      version: "0.15.0",
    }),
    checkPublishTarget({
      testRegistry: "accept",
      tag: "e2e-npm-1",
      version: "0.0.2",
    }),
  ];
  // 検証
  expect(results).toEqual([{ ok: true }, { ok: true }]);
});

// テスト用のタグを本物の npm へ向けると止める（異常系）
test("test_check_publish_target_when_test_tag_to_npm", async () => {
  // 準備
  const { checkPublishTarget } = await loadPackage();
  const cases = [
    { testRegistry: "none", tag: "e2e-npm-1", version: "0.0.2" },
    { testRegistry: "none", tag: "v0.15.0", version: "0.14.0" },
  ] as const;
  // 実行
  const results = cases.map((options) => checkPublishTarget(options));
  // 検証
  results.forEach((...[result, index]) => {
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain(cases[index]?.tag);
    }
  });
});

// バージョンが `{X.Y.Z}` でなければ止める（異常系）
test("test_check_publish_target_when_invalid_version", async () => {
  // 準備
  const { checkPublishTarget } = await loadPackage();
  // 実行
  const results = [
    checkPublishTarget({
      testRegistry: "accept",
      tag: "e2e-npm-1",
      version: "0.0.2-rc.1",
    }),
    checkPublishTarget({
      testRegistry: "accept",
      tag: "e2e-npm-1",
      version: "",
    }),
  ];
  // 検証
  expect(results.map((result) => result.ok)).toEqual([false, false]);
});

// 応答の `versions` のキーを返却する（正常系）
test("test_fetch_published_versions", async () => {
  // 準備
  const { fetchPublishedVersions } = await loadPackage();
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const fetchJson = (request: {
    url: string;
    headers: Record<string, string>;
  }) => {
    requests.push(request);
    return Promise.resolve({
      status: 200,
      body: { versions: { "0.0.1": {}, "0.0.2": {} } },
    });
  };
  // 実行
  const versions = await fetchPublishedVersions({
    registry: "http://127.0.0.1:1/",
    fetchJson,
  });
  // 検証
  expect(versions).toEqual(["0.0.1", "0.0.2"]);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.url).toBe(
    "http://127.0.0.1:1/@shuhei_nishikawa/mdmark",
  );
  expect(requests[0]?.headers["Accept"]).toBe(
    "application/vnd.npm.install-v1+json",
  );
});

// パッケージが無ければ空にする（正常系）
test("test_fetch_published_versions_when_not_found", async () => {
  // 準備
  const { fetchPublishedVersions } = await loadPackage();
  const fetchJson = () =>
    Promise.resolve({ status: 404, body: { error: "Not found" } });
  // 実行
  const versions = await fetchPublishedVersions({
    registry: "http://127.0.0.1:1/",
    fetchJson,
  });
  // 検証
  expect(versions).toEqual([]);
});

// そのほかの応答は投げる（異常系）
test("test_fetch_published_versions_when_error", async () => {
  // 準備
  const { fetchPublishedVersions } = await loadPackage();
  const fetchJson = () => Promise.resolve({ status: 500, body: {} });
  // 実行・検証
  await expect(
    fetchPublishedVersions({ registry: "http://127.0.0.1:1/", fetchJson }),
  ).rejects.toThrow("500");
});

// 最大より大きいか公開済みが無い場合は latest（正常系）
test("test_pick_release_dist_tag", async () => {
  // 準備
  const { pickReleaseDistTag } = await loadPackage();
  // 実行
  const tags = [
    pickReleaseDistTag({ version: "0.0.2", publishedVersions: [] }),
    pickReleaseDistTag({
      version: "0.10.0",
      publishedVersions: ["0.9.0", "0.16.0-develop.gabc1234"],
    }),
  ];
  // 検証
  expect(tags).toEqual(["latest", "latest"]);
});

// 最大より小さい場合は previous（正常系）
test("test_pick_release_dist_tag_when_smaller", async () => {
  // 準備
  const { pickReleaseDistTag } = await loadPackage();
  // 実行
  const tag = pickReleaseDistTag({
    version: "0.0.2",
    publishedVersions: ["0.0.1", "0.0.3"],
  });
  // 検証
  expect(tag).toBe("previous");
});

// dist と LICENSE と最小の package.json を配置する（正常系）
test("test_write_publish_package", async () => {
  // 準備
  const { writePublishPackage } = await loadPackage();
  const root = await makeTempDir();
  const distDir = join(root, "dist");
  await mkdir(join(distDir, "map"), { recursive: true });
  await writeFile(join(distDir, "index.js"), "export {};\n");
  await writeFile(
    join(distDir, "index.css"),
    ':root{--mdmark-version:"v0.0.2"}\n',
  );
  await writeFile(join(distDir, "map", "part.js"), "export {};\n");
  const licensePath = join(root, "LICENSE");
  await writeFile(licensePath, "MIT License\n");
  const outDir = join(root, "out");
  await mkdir(outDir);
  // 実行
  writePublishPackage({ distDir, licensePath, version: "0.0.2", outDir });
  // 検証
  expect(await listFiles(outDir)).toEqual([
    "LICENSE",
    join("dist", "index.css"),
    join("dist", "index.js"),
    join("dist", "map", "part.js"),
    "package.json",
  ]);
  const manifest: unknown = JSON.parse(
    await readFile(join(outDir, "package.json"), "utf8"),
  );
  expect(manifest).toMatchObject({
    name: "@shuhei_nishikawa/mdmark",
    publishConfig: { access: "public" },
    version: "0.0.2",
    license: "MIT",
    files: ["dist", "LICENSE"],
  });
  expect(manifest).toHaveProperty("repository");
  expect(manifest).not.toHaveProperty("dependencies");
  expect(manifest).not.toHaveProperty("bin");
  expect(manifest).not.toHaveProperty("scripts");
});
