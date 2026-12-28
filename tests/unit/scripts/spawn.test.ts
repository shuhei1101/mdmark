import { afterEach, expect, test, vi } from "vitest";
import { SHORT_LIMIT } from "../helpers/limits.ts";
import { placeStubbornCommand } from "../helpers/stalled.ts";

/** 入出力を引き継いで実行する処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSpawn = () => import("../../../scripts/spawn.ts");

afterEach(() => {
  vi.restoreAllMocks();
});

// 終了コードを返却する（正常系）
test("test_run_inherited", async () => {
  // 準備
  const { runInherited } = await loadSpawn();
  // 実行
  const code = await runInherited({
    command: process.execPath,
    args: ["-e", "process.exitCode = 3;"],
  });
  // 検証
  expect(code).toBe(3);
});

// 上限で強制終了して 1 を返却する（異常系）
test("test_run_inherited_when_timed_out", async () => {
  // 準備
  const { runInherited } = await loadSpawn();
  const command = await placeStubbornCommand();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  // 実行
  const code = await runInherited({
    command: command.file,
    args: [],
    limit: SHORT_LIMIT,
  });
  // 検証
  expect(code).toBe(1);
  const logged = consoleError.mock.calls.flat().join(" ");
  expect(logged).toContain(command.file);
  expect(logged).toContain("1 秒");
  await command.waitGone();
});
