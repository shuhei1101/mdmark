import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type BrowserType, chromium, type Locator, webkit } from "playwright";
import { expect, inject, test, vi } from "vitest";
import type * as IndexModule from "../../../src/index.ts";
import type { MdmarkAlias, MdmarkIndex } from "../../../src/index.ts";
import { itemsOf } from "../../checked.ts";
import { unchecked } from "../../unchecked.ts";
import {
  INQUIRY_COUNT_TEXT,
  LENGTH_TIME_TEXT,
  REPLY_KIND_TEXT,
  wrapHtml,
} from "../../unit/helpers/charts.ts";
import {
  INQUIRY_SEQ_TEXT,
  INQUIRY_TEXT,
  REPLY_TIME_TEXT,
  STRENGTH_TEXT,
  wrapDirective,
} from "../../unit/helpers/diagrams.ts";
import { erText, shopEr } from "../../unit/helpers/er.ts";
import {
  findTag,
  findTags,
  innerHtml,
  matches,
  outerHtml,
  plainText,
} from "../../unit/helpers/html.ts";
import {
  ARCH as MAP_ARCH,
  C4 as MAP_C4,
  C4_COMPONENT as MAP_C4_COMPONENT,
  C4_CONTAINER as MAP_C4_CONTAINER,
  C4_DEPLOYMENT as MAP_C4_DEPLOYMENT,
  C4_DYNAMIC as MAP_C4_DYNAMIC,
  CLASS as MAP_CLASS,
  DATA as MAP_DATA,
  ER as MAP_ER,
  ER_DATA as MAP_ER_DATA,
  FLOW as MAP_FLOW,
  SEQUENCE as MAP_SEQUENCE,
  STATE as MAP_STATE,
  mapRange,
} from "../../unit/helpers/map.ts";
import { stripSourceLine } from "../../unit/helpers/source-line.ts";
import { recordAt, valueAt } from "../../value-at.ts";
import { useBrowser, useTempDirs, writeFiles } from "../cli.ts";
import {
  ALIAS_EXPECTED_HTML,
  ALIAS_MARKDOWN,
  ALIASES,
  AVOID_DOC_ID,
  AVOID_EXPECTED_HTML,
  AVOID_INDEX,
  AVOID_MARKDOWN,
  DOC_ID,
  EXPECTED_HTML,
  INDEX,
  MARKDOWN,
  REFERENCES,
} from "./index-render.ts";
import {
  REQUIRED_TREE_HEADS,
  REQUIRED_TREES,
  TREE_WITHOUT_REQUIRED,
} from "./required-trees.ts";

type Built = Pick<typeof IndexModule, "render" | "registerExtension">;

const createTempDir = useTempDirs();
const browser = useBrowser(createTempDir);

/** ビルドした配布物を Node で読み込む */
const loadBuilt = async (): Promise<Built> => {
  const url = pathToFileURL(join(inject("builtRoot"), "dist", "index.js")).href;
  return unchecked(await import(url));
};

/** ビルドした配布物を Node で読み込み、`render` をそのまま返却する */
const loadRawRender = async (): Promise<Built["render"]> => {
  return (await loadBuilt()).render;
};

/** ビルドした配布物を Node で読み込み、元の行番号の属性を取り除いた出力を返却する `render` を返却する。元の行番号以外の出力を比べるテストが使用する */
const loadRender = async (): Promise<Built["render"]> => {
  const render = await loadRawRender();
  return (options) => stripSourceLine(render(options));
};

/** HTML 文字列の中の、指定した要素の開始タグを全て返却する */
const startTags = ({
  html,
  tagName,
}: {
  html: string;
  tagName: string;
}): string[] => {
  return html.match(new RegExp(`<${tagName}(?:\\s[^>]*)?>`, "g")) ?? [];
};

// DOM を使用せずに Markdown を HTML 文字列にする（正常系）
test("test_normal", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "# 見出し",
    "",
    "段落",
    "",
    "- 項目",
    "",
    "| 列A | 列B |",
    "| --- | ---: |",
    "| 1 | 2 |",
    "",
    "```ts",
    "const a = 1;",
    "```",
    "",
    // リンク 1 つだけの段落はカードにするため、文の中にリンクを配置する
    "詳しくは [リンク](https://example.com/page) を確認する。",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(typeof document).toBe("undefined");
  for (const expected of [
    "<p>",
    "<ul>",
    "<table",
    '<code class="language-ts"',
    '<a href="https://example.com/page">',
  ]) {
    expect(html).toContain(expected);
  }
  expect(html).toMatch(/<h1[^>]* id="/);
  expect(html).toMatch(/<pre[^>]*><code class="language-ts"[^>]*>/);
  expect(
    startTags({ html, tagName: "td" }).map(
      (tag) => /data-label="([^"]*)"/.exec(tag)?.[1],
    ),
  ).toEqual(["列A", "列B"]);
  const alignedTags = [
    ...startTags({ html, tagName: "th" }),
    ...startTags({ html, tagName: "td" }),
  ].filter((tag) => tag.includes("mdmark-align-right"));
  expect(alignedTags).toHaveLength(2);
  expect(html).toMatch(/<th[^>]*mdmark-align-right[^>]*>列B<\/th>/);
  expect(html).not.toContain("style=");
  expect(html).not.toContain('class="mdmark"');
});

// タスクリスト・取り消し線・www の自動リンクを GitHub と同じ要素にする（正常系）
test("test_normal_when_gfm_extensions", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "- [x] 済み",
    "- [ ] 未",
    "",
    "~~削除する~~",
    "",
    "www.example.com と example.com",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const items = html.split("<li").slice(1);
  expect(items).toHaveLength(2);
  expect(items[0]).toContain("済み");
  expect(items[0]).toMatch(
    /<input[^>]*type="checkbox"[^>]*disabled[^>]*checked/,
  );
  expect(items[1]).toContain("未");
  expect(items[1]).not.toContain("checked");
  expect(startTags({ html, tagName: "li" })).toEqual([
    '<li class="task-list-item">',
    '<li class="task-list-item">',
  ]);
  expect(html).toContain("<del>削除する</del>");
  expect(html).toContain('href="http://www.example.com"');
  expect(startTags({ html, tagName: "a" })).toHaveLength(1);
});

// マーカーのコメントと、文書に記載したスクリプト・style を出力から落とす（正常系）
test("test_normal_when_marks_and_scripts", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- features: {"a": true, "b": false} -->',
    "",
    '<!-- unknown: {"size": 1} -->',
    "",
    "<script>SCRIPT_TEXT</script>",
    "",
    '<a onclick="x" href="#top">押す</a> <a href="javascript:x">js</a>',
    "",
    '<p style="position:fixed">style</p>',
    "",
    '<input type="text" value="x">',
    "",
    "<details><summary>s</summary>b</details>",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  for (const dropped of [
    "<!--",
    "features",
    "unknown",
    "<script",
    "onclick",
    "javascript:",
    "style=",
    "SCRIPT_TEXT",
  ]) {
    expect(html, dropped).not.toContain(dropped);
  }
  expect(html).toMatch(/<input type="checkbox" disabled ?\/?>/);
  expect(html).not.toContain("value=");
  expect(html).toContain("<details>");
  expect(html).toContain("<summary>");
});

// 外部ライブラリのマーカーを、読み込み中のマーカーの場所の要素に置き換える。モジュールは読み込まない（正常系）
test("test_normal_when_library_mark", async () => {
  // 準備
  const render = await loadRender();
  const markdown =
    '前の段落\n\n<!-- test-lib: {"label": "a b", "size": 2} -->\n\n後の段落\n';
  const config = {
    libraries: { "test-lib": "https://example.invalid/test-lib.js" },
  };
  // 実行
  const html = render({ markdown, config });
  // 検証
  expect(html).toContain(
    '<div class="mdmark-embed" data-mdmark-slot="test-lib" data-mdmark-args="{&quot;label&quot;:&quot;a b&quot;,&quot;size&quot;:2}" role="status">図を読み込んでいます</div>',
  );
  expect(html).toContain("<p>前の段落</p>");
  expect(html).toContain("<p>後の段落</p>");
  expect(html).not.toContain("example.invalid");
});

// 記法のマーカーと記載方法を、スクリプト無しで中身を読み込める HTML にする（正常系）
test("test_normal_when_syntax", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "<!-- toc -->",
    "",
    '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {}}}, "collapse": {"open": false}} -->',
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "| b | 2 |",
    "| c | 3 |",
    "",
    "<!-- /table -->",
    "",
    '<!-- tabs: {"group": "os"} -->',
    "",
    "### macOS",
    "",
    "macOS の手順",
    "",
    "### Windows",
    "",
    "Windows の手順",
    "",
    "<!-- /tabs -->",
    "",
    "> [!WARNING]",
    "> 警告の本文",
    "",
    "> [!NOTE]-",
    "> 補足の本文",
    "",
    "<!-- steps -->",
    "",
    "1. 一つ目",
    "2. 二つ目",
    "3. 三つ目",
    "",
    "<!-- /steps -->",
    "",
    "```tree",
    "src/",
    "└── index.ts",
    "```",
    "",
    "`badge:v1`",
    "",
    "## 補足",
    "",
    '<!-- section: {"open": false} -->',
    "",
    "セクションの本文",
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    "| x | 1 |",
    "| y | 2 |",
    "",
    '<!-- row-detail: {"at": 1} -->',
    "",
    "詳細の段落",
    "",
    "<!-- /row-detail -->",
    "",
    '<!-- fig: {"id": "arch"} -->',
    "",
    '![構成](a.png "全体の構成")',
    "",
    "[図](#fig-arch)",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toMatch(
    /<nav class="mdmark-toc" aria-label="目次">[\s\S]*<a href="#補足">補足<\/a>[\s\S]*<\/nav>/,
  );
  expect(html).toMatch(
    /<div class="mdmark-table" data-kind="data" data-features="sort pin filter resize" data-filter="0:select"><div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">表（3 行）<\/span><\/p><details class="mdmark-table-details"><summary aria-label="表（3 行）"><\/summary><div class="mdmark-fold-body">/,
  );
  expect(html).not.toMatch(/<details class="mdmark-table-details"[^>]*\sopen/);
  expect(html).toContain('<div class="mdmark-tabs" data-group="os">');
  expect(html.match(/<div class="mdmark-tab-panel">/g)).toHaveLength(2);
  expect(html).toContain('<p class="mdmark-tab-title">macOS</p>');
  expect(html).toContain('<p class="mdmark-tab-title">Windows</p>');
  expect(html).not.toMatch(/\shidden[\s>=]/);
  expect(html).not.toContain("<h3");
  expect(html).toContain('<div class="markdown-alert markdown-alert-warning">');
  expect(html).toContain(
    '<p class="markdown-alert-title"><span class="mdmark-label-text">警告</span></p>',
  );
  expect(html).not.toContain("[!WARNING]");
  expect(html).toContain(
    '<div class="markdown-alert markdown-alert-note mdmark-fold"><p class="markdown-alert-title mdmark-fold-title"><span class="mdmark-label-text">補足</span></p><details class="mdmark-alert-details">',
  );
  expect(html).toContain('<ol class="mdmark-steps">');
  expect(html).toContain('<div class="mdmark-tree"');
  expect(html).toContain(
    '<ul class="mdmark-tree-list" aria-label="ファイルツリー">',
  );
  expect(html).toContain(
    '<li class="mdmark-tree-folder"><span class="mdmark-tree-row"><span class="mdmark-tree-name">src/</span>',
  );
  expect(html).toContain(
    '<li class="mdmark-tree-file" data-file-icon="file-code"><span class="mdmark-tree-row"><span class="mdmark-tree-name">index.ts</span>',
  );
  expect(html).toContain('<span class="mdmark-badge">v1</span>');
  expect(html).not.toContain("badge:");
  expect(html).toMatch(
    /<div class="mdmark-section-body" id="section-補足" data-section="closed">[\s\S]*セクションの本文/,
  );
  expect(html).toMatch(
    /<tr class="mdmark-row-detail" data-row="1"[^>]*><td colspan="2">\s*<p>詳細の段落<\/p>/,
  );
  expect(html.slice(html.lastIndexOf("</table>"))).not.toContain("詳細の段落");
  expect(html).toContain(
    '<figure class="mdmark-figure mdmark-image" id="fig-arch">',
  );
  expect(html).toContain(
    '<figcaption class="mdmark-figure-caption"><b>図 1</b>全体の構成</figcaption>',
  );
  expect(html).toContain('<a href="#fig-arch">図 1</a>');
  for (const absent of ["<!--", "<svg", "<button"]) {
    expect(html, absent).not.toContain(absent);
  }
});

// 見出しに GitHub と同じ規則の ID と、その ID へのリンクを付ける（正常系）
test("test_normal_when_headings", async () => {
  // 準備
  const render = await loadRender();
  const markdown = "# Hello, World!\n\n## 使用方法\n\n## 使用方法\n";
  // 実行
  const html = render({ markdown });
  // 検証
  const ids = [...html.matchAll(/<h[1-6][^>]*\sid="([^"]*)"/g)].map(
    (match) => match[1],
  );
  expect(ids).toEqual(["hello-world", "使用方法", "使用方法-1"]);
  for (const [id, text] of [
    ["hello-world", "Hello, World!"],
    ["使用方法", "使用方法"],
    ["使用方法-1", "使用方法"],
  ]) {
    expect(html).toContain(
      `<a class="mdmark-anchor" href="#${String(id)}" aria-label="「${String(text)}」へのリンク">`,
    );
  }
});

// 見出しの末尾の {#名前} を ID にし、名前と文字の ID の重なりと名前どうしの重なりを扱う（正常系（見出しの名前））
test("test_normal_when_heading_named", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "## メモ",
    "",
    "## 案 A {#メモ}",
    "",
    "## メモ {#memo-c}",
    "",
    "## 案 B {#memo-c}",
    "",
    "## 空 {#}",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証: ID は名前を先に付け、文字から作る ID は重ならないようにずらす
  const ids = [...html.matchAll(/<h2[^>]*\sid="([^"]*)"/g)].map(
    (match) => match[1],
  );
  expect(ids).toEqual(["メモ-1", "メモ", "memo-c", "案-b", "空-"]);
  // 検証: 見出しの文字とアンカーの名前から {#名前} を除く
  const labels = [
    ...html.matchAll(
      /<a class="mdmark-anchor" href="#[^"]*" aria-label="「([^」]*)」へのリンク">/g,
    ),
  ].map((match) => match[1]);
  expect(labels).toEqual(["メモ", "案 A", "メモ", "案 B", "空 {#}"]);
  const texts = [...html.matchAll(/<h2[^>]*>([^<]*)</g)].map(
    (match) => match[1],
  );
  expect(texts).toEqual(["メモ", "案 A", "メモ", "案 B", "空 {#}"]);
  // 検証: 重なった名前の見出しの直前に記載の警告が 1 つだけある
  const warnings = [
    ...html.matchAll(/<div class="mdmark-syntax-warning" role="note">/g),
  ];
  expect(warnings).toHaveLength(1);
  const warningAt = warnings[0]?.index ?? -1;
  const headingAt = html.indexOf('id="案-b"');
  expect(warningAt).toBeGreaterThan(html.indexOf('id="memo-c"'));
  expect(warningAt).toBeLessThan(headingAt);
  const warning = html.slice(warningAt, headingAt);
  expect(warning).toContain("memo-c");
  expect(warning).toContain("別の名前にしてください");
});

// オフの記法はマーカーを取り除き、記載した Markdown を普通の Markdown として描く（正常系）
test("test_normal_when_syntax_features_disabled", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- features: {"table": false, "callout": false, "anchors": false} -->',
    "",
    '<!-- table: {"kind": "data"} -->',
    "",
    "| 列 |",
    "| --- |",
    "| 値 |",
    "",
    "<!-- /table -->",
    "",
    "> [!WARNING]",
    "> 引用",
    "",
    "## 使用方法",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toContain("<table");
  expect(html).not.toContain("mdmark-table");
  expect(html).toContain("<blockquote>");
  expect(html).not.toContain("markdown-alert");
  expect(html).toMatch(/<h2[^>]*\sid="使用方法"/);
  expect(html).not.toContain("mdmark-anchor");
  expect(html).not.toContain("<!--");
});

// 読み込めない指定の箇所に記載の警告を配置し、読み込めた指定で本文を描く（正常系）
test("test_normal_when_syntax_errors", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "unknown", "features": {"sort": {}}} -->',
    "",
    "| a |",
    "| --- |",
    "| 1 |",
    "",
    "<!-- /table -->",
    "",
    "<!-- tabs -->",
    "",
    "見出しの無い範囲",
    "",
    "<!-- /tabs -->",
    "",
    '<!-- tabs: {"group": "", "grop": "os", "fold": true} -->',
    "",
    "### macOS",
    "",
    "macOS の手順",
    "",
    "### Windows",
    "",
    "Windows の手順",
    "",
    "<!-- /tabs -->",
    "",
    "[図](#fig-missing)",
    "",
    '<!-- table: {"kind": "data"} -->',
    "",
    "| b |",
    "| --- |",
    "| 2 |",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(
    html.match(/<div class="mdmark-syntax-warning" role="note">/g),
  ).toHaveLength(5);
  expect(
    html.match(/<p class="mdmark-syntax-warning-title">記載の警告<\/p>/g),
  ).toHaveLength(5);
  // 知らない種類 unknown は既定の種類で描き、選べる値を警告に出す
  expect(html).toContain('data-kind="default" data-features="sort pin resize"');
  const kindWarning = html.slice(0, html.indexOf("<table"));
  expect(kindWarning).toContain("kind");
  expect(kindWarning).toContain("unknown");
  expect(kindWarning).toContain("data");
  expect(kindWarning).toContain("plain");
  expect(html).toContain("<p>見出しの無い範囲</p>");
  // 見出しの無い範囲はタブにせず、読み込めない指定の範囲だけが組を持たないタブになる
  expect(html.match(/<div class="mdmark-tabs"/g)).toHaveLength(1);
  expect(html).toContain('<div class="mdmark-tabs">');
  expect(html).not.toContain("data-group");
  const tabsWarning = html.slice(
    html.lastIndexOf(
      '<div class="mdmark-syntax-warning"',
      html.indexOf('<div class="mdmark-tabs">'),
    ),
    html.indexOf('<div class="mdmark-tabs">'),
  );
  // マーカーの後ろの本文に、空の文字の group だけを出し、知らないキー grop と fold は無視する
  const tabsMessage = tabsWarning.slice(tabsWarning.indexOf("</code>"));
  expect(tabsMessage).toContain("<code>group</code>");
  expect(tabsMessage).toContain("1 文字以上の文字");
  expect(tabsMessage).not.toContain("grop");
  expect(tabsMessage).not.toContain("fold");
  expect(html).toContain('<a href="#fig-missing">図</a>');
  expect(html).toContain("<code>#fig-missing</code>");
  expect(html).toContain('data-kind="data"');
  expect(html).toContain("&lt;!-- /table --&gt;");
});

// 既定の種類と data の種類の表は data-features に resize を持ち、-resize の表と plain の表は持たない（正常系（列の幅の機能））
test("test_normal_when_table_resize", async () => {
  // 準備
  const render = await loadRender();
  const table = ["| 名前 | 説明 |", "| --- | --- |", "| りんご | 描画 |", ""];
  const marked = (mark: string): string[] => [
    `<!-- table: ${mark} -->`,
    "",
    ...table,
    "<!-- /table -->",
    "",
  ];
  const markdown = [
    ...table,
    ...marked('{"kind": "data"}'),
    ...marked('{"kind": "data", "features": {"resize": {"enabled": false}}}'),
    ...marked('{"kind": "plain"}'),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const features = [
    ...html.matchAll(
      /<div class="mdmark-table"[^>]*data-features(?:="([^"]*)")?/g,
    ),
  ].map((match) => (match[1] ?? "").split(" ").filter(Boolean));
  expect(features).toHaveLength(4);
  expect(features[0]).toEqual(expect.arrayContaining(["pin", "resize"]));
  expect(features[1]).toEqual(
    expect.arrayContaining(["sort", "pin", "filter", "resize"]),
  );
  expect(features[2]).not.toContain("resize");
  expect(features[3]).toEqual([]);
  expect(html).not.toContain("mdmark-col-resize");
});

// 表のマーカーの 5 つの機能と hide=・total= を data-* にコピーし、行に ID とリンクを付ける（正常系）
test("test_normal_when_table_features", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "## みかん",
    "",
    '<!-- table: {"kind": "data", "features": {"count": {}, "copy": {}, "rowlink": {}}, "columns": {"説明": {"hidden": true}, "数量": {"total": [{"calc": "sum"}]}}} -->',
    "",
    "| 名前 | 説明 | 数量 |",
    "| --- | --- | --- |",
    "| りんご | 描画を速くする | 1 |",
    "| みかん | 印刷を修正する | 2 |",
    "| みかん | 描画の崩れを修正する | 3 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toMatch(
    /<div class="mdmark-table" data-kind="data" data-features="sort pin filter resize count columns total copy rowlink"[^>]*data-hide="1"[^>]*data-total="2:sum"/,
  );
  expect(html).toContain('id="みかん"');
  const rowIds = startTags({ html, tagName: "tr" })
    .map((tag) => /\sid="([^"]*)"/.exec(tag)?.[1])
    .filter((id) => id !== undefined);
  expect(rowIds).toEqual(["りんご", "みかん-1", "みかん-2"]);
  const anchors = startTags({ html, tagName: "a" }).filter((tag) =>
    tag.includes("mdmark-row-anchor"),
  );
  expect(anchors).toHaveLength(3);
  expect(anchors[1]).toContain('href="#みかん-1"');
  expect(anchors[1]).toContain('aria-label="「みかん」の行へのリンク"');
  expect(html).not.toContain("<tfoot");
  expect(html).not.toContain("<button");
  expect(html).not.toContain("<!--");
});

// 読み込めない集計・隠す列と、機能を付けていない表のキーを記載の警告にして適用しない（正常系）
test("test_normal_when_table_feature_errors", async () => {
  // 準備
  const render = await loadRender();
  const table = [
    "| 名前 | 数量 | 単価 |",
    "| --- | --- | --- |",
    "| a | 1 | 2 |",
    "",
    "<!-- /table -->",
    "",
  ];
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"数量": {"total": [{"calc": "max"}]}, "価格": {"total": [{"calc": "sum"}]}, "単価": {"total": [{"calc": "avg"}]}, "備考": {"hidden": true}, "名前": {"hidden": true}}} -->',
    "",
    ...table,
    '<!-- table: {"kind": "data", "features": {"total": {"enabled": false}, "columns": {"enabled": false}}, "columns": {"数量": {"total": [{"calc": "sum"}]}, "単価": {"hidden": true}}} -->',
    "",
    ...table,
    '<!-- table: {"kind": "data", "features": {"total": {}}} -->',
    "",
    ...table,
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const wrappers = html.split('<div class="mdmark-table"').slice(1);
  expect(wrappers).toHaveLength(3);
  const [a, b, c] = itemsOf({ list: wrappers, count: 3 });
  const wrapperTag = (part: string): string => part.slice(0, part.indexOf(">"));
  // 表 A: 読み込めた計算だけを当て、隠す列は適用しない
  expect(wrapperTag(a)).toContain('data-total="2:avg"');
  expect(wrapperTag(a)).not.toContain("data-hide");
  const warnings = html.split('<div class="mdmark-syntax-warning"');
  expect(warnings).toHaveLength(5);
  // 警告の本文: 先頭の `<code>` はマーカーの文字なので、取り除いた本文だけを確認する
  const bodyOf = (warning: string | undefined): string =>
    (warning ?? "").replace(/<code>.*?<\/code>/, "");
  // 表 A: 読み込めない指定ごとに 1 つずつ、本文に列名と計算がある
  const [maxBody, priceBody, noteBody, firstBody] = [1, 2, 3, 4].map((i) =>
    bodyOf(warnings[i]),
  );
  for (const word of ["max", "sum", "avg", "count"]) {
    expect(maxBody).toContain(word);
  }
  expect(priceBody).toContain("価格");
  expect(noteBody).toContain("備考");
  expect(firstBody).toContain("<code>名前</code>");
  expect(firstBody).toContain("先頭の列");
  // 表 B: 削除した機能の列の設定は警告にせず適用しない
  expect(wrapperTag(b)).not.toContain("data-total");
  expect(wrapperTag(b)).not.toContain("data-hide");
  expect(wrapperTag(b)).not.toMatch(/data-features="[^"]*\b(total|columns)\b/);
  // 表 C: total= の無い +total は警告も集計の行も出さない
  expect(wrapperTag(c)).toContain("total");
  expect(wrapperTag(c)).not.toContain("data-total");
  expect(
    html.match(/<div class="mdmark-syntax-warning" role="note">/g),
  ).toHaveLength(4);
});

// pin=・wide=・check= の列の位置を data-* にコピーし、広く取る列のセルに class を付け、真偽値のセルを ✓ と空欄にする（正常系）
test("test_normal_when_table_columns_specified", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"物理名": {"pinned": true}, "説明": {"width": {"mode": "nowrap"}}, "必須": {"format": {"type": "check"}}}} -->',
    "",
    "| No | 物理名 | 説明 | 必須 | 既定 |",
    "| --- | --- | --- | --- | --- |",
    "| 1 | id | 行の ID | true | true |",
    "| 2 | name | 表示する名前 | false | false |",
    "",
    "<!-- /table -->",
    "",
    '<!-- table: {"kind": "data", "columns": {"No": {"pinned": true}, "物理名": {"pinned": true}}} -->',
    "",
    "| No | 物理名 | 説明 | 必須 | 既定 |",
    "| --- | --- | --- | --- | --- |",
    "| 1 | id | 行の ID | true | true |",
    "| 2 | name | 表示する名前 | false | false |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証: 囲みの属性
  const [first = "", second = ""] = html
    .split('<div class="mdmark-table"')
    .slice(1);
  const wrapper = findTag({
    html: `<div class="mdmark-table"${first}`,
    needle: '<div class="mdmark-table"',
  });
  expect(wrapper).toContain('data-kind="data"');
  expect(wrapper).toContain('data-pin="1"');
  expect(wrapper).toContain('data-check="3"');
  // 検証: 2 つ目の表は 2 つの列の位置を空白で区切る
  expect(
    findTag({
      html: `<div class="mdmark-table"${second}`,
      needle: '<div class="mdmark-table"',
    }),
  ).toContain('data-pin="0 1"');
  // 検証: 説明の列の th と 2 つの td
  const wide = findTags({ html: first, needle: "mdmark-wide" });
  expect(wide.filter((tag) => tag.startsWith("<th"))).toHaveLength(1);
  expect(wide.filter((tag) => tag.startsWith("<td"))).toHaveLength(2);
  // 検証: 必須の列の th と 2 つの td
  const centered = findTags({ html: first, needle: "mdmark-align-center" });
  expect(centered.filter((tag) => tag.startsWith("<th"))).toHaveLength(1);
  expect(centered.filter((tag) => tag.startsWith("<td"))).toHaveLength(2);
  // 検証: 必須の列の真偽値のセル
  const [yes = "", no = ""] = matches({
    text: first,
    pattern: /<td\b[^>]*mdmark-align-center[^>]*>[\s\S]*?<\/td>/g,
  });
  expect(yes).toContain('data-value="true"');
  expect(yes).toContain(
    '<span class="mdmark-check" role="img" aria-label="はい">',
  );
  expect(plainText(yes)).not.toContain("true");
  expect(no).toContain('data-value="false"');
  expect(innerHtml({ html: no, needle: "<td" })).toBe(
    '<span class="mdmark-visually-hidden">いいえ</span>',
  );
  // 検証: 既定の列は文字のまま
  const defaults = matches({
    text: first,
    pattern: /<td\b[^>]*data-label="既定"[^>]*>[^<]*<\/td>/g,
  });
  expect(defaults.map((cell) => plainText(cell))).toEqual(["true", "false"]);
  for (const cell of defaults) {
    expect(cell).not.toContain("data-value");
  }
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 見出しとセルを改行で分けた 1 行の文字数から長文の列を決め、列の幅の範囲と絞り込みの種類を囲みの属性に出す（正常系（長文の列と列の幅の範囲））
test("test_normal_when_table_long_columns", async () => {
  // 準備
  const render = await loadRender();
  const wide = (count: number): string => "あ".repeat(count);
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {}}, "説明": {"filter": {}, "width": {"min": 20, "max": 30}}, "備考": {"filter": {"type": "select"}, "width": {"max": 12}}}} -->',
    "",
    "| 名前 | 説明 | 手順 | 備考 |",
    "| --- | --- | --- | --- |",
    ...[1, 2].map(
      (no) =>
        `| 名前${String(no)} | ${wide(120)} | ${wide(10)}<br>${wide(8)}<br>${wide(6)} | ${wide(80)} |`,
    ),
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const start = html.indexOf('<div class="mdmark-table"');
  const wrapper = html.slice(start, html.indexOf(">", start));
  expect(wrapper).toContain(' data-long="1 3"');
  expect(wrapper).toContain(' data-width="1:20-30 3:-12"');
  expect(wrapper).toContain(' data-filter="0:select 1:text 3:select"');
  expect(html).not.toContain("mdmark-syntax-warning");
});

