import { expect, test, vi } from "vitest";
import type * as DrawnWaitsModule from "../../../src/drawn-waits.ts";
import { loadSource } from "../helpers/lazy.ts";
import { createSignal, isSettled } from "../helpers/signal.ts";

/** 描画の待ちの記録を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDrawnWaits = () =>
  loadSource(
    import.meta.glob<typeof DrawnWaitsModule>("../../../src/drawn-waits.ts"),
  );

/** 終わらない処理 */
const never = () => new Promise<void>(() => {});

// 追加した処理が全て終わるまで解決しない（正常系）
test("test_create_drawn_waits", async () => {
  // 準備
  const { createDrawnWaits } = await loadDrawnWaits();
  const waits = createDrawnWaits();
  const first = createSignal();
  const second = createSignal();
  waits.start();
  waits.add(() => first.promise);
  waits.add(() => second.promise);
  // 実行
  const drawn = waits.whenDrawn();
  // 検証
  first.resolve();
  expect(await isSettled(drawn)).toBe(false);
  second.reject(new Error("描けない"));
  await expect(drawn).resolves.toBeUndefined();
});

// 待つ処理が無ければ解決する（正常系）
test("test_create_drawn_waits_when_empty", async () => {
  // 準備
  const { createDrawnWaits } = await loadDrawnWaits();
  const waits = createDrawnWaits();
  waits.start();
  // 実行・検証
  await expect(waits.whenDrawn()).resolves.toBeUndefined();
});

// 待つ間に描画が替わると、替わった描画の処理を待つ（正常系）
test("test_create_drawn_waits_when_restarted", async () => {
  // 準備
  const { createDrawnWaits } = await loadDrawnWaits();
  const waits = createDrawnWaits();
  const redrawn = createSignal();
  waits.start();
  waits.add(never);
  const drawn = waits.whenDrawn();
  // 実行
  waits.start();
  waits.add(() => redrawn.promise);
  // 検証
  expect(await isSettled(drawn)).toBe(false);
  redrawn.resolve();
  await expect(drawn).resolves.toBeUndefined();
});

// 片付けると解決する（正常系）
test("test_create_drawn_waits_when_ended", async () => {
  // 準備
  const { createDrawnWaits } = await loadDrawnWaits();
  const waits = createDrawnWaits();
  waits.start();
  waits.add(never);
  const drawn = waits.whenDrawn();
  // 実行
  waits.end();
  // 検証
  await expect(drawn).resolves.toBeUndefined();
  await expect(waits.whenDrawn()).resolves.toBeUndefined();
});

// 呼ぶたびに待つ処理を呼ぶ（正常系）
test("test_create_drawn_waits_when_called_twice", async () => {
  // 準備
  const { createDrawnWaits } = await loadDrawnWaits();
  const waits = createDrawnWaits();
  const wait = vi.fn(() => Promise.resolve());
  waits.start();
  waits.add(wait);
  // 実行
  await waits.whenDrawn();
  await waits.whenDrawn();
  // 検証
  expect(wait).toHaveBeenCalledTimes(2);
});
