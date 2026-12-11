import { expect, test } from "vitest";

/** エディタのスクロールの見張りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadGuard = () =>
  import("../../../../../vscode/src/preview/scroll-guard.ts");

// 先頭から 6 行を超えた先の行だけ動かす（正常系）
test("test_should_reveal", async () => {
  // 準備
  const { createEditorScrollGuard } = await loadGuard();
  const visibleStart = 100;
  // 実行
  const results = [106, 107, 99].map((line) =>
    createEditorScrollGuard().shouldReveal({ line, visibleStart }),
  );
  // 検証
  expect(results).toEqual([false, true, true]);
});

// 動かした行を含む最初の通知だけを捨てる（正常系）
test("test_take_visible_range", async () => {
  // 準備
  const { createEditorScrollGuard } = await loadGuard();
  const guard = createEditorScrollGuard();
  guard.shouldReveal({ line: 150, visibleStart: 0 });
  // 実行
  const first = guard.takeVisibleRange({ start: 145, end: 190 });
  const second = guard.takeVisibleRange({ start: 145, end: 190 });
  // 検証
  expect(first).toBe(false);
  expect(second).toBe(true);
});

// 動かした行を含まない通知は送信し、覚えを削除する（正常系）
test("test_take_visible_range_when_not_containing", async () => {
  // 準備
  const { createEditorScrollGuard } = await loadGuard();
  const guard = createEditorScrollGuard();
  guard.shouldReveal({ line: 150, visibleStart: 0 });
  // 実行
  const outside = guard.takeVisibleRange({ start: 10, end: 50 });
  const containing = guard.takeVisibleRange({ start: 145, end: 190 });
  // 検証
  expect(outside).toBe(true);
  expect(containing).toBe(true);
});
