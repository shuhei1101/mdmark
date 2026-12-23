import { expect, test } from "vitest";

/** 引用符で囲んだ文字の読み取りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadQuotedText = () =>
  import("../../../../src/shared/quoted-text.logic.ts");

// 二重引用符と単一引用符（正常系）
test("test_read_quoted_text", async () => {
  // 準備
  const { readQuotedText } = await loadQuotedText();
  // 実行
  const results = ['"機能 A" order: 2', "'it is \"x\"'", '""'].map(
    readQuotedText,
  );
  // 検証
  expect(results).toEqual([
    { value: "機能 A", length: 6 },
    { value: 'it is "x"', length: 11 },
    { value: "", length: 2 },
  ]);
});

// 引用符で始まらない文字と空の文字列（正常系）
test("test_read_quoted_text_when_not_quoted", async () => {
  // 準備
  const { readQuotedText } = await loadQuotedText();
  // 実行
  const results = ["main", ' "a"', ""].map(readQuotedText);
  // 検証
  expect(results).toEqual([undefined, undefined, undefined]);
});

// 閉じる引用符の無い文字（異常系）
test("test_read_quoted_text_when_unclosed", async () => {
  // 準備
  const { readQuotedText } = await loadQuotedText();
  // 実行
  const results = ['"main', "\"main'"].map(readQuotedText);
  // 検証
  expect(results).toEqual([undefined, undefined]);
});
