import { expect, test } from "vitest";
import { createEnv, featuresOff } from "../../helpers/env.ts";
import { stripSourceLine } from "../../helpers/source-line.ts";

/** 解析の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadParser = () => import("../../../../src/render/parser.ts");

/** 描画の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadRender = () => import("../../../../src/render/index.ts");

/** 記法の機能を全てオフにした解析器で Markdown を HTML にする */
const parse = async (markdown: string): Promise<string> => {
  const { createParser } = await loadParser();
  const env = createEnv({ defaults: featuresOff() });
  return stripSourceLine(createParser().render(markdown, env));
};

// タスクリストの項目をチェックボックスにする（正常系）
test("test_create_parser_when_task_list", async () => {
  // 準備
  const markdown = "- [x] 済み\n- [ ] 未\n";
  // 実行
  const html = await parse(markdown);
  // 検証
  expect(html.match(/<li class="task-list-item">/g)).toHaveLength(2);
  expect(html).toMatch(/<input type="checkbox" disabled checked\s*\/?>/);
  expect(html).toMatch(/<input type="checkbox" disabled\s*\/?>/);
  expect(html).not.toContain("[x]");
  expect(html).not.toContain("[ ]");
});

// www はリンクにし、スキームも www も無いドメインはリンクにしない（正常系）
test("test_create_parser_when_autolink", async () => {
  // 準備
  const markdown = "www.example.com と example.com と https://example.org\n";
  // 実行
  const html = await parse(markdown);
  // 検証
  expect(html.match(/<a /g)).toHaveLength(2);
  expect(html).toContain('href="http://www.example.com"');
  expect(html).toContain('href="https://example.org"');
});

// 取り消し線を del にする（正常系）
test("test_create_parser_when_strikethrough", async () => {
  // 準備
  const markdown = "~~削除する~~\n";
  // 実行
  const html = await parse(markdown);
  // 検証
  expect(html).toContain("<del>削除する</del>");
  expect(html).not.toContain("<s>");
});

// 表にスクリーンリーダー向けの名前と tabindex、セルに列名を付ける（正常系）
test("test_create_parser_when_table", async () => {
  // 準備
  const markdown = "## 変数\n\n| **列A** | 列B |\n| --- | --- |\n| 1 | 2 |\n";
  // 実行
  const html = await parse(markdown);
  // 検証
  expect(html).toContain('<table tabindex="0" aria-label="表: 変数">');
  expect(html).toMatch(/<td[^>]*data-label="列A"/);
  expect(html).toMatch(/<td[^>]*data-label="列B"/);
});

// 直前に見出しが無ければスクリーンリーダー向けの名前は「表」にする（正常系）
test("test_create_parser_when_table_without_heading", async () => {
  // 準備
  const markdown = "| 列A |\n| --- |\n| 1 |\n";
  // 実行
  const html = await parse(markdown);
  // 検証
  expect(html).toContain('<table tabindex="0" aria-label="表">');
});

// コードブロックの pre にスクリーンリーダー向けの名前と tabindex を付ける（正常系）
test("test_create_parser_when_code_block", async () => {
  // 準備
  const markdown = "```ts\nconst a = 1;\n```\n\n```\nplain\n```\n";
  // 実行
  const html = await parse(markdown);
  // 検証
  expect(html).toContain(
    '<pre tabindex="0" aria-label="コード: ts"><code class="language-ts">',
  );
  expect(html).toContain('<pre tabindex="0" aria-label="コード">');
});

// 情報文字列に " があっても、コードブロックのスクリーンリーダー向けの名前が途中で切れない（正常系）
test("test_create_parser_when_info_has_quote", async () => {
  // 準備
  const markdown = '```ts"x\nconst a = 1;\n```\n';
  // 実行
  const html = await parse(markdown);
  // 検証
  expect(html).toContain('aria-label="コード: ts&quot;x"');
});

// base64 の SVG の data: URL を画像にする（正常系）
test("test_create_parser_when_svg_data_image", async () => {
  // 準備
  const url = `data:image/svg+xml;base64,${btoa("<svg/>")}`;
  const markdown = [
    `![図](${url})`,
    `![図](${url}#only-dark)`,
    "![図][a]",
    `[a]: ${url}`,
    "",
  ].join("\n\n");
  // 実行
  const html = await parse(markdown);
  // 検証
  const sources = [...html.matchAll(/<img [^>]*src="([^"]*)"/g)].map(
    (match) => match[1],
  );
  expect(sources).toEqual([url, `${url}#only-dark`, url]);
  expect(html).not.toContain("![");
  expect(html).not.toContain("[a]:");
});

