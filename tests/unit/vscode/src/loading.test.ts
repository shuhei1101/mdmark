import { afterEach, beforeEach, expect, test, vi } from "vitest";

/** 待つ間の表示の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLoading = () => import("../../../../vscode/src/loading.ts");

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// 経過した時間を引き、0 と上限の間に収める（正常系）
test("test_remaining_delay_ms", async () => {
  // 準備
  const { remainingDelayMs } = await loadLoading();
  // 実行
  const delays = [1000, 1400, 2000, 5000, 900].map((now) =>
    remainingDelayMs({ startedAt: 1000, now }),
  );
  // 検証
  expect(delays).toEqual([1000, 600, 0, 0, 1000]);
});

// 1 秒の直前に終われば通知を出さない（正常系）
test("test_start_slow_progress_when_fast", async () => {
  // 準備
  const { startSlowProgress } = await loadLoading();
  const show = vi.fn((done: Promise<void>) => done);
  // 実行
  const progress = startSlowProgress({ show });
  await vi.advanceTimersByTimeAsync(999);
  await progress.finish();
  await vi.advanceTimersByTimeAsync(1000);
  // 検証
  expect(show).not.toHaveBeenCalled();
});

// 1 秒で通知を出し、終わったら閉じる（正常系）
test("test_start_slow_progress_when_slow", async () => {
  // 準備
  const { startSlowProgress } = await loadLoading();
  const events: string[] = [];
  const show = vi.fn(async (done: Promise<void>) => {
    await done;
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await new Promise((resolve) => setTimeout(resolve, 10));
    events.push("closed");
  });
  // 実行
  const progress = startSlowProgress({ show });
  await vi.advanceTimersByTimeAsync(1000);
  const shown = show.mock.calls.length;
  const finished = progress.finish().then(() => {
    events.push("finished");
  });
  await vi.advanceTimersByTimeAsync(10);
  await finished;
  await progress.finish();
  // 検証
  expect(shown).toBe(1);
  expect(show).toHaveBeenCalledTimes(1);
  expect(events).toEqual(["closed", "finished"]);
});
