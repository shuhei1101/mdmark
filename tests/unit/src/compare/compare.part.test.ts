import { expect, test } from "vitest";
import type * as ComparePartModule from "../../../../src/compare/compare.part.ts";
import {
  findTag,
  findTags,
  innerHtml,
  matches,
  plainText,
} from "../../helpers/html.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 2 つの文を比べる部品を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPart = () =>
  loadSource(
    import.meta.glob<typeof ComparePartModule>(
      "../../../../src/compare/compare.part.ts",
    ),
  );

/** 2 つの文の名前 */
const NAMES = ["変更前", "変更後"];

/** 1 つの項目の箇条書き */
const item = (text: string): string => `<ul><li>${text}</li></ul>`;

/** 変更前は 3 項目、変更後は 2 項目めを書き換え、3 項目めを削除し、末尾に 1 項目を追加した箇条書き */
const TEXTS = [
  "<ul><li>読み込みは 1 回</li><li>書き込みは 2 回</li><li>保存は手動</li></ul>",
  "<ul><li>読み込みは 1 回</li><li>書き込みは 1 回</li><li>通知を出す</li></ul>",
];

/** 1 項目めが変えていない、2 項目めが書き換え、3 項目めが削除、追加した項目の組 */
const ROWS = [
  {
    kind: "same",
    unit: "block",
    before: item("読み込みは 1 回"),
    after: item("読み込みは 1 回"),
  },
  {
    kind: "change",
    unit: "block",
    before: item("書き込みは 2 回"),
    after: item("書き込みは 1 回"),
  },
  { kind: "del", unit: "block", before: item("保存は手動") },
  { kind: "add", unit: "block", after: item("通知を出す") },
] as const;

/** 5 行の yaml のコードブロック（`changed` の 3 行めを書き換える） */
const codeBlock = (lines: Array<{ text: string; kind?: string }>): string =>
  `<pre class="mdmark-code-signs"><code class="language-yaml">${lines
    .map(
      (line) =>
        `<span class="mdmark-code-line"${line.kind === undefined ? "" : ` data-kind="${line.kind}"`}>${line.text}</span>`,
    )
    .join("\n")}</code></pre>`;