// sort の機能を持つ表で、並べ替えを付けない長文の列と columns.{列名}.sort が false の列を data-no-sort に写す（正常系）
test("test_normal_when_table_sort_columns", async () => {
  // 準備
  const render = await loadRender();
  const wide = (count: number): string => "あ".repeat(count);
  const table = (mark: string): string =>
    [
      `<!-- table: ${mark} -->`,
      "",
      "| 名前 | 更新日 | 説明 |",
      "| --- | --- | --- |",
      `| ${wide(6)} | 2026-11-01 | ${wide(40)} |`,
      `| ${wide(4)} | 2026-11-05 | ${wide(40)} |`,
      "",
      "<!-- /table -->",
      "",
    ].join("\n");
  const markdown = [
    table('{"kind": "data"}'),
    table(
      '{"kind": "data", "columns": {"説明": {"sort": true}, "名前": {"sort": false}}}',
    ),
    table('{"kind": "plain", "features": {"sort": {}}}'),
    table('{"kind": "plain", "columns": {"名前": {"sort": true}}}'),
    table(
      '{"kind": "data", "features": {"sort": {"enabled": false}}, "columns": {"説明": {"sort": true}}}',
    ),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const wrappers = [...html.matchAll(/<div class="mdmark-table"[^>]*>/g)].map(
    (match) => match[0],
  );
  expect(wrappers).toHaveLength(5);
  const [a = "", b = "", c = "", d = "", e = ""] = wrappers;
  const hasSort = (tag: string): boolean =>
    /data-features="[^"]*\bsort\b/.test(tag);
  expect(a).toContain(' data-no-sort="2"');
  expect(b).toContain(' data-no-sort="0"');
  expect(hasSort(c)).toBe(true);
  expect(c).toContain(' data-no-sort="2"');
  expect(hasSort(d)).toBe(true);
  expect(d).toContain(' data-no-sort="2"');
  expect(hasSort(e)).toBe(false);
  expect(e).not.toContain("data-no-sort");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// columns.{列名}.sort_order を data-sort-order に写し、読み込めない指定を記載の警告にする（正常系（値ごとの並べ替えの順））
test("test_normal_when_table_sort_order", async () => {
  // 準備
  const render = await loadRender();
  const table = (mark: string): string =>
    [
      `<!-- table: ${mark} -->`,
      "",
      "| 名前 | 状態 |",
      "| --- | --- |",
      "| 調査 | 未着手 |",
      "| 設計 | 完了 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n");
  const markdown = [
    table(
      '{"kind": "data", "columns": {"状態": {"sort_order": {"未着手": 1, "完了": 4}}}}',
    ),
    table(
      '{"kind": "data", "columns": {"状態": {"sort_order": {"未着手": 1, "完了": "4"}}}}',
    ),
    table(
      '{"kind": "data", "columns": {"状態": {"sort_order": ["未着手", "完了"]}}}',
    ),
    table(
      '{"kind": "plain", "columns": {"状態": {"sort_order": {"未着手": 1}}}}',
    ),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const parts = html.split('<div class="mdmark-table"');
  expect(parts).toHaveLength(5);
  const wrapperTag = (part: string): string => part.slice(0, part.indexOf(">"));
  const warningsBefore = (index: number): string[] =>
    (parts[index] ?? "")
      .slice((parts[index] ?? "").lastIndexOf("</table>") + 1)
      .split('<div class="mdmark-syntax-warning"')
      .slice(1);
  const sortOrderOf = (part: string): unknown => {
    const raw = /data-sort-order="([^"]*)"/.exec(wrapperTag(part))?.[1];
    return raw === undefined
      ? undefined
      : JSON.parse(raw.replaceAll("&quot;", '"'));
  };
  // 表 A: 読み込めた指定を写し、警告を出さない
  expect(sortOrderOf(parts[1] ?? "")).toEqual({ 1: { 未着手: 1, 完了: 4 } });
  expect(warningsBefore(0)).toHaveLength(0);
  // 表 B・表 C: 写さず、表の前に 1 つずつ警告を出す
  for (const index of [2, 3]) {
    expect(sortOrderOf(parts[index] ?? "")).toBeUndefined();
    const warnings = warningsBefore(index - 1);
    expect(warnings).toHaveLength(1);
    expect(plainText(warnings[0] ?? "")).toContain("columns.状態.sort_order");
  }
  // 表 D: sort の機能を持たない表は写さず、警告も出さない
  expect(sortOrderOf(parts[4] ?? "")).toBeUndefined();
  expect(warningsBefore(3)).toHaveLength(0);
  expect(
    html.match(/<div class="mdmark-syntax-warning" role="note">/g),
  ).toHaveLength(2);
});

// ビューのマーカーの範囲の表も、並べ替えを付けない長文の列と columns.{列名}.sort が false の列を data-no-sort に写す（正常系（ビューの表の長文の列と並べ替えの指定））
test("test_normal_when_view_sort_columns", async () => {
  // 準備
  const render = await loadRender();
  const wide = (count: number): string => "あ".repeat(count);
  const view = (options: string): string =>
    [
      `<!-- view: ${options} -->`,
      "",
      "| タイトル | 状態 | 説明 |",
      "| --- | --- | --- |",
      `| ${wide(6)} | 未着手 | ${wide(40)} |`,
      `| ${wide(4)} | 完了 | ${wide(40)} |`,
      "",
      "<!-- /view -->",
      "",
    ].join("\n");
  const markdown = [
    view('{"board": {"group": {"column": "状態"}}}'),
    view(
      '{"board": {"group": {"column": "状態"}}, "columns": {"説明": {"sort": true}, "タイトル": {"sort": false}}}',
    ),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const wrappers = [...html.matchAll(/<div class="mdmark-table"[^>]*>/g)].map(
    (match) => match[0],
  );
  expect(wrappers).toHaveLength(2);
  const [a = "", b = ""] = wrappers;
  expect(a).toContain(' data-no-sort="2"');
  expect(b).toContain(' data-no-sort="0"');
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 見出しに無い列名の pin=・check= と、pin の機能の無い表の pin= を記載の警告にして適用しない（正常系）
test("test_normal_when_table_column_errors", async () => {
  // 準備
  const render = await loadRender();
  const table = [
    "| 名前 | 説明 |",
    "| --- | --- |",
    "| a | 長い説明 |",
    "",
    "<!-- /table -->",
    "",
  ];
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"無い列": {"pinned": true, "format": {"type": "check"}}, "説明": {"width": {"mode": "nowrap"}}}} -->',
    "",
    ...table,
    '<!-- table: {"kind": "data", "features": {"pin": {"enabled": false}}, "columns": {"名前": {"pinned": true}}} -->',
    "",
    ...table,
    '<!-- table: {"kind": "data", "columns": {"名前": {"pinned": true}, "無い列": {"pinned": true}}} -->',
    "",
    ...table,
    '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {"type": "range"}}, "説明": {"filter": {}}}} -->',
    "",
    ...table,
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const wrappers = html.split('<div class="mdmark-table"').slice(1);
  expect(wrappers).toHaveLength(4);
  const [a, b, c, d] = itemsOf({ list: wrappers, count: 4 });
  const wrapperTag = (part: string): string => part.slice(0, part.indexOf(">"));
  // 表 A: 広く取る列だけを当て、表に無い列名を 1 つの警告に出す
  expect(findTags({ html: a, needle: "mdmark-wide" })).toHaveLength(2);
  expect(wrapperTag(a)).not.toContain("data-pin");
  expect(wrapperTag(a)).not.toContain("data-check");
  const warningsA = a
    .slice(0, a.indexOf("<table"))
    .split('<div class="mdmark-syntax-warning"')
    .slice(1);
  expect(warningsA).toHaveLength(1);
  expect(warningsA[0]).toContain("無い列");
  // 表 B: pin を削除した表の列の pinned は当てず、記載の警告も出さない
  expect(wrapperTag(b)).not.toMatch(/data-features="[^"]*pin/);
  expect(wrapperTag(b)).not.toContain("data-pin");
  const warningsB = b
    .slice(0, b.indexOf("<table"))
    .split('<div class="mdmark-syntax-warning"')
    .slice(1);
  expect(warningsB).toHaveLength(0);
  // 表 C: 読めた列名は当て、表に無い列名だけを警告にする
  expect(wrapperTag(c)).toContain('data-pin="0"');
  const warningsC = c
    .slice(0, c.indexOf("<table"))
    .split('<div class="mdmark-syntax-warning"')
    .slice(1);
  expect(warningsC).toHaveLength(1);
  expect(warningsC[0]).toContain("無い列");
  expect(plainText(warningsC[0] ?? "")).not.toContain("columns.名前");
  // 表 D: 選べる値に無い種類の列には絞り込みを付けず、ほかの列の絞り込みは付ける
  expect(wrapperTag(d)).toContain('data-filter="1:select"');
  const filterWarnings = (
    html.match(/<div class="mdmark-syntax-warning"[\s\S]*?<\/div>/g) ?? []
  ).filter((warning) => warning.includes("filter.type"));
  expect(filterWarnings).toHaveLength(1);
  const tables = [...html.matchAll(/<div class="mdmark-table"/g)];
  const warningAt = html.indexOf(filterWarnings[0] ?? "@");
  expect(warningAt).toBeGreaterThan(tables[2]?.index ?? -1);
  expect(warningAt).toBeLessThan(tables[3]?.index ?? -1);
  const textD = plainText(filterWarnings[0] ?? "");
  expect(textD).toContain("columns.名前.filter.type");
  expect(textD).toContain("range は選べる値にありません");
  expect(textD).toContain("選べる値は select・text・date です");
  expect(
    html.match(/<div class="mdmark-syntax-warning" role="note">/g),
  ).toHaveLength(3);
});

// 文書に生の HTML で記載した記法の class・data-*・id を落とす（正常系）
test("test_normal_when_raw_html_imitates_syntax", async () => {
  // 準備
  const render = await loadRender();
  const markdown =
    '<div class="mdmark-tabs" data-kind="data"><p id="fig-x" class="markdown-alert">偽り</p></div>\n';
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toContain("偽り");
  for (const absent of [
    "mdmark-tabs",
    "data-kind",
    "fig-x",
    "markdown-alert",
  ]) {
    expect(html, absent).not.toContain(absent);
  }
});

// 登録した拡張のマーカーを、読み込み中のマーカーの場所の要素に置き換える。拡張のモジュールは読み込まない（正常系）
test("test_normal_when_extension_mark", async () => {
  // 準備
  const { render, registerExtension } = await loadBuilt();
  const load = vi.fn(() => Promise.resolve({ draw: () => {} }));
  const validate = vi.fn(() => ({ value: { options: {} } }));
  registerExtension({
    name: "greet",
    directive: "greet",
    load,
    schema: { "~standard": { version: 1, vendor: "test", validate } },
  });
  const markdown =
    '前の段落\n\n<!-- greet: {"target": "world", "lang": "ja"} -->\n\n後の段落\n';
  // 実行
  const html = stripSourceLine(render({ markdown }));
  // 検証
  expect(html).toContain(
    '<div class="mdmark-embed" data-mdmark-slot="greet" data-mdmark-args="{&quot;target&quot;:&quot;world&quot;,&quot;lang&quot;:&quot;ja&quot;}" role="status">図を読み込んでいます</div>',
  );
  expect(load).not.toHaveBeenCalled();
  expect(validate).not.toHaveBeenCalled();
});

// 用語の意味・関連文書・末尾の関連文書の一覧を、スクリプト無しで読み込める HTML 文字列にする（正常系）
test("test_normal_when_index", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({
    markdown: MARKDOWN,
    index: INDEX,
    docId: DOC_ID,
    references: REFERENCES,
  });
  // 検証
  expect(typeof document).toBe("undefined");
  expect(html).toBe(EXPECTED_HTML);
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<!--");
});

// やめた言い方のマーカーと代わりの用語を、スクリプト無しで読み込める HTML 文字列にする（正常系）
test("test_normal_when_avoided_term", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({
    markdown: AVOID_MARKDOWN,
    index: AVOID_INDEX,
    docId: AVOID_DOC_ID,
  });
  // 検証
  expect(typeof document).toBe("undefined");
  expect(html).toBe(AVOID_EXPECTED_HTML);
  // 用語は破線の下線で「用語」の意味を持ち、やめた言い方は波線のマーカーで「代わりの用語」の単語と意味を持つ
  expect(html).toContain(
    '<span class="mdmark-term" tabindex="0" aria-describedby="mdmark-term-1">ワークスペース</span>',
  );
  expect(html).toContain(
    '<span class="mdmark-term mdmark-term-avoided" tabindex="0" aria-describedby="mdmark-term-2">作業場</span>',
  );
  expect(plainText(html)).toContain(
    "代わりの用語ワークスペース話し合いの記録を配置するフォルダ",
  );
  expect(html).not.toContain("<script");
});

/** `Intl.Segmenter` を取り除いた間だけ、ほかのテストと共有しない新しいモジュールとして配布物の入口を読み込んで `run` に指定する */
const withoutIntlSegmenter = async (
  run: (built: Built) => Promise<void>,
): Promise<void> => {
  const original = Intl.Segmenter;
  Reflect.deleteProperty(Intl, "Segmenter");
  try {
    const url = pathToFileURL(join(inject("builtRoot"), "dist", "index.js"));
    url.search = "without-intl-segmenter";
    await run(unchecked(await import(url.href)));
  } finally {
    Object.defineProperty(Intl, "Segmenter", {
      value: original,
      configurable: true,
      writable: true,
    });
  }
};

// `Intl.Segmenter` を持たない環境でも配布物を読み込め、英数字の単語の一部に下線を付けずに用語を照合する（正常系）
test("test_normal_when_no_intl_segmenter", async () => {
  await withoutIntlSegmenter((built) => {
    // 準備
    const index: MdmarkIndex = {
      schema: 2,
      docs: [],
      terms: [
        {
          id: "ws",
          term: "ワークスペース",
          aliases: ["WS"],
          meaning: "話し合いの記録を配置するフォルダ",
        },
      ],
    };
    // 実行
    const html = built.render({
      markdown: "ワークスペースを WSL に配置する\n",
      index,
    });
    // 検証
    expect(
      matches({ text: html, pattern: /class="mdmark-term"/g }),
    ).toHaveLength(1);
    expect(html).toContain(">ワークスペース</span>");
    expect(html).toContain("を WSL に配置する");
    return Promise.resolve();
  });
});

/** `figure.mdmark-diagram` の開始タグを、現れた順に返却する */
const diagramFigures = (html: string): string[] => {
  return startTags({ html, tagName: "figure" }).filter((tag) =>
    tag.includes('class="mdmark-diagram"'),
  );
};

// 図の部品の定義から、タイトル・図・凡例を持つ図を描き、定義の JSON と文書のスクリプトを出さない（正常系）
test("test_normal_when_diagram", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "前の段落",
    "",
    wrapDirective({ directive: "chart", json: REPLY_TIME_TEXT }),
    wrapDirective({ directive: "param", json: STRENGTH_TEXT }),
    "<script>window.__ran = true</script>",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const figures = diagramFigures(html);
  expect(figures).toHaveLength(2);
  expect(figures.map((tag) => /data-diagram="(\w+)"/.exec(tag)?.[1])).toEqual([
    "chart",
    "chart",
  ]);
  // 操作できる部品は、グラフの図を持つ
  expect(html).toMatch(
    /<div[^>]*class="mdmark-param"[\s\S]*<figure[^>]*data-diagram="chart"/,
  );
  expect(
    startTags({ html, tagName: "ul" }).filter((tag) =>
      tag.includes('aria-label="凡例"'),
    ),
  ).toHaveLength(2);
  expect(html).toContain("返信までの時間");
  expect(html).toContain("返信の速さの見積もり");
  // 操作できる部品: スライダーの値が既定の値
  const range =
    startTags({ html, tagName: "input" }).find((tag) =>
      tag.includes('type="range"'),
    ) ?? "";
  expect(range).toContain('value="5"');
  // グラフの点: フォーカスでき、系列の名前と値の hidden のツールチップを持つ
  const items = findTags({ html, needle: "mdmark-diagram-item-hit" });
  expect(items.length).toBeGreaterThan(0);
  for (const tag of items) {
    expect(tag).toContain('tabindex="0"');
  }
  const tips = findTags({ html, needle: 'role="tooltip"' });
  expect(tips.length).toBeGreaterThan(0);
  for (const tag of tips) {
    expect(tag).toContain("hidden");
  }
  expect(html).toContain("自動返信");
  // 定義の JSON と文書のスクリプトを出さない
  expect(html).not.toContain('"series"');
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<!--");
  expect(html).toContain("<p>前の段落</p>");
});

// 読み込めない定義の図の場所だけを記載の警告にし、ほかの図と本文を描く（正常系）
test("test_normal_when_diagram_invalid", async () => {
  // 準備
  const render = await loadRender();
  const broken = REPLY_TIME_TEXT.slice(0, REPLY_TIME_TEXT.lastIndexOf("}"));
  const robot = {
    ...recordAt({ value: JSON.parse(REPLY_TIME_TEXT), path: [] }),
    type: "robot",
  };
  const markdown = [
    wrapDirective({ directive: "chart", json: broken }),
    wrapDirective({ directive: "chart", json: JSON.stringify(robot) }),
    wrapDirective({ directive: "chart", json: REPLY_TIME_TEXT }),
    "段落",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const warnings = [
    ...html.matchAll(
      /<div class="mdmark-syntax-warning"[^>]*>([\s\S]*?)<\/div>/g,
    ),
  ].map((match) => match[1] ?? "");
  expect(warnings).toHaveLength(2);
  expect(warnings[0]).toContain(
    "グラフの部品の定義を JSON として読み込めません",
  );
  expect(warnings[0]).toContain("行目");
  expect(warnings[0]).toContain("}");
  for (const word of ["robot", "line・bar・pie"]) {
    expect(warnings[1], word).toContain(word);
  }
  expect(diagramFigures(html)).toHaveLength(1);
  expect(html).toContain("<p>段落</p>");
});

// 廃止した flow・sequence・er の範囲を mdmark upgrade で変換できる記載の警告、<mdmark-flow> を map の範囲で記載し直す記載の警告にして描かない（正常系）
test("test_normal_when_retired_diagram", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    wrapDirective({ directive: "flow", json: INQUIRY_TEXT }),
    wrapDirective({ directive: "sequence", json: INQUIRY_SEQ_TEXT }),
    wrapDirective({ directive: "er", json: erText(shopEr()) }),
    wrapHtml({
      html: `<p>前</p>\n<mdmark-flow>\n${INQUIRY_TEXT}\n</mdmark-flow>`,
    }),
    "段落",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const warnings = [
    ...html.matchAll(
      /<div class="mdmark-syntax-warning"[^>]*>([\s\S]*?)<\/div>/g,
    ),
  ].map((match) => plainText(match[1] ?? ""));
  expect(warnings).toHaveLength(4);
  for (const [index, name] of ["flow", "sequence", "er"].entries()) {
    expect(warnings[index]).toContain(
      `<!-- ${name} --> の図の記載方法は廃止しました。`,
    );
    expect(warnings[index]).toContain("mdmark upgrade");
  }
  // 埋め込んだ HTML の要素は、map の範囲で記載し直す文
  expect(warnings[3]).toContain("<mdmark-flow> の要素は廃止しました。");
  expect(warnings[3]).toContain("<!-- map --> の範囲で記載し直してください");
  expect(warnings[3]).not.toContain("mdmark upgrade");
  expect(diagramFigures(html)).toHaveLength(0);
  expect(html).not.toContain('"nodes"');
  expect(html).not.toContain('"tables"');
  expect(html).not.toContain("<mdmark-flow");
  expect(html).toContain("<p>段落</p>");
});

// 文書のマーカーで図の部品の機能を解除すると、マーカーだけを取り除き、定義を json のコードブロックのまま描く（正常系）
test("test_normal_when_diagram_feature_disabled", async () => {
  // 準備
  const render = await loadRender();
  const markdown = `<!-- features: {"diagrams": false} -->\n\n${wrapDirective({ directive: "chart", json: REPLY_TIME_TEXT })}`;
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toContain('<code class="language-json"');
  expect(diagramFigures(html)).toHaveLength(0);
  expect(html).not.toContain("<!--");
});

// 図の部品が出した hidden は sanitize を通った後も残り、文書に記載した生の svg・button は残らない（正常系）
test("test_normal_when_diagram_sanitized", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    wrapDirective({ directive: "chart", json: REPLY_TIME_TEXT }),
    '<svg width="10"><text>生の文字</text></svg>',
    "<button>生のボタン</button>",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toMatch(
    /role="tooltip"[^>]*hidden="hidden"|hidden="hidden"[^>]*role="tooltip"/,
  );
  expect(html).not.toContain("生の文字");
  expect(html).not.toContain("生のボタン");
});

// 拡張のマーカーを範囲で記載したときは、マーカーの場所の要素だけを出し、定義の JSON を出力に残さない。json が 2 つ以上あれば記載の警告にする（正常系）
test("test_normal_when_extension_definition", async () => {
  // 準備
  const { render, registerExtension } = await loadBuilt();
  const load = vi.fn(() => Promise.resolve({ draw: () => {} }));
  registerExtension({ name: "plan", directive: "plan", load });
  const one = wrapDirective({ directive: "plan", json: '{"title": "段取り"}' });
  const two = [
    "<!-- plan -->",
    "",
    "```json",
    '{"title": "a"}',
    "```",
    "",
    "```json",
    '{"title": "b"}',
    "```",
    "",
    "<!-- /plan -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown: `${one}\n${two}` });
  // 検証
  expect(html).toContain('data-mdmark-slot="plan"');
  expect(html).not.toContain("段取り");
  expect(html).toContain("mdmark-syntax-warning");
  expect(html).toContain("json のコードブロックが 2 つあります");
  expect(load).not.toHaveBeenCalled();
});

/** 開始タグのうち `needle` を含む最初のものを返却する（無ければ失敗する） */
const tagOf = ({ html, needle }: { html: string; needle: string }): string => {
  const tag = (html.match(/<[a-zA-Z][^>]*>/g) ?? []).find((candidate) =>
    candidate.includes(needle),
  );
  if (tag === undefined) {
    throw new Error(`開始タグが無い: ${needle}`);
  }
  return tag;
};

/** `id` を持つ要素の中の文字（タグを除いたもの） */
const textById = ({ html, id }: { html: string; id: string }): string => {
  const pattern = new RegExp(
    `<([a-z]+)[^>]*\\sid="${id}"[^>]*>([\\s\\S]*?)</\\1>`,
  );
  return plainText(pattern.exec(html)?.[2] ?? "");
};

/** 埋め込んだ HTML の見本: 許されない宣言・スクリプト・ボタン・ヒント・チャートを持つ */
const EMBEDDED_BODY = [
  '<div style="display: flex; gap: 12px; position: fixed; background-image: url(https://example.com/a.png)">ノード</div>',
  '<button onclick="x" type="submit">押す</button>',
  "<script>window.__ran = true</script>",
  '<div data-hint="返信の種類を選ぶ">自動返信</div>',
  '<p>問い合わせは <span data-hint="本文を読み込んで種類を決める">分類</span> する。</p>',
  `<mdmark-chart>\n${INQUIRY_COUNT_TEXT}\n</mdmark-chart>`,
].join("\n");

// マーカーを付けた html のコードブロックの中身を HTML として描き、スクリプトと許可していない宣言を落とす（正常系）
test("test_normal_when_embedded_html", async () => {
  // 準備
  const render = await loadRender();
  const outside = ["```html", "<p>範囲の外</p>", "```", ""].join("\n");
  const markdown = `${wrapHtml({ html: EMBEDDED_BODY })}\n${outside}`;
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toMatch(/<div class="mdmark-html">\s*<div style=/);
  expect(html).not.toMatch(
    /<pre[^>]*><code class="language-html"[^>]*>[\s\S]*ノード/,
  );
  expect(html).toMatch(/<pre[^>]*><code class="language-html"[^>]*>/);
  expect(html).toContain("&lt;p&gt;範囲の外&lt;/p&gt;");
  expect(html).toContain('style="display:flex;gap:12px"');
  expect(html).not.toContain("position");
  expect(html).not.toContain("example.com/a.png");
  expect(html).not.toContain("<script");
  expect(html).not.toContain("onclick");
  expect(html).toMatch(/<button[^>]*type="button"[^>]*>押す<\/button>/);
  expect(tagOf({ html, needle: "<figure" })).toContain('data-diagram="chart"');
  // 凡例の見本の棒を除いた、グラフの svg の中の棒
  const chartSvg = /<svg[^>]*role="img"[\s\S]*?<\/svg>/.exec(html)?.[0] ?? "";
  expect(
    matches({
      text: chartSvg,
      pattern: /<rect[^>]*class="mdmark-diagram-bar"/g,
    }),
  ).toHaveLength(8);
  expect(html).not.toContain("<mdmark-chart");
  expect(html).not.toContain('"series"');
  // data-hint: ブロックはマーカー、行内は tabindex を持ち、どちらもツールチップを指す
  const block = tagOf({ html, needle: "mdmark-hint-block" });
  expect(block).toContain("<div");
  const mark = tagOf({ html, needle: "mdmark-hint-mark" });
  const inline = tagOf({ html, needle: "mdmark-hint-inline" });
  expect(inline).toContain('tabindex="0"');
  const markTip = /aria-describedby="([^"]*)"/.exec(mark)?.[1] ?? "";
  const inlineTip = /aria-describedby="([^"]*)"/.exec(inline)?.[1] ?? "";
  expect(tagOf({ html, needle: `id="${markTip}"` })).toMatch(/role="tooltip"/);
  expect(tagOf({ html, needle: `id="${markTip}"` })).toMatch(/\bhidden\b/);
  expect(textById({ html, id: markTip })).toBe("返信の種類を選ぶ");
  expect(textById({ html, id: inlineTip })).toBe(
    "本文を読み込んで種類を決める",
  );
});

// html がオフならコードブロックをコードのまま出し、hints がオフならグラフの項目以外のツールチップの中身とマーカーを出さない（正常系）
test("test_normal_when_html_and_hints_disabled", async () => {
  // 準備
  const render = await loadRender();
  const htmlOff = wrapHtml({
    html: EMBEDDED_BODY,
    head: '<!-- features: {"html": false} -->',
  });
  const diagramHints = `<!-- features: {"hints": false} -->\n\n${wrapDirective({ directive: "chart", json: REPLY_TIME_TEXT })}`;
  const hintsOff = `${wrapHtml({ html: EMBEDDED_BODY })}\n${diagramHints}`;
  // 実行
  const offHtml = render({ markdown: htmlOff });
  const offHints = render({ markdown: hintsOff });
  // 検証
  expect(offHtml).toMatch(/<pre[^>]*><code class="language-html"[^>]*>/);
  expect(offHtml).not.toContain("mdmark-html");
  expect(offHtml).not.toContain("<!--");
  expect(offHints).toContain("mdmark-html");
  expect(offHints).not.toContain("data-hint");
  expect(offHints).not.toContain("mdmark-hint-");
  // ツールチップはヒントの機能が受け持たないグラフの項目のものだけ
  const tooltips = findTags({ html: offHints, needle: 'role="tooltip"' });
  expect(tooltips.length).toBeGreaterThan(0);
  for (const tag of tooltips) {
    expect(tag).toMatch(/data-tip-for="item:\d+"/);
  }
});

// 範囲にコードブロックが 1 つでないときと、読み込めないチャートの定義の場所に記載の警告を配置する（正常系）
test("test_normal_when_embedded_html_invalid", async () => {
  // 準備
  const render = await loadRender();
  const none = "<!-- html -->\n\nコードブロックの無い範囲\n\n<!-- /html -->\n";
  const two = [
    "<!-- html -->",
    "",
    "```html",
    "<p>一つ目</p>",
    "```",
    "",
    "```html",
    "<p>二つ目</p>",
    "```",
    "",
    "<!-- /html -->",
    "",
  ].join("\n");
  const broken = wrapHtml({
    html: `<p>読み込めない定義の前</p><mdmark-chart>{"title": "a",</mdmark-chart><p>同じ範囲のほかの HTML</p>`,
  });
  const markdown = [none, two, broken, "後ろの段落", ""].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(
    matches({ text: html, pattern: /class="mdmark-syntax-warning"/g }),
  ).toHaveLength(3);
  const text = plainText(html);
  const sentence =
    "<!-- html --> の範囲に html のコードブロックを 1 つだけ配置してください";
  expect(text.split(sentence)).toHaveLength(3);
  expect(html).toContain("コードブロックの無い範囲");
  expect(html).toMatch(/<pre[^>]*><code class="language-html"[^>]*>/);
  expect(text).toContain("グラフの部品の定義を JSON として読み込めません");
  expect(html).toContain("同じ範囲のほかの HTML");
  expect(html).toContain("<p>後ろの段落</p>");
});

// グラフの定義の type で棒・円・散布図を描き、縦の軸の範囲を省くと刻みをデータから切る（正常系）
test("test_normal_when_chart_types", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    wrapDirective({ directive: "chart", json: INQUIRY_COUNT_TEXT }),
    wrapDirective({ directive: "chart", json: REPLY_KIND_TEXT }),
    wrapDirective({ directive: "chart", json: LENGTH_TIME_TEXT }),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const [bar = "", pie = "", scatter = ""] = html
    .split('<figure class="mdmark-diagram"')
    .slice(1);
  // 棒: 系列ごとの塗りの模様と、データから切った縦の軸
  const fills = new Set(
    matches({
      text: bar,
      pattern: /<rect[^>]*class="mdmark-diagram-bar"[^>]*>/g,
    }).map((tag) => /fill="([^"]*)"/.exec(tag)?.[1]),
  );
  expect(fills.size).toBe(2);
  // 塗りの模様は、系列の上限の 6 つ分を定義に配置する
  expect(
    matches({ text: bar, pattern: /<pattern[^>]*patternunits/g }),
  ).toHaveLength(6);
  const ticks = matches({
    text: bar,
    pattern:
      /<text[^>]*class="mdmark-diagram-axis-text"[^>]*text-anchor="end"[^>]*>-?\d+<\/text>/g,
  }).map((text) => Number(plainText(text)));
  expect(ticks).toEqual([0, 50, 100, 150]);
  // 円: 扇形 3 つと、扇形の外の整数の割合、凡例の名前と値
  expect(
    matches({ text: pie, pattern: /class="mdmark-diagram-slice"/g }),
  ).toHaveLength(3);
  expect(
    matches({
      text: pie,
      pattern:
        /<text[^>]*class="mdmark-diagram-value-text"[^>]*>[^<]*<\/text>/g,
    }).map((text) => plainText(text)),
  ).toEqual(["62%", "31%", "7%"]);
  expect(pie).toContain("よくある質問で回答した（186 件）");
  // 散布図: 系列ごとに違う構造の点と、数値の目盛りを持つ横の軸
  const first = /<g data-series="1">([\s\S]*?)<\/g>/.exec(scatter)?.[1] ?? "";
  const second = /<g data-series="2">([\s\S]*?)<\/g>/.exec(scatter)?.[1] ?? "";
  expect(
    matches({ text: first, pattern: /<circle[^>]*mdmark-diagram-point/g }),
  ).toHaveLength(6);
  expect(
    matches({ text: second, pattern: /<rect[^>]*mdmark-diagram-point/g }),
  ).toHaveLength(6);
  expect(
    matches({
      text: scatter,
      pattern:
        /<text[^>]*class="mdmark-diagram-axis-text"[^>]*text-anchor="middle"[^>]*>-?\d+<\/text>/g,
    }).length,
  ).toBeGreaterThanOrEqual(2);
});

// ビューのマーカーの範囲を、引数を持つ `mdmark-view` の中に表を残した HTML にする（正常系）
test("test_normal_when_view_marked", async () => {
  // 準備
  const render = await loadRender();
  const table = [
    "| タイトル | 状態 | 担当 |",
    "| --- | --- | --- |",
    "| 配色の変数を洗い出す | 未着手 | 佐藤 |",
    "| 余白の変数を決める | 進行中 | 鈴木 |",
  ].join("\n");
  const markdown = `<!-- view: {"board": {"group": {"column": "状態"}, "values": {"未着手": {"icon": "inbox"}}}, "initial": "table", "columns": {"担当": {"filter": {}}}} -->\n\n${table}\n\n<!-- /view -->\n`;
  // 実行
  const html = render({ markdown });
  const withoutViews = render({
    markdown,
    config: { features: { views: false } },
  });
  // 検証
  const [view] = startTags({ html, tagName: "div" }).filter((tag) =>
    tag.includes("mdmark-view"),
  );
  expect(view).toBeDefined();
  const data = /data-view="([^"]*)"/.exec(view ?? "")?.[1] ?? "";
  expect(JSON.parse(data.replaceAll("&quot;", '"'))).toEqual({
    group: 1,
    mode: "table",
    boardDisabled: "",
    icons: { 未着手: "inbox" },
  });
  const viewBody = html.slice(html.indexOf('class="mdmark-view"'));
  expect(viewBody).toContain("<table");
  expect(startTags({ html: viewBody, tagName: "div" }).join(" ")).toContain(
    'data-filter="2:select"',
  );
  expect(html).not.toContain("mdmark-view-switch");
  expect(html).not.toContain("mdmark-view-board");
  expect(html).not.toContain("<button");
  expect(html).not.toContain("<!--");
  expect(withoutViews).not.toContain("mdmark-view");
  expect(withoutViews).toContain("<table");
});

