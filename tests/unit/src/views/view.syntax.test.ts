import { expect, test } from "vitest";
import { textAt, valueAt } from "../../../value-at.ts";
import { findTag, findTags, outerHtml, plainText } from "../../helpers/html.ts";
import { renderDoc } from "../../helpers/render.ts";

/** タイトル・状態・担当の列と 3 行を持つ表 */
const TABLE = [
  "| タイトル | 状態 | 担当 |",
  "| --- | --- | --- |",
  "| 配色の変数を洗い出す | 未着手 | 佐藤 |",
  "| 余白の変数を決める | 進行中 | 鈴木 |",
  "| 印刷を修正する | 完了 | 佐藤 |",
  "",
].join("\n");

/** ビューのマーカーの設定を指定して、表をマーカーで囲んだ文書にする */
const viewMarkdown = (options: Record<string, unknown>): string => {
  return `<!-- view: ${JSON.stringify(options)} -->\n\n${TABLE}\n<!-- /view -->\n`;
};

/** 状態の列でボードに分ける設定 */
const BOARD = { group: { column: "状態" } };

/** `div.mdmark-view` の `data-view` を JSON として読み込む */
const readViewSpec = (html: string): unknown => {
  const tag = findTag({ html, needle: 'class="mdmark-view"' });
  const raw = /data-view="([^"]*)"/.exec(tag)?.[1] ?? "";
  return JSON.parse(
    raw
      .replaceAll("&quot;", '"')
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&"),
  );
};

