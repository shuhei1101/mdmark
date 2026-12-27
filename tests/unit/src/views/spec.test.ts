import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type * as ViewSpecModule from "../../../../src/views/spec.ts";

/** ビューの引数の検査を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSpec = () => import("../../../../src/views/spec.ts");

/** タイトル・状態・担当の列と項目 */
const VALID = {
  columns: ["タイトル", "状態", "担当"],
  items: [{ タイトル: "配色の変数を洗い出す", 状態: "未着手", 担当: "佐藤" }],
};

beforeEach(() => {
  // Node には要素が無いため、`instanceof HTMLElement` で通る代役を配置する
  vi.stubGlobal("HTMLElement", function FakeElement() {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// 合う引数では投げない（正常系）
test("test_check_view_options", async () => {
  // 準備
  const checkViewOptions: typeof ViewSpecModule.checkViewOptions = (
    await loadSpec()
  ).checkViewOptions;
  const el = new HTMLElement();
  const opts = {
    ...VALID,
    group: "状態",
    default: "table",
    filter: { 担当: "select" },
    icons: { 完了: "archive" },
    sortOrder: { 状態: { 未着手: 1, 完了: 4 } },
  };
  // 実行・検証
  expect(() => {
    checkViewOptions({ el, ...opts });
  }).not.toThrow();
});

// 合わない引数ごとに名前を含めて投げる（異常系）
test("test_check_view_options_when_invalid", async () => {
  // 準備
  const checkViewOptions: typeof ViewSpecModule.checkViewOptions = (
    await loadSpec()
  ).checkViewOptions;
  const el = new HTMLElement();
  const cases: Array<{ opts: Record<string, unknown>; name: string }> = [
    { opts: { ...VALID, columns: [] }, name: "columns" },
    {
      opts: { ...VALID, columns: ["タイトル", "タイトル"] },
      name: "columns",
    },
    {
      opts: { ...VALID, items: [["配色", "未着手", "佐藤"]] },
      name: "items",
    },
    { opts: { ...VALID, group: "優先度" }, name: "group" },
    { opts: { ...VALID, filter: { 優先度: "select" } }, name: "filter" },
    { opts: { ...VALID, filter: { 担当: "range" } }, name: "filter" },
    { opts: { ...VALID, default: "board" }, name: "default" },
    {
      opts: { ...VALID, group: "状態", icons: { 完了: "rocket" } },
      name: "icons",
    },
    {
      opts: { ...VALID, sortOrder: { 状態: { 未着手: 1, 完了: "4" } } },
      name: "sortOrder",
    },
    { opts: { ...VALID, sortOrder: { 状態: [1, 2] } }, name: "sortOrder" },
    {
      opts: { ...VALID, sortOrder: { 優先度: { 高: 1 } } },
      name: "sortOrder",
    },
  ];
  // 実行・検証
  for (const { opts, name } of cases) {
    const options = { el, ...opts };
    expect(() => {
      checkViewOptions(options);
    }).toThrow(TypeError);
    expect(() => {
      checkViewOptions(options);
    }).toThrow(name);
  }
});

/** ビューのカスタム要素だけの指定を全て省いた値 */
const NO_ELEMENT_OPTIONS = {
  order: undefined,
  columnEmptyText: undefined,
  boardColumns: undefined,
  viewSwitch: undefined,
  filterDrawer: undefined,
  stackMaxWidth: undefined,
  dragScroll: undefined,
  fill: undefined,
  scrollPosition: undefined,
};

// 正しい指定と省いた指定は誤りを返却しない（正常系）
test("test_check_view_element_options", async () => {
  // 準備
  const { checkViewElementOptions } = await loadSpec();
  const cases = [
    NO_ELEMENT_OPTIONS,
    {
      ...NO_ELEMENT_OPTIONS,
      order: ["未着手", "進行中", "完了"],
      columnEmptyText: { 進行中: "この工程の項目はありません。" },
    },
    {
      ...NO_ELEMENT_OPTIONS,
      viewSwitch: false,
      filterDrawer: false,
      stackMaxWidth: 767,
    },
    { ...NO_ELEMENT_OPTIONS, dragScroll: true },
    { ...NO_ELEMENT_OPTIONS, fill: true },
    { ...NO_ELEMENT_OPTIONS, fill: false },
  ];
  // 実行・検証
  for (const opts of cases) {
    expect(checkViewElementOptions(opts)).toBeUndefined();
  }
});

// 誤りの指定の名前を返却する（異常系）
test("test_check_view_element_options_when_invalid", async () => {
  // 準備
  const { checkViewElementOptions } = await loadSpec();
  const cases: Array<{ opts: Record<string, unknown>; name: string }> = [
    { opts: { order: ["未着手", 1] }, name: "order[1]" },
    { opts: { columnEmptyText: ["進行中"] }, name: "columnEmptyText" },
    { opts: { viewSwitch: "false" }, name: "viewSwitch" },
    { opts: { stackMaxWidth: 0 }, name: "stackMaxWidth" },
    { opts: { stackMaxWidth: 767.5 }, name: "stackMaxWidth" },
    { opts: { dragScroll: 1 }, name: "dragScroll" },
    { opts: { fill: "yes" }, name: "fill" },
  ];
  // 実行・検証
  for (const { opts, name } of cases) {
    const issue = checkViewElementOptions({ ...NO_ELEMENT_OPTIONS, ...opts });
    expect(issue?.name).toBe(name);
  }
});

// スクロール位置の扱いの指定の誤りを返却する（異常系）
test("test_check_view_element_options_when_scroll_position", async () => {
  // 準備
  const { checkViewElementOptions } = await loadSpec();
  const values = [{ resetKey: "a" }, "top", { key: "a" }, { resetKey: 1 }];
  // 実行
  const names = values.map(
    (scrollPosition) =>
      checkViewElementOptions({ ...NO_ELEMENT_OPTIONS, scrollPosition })?.name,
  );
  // 検証
  expect(names).toEqual([
    undefined,
    "scrollPosition",
    "scrollPosition.key",
    "scrollPosition.resetKey",
  ]);
});

// 正しい列ごとの指定と、値が undefined の指定は誤りを返却しない（正常系）
test("test_check_view_element_options_when_board_columns", async () => {
  // 準備
  const { checkViewElementOptions } = await loadSpec();
  const cases = [
    {},
    {
      未着手: { count: 0, footer: new HTMLElement() },
      完了: { count: 1234, footer: new HTMLElement() },
    },
    { 未着手: undefined },
    { 未着手: { count: undefined, footer: undefined } },
  ];
  // 実行・検証
  for (const boardColumns of cases) {
    expect(
      checkViewElementOptions({ ...NO_ELEMENT_OPTIONS, boardColumns }),
    ).toBeUndefined();
  }
});

// 列ごとの指定の誤りの場所を、列の値とキーで返却する（異常系）
test("test_check_view_element_options_when_board_columns_invalid", async () => {
  // 準備
  const { checkViewElementOptions } = await loadSpec();
  const shared = new HTMLElement();
  const cases: Array<{ boardColumns: unknown; name: string }> = [
    { boardColumns: [{ count: 1 }], name: "boardColumns" },
    { boardColumns: { 未着手: 5 }, name: "boardColumns.未着手" },
    {
      boardColumns: { 未着手: { count: -1 } },
      name: "boardColumns.未着手.count",
    },
    {
      boardColumns: { 未着手: { count: 1.5 } },
      name: "boardColumns.未着手.count",
    },
    {
      boardColumns: { 未着手: { count: "3" } },
      name: "boardColumns.未着手.count",
    },
    {
      boardColumns: { 未着手: { footer: "文字" } },
      name: "boardColumns.未着手.footer",
    },
    {
      boardColumns: { 未着手: { footer: {} } },
      name: "boardColumns.未着手.footer",
    },
    {
      boardColumns: { 未着手: { counts: 3 } },
      name: "boardColumns.未着手.counts",
    },
    {
      boardColumns: { 未着手: { footer: shared }, 完了: { footer: shared } },
      name: "boardColumns.完了.footer",
    },
  ];
  // 実行・検証
  for (const { boardColumns, name } of cases) {
    const issue = checkViewElementOptions({
      ...NO_ELEMENT_OPTIONS,
      boardColumns,
    });
    expect(issue?.name).toBe(name);
  }
});

// HTMLElement の無い環境でも、例外を投げずに誤りを返却する（異常系）
test("test_check_view_element_options_when_no_html_element", async () => {
  // 準備
  vi.unstubAllGlobals();
  const { checkViewElementOptions } = await loadSpec();
  // 実行
  const issue = checkViewElementOptions({
    ...NO_ELEMENT_OPTIONS,
    boardColumns: { 未着手: { footer: {} } },
  });
  // 検証
  expect(typeof HTMLElement).toBe("undefined");
  expect(issue?.name).toBe("boardColumns.未着手.footer");
});
