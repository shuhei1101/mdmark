import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { runTests } from "@vscode/test-electron";
import { clearGitLocalEnv } from "../../../tests/git-env.ts";
import { createBuiltRoot } from "../../../tests/integration/built-root.ts";
import { portOf } from "../checked.ts";
import { createStubServer, DEFAULT_DIST_TAGS } from "./stub-server.ts";

/** 結合テストを実行する VS Code: 対応する下限と、その時点の stable */
export const TEST_VSCODE_VERSIONS = ["1.141.0", "stable"];

/** 結合テストの VS Code のテーマ（VS Code の既定のダークのテーマ） */
const TEST_COLOR_THEME = "Dark 2026";

/** 拡張機能の場所（`vscode/`）とリポジトリの直下 */
const EXTENSION_PATH = resolve(import.meta.dirname, "..", "..");

/** 127.0.0.1 の空きポートで待ち受け、そのポートを返却する */
const listen = async (server: Server): Promise<number> => {
  await new Promise<void>((resolveListen) => {
    server.listen(0, "127.0.0.1", resolveListen);
  });
  return portOf(server);
};

/** 代役の配信（このブランチでビルドした mdmark の配布物と registry のパッケージの短いメタデータ）を起動し、`TEST_VSCODE_VERSIONS` のそれぞれで `runTests` を呼ぶ */
export const runIntegrationTests = async (): Promise<void> => {
  // `runTests` は `process.env` を VS Code に引き継ぐため、拡張機能ホストで実行する `git` に影響する変数を起動前に除外する
  clearGitLocalEnv();
  const stub: Parameters<typeof createStubServer>[0]["stub"] = {
    distTags: { ...DEFAULT_DIST_TAGS },
    mode: { registry: "ok", dist: "ok" },
    requests: [],
    headRequests: [],
    registryRequests: [],
  };
  // 配布物は、このブランチのソースを一時フォルダにビルドして配る（`dist/` は書き換えない）
  const built = await createBuiltRoot();
  const server = createStubServer({ stub, distDir: join(built.root, "dist") });
  const port = await listen(server);
  const origin = `http://127.0.0.1:${String(port)}`;
  // 見本のワークスペース: 見出し・表・注意書きを持つ `guide.md`
  const workspacePath = await mkdtemp(join(tmpdir(), "mdmark-vscode-"));
  await mkdir(join(workspacePath, "docs"));
  await writeFile(
    join(workspacePath, "docs", "guide.md"),
    "# 見出し\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n> [!NOTE]\n> 注意書き\n",
  );
  try {
    for (const version of TEST_VSCODE_VERSIONS) {
      // 前回のバージョン（`globalState`）が空の状態で始めるため、バージョンごとに新しいユーザーデータを使用する
      const userDataDir = await mkdtemp(join(tmpdir(), "mdmark-vscode-user-"));
      // 空のユーザーデータでは既定と違うテーマで描くことがあるため、パネルの axe の検査を同じテーマで実行する
      await mkdir(join(userDataDir, "User"));
      await writeFile(
        join(userDataDir, "User", "settings.json"),
        JSON.stringify({ "workbench.colorTheme": TEST_COLOR_THEME }),
      );
      await runTests({
        version,
        extensionDevelopmentPath: EXTENSION_PATH,
        extensionTestsPath: join(EXTENSION_PATH, "out", "test", "index.mjs"),
        launchArgs: [
          workspacePath,
          "--disable-extensions",
          `--user-data-dir=${userDataDir}`,
        ],
        extensionTestsEnv: {
          MDMARK_VSCODE_DIST_BASE: `${origin}/mdmark`,
          MDMARK_VSCODE_REGISTRY_URL: `${origin}/registry`,
          // 子プロセスの npm が、この入口と同じ Node を使用するようにする
          MDMARK_TEST_NODE_DIR: dirname(process.execPath),
          // 拡張機能のログ（出力チャネルが記載するファイル）をテストが読み込めるようにする
          MDMARK_TEST_USER_DATA_DIR: userDataDir,
          // 開発者の端末の設定を結合テストに混ぜない（無いファイルを指す）
          MDMARK_CONFIG: join(userDataDir, "mdmark-settings.yaml"),
        },
      });
      await rm(userDataDir, { recursive: true, force: true });
    }
  } finally {
    server.close();
    await rm(workspacePath, { recursive: true, force: true });
    await built.dispose();
  }
};

// `node tests/integration/run.ts` で入口として実行されたときだけ実行する。どれかが落ちたら終了コードを 1 にする
if (import.meta.main) {
  runIntegrationTests().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
