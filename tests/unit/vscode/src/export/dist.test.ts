import { existsSync } from "node:fs";
import type * as FsPromises from "node:fs/promises";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { Logger } from "../../../../../vscode/src/log.ts";
import { LONG_LIMIT } from "../../../helpers/limits.ts";
import { startStalledServer } from "../../../helpers/stalled.ts";

// フォルダの削除の失敗を再現できるようにする（既定は実際の処理を呼ぶ）
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  return { ...actual, rm: vi.fn(actual.rm) };
});

/** 配布物を読み込む処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDist = () => import("../../../../../vscode/src/export/dist.ts");
const loadBuild = () => import("../../../../../vscode/scripts/build.ts");
/** 読み込むバージョンを決める処理を読み込む */
const loadVersion = () => import("../../../../../vscode/src/version.ts");

const REPO_ROOT = resolve(import.meta.dirname, "../../../../..");
const DIST_BASE = "https://cdn.example/mdmark";
const VERSION = "9.9.9";
/** 書き出しで決まる develop のバージョン */
const DEVELOP = "9.9.9-develop.g1234567";
/** `vscode/` の複製から除外する、依存と生成物・取得物（`vscode/` からの相対パス） */
const EXCLUDED = ["node_modules", ".vscode-test", "out", "dist", "media"];
/** 拡張機能のビルドの待ち（`tests/unit/vscode/scripts/build.test.ts` の `BUILD_TIMEOUT_MS` と同じ） */
const BUILD_TIMEOUT_MS = 120_000;

/** `renderForMount` を公開する ES モジュール */
const SUPPORTED = [
  "export const render = (markdown) => markdown;",
  "export const toPureMarkdown = async (markdown) => ({ markdown, warnings: [] });",
  "export const renderForMount = async ({ markdown }) => ({ rendered: { html: markdown }, pureMarkdown: markdown });",
].join("\n");

/** `render`・`toPureMarkdown` だけを公開する ES モジュール */
const UNSUPPORTED = [
  "export const render = (markdown) => markdown;",
  "export const toPureMarkdown = async (markdown) => ({ markdown, warnings: [] });",
].join("\n");

const roots: string[] = [];

afterEach(async () => {
  vi.mocked(rm).mockReset();
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

/** 一時フォルダの保存先 */
const storageOf = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "mdmark-vscode-dist-"));
  roots.push(dir);
  return dir;
};

/** 呼ばれた引数を記録するログの出力先 */
const createLog = () => ({
  info: vi.fn<Logger["info"]>(),
  warn: vi.fn<Logger["warn"]>(),
  error: vi.fn<Logger["error"]>(),
});

/** `mdmark.version` の値から、書き出しと同じ処理で読み込むバージョンを決める */
const decidedVersion = async (setting: string): Promise<string> => {
  const { decideVersion } = await loadVersion();
  const decision = await decideVersion({
    setting,
    lastVersion: undefined,
    fetchDistTags: () => Promise.resolve({ latest: VERSION, develop: DEVELOP }),
    log: createLog(),
  });
  if (decision.kind !== "decided") throw new Error("バージョンが決まらない");
  return decision.version;
};

/** 保存先の `dist/` に、配布物を 1 つ持つバージョンのフォルダを作る */
const saveVersions = async ({
  storageDir,
  versions,
}: {
  storageDir: string;
  versions: string[];
}): Promise<void> => {
  for (const version of versions) {
    await mkdir(join(storageDir, "dist", version), { recursive: true });
    await writeFile(join(storageDir, "dist", version, "a.js"), SUPPORTED);
  }
};

/** 保存先の `dist/` のフォルダの名前 */
const savedVersions = async (storageDir: string): Promise<string[]> =>
  (await readdir(join(storageDir, "dist"))).sort();

// 取得して保存し、次は保存したものを読み込む（正常系）
test("test_load_dist_renderer", async () => {
  // 準備
  const { loadDistRenderer } = await loadDist();
  const storageDir = await storageOf();
  const fetchText = vi.fn<(url: string) => Promise<string>>(() =>
    Promise.resolve(SUPPORTED),
  );
  const options = {
    version: await decidedVersion("latest"),
    storageDir,
    distBase: DIST_BASE,
    limit: LONG_LIMIT,
    log: createLog(),
    fetchText,
  };
  // 実行
  const first = await loadDistRenderer(options);
  const second = await loadDistRenderer(options);
  // 検証
  expect(first.kind).toBe("ok");
  expect(second.kind).toBe("ok");
  expect(fetchText).toHaveBeenCalledTimes(1);
  expect(fetchText).toHaveBeenCalledWith(
    `${DIST_BASE}@${VERSION}/dist/index.js`,
  );
  expect(existsSync(join(storageDir, "dist", VERSION, "index.js"))).toBe(true);
  if (first.kind !== "ok") throw new Error("ok でない");
  const result = await first.renderForMount({ markdown: "# a" });
  expect(result.pureMarkdown).toBe("# a");
});

