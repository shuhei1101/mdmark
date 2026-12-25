import { afterEach, expect, test, vi } from "vitest";
import type * as MediaAutoplayModule from "../../../../src/media/media-autoplay.logic.ts";
import { unchecked } from "../../../unchecked.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 再生を始めるかを決める処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMediaAutoplay = () =>
  loadSource(
    import.meta.glob<typeof MediaAutoplayModule>(
      "../../../../src/media/media-autoplay.logic.ts",
    ),
  );

afterEach(() => {
  vi.restoreAllMocks();
});

// 指定が無い場合と、`false` 以外を返却した場合は始める（正常系）
test("test_should_autoplay", async () => {
  // 準備
  const { shouldAutoplay } = await loadMediaAutoplay();
  const allow = vi.fn(() => true);
  const silent = vi.fn(() => undefined);
  // 実行
  const results = [
    shouldAutoplay(undefined),
    shouldAutoplay(allow),
    shouldAutoplay(unchecked<() => boolean>(silent)),
  ];
  // 検証
  expect(results).toEqual([true, true, true]);
  expect(allow).toHaveBeenCalledTimes(1);
  expect(silent).toHaveBeenCalledTimes(1);
});

// `false` を返却した場合は始めない（正常系）
test("test_should_autoplay_when_off", async () => {
  // 準備
  const { shouldAutoplay } = await loadMediaAutoplay();
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  // 実行
  const result = shouldAutoplay(() => false);
  // 検証
  expect(result).toBe(false);
  expect(logged).not.toHaveBeenCalled();
});

// 例外を投げた場合は始めず、console.error に出す（異常系）
test("test_should_autoplay_when_throws", async () => {
  // 準備
  const { shouldAutoplay } = await loadMediaAutoplay();
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const error = new Error("boom");
  // 実行
  const result = shouldAutoplay(() => {
    throw error;
  });
  // 検証
  expect(result).toBe(false);
  expect(logged).toHaveBeenCalledTimes(1);
  expect(logged.mock.calls[0]).toContain("mediaAutoplay");
  expect(logged.mock.calls[0]).toContain(error);
});
