import MarkdownIt from "markdown-it";
import { expect, test } from "vitest";
import { findTags, matches, outerHtml, plainText } from "../../helpers/html.ts";
import { renderDoc } from "../../helpers/render.ts";

/** 表の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadTables = () => import("../../../../src/table/table.syntax.ts");

// 種類・機能・絞り込み・折り畳みを読み込む（正常系）
test("test_read_table_spec", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = {
    kind: "data",
    features: { sort: { enabled: false } },
    columns: { 名前: { filter: {} }, 更新日: { filter: { type: "date" } } },
    collapse: { open: false },
  };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["名前", "値", "更新日"],
    rowCount: 10,
  });
  // 検証: kind を省いた列は kind を持たない
  expect(spec.filters[0]).not.toHaveProperty("kind");
  expect(spec).toMatchObject({
    kind: "data",
    features: ["pin", "filter", "resize"],
    filters: [{ column: 0 }, { column: 2, kind: "date" }],
    collapse: "closed",
    warnings: [],
  });
});

// 列の設定を記載した機能を付け、hidden・total を読み込む（正常系）
test("test_read_table_spec_when_features", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = {
    kind: "data",
    features: { count: {}, copy: {}, rowlink: {} },
    columns: {
      説明: { hidden: true },
      数量: { total: [{ calc: "sum" }] },
      名前: { total: [{ calc: "count" }] },
    },
  };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["名前", "説明", "数量"],
    rowCount: 10,
  });
  // 検証
  expect(spec.features).toEqual([
    "sort",
    "pin",
    "filter",
    "resize",
    "count",
    "columns",
    "total",
    "copy",
    "rowlink",
  ]);
  expect(spec.hide).toEqual([1]);
  expect(spec.totals).toEqual([
    { column: 2, calc: "sum" },
    { column: 0, calc: "count" },
  ]);
  expect(spec.warnings).toEqual([]);
});

// pinned・width・format を列の位置として解釈する（正常系）
test("test_read_table_spec_when_columns", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = {
    kind: "data",
    columns: {
      物理名: { pinned: true },
      No: { pinned: false },
      説明: { width: { mode: "nowrap", max: 30 } },
      必須: { format: { type: "check" } },
      既定: { format: { type: "check" } },
    },
  };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["No", "物理名", "説明", "必須", "既定"],
    rowCount: 10,
  });
  // 検証
  expect(spec.pin).toEqual([1]);
  expect(spec.unpinned).toEqual([0]);
  expect(spec.widths).toEqual([{ column: 2, mode: "nowrap", max: 30 }]);
  expect(spec.check).toEqual([3, 4]);
  expect(spec.warnings).toEqual([]);
});

// 見出しと前の行に重ならない ID を作る（正常系）
test("test_row_id_of", async () => {
  // 準備
  const { rowIdOf } = await loadTables();
  const taken = new Set(["みかん", "みかん-1"]);
  // 実行
  const ids = ["りんご", "みかん", "みかん"].map((text) =>
    rowIdOf({ text, taken }),
  );
  // 検証
  expect(ids).toEqual(["りんご", "みかん-2", "みかん-3"]);
});

// 文字から ID が作れないときは row を元にする（正常系）
test("test_row_id_of_when_empty", async () => {
  // 準備
  const { rowIdOf } = await loadTables();
  const taken = new Set<string>();
  // 実行
  const ids = ["!!!", ""].map((text) => rowIdOf({ text, taken }));
  // 検証
  expect(ids).toEqual(["row", "row-1"]);
});

// 表のマーカーの表を指定どおりに囲み、囲まない表を default にする（正常系）
test("test_decorate_tables", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {}}}, "collapse": {"open": false}} -->',
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "",
    "<!-- /table -->",
    "",
    "| 列 |",
    "| --- |",
    "| x |",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).toContain(
    'data-kind="data" data-features="sort pin filter resize" data-filter="0:select"',
  );
  expect(html).toContain('<details class="mdmark-table-details">');
  expect(html).toContain('data-kind="default" data-features="sort pin resize"');
});

// 閉じのマーカーが無いときは文書の終わりまでの表に当て、警告を差し込む（正常系）
test("test_decorate_tables_when_range_not_closed", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data"} -->',
    "",
    "| 列 |",
    "| --- |",
    "| x |",
    "",
    "| 別の列 |",
    "| --- |",
    "| y |",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(matches({ text: html, pattern: /data-kind="data"/g })).toHaveLength(2);
  expect(html).toContain("mdmark-syntax-warning");
  expect(html).toContain("&lt;!-- /table --&gt;");
});

// 5 つの機能と hidden・total を属性にコピーし、行に ID とリンクを付ける（正常系）
test("test_decorate_tables_when_features", () => {
  // 準備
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
  const { html } = renderDoc({ markdown });
  // 検証: 囲みの属性
  expect(html).toContain(
    'data-features="sort pin filter resize count columns total copy rowlink"',
  );
  expect(html).toContain('data-hide="1"');
  expect(html).toContain('data-total="2:sum"');
  // 検証: 行の ID（見出しの ID `みかん` と重ならない）
  const rowIds = findTags({ html, needle: "<tr" })
    .map((tag) => /\sid="([^"]*)"/.exec(tag)?.[1])
    .filter((id) => id !== undefined);
  expect(rowIds).toEqual(["りんご", "みかん-1", "みかん-2"]);
  // 検証: 先頭のセルの行へのリンク
  const hrefs = findTags({ html, needle: "mdmark-row-anchor" }).map(
    (tag) => /\shref="([^"]*)"/.exec(tag)?.[1],
  );
  expect(hrefs).toEqual(["#りんご", "#みかん-1", "#みかん-2"]);
});

// 集計する列の数として読み込めないセルを、列と計算ごとの警告にして表の上に差し込む（異常系）
test("test_decorate_tables_when_total_unreadable", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"数量": {"total": [{"calc": "sum"}, {"calc": "avg"}, {"calc": "count"}]}}} -->',
    "",
    "| 名前 | 数量 |",
    "| --- | --- |",
    "| a | 12 |",
    "| b | 約3 |",
    "| c |  |",
    "| d | - |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: 警告は合計と平均の 2 つで、どちらも表の前にある
  expect(
    matches({ text: html, pattern: /<div class="mdmark-syntax-warning"/g }),
  ).toHaveLength(2);
  const table = html.indexOf('<div class="mdmark-table"');
  expect(table).toBeGreaterThan(0);
  expect(html.lastIndexOf("mdmark-syntax-warning")).toBeLessThan(table);
  // 検証: 読み込めない値は行内のコードで並び、計算の名前を記載する
  const message = (calc: string): string =>
    `「数量」の列に数として読み込めない値 <code>約3</code>・<code>-</code> があるため、${calc}を出していません。数を記載するか、セルを空にしてください。`;
  expect(html).toContain(message("合計"));
  expect(html).toContain(message("平均"));
  // 検証: count の警告は無い
  expect(html).not.toContain("件数を出していません");
});

// 数として読み込めないセルが無ければ警告を差し込まない（正常系）
test("test_decorate_tables_when_total_readable", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"数量": {"total": [{"calc": "sum"}, {"calc": "avg"}]}}} -->',
    "",
    "| 名前 | 数量 |",
    "| --- | --- |",
    "| a | 1,000 |",
    "| b |  |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).not.toContain("mdmark-syntax-warning");
});

// table がオフなら今の表のままにする（正常系）
test("test_decorate_tables_when_feature_off", () => {
  // 準備
  const markdown = "## 変数\n\n| 列 |\n| --- |\n| x |\n";
  // 実行
  const { html } = renderDoc({ markdown, features: { table: false } });
  // 検証
  expect(html).toMatch(/<table tabindex="0" aria-label="[^"]*">/);
  expect(html).not.toContain("mdmark-table");
});

// 折り畳みの見出しを collapse.title か本文の行の数にする（正常系）
test("test_decorate_tables_when_collapse_title", () => {
  // 準備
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
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">表（3 行）</span></p><details class="mdmark-table-details"><summary aria-label="表（3 行）"></summary><div class="mdmark-fold-body">',
  );
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">リリースの一覧</span></p><details class="mdmark-table-details" open><summary aria-label="リリースの一覧"></summary><div class="mdmark-fold-body">',
  );
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 行の詳細の中に表を配置しても、親の表の行を全て親の表の囲みに残し、列名・行の数・行へのリンク・集計を親の表の行だけで付ける（正常系）
test("test_decorate_tables_when_row_detail_has_table", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "features": {"rowlink": {}}, "columns": {"数量": {"total": [{"calc": "sum"}]}}, "collapse": {"open": false}} -->',
    "",
    "| 名前 | 数量 |",
    "| --- | --- |",
    "| Todo | 1 |",
    "| Done | 2 |",
    "",
    "<!-- /table -->",
    "",
    '<!-- row-detail: {"at": 1} -->',
    "",
    "| 引数 | 値 |",
    "| --- | --- |",
    "| status | todo |",
    "",
    "<!-- /row-detail -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: 親の囲みの外に行が出ない
  const parent = outerHtml({ html, needle: 'data-kind="data"' });
  expect(html.slice(html.indexOf(parent) + parent.length)).not.toContain("<tr");
  // 検証: 親の行のセルの列名が親の表の見出しになり、行の数と行へのリンクが親の行だけになる
  const parentTable = outerHtml({ html: parent, needle: "<table " });
  expect(parentTable).toContain('<td data-label="数量">2</td>');
  expect(
    matches({ text: parentTable, pattern: /data-label="名前"/g }),
  ).toHaveLength(2);
  expect(
    matches({ text: parentTable, pattern: /data-label="数量"/g }),
  ).toHaveLength(2);
  expect(parent).toContain(
    '<p class="mdmark-fold-title"><span class="mdmark-label-text">表（2 行）</span></p>',
  );
  expect(findTags({ html: parentTable, needle: 'id="todo"' })).toHaveLength(1);
  expect(findTags({ html: parentTable, needle: 'id="done"' })).toHaveLength(1);
  // 検証: 詳細の行の中の表は既定の種類の囲みに入り、中の表の見出しで列名を付け、行のリンクを持たない
  const nested = outerHtml({
    html: parentTable,
    needle: 'data-kind="default"',
  });
  expect(matches({ text: nested, pattern: /data-label="引数"/g })).toHaveLength(
    1,
  );
  expect(matches({ text: nested, pattern: /data-label="値"/g })).toHaveLength(
    1,
  );
  expect(
    findTags({ html: nested, needle: "<tr" }).filter((tag) =>
      tag.includes(" id="),
    ),
  ).toEqual([]);
  // 検証: 数として読み込めない値の警告が無い
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 表のマーカーの外の表でも、行の詳細の中の表の後ろの親の行を親の表の囲みに残す（正常系）
test("test_decorate_tables_when_row_detail_has_table_without_mark", () => {
  // 準備
  const markdown = [
    "| 名前 | 説明 |",
    "| --- | --- |",
    "| Todo | a |",
    "| Done | b |",
    "",
    '<!-- row-detail: {"at": 1} -->',
    "",
    "| 引数 | 値 |",
    "| --- | --- |",
    "| status | todo |",
    "",
    "<!-- /row-detail -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: 親の表が既定の種類の囲みに入り、Done の行が親の表の中にある
  const parent = outerHtml({ html, needle: 'data-kind="default"' });
  expect(html.slice(html.indexOf(parent) + parent.length)).not.toContain("<tr");
  const parentTable = outerHtml({ html: parent, needle: "<table " });
  expect(parentTable).toContain('<td data-label="説明">b</td>');
  expect(
    matches({ text: parentTable, pattern: /data-label="名前"/g }),
  ).toHaveLength(2);
  expect(
    matches({ text: parentTable, pattern: /data-label="説明"/g }),
  ).toHaveLength(2);
});

// 行の詳細の中の表には、その表を囲む表のマーカーだけを当て、外の表のマーカーの指定を適用しない（正常系）
test("test_decorate_tables_when_row_detail_has_marked_table", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {}}}} -->',
    "",
    "| 名前 | 説明 |",
    "| --- | --- |",
    "| Todo | a |",
    "| Done | b |",
    "",
    "<!-- /table -->",
    "",
    '<!-- row-detail: {"at": 1} -->',
    "",
    '<!-- table: {"kind": "plain"} -->',
    "",
    "| 引数 | 値 |",
    "| --- | --- |",
    "| status | todo |",
    "",
    "<!-- /table -->",
    "",
    "<!-- /row-detail -->",
    "",
    '<!-- row-detail: {"at": 2} -->',
    "",
    "| 引数 | 値 |",
    "| --- | --- |",
    "| mode | fast |",
    "",
    "<!-- /row-detail -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: 親の表は外の表のマーカー、1 つ目の中の表は中のマーカー、2 つ目の中の表は既定の種類になる
  const wrappers = findTags({ html, needle: 'class="mdmark-table"' });
  expect(wrappers).toHaveLength(3);
  expect(wrappers[0]).toContain('data-kind="data"');
  expect(wrappers[0]).toContain('data-filter="0:select"');
  expect(wrappers[1]).toContain('data-kind="plain"');
  expect(wrappers[2]).toContain('data-kind="default"');
  expect(wrappers[2]).not.toContain("data-filter");
  // 検証: 記載の警告が無く、表のマーカーのコメントが出力に残らない
  expect(html).not.toContain("mdmark-syntax-warning");
  expect(html).not.toContain("<!-- table");
  expect(html).not.toContain("<!-- /table");
});

// 列の強調と行の色を属性にする（正常系）
test("test_decorate_tables_when_colors", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"金額": {"highlight": {}}}, "rows": {"colors": [{"column": "状態", "value": "完了", "color": "green"}, {"at": 2, "color": "red"}]}} -->',
    "",
    "| 名前 | 状態 | 金額 |",
    "| --- | --- | --- |",
    "| a | 完了 | 100 |",
    "| b | 保留 | 200 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: 金額の列の見出しと 2 つのセル
  const highlighted = findTags({ html, needle: "mdmark-col-highlight" });
  expect(highlighted.filter((tag) => tag.startsWith("<th"))).toHaveLength(1);
  expect(highlighted.filter((tag) => tag.startsWith("<td"))).toHaveLength(2);
  for (const tag of highlighted) {
    expect(tag).toContain('data-color="blue"');
  }
  // 検証: 本文の行の色
  const rows = matches({
    text: html,
    pattern: /<tr\b[^>]*data-color="[a-z]+"[^>]*>/g,
  });
  expect(rows.map((row) => /data-color="([a-z]+)"/.exec(row)?.[1])).toEqual([
    "green",
    "red",
  ]);
  expect(html).not.toContain("mdmark-syntax-warning");
});

// pinned・format を属性にコピーし、折り返さない列と真偽値の列のセルに class を付け、真偽値を ✓ と空欄にする（正常系）
test("test_decorate_tables_when_columns_specified", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"物理名": {"pinned": true}, "説明": {"width": {"mode": "nowrap"}}, "必須": {"format": {"type": "check"}}}} -->',
    "",
    "| No | 物理名 | 説明 | 必須 |",
    "| --- | --- | --- | --- |",
    "| 1 | id | 行の ID | true |",
    "| 2 | name | 表示する名前 | false |",
    "| 3 | note | 備考 | 未定 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: 囲みの属性
  const wrapper = findTags({ html, needle: 'class="mdmark-table"' })[0] ?? "";
  expect(wrapper).toContain('data-pin="1"');
  expect(wrapper).toContain('data-check="3"');
  // 検証: 広く取る列と真偽値の列の class
  const wide = findTags({ html, needle: "mdmark-wide" });
  expect(wide.filter((tag) => tag.startsWith("<th"))).toHaveLength(1);
  expect(wide.filter((tag) => tag.startsWith("<td"))).toHaveLength(3);
  const centered = findTags({ html, needle: "mdmark-align-center" });
  expect(centered.filter((tag) => tag.startsWith("<th"))).toHaveLength(1);
  expect(centered.filter((tag) => tag.startsWith("<td"))).toHaveLength(3);
  // 検証: 真偽値のセル
  const checkCells = matches({
    text: html,
    pattern: /<td\b[^>]*mdmark-align-center[^>]*>[\s\S]*?<\/td>/g,
  });
  expect(checkCells).toHaveLength(3);
  const [yes = "", no = "", other = ""] = checkCells;
  expect(yes).toContain('data-value="true"');
  expect(yes).toContain('class="mdmark-check"');
  expect(no).toContain('data-value="false"');
  expect(no).toContain('class="mdmark-visually-hidden"');
  expect(no).not.toContain("mdmark-check");
  expect(plainText(no)).toBe("いいえ");
  expect(other).not.toContain("data-value");
  expect(plainText(other)).toBe("未定");
  expect(html).not.toContain("mdmark-syntax-warning");
});

/** 全角の文字を指定した数だけ並べる */
const wide = (count: number): string => "あ".repeat(count);