// 取得できない（異常系）
test("test_load_dist_renderer_when_unavailable", async () => {
  // 準備
  const { loadDistRenderer } = await loadDist();
  const storageDir = await storageOf();
  const fetchText = vi.fn<(url: string) => Promise<string>>(() => {
    return Promise.reject(new Error("接続できません"));
  });
  // 実行
  const result = await loadDistRenderer({
    version: VERSION,
    storageDir,
    distBase: DIST_BASE,
    limit: LONG_LIMIT,
    log: createLog(),
    fetchText,
  });
  // 検証
  expect(result.kind).toBe("unavailable");
  if (result.kind !== "unavailable") throw new Error("unavailable でない");
  expect(result.reason).toContain("接続できません");
  expect(existsSync(join(storageDir, "dist", VERSION, "index.js"))).toBe(false);
});

// 上限まで応答が無い場合は、上限と設定のキーを理由にする（異常系）
test("test_load_dist_renderer_when_stalled", async () => {
  // 準備
  const { loadDistRenderer } = await loadDist();
  const storageDir = await storageOf();
  const { url } = await startStalledServer();
  // 実行
  const result = await loadDistRenderer({
    version: VERSION,
    storageDir,
    distBase: `${url}mdmark`,
    limit: { sec: 1, key: "設定 mdmark.timeouts.responseSec" },
    log: createLog(),
  });
  // 検証
  expect(result).toEqual({
    kind: "unavailable",
    reason:
      "1 秒以内に応答がありませんでした。待つ時間は設定 mdmark.timeouts.responseSec で変更できます",
  });
  expect(existsSync(join(storageDir, "dist", VERSION, "index.js"))).toBe(false);
});

// 描いた HTML から起動できないバージョン（異常系）
test("test_load_dist_renderer_when_unsupported", async () => {
  // 準備
  const { loadDistRenderer } = await loadDist();
  const storageDir = await storageOf();
  // 実行
  const result = await loadDistRenderer({
    version: VERSION,
    storageDir,
    distBase: DIST_BASE,
    limit: LONG_LIMIT,
    log: createLog(),
    fetchText: () => Promise.resolve(UNSUPPORTED),
  });
  // 検証
  expect(result.kind).toBe("unsupported");
});

// develop は呼ぶたびに取得し、更新された内容を読み込む（正常系）
test("test_load_dist_renderer_when_develop", async () => {
  // 準備
  const { loadDistRenderer } = await loadDist();
  const storageDir = await storageOf();
  const fetchText = vi
    .fn<(url: string) => Promise<string>>(() => Promise.resolve(SUPPORTED))
    .mockImplementationOnce(() => Promise.resolve(UNSUPPORTED));
  const options = {
    version: await decidedVersion("develop"),
    storageDir,
    distBase: DIST_BASE,
    limit: LONG_LIMIT,
    log: createLog(),
    fetchText,
  };
  // 実行
  const first = await loadDistRenderer(options);
  const second = await loadDistRenderer(options);
  // 検証
  expect(fetchText).toHaveBeenCalledTimes(2);
  expect(first.kind).toBe("unsupported");
  expect(second.kind).toBe("ok");
  const files = (await readdir(join(storageDir, "dist", DEVELOP))).filter(
    (name) => name.endsWith(".js"),
  );
  expect(files).toHaveLength(1);
});

// プレリリースを取得した後に、更新前のプレリリースのフォルダを削除する（正常系）
test("test_load_dist_renderer_when_develop_replaced", async () => {
  // 準備
  const { loadDistRenderer } = await loadDist();
  const storageDir = await storageOf();
  await saveVersions({
    storageDir,
    versions: ["9.9.8", "9.9.9-develop.gaaaaaaa", "develop", "v9.9.7"],
  });
  // 実行
  const result = await loadDistRenderer({
    version: "9.9.9-develop.gbbbbbbb",
    storageDir,
    distBase: DIST_BASE,
    limit: LONG_LIMIT,
    log: createLog(),
    fetchText: () => Promise.resolve(SUPPORTED),
  });
  // 検証
  expect(result.kind).toBe("ok");
  expect(await savedVersions(storageDir)).toEqual([
    "9.9.8",
    "9.9.9-develop.gbbbbbbb",
  ]);
});

