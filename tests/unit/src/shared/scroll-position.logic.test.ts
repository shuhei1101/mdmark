import { expect, test } from "vitest";
import type * as ScrollPositionModule from "../../../../src/shared/scroll-position.logic.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** スクロール位置の扱いの指定の確認を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLogic = () =>
  loadSource(
    import.meta.glob<typeof ScrollPositionModule>(
      "../../../../src/shared/scroll-position.logic.ts",
    ),
  );

// 正しい指定と省いた指定は誤りを返却しない（正常系）
test("test_check_scroll_position", async () => {
  // 準備
  const { checkScrollPosition } = await loadLogic();
  const values = [
    undefined,
    {},
    { resetKey: undefined },
    { resetKey: "" },
    { resetKey: "a" },
  ];
  // 実行・検証
  for (const value of values) {
    expect(checkScrollPosition(value)).toBeUndefined();
  }
});

// 誤りの指定の名前を返却する（異常系）
test("test_check_scroll_position_when_invalid", async () => {
  // 準備
  const { checkScrollPosition } = await loadLogic();
  const cases = [
    { value: "top", name: "scrollPosition" },
    { value: null, name: "scrollPosition" },
    { value: [], name: "scrollPosition" },
    { value: { key: "a" }, name: "scrollPosition.key" },
    { value: { resetKey: 1 }, name: "scrollPosition.resetKey" },
    { value: { resetKey: null }, name: "scrollPosition.resetKey" },
  ];
  // 実行・検証
  for (const { value, name } of cases) {
    const issue = checkScrollPosition(value);
    expect(issue?.name).toBe(name);
    expect(issue?.reason).toBeTruthy();
  }
});
