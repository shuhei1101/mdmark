import { availableParallelism, tmpdir } from "node:os";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import manifest from "./package.json" with { type: "json" };
import { clearGitLocalEnv } from "./tests/git-env.ts";
import { fixturesPlugin } from "./tests/integration/fixtures-plugin.ts";
import { gateCommands } from "./tests/integration/gate-commands.ts";
import { mediaCommands } from "./tests/integration/media-commands.ts";
import { pointerCommands } from "./tests/integration/pointer-commands.ts";
import { TEST_TIMEOUT_MS, WAIT_TIMEOUT_MS } from "./tests/timeouts.ts";

/** Webview の部品（vscode/）とテストの道具（直下）が同じものを使用する依存 */
const WEBVIEW_DEPENDENCIES = [
  "react",
  "react-dom",
  "msw",
  "lucide-react",
  "react-error-boundary",
  "@radix-ui/react-slot",
  "clsx",
  "tailwind-merge",
  "class-variance-authority",
];

/** ブラウザで動作が違う処理を確かめるテストを持つ、カスタム要素の結合テスト */
const ACROSS_BROWSERS_ELEMENT_TESTS = [
  "tests/integration/lib/mdmark-*.browser.test.ts",
];

/** 条件の成立を待つ関数の既定の上限を置き換える準備のファイル */
const WAIT_SETUP = "tests/wait-setup.ts";

/** 全てのプロジェクトに共通の、テスト 1 件・準備と片付け・条件の成立を待つ上限 */
const WAITS = {
  testTimeout: TEST_TIMEOUT_MS,
  hookTimeout: TEST_TIMEOUT_MS,
  expect: { poll: { timeout: WAIT_TIMEOUT_MS } },
  setupFiles: [WAIT_SETUP],
};

/** ブラウザの結合テストの画面から呼ぶ操作 */
const browserCommands = {
  ...pointerCommands,
  ...mediaCommands,
  ...gateCommands,
};

/** ブラウザの結合テストが、アプリの描画の見本に使用する依存。テストの途中で依存を見つけて再読み込みしないよう、先に事前バンドルする */
const INTEGRATION_OPTIMIZE_DEPS = {
  include: ["react", "react-dom", "react-dom/client"],
};

/** 結合テストが同時に実行するファイルの数（CPU 数の半分。ほかの作業と重なってもメモリを使い切らない）。Vitest は同じ groupOrder のプロジェクトに同じ maxWorkers を求め、Node のプール（integration-node・integration-storybook）とブラウザのプール（integration-browser・integration-browser-touch・integration-browser-scrollbar・integration-browser-webkit・integration-browser-tap）のそれぞれの上限にする */
const INTEGRATION_MAX_WORKERS = Math.max(
  1,
  Math.floor(availableParallelism() / 2),
);
// unit-browser を unit の後に実行する。同時に起動すると、1 つの親プロセスが両方のモジュールの変換と配信を受け持ち、最初の import が各テストの待ちの上限を超えることがある
const UNIT_BROWSER_GROUP_ORDER = 1;
// 結合テストのプロジェクトを unit・unit-browser と別のグループにする（maxWorkers が違うプロジェクトは同じグループに置けない）
const INTEGRATION_GROUP_ORDER = 2;

// Git のフックなど GIT_DIR を持つ環境から呼んでも、一時のフォルダで git を呼ぶテストが作業中のリポジトリへ書き込まないようにする
clearGitLocalEnv();