// プレリリースを取得できない場合は、保存した同じバージョンを使用せず、フォルダも削除しない（異常系）
test("test_load_dist_renderer_when_develop_unavailable", async () => {
  // 準備
  const { loadDistRenderer } = await loadDist();
  const storageDir = await storageOf();
  const fetchText = vi
    .fn<(url: string) => Promise<string>>(() =>
      Promise.reject(new Error("接続できません")),
    )
    .mockImplementationOnce(() => Promise.resolve(SUPPORTED));
  const options = {
    version: "9.9.9-develop.gbbbbbbb",
    storageDir,
    distBase: DIST_BASE,
    limit: LONG_LIMIT,
    log: createLog(),
    fetchText,
  };
  const first = await loadDistRenderer(options);
  await saveVersions({ storageDir, versions: ["9.9.9-develop.gaaaaaaa"] });
  // 実行
  const second = await loadDistRenderer(options);
  // 検証
  expect(first.kind).toBe("ok");
  expect(second).toEqual({ kind: "unavailable", reason: "接続できません" });
  expect(await savedVersions(storageDir)).toEqual([
    "9.9.9-develop.gaaaaaaa",
    "9.9.9-develop.gbbbbbbb",
  ]);
});

// 更新前のフォルダを削除できない場合も、警告を出して描く処理を返却する（異常系）
test("test_load_dist_renderer_when_old_dist_undeletable", async () => {
  // 準備
  const { loadDistRenderer } = await loadDist();
  const storageDir = await storageOf();
  await saveVersions({
    storageDir,
    versions: ["9.9.8-develop.gaaaaaaa", "9.9.9-develop.gaaaaaaa"],
  });
  const actual = await vi.importActual<typeof FsPromises>("node:fs/promises");
  vi.mocked(rm).mockImplementation((...[path, options]) =>
    String(path).endsWith("9.9.8-develop.gaaaaaaa")
      ? Promise.reject(new Error("使用中です"))
      : actual.rm(path, options),
  );
  const log = createLog();
  // 実行
  const result = await loadDistRenderer({
    version: "9.9.9-develop.gbbbbbbb",
    storageDir,
    distBase: DIST_BASE,
    limit: LONG_LIMIT,
    log,
    fetchText: () => Promise.resolve(SUPPORTED),
  });
  // 検証
  expect(result.kind).toBe("ok");
  expect(log.warn).toHaveBeenCalledTimes(1);
  const logged = log.warn.mock.calls[0]?.map(String).join(" ") ?? "";
  expect(logged).toContain("9.9.8-develop.gaaaaaaa");
  expect(logged).toContain("使用中です");
  expect(await savedVersions(storageDir)).toEqual([
    "9.9.8-develop.gaaaaaaa",
    "9.9.9-develop.gbbbbbbb",
  ]);
});

/** 作業ツリーの `vscode/` を、依存と生成物・取得物を除外して一時フォルダに複製する（`build.test.ts` の `copyExtension` と同じ） */
const copyExtension = async (): Promise<string> => {
  const temp = await mkdtemp(join(tmpdir(), "mdmark-vscode-build-"));
  roots.push(temp);
  const root = join(temp, "vscode");
  const source = join(REPO_ROOT, "vscode");
  await cp(source, root, {
    recursive: true,
    filter: (path) => {
      const entry = relative(source, path).split(sep).join("/");
      return !EXCLUDED.some(
        (excluded) => entry === excluded || entry.startsWith(`${excluded}/`),
      );
    },
  });
  const dependencies = existsSync(join(REPO_ROOT, "vscode", "node_modules"))
    ? join(REPO_ROOT, "vscode", "node_modules")
    : join(REPO_ROOT, "node_modules");
  await symlink(dependencies, join(root, "node_modules"), "dir");
  for (const name of ["src", "schemas", "node_modules"]) {
    await symlink(join(REPO_ROOT, name), join(temp, name), "dir");
  }
  return root;
};

// ビルドした拡張機能が import() を保つ（正常系）
test(
  "test_extension_bundle_keeps_dynamic_import",
  async () => {
    // 準備
    const { buildExtension } = await loadBuild();
    const root = await copyExtension();
    // 実行
    await buildExtension({ root, tests: false });
    // 検証
    const bundle = await readFile(join(root, "dist", "extension.cjs"), "utf8");
    const start = bundle.search(
      /(?:async function|var|const|let) loadDistRenderer\b/,
    );
    expect(start).toBeGreaterThan(-1);
    const rest = bundle.slice(start + 1);
    const end = rest.search(/\n(?:async function|function|var|const|let) /);
    const body = rest.slice(0, end < 0 ? undefined : end);
    expect(body).toContain("import(");
    expect(body).not.toContain("require(");
    expect(await readdir(join(root, "dist"))).toContain("extension.cjs");
  },
  BUILD_TIMEOUT_MS,
);