// 長文の列と列の幅の範囲を囲みに写し、種類を省いた絞り込みを長文の列なら text にする（正常系）
test("test_decorate_tables_when_long_columns", () => {
  // 準備: インターフェース定義『文書をHTML文字列にする』の「正常系（長文の列と列の幅の範囲）」の文書
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {}}, "説明": {"filter": {}, "width": {"min": 20, "max": 30}}, "備考": {"filter": {"type": "select"}, "width": {"max": 12}}}} -->',
    "",
    "| 名前 | 説明 | 手順 | 備考 |",
    "| --- | --- | --- | --- |",
    `| ${wide(6)} | ${wide(120)} | ${wide(10)}<br>${wide(10)}<br>${wide(10)} | ${wide(80)} |`,
    `| ${wide(4)} | ${wide(100)} | ${wide(8)} | ${wide(60)} |`,
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const wrapper = findTags({ html, needle: 'class="mdmark-table"' })[0] ?? "";
  expect(wrapper).toContain('data-long="1 3"');
  expect(wrapper).toContain('data-width="1:20-30 3:-12"');
  expect(wrapper).toContain('data-filter="0:select 1:text 3:select"');
  expect(html).not.toContain("mdmark-syntax-warning");
});

// width.mode が nowrap の長文の列も data-long に入れ、種類を省いた絞り込みを text にする（正常系）
test("test_decorate_tables_when_nowrap_long_column", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"説明": {"width": {"mode": "nowrap"}, "filter": {}}}} -->',
    "",
    "| 名前 | 説明 |",
    "| --- | --- |",
    `| ${wide(4)} | ${wide(120)} |`,
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const wrapper = findTags({ html, needle: 'class="mdmark-table"' })[0] ?? "";
  expect(wrapper).toContain('data-long="1"');
  expect(wrapper).toContain('data-filter="1:text"');
  const wideTags = findTags({ html, needle: "mdmark-wide" });
  expect(wideTags.filter((tag) => tag.startsWith("<th"))).toHaveLength(1);
  expect(wideTags.filter((tag) => tag.startsWith("<td"))).toHaveLength(1);
});