/** HTML 文字列の中の、コードブロックの `pre` を記載した順に全て返却する */
const codeBlocks = (html: string): string[] => {
  return html.match(/<pre[\s\S]*?<\/pre>/g) ?? [];
};

/** HTML 文字列の中の、タイトルを持つコードブロックのタイトルの文字（`figcaption` から言語とファイル名のラベルを除いたもの）を記載した順に全て返却する */
const codeTitles = (html: string): string[] => {
  return [...html.matchAll(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/g)].map(
    ([, inner = ""]) =>
      inner.replace(
        /<span class="mdmark-code-lang">[\s\S]*?<\/span><\/span>/,
        "",
      ),
  );
};

/** HTML 文字列の中の、記載の警告の枠を記載した順に全て返却する */
const warnings = (html: string): string[] => {
  return html.match(/<div class="mdmark-syntax-warning"[\s\S]*?<\/div>/g) ?? [];
};

// コードブロックのマーカーと行のマーカーから、タイトル・行番号・行の強調・行の種類を付ける（正常系）
test("test_normal_when_code_block_decorated", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- code: {"title": "app.ts", "lines": {}, "highlight": [1]} -->',
    "",
    "```ts",
    "const a = 1;",
    "let count = 1; // [!code ++]",
    "foo(); // 削除する [!code --]",
    "```",
    "",
    "```python",
    "x = 1  # [!code highlight]",
    "y = 2",
    "```",
    "",
    "```ts",
    "let count = 1; // [\\!code ++]",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const [first = "", second = "", third = ""] = codeBlocks(html);
  expect(html).toContain('<figure class="mdmark-code"');
  expect(matches({ text: html, pattern: /<figure/g })).toHaveLength(1);
  expect(html).toMatch(
    /<figcaption class="mdmark-code-title mdmark-code-bar"><span class="mdmark-code-lang"><span class="mdmark-code-lang-name" aria-hidden="true">ts<\/span><\/span>app\.ts<\/figcaption>/,
  );
  expect(first).toContain('aria-label="コード: app.ts"');
  expect(first).toContain(
    'class="mdmark-code-lines mdmark-code-numbered mdmark-code-signs"',
  );
  expect(first).toMatch(/style="--mdmark-code-digits: ?1"/);
  expect(first).toContain('data-line="1" data-kind="highlight"');
  expect(first).toContain('data-line="2" data-kind="add"');
  expect(first).toContain('data-line="3" data-kind="del"');
  expect(first).toMatch(/let count = 1;<\/span>/);
  expect(first).toMatch(/foo\(\); \/\/ 削除する<\/span>/);
  expect(second).toContain('data-kind="highlight"');
  expect(second).not.toContain("[!code highlight]");
  expect(second).not.toContain("#");
  expect(second).not.toContain("mdmark-code-numbered");
  expect(second).not.toContain("mdmark-code-signs");
  expect(html).toContain(
    '<div class="mdmark-code"><div class="mdmark-code-bar">',
  );
  expect(third).not.toContain("mdmark-code-line");
  expect(third).toContain("// [!code ++]");
  expect(html).not.toContain("<!--");
});

// 情報文字列の `言語:ファイル名` を言語とファイル名に分け、全てのコードブロックを帯で囲んで言語とファイル名のラベルを配置する（正常系）
test("test_normal_when_code_block_labeled", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "```python:hoge.py",
    "print(1)",
    "```",
    "",
    "```ts",
    "const a = 1;",
    "```",
    "",
    "```",
    "plain",
    "```",
    "",
    "```:a.txt",
    "text",
    "```",
    "",
    "```tree:src",
    "src/",
    "```",
    "",
    '<!-- code: {"title": "app.ts"} -->',
    "",
    "```ts:src/app.ts",
    "const b = 2;",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const [
    python = "",
    ts = "",
    plain = "",
    fileOnly = "",
    tree = "",
    titled = "",
  ] = html.split(/(?=<(?:div|figure) class="mdmark-code")/);
  const label = ({
    language,
    file,
  }: {
    language: string;
    file?: string;
  }): string =>
    `<span class="mdmark-code-lang"><span class="mdmark-code-lang-name" aria-hidden="true">${language}</span>${file === undefined ? "" : `<span class="mdmark-code-file">${file}</span>`}</span>`;
  expect(python).toMatch(/^<div class="mdmark-code">/);
  expect(python).toContain(
    `<div class="mdmark-code-bar">${label({ language: "python", file: "hoge.py" })}</div>`,
  );
  expect(python).toContain('<code class="language-python"');
  expect(python).toContain('aria-label="コード: hoge.py"');
  expect(ts).toContain(
    `<div class="mdmark-code-bar">${label({ language: "ts" })}</div>`,
  );
  expect(ts).not.toContain("mdmark-code-file");
  expect(ts).toContain('aria-label="コード: ts"');
  for (const block of [plain, fileOnly]) {
    expect(block).toMatch(
      /^<div class="mdmark-code"><div class="mdmark-code-bar"><\/div>/,
    );
    expect(block).not.toContain("mdmark-code-lang");
    expect(block).toContain('aria-label="コード"');
  }
  expect(tree).toContain(
    `<div class="mdmark-code-bar">${label({ language: "tree", file: "src" })}</div>`,
  );
  expect(tree).toContain('<code class="language-tree"');
  expect(tree).not.toContain("mdmark-tree");
  expect(titled).toMatch(/^<figure class="mdmark-code">/);
  expect(titled).toContain(
    `<figcaption class="mdmark-code-title mdmark-code-bar">${label({ language: "ts", file: "src/app.ts" })}app.ts</figcaption>`,
  );
  expect(titled).toContain('aria-label="コード: app.ts"');
  expect(html).not.toContain("mdmark-code-copy");
});

// `badge:` の後ろが空か空白だけの行内のコードを、空のバッジにせずそのままコードで出す（正常系）
test("test_normal_when_badge_empty", async () => {
  // 準備
  const render = await loadRender();
  const markdown = "`badge:` と `badge: ` と `badge:v1`\n";
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toContain("<code>badge:</code>");
  expect(html).toContain("<code>badge: </code>");
  expect(html).not.toMatch(/<span class="mdmark-badge"><\/span>/);
  expect(
    matches({ text: html, pattern: /<span class="mdmark-badge">/g }),
  ).toHaveLength(1);
  expect(html).toContain('<span class="mdmark-badge">v1</span>');
});

// 集計する列に数として読み込めないセルがあるとき、表の前に記載の警告を配置する（正常系）
test("test_normal_when_total_cell_not_number", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"数量": {"total": [{"calc": "sum"}]}, "単価": {"total": [{"calc": "avg"}]}, "名前": {"total": [{"calc": "count"}]}}} -->',
    "",
    "| 名前 | 数量 | 単価 |",
    "| --- | --- | --- |",
    "| - | 10 | 100 |",
    "| b | 約 3 | 200 |",
    "| c | 5 |  |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const boxes = warnings(html);
  expect(boxes).toHaveLength(1);
  const [box = ""] = boxes;
  const text = plainText(box);
  for (const word of ["数量", "約 3", "合計"]) {
    expect(text).toContain(word);
  }
  expect(html.indexOf(box)).toBeLessThan(html.indexOf('class="mdmark-table"'));
  expect(
    matches({ text: html, pattern: /<div class="mdmark-syntax-warning"/g }),
  ).toHaveLength(1);
  expect(html).toContain('data-total="1:sum 2:avg 0:count"');
});

// コードブロックのマーカーと行のマーカーの読み込めない指定を記載の警告にし、読み込めた指定で描く（正常系）
test("test_normal_when_code_block_syntax_invalid", async () => {
  // 準備
  const render = await loadRender();
  const block = (body: string[]): string[] => ["```ts", ...body, "```", ""];
  const markdown = [
    '<!-- code: {"title": "app.ts", "color": "red"} -->',
    "",
    ...block(["const a = 1;", "const b = 2;", "const c = 3;"]),
    '<!-- code: {"highlight": [2, 5]} -->',
    "",
    ...block(["const a = 1;", "const b = 2;", "const c = 3;"]),
    ...block(["foo(); // [!code blink]"]),
    '<!-- code: {"title": "app.ts"} -->',
    "",
    "直後の段落",
    "",
    '<!-- code: {"title": "My App.ts", "lines": true} -->',
    "",
    ...block(["const a = 1;"]),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const boxes = warnings(html);
  expect(boxes).toHaveLength(4);
  for (const box of boxes) {
    expect(box).toContain('role="note"');
    expect(box).toContain("記載の警告");
  }
  const [lineBox = "", markBox = "", fenceBox = "", spaceBox = ""] =
    boxes.map(plainText);
  // 知らないキー color は無視する
  expect(boxes.map(plainText).join("\n")).not.toContain("color");
  expect(lineBox).toContain("5");
  expect(lineBox).toContain("3 行");
  expect(markBox).toContain("[!code blink]");
  expect(markBox).toContain("[!code ++]");
  expect(fenceBox).toContain("直後にコードブロックがありません");
  expect(spaceBox).toContain("lines");
  expect(spaceBox).toContain("start");
  expect(spaceBox).toContain("オブジェクト");
  expect(codeTitles(html)).toEqual(["app.ts", "My App.ts"]);
  expect(matches({ text: html, pattern: /<figure/g })).toHaveLength(2);
  const [, highlighted = "", focused = "", typed = ""] = codeBlocks(html);
  expect(typed).not.toContain("mdmark-code-numbered");
  expect(matches({ text: highlighted, pattern: /data-kind=/g })).toHaveLength(
    1,
  );
  expect(highlighted).toMatch(
    /data-kind="highlight"><span class="mdmark-code-text">const b = 2;/,
  );
  expect(focused).not.toContain("mdmark-code-line");
  expect(focused).toContain("// [!code blink]");
  expect(html).toContain("<p>直後の段落</p>");
});

// コードブロックの飾りの機能を解除すると、マーカーを取り除き、行のマーカーを記載した文字のまま描く（正常系）
test("test_normal_when_code_block_feature_disabled", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- features: {"code": false} -->',
    "",
    '<!-- code: {"title": "app.ts", "lines": {}} -->',
    "",
    "```ts",
    "let count = 1; // [!code ++]",
    "foo();",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toContain('<pre tabindex="0" aria-label="コード: ts">');
  expect(html).not.toContain("mdmark-code");
  expect(html).toContain("// [!code ++]");
  expect(html).not.toContain("<!--");
  expect(html).not.toContain("app.ts");
});

/** 元の行番号の確認に使用する、行の位置が分かる Markdown（1 行目に見出し、3 行目に段落、5〜7 行目に表、8 行目にマーカー、9〜11 行目にコードブロック、13〜14 行目にリスト） */
const SOURCE_LINE_MARKDOWN = [
  "# 見出し",
  "",
  "段落",
  "",
  "| 列A | 列B |",
  "| --- | ---: |",
  "| 1 | 2 |",
  '<!-- code: {"lines": {}} -->',
  "```ts",
  "const a = 1;",
  "```",
  "",
  "- 項目A",
  "- 項目B",
  "",
].join("\n");

// ブロックの要素に、Markdown で始まる行の 0 始まりの番号を出す（正常系）
test("test_normal_when_source_lines", async () => {
  // 準備
  const render = await loadRawRender();
  // 実行
  const html = render({ markdown: SOURCE_LINE_MARKDOWN });
  // 検証
  const lineOf = ({
    tag,
    index = 0,
  }: {
    tag: string;
    index?: number;
  }): string | undefined =>
    startTags({ html, tagName: tag })[index]?.match(
      /data-source-line="(\d+)"/,
    )?.[1];
  expect(lineOf({ tag: "h1" })).toBe("0");
  expect(lineOf({ tag: "p" })).toBe("2");
  expect(html).toMatch(/<div data-source-line="4" class="mdmark-table"/);
  expect(lineOf({ tag: "tr", index: 1 })).toBe("6");
  expect(html).toMatch(/<div data-source-line="8" class="mdmark-code"/);
  expect(lineOf({ tag: "pre" })).toBeUndefined();
  expect(lineOf({ tag: "ul" })).toBe("12");
  expect(lineOf({ tag: "li", index: 0 })).toBe("12");
  expect(lineOf({ tag: "li", index: 1 })).toBe("13");
  // コードブロックの行は今のとおり `data-line`（1 から）を持ち、`data-source-line` を持たない
  const codeLine = startTags({ html, tagName: "span" }).find((tag) =>
    tag.includes("mdmark-code-line"),
  );
  expect(codeLine).toContain('data-line="1"');
  expect(codeLine).not.toContain("data-source-line");
  // 表のセルの `data-label` と `mdmark-align-*` の class は変わらない
  expect(html).toContain('<td data-label="列A">1</td>');
  expect(html).toContain(
    '<td data-label="列B" class="mdmark-align-right">2</td>',
  );
});

// h1 の見出しもセクションにし、次の h1 の前までをセクションの中身で囲む（正常系（H1 のセクション））
test("test_normal_when_h1_sections", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "# 手引き",
    "",
    "手引きの段落",
    "",
    "## 概要",
    "",
    "概要の段落",
    "",
    "# 付録",
    "",
    '<!-- section: {"open": false} -->',
    "",
    "付録の段落",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toMatch(/<h1 class="mdmark-heading" id="手引き">/);
  expect(html).toMatch(/<h1 class="mdmark-heading" id="付録">/);
  const outer = html.slice(
    html.indexOf('<div class="mdmark-section-body" id="section-手引き"'),
    html.indexOf('<h1 class="mdmark-heading" id="付録">'),
  );
  expect(outer).toContain(
    '<div class="mdmark-section-body" id="section-手引き" data-section="open">',
  );
  expect(outer).toContain('<h2 class="mdmark-heading" id="概要">');
  expect(outer).toContain('id="section-概要"');
  expect(outer).not.toContain('id="付録"');
  expect(html).toContain(
    '<div class="mdmark-section-body" id="section-付録" data-section="closed"',
  );
  expect(html).not.toContain("section: closed");
});

// 指定したエイリアスの下線と種類ごとのツールチップを、スクリプト無しで読み込める HTML 文字列にする（正常系）
test("test_normal_when_aliases", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({ markdown: ALIAS_MARKDOWN, aliases: ALIASES });
  // 検証
  expect(typeof document).toBe("undefined");
  expect(html).toBe(ALIAS_EXPECTED_HTML);
  // 用語は「用語」の下に説明を持つ role="tooltip" のツールチップ、コマンドは「コマンド」の下に code とコピーのボタンを持つ
  expect(html).toMatch(
    /<span class="mdmark-term"[^>]*>ワークスペース<\/span><span class="mdmark-term-tip"[^>]*role="tooltip"[^>]*>[\s\S]*?>用語<[\s\S]*?話し合いの記録を配置するフォルダ/,
  );
  expect(html).toMatch(
    /<span class="mdmark-term"[^>]*>単体テスト<\/span><span class="mdmark-term-tip"[^>]*>[\s\S]*?>コマンド<[\s\S]*?<code>npm run test:unit<\/code><button[^>]*type="button"[^>]*>[\s\S]*?コピー<\/button>/,
  );
  // スクリプトもマーカーの文字も含まない
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<!--");
});

/** 記載の警告の枠の中身を、現れた順に返却する（警告の枠は入れ子の `div` を持たない） */
const warningBodies = (html: string): string[] => {
  return html
    .split('<div class="mdmark-syntax-warning" role="note">')
    .slice(1)
    .map((part) => part.slice(0, part.indexOf("</div>")));
};

// closed・open の表・タブ・ステップを、title= か中身から作った見出しの details に入れる（正常系）
test("test_normal_when_syntax_folded", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "data", "collapse": {"open": false}} -->',
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "| b | 2 |",
    "| c | 3 |",
    "",
    "<!-- /table -->",
    "",
    '<!-- table: {"kind": "data", "collapse": {"open": true, "title": "リリースの一覧"}} -->',
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "| b | 2 |",
    "",
    "<!-- /table -->",
    "",
    '<!-- tabs: {"collapse": {"open": false}} -->',
    "",
    "### uv",
    "",
    "uv で入れる",
    "",
    "### pip",
    "",
    "pip で入れる",
    "",
    "<!-- /tabs -->",
    "",
    '<!-- tabs: {"collapse": {"open": true, "title": "入れ方"}} -->',
    "",
    "### macOS",
    "",
    "macOS の手順",
    "",
    "### Windows",
    "",
    "Windows の手順",
    "",
    "<!-- /tabs -->",
    "",
    '<!-- steps: {"collapse": {"open": false}} -->',
    "",
    "1. 一つ目",
    "2. 二つ目",
    "",
    "<!-- /steps -->",
    "",
    '<!-- steps: {"collapse": {"open": true, "title": "準備"}} -->',
    "",
    "1. 一つ目",
    "2. 二つ目",
    "3. 三つ目",
    "",
    "<!-- /steps -->",
    "",
  ].join("\n");
  // 実行
  const html = stripSourceLine(render({ markdown }));
  // 検証
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">表（3 行）</span></p><details class="mdmark-table-details"><summary aria-label="表（3 行）"></summary><div class="mdmark-fold-body">',
  );
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">リリースの一覧</span></p><details class="mdmark-table-details" open><summary aria-label="リリースの一覧"></summary><div class="mdmark-fold-body">',
  );
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">タブ（uv・pip）</span></p><details class="mdmark-collapsible"><summary aria-label="タブ（uv・pip）"></summary><div class="mdmark-fold-body"><div class="mdmark-tabs">',
  );
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">入れ方</span></p><details class="mdmark-collapsible" open><summary aria-label="入れ方"></summary><div class="mdmark-fold-body"><div class="mdmark-tabs">',
  );
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">手順（2 ステップ）</span></p><details class="mdmark-collapsible"><summary aria-label="手順（2 ステップ）"></summary><div class="mdmark-fold-body"><ol class="mdmark-steps">',
  );
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">準備</span></p><details class="mdmark-collapsible" open><summary aria-label="準備"></summary><div class="mdmark-fold-body"><ol class="mdmark-steps">',
  );
  expect(html).not.toContain("mdmark-syntax-warning");
});

// ファイルツリーの名前と注釈を分け、アイコンの種類・ほかにもある項目・ASCII の罫線・開く階層・元の罫線のテキストを HTML に持たせる（正常系）
test("test_normal_when_tree_annotated", async () => {
  // 準備
  const render = await loadRender();
  const annotated = [
    "mdmark/",
    "├── src/ #ソース",
    "│   └── index.ts # 入口の `mount`",
    "├── README.md # **必読** `badge:新規`",
    "├── C#/",
    "├── #notes.md",
    "├── photo.PNG",
    "├── Dockerfile",
    "├── font.woff2",
    "└── ...",
  ];
  const ascii = ["src/", "|-- index.ts", "`-- parts/"];
  const markdown = [
    '<!-- tree: {"depth": "all"} -->',
    "",
    "```tree",
    ...annotated,
    "```",
    "",
    "```tree",
    ...ascii,
    "```",
    "",
  ].join("\n");
  // 実行
  const html = stripSourceLine(render({ markdown }));
  // 検証
  const trees = html.split('<div class="mdmark-tree"').slice(1);
  expect(trees).toHaveLength(2);
  const [firstRaw = "", secondRaw = ""] = trees;
  expect(firstRaw.startsWith(' data-open="all"')).toBe(true);
  expect(secondRaw.startsWith(" data-open")).toBe(false);
  expect(firstRaw).toContain(`data-source="${annotated.join("\n")}"`);
  expect(secondRaw).toContain(`data-source="${ascii.join("\n")}"`);
  // 名前と注釈は、元の罫線のテキストを持つ属性を除いた HTML で確認する
  const first = firstRaw.replace(/ data-source="[^"]*"/, "");
  const second = secondRaw.replace(/ data-source="[^"]*"/, "");
  const note = (name: string): RegExp =>
    new RegExp(
      `<span class="mdmark-tree-name">${name}</span><span class="mdmark-tree-note">`,
    );
  expect(first).toMatch(note("src/"));
  expect(first).toMatch(note("index.ts"));
  expect(first).toMatch(note("README.md"));
  expect(first).not.toContain("#ソース");
  expect(first).toContain("<code>mount</code>");
  expect(first).toContain("<strong>必読</strong>");
  expect(first).toContain('<span class="mdmark-badge">新規</span>');
  expect(first).toContain(
    '<li class="mdmark-tree-folder"><span class="mdmark-tree-row"><span class="mdmark-tree-name">C#/</span></span></li>',
  );
  expect(first).toContain(
    '<li class="mdmark-tree-file" data-file-icon="file-text"><span class="mdmark-tree-row"><span class="mdmark-tree-name">#notes.md</span></span></li>',
  );
  for (const [name, icon] of [
    ["index.ts", "file-code"],
    ["README.md", "file-text"],
    ["photo.PNG", "file-image"],
    ["Dockerfile", "file-terminal"],
    ["font.woff2", "file"],
  ] as const) {
    expect(first).toContain(
      `<li class="mdmark-tree-file" data-file-icon="${icon}"><span class="mdmark-tree-row"><span class="mdmark-tree-name">${name}</span>`,
    );
  }
  expect(first).toContain('<li class="mdmark-tree-more">');
  expect(first).toContain("ほかにもあります");
  expect(second).toContain(
    '<span class="mdmark-tree-name">parts/</span></span></li>',
  );
  expect(second).toMatch(/mdmark-tree-folder[\s\S]*mdmark-tree-name">src\//);
  expect(second).toContain('data-file-icon="file-code"');
  expect(second.split("</ul>")[0]).not.toMatch(
    /mdmark-tree-name">[^<]*(\||`|--)/,
  );
  expect(html).not.toContain("mdmark-syntax-warning");
  expect(html).not.toContain("<button");
});

// 型の合わない collapse・collapse.open と読み込めない depth に記載の警告を配置し、読み込めた指定で描く（正常系）
test("test_normal_when_fold_and_tree_errors", async () => {
  // 準備
  const render = await loadRender();
  const steps = (mark: string): string[] => [
    mark,
    "",
    "1. 一つ目",
    "2. 二つ目",
    "",
    "<!-- /steps -->",
    "",
  ];
  const markdown = [
    '<!-- tabs: {"collapse": "closed"} -->',
    "",
    "### macOS",
    "",
    "macOS の手順",
    "",
    "### Windows",
    "",
    "Windows の手順",
    "",
    "<!-- /tabs -->",
    "",
    ...steps('<!-- steps: {"collapse": {"open": "no"}} -->'),
    ...steps('<!-- steps: {"fold": true} -->'),
    ...steps('<!-- steps: {"collapse": {"title": "準備"}} -->'),
    '<!-- tree: {"depth": "deep"} -->',
    "",
    "```tree",
    "src/",
    "└── index.ts",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = stripSourceLine(render({ markdown }));
  // 検証
  const warnings = warningBodies(html);
  expect(warnings).toHaveLength(3);
  const [tabs = "", collapseOpen = "", depth = ""] = warnings;
  expect(tabs).toContain("collapse");
  expect(tabs).toContain("open");
  expect(tabs).toContain("title");
  expect(html).not.toContain('aria-label="タブ（macOS・Windows）"');
  expect(collapseOpen).toContain("collapse.open");
  expect(collapseOpen).toContain("<code>true</code> か <code>false</code>");
  // 知らないキー fold は無視する
  expect(warnings.join("\n")).not.toContain("fold");
  expect(
    matches({
      text: html,
      pattern:
        /<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">手順（2 ステップ）<\/span><\/p><details class="mdmark-collapsible"><summary aria-label="手順（2 ステップ）"><\/summary><div class="mdmark-fold-body"><ol class="mdmark-steps">/g,
    }),
  ).toHaveLength(1);
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">準備</span></p><details class="mdmark-collapsible"><summary aria-label="準備"></summary><div class="mdmark-fold-body"><ol class="mdmark-steps">',
  );
  expect(
    matches({ text: html, pattern: /<details class="mdmark-collapsible"/g }),
  ).toHaveLength(2);
  expect(html).not.toContain('<details class="mdmark-collapsible" open');
  expect(
    matches({ text: html, pattern: /<ol class="mdmark-steps">/g }),
  ).toHaveLength(3);
  expect(depth).toContain("depth");
  expect(depth).toContain("deep");
  expect(depth).toContain('"all"');
  expect(depth).toContain("1 以上の整数");
  expect(html).toContain('<div class="mdmark-tree"');
  expect(html).not.toContain("data-open");
});

/** 色の名前の一覧（記載の警告の本文に出す） */
const COLOR_NAMES = [
  "blue",
  "red",
  "green",
  "yellow",
  "orange",
  "purple",
  "gray",
];

// 表の列の強調と行の色・バッジの色・本文の文字の色を、色の名前の data-color を持つ要素にする（正常系）
test("test_normal_when_named_colors", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"金額": {"highlight": {}}}, "rows": {"colors": [{"column": "状態", "value": "完了", "color": "green"}, {"column": "状態", "value": "保留", "color": "yellow"}, {"at": 3, "color": "red"}]}} -->',
    "",
    "| 名前 | 状態 | 金額 |",
    "| --- | --- | --- |",
    "| 見積もり | 完了 | 120 |",
    "| 契約 | 保留 | 80 |",
    "| 請求 | 未着手 | 45 |",
    "",
    "<!-- /table -->",
    "",
    "`badge:red:要確認` と `badge:v1:beta` と [決め手の 1 文]{color=blue}",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(findTags({ html, needle: "mdmark-col-highlight" })).toHaveLength(4);
  for (const tag of findTags({ html, needle: "mdmark-col-highlight" })) {
    expect(tag).toContain('data-color="blue"');
  }
  expect(startTags({ html, tagName: "th" })[2]).toContain(
    "mdmark-col-highlight",
  );
  expect(
    startTags({ html, tagName: "tr" })
      .slice(1)
      .map((tag) => /data-color="([a-z]+)"/.exec(tag)?.[1] ?? null),
  ).toEqual(["green", "yellow", "red"]);
  expect(html).toContain(
    '<span class="mdmark-badge" data-color="red">要確認</span>',
  );
  expect(html).toContain('<span class="mdmark-badge">v1:beta</span>');
  expect(html).toContain(
    '<span class="mdmark-color" data-color="blue">決め手の 1 文</span>',
  );
  expect(html).not.toContain("{color=blue}");
  expect(html).not.toContain("[決め手");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 色の名前の一覧に無い名前を記載の警告にし、色を付けない（正常系）
test("test_normal_when_color_unknown", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "data", "rows": {"colors": [{"column": "状態", "value": "完了", "color": "pink"}]}} -->',
    "",
    "| 名前 | 状態 |",
    "| --- | --- |",
    "| 見積もり | 完了 |",
    "",
    "<!-- /table -->",
    "",
    "[決め手の 1 文]{color=pink}",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const boxes = warnings(html);
  expect(boxes).toHaveLength(2);
  const [tableBox = "", paragraphBox = ""] = boxes;
  // 表の警告は表の前、段落の警告は段落の前
  expect(html.indexOf(tableBox)).toBeLessThan(
    html.indexOf('class="mdmark-table"'),
  );
  const paragraph = html.indexOf("<p>決め手の 1 文</p>");
  expect(paragraph).toBeGreaterThan(-1);
  expect(html.lastIndexOf(paragraphBox, paragraph)).toBeGreaterThan(
    html.indexOf("</table>"),
  );
  for (const box of boxes) {
    expect(box).toContain("pink");
    for (const name of COLOR_NAMES) {
      expect(box).toContain(name);
    }
  }
  for (const tag of startTags({ html, tagName: "tr" })) {
    expect(tag).not.toContain("data-color");
  }
  expect(html).not.toContain("mdmark-color");
  expect(html).not.toContain("{color=pink}");
  expect(html).not.toContain("[決め手");
});

// 画像だけの段落の画像を図にし、後ろの属性・title・テーマごとのフラグメントを適用する（正常系）
test("test_normal_when_image_attributes", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '![グラフ](chart.png "売上の推移"){width=300 align=center}',
    "",
    "![写真](photo.png){width=40% align=left nolightbox}",
    "",
    "![構成](arch-dark.png#only-dark)",
    "",
    "押す前に ![アイコン](icon.png){width=16} を確認する。",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const figures = startTags({ html, tagName: "figure" });
  expect(figures).toHaveLength(3);
  expect(figures[0]).toBe(
    '<figure class="mdmark-figure mdmark-image" data-align="center" data-fixed-width style="--mdmark-image-width: 300px">',
  );
  expect(innerHtml({ html, needle: 'data-align="center"' })).toContain(
    '<figcaption class="mdmark-figure-caption">売上の推移</figcaption>',
  );
  expect(figures[1]).toContain('data-align="left"');
  expect(figures[1]).toContain("--mdmark-image-width: 40%");
  expect(innerHtml({ html, needle: 'data-align="left"' })).not.toContain(
    "figcaption",
  );
  expect(findTag({ html, needle: 'src="photo.png"' })).toContain(
    "data-nolightbox",
  );
  expect(figures[2]).toContain("mdmark-only-dark");
  expect(findTag({ html, needle: 'alt="構成"' })).toContain(
    'src="arch-dark.png#only-dark"',
  );
  // 文の中の画像は図にせず、幅を img に配置する
  const icon = findTag({ html, needle: 'src="icon.png"' });
  expect(icon).toContain('style="--mdmark-image-width: 16px"');
  expect(html).toMatch(/<p>押す前に <img [^>]*src="icon.png"/);
  expect(html).not.toContain("{width=");
  expect(html).not.toContain("nolightbox}");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 読み込めない属性を記載の警告にし、読み込めた属性だけを適用する（正常系）
test("test_normal_when_image_attribute_invalid", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "![グラフ](chart.png){width=big align=center foo}",
    "",
    "押す前に ![アイコン](icon.png){align=left} を確認する。",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const boxes = warnings(html);
  expect(boxes).toHaveLength(2);
  const [figureBox = "", paragraphBox = ""] = boxes;
  expect(html.indexOf(figureBox)).toBeLessThan(html.indexOf("<figure"));
  expect(figureBox).toContain("width=big");
  expect(figureBox).toContain("foo");
  for (const name of ["width", "align", "nolightbox"]) {
    expect(figureBox).toContain(`<code>${name}</code>`);
  }
  const figure = findTag({ html, needle: "<figure" });
  expect(figure).toContain('data-align="center"');
  expect(figure).not.toContain("style=");
  expect(html.indexOf(paragraphBox)).toBeGreaterThan(html.indexOf("</figure>"));
  expect(html.indexOf(paragraphBox)).toBeLessThan(html.indexOf("<p>押す前に"));
  expect(paragraphBox).toContain("align");
  expect(paragraphBox).toContain("画像だけの段落");
  expect(html).not.toContain("{width=big");
  expect(html).not.toContain("{align=left}");
});

