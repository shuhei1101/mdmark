import { expect, test } from "vitest";

/** 図の文字の改行の変換を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLabelLines = () =>
  import("../../../../src/shared/label-lines.logic.ts");

// 5 通りの改行のタグと前後の空白（正常系）
test("test_to_multiline_label", async () => {
  // 準備
  const { toMultilineLabel } = await loadLabelLines();
  const texts = [
    "a<br>b",
    "a<br/>b",
    "a<br />b",
    "a<BR>b",
    "a</br>b",
    "a <br> b",
  ];
  // 実行
  const labels = texts.map(toMultilineLabel);
  // 検証
  expect(labels).toEqual(texts.map(() => "a\nb"));
});

// 改行のタグでない文字（正常系）
test("test_to_multiline_label_when_other_text", async () => {
  // 準備
  const { toMultilineLabel } = await loadLabelLines();
  const texts = ["a  b", "<b>a</b>", "#lt;br#gt;", "a\nb"];
  // 実行
  const labels = texts.map(toMultilineLabel);
  // 検証
  expect(labels).toEqual(texts);
});

// タグと改行の文字を空白にする（正常系）
test("test_to_single_line_label", async () => {
  // 準備
  const { toSingleLineLabel } = await loadLabelLines();
  // 実行
  const labels = ["a<br>b", "a <br/> b", "a\nb", "a b"].map(toSingleLineLabel);
  // 検証
  expect(labels).toEqual(["a b", "a b", "a b", "a b"]);
});

// 改行と連続する空白（正常系）
test("test_to_wire_label", async () => {
  // 準備
  const { toWireLabel } = await loadLabelLines();
  // 実行
  const label = toWireLabel("a  b <br> c");
  // 検証
  expect(label).toBe("a b\nc");
});