// <br> で行を分け、行内のコードとバッジだけのセルを短い値にする（正常系）
test("test_column_lines_of", async () => {
  // 準備
  const { columnLinesOf } = await loadTables();
  const tokens = new MarkdownIt({ html: true }).parse(
    [
      "| 手順 | 状態 | コード | 説明 |",
      "| --- | --- | --- | --- |",
      "| 測る<br>分ける | `badge:対応中` | `npm run build` | 描画を速くする |",
      "",
    ].join("\n"),
    {},
  );
  const tableOpen = tokens.findIndex((token) => token.type === "table_open");
  // 実行
  const columns = columnLinesOf({ tokens, tableOpen });
  // 検証
  expect(columns.map((column) => column.head)).toEqual([
    ["手順"],
    ["状態"],
    ["コード"],
    ["説明"],
  ]);
  expect(columns.map((column) => column.cells[0])).toEqual([
    { lines: ["測る", "分ける"], compact: false },
    { lines: ["対応中"], compact: true },
    { lines: ["npm run build"], compact: true },
    { lines: ["描画を速くする"], compact: false },
  ]);
});

// 列の強調と、値と位置の行の色を読み込む（正常系）
test("test_read_table_colors", async () => {
  // 準備
  const { readTableColors } = await loadTables();
  const options = {
    columns: { 金額: { highlight: {} } },
    rows: {
      colors: [
        { column: "状態", value: "完了", color: "green" },
        { column: "状態", value: "保留", color: "yellow" },
        { at: 3, color: "red" },
      ],
    },
  };
  const cells = [
    ["a", "完了", "1"],
    ["b", "保留", "2"],
    ["c", "未着手", "3"],
  ];
  // 実行
  const colors = readTableColors({
    options,
    headers: ["名前", "状態", "金額"],
    cells,
  });
  // 検証
  expect(colors.highlight).toEqual([{ column: 2, color: "blue" }]);
  expect(colors.rows).toEqual(["green", "yellow", "red"]);
  expect(colors.warnings).toEqual([]);
});