// 許可する構造でない URL は画像にもリンクにもしない（異常系）
test("test_create_parser_when_link_forbidden", async () => {
  // 準備
  const sources = [
    "![図](data:image/svg+xml,%3Csvg/%3E)",
    "![図](data:text/html;base64,PHA+)",
    "[押す](javascript:alert(1))",
  ];
  // 実行
  const html = await parse(sources.join("\n\n"));
  // 検証
  expect(html).not.toContain("<img");
  expect(html).not.toContain("<a ");
  for (const source of sources) {
    expect(html).toContain(source);
  }
});

// ブロックと行内のマーカーを行の番号つきで取得する（正常系）
test("test_find_marks", async () => {
  // 準備
  const { findMarks } = await loadParser();
  const markdown = [
    "# タイトル",
    "",
    "<!-- tabz -->",
    "",
    "段落",
    '続き <!-- note: {"text": "a"} --> と <!-- /note -->',
    "",
  ].join("\n");
  // 実行
  const marks = findMarks(markdown);
  // 検証
  expect(marks).toEqual([
    { name: "tabz", line: 3 },
    { name: "note", line: 6 },
    { name: "note", line: 6 },
  ]);
});

// コードブロックとインラインコードの中のマーカーは取得しない（正常系）
test("test_find_marks_when_code", async () => {
  // 準備
  const { findMarks } = await loadParser();
  const markdown = [
    "```markdown",
    "<!-- tabz -->",
    "```",
    "",
    "段落 `<!-- tabz -->`",
    "",
  ].join("\n");
  // 実行
  const marks = findMarks(markdown);
  // 検証
  expect(marks).toEqual([]);
});

// 複数行の HTML のブロックの中のマーカーの行を数える（正常系）
test("test_find_marks_when_multiline_block", async () => {
  // 準備
  const { findMarks } = await loadParser();
  const markdown = ["# タイトル", "<div>", "<!-- tabz -->", "</div>", ""].join(
    "\n",
  );
  // 実行
  const marks = findMarks(markdown);
  // 検証
  expect(marks).toEqual([{ name: "tabz", line: 3 }]);
});

// 表のセルの中のマーカーの行を行の番号で返却する（正常系）
test("test_find_marks_when_table_cell", async () => {
  // 準備
  const { findMarks } = await loadParser();
  const markdown = [
    "| a | b |",
    "| --- | --- |",
    "| 1 <!-- tabz --> | 2 |",
    "",
  ].join("\n");
  // 実行
  const marks = findMarks(markdown);
  // 検証
  expect(marks).toEqual([{ name: "tabz", line: 3 }]);
});

// 前に複数行の行内の HTML があるマーカーの行を数える（正常系）
test("test_find_marks_when_multiline_inline_html", async () => {
  // 準備
  const { findMarks } = await loadParser();
  const markdown = ["p <a", 'href="x">l</a> <!-- c -->', ""].join("\n");
  // 実行
  const marks = findMarks(markdown);
  // 検証
  expect(marks).toEqual([{ name: "c", line: 2 }]);
});