// 動画と画像ごとの max-height・ページの設定・設定の media.max-height を、この優先の順で --mdmark-media-max-height にする（正常系（動画と画像の高さの上限））
test("test_normal_when_media_max_height", async () => {
  // 準備
  const render = await loadRender();
  const body = [
    "![素材](clip.mp4)",
    "",
    "![素材](clip.mp4#b){max-height=40%}",
    "",
    "![写真](photo.png)",
    "",
    "![読み上げ](voice.mp3){max-height=40%}",
    "",
    "| 手順 | 画面 |",
    "| --- | --- |",
    "| 1 | ![セル](cell.png){max-height=40%} |",
    "",
    '<!-- gallery: {"columns": 2} -->',
    "",
    "![格子](grid.png){max-height=40%}",
    "",
    "<!-- /gallery -->",
  ].join("\n");
  const paged = `<!-- page: {"media": {"max-height": "100%"}} -->\n\n${body}`;
  const config = { media: { "max-height": "60%" } };
  /** `src` の要素を持つ図の開始タグ */
  const figureOf = ({ html, src }: { html: string; src: string }): string => {
    const at = html.indexOf(`src="${src}"`);
    const start = html.lastIndexOf("<figure", at);
    return html.slice(start, html.indexOf(">", start) + 1);
  };
  // 実行
  const first = render({ markdown: body, config });
  const second = render({ markdown: paged, config });
  const third = render({ markdown: body });
  // 検証: 1 回目は属性の無い動画と画像が設定の 60dvh、属性の動画が 40dvh
  expect(figureOf({ html: first, src: "clip.mp4" })).toContain(
    "--mdmark-media-max-height: 60dvh",
  );
  expect(figureOf({ html: first, src: "photo.png" })).toContain(
    "--mdmark-media-max-height: 60dvh",
  );
  for (const html of [first, second, third]) {
    expect(figureOf({ html, src: "clip.mp4#b" })).toContain(
      "--mdmark-media-max-height: 40dvh",
    );
  }
  // 検証: 2 回目はページの設定の 100dvh で、マーカーの文字が本文に無い
  expect(figureOf({ html: second, src: "clip.mp4" })).toContain(
    "--mdmark-media-max-height: 100dvh",
  );
  expect(figureOf({ html: second, src: "photo.png" })).toContain(
    "--mdmark-media-max-height: 100dvh",
  );
  expect(second).not.toContain("page:");
  // 検証: 3 回目は属性の無い動画と画像に変数を付けない
  expect(figureOf({ html: third, src: "clip.mp4" })).not.toContain(
    "--mdmark-media-max-height",
  );
  expect(figureOf({ html: third, src: "photo.png" })).not.toContain(
    "--mdmark-media-max-height",
  );
  // 検証: 音声・表のセルの中・ギャラリーの中には適用せず、それぞれの前に記載の警告がある
  for (const html of [first, second, third]) {
    expect(figureOf({ html, src: "voice.mp3" })).not.toContain(
      "--mdmark-media-max-height",
    );
    expect(findTag({ html, needle: 'src="cell.png"' })).not.toContain(
      "--mdmark-media-max-height",
    );
    expect(figureOf({ html, src: "grid.png" })).not.toContain(
      "--mdmark-media-max-height",
    );
    const boxes = warnings(html);
    for (const src of ["voice.mp3", "cell.png", "grid.png"]) {
      const box = boxes.find(
        (item) =>
          html.indexOf(item) < html.indexOf(`src="${src}"`) &&
          item.includes("max-height"),
      );
      expect(box, src).toBeDefined();
    }
  }
});

// 表のセルの中の動画・音声と modal・thumbnail の動画を、再生のボタンにする（正常系）
test("test_normal_when_media_open_button", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "| 手順 | 素材 |",
    "| --- | --- |",
    '| 1 | ![素材 1](m1.mp4 "手順 1 の画面") |',
    "| 2 | ![読み上げ](voice.mp3) |",
    "| 3 | ![素材 2](m2.mp4){thumbnail poster=m2.png} |",
    "",
    "![操作の様子](demo.mp4){modal autoplay}",
    "",
    "手順は ![手順](steps.mp4){modal} で確認する。",
    "",
    "![操作](demo2.mp4)",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証: 表のセルの中の動画と音声とサムネイル
  const m1 = findTag({ html, needle: 'data-media-src="m1.mp4"' });
  expect(m1).toContain('class="mdmark-media-open"');
  expect(m1).toContain('data-media-kind="video"');
  expect(m1).toContain('data-media-caption="手順 1 の画面"');
  const cell = /<td[^>]*>[\s\S]*?m1\.mp4[\s\S]*?<\/td>/.exec(html)?.[0] ?? "";
  expect(
    plainText(innerHtml({ html: cell, needle: "mdmark-media-open-label" })),
  ).toBe("素材 1");
  expect(cell).toContain('class="mdmark-media-open-caption"');
  expect(findTag({ html, needle: 'data-media-src="voice.mp3"' })).toContain(
    'data-media-kind="audio"',
  );
  const thumb = findTag({ html, needle: 'data-media-src="m2.mp4"' });
  expect(thumb).toContain("mdmark-media-thumb");
  expect(thumb).toContain('aria-label="素材 2"');
  const poster = findTag({ html, needle: 'src="m2.png"' });
  expect(poster).toMatch(/^<img\b/);
  expect(poster).toContain('alt=""');
  // 検証: 段落と文の途中
  const figure = innerHtml({
    html,
    needle: 'class="mdmark-media-inline-figure"',
  });
  const demo = findTag({ html: figure, needle: 'data-media-src="demo.mp4"' });
  expect(demo).toMatch(/\sdata-media-autoplay\b/);
  expect(demo).toMatch(/\sdata-media-muted\b/);
  const sentence = /<p>手順は [\s\S]*?<\/p>/.exec(html)?.[0] ?? "";
  expect(sentence.indexOf("手順は")).toBeLessThan(
    sentence.indexOf('data-media-src="steps.mp4"'),
  );
  expect(sentence.indexOf('data-media-src="steps.mp4"')).toBeLessThan(
    sentence.indexOf("で確認する。"),
  );
  // 検証: 属性の無い段落の動画は今までどおり
  expect(findTag({ html, needle: "<video" })).toContain('src="demo2.mp4"');
  for (const src of [
    "m1.mp4",
    "voice.mp3",
    "m2.mp4",
    "demo.mp4",
    "steps.mp4",
  ]) {
    expect(html).not.toMatch(
      new RegExp(
        `<(video|audio|img)\\b[^>]*\\ssrc="${src.replace(".", "\\.")}"`,
      ),
    );
  }
  expect(warnings(html)).toHaveLength(0);
});

// 画像の modal・thumbnail と、音声・poster の無い動画の thumbnail を記載の警告にする（異常系）
test("test_error_when_modal_attribute_unreadable", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "![グラフ](chart.png){modal width=300}",
    "",
    "![読み上げ](voice.mp3){thumbnail}",
    "",
    "![操作](demo.mp4){thumbnail}",
    "",
    "![操作の様子](demo2.mp4){modal width=320 align=center}",
    "",
    "| 素材 |",
    "| --- |",
    "| ![素材 1](m1.mp4){align=right} |",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証: 記載の警告
  const boxes = warnings(html);
  expect(boxes).toHaveLength(5);
  const all = boxes.join("");
  for (const text of [
    "modal",
    "thumbnail",
    "width=320",
    "align=center",
    "align=right",
  ]) {
    expect(all).toContain(text);
  }
  for (const name of ["width", "align", "nolightbox", "modal", "thumbnail"]) {
    expect(all).toContain(`<code>${name}</code>`);
  }
  expect(html.indexOf(boxes[4] ?? "")).toBeLessThan(html.indexOf("<table"));
  // 検証: 読み込めた属性は適用する
  expect(findTag({ html, needle: "<figure" })).toContain(
    "--mdmark-image-width: 300px",
  );
  expect(findTag({ html, needle: 'src="voice.mp3"' })).toMatch(/^<audio/);
  expect(html).not.toContain("mdmark-media-thumb");
  expect(findTag({ html, needle: 'src="demo.mp4"' })).toMatch(/^<video/);
  const demo2 = innerHtml({
    html,
    needle: 'class="mdmark-media-inline-figure"',
  });
  expect(
    findTag({ html: demo2, needle: 'data-media-src="demo2.mp4"' }),
  ).not.toContain("style=");
  expect(findTag({ html, needle: "mdmark-media-inline-figure" })).not.toContain(
    "data-align",
  );
  expect(findTag({ html, needle: 'data-media-src="m1.mp4"' })).not.toContain(
    "data-align",
  );
});

// ギャラリーのマーカーの範囲の画像を格子に並べ、fig のマーカーの番号にサブ図の番号を付ける（正常系）
test("test_normal_when_gallery", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- fig: {"id": "shots"} -->',
    '<!-- gallery: {"columns": 3} -->',
    '![開いた画面](open.png "開く")',
    '![記載した画面](write.png "記載する")',
    "<!-- /gallery -->",
    "",
    "<!-- gallery -->",
    "![一覧](list.png)",
    "![設定](settings.png)",
    "<!-- /gallery -->",
    "",
    "[図](#fig-shots) を確認する。",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const outer = innerHtml({ html, needle: 'id="fig-shots"' });
  expect(findTag({ html, needle: 'id="fig-shots"' })).toBe(
    '<figure class="mdmark-figure" id="fig-shots">',
  );
  expect(outer).toContain(
    '<div class="mdmark-gallery" style="--mdmark-gallery-cols: 3"><div class="mdmark-gallery-grid">',
  );
  expect(outer).toMatch(
    /<\/div><\/div><figcaption class="mdmark-figure-caption"><b>図 1<\/b><\/figcaption>$/,
  );
  expect(innerHtml({ html, needle: 'id="fig-shots-a"' })).toContain(
    '<figcaption class="mdmark-figure-caption"><b>図 1a</b>開く</figcaption>',
  );
  expect(innerHtml({ html, needle: 'id="fig-shots-b"' })).toContain(
    '<figcaption class="mdmark-figure-caption"><b>図 1b</b>記載する</figcaption>',
  );
  const galleries = findTags({ html, needle: 'class="mdmark-gallery"' });
  expect(galleries).toHaveLength(2);
  expect(galleries[1]).toContain("--mdmark-gallery-cols: 2");
  const second = html.slice(html.lastIndexOf('<div class="mdmark-gallery"'));
  expect(second).not.toContain("<b>図");
  expect(second).not.toContain('id="fig-');
  expect(html).toContain('<a href="#fig-shots">図 1</a>');
});

// 拡張子で動画・音声・GIF を分け、動画と音声を再生バー付きの要素にする（正常系）
test("test_normal_when_video_audio_gif", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '![操作の様子](demo.mp4 "保存までの操作"){autoplay loop poster=demo.png width=480}',
    "",
    "![スクリーンリーダー](voice.mp3)",
    "",
    "![ビルド](build.gif)",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(findTag({ html, needle: "mdmark-media" })).toBe(
    '<figure class="mdmark-figure mdmark-media" data-fixed-width style="--mdmark-image-width: 480px">',
  );
  const video = findTag({ html, needle: "<video" });
  for (const part of [
    'src="demo.mp4"',
    " controls",
    " autoplay",
    " muted",
    " loop",
    " playsinline",
    'preload="metadata"',
    'poster="demo.png"',
    'aria-label="操作の様子"',
  ]) {
    expect(video).toContain(part);
  }
  expect(html).toMatch(
    /<img class="mdmark-media-print" src="demo.png" alt="" ?\/?>/,
  );
  expect(innerHtml({ html, needle: "mdmark-media" })).toContain(
    '<figcaption class="mdmark-figure-caption">保存までの操作</figcaption>',
  );
  const audio = findTag({ html, needle: "<audio" });
  for (const part of [
    'src="voice.mp3"',
    " controls",
    'preload="metadata"',
    'aria-label="スクリーンリーダー"',
  ]) {
    expect(audio).toContain(part);
  }
  const audioFigure = html.slice(
    html.indexOf("<audio"),
    html.indexOf("</figure>", html.indexOf("<audio")),
  );
  expect(audioFigure).not.toContain("figcaption");
  expect(html.lastIndexOf("<figure", html.indexOf("<audio"))).toBe(
    html.indexOf('<figure class="mdmark-figure mdmark-media">'),
  );
  const gif = findTag({ html, needle: 'src="build.gif"' });
  expect(gif).toContain("data-gif");
  expect(html.lastIndexOf("<figure", html.indexOf('src="build.gif"'))).toBe(
    html.indexOf('<figure class="mdmark-figure mdmark-image">'),
  );
  expect(html).not.toContain("<button");
  expect(html).not.toContain("<canvas");
});

// リンク 1 つだけの段落を、拡張子でリンクのカードと添付のカードにする（正常系）
test("test_normal_when_cards", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "https://example.com/docs/guide",
    "",
    "[設計の資料](https://example.com/design)",
    "",
    "[仕様書](files/spec.pdf)",
    "",
    "詳しくは https://example.com/docs を確認する。",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const cards = html.match(/<a class="mdmark-card"[\s\S]*?<\/a>/g) ?? [];
  expect(cards).toHaveLength(3);
  const [link = "", titled = "", file = ""] = cards;
  expect(link).toMatch(
    /^<a class="mdmark-card" data-card="link" href="https:\/\/example.com\/docs\/guide">/,
  );
  expect(link).toContain(
    '<span class="mdmark-card-title">example.com/docs/guide</span>',
  );
  expect(link).toContain('<span class="mdmark-card-domain">example.com</span>');
  expect(link).toContain(
    '<span class="mdmark-card-url">https://example.com/docs/guide</span>',
  );
  expect(titled).toContain('<span class="mdmark-card-title">設計の資料</span>');
  expect(file).toMatch(
    /^<a class="mdmark-card" data-card="file" data-file-kind="pdf" href="files\/spec.pdf">/,
  );
  expect(file).toContain('<span class="mdmark-card-title">仕様書</span>');
  expect(file).toContain('<span class="mdmark-card-domain">PDF</span>');
  expect(file).toContain('<span class="mdmark-card-url">spec.pdf</span>');
  expect(html).toContain(
    '<p>詳しくは <a href="https://example.com/docs">https://example.com/docs</a> を確認する。</p>',
  );
  expect(html).not.toContain("iframe");
});

// width の属性を持たない動画を、ページの設定のマーカーか設定の media.width の幅で描き、width の属性を優先する（正常系（設定の既定の幅で動画を描く））
test("test_normal_when_default_video_width", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "![素材 1](clip.mp4)",
    "",
    "![素材 2](clip.mp4){width=320}",
    "",
    "![読み上げ](voice.mp3)",
  ].join("\n");
  const marked = `<!-- page: {"media": {"width": "80%"}} -->\n\n${markdown}`;
  const config = { media: { width: "50%" } };
  // 実行
  const first = render({ markdown, config });
  const second = render({ markdown: marked, config });
  const third = render({ markdown });
  // 検証
  const videoFigures = (html: string) =>
    startTags({ html, tagName: "figure" }).filter((tag) =>
      tag.includes("mdmark-media"),
    );
  const [firstVideo, firstSized, firstAudio] = videoFigures(first);
  expect(firstVideo).toBe(
    '<figure class="mdmark-figure mdmark-media" style="--mdmark-image-width: 50%">',
  );
  for (const html of [first, second, third]) {
    expect(videoFigures(html)[1]).toBe(
      '<figure class="mdmark-figure mdmark-media" data-fixed-width style="--mdmark-image-width: 320px">',
    );
  }
  expect(firstSized).toContain("320px");
  expect(firstAudio).toBe('<figure class="mdmark-figure mdmark-media">');
  expect(videoFigures(second)[0]).toBe(
    '<figure class="mdmark-figure mdmark-media" style="--mdmark-image-width: 80%">',
  );
  expect(second).not.toContain("page:");
  expect(videoFigures(third)[0]).toBe(
    '<figure class="mdmark-figure mdmark-media">',
  );
  expect(third).toBe(render({ markdown, config: {} }));
});

// 文書のマーカーで削除した新しい記法を、普通の Markdown として描く（正常系）
test("test_normal_when_media_features_disabled", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- features: {"text-color": false, "images": false, "cards": false} -->',
    "",
    "[決め手の 1 文]{color=blue}",
    "",
    "![グラフ](chart.png){width=300}",
    "",
    "https://example.com/docs",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).not.toContain("mdmark-color");
  expect(html).toContain("<p>[決め手の 1 文]{color=blue}</p>");
  expect(html).not.toContain("<figure");
  expect(html).toMatch(/<p><img [^>]*src="chart.png"[^>]*>\{width=300\}<\/p>/);
  expect(html).not.toContain("mdmark-card");
  expect(html).toContain(
    '<a href="https://example.com/docs">https://example.com/docs</a>',
  );
});

/** グラフの部品の定義の共通の項目（範囲と更新日） */
const CHART_META = { scope: "10 月", updated: "2026-10-31" };

/** グラフの部品の定義を `<!-- chart -->` の範囲の json のコードブロックにする */
const chartBlock = (definition: Record<string, unknown>): string => {
  return wrapDirective({
    directive: "chart",
    json: JSON.stringify({ ...CHART_META, ...definition }, null, 2),
  });
};

/** 横の軸の目盛り 3 つと、2 つの系列を持つグラフの部品の定義 */
const twoSeriesChart = (type: string): Record<string, unknown> => {
  return {
    type,
    title: `${type} のグラフ`,
    x: { label: "週", ticks: ["1", "2", "3"] },
    y: { label: "件" },
    series: [
      { name: "メール", points: [3, 5, 2] },
      { name: "フォーム", points: [4, 1, 6] },
    ],
  };
};

/** 系列の数を指定した折れ線のグラフの部品の定義 */
const lineChart = (count: number): Record<string, unknown> => {
  return {
    type: "line",
    title: `${String(count)} つの系列`,
    x: { label: "週", ticks: ["1", "2", "3"] },
    y: { label: "件" },
    series: Array.from({ length: count }, (...[, index]) => ({
      name: `窓口${String(index + 1)}`,
      points: [index, index + 1, index + 2],
    })),
  };
};

/** 項目 2 つのドーナツのグラフの部品の定義 */
const DONUT_CHART = {
  type: "donut",
  title: "返信の種類",
  items: [
    { name: "自動", value: 3 },
    { name: "担当者", value: 5 },
  ],
};

/** 棒と折れ線を組み合わせ、`y2` を持たないグラフの部品の定義 */
const COMBO_CHART = {
  type: "combo",
  title: "件数と解決数",
  x: { label: "週", ticks: ["1", "2", "3"] },
  y: { label: "件" },
  series: [
    { name: "件数", as: "bar", points: [3, 5, 2] },
    { name: "解決数", as: "line", points: [4, 1, 6] },
  ],
};

/** 描いた HTML の図を、`figure.mdmark-diagram` ごとに記載した順に返却する */
const chartFigures = (html: string): string[] => {
  return html.split('<figure class="mdmark-diagram"').slice(1);
};

/** 棒の `rect` の属性の値を数にして返却する */
const rectBox = (
  tag: string,
): {
  x: number;
  y: number;
  width: number;
  height: number;
} => {
  const value = (name: string): number =>
    Number(new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]);
  return {
    x: value("x"),
    y: value("y"),
    width: value("width"),
    height: value("height"),
  };
};

/** 図の中の、凡例の見本を除いた棒の `rect` を記載した順に返却する */
const chartBars = (figure: string): string[] => {
  const svg = /<svg[^>]*role="img"[\s\S]*?<\/svg>/.exec(figure)?.[0] ?? "";
  return matches({
    text: svg,
    pattern: /<rect[^>]*class="mdmark-diagram-bar"[^>]*>/g,
  });
};

// 表のマーカーの `header-rows=`・`row-header=` と `^^`・`<<` で、多段の見出し・行見出し・結合したセルを出す（正常系）
test("test_normal_when_table_cells_merged", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "data", "header": {"rows": 2, "columns": 1}} -->',
    "",
    "| 区分 | 値 | << | 備考 |",
    "| --- | --- | --- | --- |",
    "| 分類 | 件数 | 時間 | メモ |",
    "| A | 1 | 2 | x |",
    "| ^^ | 3 | 4 | y |",
    "| ^^ | 5 | 6 | z |",
    "",
    "<!-- /table -->",
    "",
    "| 列A | 列B |",
    "| --- | --- |",
    "| ^^ | << |",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const [merged = "", plain = ""] = html
    .split('<div class="mdmark-table"')
    .slice(1);
  const head = innerHtml({ html: merged, needle: "<thead" });
  const headRows = matches({ text: head, pattern: /<tr>[\s\S]*?<\/tr>/g });
  expect(headRows).toHaveLength(2);
  expect(startTags({ html: headRows[0] ?? "", tagName: "th" })[1]).toContain(
    'colspan="2"',
  );
  expect(headRows[0]).not.toContain("&lt;&lt;");
  const bodyRows = matches({
    text: innerHtml({ html: merged, needle: "<tbody" }),
    pattern: /<tr>[\s\S]*?<\/tr>/g,
  });
  for (const row of bodyRows) {
    expect(startTags({ html: row, tagName: "th" })[0]).toContain('scope="row"');
  }
  const firsts = bodyRows.map(
    (row) => startTags({ html: row, tagName: "th" })[0] ?? "",
  );
  expect(firsts[0]).toContain('rowspan="3"');
  for (const [index, row] of bodyRows.slice(1).entries()) {
    expect(firsts[index + 1]).toContain('data-merge="up"');
    expect(firsts[index + 1]).toContain("hidden");
    expect(row).toMatch(/<th[^>]*>A<\/th>/);
  }
  expect(merged.slice(0, merged.indexOf(">"))).toContain(
    'data-merge-columns="0"',
  );
  expect(plain).toContain('<td data-label="列A">^^</td>');
  expect(plain).toContain("&lt;&lt;");
  expect(plain).not.toMatch(/rowspan|colspan|data-merge/);
  expect(html).not.toContain('<div class="mdmark-syntax-warning"');
});

// 読み込めない `header-rows=` と、結合する相手の無い `^^`・`<<` を記載の警告にし、文字のまま出す（正常系）
test("test_normal_when_table_merge_invalid", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "data", "header": {"rows": 5}} -->',
    "",
    "| << | 列B |",
    "| --- | --- |",
    "| x | ^^ |",
    "| y | z |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const [box = ""] = warnings(html).map(plainText);
  expect(html.indexOf("mdmark-syntax-warning")).toBeLessThan(
    html.indexOf("<table"),
  );
  expect(box).toContain("header.rows");
  expect(box).toContain("5");
  expect(box).toContain("3");
  expect(box).toContain("<<");
  expect(box).toContain("左に結合するセルがありません");
  expect(box).toContain("^^");
  expect(box).toContain("見出しの行と本文の行をまたいで結合できません");
  expect(
    matches({ text: innerHtml({ html, needle: "<thead" }), pattern: /<tr>/g }),
  ).toHaveLength(1);
  expect(html).toContain("<th>&lt;&lt;</th>");
  expect(html).toContain('<td data-label="列B">^^</td>');
  expect(html).not.toMatch(/rowspan|colspan/);
  expect(html).toContain('data-features="sort pin filter resize"');
});

// 注意書きのタイトル・`+` の開いた折り畳み・入れ子を出す（正常系）
test("test_normal_when_callout_titled_and_nested", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "> [!TIP] 設定を先に確認する",
    "> タイトルを付けた本文",
    "",
    "> [!NOTE]+ 詳細",
    "> 開いて描く本文",
    "",
    "> [!WARNING]",
    "> 外側の本文",
    ">",
    "> > [!TIP]",
    "> > 内側の本文",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toContain(
    '<div class="markdown-alert markdown-alert-tip"><p class="markdown-alert-title"><span class="mdmark-label-text"><span class="mdmark-visually-hidden">ヒント: </span>設定を先に確認する</span></p><p>タイトルを付けた本文</p>',
  );
  expect(html).toMatch(
    /<div class="markdown-alert markdown-alert-note mdmark-fold"><p class="markdown-alert-title mdmark-fold-title">[\s\S]*?詳細<\/span><\/p><details class="mdmark-alert-details" open><summary aria-label="補足: 詳細"><\/summary><div class="mdmark-fold-body"><p>開いて描く本文<\/p>/,
  );
  const warning = html.slice(html.indexOf("markdown-alert-warning"));
  expect(warning).toMatch(
    /<p>外側の本文<\/p>\s*<div class="markdown-alert markdown-alert-tip">[\s\S]*?<p>内側の本文<\/p>/,
  );
  for (const mark of ["[!TIP]", "[!NOTE]", "[!WARNING]"]) {
    expect(html).not.toContain(mark);
  }
});

/** 外側のタブの `macOS` の中に内側のタブを配置した Markdown。`closeInner` が偽なら内側の閉じのマーカーを記載しない */
const nestedTabs = (closeInner: boolean): string => {
  return [
    "<!-- tabs -->",
    "",
    "### macOS",
    "",
    "<!-- tabs -->",
    "",
    "#### zsh",
    "",
    "zsh の本文",
    "",
    "#### bash",
    "",
    "bash の本文",
    "",
    ...(closeInner ? ["<!-- /tabs -->", ""] : []),
    "### **Windows**",
    "",
    "Windows の本文",
    "",
    "<!-- /tabs -->",
    "",
  ].join("\n");
};

// タブの中にタブを入れ子にし、強調したタブ名を強調のまま出す（正常系）
test("test_normal_when_tabs_nested", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({ markdown: nestedTabs(true) });
  // 検証
  expect(html).toMatch(
    /^<div class="mdmark-tabs"><div class="mdmark-tab-panel"><p class="mdmark-tab-title">macOS<\/p><div class="mdmark-tabs">/,
  );
  const inner = html.slice(html.indexOf('<div class="mdmark-tabs">', 1));
  expect(inner).toContain('<p class="mdmark-tab-title">zsh</p>');
  expect(inner).toContain('<p class="mdmark-tab-title">bash</p>');
  // 内側のタブを除いた外側の直下のパネルは macOS と Windows の 2 つ
  const outer = html.replace(
    /<div class="mdmark-tabs"><div class="mdmark-tab-panel"><p class="mdmark-tab-title">zsh[\s\S]*?bash の本文<\/p>\s*<\/div><\/div>/,
    "",
  );
  expect(
    matches({ text: outer, pattern: /class="mdmark-tab-panel"/g }),
  ).toHaveLength(2);
  expect(html).toContain(
    '<p class="mdmark-tab-title"><strong>Windows</strong></p>',
  );
  expect(html).not.toContain("**");
  expect(html).not.toContain("mdmark-syntax-warning");
  expect(html).not.toContain("<!--");
});

// 内側の閉じのマーカーが無い入れ子のタブは、外側の開きに記載の警告を配置し、見出しと本文のまま出す（正常系）
test("test_normal_when_nested_tabs_unclosed", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({ markdown: nestedTabs(false) });
  // 検証
  const boxes = warnings(html);
  expect(boxes).toHaveLength(1);
  expect(html.indexOf("mdmark-syntax-warning")).toBeLessThan(
    html.indexOf("macOS"),
  );
  expect(plainText(boxes[0] ?? "")).toContain("閉じのマーカー");
  expect(html).not.toContain('<div class="mdmark-tabs"');
  for (const [tag, name] of [
    ["h3", "macOS"],
    ["h3", "<strong>Windows</strong>"],
    ["h4", "zsh"],
    ["h4", "bash"],
  ]) {
    expect(html).toMatch(new RegExp(`<${String(tag)}[^>]*>${String(name)}<a `));
  }
  for (const body of ["zsh の本文", "bash の本文", "Windows の本文"]) {
    expect(html).toContain(`<p>${body}</p>`);
  }
});

/** 積み上げの棒: 1 つ目の項目で 2 つ目の系列が 1 つ目の上に載り、高さの和が値 7 の高さ */
const expectStackedBars = (figure: string) => {
  const [first, , second] = chartBars(figure).map(rectBox);
  if (!first || !second) throw new Error("積み上げの棒が無い");
  expect(second.x).toBe(first.x);
  expect(second.y + second.height).toBeCloseTo(first.y);
  const unit = first.height / 3;
  expect(first.height + second.height).toBeCloseTo(unit * 7);
};

/** 横の棒: 値が大きいほど幅が広く、縦の位置で項目を分ける */
const expectHorizontalBars = (figure: string) => {
  const bars = chartBars(figure).map(rectBox);
  const [three, five, two] = bars;
  if (!three || !five || !two) throw new Error("横の棒が無い");
  expect(five.width).toBeGreaterThan(three.width);
  expect(three.width).toBeGreaterThan(two.width);
  expect(new Set(bars.slice(0, 3).map((bar) => bar.y)).size).toBe(3);
  expect(new Set(bars.slice(0, 3).map((bar) => bar.x)).size).toBe(1);
};

// 追加したグラフの種類と 6 つの系列を、タイトルと凡例を持つ図に描く（正常系）
test("test_normal_when_chart_types_added", async () => {
  // 準備
  const render = await loadRender();
  const stackedBar = {
    type: "stacked-bar",
    title: "積み上げの棒",
    x: { label: "窓口", ticks: ["メール", "電話"] },
    y: { label: "件" },
    series: [
      { name: "回答", points: [3, 5] },
      { name: "回送", points: [4, 1] },
    ],
  };
  const bubble = {
    type: "bubble",
    title: "長さと時間と件数",
    x: { label: "字" },
    y: { label: "分" },
    size: { label: "件数" },
    series: [
      {
        name: "自動",
        points: [
          [1, 2, 3],
          [2, 3, 4],
        ],
      },
      {
        name: "担当者",
        points: [
          [3, 1, 2],
          [4, 2, 5],
        ],
      },
    ],
  };
  const markdown = [
    chartBlock(twoSeriesChart("area")),
    chartBlock(stackedBar),
    chartBlock(twoSeriesChart("stacked-area")),
    chartBlock(twoSeriesChart("horizontal-bar")),
    chartBlock(DONUT_CHART),
    chartBlock(twoSeriesChart("radar")),
    chartBlock(bubble),
    chartBlock(COMBO_CHART),
    chartBlock(lineChart(6)),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const figures = chartFigures(html);
  expect(figures).toHaveLength(9);
  for (const figure of figures) {
    expect(figure).toMatch(/^ data-diagram="chart"/);
    expect(figure).toContain("mdmark-diagram-title");
    expect(figure).toContain("mdmark-diagram-legend");
  }
  expect(html).not.toContain("mdmark-syntax-warning");
  const [
    ,
    stacked = "",
    ,
    horizontal = "",
    donut = "",
    ,
    ,
    combo = "",
    six = "",
  ] = figures;
  expectStackedBars(stacked);
  expectHorizontalBars(horizontal);
  // ドーナツ: 扇形が外と内の 2 つの弧を持つ
  const slices = matches({
    text: donut,
    pattern: /<path class="mdmark-diagram-slice" d="[^"]*"/g,
  });
  expect(slices).toHaveLength(2);
  for (const slice of slices) {
    expect(matches({ text: slice, pattern: / A/g })).toHaveLength(2);
  }
  // 組み合わせ: 1 つ目の系列が棒、2 つ目の系列が折れ線
  expect(chartBars(combo)).toHaveLength(3);
  expect(combo).toMatch(
    /<path class="mdmark-diagram-series" data-series="2" d="M[^"]* L/,
  );
  // 6 つの系列の折れ線: 系列 1〜6 と凡例の 6 つの名前
  for (let index = 1; index <= 6; index += 1) {
    expect(six).toContain(`data-series="${String(index)}"`);
    expect(six).toContain(`窓口${String(index)}`);
  }
});