// 複数が該当する行は後ろの要素の色にし、範囲を読み込む（正常系）
test("test_read_table_colors_when_overlap", async () => {
  // 準備
  const { readTableColors } = await loadTables();
  const options = {
    columns: {
      名前: { highlight: { color: "red" } },
      金額: { highlight: {} },
    },
    rows: {
      colors: [
        { column: "状態", value: "完了", color: "green" },
        { at: { from: 1, to: 2 }, color: "gray" },
      ],
    },
  };
  const cells = [
    ["a", "完了", "1"],
    ["b", "完了", "2"],
    ["c", "完了", "3"],
  ];
  // 実行
  const colors = readTableColors({
    options,
    headers: ["名前", "状態", "金額"],
    cells,
  });
  // 検証
  expect(colors.highlight).toEqual([
    { column: 0, color: "red" },
    { column: 2, color: "blue" },
  ]);
  expect(colors.rows).toEqual(["gray", "gray", "green"]);
});

// 表に照らせない指定を警告にし、片方だけの要素を当てない（異常系）
test("test_read_table_colors_when_unreadable", async () => {
  // 準備
  const { readTableColors } = await loadTables();
  const options = {
    columns: { 無い列: { highlight: {} } },
    rows: {
      colors: [
        { column: "状態", color: "green" },
        { at: 9, color: "red" },
      ],
    },
  };
  const cells = [
    ["a", "完了"],
    ["b", "保留"],
  ];
  // 実行
  const colors = readTableColors({ options, headers: ["名前", "状態"], cells });
  // 検証
  expect(colors.highlight).toEqual([]);
  expect(colors.rows).toEqual([null, null]);
  expect(colors.warnings.map((warning) => warning.label)).toEqual([
    "無い列",
    "9",
  ]);
});

