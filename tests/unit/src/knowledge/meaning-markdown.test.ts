import MarkdownIt from "markdown-it";
import { expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { textOf } from "../../../../src/shared/tokens.syntax.ts";
import { matches, plainText } from "../../helpers/html.ts";

/** 意味のセルの変換を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMeaning = () =>
  import("../../../../src/knowledge/meaning-markdown.ts");

/** Markdown の値の部品を読み込む */
const loadValue = () =>
  import("../../../../src/markdown-value/markdown-value.part.ts");

/** 1 つのセルを持つ表を解析し、セルの行内のトークンと文字のみの意味を返却する */
const cellOf = ({
  cell,
  linkify = false,
}: {
  cell: string;
  linkify?: boolean;
}) => {
  const tokens = new MarkdownIt({ html: true, linkify }).parse(
    `| 意味 |\n| --- |\n| ${cell} |\n`,
    {},
  );
  const start = tokens.findIndex((token) => token.type === "td_open");
  const inline = defined(tokens[start + 1]);
  return { inline, meaning: textOf(inline).trim() };
};

/** セルを変換した結果と、描いた HTML を返却する */
const convert = async (cell: string) => {
  const { meaningMarkdownOf } = await loadMeaning();
  const { renderMarkdownValue } = await loadValue();
  const options = cellOf({ cell });
  const markdown = meaningMarkdownOf(options);
  return {
    markdown,
    meaning: options.meaning,
    html: renderMarkdownValue({ markdown: markdown ?? "" }),
  };
};

// 4 種の記法を保ち、範囲外の記法は文字のみにする（正常系）
test("test_meaning_markdown_of", async () => {
  // 実行
  const mark = await convert(
    "**HTML**で記載する `a \\| b`<br>2 行目の <b>補足</b>",
  );
  const range = await convert("- &lt;name&gt; の文");
  const arg = await convert("- &lt;name&gt; は **指定** ~~前~~<br>1. 次<br>");
  // 検証
  expect(mark.markdown).toBe("**HTML**で記載する `a | b`\\\n2 行目の 補足");
  expect(range.markdown).toBeUndefined();
  expect(plainText(arg.html.replaceAll("<br>", "\n"))).toBe(
    "- <name> は 指定 前\n1. 次",
  );
  expect(matches({ text: arg.html, pattern: /<strong>[^<]*/g })).toEqual([
    "<strong>指定",
  ]);
  expect(arg.html).not.toContain('role="list"');
  expect(arg.html).not.toContain("\\");
});

// 逆引用符を含む行内のコードを保つ（正常系）
test("test_meaning_markdown_of_when_code_has_backtick", async () => {
  // 実行・検証
  for (const [cell, code] of [
    ["値は `` a`b ``", "a`b"],
    ["値は `` ` ``", "`"],
  ] as const) {
    const { html } = await convert(cell);
    expect(/<code>([^<]*)<\/code>/.exec(html)?.[1]).toBe(code);
  }
});

// 記号として解釈される文字を打ち消す（正常系）
test("test_meaning_markdown_of_when_symbols", async () => {
  // 実行
  const { html, meaning } = await convert(
    "**太字** \\*a\\* a_b \\_a\\_ \\[x\\](y)",
  );
  // 検証
  expect(matches({ text: html, pattern: /<strong>/g })).toHaveLength(1);
  expect(html).not.toContain("<em>");
  expect(html).not.toContain("<a ");
  expect(plainText(html)).toBe(meaning);
});

// 自動リンクの URL の扱いを、解析器の設定によらず同じにする（正常系）
test("test_meaning_markdown_of_when_bare_url", async () => {
  // 準備
  const { meaningMarkdownOf } = await loadMeaning();
  const { renderMarkdownValue } = await loadValue();
  const cell = "**太字** https://example.com/a_b";
  // 実行
  const outputs = [true, false].map((linkify) =>
    meaningMarkdownOf(cellOf({ cell, linkify })),
  );
  // 検証
  expect(outputs[0]).toBeDefined();
  expect(outputs[0]).toBe(outputs[1]);
  expect(renderMarkdownValue({ markdown: outputs[0] ?? "" })).toContain(
    '<a href="https://example.com/a_b">https://example.com/a_b</a>',
  );
});

// 描いた文字が意味と違う場合は記法を保たない（正常系）
test("test_meaning_markdown_of_when_not_restorable", async () => {
  // 実行
  const { markdown } = await convert("<b>**「x」**</b>の");
  // 検証
  expect(markdown).toBeUndefined();
});

// <br> の前後に空白があるセルの記法を保つ（正常系）
test("test_meaning_markdown_of_when_space_around_br", async () => {
  // 実行
  const results = await Promise.all(
    [
      "**太字** の説明 <br> 2 行目",
      "**太字**<br>2 行目",
      "**太字** <br> - 項目",
    ].map(convert),
  );
  // 検証
  for (const { markdown, html } of results) {
    expect(markdown).toBeDefined();
    expect(matches({ text: html, pattern: /<strong>/g })).toHaveLength(1);
    expect(matches({ text: html, pattern: /<br>/g })).toHaveLength(1);
  }
  expect(results[2]?.html).toContain("<br>- 項目");
  expect(results[2]?.html).not.toContain('role="list"');
});