// 範囲を囲みにし、表を data の種類にする（正常系）
test("test_build_views", () => {
  // 準備
  const markdown = viewMarkdown({
    board: { ...BOARD, values: { 完了: { icon: "archive" } } },
    columns: { 担当: { filter: {} } },
  });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(readViewSpec(html)).toEqual({
    group: 1,
    mode: "board",
    boardDisabled: "",
    icons: { 完了: "archive" },
  });
  const table = findTag({ html, needle: 'class="mdmark-table"' });
  expect(table).toContain('data-kind="data"');
  expect(table).toContain('data-filter="2:select"');
  expect(html).not.toContain("<!--");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 表に無い group の列を警告にし、表で描く（正常系）
test("test_build_views_when_group_missing", () => {
  // 準備
  const markdown = viewMarkdown({ board: { group: { column: "優先度" } } });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const warning = outerHtml({ html, needle: "mdmark-syntax-warning" });
  expect(plainText(warning)).toContain("の列 優先度 は表にありません");
  expect(html.indexOf("mdmark-syntax-warning")).toBeLessThan(
    html.indexOf('class="mdmark-view"'),
  );
  const spec: unknown = readViewSpec(html);
  const boardDisabled = textAt({ value: spec, path: ["boardDisabled"] });
  expect(valueAt({ value: spec, path: ["mode"] })).toBe("table");
  expect(boardDisabled).not.toBe("");
  expect(warning).toContain(`id="${boardDisabled}"`);
});

// 範囲に表が無いと警告を出して中身を残す（正常系）
test("test_build_views_when_no_table", () => {
  // 準備
  const markdown =
    '<!-- view: {"board": {"group": {"column": "状態"}}} -->\n\n範囲の段落\n\n<!-- /view -->\n';
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const warning = outerHtml({ html, needle: "mdmark-syntax-warning" });
  expect(plainText(warning)).toContain("の範囲に、項目にする表がありません");
  expect(html).toContain("<p>範囲の段落</p>");
  expect(html).not.toContain('class="mdmark-view"');
});

// 使用できないアイコンと列に無い値は当てずに警告にする（正常系）
test("test_build_views_when_unknown_icon", () => {
  // 準備
  const markdown = viewMarkdown({
    board: {
      ...BOARD,
      values: { 完了: { icon: "rocket" }, 保留: { icon: "inbox" } },
    },
  });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const text = plainText(html);
  expect(text).toContain("rocket");
  expect(text).toContain("保留");
  expect(text).toContain("未着手");
  expect(readViewSpec(html)).toMatchObject({ icons: {} });
});

// 知らないキーは警告にせずスキップする（正常系）
test("test_build_views_when_unknown_key", () => {
  // 準備
  const markdown = viewMarkdown({ board: BOARD, size: 2 });
  // 実行
  const { html, warnings } = renderDoc({ markdown });
  // 検証
  expect(html).not.toContain("mdmark-syntax-warning");
  expect(readViewSpec(html)).toMatchObject({ mode: "board" });
  expect(warnings.map((warning) => warning.kind)).toEqual(["unknown_mark_arg"]);
  expect(warnings[0]?.message).toContain("size");
});

// views がオフなら囲まずに表だけを描く（正常系）
test("test_build_views_when_disabled", () => {
  // 準備
  const markdown = `<!-- features: {"views": false} -->\n\n${viewMarkdown({ board: BOARD })}`;
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).not.toContain("mdmark-view");
  expect(findTag({ html, needle: 'class="mdmark-table"' })).not.toContain(
    'data-kind="data"',
  );
  expect(html).not.toContain("<!--");
  expect(plainText(html)).not.toContain("board");
});

// columns.{列名}.sort の列を表の指定の sorts に入れる（正常系）
test("test_build_views_when_sort_columns", () => {
  // 準備: タイトル・状態・説明（長文の列）の表
  const long = "画面の幅に合わせて列の幅を決め直す処理を追加する";
  const markdown = [
    `<!-- view: ${JSON.stringify({ board: BOARD, columns: { 説明: { sort: true }, タイトル: { sort: false }, 優先度: { sort: true } } })} -->`,
    "",
    "| タイトル | 状態 | 説明 |",
    "| --- | --- | --- |",
    `| 配色 | 未着手 | ${long} |`,
    `| 余白 | 進行中 | ${long} |`,
    "",
    "<!-- /view -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: sorts の true の列（説明）は並べ替えを付け、false の列（タイトル）は付けない。表に無い列（優先度）は filter を持たなくても警告にし、sorts に入れない
  expect(html.match(/mdmark-syntax-warning"/g) ?? []).toHaveLength(1);
  expect(plainText(html)).toContain("優先度");
  const table = findTag({ html, needle: 'class="mdmark-table"' });
  expect(table).toContain('data-no-sort="0"');
});

// columns.{列名}.sort_order の列を表の data-sort-order に入れ、読み込めない指定を警告にする（正常系）
test("test_build_views_when_sort_order", () => {
  // 準備: 名前・状態の表を、読み込める組と読み込めない組で囲んだ 2 つのビュー
  const body = [
    "| 名前 | 状態 |",
    "| --- | --- |",
    "| 設計 | 未着手 |",
    "| 実装 | 完了 |",
    "",
  ].join("\n");
  const view = (order: Record<string, unknown>): string =>
    [
      `<!-- view: ${JSON.stringify({ board: BOARD, columns: { 状態: { sort_order: order } } })} -->`,
      "",
      body,
      "<!-- /view -->",
      "",
    ].join("\n");
  const markdown = [
    view({ 未着手: 1, 完了: 4 }),
    view({ 未着手: 1, 完了: "4" }),
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証: 1 つ目の表だけが data-sort-order を持つ
  const [first = "", second = ""] = findTags({
    html,
    needle: 'class="mdmark-table"',
  });
  const sortOrder = first.match(/data-sort-order="([^"]*)"/)?.[1] ?? "";
  expect(JSON.parse(sortOrder.replaceAll("&quot;", '"'))).toEqual({
    1: { 未着手: 1, 完了: 4 },
  });
  expect(second).not.toContain("data-sort-order");
  // 検証: 2 つ目のビューの前にだけ記載の警告がある
  const [beforeFirst = "", beforeSecond = ""] = html.split(
    'class="mdmark-view"',
  );
  expect(beforeFirst).not.toContain("mdmark-syntax-warning");
  expect(beforeSecond).toContain("mdmark-syntax-warning");
  expect(plainText(html)).toContain("columns.状態.sort_order");
});