// 多段の見出し・行見出し・結合したセルにし、マーカーの外の表は結合しない（正常系）
test("test_decorate_tables_when_cells_merged", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "header": {"rows": 2, "columns": 1}} -->',
    "",
    "| 地域 | 上期 | << | 下期 |",
    "| --- | --- | --- | --- |",
    "| 地域 | 売上 | 件数 | 売上 |",
    "| A | 1 | 2 | 3 |",
    "| ^^ | 4 | 5 | 6 |",
    "| ^^ | 7 | 8 | 9 |",
    "",
    "<!-- /table -->",
    "",
    "| 列 | 値 |",
    "| --- | --- |",
    "| ^^ | << |",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const marked = outerHtml({ html, needle: 'data-kind="data"' });
  const thead = marked.slice(
    marked.indexOf("<thead"),
    marked.indexOf("</thead>"),
  );
  expect(matches({ text: thead, pattern: /<tr/g })).toHaveLength(2);
  const firstRow = thead.slice(0, thead.indexOf("</tr>"));
  const headCells = findTags({ html: firstRow, needle: "<th" }).filter(
    (tag) => !tag.startsWith("<thead"),
  );
  expect(headCells[1]).toContain('colspan="2"');
  expect(headCells[1]).toContain('scope="colgroup"');
  expect(firstRow).not.toContain("&lt;&lt;");
  const tbody = marked.slice(marked.indexOf("<tbody"));
  const rowHeads = findTags({ html: tbody, needle: '<th scope="row"' });
  expect(rowHeads).toHaveLength(3);
  expect(rowHeads[0]).toContain('rowspan="3"');
  for (const cell of rowHeads.slice(1)) {
    expect(cell).toContain('data-merge="up"');
    expect(cell).toContain("hidden");
  }
  expect(
    matches({ text: tbody, pattern: /<th[^>]*data-merge="up"[^>]*>A<\/th>/g }),
  ).toHaveLength(2);
  expect(marked).toContain('data-merge-columns="0"');
  const plain = html.slice(html.lastIndexOf("<table"));
  expect(plain).toContain("^^");
  expect(plain).toContain("&lt;&lt;");
  expect(plain).not.toContain("data-merge");
  expect(plain).not.toContain("rowspan");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 表に収まらない header.rows と結合する相手の無いセルを 1 つの警告にまとめ、文字のまま出す（異常系）
