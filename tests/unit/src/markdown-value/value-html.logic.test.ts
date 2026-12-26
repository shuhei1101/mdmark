import { expect, test } from "vitest";
import { sameNotation, VALUE_STATES } from "../../helpers/markdown-values.ts";

/** 値の HTML の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLogic = () =>
  import("../../../../src/markdown-value/value-html.logic.ts");

/** Markdown の値の部品を読み込む */
const loadValue = () =>
  import("../../../../src/markdown-value/markdown-value.part.ts");

// リンクかコードブロックを持つ値のみを true にする（正常系）
test("test_has_value_focus_target", async () => {
  // 準備
  const { hasValueFocusTarget } = await loadLogic();
  const { renderMarkdownValue } = await loadValue();
  // 実行
  const results = [
    "[a](https://example.com)",
    "```\ncode\n```",
    "`code`",
    "<a href>",
  ].map((markdown) => hasValueFocusTarget(renderMarkdownValue({ markdown })));
  // 検証
  expect(results).toEqual([true, true, false, false]);
});

// interactive: false の出力と同じにする（正常系）
test("test_without_value_focus", async () => {
  // 準備
  const { withoutValueFocus } = await loadLogic();
  const { renderMarkdownValue } = await loadValue();
  const { sanitizeValueHtml } = await import(
    "../../../../src/render/sanitize.ts"
  );
  // 実行・検証
  for (const { markdown } of [
    VALUE_STATES.Default,
    VALUE_STATES.Blocks,
    VALUE_STATES.Long,
  ]) {
    const html = renderMarkdownValue({ markdown });
    const plain = renderMarkdownValue({ markdown, interactive: false });
    expect(html).not.toBe(plain);
    expect(withoutValueFocus(html)).toBe(plain);
    expect(sameNotation(withoutValueFocus(sanitizeValueHtml(html)))).toBe(
      sameNotation(plain),
    );
  }
});
