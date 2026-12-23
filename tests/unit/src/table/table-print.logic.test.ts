import { expect, test } from "vitest";
import type * as TablePrintLogicModule from "../../../../src/table/table-print.logic.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 印刷の並びの規則と長い単語の判定を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPrintLogic = () =>
  loadSource(
    import.meta.glob<typeof TablePrintLogicModule>(
      "../../../../src/table/table-print.logic.ts",
    ),
  );

/** 文字列に含まれる回数を返却する */
const countOf = ({ text, part }: { text: string; part: string }): number =>
  text.split(part).length - 1;

// 33 文字の連なりを持つ文字列を長いと判定する（正常系）
test("test_has_long_word", async () => {
  // 準備
  const { hasLongWord } = await loadPrintLogic();
  const word = `docs/table-${"a1_".repeat(8)}`.slice(0, 33);
  // 実行
  const result = hasLongWord(`識別子 ${word} を使用する`);
  // 検証
  expect(word).toHaveLength(33);
  expect(result).toBe(true);
});

// ちょうど 32 文字の連なりは長いと判定しない（正常系）
test("test_has_long_word_when_at_limit", async () => {
  // 準備
  const { hasLongWord } = await loadPrintLogic();
  const word = "a".repeat(32);
  // 実行
  const result = hasLongWord(`${word} ${word}`);
  // 検証
  expect(result).toBe(false);
});

// 全角の文字は数えない（正常系）
test("test_has_long_word_when_full_width", async () => {
  // 準備
  const { hasLongWord } = await loadPrintLogic();
  // 実行
  const result = hasLongWord("あ".repeat(120));
  // 検証
  expect(result).toBe(false);
});

// 必要な幅ごとの規則を、レイヤーと印刷の媒体の中に作る（正常系）
test("test_print_stack_rules", async () => {
  // 準備
  const { printStackRules } = await loadPrintLogic();
  // 実行
  const css = printStackRules([923, 1194]);
  // 検証
  expect(
    [
      "@layer mdmark",
      "@media print and (min-width: 40.01rem)",
      "@container",
      "(width < 923px)",
      "(width < 1194px)",
    ].map((part) => countOf({ text: css, part })),
  ).toEqual([1, 1, 2, 1, 1]);
  expect(css.indexOf("@layer mdmark")).toBeLessThan(css.indexOf("@media"));
  expect(css.indexOf("@media")).toBeLessThan(css.indexOf("@container"));
});

// 同じ幅の表の規則は 1 つにまとめる（正常系）
test("test_print_stack_rules_when_same_width", async () => {
  // 準備
  const { printStackRules } = await loadPrintLogic();
  // 実行
  const css = printStackRules([923, 923]);
  // 検証
  expect(countOf({ text: css, part: "(width < 923px)" })).toBe(1);
  expect(countOf({ text: css, part: "@container" })).toBe(1);
});

// 表が無ければ空の文字列を返却する（正常系）
test("test_print_stack_rules_when_empty", async () => {
  // 準備
  const { printStackRules } = await loadPrintLogic();
  // 実行
  const css = printStackRules([]);
  // 検証
  expect(css).toBe("");
});