test("test_decorate_tables_when_merge_invalid", () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data", "header": {"rows": 5}} -->',
    "",
    "| << | 値 |",
    "| --- | --- |",
    "| a | ^^ |",
    "| b | 2 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const warnings = findTags({ html, needle: 'class="mdmark-syntax-warning"' });
  expect(warnings).toHaveLength(1);
  const warning = html.slice(
    html.indexOf("mdmark-syntax-warning"),
    html.indexOf("<table"),
  );
  expect(warning).toContain("header.rows");
  expect(warning).toContain("^^");
  expect(warning).toContain("&lt;&lt;");
  const table = html.slice(html.indexOf("<table"));
  const thead = table.slice(table.indexOf("<thead"), table.indexOf("</thead>"));
  expect(matches({ text: thead, pattern: /<tr/g })).toHaveLength(1);
  expect(table).toContain("^^");
  expect(table).toContain("&lt;&lt;");
  expect(table).not.toContain("rowspan");
  expect(table).not.toContain("colspan");
  expect(table).not.toContain("data-merge=");
  expect(html).toContain('data-features="sort pin filter resize"');
});

// 表に無い列名を警告にして適用しない（異常系）
test("test_read_table_spec_when_unknown_column", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = {
    kind: "data",
    columns: { 無い列: { filter: {} }, 名前: { pinned: true } },
  };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["名前", "値"],
    rowCount: 10,
  });
  // 検証
  expect(spec.filters).toEqual([]);
  expect(spec.pin).toEqual([0]);
  expect(spec.warnings).toHaveLength(1);
  const text = JSON.stringify(spec.warnings[0]);
  expect(text).toContain("無い列");
  expect(text).toContain("名前");
  expect(text).toContain("値");
});

// enabled を false にした機能の列の設定を適用しない（正常系）
test("test_read_table_spec_when_feature_disabled", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = {
    kind: "data",
    features: { total: { enabled: false } },
    columns: { 数量: { total: [{ calc: "sum" }] } },
  };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["名前", "数量"],
    rowCount: 10,
  });
  // 検証
  expect(spec.features).not.toContain("total");
  expect(spec.totals).toEqual([]);
  expect(spec.warnings).toEqual([]);
});

// 先頭の列の hidden を警告にして適用しない（異常系）
test("test_read_table_spec_when_first_column_hidden", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = { kind: "data", columns: { 名前: { hidden: true } } };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["名前", "数量"],
    rowCount: 10,
  });
  // 検証
  expect(spec.hide).toEqual([]);
  expect(spec.warnings).toHaveLength(1);
  expect(JSON.stringify(spec.warnings[0])).toContain("名前");
});

// 見出しの行の数と行見出しの列の数を読み取る（正常系）
test("test_read_table_spec_when_header", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = { kind: "data", header: { rows: 2, columns: 1 } };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["A", "B", "C", "D"],
    rowCount: 5,
  });
  // 検証
  expect(spec.headRows).toBe(2);
  expect(spec.rowHeader).toBe(1);
  expect(spec.warnings).toEqual([]);
});

// 表に収まらない数を既定にして警告にする（異常系）
test("test_read_table_spec_when_header_too_large", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = { kind: "data", header: { rows: 5, columns: 3 } };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["A", "B", "C"],
    rowCount: 3,
  });
  // 検証
  expect(spec.headRows).toBe(1);
  expect(spec.rowHeader).toBe(0);
  const texts = spec.warnings.map((warning) => JSON.stringify(warning));
  expect(texts).toHaveLength(2);
  expect(texts[0]).toContain("header.rows");
  expect(texts[0]).toContain("3");
  expect(texts[1]).toContain("header.columns");
  expect(texts[1]).toContain("3");
});

// tree の列を読み込み、sort を除く（正常系）
test("test_read_table_spec_when_tree", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = {
    kind: "data",
    tree: {
      key: { column: "キー" },
      type: { column: "型" },
      example: { heading: "YAML" },
    },
  };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["キー", "型", "説明"],
    rowCount: 10,
  });
  // 検証
  expect(spec.tree).toBe(0);
  expect(spec.treeType).toBe(1);
  expect(spec.example).toBe("YAML");
  expect(spec.features).not.toContain("sort");
});

// 列ごとの並べ替えの指定を読み込み、true は sort の機能を加える（正常系）
test("test_read_table_spec_when_column_sort", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const plain = {
    kind: "plain",
    columns: { 名前: { sort: true }, 説明: { sort: false } },
  };
  const disabled = {
    kind: "data",
    features: { sort: { enabled: false } },
    columns: { 名前: { sort: true } },
  };
  // 実行
  const first = readTableSpec({
    options: plain,
    headers: ["名前", "説明"],
    rowCount: 10,
  });
  const second = readTableSpec({
    options: disabled,
    headers: ["名前", "説明"],
    rowCount: 10,
  });
  // 検証
  expect(first.features).toContain("sort");
  expect(first.sorts).toEqual([
    { column: 0, sort: true },
    { column: 1, sort: false },
  ]);
  expect(second.features).not.toContain("sort");
  expect(second.sorts).toEqual([]);
});

