import { expect, test, vi } from "vitest";

/** 待ちの既定の置き換えを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadWaitSetup = () => import("../wait-setup.ts");

// 省いた場合は 10 秒、記載した場合はその値で待つ（正常系）
test("test_with_wait_default", async () => {
  // 準備
  await loadWaitSetup();
  const startedAt = Date.now();
  const waitUntilElapsed = (ms: number) => () => {
    if (Date.now() - startedAt < ms) {
      throw new Error("まだ成立していない");
    }
  };
  // 実行
  await vi.waitFor(waitUntilElapsed(1500));
  const shortStartedAt = Date.now();
  const short = vi.waitFor(
    () => {
      throw new Error("成立しない");
    },
    { timeout: 100 },
  );
  // 検証
  await expect(short).rejects.toThrow("成立しない");
  expect(Date.now() - shortStartedAt).toBeLessThan(1000);
});
