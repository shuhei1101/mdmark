import { expect, test } from "vitest";
import {
  findTags,
  innerHtml,
  matches,
  plainText,
  startTags,
} from "../../helpers/html.ts";
import { VALUE_STATES } from "../../helpers/markdown-values.ts";

/** Markdown の値の部品を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadValue = () =>
  import("../../../../src/markdown-value/markdown-value.part.ts");

/** 開始タグの名前を重なり無く返却する */
const tagNames = (html: string): string[] => [
  ...new Set(
    startTags(html).map((tag) => /^<([a-z0-9]+)/.exec(tag)?.[1] ?? ""),
  ),
];

// 部品設計の状態ごとの構造を返却する（正常系）
test("test_render_markdown_value", async () => {
  // 準備
  const { renderMarkdownValue } = await loadValue();
  // 実行
  const normal = renderMarkdownValue(VALUE_STATES.Default);
  const blocks = renderMarkdownValue(VALUE_STATES.Blocks);
  const nested = renderMarkdownValue(VALUE_STATES.Nested);
  // 検証
  for (const html of [normal, blocks, nested]) {
    expect(html.startsWith('<span class="mdmark-value">')).toBe(true);
    for (const name of tagNames(html)) {
      expect(["span", "strong", "em", "code", "a", "br"]).toContain(name);
    }
  }
  expect(normal).toContain("<strong>記録</strong>");
  expect(normal).toContain('<a href="https://example.com/workspace">');
  expect(matches({ text: blocks, pattern: /data-marker="([^"]*)"/g })).toEqual([
    'data-marker="3."',
    'data-marker="4."',
  ]);
  expect(blocks).toContain('role="blockquote"');
  expect(findTags({ html: blocks, needle: "mdmark-value-code" })).toHaveLength(
    1,
  );
  const outer = innerHtml({ html: nested, needle: 'role="list"' });
  const items = outer.split(/(?=<span class="mdmark-value-item")/);
  expect(items[1]).toContain('role="listitem"');
  expect(items[1]).toContain('role="list"');
});

// 段落の中の改行を、引数で空白か改行にする（正常系）
test("test_render_markdown_value_when_breaks", async () => {
  // 準備
  const { renderMarkdownValue } = await loadValue();
  // 実行・検証
  const soft = "1 行目\n2 行目";
  expect(renderMarkdownValue({ markdown: soft })).toContain("1 行目 2 行目");
  expect(renderMarkdownValue({ markdown: soft, breaks: true })).toContain(
    "1 行目<br>2 行目",
  );
  for (const markdown of ["1 行目  \n2 行目", "1 行目\\\n2 行目"]) {
    for (const breaks of [false, true]) {
      expect(renderMarkdownValue({ markdown, breaks })).toContain(
        "1 行目<br>2 行目",
      );
    }
  }
});

// 範囲外の記法と HTML を記載した文字のまま出す（正常系）
test("test_render_markdown_value_when_unsupported", async () => {
  // 準備
  const { renderMarkdownValue } = await loadValue();
  const parts = [
    "# 見出し",
    "下線の見出し\n===",
    "| 項目 | 値 |\n| --- | --- |",
    "***",
    "![図](a.png)",
    "![図](https://example.com/a.png)",
    "~~取り消し~~",
    "[参照]: https://example.com/",
    "本文[^1]",
    "<!-- toc -->",
    "<b>x</b>",
    "&amp;",
    "    字下げ",
  ];
  // 実行・検証
  for (const markdown of parts) {
    const html = renderMarkdownValue({ markdown, breaks: true });
    const text = plainText(html.replaceAll("<br>", "\n"));
    expect(text).toBe(markdown.trim());
    for (const name of ["img", "del", "s", "b", "h1", "table", "hr"]) {
      expect(tagNames(html)).not.toContain(name);
    }
    expect(html).not.toContain("mdmark-value-code");
  }
  // 画像の記載の中の URL は、リンクにしない
  const image = renderMarkdownValue({
    markdown: "![図](https://example.com/a.png)",
  });
  expect(tagNames(image)).not.toContain("a");
  // タスクリストは、箇条書きの項目に `[ ]` の文字を残す
  const task = renderMarkdownValue({ markdown: "- [ ] 項目" });
  expect(plainText(task)).toBe("[ ] 項目");
  expect(tagNames(task)).not.toContain("input");
});

