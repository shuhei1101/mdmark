import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { portOf } from "../../../checked.ts";
import { listAt, textAt, valueAt } from "../../../value-at.ts";

/** SessionStart のフックを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSessionStart = () =>
  import("../../../../src/plugin/session-start.ts");

/** プラグインのルート（プロンプトファイルを持つ） */
const PLUGIN_ROOT = join(process.cwd(), "plugin");

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) =>
          server.close(() => {
            resolve();
          }),
        ),
    ),
  );
});

/** 127.0.0.1 の空いたポートで待ち受け、そのポートを返却する */
const listen = async (): Promise<number> => {
  const server = createServer();
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return portOf(server);
};

/** 空いたポートを取って閉じ、待ち受けていないポートを返却する */
const closedPort = async (): Promise<number> => {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = portOf(server);
  await new Promise<void>((resolve) =>
    server.close(() => {
      resolve();
    }),
  );
  return port;
};

// 待ち受けていれば何も書き込まない（正常系）
test("test_run_session_start", async () => {
  // 準備
  const { runSessionStart } = await loadSessionStart();
  const port = await listen();
  const stdout: string[] = [];
  // 実行
  const code = await runSessionStart({
    env: { MDMARK_PORT: String(port) },
    stdout: (line) => stdout.push(line),
    root: PLUGIN_ROOT,
  });
  // 検証
  expect(code).toBe(0);
  expect(stdout).toEqual([]);
});

// 待ち受けていなければ 1 行を記載する（正常系）
test("test_run_session_start_when_not_listening", async () => {
  // 準備
  const { runSessionStart } = await loadSessionStart();
  const port = await closedPort();
  const stdout: string[] = [];
  // 実行
  const code = await runSessionStart({
    env: { MDMARK_PORT: String(port) },
    stdout: (line) => stdout.push(line),
    root: PLUGIN_ROOT,
  });
  // 検証
  expect(code).toBe(0);
  expect(stdout).toHaveLength(1);
  const output: unknown = JSON.parse(stdout[0] ?? "");
  expect(
    valueAt({ value: output, path: ["hookSpecificOutput", "hookEventName"] }),
  ).toBe("SessionStart");
  const context = textAt({
    value: output,
    path: ["hookSpecificOutput", "additionalContext"],
  });
  expect(context).not.toContain("\n");
  expect(context).toContain(`127.0.0.1:${String(port)}`);
  expect(context).toContain("/mdmark:global-setup");
});

// 使用できないポートでも 0（正常系）
test("test_run_session_start_when_port_invalid", async () => {
  // 準備
  const { runSessionStart } = await loadSessionStart();
  const stdout: string[] = [];
  // 実行
  const code = await runSessionStart({
    env: { MDMARK_PORT: "abc" },
    stdout: (line) => stdout.push(line),
    root: PLUGIN_ROOT,
  });
  // 検証
  expect(code).toBe(0);
  const output: unknown = JSON.parse(stdout[0] ?? "");
  expect(
    valueAt({
      value: output,
      path: ["hookSpecificOutput", "additionalContext"],
    }),
  ).toContain("abc");
});

// hooks.json の SessionStart の行（正常系）
test("test_run_session_start_when_hooks_json", async () => {
  // 準備
  const path = join(import.meta.dirname, "../../../../plugin/hooks/hooks.json");
  // 実行
  const hooks: unknown = valueAt({
    value: JSON.parse(await readFile(path, "utf8")),
    path: ["hooks"],
  });
  // 検証
  expect(valueAt({ value: hooks, path: ["SessionStart"] })).toHaveLength(1);
  const [entry] = listAt({ value: hooks, path: ["SessionStart"] });
  expect(entry).not.toHaveProperty("matcher");
  expect(valueAt({ value: entry, path: ["hooks"] })).toEqual([
    {
      type: "command",
      command: "node",
      // hooks.json の文字列をそのまま比べる（Claude Code が展開する）
      // biome-ignore lint/suspicious/noTemplateCurlyInString: 展開しない文字列そのもの
      args: ["${CLAUDE_PLUGIN_ROOT}/scripts/session-start.js"],
    },
  ]);
});

// 注入する文をプロンプトファイルから描く（正常系）
test("test_run_session_start_when_prompt_files", async () => {
  // 準備
  const { runSessionStart } = await loadSessionStart();
  const port = await closedPort();
  const stdout: string[] = [];
  // 実行
  const code = await runSessionStart({
    env: { MDMARK_PORT: String(port) },
    stdout: (line) => stdout.push(line),
    root: PLUGIN_ROOT,
  });
  // 検証: 変更前の NOT_LISTENING_CONTEXT の {port} を埋めた文と同じ
  expect(code).toBe(0);
  const output: unknown = JSON.parse(stdout[0] ?? "{}");
  expect(
    valueAt({
      value: output,
      path: ["hookSpecificOutput", "additionalContext"],
    }),
  ).toBe(
    `mdmark の MCP の常駐サーバーが 127.0.0.1:${String(port)} で待ち受けていないため、mdmark の MCP のツールは使用できない。/mdmark:global-setup で起動できる。`,
  );
});

// プロンプトファイルが無い（異常系）
test("test_run_session_start_when_prompt_missing", async () => {
  // 準備
  const { runSessionStart } = await loadSessionStart();
  const port = await closedPort();
  const root = await mkdtemp(join(tmpdir(), "mdmark-hook-"));
  const stdout: string[] = [];
  // 実行
  const code = await runSessionStart({
    env: { MDMARK_PORT: String(port) },
    stdout: (line) => stdout.push(line),
    root,
  });
  // 検証
  expect(code).toBe(0);
  expect(stdout).toEqual([]);
});

// 端末の設定を読み込めない場合も、既定の上限で確認する（正常系）
test("test_run_session_start_when_settings_unreadable", async () => {
  // 準備
  const { runSessionStart } = await loadSessionStart();
  const dir = await mkdtemp(join(tmpdir(), "mdmark-session-start-"));
  const settingsPath = join(dir, "settings.yaml");
  await writeFile(settingsPath, "serve: [\n");
  const stdout: string[] = [];
  // 実行
  const code = await runSessionStart({
    env: {
      MDMARK_PORT: String(await closedPort()),
      MDMARK_CONFIG: settingsPath,
    },
    stdout: (line) => stdout.push(line),
    root: PLUGIN_ROOT,
  });
  // 検証
  expect(code).toBe(0);
  expect(
    textAt({
      value: JSON.parse(stdout[0] ?? ""),
      path: ["hookSpecificOutput", "additionalContext"],
    }),
  ).toContain("/mdmark:global-setup");
});