export default defineConfig({
  // バンドルしていないアイコンを読み込む URL のバージョン（ビルドと同じく依存の lucide のバージョンを埋める）
  define: {
    __MDMARK_LUCIDE_VERSION__: JSON.stringify(manifest.dependencies.lucide),
  },
  test: {
    projects: [
      {
        test: {
          ...WAITS,
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
          exclude: ["tests/unit/**/*.browser.test.ts"],
        },
      },
      {
        // スクロールの位置と要素の高さを測るため、jsdom は使用しない
        // DOM を使用する単体テストは Chromium の中で実行する。MSW の Service Worker を Storybook と同じフォルダから配る
        publicDir: ".storybook/public",
        // Webview の部品（vscode/）とテストの道具（直下）が同じ React を使用する
        resolve: { dedupe: WEBVIEW_DEPENDENCIES },
        // テストの途中で依存を見つけて再読み込みしないよう、Webview の依存を先に事前バンドルする
        optimizeDeps: {
          include: [
            ...WEBVIEW_DEPENDENCIES,
            "react/jsx-runtime",
            "react/jsx-dev-runtime",
            "react-dom/client",
            "msw/browser",
            "@testing-library/react",
          ],
        },
        test: {
          ...WAITS,
          name: "unit-browser",
          include: ["tests/unit/**/*.browser.test.{ts,tsx}"],
          exclude: ["tests/unit/**/*.scrollbar.browser.test.ts"],
          sequence: { groupOrder: UNIT_BROWSER_GROUP_ORDER },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        // 幅を占めるスクロールバーを表示した Chromium で実行する（Playwright の既定では、スクロールバーを隠して起動する）
        test: {
          ...WAITS,
          name: "unit-browser-scrollbar",
          include: ["tests/unit/**/*.scrollbar.browser.test.ts"],
          sequence: { groupOrder: UNIT_BROWSER_GROUP_ORDER },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({
              launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
            }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        test: {
          ...WAITS,
          name: "integration-node",
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          exclude: [
            "tests/integration/**/*.browser.test.ts",
            "tests/integration/**/*.story.test.ts",
            // claude plugin test で実行する mod の結合テスト（scripts/test-mdmark-style.ts）
            "tests/integration/ClaudeCodeプラグイン/mdmark-style/**",
          ],
          globalSetup: ["tests/integration/global-setup.ts"],
          maxWorkers: INTEGRATION_MAX_WORKERS,
          sequence: { groupOrder: INTEGRATION_GROUP_ORDER },
        },
      },
      {
        // 部品のストーリーを Playwright で開くため、Storybook の開発サーバーを起動する
        test: {
          ...WAITS,
          name: "integration-storybook",
          environment: "node",
          include: ["tests/integration/**/*.story.test.ts"],
          globalSetup: ["tests/integration/storybook-setup.ts"],
          maxWorkers: INTEGRATION_MAX_WORKERS,
          sequence: { groupOrder: INTEGRATION_GROUP_ORDER },
        },
      },
      {
        // ビルドした配布物を一時フォルダから配るため、開発サーバーの配信を許す
        server: { fs: { allow: [tmpdir(), "."] } },
        // 外部ライブラリの代役のモジュールを配る
        plugins: [fixturesPlugin()],
        optimizeDeps: INTEGRATION_OPTIMIZE_DEPS,
        test: {
          ...WAITS,
          name: "integration-browser",
          include: ["tests/integration/**/*.browser.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"],
          maxWorkers: INTEGRATION_MAX_WORKERS,
          sequence: { groupOrder: INTEGRATION_GROUP_ORDER },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            commands: browserCommands,
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        // タッチの操作を確かめるテストだけを、タッチの点があるブラウザのコンテキストで動かす（CDP のタッチの代役は、外した後も同じページに (hover: none)・(pointer: none) を残す）
        server: { fs: { allow: [tmpdir(), "."] } },
        plugins: [fixturesPlugin()],
        test: {
          ...WAITS,
          name: "integration-browser-touch",
          include: ["tests/integration/lib/mount.browser.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"],
          setupFiles: [WAIT_SETUP, "tests/integration/touch-setup.ts"],
          maxWorkers: INTEGRATION_MAX_WORKERS,
          sequence: { groupOrder: INTEGRATION_GROUP_ORDER },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ contextOptions: { hasTouch: true } }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        // 幅を占めるスクロールバーが要るテストだけを、スクロールバーを表示した Chromium で動かす
        server: { fs: { allow: [tmpdir(), "."] } },
        plugins: [fixturesPlugin()],
        test: {
          ...WAITS,
          name: "integration-browser-scrollbar",
          include: ["tests/integration/lib/mdmark-table.browser.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"],
          setupFiles: [WAIT_SETUP, "tests/integration/scrollbar-setup.ts"],
          maxWorkers: INTEGRATION_MAX_WORKERS,
          sequence: { groupOrder: INTEGRATION_GROUP_ORDER },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({
              launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
            }),
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        // ブラウザで動作が違う処理を確かめるテストだけを、WebKit でも動かす（Chromium では integration-browser が動かす）
        server: { fs: { allow: [tmpdir(), "."] } },
        plugins: [fixturesPlugin()],
        optimizeDeps: INTEGRATION_OPTIMIZE_DEPS,
        test: {
          ...WAITS,
          name: "integration-browser-webkit",
          include: [
            "tests/integration/lib/mount.browser.test.ts",
            ...ACROSS_BROWSERS_ELEMENT_TESTS,
          ],
          globalSetup: ["tests/integration/global-setup.ts"],
          setupFiles: [
            WAIT_SETUP,
            "tests/integration/across-browsers-setup.ts",
          ],
          maxWorkers: INTEGRATION_MAX_WORKERS,
          sequence: { groupOrder: INTEGRATION_GROUP_ORDER },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            commands: browserCommands,
            instances: [{ browser: "webkit" }],
          },
        },
      },
      {
        // 表のセルの編集中の押下を、タップでも確かめる（`hasTouch` を受けたテストは、マウスの代わりにタップする）
        server: { fs: { allow: [tmpdir(), "."] } },
        plugins: [fixturesPlugin()],
        optimizeDeps: INTEGRATION_OPTIMIZE_DEPS,
        test: {
          ...WAITS,
          name: "integration-browser-tap",
          provide: { hasTouch: true },
          include: ["tests/integration/lib/mdmark-table.browser.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"],
          setupFiles: [
            WAIT_SETUP,
            "tests/integration/across-browsers-setup.ts",
          ],
          maxWorkers: INTEGRATION_MAX_WORKERS,
          sequence: { groupOrder: INTEGRATION_GROUP_ORDER },
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ contextOptions: { hasTouch: true } }),
            commands: browserCommands,
            instances: [{ browser: "chromium" }, { browser: "webkit" }],
          },
        },
      },
    ],
  },
});
