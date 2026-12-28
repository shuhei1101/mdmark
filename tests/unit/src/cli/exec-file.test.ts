import { expect, test } from "vitest";
import { errorOf } from "../../../checked.ts";
import { valueAt } from "../../../value-at.ts";
import { LONG_LIMIT, SHORT_LIMIT } from "../../helpers/limits.ts";
import { placeStubbornCommand } from "../../helpers/stalled.ts";

/** コマンドを上限つきで実行する処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadExecFile = () => import("../../../../src/cli/exec-file.ts");

/** 時間切れの誤りを読み込む */
const loadTimeout = () => import("../../../../src/shared/timeout.logic.ts");

// 標準出力を返却する（正常系）
test("test_exec_file_within", async () => {
  // 準備
  const { execFileWithin } = await loadExecFile();
  // 実行
  const { stdout } = await execFileWithin({
    file: process.execPath,
    args: ["-e", 'process.stdout.write("a")'],
    cwd: process.cwd(),
    limit: LONG_LIMIT,
  });
  // 検証
  expect(stdout).toBe("a");
});

// SIGTERM を無視するコマンドを強制終了する（異常系）
test("test_exec_file_within_when_timed_out", async () => {
  // 準備
  const { execFileWithin } = await loadExecFile();
  const { TimeoutError } = await loadTimeout();
  const command = await placeStubbornCommand();
  // 実行
  const error = await execFileWithin({
    file: command.file,
    args: [],
    cwd: process.cwd(),
    limit: SHORT_LIMIT,
  }).catch((caught: unknown) => caught);
  // 検証
  expect(error).toBeInstanceOf(TimeoutError);
  expect(errorOf(error).message).toContain("1 秒以内に終わりませんでした");
  expect(errorOf(error).message).toContain(SHORT_LIMIT.key);
  await command.waitGone();
});

// 0 以外で終わった誤りをそのまま返却する（異常系）
test("test_exec_file_within_when_failed", async () => {
  // 準備
  const { execFileWithin } = await loadExecFile();
  const { TimeoutError } = await loadTimeout();
  // 実行
  const error = await execFileWithin({
    file: process.execPath,
    args: ["-e", 'process.stderr.write("x"); process.exitCode = 3;'],
    cwd: process.cwd(),
    limit: LONG_LIMIT,
  }).catch((caught: unknown) => caught);
  // 検証
  expect(error).not.toBeInstanceOf(TimeoutError);
  expect(valueAt({ value: error, path: ["code"] })).toBe(3);
  expect(valueAt({ value: error, path: ["stderr"] })).toBe("x");
});