// ブロックごとに始まる行の 0 始まりの番号を付ける（正常系）
test("test_mark_source_lines", async () => {
  // 準備
  const { render } = await loadRender();
  const markdown = [
    "# 見出し",
    "",
    "段落",
    "",
    "- 項目 A",
    "- 項目 B",
    "",
    "> 引用",
    "",
    "---",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toMatch(/<h1[^>]*data-source-line="0"/);
  expect(html).toMatch(/<p[^>]*data-source-line="2"/);
  expect(html).toMatch(/<ul[^>]*data-source-line="4"/);
  expect(html).toMatch(/<li[^>]*data-source-line="4"/);
  expect(html).toMatch(/<li[^>]*data-source-line="5"/);
  expect(html).toMatch(/<blockquote[^>]*data-source-line="7"/);
  expect(html).toMatch(/<hr[^>]*data-source-line="9"/);
});

// 表と表の行、コードブロックに付ける（正常系）
test("test_mark_source_lines_when_table_and_code", async () => {
  // 準備
  const { render } = await loadRender();
  const markdown = [
    "| a | b |",
    "| --- | --- |",
    "| 1 | 2 |",
    "| 3 | 4 |",
    "",
    "```ts",
    "const x = 1;",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toMatch(/<table[^>]*data-source-line="0"/);
  expect(html).toMatch(/<tr[^>]*data-source-line="2"/);
  expect(html).toMatch(/<tr[^>]*data-source-line="3"/);
  expect(html).toMatch(
    /<div(?=[^>]*class="mdmark-code")[^>]*data-source-line="5"/,
  );
});

// マーカーの範囲を囲む要素と注意書きに開きのマーカーの行を付け、中のブロックにもそれぞれの行を付ける（正常系）
test("test_mark_source_lines_when_mark_range", async () => {
  // 準備
  const { render } = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "data"} -->',
    "",
    "| a | b |",
    "| --- | --- |",
    "| 1 | 2 |",
    "<!-- /table -->",
    "",
    "> [!NOTE]",
    "> 注意",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toMatch(/<[a-z]+[^>]*data-source-line="0"/);
  expect(html).toMatch(/<table[^>]*data-source-line="2"/);
  expect(html).toMatch(/<[a-z]+[^>]*data-source-line="7"/);
});

// 文書に記載した生の HTML のブロックは変えない（正常系）
test("test_mark_source_lines_when_raw_html", async () => {
  // 準備
  const { render } = await loadRender();
  const markdown = '<div class="x">地</div>\n';
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toContain("地");
  expect(html).not.toContain("data-source-line");
});

// 本文の id: のリンク（正常系）
test("test_resolve_id_links", async () => {
  // 準備
  const { render } = await loadRender();
  const resolveIdLink = (href: string) =>
    href.startsWith("id:SC-")
      ? `https://docs.example.com/${href.slice("id:".length)}`
      : undefined;
  // 実行
  const html = render({
    markdown: "[仕様](id:SC-1) と [無い](id:unknown)\n",
    resolveIdLink,
  });
  // 検証
  const anchors = html.match(/<a\b[^>]*>/g) ?? [];
  expect(anchors).toHaveLength(2);
  expect(anchors[0]).toContain('href="https://docs.example.com/SC-1"');
  expect(anchors[1]).not.toContain("href=");
});

// 本文の id: のリンクは、記載した文字のまま関数に指定する（正常系）
test("test_resolve_id_links_when_encoded_characters", async () => {
  // 準備
  const { render } = await loadRender();
  const received: string[] = [];
  const resolveIdLink = (href: string) => {
    received.push(href);
    return `https://docs.example.com/${href.slice("id:".length)}`;
  };
  // 実行
  const html = render({
    markdown: "[一覧](id:SC-1#scenarios[正常シナリオ])\n",
    resolveIdLink,
  });
  // 検証
  expect(received).toEqual(["id:SC-1#scenarios[正常シナリオ]"]);
  expect(html).toContain('href="https://docs.example.com/SC-1#scenarios');
});

/** 記法の機能を既定にした解析器で、1 つの改行の指定を付けて HTML にする */
const parseBreaks = async ({
  markdown,
  breaks,
}: {
  markdown: string;
  breaks?: boolean;
}): Promise<string> => {
  const { createParser } = await loadParser();
  const env = createEnv(breaks === undefined ? {} : { breaks });
  return stripSourceLine(createParser().render(markdown, env));
};

/** HTML の中の `<br>` の数 */
const breakCount = (html: string): number => html.match(/<br\b/g)?.length ?? 0;

// env の指定で、1 つの改行を br にする（正常系）
test.each([
  { name: "段落", markdown: "一行目\n二行目\n" },
  { name: "項目", markdown: "- 一行目\n  二行目\n" },
  { name: "引用", markdown: "> 一行目\n> 二行目\n" },
  { name: "注意書き", markdown: "> [!NOTE]\n> 一行目\n> 二行目\n" },
  { name: "脚注", markdown: "本文^[一行目\n二行目]\n" },
])("test_create_parser_when_breaks ($name)", async ({ name, markdown }) => {
  // 準備・実行
  const enabled = await parseBreaks({ markdown, breaks: true });
  const omitted = await parseBreaks({ markdown });
  // 検証（脚注は、ツールチップと一覧の 2 か所に描く）
  expect(breakCount(enabled)).toBe(name === "脚注" ? 2 : 1);
  expect(breakCount(omitted)).toBe(0);
  if (name === "注意書き") {
    const title = /<[^>]*markdown-alert-title[^>]*>[\s\S]*?<\/p>/;
    expect(enabled).toContain("markdown-alert-note");
    expect(title.exec(enabled)?.[0]).toBe(title.exec(omitted)?.[0]);
  }
});

// 改行を重ねる位置では br を追加しない（正常系）
test.each([
  { name: "br の後", markdown: "一行目<br>\n二行目\n", count: 1 },
  { name: "閉じた br の後", markdown: "一行目<br/>\n二行目\n", count: 1 },
  { name: "空白 2 つ", markdown: "一行目  \n二行目\n", count: 1 },
  { name: "バックスラッシュ", markdown: "一行目\\\n二行目\n", count: 1 },
  {
    name: "動画と音声を挟む",
    markdown: "前の行\n![動画](a.mp4)\n![音声](a.mp3)\n後の行\n",
    count: 1,
  },
  { name: "動画の前だけ", markdown: "前の行\n![動画](a.mp4)\n", count: 0 },
  { name: "動画の後だけ", markdown: "![動画](a.mp4)\n後の行\n", count: 0 },
  { name: "コードブロック", markdown: "```text\n一\n二\n```\n", count: 0 },
])(
  "test_create_parser_when_breaks_not_added ($name)",
  async ({ markdown, count }) => {
    // 準備・実行
    const html = await parseBreaks({ markdown, breaks: true });
    // 検証
    expect(breakCount(html)).toBe(count);
  },
);