// 系列（ドーナツは項目）が 6 つを超えるグラフを描かず、記載の警告にする（正常系）
test("test_normal_when_chart_series_too_many", async () => {
  // 準備
  const render = await loadRender();
  const manyItems = {
    ...DONUT_CHART,
    items: Array.from({ length: 7 }, (...[, index]) => ({
      name: `種類${String(index + 1)}`,
      value: index + 1,
    })),
  };
  const markdown = [
    chartBlock(lineChart(7)),
    chartBlock(manyItems),
    chartBlock(lineChart(6)),
    "段落の本文",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const [series = "", items = ""] = warnings(html).map(plainText);
  expect(series).toContain("系列が 7 つ");
  expect(series).toContain("1〜6");
  expect(items).toContain("項目が 7 つ");
  expect(items).toContain("1〜6");
  expect(chartFigures(html)).toHaveLength(1);
  expect(html).toContain("<p>段落の本文</p>");
});

// 埋め込んだ HTML の中のドーナツと組み合わせのチャートを、`<!-- chart -->` と同じ図に描く（正常系）
test("test_normal_when_embedded_chart_types_added", async () => {
  // 準備
  const render = await loadRender();
  const element = (definition: Record<string, unknown>): string =>
    `<mdmark-chart>${JSON.stringify({ ...CHART_META, ...definition })}</mdmark-chart>`;
  const markdown = [
    wrapHtml({
      html: `<div>${element(DONUT_CHART)}${element(COMBO_CHART)}</div>`,
    }),
    chartBlock(DONUT_CHART),
    chartBlock(COMBO_CHART),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const normalized = (pattern: RegExp): string[] =>
    matches({ text: html, pattern }).map((part) =>
      part.replace(/mdmark-diagram-\d+/g, "mdmark-diagram-N"),
    );
  const svgs = normalized(/<svg[^>]*role="img"[\s\S]*?<\/svg>/g);
  expect(svgs).toHaveLength(4);
  expect(svgs[0]).toBe(svgs[2]);
  expect(svgs[1]).toBe(svgs[3]);
  const legends = normalized(
    /<(?:ul|div)[^>]*mdmark-diagram-legend[\s\S]*?<\/(?:ul|div)>/g,
  );
  expect(legends[0]).toBe(legends[2]);
  expect(legends[1]).toBe(legends[3]);
  expect(html).not.toContain("mdmark-syntax-warning");
  expect(html).not.toContain("<mdmark-chart");
});

// 行末の `[!code focus]`・`[!code error]`・`[!code warning]` を行の種類にし、マーカーを取り除く（正常系）
test("test_normal_when_code_focus_error_warning", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "```ts",
    "foo(); // [!code focus]",
    "bar(); // [!code error]",
    "baz(); // [!code warning]",
    "qux();",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const [pre = ""] = startTags({ html, tagName: "pre" });
  expect(pre).toContain('class="mdmark-code-lines mdmark-code-has-focus"');
  const lines = startTags({ html, tagName: "span" }).filter((tag) =>
    tag.includes('"mdmark-code-line"'),
  );
  expect(lines.map((tag) => /data-kind="([^"]*)"/.exec(tag)?.[1])).toEqual([
    "focus",
    "error",
    "warning",
    undefined,
  ]);
  expect(html).not.toContain("[!code");
  expect(html).not.toContain("//");
});

/** 行に分けたコードブロックの、行ごとの開始タグを記載した順に返却する */
const codeLineTags = (block: string): string[] => {
  return startTags({ html: block, tagName: "span" }).filter((tag) =>
    tag.includes('"mdmark-code-line"'),
  );
};

// インデントのある行に深さと畳める行の数を付け、`fold=` の行を畳んで出す（正常系）
test("test_normal_when_code_foldable", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- code: {"fold": [2]} -->',
    "",
    "```yaml",
    "a:",
    "  b:",
    "    c: 1",
    "  d: 2",
    "```",
    "",
    "```json",
    "{",
    '  "a": {',
    '    "b": 1',
    "  }",
    "}",
    "```",
    "",
    "```tree",
    "src/",
    "├── a.ts",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const [yaml = "", json = ""] = codeBlocks(html);
  const [a = "", b = "", c = "", d = ""] = codeLineTags(yaml);
  expect(a).toContain('data-fold-lines="3"');
  expect(a).not.toContain("data-indent");
  expect(b).toContain('data-indent="1"');
  expect(b).toContain('data-fold-lines="1"');
  expect(b).toContain("data-folded");
  expect(c).toContain('data-indent="2"');
  expect(d).toContain('data-indent="1"');
  expect(d).not.toContain("data-fold-lines");
  // 閉じ括弧の行は畳む行に含めない
  const [open = "", inner = ""] = codeLineTags(json);
  expect(open).toContain('data-fold-lines="3"');
  expect(inner).toContain('data-fold-lines="1"');
  const tree = html.slice(html.indexOf('class="mdmark-tree"'));
  expect(tree).not.toContain("mdmark-code-line");
  expect(tree).not.toContain("data-fold-lines");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 畳めない行とコードブロックに無い行の `fold=` を記載の警告にし、畳める行だけを畳む（正常系）
test("test_normal_when_code_fold_invalid", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- code: {"fold": [1, 3, 99]} -->',
    "",
    "```yaml",
    "a:",
    "  b: 1",
    "c: 2",
    "d: 3",
    "e: 4",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const boxes = warnings(html);
  expect(boxes).toHaveLength(1);
  expect(html.indexOf("mdmark-syntax-warning")).toBeLessThan(
    html.indexOf("<pre"),
  );
  const box = plainText(boxes[0] ?? "");
  expect(box).toContain("3 行目");
  expect(box).toContain("畳めません");
  expect(box).toContain("99");
  const lines = codeLineTags(html);
  expect(lines.map((tag) => tag.includes("data-folded"))).toEqual([
    true,
    false,
    false,
    false,
    false,
  ]);
  for (const text of ["a:", "  b: 1", "c: 2", "d: 3", "e: 4"]) {
    expect(html).toContain(`<span class="mdmark-code-text">${text}</span>`);
  }
});

/** 1 つ目の段落に参照、2 つ目の段落に行内の脚注を持ち、途中に 2 段落の定義を配置した文書 */
const FOOTNOTES_MARKDOWN = [
  "出典がある[^src]。",
  "",
  "[^src]: 出典の説明",
  "",
  "    [詳しく](https://example.com)",
  "",
  "行内にも記載できる^[行内の補足]。",
  "",
].join("\n");

// `[^ラベル]`・定義・行内の `^[中身]` を、番号・ツールチップ・末尾の閉じた一覧にする（正常系）
test("test_normal_when_footnotes", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({ markdown: FOOTNOTES_MARKDOWN });
  // 検証
  const [first = "", second = ""] = html.split("</p>");
  const firstLink = findTag({ html: first, needle: "mdmark-fn-link" });
  expect(firstLink).toContain('id="mdmark-fnref-1-0"');
  expect(firstLink).toContain('href="#mdmark-fn-1"');
  expect(plainText(innerHtml({ html: first, needle: "mdmark-fn-link" }))).toBe(
    "脚注 1",
  );
  const secondLink = findTag({ html: second, needle: "mdmark-fn-link" });
  expect(secondLink).toContain('id="mdmark-fnref-2-0"');
  expect(plainText(innerHtml({ html: second, needle: "mdmark-fn-link" }))).toBe(
    "脚注 2",
  );
  const firstTip = findTag({ html, needle: 'id="mdmark-fn-tip-1-0"' });
  expect(firstTip).toContain('role="group"');
  expect(firstTip).toContain('aria-label="脚注 1"');
  expect(firstLink).toContain('aria-details="mdmark-fn-tip-1-0"');
  const firstTipBody = innerHtml({ html, needle: 'id="mdmark-fn-tip-1-0"' });
  expect(
    plainText(innerHtml({ html: firstTipBody, needle: "mdmark-fn-tip-title" })),
  ).toBe("脚注 1");
  expect(firstTipBody).toContain("出典の説明");
  expect(firstTipBody).toContain('<a href="https://example.com">詳しく</a>');
  expect(findTag({ html, needle: 'id="mdmark-fn-tip-2-0"' })).toContain(
    'role="tooltip"',
  );
  expect(secondLink).toContain('aria-describedby="mdmark-fn-tip-2-0"');
  expect(innerHtml({ html, needle: 'id="mdmark-fn-tip-2-0"' })).toContain(
    "行内の補足",
  );
  const list = findTag({ html, needle: "mdmark-footnotes" });
  expect(list).toBe('<details class="mdmark-footnotes">');
  expect(html.trimEnd().endsWith("</details>")).toBe(true);
  expect(innerHtml({ html, needle: "<summary" })).toBe("脚注（2 件）");
  const items = findTags({ html, needle: "mdmark-fn-item" }).map(
    (tag) => /id="([^"]*)"/.exec(tag)?.[1],
  );
  expect(items).toEqual(["mdmark-fn-1", "mdmark-fn-2"]);
  for (const number of [1, 2]) {
    expect(
      innerHtml({ html, needle: `id="mdmark-fn-${String(number)}"` }),
    ).toContain(`href="#mdmark-fnref-${String(number)}-0"`);
  }
  expect(html).not.toContain("[^src]");
  expect(html).not.toContain("^[");
});

// ラベルを大文字小文字を区別せずに照合し、最初の定義を採り、定義の無い参照とリンクを文字のまま残す（正常系）
test("test_normal_when_footnotes_matched", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "[^Note] と [^note] と [^missing] と [^x](https://example.com)",
    "",
    "[^note]: 1 つ目",
    "",
    "[^NOTE]: 2 つ目",
    "",
    "[^unused]: 使用しない",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const refs = findTags({ html, needle: "mdmark-fn-link" }).map(
    (tag) => /id="([^"]*)"/.exec(tag)?.[1],
  );
  expect(refs).toEqual(["mdmark-fnref-1-0", "mdmark-fnref-1-1"]);
  expect(plainText(innerHtml({ html, needle: 'id="mdmark-fn-tip-1-0"' }))).toBe(
    "脚注 11 つ目",
  );
  // 戻るリンクのスクリーンリーダー向けの名前（`2 つ目の参照`）は除き、画面に出る文字で確認する
  expect(plainText(html)).not.toContain("2 つ目");
  expect(html).toContain("[^missing]");
  expect(html).toContain('<a href="https://example.com">^x</a>');
  expect(findTags({ html, needle: "mdmark-fn-item" })).toHaveLength(1);
  const backs = findTags({
    html: innerHtml({ html, needle: 'id="mdmark-fn-1"' }),
    needle: "mdmark-fn-back",
  });
  expect(backs).toHaveLength(2);
  expect(
    matches({
      text: innerHtml({ html, needle: 'id="mdmark-fn-1"' }),
      pattern: /<\/svg>([ab])<\/a>/g,
    }),
  ).toEqual(["</svg>a</a>", "</svg>b</a>"]);
  expect(html).not.toContain("使用しない");
});

// 文書のマーカーで `footnotes` を削除し、参照と定義を記載した文字のまま記載した位置に残す（正常系）
test("test_normal_when_footnotes_disabled", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- features: {"footnotes": false} -->',
    "",
    "出典がある[^src] と ^[補足]。",
    "",
    "[^src]: 出典の説明",
    "",
    "終わり",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toContain("<p>出典がある[^src] と ^[補足]。</p>");
  expect(html).not.toContain("<a ");
  const definitionAt = html.indexOf("<p>[^src]: 出典の説明</p>");
  expect(definitionAt).toBeGreaterThan(-1);
  expect(definitionAt).toBeLessThan(html.indexOf("<p>終わり</p>"));
  expect(html).not.toMatch(/class="mdmark-fn-/);
  expect(html).not.toContain("mdmark-footnotes");
});

/** 注記を本文と表のセルから参照し、脚注の直後にも参照する文書（インターフェース定義『文書をHTML文字列にする』の正常系（注記）） */
const ANNOTATIONS_MARKDOWN = [
  "入力の値を判定してから、次の処理へ進む※[cond]。",
  "",
  "| 判定 | 結果 |",
  "| --- | --- |",
  "| 満たす | 次へ進む |",
  "| 満たさない | 処理しない※[cond] |",
  "",
  "画像を埋め込む[^1]※[img]。",
  "",
  "※[img]: 画像は data URL で埋める。",
  "",
  "※[cond]: 条件を満たさないときは次の工程へ進む。",
  "",
  "[^1]: 補足の文",
  "",
].join("\n");

// 注記を本文と表のセルから参照し、番号・ツールチップ・末尾の閉じた注記の一覧にする（正常系）
test("test_normal_when_annotations", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({ markdown: ANNOTATIONS_MARKDOWN });
  // 検証
  const [paragraph = "", table = ""] =
    html.split("</table>")[0]?.split("<table") ?? [];
  for (const [part, id] of [
    [paragraph, "mdmark-noteref-1-0"],
    [table, "mdmark-noteref-1-1"],
  ] as const) {
    const link = findTag({ html: part, needle: `id="${id}"` });
    expect(findTag({ html: part, needle: "mdmark-note-ref" })).toContain(
      "mdmark-fn-ref",
    );
    expect(link).toContain('class="mdmark-fn-link"');
    expect(link).toContain('href="#mdmark-note-1"');
    expect(plainText(innerHtml({ html: part, needle: `id="${id}"` }))).toBe(
      "注記 1",
    );
  }
  const tip = findTag({ html, needle: 'id="mdmark-note-tip-1-0"' });
  expect(tip).toContain('role="tooltip"');
  expect(findTag({ html, needle: 'id="mdmark-noteref-1-0"' })).toContain(
    'aria-describedby="mdmark-note-tip-1-0"',
  );
  expect(
    plainText(innerHtml({ html, needle: 'id="mdmark-note-tip-1-0"' })),
  ).toBe("注記 1条件を満たさないときは次の工程へ進む。");
  const third = findTags({ html, needle: "mdmark-note-ref" })[2] ?? "";
  expect(third).toContain("is-after-ref");
  expect(
    plainText(innerHtml({ html, needle: 'id="mdmark-noteref-2-0"' })),
  ).toBe("注記 2");
  expect(html).toContain('id="mdmark-fnref-1-0"');
  const footnotesAt = html.indexOf('<details class="mdmark-footnotes">');
  const notesAt = html.indexOf(
    '<details class="mdmark-footnotes mdmark-notes">',
  );
  expect(footnotesAt).toBeGreaterThan(-1);
  expect(notesAt).toBeGreaterThan(footnotesAt);
  const notes = html.slice(notesAt);
  expect(innerHtml({ html: notes, needle: "<summary" })).toBe("注記（2 件）");
  const items = findTags({ html: notes, needle: "mdmark-fn-item" }).map(
    (tag) => /id="([^"]*)"/.exec(tag)?.[1],
  );
  expect(items).toEqual(["mdmark-note-1", "mdmark-note-2"]);
  expect(innerHtml({ html: notes, needle: 'id="mdmark-note-1"' })).toContain(
    "条件を満たさないときは次の工程へ進む。",
  );
  expect(
    findTags({
      html: innerHtml({ html: notes, needle: 'id="mdmark-note-1"' }),
      needle: "mdmark-fn-back",
    }),
  ).toHaveLength(2);
  expect(html).not.toContain("※[cond]");
  expect(html).not.toContain("※[img]");
});

// 定義の無い参照・参照されていない定義・同じ ID の 2 つ目の定義に記載の警告を配置し、前の定義を使用する（異常系）
test("test_error_when_annotations_mismatch", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "未定義の※[missing]と、既定の※[cond]。",
    "",
    "※[cond]: 前の定義",
    "",
    "※[cond]: 後の定義",
    "",
    "※[unused]: 使用しない",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const warnings = matches({
    text: html,
    pattern: /<div class="mdmark-syntax-warning"[\s\S]*?<\/div>/g,
  }).map(plainText);
  expect(warnings).toHaveLength(3);
  expect(warnings[0]).toContain("※[missing]");
  expect(html.indexOf("mdmark-syntax-warning")).toBeLessThan(
    html.indexOf("未定義の"),
  );
  expect(html).toContain("未定義の※[missing]と");
  expect(warnings[1]).toContain("※[cond]");
  expect(warnings[1]).toContain("既に");
  expect(
    plainText(innerHtml({ html, needle: 'id="mdmark-note-tip-1-0"' })),
  ).toBe("注記 1前の定義");
  expect(html).not.toContain("後の定義");
  expect(warnings[2]).toContain("※[unused]");
  expect(warnings[2]).toContain("参照されていません");
  expect(html).not.toContain("使用しない");
  const items = findTags({ html, needle: "mdmark-fn-item" }).map(
    (tag) => /id="([^"]*)"/.exec(tag)?.[1],
  );
  expect(items).toEqual(["mdmark-note-1"]);
});

// ※ の直後の [ID] がリンクになるときはリンクを優先し、注記の参照にしない（正常系）
test("test_normal_when_annotations_and_link_references", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "注記の※[cond]と、省略形の※[site]と、簡略形の※[site][]と、インラインの※[cond](https://example.com/a)。",
    "",
    "[Site]: https://example.com/b",
    "",
    "※[cond]: 条件の補足",
    "",
    "※[site]: 使われない補足",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(findTags({ html, needle: "mdmark-note-ref" })).toHaveLength(1);
  expect(html).toContain('id="mdmark-noteref-1-0"');
  expect(
    matches({
      text: html,
      pattern: /※<a href="https:\/\/example\.com\/b">site<\/a>/g,
    }),
  ).toHaveLength(2);
  expect(html).toContain('※<a href="https://example.com/a">cond</a>');
  const warnings = matches({
    text: html,
    pattern: /<div class="mdmark-syntax-warning"[\s\S]*?<\/div>/g,
  }).map(plainText);
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toContain("※[site]");
  expect(warnings[0]).toContain("参照されていません");
});

// 文書のマーカーで `annotations` を削除し、参照と定義を記載した文字のまま記載した位置に残す（正常系）
test("test_normal_when_annotations_disabled", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- features: {"annotations": false} -->',
    "",
    "判定する※[cond]。",
    "",
    "※[cond]: 条件の補足",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(html).toContain("<p>判定する※[cond]。</p>");
  expect(html).toContain("<p>※[cond]: 条件の補足</p>");
  expect(html).not.toContain("mdmark-note-ref");
  expect(html).not.toContain("mdmark-notes");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// wrap を持つコードブロックとファイルツリーに折り返す class を付け、値を持つ wrap= を記載の警告にする（正常系）
test("test_normal_when_wrap", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- code: {"lines": {}, "wrap": true} -->',
    "",
    "```ts",
    "const a = 1;",
    "const b = 2;",
    "const c = 3;",
    "```",
    "",
    '<!-- code: {"wrap": true} -->',
    "",
    "```ts",
    "const a = 1;",
    "```",
    "",
    "```ts",
    "const plain = 1;",
    "```",
    "",
    '<!-- tree: {"depth": "all", "wrap": true} -->',
    "",
    "```tree",
    "src/",
    "└── a.ts",
    "```",
    "",
    '<!-- code: {"wrap": "yes"} -->',
    "",
    "```ts",
    "const valued = 1;",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const pres = startTags({ html, tagName: "pre" });
  const classOf = (tag: string) =>
    /class="([^"]*)"/.exec(tag)?.[1]?.split(" ") ?? [];
  expect(classOf(pres[0] ?? "")).toEqual(
    expect.arrayContaining([
      "mdmark-code-lines",
      "mdmark-code-numbered",
      "mdmark-code-wrap",
    ]),
  );
  expect(
    codeLineTags(codeBlocks(html)[0] ?? "").map(
      (tag) => /data-line="(\d+)"/.exec(tag)?.[1],
    ),
  ).toEqual(["1", "2", "3"]);
  expect(classOf(pres[1] ?? "")).toEqual(
    expect.arrayContaining(["mdmark-code-lines", "mdmark-code-wrap"]),
  );
  expect(classOf(pres[1] ?? "")).not.toContain("mdmark-code-numbered");
  expect(classOf(pres[2] ?? "")).not.toContain("mdmark-code-wrap");
  const tree = startTags({ html, tagName: "div" }).find((tag) =>
    tag.includes("mdmark-tree"),
  );
  expect(tree).toContain("mdmark-tree-wrap");
  expect(tree).toContain('data-open="all"');
  const [warning = ""] = warnings(html);
  expect(plainText(warning)).toContain("wrap");
  expect(plainText(warning)).toContain('"yes"');
  expect(plainText(warning)).toContain("true");
  expect(plainText(warning)).toContain("false");
  expect(html.indexOf(warning)).toBeLessThan(html.indexOf("const valued"));
  expect(classOf(pres[3] ?? "")).not.toContain("mdmark-code-wrap");
});

/** 1〜12 行目に `const v{行} = {行};` を持つ `src/app.ts` の本文 */
const APP_TS = Array.from(
  { length: 12 },
  (...[, index]) => `const v${String(index + 1)} = ${String(index + 1)};`,
).join("\n");

/** `共通/手順.md`（準備・実行・片付け。実行の下に表と `../src/app.ts#L1` の取り込み） */
const PROCEDURE_MD = [
  "## 準備",
  "",
  "準備の段落",
  "",
  "## 実行",
  "",
  "実行の段落",
  "",
  '<!-- table: {"kind": "data"} -->',
  "",
  "| 手順 | 担当 |",
  "| --- | --- |",
  "| ビルド | 開発者 |",
  "",
  "<!-- /table -->",
  "",
  '<!-- include: {"path": "../src/app.ts", "heading": "L1"} -->',
  "",
  "## 片付け",
  "",
  "片付けの段落",
  "",
].join("\n");

// 行内の新しい記法を、スクリプト無しで読み込める HTML にする（正常系）
test("test_normal_when_inline_notations", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "## `icon:flag` はじめに",
    "",
    "`icon:sailboat` と `icon\\:check` と `kbd:Ctrl+C` と `kbd:Ctrl++` と ==決め手== と ==例外=={color=green} と <ruby>漢字<rt>かんじ</rt></ruby>",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(
    innerHtml({
      html: innerHtml({ html, needle: "<h2" }),
      needle: 'data-icon="flag"',
    }),
  ).toContain("<svg");
  expect(findTag({ html, needle: 'data-icon="flag"' })).toBe(
    '<span class="mdmark-inline-icon" data-icon="flag" aria-hidden="true">',
  );
  expect(html).toContain(
    '<span class="mdmark-inline-icon" data-icon="sailboat" aria-hidden="true"></span>',
  );
  expect(html).toContain("<code>icon:check</code>");
  expect(html).toContain(
    '<span class="mdmark-kbd-group"><kbd class="mdmark-kbd">Ctrl</kbd><span class="mdmark-kbd-join">+</span><kbd class="mdmark-kbd">C</kbd></span>',
  );
  expect(html).toContain(
    '<span class="mdmark-kbd-group"><kbd class="mdmark-kbd">Ctrl</kbd><span class="mdmark-kbd-join">+</span><kbd class="mdmark-kbd">+</kbd></span>',
  );
  expect(html).toContain('<mark class="mdmark-highlight">決め手</mark>');
  expect(html).toContain(
    '<mark class="mdmark-highlight" data-color="green">例外</mark>',
  );
  expect(html).not.toContain("==");
  expect(html).not.toContain("{color=");
  expect(html).toContain("<ruby>漢字<rt>かんじ</rt></ruby>");
  expect(html).not.toContain("icon:flag");
  expect(html).not.toContain("kbd:");
});

// opts.icons にあるまとめていない名前を、その構造の svg で描く（正常系）
test("test_normal_when_icon_nodes", async () => {
  // 準備
  const render = await loadRender();
  const icons: Record<string, Array<[string, Record<string, string>]>> = {
    sailboat: [
      ["path", { d: "M22 18H2a4 4 0 0 0 4 4h12a4 4 0 0 0 4-4Z" }],
      ["path", { d: "M21 14 10 2 3 14h18Z", onclick: "x" }],
    ],
  };
  // 実行
  const html = render({ markdown: "`icon:sailboat`\n", icons });
  // 検証
  const icon = innerHtml({ html, needle: 'data-icon="sailboat"' });
  expect(icon).toContain("<svg");
  expect(findTags({ html: icon, needle: "<path" })).toHaveLength(2);
  expect(html).not.toContain("onclick");
});

// 範囲を持つ新しい記法を、中身を隠さない HTML にする（正常系）
test("test_normal_when_block_notations", async () => {
  // 準備
  const render = await loadRender();
  const table = [
    "| 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    "| a | b | c | d | e | f | g | h |",
  ].join("\n");
  const markdown = [
    "<!-- columns -->",
    "",
    "左の列",
    "",
    "<!-- column -->",
    "",
    "右の列",
    "",
    "<!-- /columns -->",
    "",
    '<!-- details: {"title": "補足の手順"} -->',
    "",
    "補足の中身",
    "",
    "<!-- /details -->",
    "",
    '<!-- details: {"title": "実行の例", "open": true} -->',
    "",
    "例の中身",
    "",
    "<!-- /details -->",
    "",
    "<!-- pagebreak -->",
    "",
    "<!-- wide -->",
    "",
    table,
    "",
    "<!-- /wide -->",
    "",
    '<!-- wide: {"open": false} -->',
    "",
    table,
    "",
    "<!-- /wide -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(findTag({ html, needle: "mdmark-layout-columns" })).toBe(
    '<div class="mdmark-layout-columns" data-count="2">',
  );
  expect(findTags({ html, needle: '"mdmark-layout-column"' })).toHaveLength(2);
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">補足の手順</span></p><details class="mdmark-collapsible"><summary aria-label="補足の手順"></summary><div class="mdmark-fold-body">',
  );
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">実行の例</span></p><details class="mdmark-collapsible" open><summary aria-label="実行の例"></summary><div class="mdmark-fold-body">',
  );
  expect(html).not.toMatch(/<summary aria-label="[^"]*open/);
  expect(html).not.toMatch(/<h[1-6][^>]*>補足の手順/);
  expect(html).toContain(
    '<div class="mdmark-pagebreak" aria-hidden="true"></div>',
  );
  const ranges = html.split('<div class="mdmark-wide-range"').slice(1);
  expect(ranges).toHaveLength(2);
  expect(ranges[0]).toMatch(/^ data-state="wide">/);
  expect(ranges[1]).toMatch(/^ data-state="narrow">/);
  for (const range of ranges) {
    expect(range).toContain("<table");
  }
  expect(html).not.toContain("<!--");
  expect(html).not.toContain("<button");
});