// 並べ替えを付けない列を囲みの data-no-sort に写す（正常系）
test("test_decorate_tables_when_no_sort", () => {
  // 準備: インターフェース定義『文書をHTML文字列にする』の「正常系（長文の列と並べ替えの指定）」の文書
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
  const { html } = renderDoc({ markdown });
  // 検証
  const wrappers = findTags({ html, needle: 'class="mdmark-table"' });
  expect(wrappers).toHaveLength(5);
  const [a, b, c, d, e] = wrappers.map((wrapper) => wrapper);
  expect(a).toContain('data-no-sort="2"');
  expect(b).toContain('data-no-sort="0"');
  expect(c).toMatch(/data-features="[^"]*\bsort\b/);
  expect(c).toContain('data-no-sort="2"');
  expect(d).toMatch(/data-features="[^"]*\bsort\b/);
  expect(d).toContain('data-no-sort="2"');
  expect(e).not.toMatch(/data-features="[^"]*\bsort\b/);
  expect(e).not.toContain("data-no-sort");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// ビューの表も、長文の列と columns.{列名}.sort が false の列を data-no-sort に写す（正常系）
test("test_decorate_tables_when_view_long_column", () => {
  // 準備: インターフェース定義『文書をHTML文字列にする』の「正常系（ビューの表の長文の列と並べ替えの指定）」の文書
  const table = [
    "| タイトル | 状態 | 説明 |",
    "| --- | --- | --- |",
    `| ${wide(6)} | 未着手 | ${wide(40)} |`,
    `| ${wide(4)} | 完了 | ${wide(40)} |`,
    "",
  ].join("\n");
  const view = (options: unknown) =>
    `<!-- view: ${JSON.stringify(options)} -->\n\n${table}\n<!-- /view -->\n`;
  const markdown = [
    view({ board: { group: { column: "状態" } } }),
    view({
      board: { group: { column: "状態" } },
      columns: { 説明: { sort: true }, タイトル: { sort: false } },
    }),
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const [viewA = "", viewB = ""] = findTags({
    html,
    needle: 'class="mdmark-table"',
  });
  expect(viewA).toMatch(/data-features="[^"]*\bsort\b/);
  expect(viewA).toContain('data-long="2"');
  expect(viewA).toContain('data-no-sort="2"');
  expect(viewB).toContain('data-no-sort="0"');
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 列ごとの値の順の組を読み込み、sort の機能を持たない表では入れない（正常系）
test("test_read_table_spec_when_sort_order", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const data = {
    kind: "data",
    columns: { 状態: { sort_order: { 未着手: 1, 完了: 4 } } },
  };
  const plain = {
    kind: "plain",
    columns: { 状態: { sort_order: { 未着手: 1 } } },
  };
  // 実行
  const dataSpec = readTableSpec({
    options: data,
    headers: ["名前", "状態"],
    rowCount: 10,
  });
  const plainSpec = readTableSpec({
    options: plain,
    headers: ["名前", "状態"],
    rowCount: 10,
  });
  // 検証
  expect(dataSpec.sortOrders).toEqual([
    { column: 1, order: { 未着手: 1, 完了: 4 } },
  ]);
  expect(plainSpec.features).not.toContain("sort");
  expect(plainSpec.sortOrders).toEqual([]);
});

// 値ごとの並べ替えの順を data-sort-order に写し、読み込めない指定を記載の警告にする（正常系）
test("test_decorate_tables_when_sort_order", () => {
  // 準備: インターフェース定義『文書をHTML文字列にする』の「正常系（値ごとの並べ替えの順）」の表 A〜D の文書
  const body = [
    "| 名前 | 状態 |",
    "| --- | --- |",
    "| 設計 | 未着手 |",
    "| 実装 | 完了 |",
    "",
  ].join("\n");
  const table = (mark: string): string =>
    [`<!-- table: ${mark} -->`, "", body, "<!-- /table -->", ""].join("\n");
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
    '<!-- view: {"board": {"group": {"column": "状態"}}} -->',
    "",
    table(
      '{"kind": "data", "columns": {"状態": {"sort_order": {"未着手": 1, "完了": 4}}}}',
    ),
    "<!-- /view -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: 表 A だけが data-sort-order を持つ
  const wrappers = findTags({ html, needle: 'class="mdmark-table"' });
  expect(wrappers).toHaveLength(5);
  const [a = "", ...rest] = wrappers;
  const sortOrder = a.match(/data-sort-order="([^"]*)"/)?.[1] ?? "";
  expect(JSON.parse(sortOrder.replaceAll("&quot;", '"'))).toEqual({
    1: { 未着手: 1, 完了: 4 },
  });
  for (const wrapper of rest) {
    expect(wrapper).not.toContain("data-sort-order");
  }
  // 検証: 表 B・C の前にだけ記載の警告がある
  const segments = html.split('class="mdmark-table"');
  const warned = segments
    .slice(0, 5)
    .map(
      (segment) =>
        (segment.match(/class="mdmark-syntax-warning"/g) ?? []).length,
    );
  expect(warned).toEqual([0, 1, 1, 0, 0]);
  expect(
    matches({ text: plainText(html), pattern: /columns\.状態\.sort_order/g }),
  ).toHaveLength(2);
});

