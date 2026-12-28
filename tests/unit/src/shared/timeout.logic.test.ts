import { afterEach, expect, test, vi } from "vitest";
import { errorOf } from "../../../checked.ts";
import { SHORT_LIMIT } from "../../helpers/limits.ts";
import { startStalledServer } from "../../helpers/stalled.ts";

/** 待ちの上限の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadTimeout = () => import("../../../../src/shared/timeout.logic.ts");

afterEach(() => {
  vi.useRealTimers();
});

// 範囲の両端の整数を含み、範囲外と整数でない値を除く（正常系）
test("test_is_timeout_sec", async () => {
  // 準備
  const { isTimeoutSec } = await loadTimeout();
  const values = [1, 3600, 0, 3601, 1.5, "60", null, undefined, Number.NaN];
  // 実行
  const accepted = values.filter((value) => isTimeoutSec(value));
  // 検証
  expect(accepted).toEqual([1, 3600]);
});

// 記載した値を使用し、無い・範囲外の場合は既定にする（正常系）
test("test_config_limit", async () => {
  // 準備
  const { configLimit } = await loadTimeout();
  const configs = [
    { timeouts: { moduleSec: 5 } },
    { timeouts: { moduleSec: 0 } },
    { timeouts: 60 },
    {},
  ];
  // 実行
  const moduleLimits = configs.map((config) =>
    configLimit({ config, name: "moduleSec" }),
  );
  const commandLimit = configLimit({ config: {}, name: "commandSec" });
  // 検証
  expect(moduleLimits.map(({ sec }) => sec)).toEqual([5, 60, 60, 60]);
  expect(new Set(moduleLimits.map(({ key }) => key))).toEqual(
    new Set(["設定 timeouts.moduleSec"]),
  );
  expect(commandLimit).toEqual({ sec: 600, key: "設定 timeouts.commandSec" });
});

// 秒数と変更方法を含める（正常系）
test("test_timeout_message", async () => {
  // 準備
  const { timeoutMessage } = await loadTimeout();
  const limit = { sec: 60, key: "設定 mdmark.timeouts.responseSec" };
  // 実行
  const message = timeoutMessage({ limit });
  const commandMessage = timeoutMessage({ limit, event: "終わりません" });
  // 検証
  expect(message).toBe(
    "60 秒以内に応答がありませんでした。待つ時間は設定 mdmark.timeouts.responseSec で変更できます",
  );
  expect(commandMessage.startsWith("60 秒以内に終わりませんでした。")).toBe(
    true,
  );
});

// 上限の前に解決した値を返却し、タイマーを残さない（正常系）
test("test_with_timeout", async () => {
  // 準備
  const { withTimeout } = await loadTimeout();
  vi.useFakeTimers();
  // 実行
  const value = await withTimeout({
    run: () => Promise.resolve("a"),
    limit: SHORT_LIMIT,
  });
  // 検証
  expect(value).toBe("a");
  expect(vi.getTimerCount()).toBe(0);
});

// 上限で時間切れにし、遅れて届いた結果を使用しない（異常系）
test("test_with_timeout_when_exceeded", async () => {
  // 準備
  const { withTimeout, TimeoutError } = await loadTimeout();
  vi.useFakeTimers();
  const unhandled = vi.fn();
  process.on("unhandledRejection", unhandled);
  let rejectRun: (error: Error) => void = () => undefined;
  const settled = vi.fn<(error: unknown) => void>();
  // 実行
  void withTimeout({
    run: () =>
      new Promise<string>((...[, reject]) => {
        rejectRun = reject;
      }),
    limit: SHORT_LIMIT,
  }).then(() => {
    settled(undefined);
  }, settled);
  await vi.advanceTimersByTimeAsync(999);
  const callsBefore = settled.mock.calls.length;
  await vi.advanceTimersByTimeAsync(1);
  rejectRun(new Error("遅れた失敗"));
  vi.useRealTimers();
  // 未処理の拒否は、次のタスクまでに通知される
  await new Promise((resolve) => setImmediate(resolve));
  process.off("unhandledRejection", unhandled);
  // 検証
  expect(callsBefore).toBe(0);
  expect(settled).toHaveBeenCalledTimes(1);
  const error = errorOf(settled.mock.calls[0]?.[0]);
  expect(error).toBeInstanceOf(TimeoutError);
  expect(error.message).toContain("1 秒");
  expect(error.message).toContain(SHORT_LIMIT.key);
  expect(unhandled).not.toHaveBeenCalled();
});

// 同期で投げた例外を reject にする（異常系）
test("test_with_timeout_when_sync_throw", async () => {
  // 準備
  const { withTimeout } = await loadTimeout();
  const original = new Error("同期の失敗");
  // 実行
  const result = withTimeout({
    run: () => {
      throw original;
    },
    limit: SHORT_LIMIT,
  });
  // 検証
  await expect(result).rejects.toBe(original);
});

// 応答が無い要求と、本文の途中で止まった要求を打ち切る（異常系）
test("test_with_abort_when_stalled", async () => {
  // 準備
  const { withAbort, TimeoutError } = await loadTimeout();
  const servers = [
    await startStalledServer(),
    await startStalledServer({ partial: "本文の先頭" }),
  ];
  for (const { url, waitClosed } of servers) {
    // 実行
    const result = withAbort({
      run: async (signal) => (await fetch(url, { signal })).text(),
      limit: SHORT_LIMIT,
    });
    // 検証
    await expect(result).rejects.toBeInstanceOf(TimeoutError);
    await waitClosed();
  }
});

// 上限の前の失敗は元のエラーで reject する（異常系）
test("test_with_abort_when_rejected", async () => {
  // 準備
  const { withAbort } = await loadTimeout();
  const original = new Error("404");
  // 実行
  const result = withAbort({
    run: () => Promise.reject(original),
    limit: SHORT_LIMIT,
  });
  // 検証
  await expect(result).rejects.toBe(original);
});