/** 3 行の表（`rows` の行を並べる） */
const table = (rows: Array<{ cells: string; kind?: string }>): string =>
  `<table><thead><tr><th>列</th><th>値</th></tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr${row.kind === undefined ? "" : ` data-kind="${row.kind}"`}>${row.cells}</tr>`,
    )
    .join("")}</tbody></table>`;

/** コードブロックの 3 行めと表の 2 行めを書き換えた組 */
const CODE_AND_TABLE_ROWS = [
  {
    kind: "change",
    unit: "line",
    before: codeBlock([
      { text: "a: 1" },
      { text: "b: 2" },
      { text: "c: 3", kind: "del" },
      { text: "d: 4" },
      { text: "e: 5" },
    ]),
    after: codeBlock([
      { text: "a: 1" },
      { text: "b: 2" },
      { text: "c: 30", kind: "add" },
      { text: "d: 4" },
      { text: "e: 5" },
    ]),
    merged: codeBlock([
      { text: "a: 1" },
      { text: "b: 2" },
      { text: "c: 3", kind: "del" },
      { text: "c: 30", kind: "add" },
      { text: "d: 4" },
      { text: "e: 5" },
    ]),
  },
  {
    kind: "change",
    unit: "row",
    before: table([
      { cells: "<td>x</td><td>1</td>" },
      { cells: "<td>y</td><td>2</td>", kind: "del" },
      { cells: "<td>z</td><td>3</td>" },
    ]),
    after: table([
      { cells: "<td>x</td><td>1</td>" },
      { cells: "<td>y</td><td>20</td>", kind: "add" },
      { cells: "<td>z</td><td>3</td>" },
    ]),
    merged: table([
      { cells: "<td>x</td><td>1</td>" },
      { cells: "<td>y</td><td>2</td>", kind: "del" },
      { cells: "<td>y</td><td>20</td>", kind: "add" },
      { cells: "<td>z</td><td>3</td>" },
    ]),
  },
] as const;

// render の状態は名前のタイトルつきで 2 つの文を順に出す（正常系）
test("test_render_compare", async () => {
  // 準備
  const { renderCompare } = await loadPart();
  // 実行
  const html = renderCompare({ names: NAMES, texts: TEXTS, mode: "tabs" });
  // 検証
  expect(findTag({ html, needle: 'class="mdmark-compare"' })).toContain(
    'data-mode="tabs"',
  );
  const names = [
    ...html.matchAll(/<p class="mdmark-compare-name">([^<]*)<\/p>/g),
  ].map((match) => match[1]);
  expect(names).toEqual(NAMES);
  expect(html).not.toContain("mdmark-compare-bar");
});

// タブの見せ方は、バーに空のタブの並びの受け皿と見せ方のボタンを配置する（正常系）
test("test_render_compare_when_tabs", async () => {
  // 準備
  const { renderCompare } = await loadPart();
  // 実行
  const html = renderCompare({ names: NAMES, texts: TEXTS, shown: "tabs" });
  // 検証
  const group = findTag({ html, needle: 'role="group"' });
  expect(group).toContain('aria-label="見せ方"');
  const buttons = [
    ...innerHtml({ html, needle: 'role="group"' }).matchAll(
      /<button\b([^>]*)>([^<]*)<\/button>/g,
    ),
  ];
  expect(buttons.map((button) => button[2])).toEqual([
    "タブ",
    "横並び",
    "インライン",
  ]);
  expect(
    buttons.map((button) => button[1]?.includes('aria-pressed="true"')),
  ).toEqual([true, false, false]);
  const bar = innerHtml({ html, needle: "mdmark-compare-bar" });
  expect(bar.indexOf("mdmark-compare-lead")).toBeGreaterThanOrEqual(0);
  expect(bar.indexOf("mdmark-compare-lead")).toBeLessThan(
    bar.indexOf('role="group"'),
  );
  expect(innerHtml({ html, needle: "mdmark-compare-lead" })).toBe("");
  const body = innerHtml({ html, needle: "mdmark-compare-body" });
  expect(body).toContain('class="mdmark-tabs"');
  expect(matches({ text: body, pattern: /mdmark-tab-title/g })).toHaveLength(2);
});

// 横並びは列の見出しを 2 つの文の名前にし、印刷でも 2 列にする（正常系）
test("test_render_compare_when_side_by_side", async () => {
  // 準備
  const { renderCompare } = await loadPart();
  // 実行
  const html = renderCompare({
    names: NAMES,
    texts: TEXTS,
    mode: "side-by-side",
    shown: "side-by-side",
    rows: [...ROWS],
    idPrefix: "mdmark-compare-1",
  });
  // 検証
  expect(html).toContain('class="mdmark-diff-pair"');
  expect(
    plainText(innerHtml({ html, needle: 'id="mdmark-compare-1-before"' })),
  ).toBe("変更前");
  expect(
    plainText(innerHtml({ html, needle: 'id="mdmark-compare-1-after"' })),
  ).toBe("変更後");
  expect(html).toContain("data-print-pair");
});

// 描く先が狭いときは範囲に data-narrow を付ける（正常系）
test("test_render_compare_when_narrow", async () => {
  // 準備
  const { renderCompare } = await loadPart();
  const options = {
    names: NAMES,
    texts: TEXTS,
    shown: "tabs" as const,
    selected: 0,
  };
  // 実行
  const narrow = renderCompare({ ...options, narrow: true });
  const wide = renderCompare(options);
  // 検証
  expect(findTag({ html: narrow, needle: 'class="mdmark-compare"' })).toContain(
    "data-narrow",
  );
  expect(
    findTag({ html: wide, needle: 'class="mdmark-compare"' }),
  ).not.toContain("data-narrow");
});

// インラインは凡例を読み上げない記号で出し、書き換えた組は削除の後に追加を並べる（正常系）
test("test_render_compare_when_inline", async () => {
  // 準備
  const { renderCompare } = await loadPart();
  // 実行
  const html = renderCompare({
    names: NAMES,
    texts: TEXTS,
    mode: "inline",
    shown: "inline",
    rows: [...ROWS],
    idPrefix: "mdmark-compare-1",
  });
  // 検証
  const lead = innerHtml({ html, needle: "mdmark-compare-lead" });
  expect(lead).toMatch(/aria-hidden="true"[^>]*>−</);
  expect(lead).toMatch(/aria-hidden="true"[^>]*>\+</);
  expect(plainText(lead)).toContain("変更前");
  expect(plainText(lead)).toContain("変更後");
  const body = innerHtml({ html, needle: "mdmark-compare-body" });
  const deleted = body.indexOf("書き込みは 2 回");
  const added = body.indexOf("書き込みは 1 回");
  expect(deleted).toBeGreaterThanOrEqual(0);
  expect(added).toBeGreaterThan(deleted);
  expect(body.lastIndexOf('data-kind="del"', deleted)).toBeGreaterThanOrEqual(
    0,
  );
  expect(body.slice(deleted, added).includes('data-kind="add"')).toBe(true);
});

// コードブロックと表は行をまとめたものを 1 つだけ出す（正常系）
test("test_render_compare_when_code_and_table", async () => {
  // 準備
  const { renderCompare } = await loadPart();
  // 実行
  const html = renderCompare({
    names: NAMES,
    texts: TEXTS,
    shown: "inline",
    rows: [...CODE_AND_TABLE_ROWS],
    idPrefix: "mdmark-compare-1",
  });
  // 検証
  const body = innerHtml({ html, needle: "mdmark-compare-body" });
  expect(matches({ text: body, pattern: /<pre\b/g })).toHaveLength(1);
  const code = innerHtml({ html: body, needle: "<pre" });
  expect(code.indexOf('data-kind="del"')).toBeGreaterThanOrEqual(0);
  expect(code.indexOf('data-kind="del"')).toBeLessThan(
    code.indexOf('data-kind="add"'),
  );
  expect(matches({ text: body, pattern: /<table\b/g })).toHaveLength(1);
});

// 2 つの文が同じなら、タブ以外で差分なしと文を 1 つだけ出す（正常系）
test("test_render_compare_when_identical", async () => {
  // 準備
  const { renderCompare } = await loadPart();
  const rows = [
    {
      kind: "same",
      unit: "block",
      before: "<p>同じ</p>",
      after: "<p>同じ</p>",
    },
  ] as const;
  const texts = ["<p>同じ</p>", "<p>同じ</p>"];
  // 実行
  const inline = renderCompare({
    names: NAMES,
    texts,
    shown: "inline",
    rows: [...rows],
    idPrefix: "mdmark-compare-1",
  });
  const tabs = renderCompare({
    names: NAMES,
    texts,
    shown: "tabs",
    rows: [...rows],
  });
  // 検証
  expect(plainText(inline)).toContain("差分なし");
  expect(matches({ text: inline, pattern: /<p>同じ<\/p>/g })).toHaveLength(1);
  expect(plainText(tabs)).not.toContain("差分なし");
});

// 折り畳みの見出しは、既定で 2 つの文の名前、title があればその文字にする（正常系）
test("test_render_compare_when_collapsed", async () => {
  // 準備
  const { renderCompare } = await loadPart();
  // 実行
  const closed = renderCompare({
    names: NAMES,
    texts: TEXTS,
    shown: "tabs",
    collapse: "closed",
  });
  const open = renderCompare({
    names: NAMES,
    texts: TEXTS,
    shown: "tabs",
    collapse: "open",
    title: "設定の読み込み",
  });
  // 検証
  expect(
    closed.startsWith(
      '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">比較（変更前・変更後）</span></p><details class="mdmark-collapsible"><summary aria-label="比較（変更前・変更後）"></summary><div class="mdmark-fold-body">',
    ),
  ).toBe(true);
  expect(
    open.startsWith(
      '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">設定の読み込み</span></p><details class="mdmark-collapsible" open><summary aria-label="設定の読み込み"></summary><div class="mdmark-fold-body">',
    ),
  ).toBe(true);
});

// 文ごとの中身の Markdown をエスケープして開始の行と一緒に付ける（正常系）
test("test_render_compare_when_sources", async () => {
  // 準備
  const { renderCompare } = await loadPart();
  // 実行
  const html = renderCompare({
    names: NAMES,
    texts: TEXTS,
    sources: [
      { markdown: '<b>A</b> & "B"', line: 3 },
      { markdown: "C", line: 5 },
    ],
  });
  // 検証
  const texts = findTags({ html, needle: 'class="mdmark-compare-text"' });
  expect(texts).toHaveLength(2);
  expect(texts[0]).toContain(
    'data-source="&lt;b&gt;A&lt;/b&gt; &amp; &quot;B&quot;"',
  );
  expect(texts[0]).toContain('data-source-line="3"');
  expect(texts[1]).toContain('data-source-line="5"');
});