// 必須の列を除いた後に先頭になる列の hidden を警告にして適用しない（異常系）
test("test_read_table_spec_when_first_column_after_required_hidden", async () => {
  // 準備
  const { readTableSpec } = await loadTables();
  const options = {
    kind: "data",
    tree: { key: { column: "キー" }, required: { column: "必須" } },
    columns: { キー: { hidden: true }, 説明: { hidden: true } },
  };
  // 実行
  const spec = readTableSpec({
    options,
    headers: ["必須", "キー", "説明"],
    rowCount: 10,
  });
  // 検証
  expect(spec.hide).toEqual([2]);
  expect(spec.warnings).toHaveLength(1);
  const text = JSON.stringify(spec.warnings);
  expect(text).toContain("キー");
  expect(text).toContain("先頭の列");
});

/** 階層の表の列ごとのセルの文字（説明は、文字の多い列になる長さ） */
const TREE_CELLS = {
  キー: "features.table",
  必須: "✓",
  型: "bool",
  既定: "true",
  説明: "あ".repeat(60),
};

/** 列の順と必須の列の指定を変えた階層の表を描き、囲みの列の位置を持つ属性を返却する */
const treeColumnAttributes = ({
  order,
  required,
  columns,
}: {
  order: Array<keyof typeof TREE_CELLS>;
  required: boolean;
  columns?: Record<string, unknown>;
}): Record<string, string> => {
  const mark = {
    kind: "data",
    features: { total: {}, columns: {} },
    tree: {
      key: { column: "キー" },
      type: { column: "型" },
      ...(required ? { required: { column: "必須" } } : {}),
    },
    columns: columns ?? {
      既定: { filter: {}, pinned: true, format: { type: "check" } },
      説明: {
        hidden: true,
        total: [{ calc: "count" }],
        width: { min: 10, max: 30 },
        pinned: false,
      },
    },
  };
  const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const { html } = renderDoc({
    markdown: [
      `<!-- table: ${JSON.stringify(mark)} -->`,
      "",
      row(order),
      row(order.map(() => "---")),
      row(order.map((name) => TREE_CELLS[name])),
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  });
  const wrapper = findTags({ html, needle: 'class="mdmark-table"' })[0] ?? "";
  return Object.fromEntries(
    [...wrapper.matchAll(/ data-([a-z-]+)="([^"]*)"/g)].flatMap(
      ([, name = "", value = ""]) =>
        ["kind", "features", "source-line"].includes(name)
          ? []
          : [[name, value]],
    ),
  );
};

/** 既定の列が `middle`、説明の列が `last` の位置にあるときの属性 */
const attributesAt = ({ middle, last }: { middle: string; last: string }) => ({
  tree: "0",
  filter: `${middle}:select`,
  pin: middle,
  check: middle,
  unpin: last,
  hide: last,
  total: `${last}:count`,
  long: last,
  width: `${last}:10-30`,
});

// 必須の列より後ろの列の全ての設定（正常系）
test("test_decorate_tables_when_tree_required_before_columns", () => {
  // 準備・実行
  const attributes = treeColumnAttributes({
    order: ["キー", "必須", "型", "既定", "説明"],
    required: true,
  });
  // 検証
  expect(attributes).toEqual(attributesAt({ middle: "2", last: "3" }));
});

// 必須の列が先頭・最後にある表（正常系）
test("test_decorate_tables_when_tree_required_first_or_last", () => {
  // 準備・実行
  const first = treeColumnAttributes({
    order: ["必須", "キー", "型", "既定", "説明"],
    required: true,
  });
  const last = treeColumnAttributes({
    order: ["キー", "型", "既定", "説明", "必須"],
    required: true,
  });
  // 検証
  expect(first["tree"]).toBe("0");
  expect(first).toEqual(last);
});

// 必須の列自体への設定（正常系）
test("test_decorate_tables_when_required_column_has_settings", () => {
  // 準備・実行
  const attributes = treeColumnAttributes({
    order: ["キー", "必須", "型", "既定", "説明"],
    required: true,
    columns: {
      必須: {
        filter: {},
        pinned: true,
        hidden: true,
        total: [{ calc: "count" }],
      },
    },
  });
  // 検証: 残るのは、キーの列の位置と文字の多い列の位置のみ
  expect(
    Object.fromEntries(
      Object.entries(attributes).filter(([, value]) => value !== ""),
    ),
  ).toEqual({ tree: "0", long: "3" });
});

// tree.required の無い表（正常系）
test("test_decorate_tables_when_tree_without_required", () => {
  // 準備・実行
  const attributes = treeColumnAttributes({
    order: ["キー", "必須", "型", "既定", "説明"],
    required: false,
  });
  // 検証
  expect(attributes).toEqual(attributesAt({ middle: "3", last: "4" }));
});
