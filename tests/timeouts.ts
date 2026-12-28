/** 全てのプロジェクトのテスト 1 件と、準備と片付けの上限（ミリ秒）。成功したテストの実測の最大（37.8 秒）の約 3 倍 */
export const TEST_TIMEOUT_MS = 120_000;

/** 配布物・拡張機能・プラグインのビルド、`.vsix` の作成、VS Code の取得を実行するテストと準備の上限（ミリ秒）。実測の最大（194.0 秒）の約 3 倍 */
export const LONG_TEST_TIMEOUT_MS = 600_000;

/** 条件の成立を待つ関数（`vi.waitFor`・`expect.poll` など）の既定の上限（ミリ秒） */
export const WAIT_TIMEOUT_MS = 10_000;