// 許可するリンク先のみをリンクにする（正常系）
test("test_render_markdown_value_when_link", async () => {
  // 準備
  const { renderMarkdownValue } = await loadValue();
  const render = (markdown: string): string =>
    renderMarkdownValue({ markdown });
  // 実行・検証
  expect(render('[a](https://example.com "タイトル")')).toContain(
    '<a href="https://example.com" title="タイトル">a</a>',
  );
  for (const markdown of ["<https://example.com>", "https://example.com"]) {
    expect(render(markdown)).toContain(
      '<a href="https://example.com">https://example.com</a>',
    );
  }
  expect(render("[b](./x.md)")).toContain('<a href="./x.md">b</a>');
  for (const [markdown, text] of [
    ["[c](id:X)", "c"],
    ["[d](javascript:alert(1))", "[d](javascript:alert(1))"],
    ["www.example.com", "www.example.com"],
  ] as const) {
    expect(render(markdown)).not.toContain("<a ");
    expect(plainText(render(markdown))).toBe(text);
  }
});

// 関数が返却したリンク先を検査してから出す（正常系）
test("test_render_markdown_value_when_resolve_href", async () => {
  // 準備
  const { renderMarkdownValue } = await loadValue();
  const hrefs: Record<string, string | undefined> = {
    "id:A": "/docs/a",
    "id:B": undefined,
    "id:C": "javascript:alert(1)",
  };
  // 実行
  const html = renderMarkdownValue({
    markdown: "[a](id:A) [b](id:B) [c](id:C)",
    resolveHref: (href) => hrefs[href],
  });
  // 検証
  expect(matches({ text: html, pattern: /<a [^>]*>/g })).toEqual([
    '<a href="/docs/a">',
  ]);
  expect(plainText(html)).toBe("a b c");
});

// フォーカスを受ける要素を出さない（正常系）
test("test_render_markdown_value_when_not_interactive", async () => {
  // 準備
  const { renderMarkdownValue } = await loadValue();
  // 実行
  const html = renderMarkdownValue({
    markdown: "[前の**太字**](https://example.com)\n\n```\ncode\n```",
    interactive: false,
  });
  // 検証
  expect(html).not.toContain("<a ");
  expect(html).not.toContain("tabindex");
  expect(html).not.toContain('role="group"');
  expect(html).toContain("前の<strong>太字</strong>");
  expect(html).toContain("mdmark-value-code");
});

// 文字・コード・リンク先・タイトルをエスケープする（正常系）
test("test_render_markdown_value_when_escaped", async () => {
  // 準備
  const { renderMarkdownValue } = await loadValue();
  // 実行
  const html = renderMarkdownValue({
    markdown: [
      "<script>1</script> `<script>2</script>`",
      "",
      "```",
      "<script>3</script>",
      "```",
      "",
      `[a](<https://example.com/"x> 'b"c')`,
    ].join("\n"),
    // markdown-it が符号化した引用符を戻し、属性のエスケープのみを確認する
    resolveHref: (href) => decodeURI(href),
  });
  // 検証
  expect(html).not.toContain("<script");
  expect(matches({ text: html, pattern: /&lt;script&gt;/g })).toHaveLength(3);
  expect(html).toContain('href="https://example.com/&quot;x"');
  expect(html).toContain('title="b&quot;c"');
});

// 空の値では何も出さない（正常系）
test("test_render_markdown_value_when_empty", async () => {
  // 準備
  const { renderMarkdownValue } = await loadValue();
  // 実行・検証
  expect(renderMarkdownValue({ markdown: "" })).toBe("");
  expect(renderMarkdownValue({ markdown: " \n " })).toBe("");
});