// include のマーカーの場所に、取り込む文書の表から参照した全体・見出しの中・行の範囲を描く（正常系）
test("test_normal_when_includes", async () => {
  // 準備
  const render = await loadRender();
  const includes = { "共通/手順.md": PROCEDURE_MD, "src/app.ts": APP_TS };
  const markdown = [
    "前の段落",
    "",
    '<!-- include: {"path": "共通/手順.md"} -->',
    "",
    "間の段落",
    "",
    '<!-- include: {"path": "./共通/手順.md", "heading": "実行"} -->',
    "",
    '<!-- include: {"path": "src/app.ts", "lines": {"from": 3, "to": 5}} -->',
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown, includes });
  // 検証
  expect(findTag({ html, needle: "mdmark-include" })).toBe(
    '<div class="mdmark-include" data-include="共通/手順.md">',
  );
  const whole = innerHtml({ html, needle: 'data-include="共通/手順.md"' });
  const section = innerHtml({
    html,
    needle: 'data-include="./共通/手順.md#実行"',
  });
  const lines = innerHtml({ html, needle: 'data-include="src/app.ts#L3-L5"' });
  for (const text of ["準備の段落", "実行の段落", "片付けの段落"]) {
    expect(whole).toContain(text);
  }
  expect(section).toContain("実行の段落");
  expect(section).not.toContain("準備の段落");
  expect(section).not.toContain("片付けの段落");
  expect(findTag({ html: section, needle: "mdmark-table" })).toContain(
    'data-kind="data"',
  );
  expect(section).toContain("const v1 = 1;");
  expect(lines).toContain('<code class="language-ts"');
  expect(lines).toContain("const v3 = 3;");
  expect(lines).toContain("const v5 = 5;");
  expect(lines).not.toContain("const v6 = 6;");
  expect(lines).not.toContain("const v2 = 2;");
  const ids = [...html.matchAll(/<h2[^>]* id="([^"]+)"/g)].map((m) => m[1]);
  expect(ids).toContain("実行-1");
  expect(new Set(ids).size).toBe(ids.length);
  expect(html).not.toContain("<!--");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 取り込みの heading に一致する名前を先に探し、無ければ文字の ID で探して取り込む（正常系（名前を付けた見出しを取り込む））
test("test_normal_when_named_heading_included", async () => {
  // 準備
  const render = await loadRender();
  const includes = {
    "資料.md": [
      "## メモ",
      "",
      "共通のメモ",
      "",
      "## 案 A",
      "",
      "### メモ {#a-memo}",
      "",
      "A のメモ",
      "",
      "## 案 C",
      "",
      "### メモ {#c-memo}",
      "",
      "C のメモ",
      "",
      "## 決定 {#メモ}",
      "",
      "決定のメモ",
      "",
    ].join("\n"),
  };
  const markdown = [
    "前の段落",
    "",
    '<!-- include: {"path": "資料.md", "heading": "c-memo"} -->',
    "",
    "間の段落",
    "",
    '<!-- include: {"path": "資料.md", "heading": "案-a"} -->',
    "",
    "間の段落 2",
    "",
    '<!-- include: {"path": "資料.md", "heading": "メモ"} -->',
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown, includes });
  // 検証
  const named = innerHtml({ html, needle: 'data-include="資料.md#c-memo"' });
  expect(named).toMatch(/<h3[^>]*>[\s\S]*メモ/);
  expect(named).toContain("C のメモ");
  expect(named).not.toContain("A のメモ");
  const slug = innerHtml({ html, needle: 'data-include="資料.md#案-a"' });
  expect(slug).toMatch(/<h2[^>]*>[\s\S]*案 A/);
  expect(slug).toContain("A のメモ");
  const decided = innerHtml({ html, needle: 'data-include="資料.md#メモ"' });
  expect(decided).toMatch(/<h2[^>]*>[\s\S]*決定/);
  expect(decided).toContain("決定のメモ");
  expect(decided).not.toContain("共通のメモ");
  for (const part of [named, slug, decided]) expect(part).not.toContain("{#");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 取り込めないマーカーの場所に記載の警告を配置し、循環する取り込みを止める（正常系）
test("test_normal_when_include_errors", async () => {
  // 準備
  const render = await loadRender();
  const includes = {
    "共通/手順.md": PROCEDURE_MD,
    "src/app.ts": APP_TS,
    "a.md": 'A\n\n<!-- include: {"path": "b.md"} -->\n',
    "b.md": 'B\n\n<!-- include: {"path": "a.md"} -->\n',
  };
  const markdown = [
    "前の段落",
    "",
    '<!-- include: {"path": "missing.md"} -->',
    "",
    '<!-- include: {"path": "共通/手順.md", "heading": "無い見出し"} -->',
    "",
    '<!-- include: {"path": "src/app.ts", "lines": {"from": 20, "to": 22}} -->',
    "",
    '<!-- include: {"path": "a.md"} -->',
    "",
    "後ろの段落",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown, includes });
  const without = render({ markdown });
  // 検証
  const warnings = html
    .split('<div class="mdmark-syntax-warning" role="note">')
    .slice(1);
  expect(warnings).toHaveLength(4);
  expect(warnings[0]).toContain("missing.md");
  expect(warnings[1]).toContain("無い見出し");
  expect(warnings[2]).toContain("20〜22 行目");
  expect(warnings[2]).toContain("12 行");
  expect(warnings[3]).toContain("a.md → b.md → a.md");
  expect(html.split("<p>A</p>")).toHaveLength(2);
  expect(html.split("<p>B</p>")).toHaveLength(2);
  expect(
    findTags({ html: without, needle: 'class="mdmark-syntax-warning"' }),
  ).toHaveLength(4);
  expect(html).toContain("前の段落");
  expect(html).toContain("後ろの段落");
});

// 言語 csv のコードブロックを表にし、元の CSV を隠して添える（正常系）
test("test_normal_when_csv", async () => {
  // 準備
  const render = await loadRender();
  const csv = [
    "名前,拠点,金額",
    '北山,"東京, 本社",1200',
    '南田,"大阪\r\n（支店）",800',
    '西川,"名古屋 ""中央""",950',
  ].join("\r\n");
  const markdown = [
    '<!-- table: {"kind": "data"} -->',
    "",
    "```csv",
    csv,
    "```",
    "",
    "<!-- /table -->",
    "",
    "```csv",
    csv,
    "```",
    "",
    "```text",
    csv,
    "```",
    "",
    "```csv",
    "a,b,c",
    "1,2",
    "1,2,3,4",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const wrappers = findTags({ html, needle: 'class="mdmark-table"' });
  expect(wrappers[0]).toBe(
    '<div class="mdmark-table" data-kind="data" data-features="sort pin filter resize" data-source="csv">',
  );
  const first = innerHtml({ html, needle: 'class="mdmark-table"' });
  expect(plainText(first)).toContain("名前");
  expect(first.match(/<th[ >]/g)).toHaveLength(3);
  expect(
    findTags({
      html: innerHtml({ html: first, needle: "<tbody" }),
      needle: "<tr",
    }),
  ).toHaveLength(3);
  expect(first).toMatch(/<td[^>]*>東京, 本社<\/td>/);
  expect(first).toMatch(/<td[^>]*>大阪<br \/>\s*（支店）<\/td>/);
  expect(first).toMatch(/<td[^>]*>名古屋 "中央"<\/td>/);
  expect(first).toContain('<pre class="mdmark-raw" hidden');
  expect(innerHtml({ html: first, needle: 'class="language-csv"' })).toBe(
    `${csv.replaceAll("\r\n", "\n")}\n`,
  );
  expect(wrappers[1]).toContain('data-kind="default"');
  expect(wrappers[1]).toContain('data-source="csv"');
  expect(html).toContain('<code class="language-text"');
  const warning = innerHtml({ html, needle: 'class="mdmark-syntax-warning"' });
  expect(warning).toContain("2 行目");
  expect(warning).toContain("3 行目");
  const lastTable = html.slice(html.lastIndexOf('data-source="csv"'));
  const rows = innerHtml({ html: lastTable, needle: "<tbody" })
    .split("<tr")
    .slice(1);
  expect(rows[0]?.split("<td")).toHaveLength(4);
  expect(rows[0]).toMatch(/<td[^>]*><\/td>/);
});

// 新しい記法の読み込めない記載方法の箇所に記載の警告を配置し、読み込めた分で描く（正常系）
test("test_normal_when_new_syntax_errors", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "前の段落 `icon:Rocket!` と `icon:`",
    "",
    "==決め手=={color=pink}",
    "",
    "<!-- columns -->",
    "",
    "1 列だけ",
    "",
    "<!-- /columns -->",
    "",
    "<!-- columns -->",
    "",
    "c1",
    "",
    "<!-- column -->",
    "",
    "c2",
    "",
    "<!-- column -->",
    "",
    "c3",
    "",
    "<!-- column -->",
    "",
    "c4",
    "",
    "<!-- /columns -->",
    "",
    "<!-- columns -->",
    "",
    "<!-- columns -->",
    "",
    "内1",
    "",
    "<!-- column -->",
    "",
    "内2",
    "",
    "<!-- /columns -->",
    "",
    "<!-- column -->",
    "",
    "外2",
    "",
    "<!-- /columns -->",
    "",
    '<!-- details: {"title": "補足"} -->',
    "",
    "補足の段落",
    "",
    "<!-- wide -->",
    "",
    "| a | b |",
    "| --- | --- |",
    "| 1 | 2 |",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const warnings = html
    .split('<div class="mdmark-syntax-warning" role="note">')
    .slice(1)
    .map((part) => plainText(part.slice(0, part.indexOf("</div>"))));
  expect(html).toContain("<code>icon:Rocket!</code>");
  expect(html).toContain("<code>icon:</code>");
  expect(warnings.filter((w) => w.includes("Rocket!"))).toHaveLength(1);
  expect(html).toContain('<mark class="mdmark-highlight">決め手</mark>');
  const pink = warnings.find((w) => w.includes("pink"));
  expect(pink).toContain("blue");
  expect(warnings.some((w) => w.includes("1 列") && w.includes("2〜3"))).toBe(
    true,
  );
  expect(warnings.some((w) => w.includes("4 列") && w.includes("2〜3"))).toBe(
    true,
  );
  expect(warnings.some((w) => w.includes("入れ子"))).toBe(true);
  expect(findTags({ html, needle: "mdmark-layout-columns" })).toHaveLength(1);
  expect(findTag({ html, needle: "mdmark-layout-columns" })).toContain(
    'data-count="2"',
  );
  expect(html).not.toContain("<details");
  expect(warnings.some((w) => w.includes("<!-- /details -->"))).toBe(true);
  expect(html).not.toContain("mdmark-wide-range");
  expect(warnings.some((w) => w.includes("<!-- /wide -->"))).toBe(true);
  expect(html).toContain("補足の段落");
});

// オフの新しい記法を、記載した文字か普通の Markdown として描く（正常系）
test("test_normal_when_new_syntax_disabled", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- features: {"icon": false, "columns": false, "highlight": false, "kbd": false, "details": false, "pagebreak": false, "include": false, "wide": false, "csv": false} -->',
    "",
    "`icon:check` と `kbd:Ctrl+C` と ==決め手==",
    "",
    "<!-- columns -->",
    "",
    "左",
    "",
    "<!-- column -->",
    "",
    "右",
    "",
    "<!-- /columns -->",
    "",
    '<!-- details: {"title": "補足"} -->',
    "",
    "補足の中身",
    "",
    "<!-- /details -->",
    "",
    "<!-- pagebreak -->",
    "",
    '<!-- include: {"path": "part.md"} -->',
    "",
    "<!-- wide -->",
    "",
    "広げる中身",
    "",
    "<!-- /wide -->",
    "",
    "```csv",
    "a,b",
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({
    markdown,
    includes: { "part.md": "取り込んだ段落" },
  });
  // 検証
  expect(html).toContain("<code>icon:check</code>");
  expect(html).toContain("<code>kbd:Ctrl+C</code>");
  expect(html).toContain("==決め手==");
  expect(html).not.toContain("<mark");
  for (const name of [
    "mdmark-layout-columns",
    "mdmark-collapsible",
    "mdmark-pagebreak",
    "mdmark-include",
    "mdmark-wide-range",
    "mdmark-syntax-warning",
    "data-source",
  ]) {
    expect(html).not.toContain(name);
  }
  for (const text of ["左", "右", "補足の中身", "広げる中身"]) {
    expect(html).toContain(text);
  }
  expect(html).not.toContain("取り込んだ段落");
  expect(html).toContain('<code class="language-csv"');
  expect(html).not.toContain("<!--");
});

// `+reorder` を `data-features` に設定し、結合した見出しの範囲を列ごとに写す（正常系）
test("test_normal_when_table_reorder", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- table: {"kind": "data", "features": {"reorder": {}, "columns": {}}, "header": {"rows": 2}} -->',
    "",
    "| 名前 | 設定 | << | << | 備考 |",
    "| --- | --- | --- | --- | --- |",
    "| ^^ | 型 | 既定 | 必須 | ^^ |",
    "| features.table | bool | true | ✓ | 表の機能 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const wrapper = findTag({ html, needle: 'class="mdmark-table"' });
  expect(wrapper).toMatch(/data-features="[^"]*\breorder\b[^"]*"/);
  const second = innerHtml({ html, needle: "<thead" }).split("</tr>")[1] ?? "";
  const secondHeads = startTags({ html: second, tagName: "th" });
  const texts = second
    .split("</th>")
    .slice(0, -1)
    .map((part) => plainText(part).trim());
  expect(texts).toEqual(["型", "既定", "必須"]);
  const groups = secondHeads.map(
    (tag) => /data-group="([^"]*)"/.exec(tag)?.[1],
  );
  expect(groups[0]).toBeDefined();
  expect(new Set(groups).size).toBe(1);
  const first = innerHtml({ html, needle: "<thead" }).split("</tr>")[0] ?? "";
  for (const tag of startTags({ html: first, tagName: "th" }).filter((tag) =>
    /rowspan="2"/.test(tag),
  )) {
    expect(tag).not.toContain("data-group");
  }
  expect(
    plainText(innerHtml({ html, needle: "<tbody" }))
      .replace(/\s+/g, " ")
      .trim(),
  ).toBe("features.table bool true ✓ 表の機能");
  expect(html).not.toContain("<button");
});

/** 階層の表の行（キー・型・必須・既定・説明） */
const TREE_TABLE_ROWS = [
  "| キー | 型 | 必須 | 既定 | 説明 |",
  "| --- | --- | --- | --- | --- |",
  "| features.table | bool | ✓ | true | 表の機能 |",
  "| features.html | bool |  |  | 埋め込んだ HTML |",
  "| aliases[].id | string |  |  | 別名の ID |",
  "| aliases[].metadata.alias_type.type | ref \\| custom |  |  | 別名の種類 |",
];

/** 表のマーカーの `tree` に `extra` のキーを加えた階層の表の文書 */
const treeMarkdown = (extra = ""): string => {
  return [
    `<!-- table: {"kind": "data", "tree": {"key": {"column": "キー"}, "type": {"column": "型"}, "required": {"column": "必須"}, "default": {"column": "既定"}${extra}}} -->`,
    "",
    ...TREE_TABLE_ROWS,
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

/** 階層の行の開始タグを、上から並べて返却する */
const treeRowTags = (html: string): string[] => {
  return startTags({ html, tagName: "tr" }).filter((tag) =>
    tag.includes("mdmark-tree-row"),
  );
};

/** パスの階層の行の HTML（開始タグから `</tr>` まで） */
const treeRowHtml = ({
  html,
  path,
}: {
  html: string;
  path: string;
}): string => {
  const at = html.indexOf(`data-path="${path}"`);
  const start = html.lastIndexOf("<tr", at);
  return html.slice(start, html.indexOf("</tr>", at) + "</tr>".length);
};

// tree.key.column の列を階層の行にし、表に無い親の行を補い、型・必須・既定の列を替える（正常系）
test("test_normal_when_table_tree", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({ markdown: treeMarkdown() });
  // 検証
  const rows = treeRowTags(html);
  expect(rows.map((tag) => /data-path="([^"]*)"/.exec(tag)?.[1])).toEqual([
    "features",
    "features.table",
    "features.html",
    "aliases[]",
    "aliases[].id",
    "aliases[].metadata",
    "aliases[].metadata.alias_type",
    "aliases[].metadata.alias_type.type",
  ]);
  for (const path of [
    "features",
    "aliases[]",
    "aliases[].metadata",
    "aliases[].metadata.alias_type",
  ]) {
    const row = treeRowHtml({ html, path });
    const tag = startTags({ html: row, tagName: "tr" })[0] ?? "";
    expect(tag).toContain("is-virtual");
    expect(tag).toContain("has-children");
    const cells = row.split("</td>").slice(1, -1);
    for (const cell of cells) {
      expect(plainText(cell).trim()).toBe("");
    }
  }
  const leaf = treeRowHtml({
    html,
    path: "aliases[].metadata.alias_type.type",
  });
  expect(startTags({ html: leaf, tagName: "tr" })[0]).toContain(
    'data-depth="3"',
  );
  expect(startTags({ html: leaf, tagName: "tr" })[0]).toContain(
    'data-parent="aliases[].metadata.alias_type"',
  );
  expect(findTags({ html: leaf, needle: "mdmark-tree-guide" })).toHaveLength(3);
  expect(plainText(innerHtml({ html: leaf, needle: "mdmark-tree-name" }))).toBe(
    "type",
  );
  expect(html).toContain('<span class="mdmark-type-badge" data-type="bool">');
  expect(findTags({ html: leaf, needle: "mdmark-type-chip" })).toHaveLength(2);
  expect(plainText(innerHtml({ html, needle: "<thead" }))).not.toContain(
    "必須",
  );
  expect(
    findTags({
      html: treeRowHtml({ html, path: "features.table" }),
      needle: "mdmark-tree-required",
    }),
  ).toHaveLength(1);
  expect(html.match(/mdmark-tree-required/g)).toHaveLength(1);
  expect(treeRowHtml({ html, path: "features.table" })).toContain(
    '<span class="mdmark-tree-default">true</span>',
  );
  expect(findTag({ html, needle: 'class="mdmark-table"' })).not.toMatch(
    /data-features="[^"]*\bsort\b/,
  );
});

// tree.example.heading の見出しの下のタブを表の下へ移し、見本の行にキーのパスを持たせる（正常系）
test("test_normal_when_table_tree_example", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    treeMarkdown(', "example": {"heading": "設定の見本"}'),
    "## 設定の見本",
    "",
    "<!-- tabs -->",
    "",
    "### 最小",
    "",
    "```yaml",
    "features:",
    "  table: true",
    "```",
    "",
    "### エイリアス",
    "",
    "```yaml",
    "aliases:",
    "  - id: terms",
    "    metadata:",
    "      alias_type:",
    "        type: custom",
    "```",
    "",
    "<!-- /tabs -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const layout = innerHtml({ html, needle: 'class="mdmark-tree-layout"' });
  expect(layout).toContain('class="mdmark-table"');
  const aside = findTag({ html: layout, needle: "<aside" });
  expect(aside).toContain("mdmark-tree-example");
  expect(aside).toContain('aria-label="見本: 設定の見本"');
  expect(html.indexOf("</table>")).toBeLessThan(html.indexOf("<aside"));
  expect(
    findTags({
      html: innerHtml({ html: layout, needle: "<aside" }),
      needle: "mdmark-tab-panel",
    }),
  ).toHaveLength(2);
  const heading = /<h2[^>]*>[\s\S]*?<\/h2>/.exec(html)?.[0] ?? "";
  expect(plainText(heading)).toContain("設定の見本");
  expect(innerHtml({ html: layout, needle: "<aside" })).not.toContain("<h2");
  const lineOf = (path: string) =>
    findTags({ html: layout, needle: `data-path="${path}"` }).find((tag) =>
      tag.includes("mdmark-yaml-line"),
    );
  expect(lineOf("aliases[].metadata.alias_type.type")).toBeDefined();
  expect(lineOf("aliases[].id")).toBeDefined();
  const typeLine = layout.slice(
    layout.indexOf(lineOf("aliases[].metadata.alias_type.type") ?? "@"),
  );
  expect(plainText(typeLine.split("\n")[0] ?? "")).toContain("type: custom");
});

// 表に無い列名の tree.key.column・tree.key の無い tree・無い見出しの tree.example.heading に記載の警告を配置する（正常系）
test("test_normal_when_table_tree_invalid", async () => {
  // 準備
  const render = await loadRender();
  const table = (mark: string) =>
    [
      `<!-- table: ${mark} -->`,
      "",
      ...TREE_TABLE_ROWS,
      "",
      "<!-- /table -->",
      "",
    ].join("\n");
  const markdown = [
    table('{"kind": "data", "tree": {"key": {"column": "キー名"}}}'),
    table('{"kind": "data", "tree": {"type": {"column": "型"}}}'),
    table(
      '{"kind": "data", "tree": {"key": {"column": "キー"}, "example": {"heading": "見本"}}}',
    ),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const parts = html.split('<div class="mdmark-syntax-warning" role="note">');
  expect(parts).toHaveLength(4);
  const warnings = parts
    .slice(1)
    .map((part) => plainText(part.split("</div>")[0] ?? ""));
  expect(warnings[0]).toContain("tree.key.column");
  expect(warnings[0]).toContain("キー名");
  expect(warnings[1]).toContain("tree に必須の key がありません");
  expect(warnings[2]).toContain("tree.example.heading");
  expect(warnings[2]).toContain("見本");
  const tables = html.split('class="mdmark-table"').slice(1);
  expect(tables[0]).not.toContain("mdmark-tree-row");
  expect(tables[1]).not.toContain("mdmark-type-badge");
  expect(tables[2]).toContain("mdmark-tree-row");
  expect(html).not.toContain("mdmark-tree-example");
});

/** 範囲に html（class `box` の div と `<script>`）・css・ts を配置した文書 */
const RANGE_MARKDOWN = [
  "<!-- html -->",
  "",
  "```html",
  '<div class="box">ノード</div>',
  "<script>window.__mdmarkScriptRan = true</script>",
  "```",
  "",
  "```css",
  ".box { background-color: red }",
  "```",
  "",
  "```ts",
  "export default (root: HTMLElement): void => {",
  '  root.dataset.ran = "1";',
  "};",
  "```",
  "",
  "<!-- /html -->",
  "",
].join("\n");

/** 範囲の ts のコード（`template` の中身と比べる） */
const RANGE_TS = [
  "export default (root: HTMLElement): void => {",
  '  root.dataset.ran = "1";',
  "};",
].join("\n");

// html-scripts がオンのとき、範囲の css を根の要素に限った style にし、ts を実行しない template に入れる（正常系）
test("test_normal_when_range_scripts", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({
    markdown: RANGE_MARKDOWN,
    config: { features: { "html-scripts": true } },
  });
  // 検証
  const scope = findTag({ html, needle: 'class="mdmark-html"' });
  expect(scope).toContain('data-html-scope="0"');
  const inner = innerHtml({ html, needle: 'class="mdmark-html"' });
  expect(inner.startsWith('<style class="mdmark-html-style">')).toBe(true);
  expect(inner.trimEnd()).toMatch(
    /<template class="mdmark-html-script" data-lang="ts">[\s\S]*<\/template>$/,
  );
  const css = innerHtml({ html: inner, needle: 'class="mdmark-html-style"' });
  for (const rule of css.split("}").filter((part) => part.trim() !== "")) {
    expect(rule.trim().startsWith('.mdmark-html[data-html-scope="0"]')).toBe(
      true,
    );
  }
  expect(css).not.toMatch(/(^|\})\s*\.box\s*\{/);
  const template = innerHtml({
    html: inner,
    needle: 'class="mdmark-html-script"',
  });
  expect(
    template
      .replaceAll("&quot;", '"')
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&")
      .trim(),
  ).toBe(RANGE_TS);
  expect(html).not.toContain("<script");
  expect(inner).toContain('<div class="box">ノード</div>');
  expect(html).not.toContain('class="language-css"');
  expect(html).not.toContain('class="language-ts"');
});

// html-scripts がオフのとき、範囲の html だけを描き、css・ts をコードのまま出す（正常系）
test("test_normal_when_range_scripts_off", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({ markdown: RANGE_MARKDOWN });
  // 検証
  const inner = innerHtml({ html, needle: 'class="mdmark-html"' });
  expect(inner).not.toContain("<style");
  expect(inner).not.toContain("<template");
  const after = html.slice(html.indexOf('class="mdmark-html"'));
  expect(after).toMatch(/<pre[^>]*><code class="language-css"/);
  expect(after).toMatch(/<pre[^>]*><code class="language-ts"/);
  expect(html).not.toContain("mdmark-syntax-warning");
});

// ts と js を両方置いた範囲に記載の警告を配置し、どちらのスクリプトも配置しない（正常系）
test("test_normal_when_range_scripts_both_languages", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "<!-- html -->",
    "",
    "```html",
    "<p>範囲</p>",
    "```",
    "",
    "```ts",
    "export default () => {};",
    "```",
    "",
    "```js",
    "export default () => {};",
    "```",
    "",
    "<!-- /html -->",
    "",
    "後ろの段落",
    "",
  ].join("\n");
  // 実行
  const html = render({
    markdown,
    config: { features: { "html-scripts": true } },
  });
  // 検証
  const warnings = html.split('class="mdmark-syntax-warning"');
  expect(warnings).toHaveLength(2);
  expect(html.indexOf("mdmark-syntax-warning")).toBeLessThan(
    html.indexOf('class="mdmark-html"'),
  );
  const warning = plainText(warnings[1]?.split("</div>")[0] ?? "");
  expect(warning).toContain("ts");
  expect(warning).toContain("js");
  expect(innerHtml({ html, needle: 'class="mdmark-html"' })).toContain(
    "<p>範囲</p>",
  );
  expect(html).not.toContain("mdmark-html-script");
  expect(html).toContain("<p>後ろの段落</p>");
});

// page のマーカーを本文に出さず、cards の範囲のリストをカードの格子の HTML にする（正常系（ページの設定のマーカーとカードの格子））
test("test_normal_when_page_marker_and_card_grid", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- page: {"scheme": "dark", "toc": {"mode": "fixed"}} -->',
    "",
    "# 目次",
    "",
    "<!-- cards -->",
    "- `icon:book` [使用方法](使い方/README.md)",
    "  導入と使用方法の手順",
    "- https://example.com/docs",
    "- 準備中",
    "<!-- /cards -->",
    "",
  ].join("\n");
  const middle = [
    "最初の段落",
    "",
    '<!-- page: {"scheme": "dark"} -->',
    "",
    "後ろの段落",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  const middleHtml = render({ markdown: middle });
  // 検証
  expect(html).not.toContain("page:");
  expect(html).not.toContain("mdmark-syntax-warning");
  const grid = innerHtml({ html, needle: '<ul class="mdmark-card-grid"' });
  const items = grid.split("<li").slice(1);
  expect(items).toHaveLength(3);
  expect(items[0]).toContain(
    `<a class="mdmark-card-grid-item" href="${encodeURI("使い方/README.md")}"`,
  );
  expect(
    findTag({ html: items[0] ?? "", needle: "mdmark-card-grid-icon" }),
  ).toContain('data-icon="book"');
  expect(items[0]).toContain(
    '<span class="mdmark-card-grid-title">使用方法</span>',
  );
  expect(items[0]).toContain(
    '<p class="mdmark-card-grid-desc">導入と使用方法の手順</p>',
  );
  expect(items[1]).toContain(
    '<span class="mdmark-card-grid-title">example.com/docs</span>',
  );
  expect(html).not.toMatch(/class="mdmark-card[ "]/);
  expect(items[2]).toContain('<div class="mdmark-card-grid-item"');
  expect(items[2]).toContain(
    '<span class="mdmark-card-grid-title">準備中</span>',
  );
  expect(
    findTags({ html: middleHtml, needle: 'class="mdmark-syntax-warning"' }),
  ).toHaveLength(1);
  expect(middleHtml.indexOf("mdmark-syntax-warning")).toBeGreaterThan(
    middleHtml.indexOf("最初の段落"),
  );
  expect(middleHtml.indexOf("mdmark-syntax-warning")).toBeLessThan(
    middleHtml.indexOf("後ろの段落"),
  );
});

// mermaid のコードブロックは図にせず、属性 data-mdmark-mermaid を付けたコードブロックとして返却する（正常系（mermaid のコードブロック））
test("test_normal_when_mermaid_code_block", async () => {
  // 準備
  const render = await loadRender();
  const block = [
    '<!-- features: {"map": false} -->',
    "",
    "```mermaid",
    "flowchart LR",
    "  A --> B",
    "```",
    "",
  ].join("\n");
  // 実行
  const enabled = render({ markdown: block });
  const disabled = render({
    markdown: `<!-- features: {"mermaid": false} -->\n\n${block}`,
  });
  // 検証
  expect(findTag({ html: enabled, needle: 'class="mdmark-code"' })).toContain(
    "data-mdmark-mermaid",
  );
  expect(findTag({ html: enabled, needle: "<code" })).toContain(
    'class="language-mermaid"',
  );
  expect(plainText(innerHtml({ html: enabled, needle: "<code" }))).toContain(
    "A --> B",
  );
  expect(
    findTag({ html: disabled, needle: 'class="mdmark-code"' }),
  ).not.toContain("data-mdmark-mermaid");
  for (const html of [enabled, disabled]) {
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("data-mdmark-syntax");
  }
});

/** 1〜4 行目にフロントマター、6 行目に見出し、8 行目に段落を持つ文書 */
const FRONTMATTER_MARKDOWN = [
  "---",
  "title: テスト",
  "tags: [a, b]",
  "---",
  "",
  "# 見出し",
  "",
  "段落",
  "",
].join("\n");

// 先頭のフロントマターを本文から除外し、後ろのブロックの元の行番号は元の Markdown のままにする（正常系）
test("test_normal_when_frontmatter", async () => {
  // 準備
  const render = await loadRawRender();
  // 実行
  const html = render({ markdown: FRONTMATTER_MARKDOWN });
  // 検証
  for (const text of ["title: テスト", "tags: [a, b]", "<hr", "<h2"]) {
    expect(html).not.toContain(text);
  }
  expect(findTag({ html, needle: "<h1" })).toContain('data-source-line="5"');
  expect(findTag({ html, needle: "<p" })).toContain('data-source-line="7"');
  expect(html).not.toContain("mdmark-frontmatter");
});

// 機能 frontmatter がオンなら、本文の先頭の閉じた折りたたみにフロントマターを yaml のコードブロックで描く（正常系）
test("test_normal_when_frontmatter_enabled", async () => {
  // 準備
  const render = await loadRawRender();
  // 実行
  const html = render({
    markdown: FRONTMATTER_MARKDOWN,
    config: { features: { frontmatter: true } },
  });
  // 検証
  const details = findTag({ html, needle: "<details" });
  expect(html.startsWith(details)).toBe(true);
  expect(details).toContain('class="mdmark-collapsible mdmark-frontmatter"');
  expect(details).not.toContain("open");
  expect(plainText(innerHtml({ html, needle: "<summary" }))).toBe(
    "フロントマター",
  );
  const inside = innerHtml({ html, needle: "mdmark-frontmatter" });
  expect(findTag({ html: inside, needle: "<code" })).toContain(
    'class="language-yaml"',
  );
  const lines = plainText(innerHtml({ html: inside, needle: "<code" }))
    .split("\n")
    .filter((line) => line !== "");
  expect(lines).toEqual(["title: テスト", "tags: [a, b]"]);
  const outside = html.replace(
    outerHtml({ html, needle: "mdmark-frontmatter" }),
    "",
  );
  expect(outside).not.toContain("title: テスト");
  expect(outside).not.toContain("<h2");
  expect(findTag({ html, needle: "<h1" })).toContain('data-source-line="5"');
});

// 閉じる行が無ければ、先頭の区切り線をフロントマターとして扱わない（正常系）
test("test_normal_when_frontmatter_unclosed", async () => {
  // 準備
  const render = await loadRender();
  const markdown = ["---", "", "段落", "", "## 見出し", ""].join("\n");
  // 実行
  const html = render({
    markdown,
    config: { features: { frontmatter: true } },
  });
  // 検証
  expect(html.startsWith("<hr")).toBe(true);
  expect(html).toContain("<p>");
  expect(html).toContain("<h2");
  expect(html).not.toContain("mdmark-frontmatter");
});

// 取り込む Markdown の先頭のフロントマターは、機能 frontmatter がオンでも除外して取り込む（正常系）
test("test_normal_when_included_has_frontmatter", async () => {
  // 準備
  const render = await loadRender();
  const includes = {
    "共通/手順.md": [
      "---",
      "title: 手順",
      "---",
      "",
      "## 実行",
      "",
      "実行の段落",
      "",
    ].join("\n"),
  };
  const markdown = [
    "前の段落",
    "",
    '<!-- include: {"path": "共通/手順.md"} -->',
    "",
    "後の段落",
    "",
  ].join("\n");
  // 実行
  const html = render({
    markdown,
    config: { features: { frontmatter: true } },
    includes,
  });
  // 検証
  const included = innerHtml({ html, needle: "mdmark-include" });
  expect(plainText(innerHtml({ html: included, needle: "<h2" }))).toContain(
    "実行",
  );
  expect(included).toContain("実行の段落");
  expect(html).not.toContain("title: 手順");
  expect(html).not.toContain("mdmark-frontmatter");
});

// map の範囲を、mount が図にする場所の要素とソースのコードブロックにする（正常系（map の範囲））
test("test_normal_when_map_range", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    mapRange({
      args: '{"title": "全体の構成", "focus": "read"}',
      mermaid: MAP_FLOW,
      data: MAP_DATA,
    }),
    mapRange({ mermaid: MAP_SEQUENCE }),
    mapRange({ mermaid: MAP_ER, data: MAP_ER_DATA }),
    mapRange({ mermaid: MAP_STATE }),
    mapRange({ mermaid: MAP_STATE.replace("stateDiagram-v2", "stateDiagram") }),
    mapRange({ mermaid: MAP_CLASS }),
    mapRange({ mermaid: MAP_ARCH }),
    mapRange({ mermaid: MAP_C4 }),
    mapRange({ mermaid: "mindmap\n  root((企画))\n    目的\n" }),
    mapRange({ mermaid: MAP_C4_CONTAINER }),
    mapRange({ mermaid: MAP_C4_COMPONENT }),
    mapRange({ mermaid: MAP_C4_DYNAMIC }),
    mapRange({ mermaid: MAP_C4_DEPLOYMENT }),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const ranges = findTags({ html, needle: 'class="mdmark-map"' });
  expect(ranges).toHaveLength(13);
  expect(ranges[0]).toContain('data-map="1"');
  expect(ranges[0]).toContain('data-map-kind="flowchart"');
  expect(ranges[0]).toContain(
    'data-map-args="{&quot;title&quot;:&quot;全体の構成&quot;,&quot;focus&quot;:&quot;read&quot;}"',
  );
  expect(ranges[1]).toContain('data-map="2"');
  expect(ranges[1]).toContain('data-map-kind="sequenceDiagram"');
  // ER 図と状態遷移図（stateDiagram-v2・stateDiagram）の範囲
  expect(ranges[2]).toContain('data-map="3"');
  expect(ranges[2]).toContain('data-map-kind="erDiagram"');
  expect(ranges[3]).toContain('data-map-kind="stateDiagram"');
  expect(ranges[4]).toContain('data-map-kind="stateDiagram"');
  // クラス図・アーキテクチャ図・C4 図の範囲
  expect(ranges[5]).toContain('data-map-kind="classDiagram"');
  expect(ranges[6]).toContain('data-map-kind="architecture"');
  expect(ranges[7]).toContain('data-map-kind="C4Context"');
  // マインドマップの範囲
  expect(ranges[8]).toContain('data-map-kind="mindmap"');
  // C4 図のほかの種類の範囲
  expect(ranges[9]).toContain('data-map-kind="C4Container"');
  expect(ranges[10]).toContain('data-map-kind="C4Component"');
  expect(ranges[11]).toContain('data-map-kind="C4Dynamic"');
  expect(ranges[12]).toContain('data-map-kind="C4Deployment"');
  const codes = findTags({ html, needle: 'class="mdmark-code"' });
  expect(codes).toHaveLength(13);
  for (const code of codes) expect(code).not.toContain("data-mdmark-mermaid");
  expect(findTags({ html, needle: 'class="language-mermaid"' })).toHaveLength(
    13,
  );
  const data = findTags({ html, needle: 'class="mdmark-map-data"' });
  expect(data).toHaveLength(2);
  expect(data[0]).toMatch(/^<pre /);
  expect(data[0]).toContain("hidden");
  expect(plainText(html)).toContain('"walkthroughs"');
  expect(html).not.toContain("<!-- map");
  expect(html).not.toContain("-->");
  expect(html).not.toContain("<svg");
  expect(html).not.toContain("mdmark-diagram");
  expect(render({ markdown })).toBe(html);
});

// map の範囲の形の誤りを書き方の警告にし、印の知らないキーは無視する（正常系（map の書き方の誤り））
test("test_normal_when_map_written_wrongly", async () => {
  // 準備
  const render = await loadRender();
  const parts = [
    mapRange({
      args: '{"mdoe": 1}',
      mermaid: "flowchart LR\n  subgraph lib [mdmark]\n  A -> B\n",
      data: '{"version": 1, "layuot": {}}',
    }),
    mapRange({ args: "{title: 全体}", mermaid: "flowchart LR\n  A --> B\n" }),
    mapRange({
      args: '{"title": "再生", "play": "autoplay", "interval": 3}',
      mermaid: "flowchart LR\n  A --> B\n",
    }),
    mapRange({ mermaid: 'pie\n  "a" : 1\n' }),
    mapRange({}),
    `<!-- map -->\n\n\`\`\`mermaid\nflowchart LR\n  A --> B\n\`\`\`\n\n<!-- map-data: {"version": 1} -->\n\n<!-- map-data: {"version": 1} -->\n\n<!-- /map -->\n`,
  ];
  const markdown = parts
    .map((...[part, index]) => `段落 P${String(index + 1)}\n\n${part}`)
    .join("\n");
  // 実行
  const html = render({ markdown: `${markdown}\n段落 END\n` });
  // 検証: 範囲ごとに切り分ける
  const pieces = html.split(/<p[^>]*>段落 P\d<\/p>/).slice(1);
  expect(pieces).toHaveLength(6);
  const pieceAt = (at: number) => pieces[at] ?? "";
  const warning = (piece: string) =>
    matches({ text: piece, pattern: /class="mdmark-syntax-warning[" ]/g })
      .length;
  // 1 つ目: 書き方の警告が無く、印の知らないキーを落とす
  expect(warning(pieceAt(0))).toBe(0);
  const first = findTags({ html: pieceAt(0), needle: 'class="mdmark-map"' });
  expect(first).toHaveLength(1);
  expect(first[0]).not.toContain("mdoe");
  // 2 つ目: JSON として読めない印の引数
  expect(warning(pieceAt(1))).toBe(1);
  expect(plainText(pieceAt(1))).toContain("JSON");
  const second = findTags({ html: pieceAt(1), needle: 'class="mdmark-map"' });
  expect(second).toHaveLength(1);
  expect(second[0]).not.toContain("title");
  // 3 つ目: 廃止した印のキー
  expect(warning(pieceAt(2))).toBe(1);
  expect(plainText(pieceAt(2))).toContain("play・interval");
  expect(plainText(pieceAt(2))).toContain("mdmark upgrade");
  const retired = findTags({ html: pieceAt(2), needle: 'class="mdmark-map"' });
  expect(retired).toHaveLength(1);
  expect(retired[0]).toContain(
    'data-map-args="{&quot;title&quot;:&quot;再生&quot;}"',
  );
  // 4 つ目: 描かない図の種類
  expect(warning(pieceAt(3))).toBe(1);
  for (const kind of [
    "flowchart",
    "sequenceDiagram",
    "erDiagram",
    "stateDiagram-v2",
    "classDiagram",
    "architecture-beta",
    "C4Context",
    "C4Container",
    "C4Component",
    "C4Dynamic",
    "C4Deployment",
    "mindmap",
  ])
    expect(plainText(pieceAt(3))).toContain(kind);
  expect(
    findTags({ html: pieceAt(3), needle: 'class="mdmark-map"' }),
  ).toHaveLength(0);
  expect(
    findTags({ html: pieceAt(3), needle: "language-mermaid" }),
  ).toHaveLength(1);
  // 5・6 つ目: mermaid のブロックが無い範囲・補足が 2 つの範囲
  for (const piece of [pieceAt(4), pieceAt(5)]) {
    expect(warning(piece)).toBe(1);
    expect(
      findTags({ html: piece, needle: 'class="mdmark-map"' }),
    ).toHaveLength(0);
  }
  expect(plainText(html)).toContain("段落 END");
});

// 機能 map がオフの文書では、範囲を普通の Markdown として描く（正常系（map の機能を解除する））
test("test_normal_when_map_disabled", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({
    markdown: `<!-- features: {"map": false} -->\n\n${mapRange({ mermaid: MAP_FLOW, data: MAP_DATA })}`,
  });
  // 検証
  expect(findTags({ html, needle: 'class="mdmark-map"' })).toHaveLength(0);
  expect(findTag({ html, needle: 'class="mdmark-code"' })).toContain(
    "data-mdmark-mermaid",
  );
  expect(html).not.toContain("mdmark-map-data");
  expect(html).not.toContain("walkthroughs");
  expect(html).not.toContain("<!-- map");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 引数が JSON のオブジェクトでない外部ライブラリと拡張のマーカーを、マーカーの場所の要素にせず記載の警告にする（正常系）
test("test_normal_when_legacy_embed_args", async () => {
  // 準備
  const { render, registerExtension } = await loadBuilt();
  registerExtension({
    name: "greet",
    directive: "greet-legacy",
    load: () => Promise.resolve({ draw: () => {} }),
  });
  const markdown = [
    "前の段落",
    "",
    "<!-- test-lib: a b -->",
    "",
    "中の段落",
    "",
    "<!-- greet-legacy: world -->",
    "",
    "後の段落",
    "",
  ].join("\n");
  const config = {
    libraries: { "test-lib": "https://example.invalid/test-lib.js" },
  };
  // 実行
  const html = stripSourceLine(render({ markdown, config }));
  // 検証
  expect(html).not.toContain("mdmark-embed");
  const boxes = warningBodies(html).map(plainText);
  expect(boxes).toHaveLength(2);
  expect(boxes[0]).toContain("test-lib");
  expect(boxes[1]).toContain("greet-legacy");
  for (const box of boxes) {
    expect(box).toContain("JSON のオブジェクトで記載してください");
    expect(box).toContain("mdmark upgrade");
  }
  expect(html.indexOf("<p>前の段落</p>")).toBeLessThan(
    html.indexOf("mdmark-syntax-warning"),
  );
  expect(html).toContain("<p>中の段落</p>");
  expect(html).toContain("<p>後の段落</p>");
});

// 今の書き方の記法のマーカーを、引数を適用せずに引数の無いマーカーとして描き、記載の警告を配置する（正常系）
test("test_normal_when_legacy_marks", async () => {
  // 準備
  const render = await loadRender();
  const body = ({
    table,
    code,
    details,
  }: {
    table: string;
    code: string;
    details: string;
  }): string =>
    [
      table,
      "",
      "| 名前 | 数量 |",
      "| --- | --- |",
      "| a | 1 |",
      "| b | 2 |",
      "",
      "<!-- /table -->",
      "",
      code,
      "",
      "```ts",
      ...Array.from(
        { length: 6 },
        (...[, index]) => `const v${String(index)} = ${String(index)};`,
      ),
      "```",
      "",
      details,
      "",
      "段落",
      "",
      "<!-- /details -->",
      "",
    ].join("\n");
  const legacy = body({
    table: "<!-- table: data +total total=数量:sum closed -->",
    code: "<!-- code: title=app.ts lines highlight=2,4-6 -->",
    details: "<!-- details: 実行の例 open -->",
  });
  const bare = body({
    table: "<!-- table -->",
    code: "<!-- code -->",
    details: "<!-- details -->",
  });
  // 実行
  const legacyHtml = render({ markdown: legacy });
  const bareHtml = render({ markdown: bare });
  // 検証
  const warnings =
    legacyHtml.match(/<div class="mdmark-syntax-warning"[^>]*>.*?<\/div>/gs) ??
    [];
  expect(
    legacyHtml.replace(
      /<div class="mdmark-syntax-warning"[^>]*>.*?<\/div>/gs,
      "",
    ),
  ).toBe(bareHtml);
  expect(warnings).toHaveLength(3);
  for (const warning of warnings) {
    expect(warning).toContain("JSON のオブジェクトで記載");
    expect(warning).toContain("mdmark upgrade");
  }
  const [table, code, details] = warnings.map((warning) =>
    legacyHtml.indexOf(warning),
  );
  expect(table).toBeLessThan(legacyHtml.indexOf("<table"));
  expect(code).toBeLessThan(legacyHtml.indexOf("<pre"));
  expect(details).toBeLessThan(legacyHtml.indexOf("<details"));
  expect(bareHtml).not.toContain("mdmark-syntax-warning");
});

// 複数行に分けた JSON のマーカーを、1 行で記載したマーカーと同じ HTML に描く（正常系）
test("test_normal_when_multiline_mark_args", async () => {
  // 準備
  const render = await loadRender();
  const table = [
    "",
    "| 名前 | 数量 |",
    "| --- | --- |",
    "| a | 1 |",
    "| b | 2 |",
    "| c | 3 |",
    "",
    "<!-- /table -->",
    "",
  ];
  const multiline = [
    "<!-- table: {",
    '"kind": "data",',
    '"columns": {"数量": {"total": [{"calc": "sum"}]}},',
    '"collapse": {"open": false, "title": "明細"}',
    "} -->",
    ...table,
  ].join("\n");
  const oneLine = [
    '<!-- table: {"kind": "data", "columns": {"数量": {"total": [{"calc": "sum"}]}}, "collapse": {"open": false, "title": "明細"}} -->',
    ...table,
  ].join("\n");
  // 実行
  const multilineHtml = render({ markdown: multiline });
  const oneLineHtml = render({ markdown: oneLine });
  // 検証
  expect(multilineHtml).toBe(oneLineHtml);
  expect(multilineHtml).toContain('data-total="1:sum"');
  expect(multilineHtml).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">明細</span></p><details class="mdmark-table-details"><summary aria-label="明細"></summary><div class="mdmark-fold-body">',
  );
  expect(multilineHtml).not.toContain('"kind"');
  expect(multilineHtml).not.toContain("&quot;kind&quot;");
  expect(multilineHtml).not.toContain("<!--");
  expect(multilineHtml).not.toContain("mdmark-syntax-warning");
});

// JSON として読めない引数と値の --> で閉じた引数に記載の警告を配置し、既定の設定で描く（正常系）
test("test_normal_when_mark_args_not_json", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- details: {"title": 補足} -->',
    "",
    "1 つ目の段落",
    "",
    "<!-- /details -->",
    "",
    '<!-- fig: {"id": 1} -->',
    "",
    '![構成](a.png "全体の構成")',
    "",
    '<!-- details: {"title": "a --> b"} -->',
    "",
    "3 つ目の段落",
    "",
    "<!-- /details -->",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const boxes = warningBodies(html);
  expect(boxes).toHaveLength(3);
  const [invalid = "", figure = "", closed = ""] = boxes.map(plainText);
  expect(invalid).toContain("JSON として読めません");
  expect(invalid).toContain("文字目");
  expect(figure).toContain("id");
  expect(figure).toContain("文字");
  expect(closed).toContain("-->");
  expect(closed).toContain("--\\u003e");
  const details =
    html.match(/<details[^>]*><summary aria-label="詳細">/g) ?? [];
  expect(details).toHaveLength(2);
  for (const tag of details) {
    expect(tag).not.toContain(" open");
  }
  expect(html).toContain("1 つ目の段落");
  expect(html).not.toContain("mdmark-figure-number");
  expect(html).not.toContain('id="fig-');
  expect(html).toContain(' b"} --&gt;');
});

// コードブロックの行番号を lines.start の番号から始め、強調の行と桁の数を合わせる（正常系）
test("test_normal_when_line_start", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- code: {"title": "src/app.ts の抜粋", "lines": {"start": 10}, "highlight": [{"from": 11, "to": 12}]} -->',
    "",
    "```ts",
    'import { mount } from "mdmark";',
    'const doc = await fetch("/README.md");',
    'mount(document.querySelector("#doc"), await doc.text());',
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(codeTitles(html)).toEqual(["src/app.ts の抜粋"]);
  const lines = codeLineTags(codeBlocks(html)[0] ?? "");
  expect(lines.map((tag) => /data-line="(\d+)"/.exec(tag)?.[1])).toEqual([
    "10",
    "11",
    "12",
  ]);
  expect(
    lines.flatMap((tag) =>
      tag.includes('data-kind="highlight"')
        ? [/data-line="(\d+)"/.exec(tag)?.[1]]
        : [],
    ),
  ).toEqual(["11", "12"]);
  expect(startTags({ html, tagName: "code" }).join(" ")).toMatch(
    /style="--mdmark-code-digits: ?2"/,
  );
});

// Markdown のファイルへの lines と、heading と lines の両方を持つ取り込みを、取り込まずに記載の警告にする（正常系）
test("test_normal_when_include_lines_not_allowed", async () => {
  // 準備
  const render = await loadRender();
  const includes = { "共通/手順.md": PROCEDURE_MD, "src/app.ts": APP_TS };
  const markdown = [
    "前の段落",
    "",
    '<!-- include: {"path": "共通/手順.md", "lines": {"from": 1, "to": 3}} -->',
    "",
    '<!-- include: {"path": "src/app.ts", "heading": "実行", "lines": {"from": 3, "to": 5}} -->',
    "",
    "後ろの段落",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown, includes });
  // 検証
  expect(html).not.toContain("mdmark-include");
  const [markdownLines = "", both = "", ...rest] =
    warningBodies(html).map(plainText);
  expect(rest).toHaveLength(0);
  expect(markdownLines).toContain("lines");
  expect(markdownLines).toContain("Markdown 以外のファイル");
  expect(both).toContain("heading");
  expect(both).toContain("lines");
  expect(both).toContain("同時に記載できません");
  expect(html).toContain("<p>前の段落</p>");
  expect(html).toContain("<p>後ろの段落</p>");
});

// ビューの board.values の値ごとのアイコンのうち、列にある値だけを当て、列に無い値を記載の警告にする（正常系）
test("test_normal_when_board_value_icons", async () => {
  // 準備
  const render = await loadRender();
  const table = [
    "| タイトル | 状態 |",
    "| --- | --- |",
    "| 配色の変数を洗い出す | 未着手 |",
    "| 余白の変数を決める | 完了 |",
  ].join("\n");
  const markdown = `<!-- view: {"board": {"group": {"column": "状態"}, "values": {"未着手": {"icon": "inbox"}, "保留": {"icon": "flag"}}}} -->\n\n${table}\n\n<!-- /view -->\n`;
  // 実行
  const html = render({ markdown });
  // 検証
  const [view] = startTags({ html, tagName: "div" }).filter((tag) =>
    tag.includes("mdmark-view"),
  );
  const data = /data-view="([^"]*)"/.exec(view ?? "")?.[1] ?? "";
  expect(
    valueAt({
      value: JSON.parse(data.replaceAll("&quot;", '"')),
      path: ["icons"],
    }),
  ).toEqual({
    未着手: "inbox",
  });
  const [box = "", ...rest] = warningBodies(html).map(plainText);
  expect(rest).toHaveLength(0);
  expect(html.indexOf("mdmark-syntax-warning")).toBeLessThan(
    html.indexOf('class="mdmark-view"'),
  );
  expect(box).toContain("保留");
  expect(box).toContain("未着手");
  expect(box).toContain("完了");
});

// 罫線の行を 2 行以上持つ言語が tree でないコードブロックをファイルツリーにし、tree_warning が false のコードブロックは記載した言語のまま描く（正常系（罫線のフォルダ構成の言語が tree でないコードブロック））
test("test_normal_when_tree_lines_without_tree_language", async () => {
  // 準備
  const render = await loadRender();
  const tree = ["mdmark/", "├── src/", "│   └── index.ts", "└── README.md"];
  const tooDeep = [
    "mdmark/",
    "├── src/",
    "│   │   └── index.ts",
    "└── README.md",
  ];
  const markdown = [
    "```text",
    ...tree,
    "```",
    "",
    "```",
    "src/",
    "|-- index.ts",
    "`-- parts/",
    "```",
    "",
    "```text",
    "└── index.js",
    "```",
    "",
    '<!-- code: {"tree_warning": false} -->',
    "",
    "```text",
    ...tree,
    "```",
    "",
    "```text",
    ...tooDeep,
    "```",
    "",
    '<!-- code: {"tree_warning": "no"} -->',
    "",
    "```text",
    ...tree,
    "```",
    "",
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証: 警告とコードブロック・ファイルツリーを出る順に並べる
  const order = [
    ...html.matchAll(
      /<div class="mdmark-syntax-warning"[^>]*>[\s\S]*?<\/div>|<pre[^>]*>|<div class="mdmark-tree"[^>]*>/g,
    ),
  ].map((match) => {
    if (match[0].startsWith('<div class="mdmark-syntax-warning"'))
      return match[0].includes("tree_warning")
        ? "warning-option"
        : "warning-line";
    if (match[0].startsWith("<pre")) return "pre";
    return /data-tree-language="text"/.test(match[0])
      ? "tree-text"
      : /data-tree-language(="")?[\s>]/.test(match[0])
        ? "tree-none"
        : "tree";
  });
  expect(order).toEqual([
    "tree-text",
    "tree-none",
    "pre",
    "pre",
    "warning-line",
    "pre",
    "warning-option",
    "tree-text",
  ]);
  const trees = [
    ...html.matchAll(/<div class="mdmark-tree"[\s\S]*?<\/ul><\/div>/g),
  ].map((match) => match[0]);
  expect(trees[0]).toMatch(
    /mdmark-tree-folder[\s\S]*src\/[\s\S]*mdmark-tree-file[\s\S]*index\.ts/,
  );
  expect(trees[1]).toContain("index.ts");
  expect(trees[1]).toContain("parts/");
  const lineWarning = [
    ...html.matchAll(
      /<div class="mdmark-syntax-warning"[^>]*>[\s\S]*?<\/div>/g,
    ),
  ].find((match) => !match[0].includes("tree_warning"))?.[0];
  expect(lineWarning).toContain("3 行目");
  expect(html).toContain('"no"');
  expect(
    startTags({ html, tagName: "code" }).filter((tag) =>
      tag.includes("language-text"),
    ),
  ).toHaveLength(3);
});

// id: のリンク先を利用側の関数で URL に変え、変えられないリンクと関数の無いときは href を持たせない（正常系（id: のリンク先を URL に変える関数を指定する））
test("test_normal_when_id_link_resolved", async () => {
  // 準備
  const render = await loadRender();
  const markdown =
    "[一覧](id:SC-1#scenarios[正常シナリオ]) と [設計書](id:SC-2) と [不明](id:unknown)\n";
  const resolveIdLink = (href: string) =>
    href.startsWith("id:SC-")
      ? `https://docs.example.com/${href.slice("id:".length)}`
      : undefined;
  // 実行
  const html = render({ markdown, resolveIdLink });
  const without = render({ markdown });
  // 検証
  const anchor = ({ source, text }: { source: string; text: string }) =>
    [...source.matchAll(/(<a\b[^>]*>)([\s\S]*?)<\/a>/g)].find(
      (match) => plainText(match[2] ?? "") === text,
    )?.[1] ?? "";
  const hrefOf = (tag: string) =>
    /href="([^"]*)"/.exec(tag)?.[1]?.replaceAll("&amp;", "&");
  expect(decodeURI(hrefOf(anchor({ source: html, text: "一覧" })) ?? "")).toBe(
    "https://docs.example.com/SC-1#scenarios[正常シナリオ]",
  );
  expect(hrefOf(anchor({ source: html, text: "設計書" }))).toBe(
    "https://docs.example.com/SC-2",
  );
  expect(anchor({ source: html, text: "不明" })).not.toContain("href=");
  for (const text of ["一覧", "設計書", "不明"])
    expect(anchor({ source: without, text })).not.toContain("href=");
});

/** 行 `terms` の term のエイリアス 2 件（マーカー・機能）と、行 `docs` の doc のエイリアス 1 件 */
const ALIAS_ROW_ALIASES: MdmarkAlias[] = [
  {
    alias_type: "term",
    row: "terms",
    id: "marker",
    name: "マーカー",
    aliases: ["マーク"],
    avoid: ["印"],
    description: "HTML コメントで記載する指定",
    details: [
      {
        title: "文書を描く仕組み",
        href: "docs/guide/コアコンセプト/文書を描く仕組み.md",
      },
    ],
  },
  {
    alias_type: "term",
    row: "terms",
    id: "feature",
    name: "機能",
    aliases: [],
    description: "オン・オフを決められる働き",
  },
  {
    alias_type: "doc",
    row: "docs",
    id: "usage",
    name: "使用方法",
    aliases: [],
    description: "使用方法の文書",
  },
];

// alias_row のマーカーの場所に、その行の term のエイリアスから用語集の表を描く（正常系）
test("test_normal_when_glossary_alias_row", async () => {
  // 準備
  const render = await loadRender();
  const markdown =
    '<!-- glossary: {"alias_row": "terms"} -->\n\nマークを記載する。\n';
  // 実行
  const html = render({
    markdown,
    aliases: ALIAS_ROW_ALIASES,
    path: "docs/guide/用語集.mark.md",
  });
  // 検証
  expect(findTags({ html, needle: "<table" })).toHaveLength(1);
  const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
  const headings = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(
    (match) => plainText(match[1] ?? "").trim(),
  );
  expect(headings).toEqual([
    "用語",
    "別名",
    "使用しない言い方",
    "意味",
    "詳細",
  ]);
  const rows = table.split("<tbody>")[1]?.split("<tr").slice(1) ?? [];
  expect(
    rows.map((row) =>
      plainText(/<td[^>]*>([\s\S]*?)<\/td>/.exec(row)?.[1] ?? "").trim(),
    ),
  ).toEqual(["マーカー", "機能"]);
  expect(table).not.toContain("使用方法");
  const link = /<a[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/.exec(rows[0] ?? "");
  expect(decodeURI(link?.[1] ?? "")).toBe("コアコンセプト/文書を描く仕組み.md");
  expect(link?.[2]).toBe("文書を描く仕組み");
  expect(table).not.toContain("mdmark-term");
  const after = html.slice(html.indexOf("</table>"));
  expect(after).toMatch(/<span class="mdmark-term"[^>]*>マーク<\/span>/);
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 指した行の term のエイリアスが無いとき、表の代わりに記載の警告を描く（正常系）
test("test_normal_when_glossary_alias_row_missing", async () => {
  // 準備
  const render = await loadRender();
  const markdown =
    '<!-- glossary: {"alias_row": "glossary-terms"} -->\n\n後の段落。\n';
  // 実行
  const html = render({ markdown, aliases: ALIAS_ROW_ALIASES });
  // 検証
  expect(html).not.toContain("<table");
  const warnings = warningBodies(html);
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toContain("glossary-terms");
  expect(html).toContain("後の段落。");
});

// wrap が true のタブの範囲だけに data-wrap を付け、真偽値でない wrap に記載の警告を配置して付けずに描く（正常系（タブの並びの折り返しの指定））
test("test_normal_when_tabs_wrap_specified", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    '<!-- tabs: {"wrap": true} -->',
    '<!-- tabs: {"wrap": false} -->',
    "<!-- tabs -->",
    '<!-- tabs: {"wrap": "yes"} -->',
  ]
    .map((open) =>
      [
        open,
        "",
        "### macOS",
        "",
        "macOS の手順",
        "",
        "### Windows",
        "",
        "Windows の手順",
        "",
        "<!-- /tabs -->",
        "",
      ].join("\n"),
    )
    .join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const opens = html.match(/<div class="mdmark-tabs"[^>]*>/g);
  expect(opens).toEqual([
    '<div class="mdmark-tabs" data-wrap>',
    '<div class="mdmark-tabs">',
    '<div class="mdmark-tabs">',
    '<div class="mdmark-tabs">',
  ]);
  expect(
    html.match(/<div class="mdmark-syntax-warning" role="note">/g),
  ).toHaveLength(1);
  const starts = [...html.matchAll(/<div class="mdmark-tabs"/g)].map(
    (match) => match.index,
  );
  const warning = html.indexOf('<div class="mdmark-syntax-warning"');
  expect(warning).toBeGreaterThan(starts[2] ?? Infinity);
  expect(warning).toBeLessThan(starts[3] ?? -1);
  const warnings = warningBodies(html);
  expect(warnings[0]).toContain("wrap");
  expect(warnings[0]).toContain("true");
  expect(warnings[0]).toContain("false");
  const groups = html.split('<div class="mdmark-tabs"').slice(1);
  expect(groups).toHaveLength(4);
  for (const group of groups) {
    expect(group.match(/class="mdmark-tab-panel"/g)).toHaveLength(2);
    expect(
      [...group.matchAll(/class="mdmark-tab-title"[^>]*>([^<]*)</g)]
        .slice(0, 2)
        .map((match) => match[1]),
    ).toEqual(["macOS", "Windows"]);
  }
});

// ビューのマーカーの columns.{列名}.sort_order を範囲の表の data-sort-order に写し、読み込めない指定をビューの範囲の上の記載の警告にする（正常系（ビューの値ごとの並べ替えの順））
test("test_normal_when_view_sort_order", async () => {
  // 準備
  const render = await loadRender();
  const view = (mark: string): string =>
    [
      `<!-- view: ${mark} -->`,
      "",
      "| 名前 | 状態 |",
      "| --- | --- |",
      "| 調査 | 未着手 |",
      "| 設計 | 完了 |",
      "",
      "<!-- /view -->",
      "",
    ].join("\n");
  const markdown = [
    view(
      '{"board": {"group": {"column": "状態"}}, "columns": {"状態": {"sort_order": {"未着手": 1, "完了": 4}}}}',
    ),
    view(
      '{"board": {"group": {"column": "状態"}}, "columns": {"状態": {"sort_order": {"未着手": 1, "完了": "4"}}}}',
    ),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const parts = html.split('<div class="mdmark-view"');
  expect(parts).toHaveLength(3);
  const tableTag = (part: string): string =>
    /<div[^>]* class="mdmark-table"[^>]*>/.exec(part)?.[0] ?? "";
  const sortOrderOf = (part: string): unknown => {
    const raw = /data-sort-order="([^"]*)"/.exec(tableTag(part))?.[1];
    return raw === undefined
      ? undefined
      : JSON.parse(raw.replaceAll("&quot;", '"'));
  };
  // ビュー A: 読み込めた指定を写し、範囲の上に警告を出さない
  expect(sortOrderOf(parts[1] ?? "")).toEqual({ 1: { 未着手: 1, 完了: 4 } });
  expect(parts[0]).not.toContain("mdmark-syntax-warning");
  // ビュー B: 写さず、範囲の前に警告を 1 つ出す
  expect(sortOrderOf(parts[2] ?? "")).toBeUndefined();
  const warnings = (parts[1] ?? "")
    .split('<div class="mdmark-syntax-warning"')
    .slice(1);
  expect(warnings).toHaveLength(1);
  expect(plainText(warnings[0] ?? "")).toContain("columns.状態.sort_order");
  expect(
    html.match(/<div class="mdmark-syntax-warning" role="note">/g),
  ).toHaveLength(1);
});

/** 2 つの文を比べる範囲を `marker` で囲んだ Markdown（`### 現状`・`### 今後` の下に箇条書き） */
const compareRange = (marker: string): string => {
  return [
    marker,
    "",
    "### 現状",
    "",
    "- 読み込みは 1 回",
    "- 書き込みは 2 回",
    "- 保存は手動",
    "",
    "### 今後",
    "",
    "- 読み込みは 1 回",
    "- 書き込みは 1 回",
    "- 通知を出す",
    "",
    "<!-- /compare -->",
    "",
  ].join("\n");
};

/** 正規表現（`g` 付き）の 1 つ目のグループを、合った順に並べて返却する */
const firstGroups = ({
  text,
  pattern,
}: {
  text: string;
  pattern: RegExp;
}): string[] => {
  return [...text.matchAll(pattern)].map((match) => match[1] ?? "");
};

/** 範囲の中の文ごとの名前を並べて返却する */
const compareNames = (html: string): string[] => {
  return firstGroups({
    text: html,
    pattern: /<p class="mdmark-compare-name">([^<]*)<\/p>/g,
  });
};

// compare の範囲を、最初の見出しの階層で 2 つの文に分け、名前と中身の組を 2 つ持つ要素にする（正常系（2 つの文を比べる範囲））
test("test_normal_when_compare", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    compareRange('<!-- compare: {"mode": "side-by-side"} -->'),
    compareRange("<!-- compare -->"),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(
    startTags({ html, tagName: "div" }).filter((tag) =>
      tag.includes('class="mdmark-compare"'),
    ),
  ).toEqual([
    '<div class="mdmark-compare" data-mode="side-by-side">',
    '<div class="mdmark-compare" data-mode="tabs">',
  ]);
  const ranges = html.split('<div class="mdmark-compare" ').slice(1);
  for (const range of ranges) {
    expect(compareNames(range)).toEqual(["現状", "今後"]);
    const texts = range.split('<div class="mdmark-compare-text"').slice(1);
    expect(texts).toHaveLength(2);
    expect(plainText(texts[0] ?? "")).toContain("書き込みは 2 回");
    expect(plainText(texts[1] ?? "")).toContain("通知を出す");
  }
  expect(html).not.toContain("<h3");
  expect(html).not.toContain("<!--");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// collapse を持つ compare の範囲を、collapse.title か 2 つの文の名前から作った見出しの details に入れる（正常系（2 つの文を比べる範囲を折り畳む））
test("test_normal_when_compare_folded", async () => {
  // 準備
  const render = await loadRender();
  const range = (marker: string): string =>
    [
      marker,
      "",
      "### 変更前",
      "",
      "設定を 1 つのファイルから読み込む。",
      "",
      "### 変更後",
      "",
      "設定を 2 つのファイルから読み込む。",
      "",
      "<!-- /compare -->",
      "",
    ].join("\n");
  const markdown = [
    range('<!-- compare: {"collapse": {"open": false}} -->'),
    range(
      '<!-- compare: {"collapse": {"open": true, "title": "設定の読み込み"}} -->',
    ),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  expect(stripSourceLine(html)).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">比較（変更前・変更後）</span></p><details class="mdmark-collapsible"><summary aria-label="比較（変更前・変更後）"></summary><div class="mdmark-fold-body"><div class="mdmark-compare" data-mode="tabs">',
  );
  expect(stripSourceLine(html)).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">設定の読み込み</span></p><details class="mdmark-collapsible" open><summary aria-label="設定の読み込み"></summary><div class="mdmark-fold-body"><div class="mdmark-compare" data-mode="tabs">',
  );
  expect(findTags({ html, needle: "<details" })).toHaveLength(2);
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 文が 2 つでない範囲は記載の警告と中身を記載した順に、知らない mode は記載の警告と tabs の範囲にする（正常系（2 つの文を比べる範囲の記載の誤り））
test("test_normal_when_compare_invalid", async () => {
  // 準備
  const render = await loadRender();
  const markdown = [
    "<!-- compare -->",
    "",
    "### 現状",
    "",
    "現状の段落",
    "",
    "<!-- /compare -->",
    "",
    "<!-- compare -->",
    "",
    "### 現状",
    "",
    "現状の段落",
    "",
    "### 今後",
    "",
    "今後の段落",
    "",
    "### 案",
    "",
    "案の段落",
    "",
    "<!-- /compare -->",
    "",
    compareRange('<!-- compare: {"mode": "split"} -->'),
  ].join("\n");
  // 実行
  const html = render({ markdown });
  // 検証
  const warnings = html.split('<div class="mdmark-syntax-warning"').slice(1);
  expect(warnings).toHaveLength(3);
  const [one, three, mode] = warnings.map((warning) =>
    plainText(warning.slice(0, warning.indexOf("</div>"))),
  );
  expect(one).toContain("1");
  expect(one).toContain("2 つの文");
  expect(three).toContain("3");
  expect(three).toContain("2 つの文");
  for (const value of ["split", "tabs", "side-by-side", "inline"]) {
    expect(mode).toContain(value);
  }
  // 1 つ目と 2 つ目の範囲は、警告の後ろに h3 と本文を記載した順に出し、比べる範囲にしない
  const firstTwo = html.slice(
    0,
    html.lastIndexOf('<div class="mdmark-syntax-warning"'),
  );
  expect(
    firstGroups({ text: firstTwo, pattern: /<h3[^>]*>([\s\S]*?)<\/h3>/g }).map(
      plainText,
    ),
  ).toEqual(["現状", "現状", "今後", "案"]);
  expect(
    firstGroups({ text: firstTwo, pattern: /<p>([^<]*)<\/p>/g }).filter(
      (text) => text.endsWith("の段落"),
    ),
  ).toEqual(["現状の段落", "現状の段落", "今後の段落", "案の段落"]);
  expect(firstTwo).not.toContain("mdmark-compare");
  // 3 つ目の範囲は警告の後ろの比べる範囲を tabs にする
  const last = html.slice(
    html.lastIndexOf('<div class="mdmark-syntax-warning"'),
  );
  expect(last).toContain('<div class="mdmark-compare" data-mode="tabs">');
});

// base64 の画像の data: URL を SVG を含めて画像に描き、リンクの href には残さない（正常系（data: URL の画像とリンク））
test("test_normal_when_data_url_images", async () => {
  // 準備
  const render = await loadRender();
  const svg = `data:image/svg+xml;base64,${btoa("<svg/>")}`;
  const png = `data:image/png;base64,${btoa("png")}`;
  const plainSvg = "![平文](data:image/svg+xml,%3Csvg/%3E)";
  // 実行
  const html = render({
    markdown: [
      `![図](${svg})`,
      `![暗い図](${svg}#only-dark)`,
      "![参照][a]",
      `![写真](${png})`,
      plainSvg,
      `[SVG のリンク](${svg})`,
      `[PNG のリンク](${png})`,
      `[a]: ${svg}`,
      "",
    ].join("\n\n"),
  });
  // 検証: 画像は記載した URL のまま描く
  const sources = startTags({ html, tagName: "img" }).map(
    (tag) => /\ssrc="([^"]*)"/.exec(tag)?.[1],
  );
  expect(sources).toEqual([svg, `${svg}#only-dark`, svg, png]);
  expect(html).not.toContain("[a]:");
  // 検証: base64 でない SVG は記法の文字のまま残す
  expect(html).toContain(plainSvg);
  // 検証: リンクは画像の種類によらず href を持たない
  for (const text of ["SVG のリンク", "PNG のリンク"]) {
    const tag = new RegExp(`<a\\b[^>]*>(?=${text}</a>)`).exec(html)?.[0];
    expect(tag, text).toBeDefined();
    expect(tag, text).not.toContain("href");
  }
});

// 必須の列の位置によらず、列の位置を持つ属性を、必須の列を除いた後の位置で出す（正常系（必須の列を持つ階層の表に列の設定を付ける））
test("test_normal_when_table_tree_required_with_column_settings", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({
    markdown: [...REQUIRED_TREES, TREE_WITHOUT_REQUIRED].join("\n"),
  });
  // 検証
  const wrappers = startTags({ html, tagName: "div" }).filter((tag) =>
    tag.includes('class="mdmark-table"'),
  );
  const heads = html
    .split("<thead>")
    .slice(1)
    .map((part) =>
      matches({
        text: part.slice(0, part.indexOf("</thead>")),
        pattern: /<th[\s>][\s\S]*?<\/th>/g,
      }).map(plainText),
    );
  expect(wrappers).toHaveLength(4);
  expect(heads).toHaveLength(4);
  /** 列の位置を持つ属性の値 */
  const positionsOf = (tag: string | undefined) =>
    Object.fromEntries(
      ["tree", "filter", "pin", "total", "width", "long", "hide"].map(
        (name) => [
          name,
          new RegExp(` data-${name}="([^"]*)"`).exec(tag ?? "")?.[1],
        ],
      ),
    );
  for (const index of [0, 1, 2]) {
    const label = `${String(index + 1)} つ目の表`;
    expect(heads[index], label).toEqual(REQUIRED_TREE_HEADS);
    expect(positionsOf(wrappers[index]), label).toEqual({
      tree: "0",
      filter: "2:select",
      pin: "2",
      total: "3:sum",
      width: "4:20-24",
      long: "4",
      hide: "5",
    });
  }
  expect(heads[3]).toContain("必須");
  expect(positionsOf(wrappers[3])).toEqual({
    tree: "0",
    filter: "2:select 3:select",
    pin: "3",
    total: "4:sum",
    width: "5:20-24",
    long: "5",
    hide: "6",
  });
});

// front matter の title と accTitle の改行の記載を、図の枠のタイトルで空白にする（正常系（範囲の外の map の図のタイトルの改行））
test("test_normal_when_plain_map_title_has_line_breaks", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({
    markdown: [
      "```mermaid",
      "---",
      "title: 図の一<br>図の二",
      "---",
      "flowchart LR",
      "  a[送る] --> b[受け取る]",
      "```",
      "",
      "```mermaid",
      "sequenceDiagram",
      "  accTitle: 図の一<BR/>図の二",
      "  a->>b: 送る",
      "```",
      "",
    ].join("\n"),
  });
  // 検証
  const titles = startTags({ html, tagName: "div" })
    .filter((tag) => tag.includes("data-map-plain"))
    .map((tag) =>
      /\sdata-map-args="([^"]*)"/.exec(tag)?.[1]?.replaceAll("&quot;", '"'),
    );
  expect(titles).toEqual([
    '{"title":"図の一 図の二"}',
    '{"title":"図の一 図の二"}',
  ]);
});

/** 改行と見出しの ID の指定を確認する文書。1 つ目のセクションは改行の無い `<br>` を持たず、2 つ目は行末に `<br>` を持つ */
const TEXT_OPTIONS_MARKDOWN = [
  "<!-- toc -->",
  "",
  "## 概要",
  "",
  "一行目の文字",
  "二行目の文字",
  "",
  "## 詳細 {#detail}",
  "",
  "三行目の文字<br>",
  "四行目の文字",
  "",
].join("\n");

// breaks と headingIds の指定で、改行と見出しの出力を呼び出しごとに切り替える（正常系（1 つの改行と見出しの ID を指定する））
test("test_normal_when_breaks_and_heading_ids_specified", async () => {
  // 準備
  const { render } = await loadBuilt();
  const markdown = TEXT_OPTIONS_MARKDOWN;
  const breakCounts = (html: string): number[] =>
    [...html.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/g)]
      .map(([, inner = ""]) => inner)
      .filter((inner) => inner.includes("行目の文字"))
      .map((inner) => [...inner.matchAll(/<br\s*\/?>/g)].length);
  const headingIds = (html: string): string[] =>
    [...html.matchAll(/<h2[^>]*\sid="([^"]*)"/g)].map(([, id = ""]) => id);
  // 実行
  const first = render({ markdown });
  const broken = render({ markdown, breaks: true });
  const plain = render({ markdown, headingIds: false });
  const last = render({ markdown });
  // 検証
  expect(headingIds(first)).toEqual(["概要", "detail"]);
  expect(breakCounts(first)).toEqual([0, 1]);
  expect(breakCounts(broken)).toEqual([1, 1]);
  expect(broken).toContain("<br />");
  expect(headingIds(broken)).toEqual(headingIds(first));
  expect(plain).toMatch(/<h2[^>]*>/);
  expect(headingIds(plain)).toEqual([]);
  expect(plain).not.toContain("mdmark-anchor");
  expect(plain).not.toContain("mdmark-toc");
  expect(plain).not.toContain("{#detail}");
  expect(
    [...plain.matchAll(/<div class="mdmark-section-body"[^>]*>/g)].map(
      ([tag]) => /data-section-key="([^"]*)"/.exec(tag)?.[1],
    ),
  ).toEqual(["section-概要", "section-detail"]);
  expect(last).toBe(first);
});

// breaks と headingIds に真偽値でない値を指定すると、TypeError を投げる（異常系（改行と見出しの ID の指定が真偽値でない・TypeError））
test("test_error_when_breaks_or_heading_ids_not_boolean", async () => {
  // 準備
  const { render } = await loadBuilt();
  for (const [name, value] of Object.entries({
    breaks: "true",
    headingIds: 0,
  })) {
    const options = unchecked<Parameters<typeof render>[0]>({
      markdown: TEXT_OPTIONS_MARKDOWN,
      [name]: value,
    });
    // 実行・検証
    expect(() => render(options), name).toThrow(TypeError);
    expect(() => render(options), name).toThrow(name);
  }
});

/** 用語の意味・文書の説明・エイリアスの説明に記載する、同じ Markdown の値 */
const DESCRIPTION_MARKDOWN = [
  "**重要**な `docs/` と[手順](./steps.md)",
  "2 行目 <name>",
  "",
  "- 1 件目",
  "- 2 件目",
  "",
  "# 見出し",
  "",
  "![図](a.png) &amp; [実行](javascript:alert(1))",
].join("\n");

/** HTML の中の、ツールチップの要素の中身を、現れた順に返却する */
const tipBodies = (html: string): string[] =>
  findTags({ html, needle: 'class="mdmark-term-tip"' }).map((needle) =>
    innerHtml({ html, needle }),
  );

// 用語・関連文書・代わりの用語・エイリアスの説明を、行内の要素のみで組んだ Markdown の表示にする（正常系（Markdown の説明））
test("test_normal_when_markdown_description", async () => {
  // 準備
  const render = await loadRender();
  const words = ["ワークスペース", "作業場", "手引き", "レビュー"];
  const markdown = words
    .map((word) => `## ${word}の節\n\n前の文字、${word}の後ろの文字。\n`)
    .join("\n")
    .replace(/^## .*$/gm, "## 節");
  // 実行
  const html = render({
    markdown,
    index: {
      schema: 2,
      docs: [
        { id: "guide", path: "docs/guide.md", title: "使用方法" },
        {
          id: "api",
          path: "api.md",
          title: "API",
          aliases: ["手引き"],
          description: DESCRIPTION_MARKDOWN,
        },
      ],
      terms: [
        {
          id: "ws",
          term: "ワークスペース",
          avoid: ["作業場"],
          meaning: DESCRIPTION_MARKDOWN,
        },
      ],
    },
    docId: "guide",
    aliases: [
      {
        alias_type: "term",
        id: "review",
        name: "レビュー",
        aliases: [],
        description: DESCRIPTION_MARKDOWN,
      },
    ],
  });
  // 検証
  const tips = itemsOf({ list: tipBodies(html), count: 4 });
  const steps = ["../steps.md", "../steps.md", "../steps.md", "./steps.md"];
  for (const [index, tip] of tips.entries()) {
    const word = words[index];
    expect(tip, word).toContain("<strong>重要</strong>");
    expect(tip, word).toContain("<code>docs/</code>");
    const list = innerHtml({ html: tip, needle: 'class="mdmark-value-list"' });
    expect(findTags({ html: list, needle: 'role="listitem"' })).toHaveLength(2);
    expect(tip, word).toContain(`<a href="${String(steps[index])}">手順</a>`);
    const text = plainText(tip);
    expect(text, word).toContain("手順 2 行目 <name>");
    for (const literal of ["# 見出し", "![図](a.png)", "&amp;"]) {
      expect(text, word).toContain(literal);
    }
    expect(tip, word).not.toMatch(/href="javascript:/i);
    expect(tip, word).not.toMatch(
      /<(?:p|ul|ol|li|pre|blockquote|div|img)[\s>]/,
    );
  }
  // 検証: ブラウザの解析器で読み込んでも、ツールチップが単語と同じ段落の中に残る
  const dir = await createTempDir();
  await writeFiles({ root: dir, files: { "a.html": html } });
  const { page } = await browser.openHtml({ htmlFile: join(dir, "a.html") });
  const paragraphs = await page.evaluate(() =>
    [...document.querySelectorAll(".mdmark-term")].map((term) => {
      const paragraph = term.closest("p");
      const tip = term.nextElementSibling;
      return {
        contained: tip !== null && paragraph?.contains(tip) === true,
        last: paragraph?.lastChild?.textContent,
      };
    }),
  );
  expect(paragraphs).toEqual(
    words.map(() => ({ contained: true, last: "の後ろの文字。" })),
  );
});

// 注意書きのタイトルと、行へのリンクを持つ先頭のセルの文字を、1 つの要素で包む（正常系（装飾を持つ注意書きのタイトルと先頭のセル））
test("test_normal_when_label_text_wrapped", async () => {
  // 準備
  const render = await loadRender();
  const text = "前の**太字**と`code`と[リンク](a.md)の後";
  const drawn =
    '前の<strong>太字</strong>と<code>code</code>と<a href="a.md">リンク</a>の後';
  // 実行
  const html = render({
    markdown: [
      `> [!NOTE] ${text}`,
      "> 本文",
      "",
      `> [!NOTE]- ${text}`,
      "> 本文",
      "",
      '<!-- table: {"features": {"rowlink": {}}} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      `| ${text} | 1 |`,
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  });
  // 検証
  const titles = matches({
    text: html,
    pattern: /<p class="markdown-alert-title[^"]*">[\s\S]*?<\/p>/g,
  });
  expect(titles).toHaveLength(2);
  for (const title of titles) {
    expect(title).toMatch(
      /^<p class="markdown-alert-title[^"]*"><span class="mdmark-label-text">[\s\S]*<\/span><\/p>$/,
    );
    expect(innerHtml({ html: title, needle: "mdmark-label-text" })).toBe(
      `<span class="mdmark-visually-hidden">補足: </span>${drawn}`,
    );
  }
  const cell = innerHtml({ html, needle: 'class="mdmark-row-link-cell"' });
  expect(cell).toMatch(
    /^<span class="mdmark-label-text">[\s\S]*<\/span><a class="mdmark-row-anchor"/,
  );
  expect(innerHtml({ html: cell, needle: "mdmark-label-text" })).toBe(drawn);
  expect(findTag({ html, needle: "<tr id=" })).toContain(
    'id="前の太字とcodeとリンクの後"',
  );
  expect(findTag({ html, needle: "mdmark-row-anchor" })).toContain(
    'aria-label="「前の太字とcodeとリンクの後」の行へのリンク"',
  );
});

// 用語の説明を描く時間の上限（ミリ秒。非機能要件『用語の多い文書で説明を描く時間』）
const DESCRIPTIONS_LIMIT_MS = 70;
// 1 つの文書に出す用語の数（同じ非機能要件の件数）
const DESCRIPTION_COUNT = 676;
// 計測を繰り返す回数の下限と上限（同じ非機能要件の計測方法）
const DESCRIPTIONS_RUNS = { min: 5, max: 30 };

/** 5〜20 文字のかなと漢字の後ろに連番を付けた単語 */
const manyWords = Array.from({ length: DESCRIPTION_COUNT }, (...[, index]) => {
  const letters = "用語説明表示文書のかなと漢字を並べた長い単語";
  return `${letters.slice(0, 5 + (index % 16))}${String(index).padStart(3, "0")}`;
});

/** 連番ごとに異なる、全ての記法を持つ意味 */
const manyMeaning = (index: number): string =>
  [
    `**太字 ${String(index)}** と \`code\` と [例](https://example.com/${String(index)})`,
    "",
    "- 1 つ目",
    "- 2 つ目",
    "",
    "> 引用",
    "",
    "```",
    "npm test",
    "```",
  ].join("\n");

// 676 件の用語の Markdown の意味を、非機能要件の上限の中で描く（正常系（多くの用語の説明を描く））
test("test_normal_when_many_descriptions", async () => {
  // 準備
  const render = await loadRawRender();
  const markdown = manyWords.map((word) => `${word}を使用する。`).join("\n\n");
  const indexOf = (meaningOf: (index: number) => string): MdmarkIndex => ({
    schema: 2,
    docs: [],
    terms: manyWords.map((...[term, index]) => ({
      id: `t${String(index)}`,
      term,
      meaning: meaningOf(index),
    })),
  });
  const written = indexOf(manyMeaning);
  const plain = indexOf(() => "説明");
  const timeOf = (index: MdmarkIndex): number => {
    const start = performance.now();
    render({ markdown, index });
    return performance.now() - start;
  };
  // 実行: 初回を除き、最小の差が上限以内になるまで交互に測る（並列で動くほかのテストの負荷を受けた計測を除く）
  const html = render({ markdown, index: written });
  render({ markdown, index: plain });
  let writtenTime = Number.POSITIVE_INFINITY;
  let plainTime = Number.POSITIVE_INFINITY;
  for (
    let run = 1;
    run <= DESCRIPTIONS_RUNS.min ||
    (run <= DESCRIPTIONS_RUNS.max &&
      writtenTime - plainTime > DESCRIPTIONS_LIMIT_MS);
    run += 1
  ) {
    writtenTime = Math.min(writtenTime, timeOf(written));
    plainTime = Math.min(plainTime, timeOf(plain));
  }
  // 検証: それぞれの最小の差
  expect(writtenTime - plainTime).toBeLessThanOrEqual(DESCRIPTIONS_LIMIT_MS);
  const tips = tipBodies(html);
  expect(tips).toHaveLength(DESCRIPTION_COUNT);
  for (const [index, tip] of tips.entries()) {
    expect(tip).toContain(`<strong>太字 ${String(index)}</strong>`);
    expect(tip).toContain('role="list"');
  }
});

/** 注意書き・details の範囲・脚注の参照を持つ注意書き・`collapse` の範囲・フロントマターを持つ文書 */
const FOLD_TITLES_MARKDOWN = [
  "---",
  "title: 折り畳み",
  "---",
  "",
  "> [!WARNING]- 前の[リンク](a.md)の後",
  "> 本文",
  "",
  '<!-- details: {"title": "前の[リンク](a.md)の後"} -->',
  "",
  "中身",
  "",
  "<!-- /details -->",
  "",
  "> [!NOTE]+ 参照の題[^1]",
  "> 本文",
  "",
  '<!-- table: {"kind": "data", "collapse": {"title": "表の題"}} -->',
  "",
  "| 名前 | 値 |",
  "| --- | --- |",
  "| a | 1 |",
  "",
  "<!-- /table -->",
  "",
  '<!-- tabs: {"collapse": {"title": "タブの題"}} -->',
  "",
  "### 甲",
  "",
  "甲の中身",
  "",
  "### 乙",
  "",
  "乙の中身",
  "",
  "<!-- /tabs -->",
  "",
  '<!-- steps: {"collapse": {"title": "手順の題"}} -->',
  "",
  "1. 一つ目",
  "2. 二つ目",
  "",
  "<!-- /steps -->",
  "",
  '<!-- compare: {"collapse": {"title": "比較の題"}} -->',
  "",
  "### 変更前",
  "",
  "前の文",
  "",
  "### 変更後",
  "",
  "後の文",
  "",
  "<!-- /compare -->",
  "",
  "[^1]: 脚注の中身",
  "",
].join("\n");

// 折り畳みのタイトルを summary の外に配置し、summary にはタグと脚注の参照を除いた文字の名前を付ける（正常系（折り畳みのタイトルの中のリンク））
test("test_normal_when_fold_title_has_link", async () => {
  // 準備
  const render = await loadRender();
  // 実行
  const html = render({
    markdown: FOLD_TITLES_MARKDOWN,
    config: { features: { frontmatter: true } },
  });
  // 検証: 折り畳みごとの、タイトルの後ろの details と、子を持たない summary の名前
  const folds = matches({
    text: html,
    pattern:
      /<div class="[^"]*mdmark-fold"><p class="[^"]*mdmark-fold-title">[\s\S]*?<\/p><details class="[^"]*"(?: open)?><summary aria-label="[^"]*"><\/summary>/g,
  });
  expect(findTags({ html, needle: "mdmark-fold-title" })).toHaveLength(7);
  expect(
    folds.map((fold) => /<summary aria-label="([^"]*)"/.exec(fold)?.[1]),
  ).toEqual([
    "警告: 前のリンクの後",
    "前のリンクの後",
    "補足: 参照の題",
    "表の題",
    "タブの題",
    "手順の題",
    "比較の題",
  ]);
  // 検証: リンクと脚注の参照は、タイトルの文字の要素の中のみにある
  const labels = folds.map((fold) =>
    innerHtml({ html: fold, needle: "mdmark-label-text" }),
  );
  const link = '前の<a href="a.md">リンク</a>の後';
  expect(labels[0]).toContain(link);
  expect(labels[1]).toBe(link);
  expect(labels[2]).toContain("mdmark-fn-ref");
  // 検証: 開いた状態で始まるのは `+` の注意書きのみ
  expect(folds.map((fold) => fold.includes(" open>"))).toEqual([
    false,
    false,
    true,
    false,
    false,
    false,
    false,
  ]);
  // 検証: フロントマターの表示は、summary の中に文字を配置する
  expect(
    outerHtml({ html, needle: "mdmark-frontmatter" }).replace(
      /<details[^>]*>/,
      "",
    ),
  ).toMatch(/^<summary>フロントマター<\/summary>/);
});

/** 390px の幅で 2 行以上に折り返す、途中に `middle` を持つタイトル */
const longTitle = (middle: string): string =>
  `狭い幅の画面で二行以上に折り返す長さのタイトルの途中に${middle}を持ち、最後の行も押して開閉できることを確かめる`;

/** 折り返すタイトルの注意書き・details の範囲・表と、リンクの先を持つ文書 */
const STATIC_FOLDS_MARKDOWN = [
  `> [!WARNING]- ${longTitle("[リンク](#警告の先)")}`,
  "> 注意書きの中身",
  "",
  `<!-- details: {"title": "${longTitle("[リンク](#範囲の先)")}"} -->`,
  "",
  "範囲の中身",
  "",
  "<!-- /details -->",
  "",
  `<!-- table: {"kind": "data", "collapse": {"title": "${longTitle("表の説明")}"}} -->`,
  "",
  "| 名前 | 値 |",
  "| --- | --- |",
  "| 表の中身 | 1 |",
  "",
  "<!-- /table -->",
  "",
].join("\n");

/** タイトルの文字の、行の数と、最初の行の先頭と最後の行の末尾の画面の位置（リンクを除く） */
const titlePoints = (
  title: Locator,
): Promise<{
  lines: number;
  first: { x: number; y: number };
  last: { x: number; y: number };
  inside: boolean;
}> =>
  title.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const boxes: DOMRect[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest("a, .mdmark-visually-hidden")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      boxes.push(...[...range.getClientRects()].filter((box) => box.width > 8));
    }
    const [head] = boxes;
    const tail = boxes.at(-1);
    if (!head || !tail) throw new Error("タイトルの文字が無い");
    const outer = element.getBoundingClientRect();
    return {
      lines: new Set(boxes.map((box) => Math.round(box.bottom / 8))).size,
      first: { x: head.left + 4, y: (head.top + head.bottom) / 2 },
      last: { x: tail.right - 4, y: (tail.top + tail.bottom) / 2 },
      inside: boxes.every(
        (box) => box.top >= outer.top && box.bottom <= outer.bottom,
      ),
    };
  });

/** JavaScript を無効にしたページで、折り畳みごとにタイトル・中身・リンク・キーボードの操作を確かめる */
const expectStaticFolds = async ({
  engine,
  htmlFile,
}: {
  engine: BrowserType;
  htmlFile: string;
}): Promise<void> => {
  const launched = await engine.launch();
  try {
    const context = await launched.newContext({
      javaScriptEnabled: false,
      viewport: { width: 800, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(pathToFileURL(htmlFile).href);
    const folds = await page.locator(".mdmark-fold").all();
    expect(folds).toHaveLength(3);
    for (const [index, fold] of folds.entries()) {
      const label = `${engine.name()} ${String(index)}`;
      const details = fold.locator("> details");
      const body = details.locator("> .mdmark-fold-body");
      const title = fold.locator("> .mdmark-fold-title");
      const isOpen = async (): Promise<boolean> =>
        (await details.getAttribute("open")) !== null;
      // 検証: 閉じている間も、タイトルの全ての行が見える
      const points = await titlePoints(title);
      expect(points.lines, label).toBeGreaterThanOrEqual(2);
      expect(points.inside, label).toBe(true);
      expect(await body.isVisible(), label).toBe(false);
      // 実行・検証: タイトルの最初の行で開き、中身では閉じず、最後の行で閉じる
      await page.mouse.click(points.first.x, points.first.y);
      expect(await isOpen(), label).toBe(true);
      expect(await body.isVisible(), label).toBe(true);
      await body.click();
      expect(await isOpen(), label).toBe(true);
      await page.mouse.click(points.last.x, points.last.y);
      expect(await isOpen(), label).toBe(false);
      // 実行・検証: リンクは開閉せずに移る
      const link = title.locator("a");
      if ((await link.count()) > 0) {
        await link.click();
        expect(decodeURIComponent(new URL(page.url()).hash), label).toBe(
          ["#警告の先", "#範囲の先"][index],
        );
        expect(await isOpen(), label).toBe(false);
      }
      // 実行・検証: キーボードの開閉
      await details.locator("> summary").focus();
      for (const [key, opened] of [
        ["Enter", true],
        ["Space", false],
      ] as const) {
        await page.keyboard.press(key);
        expect(await isOpen(), `${label} ${key}`).toBe(opened);
      }
    }
  } finally {
    await launched.close();
  }
};

// JavaScript が無いページでも、タイトルの全ての行とキーボードで折り畳みを開閉し、リンクと中身の押下では開閉しない（正常系（JavaScript が無いページで折り畳みを開閉する））
test("test_normal_when_fold_toggled_without_javascript_across_browsers", async () => {
  // 準備
  const render = await loadRender();
  const dir = await createTempDir();
  const css = pathToFileURL(
    join(inject("builtRoot"), "dist", "index.css"),
  ).href;
  await writeFiles({
    root: dir,
    files: {
      "folds.html": `<!doctype html><html lang="ja"><head><meta charset="utf-8"><link rel="stylesheet" href="${css}"></head><body><div class="mdmark" style="width: 390px">${render({ markdown: STATIC_FOLDS_MARKDOWN })}</div></body></html>`,
    },
  });
  // 実行・検証
  for (const engine of [chromium, webkit]) {
    await expectStaticFolds({ engine, htmlFile: join(dir, "folds.html") });
  }
});

// 罫線の行を持つほかの言語のコードブロックは文字のまま出し、言語 text・txt・plaintext はファイルツリーにする（正常系（罫線の行を持つほかの言語のコードブロック））
test("test_normal_when_tree_lines_in_code_language", async () => {
  // 準備
  const render = await loadRender();
  const treeLines = ["demo/", "├── src/", "│   └── index.ts", "└── README.md"];
  const documentOf = (lines: string[]): string[] => [
    "# 構成",
    "",
    "- 一覧の項目",
    "",
    "```tree",
    ...lines,
    "```",
  ];
  const skipped = documentOf(["demo/", "│   │   └── index.ts"]);
  const codes = [
    ...["markdown", "md", "MD", "mdx"].map((language) => ({
      language,
      lines: documentOf(treeLines),
    })),
    { language: "markdown", lines: skipped },
    ...["python", "typescript", "bash", "console", "yaml", "html"].map(
      (language) => ({ language, lines: treeLines }),
    ),
  ];
  const treeLanguages = ["TEXT", "txt", "plaintext"];
  const markdown = [
    ...codes,
    ...treeLanguages.map((language) => ({ language, lines: treeLines })),
  ]
    .flatMap(({ language, lines }) => [
      `\`\`\`\`${language}`,
      ...lines,
      "````",
      "",
    ])
    .join("\n");
  // 実行
  const html = stripSourceLine(render({ markdown }));
  // 検証: 記載した言語のラベルと文字を持つコードブロック
  const blocks = html.split('<div class="mdmark-code"').slice(1);
  expect(blocks).toHaveLength(codes.length);
  for (const [index, { language, lines }] of codes.entries()) {
    const block = blocks[index] ?? "";
    expect(block).toContain(
      `<span class="mdmark-code-lang-name" aria-hidden="true">${language}</span>`,
    );
    expect(/<code[^>]*>([\s\S]*?)<\/code>/.exec(block)?.[1]).toBe(
      `${lines.join("\n")}\n`,
    );
    expect(block.startsWith(" data-mdmark-markdown"), language).toBe(
      ["markdown", "md"].includes(language.toLowerCase()),
    );
  }
  // 検証: 言語 text の別名はファイルツリーになり、記載した言語を持つ
  const trees = html.split('<div class="mdmark-tree"').slice(1);
  expect(
    trees.map((tree) => /data-tree-language="([^"]*)"/.exec(tree)?.[1]),
  ).toEqual(treeLanguages);
  expect(html).not.toContain("mdmark-syntax-warning");
});
