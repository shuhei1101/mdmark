import { afterEach, expect, test, vi } from "vitest";
import { runLayoutSteps } from "../../../../src/shared/layout-steps.logic.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type {
  TableSortFilterStates,
  TableState,
} from "../../../../src/table/table.interact.ts";
import type { TableOptions } from "../../../../src/table/table.part.ts";
import { elementOf } from "../../../checked.ts";
import { unchecked } from "../../../unchecked.ts";
import { restoreClipboard, stubClipboard } from "../../helpers/clipboard.ts";
import {
  addStyles,
  createRoot,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import {
  createFilledTable,
  filledRows,
  removeFilledTables,
  rowsHtmlOf,
  wideColumns,
} from "../../helpers/filled-table.ts";
import { countLayouts, runSteps } from "../../helpers/layout-steps.ts";

/** 表の操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadTables = () => import("../../../../src/table/table.interact.ts");

const detachers: Array<() => void> = [];

/** 名前と値の 3 行の data の表。`filter` を指定すると絞り込みの列を指定する */
const dataTable = ({
  filter,
  values,
}: {
  filter?: string;
  values: string[];
}): string => {
  const mark = filter
    ? `<!-- table: {"kind": "data", "columns": {"${filter}": {"filter": {}}}} -->`
    : '<!-- table: {"kind": "data"} -->';
  return [
    mark,
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    ...values.map((...[value, i]) => `| ${String("abc"[i])} | ${value} |`),
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

/** 表の本文の行（詳細の行と通知の行を除く） */
const bodyRows = (root: HTMLElement): HTMLTableRowElement[] => {
  return [
    ...root.querySelectorAll<HTMLTableRowElement>(
      "tbody tr:not(.mdmark-row-detail):not(.mdmark-table-empty)",
    ),
  ];
};

/** 表の本文の行の指定した列の文字を、並んだ順に返却する */
const columnTexts = ({
  root,
  column,
}: {
  root: HTMLElement;
  column: number;
}): string[] => {
  return bodyRows(root).map((row) => row.cells[column]?.textContent ?? "");
};

/** 絞り込みのドロワーの中の、ラベルの文字に合う入力欄を返却する */
const findCheckbox = ({
  drawer,
  text,
}: {
  drawer: HTMLElement;
  text: string;
}): HTMLInputElement => {
  const label = [...drawer.querySelectorAll("label")].find((candidate) =>
    candidate.textContent.includes(text),
  );
  const control = label?.control;
  if (!(control instanceof HTMLInputElement)) {
    throw new Error(`候補の入力欄が無い: ${text}`);
  }
  return control;
};

/** 絞り込みのボタンを押してドロワーを開き、ボタンとドロワーを返却する */
const openDrawer = (
  root: HTMLElement,
): {
  button: HTMLButtonElement;
  drawer: HTMLElement;
} => {
  const button = root.querySelector<HTMLButtonElement>("button.mdmark-filter");
  const drawer = root.querySelector<HTMLElement>(".mdmark-filter-drawer");
  if (!button || !drawer) {
    throw new Error("絞り込みのボタンかドロワーが無い");
  }
  button.click();
  return { button, drawer };
};

/** 表のコピーなどの処理を読み込む */
const loadLogic = () => import("../../../../src/table/table.logic.ts");

/** 表の絞り込みのボタンを押して開き、含む文字の欄に文字を入れる */
const inputFilterText = ({
  table,
  text,
}: {
  table: HTMLElement;
  text: string;
}): void => {
  table.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const input = table.querySelector<HTMLInputElement>(
    ".mdmark-filter-drawer input",
  );
  if (!input) {
    throw new Error("含む文字の欄が無い");
  }
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

/** 表のその列の見出し・本文のセル・集計のセルを返却する */
const columnCells = ({
  root,
  column,
}: {
  root: HTMLElement;
  column: number;
}): HTMLElement[] => {
  const head = defined(root.querySelectorAll<HTMLElement>("thead th")[column]);
  const cells = bodyRows(root).map((row) => defined(row.cells[column]));
  const total = root.querySelectorAll<HTMLElement>("tfoot td")[column];
  return [head, ...cells, ...(total ? [total] : [])];
};

/** 集計の行ごとに、セルの文字を空白を除いてつないだものを、行の順に返却する */
const totalRowTexts = (root: HTMLElement): string[] => {
  return [...root.querySelectorAll<HTMLTableRowElement>("tfoot tr")].map(
    (row) =>
      [...row.cells]
        .map((cell) => cell.textContent.replace(/\s+/g, ""))
        .join(""),
  );
};

/** 集計の行ごとに、セルの文字を空白を除いて返却する */
const totalRowCells = (root: HTMLElement): string[][] => {
  return [...root.querySelectorAll<HTMLTableRowElement>("tfoot tr")].map(
    (row) => [...row.cells].map((cell) => cell.textContent.trim()),
  );
};

/** `+copy` の data の表（名前 `a`・`b`・`c`、値は指定した順） */
const dataTableWithCopy = (values: string[]): string => {
  return [
    '<!-- table: {"kind": "data", "features": {"copy": {}}} -->',
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    ...values.map((...[value, i]) => `| ${String("abc"[i])} | ${value} |`),
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

/** 表のメニューの先頭の件数の文字を返却する */
const countText = (root: HTMLElement): string => {
  return root.querySelector(".mdmark-table-count")?.textContent ?? "";
};

/** 表のメニューのボタンのスクリーンリーダー向けの名前を返却する */
const menuLabel = (root: HTMLElement): string => {
  return (
    root
      .querySelector("button.mdmark-table-menu")
      ?.getAttribute("aria-label") ?? ""
  );
};

/** 表のメニューのボタンを押してメニューを開き、`action` の項目を押す */
const chooseMenuItem = ({
  root,
  action,
}: {
  root: HTMLElement;
  action: "settings" | "totals" | "copy" | "raw";
}): HTMLButtonElement => {
  findButton({ root, selector: "button.mdmark-table-menu" }).click();
  const item = findButton({
    root,
    selector: `button.mdmark-table-menu-item[data-action="${action}"]`,
  });
  item.click();
  return item;
};

/** lucide のアイコンの中身（`<svg>` の中）を返却する */
const iconBody = async (name: "check" | "circle-alert"): Promise<string> => {
  const { iconSvg } = await import("../../../../src/shared/icons.part.ts");
  const holder = document.createElement("div");
  holder.innerHTML = iconSvg(name);
  return holder.querySelector("svg")?.innerHTML ?? "";
};

/** 描いた要素から、クラスで探したボタンを返却する（無ければ例外） */
const findButton = ({
  root,
  selector,
}: {
  root: HTMLElement;
  selector: string;
}): HTMLButtonElement => {
  const button = root.querySelector<HTMLButtonElement>(selector);
  if (!button) {
    throw new Error(`ボタンが無い: ${selector}`);
  }
  return button;
};

/** 要素の中のセレクタに合う要素を返却する（無ければ例外） */
const findButtonLike = ({
  parent,
  selector,
}: {
  parent: HTMLElement;
  selector: string;
}): HTMLElement => {
  const element = parent.querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`要素が無い: ${selector}`);
  }
  return element;
};

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  removeFilledTables();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  restoreClipboard();
  history.replaceState(null, "", location.pathname);
});

// 数値は数の大きさで比べる（正常系）
test("test_compare_cells", async () => {
  // 準備
  const { compareCells } = await loadTables();
  // 実行・検証
  expect(compareCells({ a: "10", b: "2" })).toBeGreaterThan(0);
  expect(compareCells({ a: "1,022", b: "227" })).toBeGreaterThan(0);
});

// 文字は辞書の順で比べる（正常系）
test("test_compare_cells_when_text", async () => {
  // 準備
  const { compareCells } = await loadTables();
  // 実行・検証
  expect(compareCells({ a: "みかん", b: "りんご" })).toBeLessThan(0);
});

// 3 種類を判定する（正常系）
test("test_matches_filter", async () => {
  // 準備
  const { matchesFilter } = await loadTables();
  const select = { column: 0, values: ["りんご"] };
  const text = { column: 0, text: "描画" };
  const date = { column: 0, from: "2026-10-05", to: "2026-10-15" };
  // 実行・検証
  expect(matchesFilter({ cell: "りんご", kind: "select", value: select })).toBe(
    true,
  );
  expect(
    matchesFilter({ cell: "りんご飴", kind: "select", value: select }),
  ).toBe(false);
  expect(
    matchesFilter({ cell: "描画を速くする", kind: "text", value: text }),
  ).toBe(true);
  expect(matchesFilter({ cell: "2026-10-10", kind: "date", value: date })).toBe(
    true,
  );
  expect(matchesFilter({ cell: "2026-10-20", kind: "date", value: date })).toBe(
    false,
  );
});

// 開始日だけのときはその日以降に合う（正常系）
test("test_matches_filter_when_open_range", async () => {
  // 準備
  const { matchesFilter } = await loadTables();
  const date = { column: 0, from: "2026-10-10" };
  // 実行・検証
  expect(matchesFilter({ cell: "2026-10-01", kind: "date", value: date })).toBe(
    false,
  );
  expect(matchesFilter({ cell: "2026-10-10", kind: "date", value: date })).toBe(
    true,
  );
});

// 空のセルを除いて合計・平均し、空でないセルを数える（正常系）
test("test_compute_total", async () => {
  // 準備
  const { computeTotal } = await loadLogic();
  // 実行
  const sum = computeTotal({ cells: ["10", "2", "33", ""], calc: "sum" });
  const avg = computeTotal({ cells: ["100", "", "400"], calc: "avg" });
  const count = computeTotal({
    cells: ["りんご", "", "ぶどう"],
    calc: "count",
  });
  // 検証
  expect(sum).toBe("45");
  expect(avg).toBe("250");
  expect(count).toBe("2");
});

// 桁区切りを付け、小数を 2 桁までに丸める（正常系）
test("test_compute_total_when_rounded", async () => {
  // 準備
  const { computeTotal } = await loadLogic();
  // 実行
  const sum = computeTotal({ cells: ["1,000", "2,001"], calc: "sum" });
  const avg = computeTotal({ cells: ["1", "2", "2"], calc: "avg" });
  // 検証
  expect(sum).toBe("3,001");
  expect(avg).toBe("1.67");
});

// 行が無いとき（正常系）
test("test_compute_total_when_empty", async () => {
  // 準備
  const { computeTotal } = await loadLogic();
  // 実行
  const sum = computeTotal({ cells: [], calc: "sum" });
  const avg = computeTotal({ cells: [], calc: "avg" });
  const count = computeTotal({ cells: [], calc: "count" });
  // 検証
  expect(sum).toBe("0");
  expect(avg).toBe("—");
  expect(count).toBe("0");
});

// セルをタブで、行を改行で区切る（正常系）
test("test_table_to_tsv", async () => {
  // 準備
  const { tableToTsv } = await loadLogic();
  // 実行
  const tsv = tableToTsv([
    ["名前", "更新日"],
    ["りんご", "2026-10-01"],
    ["りんご飴", "2026-10-20"],
  ]);
  // 検証
  expect(tsv).toBe("名前\t更新日\nりんご\t2026-10-01\nりんご飴\t2026-10-20");
});

// セルの中のタブと改行を空白にする（正常系）
test("test_table_to_tsv_when_cell_has_tab", async () => {
  // 準備
  const { tableToTsv } = await loadLogic();
  // 実行
  const tsv = tableToTsv([["a\tb", "c\nd"]]);
  // 検証
  expect(tsv).toBe("a b\tc d");
});

// 桁区切りと小数と負の数を読み込み、空と読み込めない文字を読み込まない（正常系）
test("test_parse_number_cell", async () => {
  // 準備
  const { parseNumberCell } = await loadLogic();
  // 実行
  const result = ["1,000", " 2.5 ", "-3", "", "-", "約 3"].map((text) =>
    parseNumberCell(text),
  );
  // 検証
  expect(result).toEqual([1000, 2.5, -3, undefined, undefined, undefined]);
});

// sum・avg の列の読み込めない値を重なりを除いて返却し、count と空のセルは数えない（正常系）
test("test_find_unreadable_totals", async () => {
  // 準備
  const { findUnreadableTotals } = await loadLogic();
  const rows = [
    ["a", "10", "x"],
    ["b", "-", "1"],
    ["c", "", "2"],
    ["d", "-", "3"],
  ];
  const totals = [
    { column: 1, calc: "sum" },
    { column: 1, calc: "avg" },
    { column: 1, calc: "count" },
    { column: 2, calc: "sum" },
    { column: 0, calc: "count" },
  ] as const;
  // 実行
  const result = findUnreadableTotals({ rows, totals: [...totals] });
  // 検証
  expect(result).toEqual([
    { column: 1, calc: "sum", values: ["-"] },
    { column: 1, calc: "avg", values: ["-"] },
    { column: 2, calc: "sum", values: ["x"] },
  ]);
});

// 全て読み込めれば空を返却する（正常系）
test("test_find_unreadable_totals_when_all_readable", async () => {
  // 準備
  const { findUnreadableTotals } = await loadLogic();
  // 実行
  const result = findUnreadableTotals({
    rows: [["1,000"], [""]],
    totals: [{ column: 0, calc: "sum" }],
  });
  // 検証
  expect(result).toEqual([]);
});

// 見出しの行・区切りの行・本文の行を並べ、セルの縦線と改行を替える（正常系）
test("test_table_to_markdown", async () => {
  // 準備
  const { tableToMarkdown } = await loadLogic();
  // 実行
  const markdown = tableToMarkdown([
    ["名前", "式"],
    ["a", "x | y"],
    ["b", "1\n2"],
  ]);
  // 検証
  expect(markdown).toBe(
    "| 名前 | 式 |\n| --- | --- |\n| a | x \\| y |\n| b | 1 2 |",
  );
});

// 数値・日付・✓・空だけを短い値にする（正常系）
test("test_is_compact_cell_text", async () => {
  // 準備
  const { isCompactCellText } = await loadLogic();
  const texts = [
    "",
    "1,234",
    "12.5%",
    "2026-11-01",
    "2026/1/2",
    "✓",
    "りんご",
    "v1.0 を出す",
  ];
  // 実行
  const result = texts.map((text) => isCompactCellText(text));
  // 検証
  expect(result).toEqual([true, true, true, true, true, true, false, false]);
});

/** 全角の文字を指定した数だけ並べる */
const wide = (count: number): string => "あ".repeat(count);

// 20 文字以上の行を持つ文の列だけを長文の列にする（正常系）
test("test_find_long_columns", async () => {
  // 準備
  const { findLongColumns } = await loadLogic();
  const columns = [
    {
      head: ["No"],
      cells: [
        { lines: ["1"], compact: true },
        { lines: ["2"], compact: true },
      ],
    },
    { head: ["名前"], cells: [{ lines: [wide(6)], compact: false }] },
    {
      head: ["手順"],
      cells: [{ lines: [wide(10), wide(10), wide(10)], compact: false }],
    },
    {
      head: ["説明"],
      cells: [
        { lines: [wide(20)], compact: false },
        { lines: [wide(19)], compact: false },
      ],
    },
    {
      head: ["更新日"],
      cells: [{ lines: ["12345678901234567890"], compact: true }],
    },
  ];
  // 実行
  const result = findLongColumns(columns);
  // 検証: 列 4 は全てのセルが短い値のため長文の列にしない
  expect(result).toEqual([3]);
});

// 見出しだけが 20 文字以上の列も長文の列にする（正常系）
test("test_find_long_columns_when_head", async () => {
  // 準備
  const { findLongColumns } = await loadLogic();
  // 実行
  const result = findLongColumns([
    { head: [wide(20)], cells: [{ lines: [wide(2)], compact: false }] },
  ]);
  // 検証
  expect(result).toEqual([0]);
});

// 長文の列に並べ替えを付けず、列ごとの指定で付け外しする（正常系）
test("test_find_no_sort_columns", async () => {
  // 準備
  const { findNoSortColumns } = await loadLogic();
  // 実行
  const result = findNoSortColumns({
    long: [1, 3],
    sorts: [
      { column: 1, sort: true },
      { column: 0, sort: false },
      { column: 2, sort: true },
    ],
  });
  // 検証
  expect(result).toEqual([0, 3]);
});

// 長文の列も指定も無ければ空（正常系）
test("test_find_no_sort_columns_when_empty", async () => {
  // 準備
  const { findNoSortColumns } = await loadLogic();
  // 実行
  const result = findNoSortColumns({ long: [], sorts: [] });
  // 検証
  expect(result).toEqual([]);
});

// 長文の列は text、ほかは select（正常系）
test("test_default_filter_kind", async () => {
  // 準備
  const { defaultFilterKind } = await loadLogic();
  // 実行
  const result = [defaultFilterKind(true), defaultFilterKind(false)];
  // 検証
  expect(result).toEqual(["text", "select"]);
});

/** `columnBounds` の結果を `{wraps, min, wanted}` の並びの配列にする */
const boundsOf = (result: {
  wraps: boolean;
  min: number;
  wanted: number;
}): [boolean, number, number] => [result.wraps, result.min, result.wanted];

// 折り返さない列・長文の列・幅の範囲の列の最小の幅と望む幅（正常系）
test("test_column_bounds", async () => {
  // 準備
  const { columnBounds } = await loadLogic();
  const base = {
    nowrap: false,
    long: false,
    longest: 0,
    longestWord: 0,
    em: 14,
    longColumnMin: 45,
  };
  // 実行
  const result = [
    { ...base, longest: 80 },
    { ...base, long: true, longest: 1700, longestWord: 60 },
    { ...base, long: true, longest: 323 },
    { ...base, long: true, longest: 1700, longestWord: 700 },
    { ...base, nowrap: true, long: true, longest: 1700 },
  ].map((options) => boundsOf(columnBounds(options)));
  // 検証
  expect(result).toEqual([
    [false, 80, 80],
    [true, 630, 1700],
    [true, 323, 323],
    [true, 700, 1700],
    [false, 1700, 1700],
  ]);
});

// width.min・width.max で最小の幅と望む幅を決め、最小の幅は最大の幅を超えない（正常系）
test("test_column_bounds_when_range", async () => {
  // 準備
  const { columnBounds } = await loadLogic();
  const base = {
    nowrap: false,
    long: false,
    longest: 0,
    longestWord: 0,
    em: 14,
    longColumnMin: 45,
  };
  // 実行
  const result = [
    { ...base, range: { min: 20, max: 30 }, longest: 2800 },
    { ...base, range: { max: 12 }, long: true, longest: 1120 },
    { ...base, range: { min: 30, max: 20 }, longest: 2800 },
    { ...base, range: { min: 10 }, longest: 60 },
  ].map((options) => boundsOf(columnBounds(options)));
  // 検証
  expect(result).toEqual([
    [true, 280, 420],
    [true, 168, 168],
    [true, 280, 280],
    [true, 140, 140],
  ]);
});

// 折り返す列の最小の幅を最も長い半角の単語の幅より狭くせず、range.max より優先する（正常系）
test("test_column_bounds_when_long_word", async () => {
  // 準備
  const { columnBounds } = await loadLogic();
  const base = {
    nowrap: false,
    long: false,
    longest: 2800,
    longestWord: 300,
    em: 14,
    longColumnMin: 45,
  };
  // 実行
  const result = [
    { ...base, range: { max: 10 } },
    { ...base, range: { min: 10 } },
    { ...base, long: true, longColumnMin: 10 },
  ].map((options) => boundsOf(columnBounds(options)));
  // 検証
  expect(result).toEqual([
    [true, 300, 300],
    [true, 300, 2800],
    [true, 300, 2800],
  ]);
});

/** `distributeColumnWidths` に渡す列の並びを `[wraps, min, wanted]` から作る */
const columnsOf = (
  values: Array<[boolean, number, number]>,
): Array<{ wraps: boolean; min: number; wanted: number }> =>
  values.map(([wraps, min, wanted]) => ({ wraps, min, wanted }));

// 収まる・分ける・最小の幅で止めて分け直す・はみ出す（正常系）
test("test_distribute_column_widths", async () => {
  // 準備
  const { distributeColumnWidths } = await loadLogic();
  // 実行
  const result = [
    distributeColumnWidths({
      columns: columnsOf([
        [false, 80, 80],
        [true, 323, 323],
      ]),
      available: 1000,
    }),
    distributeColumnWidths({
      columns: columnsOf([
        [false, 388, 388],
        [true, 630, 1700],
      ]),
      available: 1145,
    }),
    distributeColumnWidths({
      columns: columnsOf([
        [false, 67, 67],
        [true, 630, 1700],
        [true, 323, 323],
      ]),
      available: 1145,
    }),
    distributeColumnWidths({
      columns: columnsOf([
        [false, 67, 67],
        [true, 630, 1700],
        [true, 630, 1100],
      ]),
      available: 390,
    }),
  ];
  // 検証
  expect(result).toEqual([
    { widths: [80, 323], overflow: false, capped: [] },
    { widths: [388, 757], overflow: false, capped: [] },
    { widths: [67, 755, 323], overflow: false, capped: [] },
    { widths: [67, 630, 630], overflow: true, capped: [] },
  ]);
});

// 上限を超える列のみを上限まで狭め、収まらなければ横にスクロールさせる（正常系）
test("test_distribute_column_widths_when_capped", async () => {
  // 準備
  const { distributeColumnWidths } = await loadLogic();
  // 実行
  const result = distributeColumnWidths({
    columns: [
      { wraps: false, min: 96, wanted: 96 },
      { wraps: true, min: 630, wanted: 1700, cappable: true },
      { wraps: false, min: 96, wanted: 96 },
      { wraps: false, min: 700, wanted: 700, cappable: true },
      { wraps: true, min: 560, wanted: 1200, cappable: true },
    ],
    available: 360,
    cap: 288,
  });
  // 検証
  expect(result).toEqual({
    widths: [96, 288, 96, 288, 288],
    overflow: true,
    capped: [1, 3, 4],
  });
});

// 狭めると収まる表は、余った幅を狭めた列へ分け、狭める前の幅で止めて再配分する（正常系）
test("test_distribute_column_widths_when_capped_fits", async () => {
  // 準備
  const { distributeColumnWidths } = await loadLogic();
  // 実行
  const single = distributeColumnWidths({
    columns: [
      { wraps: false, min: 96, wanted: 96 },
      { wraps: true, min: 630, wanted: 1700, cappable: true },
    ],
    available: 680,
    cap: 544,
  });
  const stopped = distributeColumnWidths({
    columns: [
      { wraps: true, min: 101, wanted: 101, cappable: true },
      { wraps: true, min: 1000, wanted: 1000, cappable: true },
    ],
    available: 500,
    cap: 100,
  });
  // 検証
  expect(single).toEqual({ widths: [96, 584], overflow: false, capped: [1] });
  expect(stopped).toEqual({
    widths: [101, 399],
    overflow: false,
    capped: [0, 1],
  });
});

// 狭める下限を守り、狭められない列の幅を変えない（正常系）
test("test_distribute_column_widths_when_capped_floor", async () => {
  // 準備
  const { distributeColumnWidths } = await loadLogic();
  // 実行
  const result = distributeColumnWidths({
    columns: [
      { wraps: true, min: 630, wanted: 1700, cappable: true, floor: 320 },
      { wraps: true, min: 630, wanted: 630, cappable: true },
      { wraps: false, min: 700, wanted: 700 },
    ],
    available: 360,
    cap: 288,
  });
  // 検証
  expect(result).toEqual({
    widths: [320, 288, 700],
    overflow: true,
    capped: [0, 1],
  });
});

// 狭める下限が狭める前の幅より広い列は、狭める前の幅より広げない（正常系）
test("test_distribute_column_widths_when_capped_floor_wider", async () => {
  // 準備
  const { distributeColumnWidths } = await loadLogic();
  const column = { wraps: true, min: 119, wanted: 119, cappable: true };
  // 実行
  const result = distributeColumnWidths({
    columns: [{ ...column, floor: 125 }, column],
    available: 116,
    cap: 96,
  });
  // 検証
  expect(result).toEqual({
    widths: [119, 96],
    overflow: true,
    capped: [0, 1],
  });
});

// cap を省くと、上限を適用しない（正常系）
test("test_distribute_column_widths_when_no_cap", async () => {
  // 準備
  const { distributeColumnWidths } = await loadLogic();
  // 実行
  const result = distributeColumnWidths({
    columns: [
      { wraps: false, min: 67, wanted: 67 },
      { wraps: true, min: 630, wanted: 1700, cappable: true },
      { wraps: true, min: 630, wanted: 1100, cappable: true },
    ],
    available: 390,
  });
  // 検証
  expect(result).toEqual({
    widths: [67, 630, 630],
    overflow: true,
    capped: [],
  });
});

/** 画面に収まる表の位置（上端 0・下端 800 の画面で、本文の 140〜500） */
const FITTING = {
  headTop: 100,
  headBottom: 140,
  bodyTop: 140,
  bodyBottom: 500,
  footTop: 500,
  footBottom: 540,
};

/** 画面の上へ流れた表の位置（本文は -260〜1200） */
const SCROLLED = {
  headTop: -300,
  headBottom: -260,
  bodyTop: -260,
  bodyBottom: 1200,
  footTop: 1200,
  footBottom: 1240,
};

// 表が画面に収まるときはずらさず、上へ流れたときは見出し行を下げ、集計の行を上げる（正常系）
test("test_sticky_shift", async () => {
  // 準備
  const { stickyShift } = await loadLogic();
  const screen = { stickyTop: 0, viewportBottom: 800 };
  // 実行
  const fitting = stickyShift({ ...screen, ...FITTING });
  const scrolled = stickyShift({ ...screen, ...SCROLLED });
  // 検証
  expect(fitting).toEqual({ head: 0, foot: 0 });
  expect(scrolled).toEqual({ head: 300, foot: -440 });
});

// 見出し行は本文の下端を、集計の行は本文の上端を越えない（正常系）
test("test_sticky_shift_when_at_edge", async () => {
  // 準備
  const { stickyShift } = await loadLogic();
  const screen = { stickyTop: 0, viewportBottom: 800 };
  // 実行
  const scrolledOut = stickyShift({
    ...screen,
    headTop: -2000,
    headBottom: -1960,
    bodyTop: -1960,
    bodyBottom: 20,
    footTop: 20,
    footBottom: 60,
  });
  const atBottom = stickyShift({
    ...screen,
    headTop: 760,
    headBottom: 800,
    bodyTop: 800,
    bodyBottom: 840,
    footTop: 840,
    footBottom: 880,
  });
  // 検証
  expect(scrolledOut).toEqual({ head: 1980, foot: 0 });
  expect(atBottom).toEqual({ head: 0, foot: -40 });
});

// 集計の行が無ければ foot は 0（正常系）
test("test_sticky_shift_when_no_foot", async () => {
  // 準備
  const { stickyShift } = await loadLogic();
  const { footTop: _footTop, footBottom: _footBottom, ...noFoot } = SCROLLED;
  // 実行
  const result = stickyShift({ stickyTop: 0, viewportBottom: 800, ...noFoot });
  // 検証
  expect(result).toEqual({ head: 300, foot: 0 });
});

// 見出し行と集計の行が動ける範囲を返却する（正常系）
test("test_sticky_range", async () => {
  // 準備
  const { stickyRange } = await loadLogic();
  const table = {
    tableTop: 0,
    tableBottom: 1242,
    headTop: 1,
    headBottom: 41,
    bodyTop: 41,
    bodyBottom: 1201,
  };
  // 実行
  const withFoot = stickyRange({ ...table, footTop: 1201, footBottom: 1241 });
  const withoutFoot = stickyRange(table);
  // 検証
  expect(withFoot).toEqual({
    headStart: 1,
    headMax: 1160,
    footMax: 1160,
    footEnd: 1,
  });
  expect(withoutFoot).toEqual({
    headStart: 1,
    headMax: 1160,
    footMax: 0,
    footEnd: 0,
  });
});

// 3 回の押下で降順・昇順・元の並びになる（正常系）
test("test_attach_tables_when_sorted", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(dataTable({ values: ["10", "2", "33"] }));
  detachers.push(attachTables({ root }));
  const header = root.querySelectorAll("thead th")[1];
  const button = header?.querySelector<HTMLButtonElement>("button.mdmark-sort");
  // 実行・検証
  button?.click();
  expect(columnTexts({ root, column: 1 })).toEqual(["33", "10", "2"]);
  expect(header?.getAttribute("aria-sort")).toBe("descending");
  button?.click();
  expect(columnTexts({ root, column: 1 })).toEqual(["2", "10", "33"]);
  expect(header?.getAttribute("aria-sort")).toBe("ascending");
  button?.click();
  expect(columnTexts({ root, column: 1 })).toEqual(["10", "2", "33"]);
  expect(header?.hasAttribute("aria-sort")).toBe(false);
});

// data-no-sort の列の見出しに並べ替えのボタンを付けない（正常系）
test("test_attach_tables_when_no_sort", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 値 | 説明 |",
      "| --- | --- | --- |",
      "| a | 10 | x |",
      "| b | 2 | y |",
      "| c | 33 | z |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  wrapper?.setAttribute("data-features", "sort pin filter");
  wrapper?.setAttribute("data-no-sort", "2");
  detachers.push(attachTables({ root }));
  const headers = [...root.querySelectorAll("thead th")];
  // 検証
  expect(
    headers.map(
      (header) => header.querySelector("button.mdmark-sort") !== null,
    ),
  ).toEqual([true, true, false]);
  expect(headers[2]?.querySelector("span.mdmark-th-label")?.textContent).toBe(
    "説明",
  );
  // 実行・検証: 説明の列の見出しを押しても並びが変わらない
  headers[2]?.querySelector<HTMLElement>(".mdmark-th-label")?.click();
  expect(columnTexts({ root, column: 2 })).toEqual(["x", "y", "z"]);
  expect(headers[2]?.hasAttribute("aria-sort")).toBe(false);
});

// ドロワーで絞って除外し、外の押下で閉じる（正常系）
test("test_attach_tables_when_filtered", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {}}}} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      "| りんご | 1 |",
      "| みかん | 2 |",
      "| ぶどう | 3 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  // 実行・検証: ボタンを押してドロワーを開く
  const { drawer } = openDrawer(root);
  expect(drawer.hasAttribute("hidden")).toBe(false);
  expect(document.activeElement).toBe(drawer.querySelector("input"));
  // 実行・検証: 候補を選ぶ
  findCheckbox({ drawer, text: "りんご" }).click();
  expect(bodyRows(root).filter((row) => !row.hidden)).toHaveLength(1);
  // 実行・検証: 絞り込みを解除
  const clear = [...drawer.querySelectorAll("button")].find((button) =>
    button.textContent.includes("絞り込みを解除"),
  );
  clear?.click();
  expect(bodyRows(root).filter((row) => !row.hidden)).toHaveLength(3);
  expect(drawer.hasAttribute("hidden")).toBe(false);
  // 実行・検証: 表の外を押す
  document.body.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true }),
  );
  expect(drawer.hasAttribute("hidden")).toBe(true);
});

// Esc で閉じてボタンへフォーカスを戻す（正常系）
test("test_attach_tables_when_escape", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    dataTable({ filter: "名前", values: ["1", "2", "3"] }),
  );
  detachers.push(attachTables({ root }));
  const { button, drawer } = openDrawer(root);
  // 実行
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  // 検証
  expect(drawer.hasAttribute("hidden")).toBe(true);
  expect(document.activeElement).toBe(button);
});

/** 表の本文の最初の行のセルが `position: sticky` かを、列の順に返却する */
const stickyColumns = (table: HTMLElement): boolean[] => {
  const row = table.querySelector<HTMLTableRowElement>("tbody tr");
  return [...(row?.cells ?? [])].map(
    (cell) => getComputedStyle(cell).position === "sticky",
  );
};

/** `count` 列の表の Markdown。`mark` を指定すると表のマーカーで囲む */
const wideTable = ({
  count,
  mark,
}: {
  count: number;
  mark?: string;
}): string[] => {
  const headers = Array.from(
    { length: count },
    (...[, i]) => `とても長い列の名前${String(i + 1)}`,
  );
  const table = [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    `| ${headers.map((...[, i]) => `値${String(i + 1)}`).join(" | ")} |`,
    "",
  ];
  return mark ? [mark, "", ...table, "<!-- /table -->", ""] : table;
};

// はみ出す表だけピン止めのボタンを出して先頭の列を既定で留め、押した列だけを留める（正常系）
test("test_attach_tables_when_pinned", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      ...wideTable({ count: 10 }),
      "| 列A | 列B |",
      "| --- | --- |",
      "| 1 | 2 |",
      "",
    ].join("\n"),
  );
  // 留める 1・3 列目が見えている範囲に収まる幅
  root.style.width = "800px";
  detachers.push(attachTables({ root, options: { pinDefault: true } }));
  const [wide, narrow] = [
    ...root.querySelectorAll<HTMLElement>(".mdmark-table"),
  ];
  const widePins =
    defined(wide).querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  const narrowPins =
    defined(narrow).querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  // 検証: はみ出す表にだけボタンが出て、先頭の列が留まる
  await vi.waitFor(() => {
    expect(defined(widePins[1]).hasAttribute("hidden")).toBe(false);
  });
  for (const pin of narrowPins) {
    expect(pin.hasAttribute("hidden")).toBe(true);
  }
  expect(stickyColumns(defined(wide)).slice(0, 3)).toEqual([
    true,
    false,
    false,
  ]);
  expect(defined(widePins[0]).getAttribute("aria-pressed")).toBe("true");
  expect(stickyColumns(defined(narrow))).toEqual([false, false]);
  // 実行・検証: 3 列目のボタンで 3 列目だけを加えて留める
  defined(widePins[2]).click();
  expect(stickyColumns(defined(wide)).slice(0, 4)).toEqual([
    true,
    false,
    true,
    false,
  ]);
  const firstCell =
    defined(wide).querySelector<HTMLTableRowElement>("tbody tr")?.cells[0];
  const thirdCell =
    defined(wide).querySelector<HTMLTableRowElement>("tbody tr")?.cells[2];
  expect(thirdCell?.style.left).toBe(`${String(firstCell?.offsetWidth)}px`);
  // 実行・検証: もう一度押すと 3 列目だけを解除する
  defined(widePins[2]).click();
  expect(stickyColumns(defined(wide)).slice(0, 4)).toEqual([
    true,
    false,
    false,
    false,
  ]);
});

// data-pin の列だけを留め、pin の無い表は留めず、幅が広がると留めを解除する（正常系）
test("test_attach_tables_when_pin_specified", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      ...wideTable({
        count: 8,
        mark: '<!-- table: {"kind": "data", "columns": {"とても長い列の名前2": {"pinned": true}}} -->',
      }),
      ...wideTable({ count: 10, mark: '<!-- table: {"kind": "plain"} -->' }),
    ].join("\n"),
  );
  root.style.width = "320px";
  detachers.push(attachTables({ root }));
  const [pinned, plain] = [
    ...root.querySelectorAll<HTMLElement>(".mdmark-table"),
  ];
  const pins =
    defined(pinned).querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  // 検証: data-pin の列だけが留まる
  await vi.waitFor(() => {
    expect(stickyColumns(defined(pinned)).slice(0, 3)).toEqual([
      false,
      true,
      false,
    ]);
  });
  expect(defined(pins[0]).getAttribute("aria-pressed")).toBe("false");
  expect(defined(pins[1]).getAttribute("aria-pressed")).toBe("true");
  expect(defined(plain).querySelector("button.mdmark-pin")).toBeNull();
  expect(stickyColumns(defined(plain)).some(Boolean)).toBe(false);
  // 実行・検証: 幅が広がると留めを解除する
  root.style.width = "2000px";
  await vi.waitFor(() => {
    expect(stickyColumns(defined(pinned)).some(Boolean)).toBe(false);
  });
});

// 真偽値の列を data-value の値で並べ替え・絞り込み・コピーする（正常系）
test("test_attach_tables_when_check_column", async () => {
  // 準備
  const writeText = vi.fn<(text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  stubClipboard(writeText);
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"copy": {}}, "columns": {"必須": {"format": {"type": "check"}, "filter": {}}}} -->',
      "",
      "| 名前 | 必須 |",
      "| --- | --- |",
      "| a | true |",
      "| b | false |",
      "| c | true |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  // 実行・検証: 必須の列を降順に並べる
  root
    .querySelectorAll("thead th")[1]
    ?.querySelector<HTMLButtonElement>("button.mdmark-sort")
    ?.click();
  expect(columnTexts({ root, column: 0 })).toEqual(["a", "c", "b"]);
  // 実行・検証: 絞り込みの候補と、true に絞る
  const { drawer } = openDrawer(root);
  const candidates = [...drawer.querySelectorAll<HTMLInputElement>("li input")];
  expect(candidates.map((input) => input.value).sort()).toEqual([
    "false",
    "true",
  ]);
  findCheckbox({ drawer, text: "true" }).click();
  const shown = bodyRows(root).filter((row) => !row.hidden);
  expect(shown.map((row) => row.cells[0]?.textContent)).toEqual(["a", "c"]);
  // 実行・検証: TSV でコピーする
  chooseCopyFormat({ root, format: "tsv" });
  await vi.waitFor(() => {
    expect(writeText).toHaveBeenCalledTimes(1);
  });
  expect(writeText).toHaveBeenCalledWith("名前\t必須\na\ttrue\nc\ttrue");
});

// 削除すると document の受け取りが残らない（正常系）
test("test_attach_tables_when_detached", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    dataTable({ filter: "名前", values: ["1", "2", "3"] }),
  );
  const detach = attachTables({ root });
  openDrawer(root);
  const removeSpy = vi.spyOn(document, "removeEventListener");
  // 実行
  detach();
  // 検証
  const types = removeSpy.mock.calls.map(([type]) => type);
  expect(types).toContain("pointerdown");
  expect(types).toContain("keydown");
});

// document に取り付ける前に付けた resize の表でも、取り付けた後と見える幅が変わった後に全ての列のつまみの値を更新する（正常系）
test("test_attach_tables_when_attached_after_render", async () => {
  // 準備: 描いた要素を document から外して付ける
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(dataTable({ values: ["1", "2", "3"] }));
  root.remove();
  detachers.push(attachTables({ root }));
  const parent = document.createElement("div");
  parent.style.width = "800px";
  document.body.append(parent);
  detachers.push(() => {
    parent.remove();
  });
  const scroller = root.querySelector<HTMLElement>(".mdmark-table-scroll");
  const headCells = [
    ...root.querySelectorAll<HTMLTableCellElement>("thead th"),
  ];
  const handles = [...root.querySelectorAll<HTMLElement>(".mdmark-col-resize")];
  if (!scroller || handles.length !== 2) {
    throw new Error("表を包む要素か、列の幅のつまみが無い");
  }
  // 実行: 幅 800px の親へ取り付ける
  parent.append(root);
  // 検証
  await vi.waitFor(() => {
    expect(handles[0]?.getAttribute("aria-valuemax")).toBe(
      String(scroller.clientWidth),
    );
  });
  const attachedMax = scroller.clientWidth;
  handles.forEach((...[handle, column]) => {
    expect(handle.getAttribute("aria-valuenow")).toBe(
      String(headCells[column]?.offsetWidth),
    );
    expect(handle.getAttribute("aria-valuemax")).toBe(String(attachedMax));
  });
  // 実行: 親の幅を 500px にする
  parent.style.width = "500px";
  // 検証
  await vi.waitFor(() => {
    for (const handle of handles) {
      expect(handle.getAttribute("aria-valuemax")).toBe(
        String(scroller.clientWidth),
      );
    }
  });
  expect(scroller.clientWidth).toBeLessThan(attachedMax);
  for (const handle of handles) {
    const now = Number(handle.getAttribute("aria-valuenow"));
    expect(Number(handle.getAttribute("aria-valuemin"))).toBeLessThanOrEqual(
      now,
    );
    expect(Number(handle.getAttribute("aria-valuemax"))).toBeGreaterThanOrEqual(
      now,
    );
  }
});

// はみ出す幅まで狭めてピン止めのボタンが出た後も、どの列のつまみも今の幅を示す（正常系）
test("test_attach_tables_when_overflow_after_narrowed", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const names = Array.from({ length: 10 }, (...[, i]) => `列${String(i + 1)}`);
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      `| ${names.join(" | ")} |`,
      `| ${names.map(() => "---").join(" | ")} |`,
      `| ${names.map((...[, i]) => `値${String(i + 1)}`).join(" | ")} |`,
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  root.style.width = "1280px";
  detachers.push(attachTables({ root }));
  const table = root.querySelector("table");
  if (!table) {
    throw new Error("表が無い");
  }
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  const heads = [...table.querySelectorAll<HTMLTableCellElement>("thead th")];
  const handles = heads.map((head) =>
    head.querySelector<HTMLElement>(":scope > .mdmark-col-resize"),
  );
  // 実行: 表がはみ出す幅まで狭める
  root.style.width = "500px";
  // 検証: ピン止めのボタンが出て、どの列のつまみも今の幅を示す
  await vi.waitFor(() => {
    expect(root.querySelector<HTMLElement>("button.mdmark-pin")?.hidden).toBe(
      false,
    );
    heads.forEach((...[head, column]) => {
      expect(handles[column]?.getAttribute("aria-valuenow")).toBe(
        String(head.offsetWidth),
      );
    });
  });
  for (const handle of handles) {
    const now = Number(handle?.getAttribute("aria-valuenow"));
    expect(Number(handle?.getAttribute("aria-valuemin"))).toBeLessThanOrEqual(
      now,
    );
    expect(
      Number(handle?.getAttribute("aria-valuemax")),
    ).toBeGreaterThanOrEqual(now);
  }
  expect(handles).not.toContain(document.activeElement);
});

// つまみで幅を変えても見える幅が変わらなければ、ほかの列のつまみの値を書き換えない（正常系）
test("test_attach_tables_when_resized_without_width_change", async () => {
  // 準備
  addStyles();
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(
    () => undefined,
  );
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 値 | 備考 |",
      "| --- | --- | --- |",
      "| a | 1 | x |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  root.style.width = "1280px";
  detachers.push(attachTables({ root }));
  const table = root.querySelector("table");
  const scroller = root.querySelector<HTMLElement>(".mdmark-table-scroll");
  if (!table || !scroller) {
    throw new Error("表が無い");
  }
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  const heads = [...table.querySelectorAll<HTMLTableCellElement>("thead th")];
  const [first, second] = heads.map((head) =>
    head.querySelector<HTMLElement>(":scope > .mdmark-col-resize"),
  );
  if (!first || !second) {
    throw new Error("つまみが無い");
  }
  const visible = scroller.clientWidth;
  const setAttribute = vi.spyOn(second, "setAttribute");
  // 実行: 1 列目のつまみを右へ 60px ドラッグする
  const rect = first.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const init = {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
  };
  first.dispatchEvent(
    new PointerEvent("pointerdown", { ...init, clientX: x, clientY: y }),
  );
  for (let step = 1; step <= 30; step++) {
    first.dispatchEvent(
      new PointerEvent("pointermove", {
        ...init,
        clientX: x + step * 2,
        clientY: y,
      }),
    );
  }
  first.dispatchEvent(
    new PointerEvent("pointerup", { ...init, clientX: x + 60, clientY: y }),
  );
  // 検証
  expect(first.getAttribute("aria-valuenow")).toBe(
    String(heads[0]?.offsetWidth),
  );
  expect(scroller.clientWidth).toBe(visible);
  const valueCalls = setAttribute.mock.calls.filter(([name]) =>
    name.startsWith("aria-value"),
  );
  expect(valueCalls).toEqual([]);
});

// セルに用語の下線があっても、絞り込みの値の候補と見出しのボタンの名前にツールチップの文字を含めない（正常系）
test("test_attach_tables_when_cell_has_term", async () => {
  // 準備
  const { mount } = await import("../../../../src/mount.ts");
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {}}}} -->',
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    "| マーカー | 1 |",
    "| 表 | 2 |",
    "",
    "<!-- /table -->",
    "",
    '<!-- glossary: {"term": {"column": "用語"}, "meaning": {"column": "意味"}} -->',
    "",
    "| 用語 | 意味 |",
    "| --- | --- |",
    "| マーカー | HTML コメントで記載する指定 |",
    "| 名前 | 見出しの文字 |",
    "",
    "<!-- /glossary -->",
    "",
  ].join("\n");
  const root = document.createElement("div");
  document.body.append(root);
  // 実行
  const handle = mount({ el: root, markdown });
  // 検証
  try {
    const { drawer } = openDrawer(root);
    const candidates = [...drawer.querySelectorAll("label")]
      .filter(
        (label) =>
          label.control instanceof HTMLInputElement &&
          label.control.type === "checkbox",
      )
      .map((label) => label.textContent);
    expect(candidates).toEqual(["マーカー", "表"]);
    const buttons = [
      ...root.querySelectorAll<HTMLElement>("thead th button.mdmark-filter"),
    ];
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "「名前」で絞り込む",
    ]);
    expect(root.querySelector("tbody td .mdmark-term")?.textContent).toBe(
      "マーカー",
    );
  } finally {
    handle.destroy();
    root.remove();
  }
});

// 絞り込みに合わせて件数と計算ごとの集計の行を再作成する（正常系）
test("test_attach_tables_when_counted", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"count": {}}, "columns": {"名前": {"filter": {"type": "text"}, "total": [{"calc": "count"}]}, "数量": {"total": [{"calc": "sum"}]}, "単価": {"total": [{"calc": "avg"}]}}} -->',
      "",
      "| 名前 | 数量 | 単価 |",
      "| --- | --- | --- |",
      "| りんご | 10 | 100 |",
      "| みかん | 2 | 200 |",
      "| りんご飴 | 33 | 300 |",
      "| ぶどう |  | 400 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  // 実行・検証: 絞り込む前
  detachers.push(attachTables({ root }));
  expect(menuLabel(root)).toBe("表のメニュー（4 / 4 件）");
  expect(countText(root)).toBe("4 / 4 件を表示");
  expect(totalRowTexts(root)).toEqual(["合計45", "平均250", "件数4"]);
  // 実行・検証: 「りんご」で絞り込む
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  if (!table) {
    throw new Error("表が無い");
  }
  inputFilterText({ table, text: "りんご" });
  expect(menuLabel(root)).toBe("表のメニュー（2 / 4 件）");
  expect(countText(root)).toBe("2 / 4 件を表示");
  expect(totalRowTexts(root)).toEqual(["合計43", "平均200", "件数2"]);
  // 実行・検証: 一致する行が無い
  inputFilterText({ table, text: "存在しない" });
  expect(menuLabel(root)).toBe("表のメニュー（0 / 4 件）");
  expect(countText(root)).toBe("0 / 4 件を表示");
  expect(totalRowTexts(root)).toEqual(["合計0", "平均—", "件数0"]);
});

/** セレクタの要素が `hidden` を持つか（要素が無ければ `undefined`） */
const hiddenAt = ({
  root,
  selector,
}: {
  root: HTMLElement;
  selector: string;
}): boolean | undefined => {
  return root.querySelector(selector)?.hasAttribute("hidden");
};

// テーブル設定のパネルの目のアイコンで列を出し入れし、Esc でパネルを閉じる（正常系）
test("test_attach_tables_when_columns_toggled", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "columns": {"説明": {"hidden": true}, "数量": {"total": [{"calc": "sum"}]}}} -->',
      "",
      "| 名前 | 説明 | 数量 |",
      "| --- | --- | --- |",
      "| りんご | 描画を速くする | 10 |",
      "| みかん | 印刷を修正する | 2 |",
      "| ぶどう | 描画の崩れを修正する | 33 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  // 実行・検証: 付けた直後は 2 列目だけが隠れている
  detachers.push(attachTables({ root }));
  for (const cell of columnCells({ root, column: 1 })) {
    expect(cell.hasAttribute("hidden")).toBe(true);
  }
  for (const cell of [
    ...columnCells({ root, column: 0 }),
    ...columnCells({ root, column: 2 }),
  ]) {
    expect(cell.hasAttribute("hidden")).toBe(false);
  }
  // 実行・検証: 表のメニューのテーブル設定でパネルを開く
  const toggle = findButton({ root, selector: "button.mdmark-table-menu" });
  chooseMenuItem({ root, action: "settings" });
  expect(hiddenAt({ root, selector: ".mdmark-table-menu-panel" })).toBe(true);
  const eyes = [
    ...root.querySelectorAll<HTMLButtonElement>(
      ".mdmark-table-settings button.mdmark-table-settings-eye",
    ),
  ];
  expect(hiddenAt({ root, selector: ".mdmark-table-settings" })).toBe(false);
  expect(eyes).toHaveLength(3);
  expect(defined(eyes[0]).disabled).toBe(true);
  expect(document.activeElement).toBe(eyes[1]);
  // 実行・検証: 目のアイコンで 2 列目を表示して 3 列目を隠す
  defined(eyes[1]).click();
  defined(eyes[2]).click();
  for (const cell of [
    ...columnCells({ root, column: 0 }),
    ...columnCells({ root, column: 1 }),
  ]) {
    expect(cell.hasAttribute("hidden")).toBe(false);
  }
  for (const cell of columnCells({ root, column: 2 })) {
    expect(cell.hasAttribute("hidden")).toBe(true);
  }
  // 実行・検証: Esc でパネルを閉じてボタンへフォーカスを戻す
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  expect(hiddenAt({ root, selector: ".mdmark-table-settings" })).toBe(true);
  expect(document.activeElement).toBe(toggle);
});

/** 表のメニューの「表をコピー」でコピーの形式のメニューを開き、形式のボタンを押す */
const chooseCopyFormat = ({
  root,
  format,
}: {
  root: HTMLElement;
  format: "markdown" | "tsv";
}): void => {
  chooseMenuItem({ root, action: "copy" });
  findButton({
    root,
    selector: `button.mdmark-copy-format[data-format="${format}"]`,
  }).click();
};

/** 表を囲む要素のスクリーンリーダー向けの要素の文字を返却する */
const statusText = (root: HTMLElement): string => {
  return root.querySelector(".mdmark-table-status")?.textContent ?? "";
};

// 形式のメニューで TSV を選び、表示している行と列をコピーして 2 秒でボタンを戻す（正常系）
test("test_attach_tables_when_copied", async () => {
  // 準備
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const writeText = vi.fn<(text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  stubClipboard(writeText);
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"copy": {}}, "columns": {"説明": {"hidden": true}, "名前": {"filter": {"type": "text"}}}} -->',
      "",
      "| 名前 | 説明 | 更新日 |",
      "| --- | --- | --- |",
      "| りんご | 描画を速くする | 2026-10-01 |",
      "| みかん | 印刷を修正する | 2026-10-10 |",
      "| りんご飴 | 描画の崩れを修正する | 2026-10-20 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  if (!table) {
    throw new Error("表が無い");
  }
  inputFilterText({ table, text: "りんご" });
  const button = findButton({ root, selector: "button.mdmark-table-menu" });
  const menu = root.querySelector<HTMLElement>(".mdmark-copy-menu");
  const tableMenu = root.querySelector<HTMLElement>(".mdmark-table-menu-panel");
  // 実行・検証: 表のメニューの「表をコピー」を押すと形式のメニューが開く
  chooseMenuItem({ root, action: "copy" });
  expect(menu?.hasAttribute("hidden")).toBe(false);
  // 実行: TSV を選ぶ
  findButton({
    root,
    selector: 'button.mdmark-copy-format[data-format="tsv"]',
  }).click();
  await vi.advanceTimersByTimeAsync(0);
  // 検証: 形式のメニューと表のメニューを閉じてフォーカスを戻し、コピーした中身と、コピーしたことの通知
  expect(menu?.hasAttribute("hidden")).toBe(true);
  expect(tableMenu?.hasAttribute("hidden")).toBe(true);
  expect(document.activeElement).toBe(button);
  expect(writeText).toHaveBeenCalledTimes(1);
  expect(writeText).toHaveBeenCalledWith(
    "名前\t更新日\nりんご\t2026-10-01\nりんご飴\t2026-10-20",
  );
  expect(button.dataset["state"]).toBe("copied");
  expect(button.innerHTML).toContain(await iconBody("check"));
  expect(statusText(root)).toBe("TSVをコピーしました");
  // 実行・検証: 2 秒たつとボタンが戻る
  await vi.advanceTimersByTimeAsync(2000);
  expect(button.dataset["state"]).toBe("idle");
});

// Markdown の表の形式で写す（正常系）
test("test_attach_tables_when_copied_markdown", async () => {
  // 準備
  const writeText = vi.fn<(text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  stubClipboard(writeText);
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"copy": {}}} -->',
      "",
      "| 名前 | 式 |",
      "| --- | --- |",
      "| a | x \\| y |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  // 実行
  chooseCopyFormat({ root, format: "markdown" });
  await vi.waitFor(() => {
    expect(writeText).toHaveBeenCalledTimes(1);
  });
  // 検証
  expect(writeText).toHaveBeenCalledWith(
    "| 名前 | 式 |\n| --- | --- |\n| a | x \\| y |",
  );
  await vi.waitFor(() => {
    expect(statusText(root)).toBe("Markdown の表をコピーしました");
  });
});

// 並べ替えた表は、画面の並びで写す（正常系）
test("test_attach_tables_when_copied_after_sorted", async () => {
  // 準備
  const writeText = vi.fn<(text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  stubClipboard(writeText);
  const { attachTables } = await loadTables();
  const { root } = createRoot(dataTableWithCopy(["1", "3", "2"]));
  detachers.push(attachTables({ root }));
  const sortButton = root
    .querySelectorAll("thead th")[1]
    ?.querySelector<HTMLButtonElement>("button.mdmark-sort");
  // 実行: 値の列を降順に並べ替えてから TSV でコピーする
  sortButton?.click();
  chooseCopyFormat({ root, format: "tsv" });
  await vi.waitFor(() => {
    expect(writeText).toHaveBeenCalledTimes(1);
  });
  // 検証
  expect(columnTexts({ root, column: 1 })).toEqual(["3", "2", "1"]);
  expect(writeText).toHaveBeenCalledWith("名前\t値\nb\t3\nc\t2\na\t1");
});

// 拒まれたら手動でコピーするパネルを出し、Esc で閉じる（正常系）
test("test_attach_tables_when_copy_denied", async () => {
  // 準備
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  stubClipboard(() =>
    Promise.reject(new DOMException("denied", "NotAllowedError")),
  );
  const rejections: PromiseRejectionEvent[] = [];
  const onRejection = (event: PromiseRejectionEvent): void => {
    rejections.push(event);
  };
  window.addEventListener("unhandledrejection", onRejection);
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"copy": {}}} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      "| a | 1 |",
      "| b | 2 |",
      "| c | 3 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  const button = findButton({ root, selector: "button.mdmark-table-menu" });
  // 実行
  chooseCopyFormat({ root, format: "markdown" });
  await vi.advanceTimersByTimeAsync(0);
  // 検証: 失敗が残り、2 秒たっても戻らず、表を包む要素の直前にパネルが出る
  try {
    expect(button.dataset["state"]).toBe("failed");
    await vi.advanceTimersByTimeAsync(2000);
    expect(button.dataset["state"]).toBe("failed");
    const panel = root.querySelector<HTMLElement>(".mdmark-copy-panel");
    expect(panel).not.toBeNull();
    expect(
      root.querySelector(".mdmark-table-scroll")?.previousElementSibling,
    ).toBe(panel);
    // 検証: textarea にフォーカスがあり、中身が全て選ばれている
    const textarea = panel?.querySelector("textarea");
    expect(document.activeElement).toBe(textarea);
    expect(textarea?.selectionStart).toBe(0);
    expect(textarea?.selectionEnd).toBe(textarea?.value.length);
    expect(textarea?.value.startsWith("| 名前 | 値 |\n| --- | --- |")).toBe(
      true,
    );
    expect(statusText(root)).toBe(
      "クリップボードにコピーできませんでした。選択したMarkdown の表を手動でコピーできます",
    );
    // 検証: パネルの中の Esc で閉じてフォーカスを戻す
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(root.querySelector(".mdmark-copy-panel")).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(rejections).toHaveLength(0);
  } finally {
    window.removeEventListener("unhandledrejection", onRejection);
  }
});

// #ID が指す行を開いて強調し、hashchange で移す（正常系）
test("test_attach_tables_when_row_linked", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"rowlink": {}}, "collapse": {"open": false}} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      "| りんご | 1 |",
      "| みかん | 2 |",
      "| りんご飴 | 3 |",
      "",
      "<!-- /table -->",
      "",
      '<!-- table: {"kind": "data", "features": {"rowlink": {}}, "columns": {"名前": {"filter": {"type": "text"}}}} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      "| ぶどう | 1 |",
      "| もも | 2 |",
      "| なし | 3 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  const [first, second] = [
    ...root.querySelectorAll<HTMLElement>(".mdmark-table"),
  ];
  const rowOf = ({
    table,
    id,
  }: {
    table: HTMLElement;
    id: string;
  }): HTMLElement => {
    const row = table.querySelector<HTMLElement>(`tr[id="${id}"]`);
    if (!row) {
      throw new Error(`行が無い: ${id}`);
    }
    return row;
  };
  const targets = (): string[] =>
    [...root.querySelectorAll<HTMLElement>("tr[data-target]")].map(
      (row) => row.id,
    );
  history.replaceState(null, "", "#みかん");
  // 実行・検証: #ID のまま付けると、閉じた表を開いて行を強調する
  detachers.push(attachTables({ root }));
  expect(defined(first).querySelector("details")?.hasAttribute("open")).toBe(
    true,
  );
  expect(targets()).toEqual(["みかん"]);
  // 実行・検証: 2 つ目の表を絞り込んで #ID を変えると、絞り込みを解除して行を強調する
  inputFilterText({ table: defined(second), text: "ぶどう" });
  expect(
    rowOf({ table: defined(second), id: "もも" }).hasAttribute("hidden"),
  ).toBe(true);
  location.hash = "#もも";
  await vi.waitFor(() => {
    expect(targets()).toEqual(["もも"]);
  });
  for (const id of ["ぶどう", "もも", "なし"]) {
    expect(rowOf({ table: defined(second), id }).hasAttribute("hidden")).toBe(
      false,
    );
  }
  // 実行・検証: まとめた HTML の # の構造でも行を指す
  location.hash = "#/a.md#%E3%81%BF%E3%81%8B%E3%82%93";
  await vi.waitFor(() => {
    expect(targets()).toEqual(["みかん"]);
  });
});

// 数として読み込めないセルを持つ列の合計と平均は、絞り込んでも空のままにする（正常系）
test("test_attach_tables_when_totals_unreadable", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {"type": "text"}}, "数量": {"total": [{"calc": "sum"}, {"calc": "avg"}, {"calc": "count"}]}}} -->',
      "",
      "| 名前 | 数量 |",
      "| --- | --- |",
      "| りんご | 10 |",
      "| みかん | 約 3 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  if (!table) {
    throw new Error("表が無い");
  }
  // 実行・検証: 絞り込む前は合計と平均が空で、件数は空でないセルの数
  expect(totalRowCells(root)).toEqual([
    ["合計", ""],
    ["平均", ""],
    ["件数", "2"],
  ]);
  // 実行・検証: 読み込めないセルを隠す絞り込みの後も、合計と平均は空のまま
  inputFilterText({ table, text: "りんご" });
  expect(totalRowCells(root)).toEqual([
    ["合計", ""],
    ["平均", ""],
    ["件数", "1"],
  ]);
});

// 集計のメニューで計算の行を隠して出し、スクリーンリーダーで通知する（正常系）
test("test_attach_tables_when_totals_toggled", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "columns": {"数量": {"total": [{"calc": "sum"}, {"calc": "avg"}]}}} -->',
      "",
      "| 名前 | 数量 |",
      "| --- | --- |",
      "| りんご | 10 |",
      "| みかん | 2 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  const button = findButton({ root, selector: "button.mdmark-table-menu" });
  const menu = root.querySelector<HTMLElement>(".mdmark-totals-menu");
  const tableMenu = root.querySelector<HTMLElement>(".mdmark-table-menu-panel");
  const avgRow = (): HTMLElement | null =>
    root.querySelector<HTMLElement>('tfoot tr[data-total-kind="avg"]');
  const checkbox = (calc: string): HTMLInputElement => {
    const input = menu?.querySelector<HTMLInputElement>(
      `input[value="${calc}"]`,
    );
    if (!input) {
      throw new Error(`チェックボックスが無い: ${calc}`);
    }
    return input;
  };
  // 実行・検証: 表のメニューの集計の項目でメニューを開く
  const toggle = chooseMenuItem({ root, action: "totals" });
  expect(menu?.hasAttribute("hidden")).toBe(false);
  expect(document.activeElement).toBe(checkbox("sum"));
  // 実行・検証: 平均のチェックを解除すると平均の行が隠れる
  checkbox("avg").click();
  expect(avgRow()?.hasAttribute("hidden")).toBe(true);
  expect(toggle.classList.contains("is-active")).toBe(true);
  expect(toggle.textContent).toContain("（1 件を非表示にしています）");
  expect(statusText(root)).toBe("平均の行を隠しました");
  // 実行・検証: もう一度入れると戻る
  checkbox("avg").click();
  expect(avgRow()?.hasAttribute("hidden")).toBe(false);
  expect(statusText(root)).toBe("平均の行を出しました");
  // 実行・検証: Esc で表のメニューごと閉じて表のメニューのボタンへフォーカスを戻す
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  expect(menu?.hasAttribute("hidden")).toBe(true);
  expect(tableMenu?.hasAttribute("hidden")).toBe(true);
  expect(document.activeElement).toBe(button);
});

// 行へのリンクのマーカーを押すと行の絶対 URL をコピーし、通知を 2 秒出す（正常系）
test("test_attach_tables_when_row_link_copied", async () => {
  // 準備
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const writeText = vi
    .fn<(text: string) => Promise<void>>()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));
  stubClipboard(writeText);
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"rowlink": {}}} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      "| りんご | 1 |",
      "| みかん | 2 |",
      "",
      "<!-- /table -->",
      "",
      '<!-- table: {"kind": "data", "features": {"rowlink": {}}} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      "| ぶどう | 1 |",
      "| もも | 2 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  const base = location.href.split("#")[0];
  const rowOf = (id: string): HTMLElement => {
    const row = root.querySelector<HTMLElement>(`tr[id="${id}"]`);
    if (!row) {
      throw new Error(`行が無い: ${id}`);
    }
    return row;
  };
  const noticeOf = (id: string): HTMLElement => {
    const notice = rowOf(id).querySelector<HTMLElement>(
      ".mdmark-row-link-notice",
    );
    if (!notice) {
      throw new Error(`通知の要素が無い: ${id}`);
    }
    return notice;
  };
  // 実行: 1 つ目の表の行のリンクを押す（記載できる）
  findButtonLike({
    parent: rowOf("みかん"),
    selector: "a.mdmark-row-anchor",
  }).click();
  await vi.advanceTimersByTimeAsync(0);
  // 検証: 解決済みの絶対 URL をコピーし、通知を出す
  expect(writeText).toHaveBeenNthCalledWith(
    1,
    `${String(base)}#${encodeURIComponent("みかん")}`,
  );
  expect(noticeOf("みかん").dataset["state"]).toBe("copied");
  expect(noticeOf("みかん").textContent).toBe("リンクをコピーしました");
  expect(rowOf("みかん").hasAttribute("data-target")).toBe(true);
  // 実行: 2 つ目の表の行のリンクを押す（拒まれる）
  findButtonLike({
    parent: rowOf("もも"),
    selector: "a.mdmark-row-anchor",
  }).click();
  await vi.advanceTimersByTimeAsync(0);
  // 検証: 書き込めなかったことを通知し、行へは移る
  expect(noticeOf("もも").dataset["state"]).toBe("failed");
  expect(noticeOf("もも").textContent).toBe("リンクをコピーできませんでした");
  expect(rowOf("もも").hasAttribute("data-target")).toBe(true);
  // 実行・検証: 2 秒たつと通知が空になり、状態も削除される
  await vi.advanceTimersByTimeAsync(2000);
  for (const id of ["みかん", "もも"]) {
    expect(noticeOf(id).textContent).toBe("");
    expect(noticeOf(id).hasAttribute("data-state")).toBe(false);
  }
});

/** 390px の幅で 1 行に収まらない長文の説明を最終列に持つ、3 列 3 行の表 */
const FOLDABLE_TABLE = [
  "| 名前 | 状態 | 説明 |",
  "| --- | --- | --- |",
  "| りんご | 新規 | 描画を速くするために、見出しの ID を作る処理を 1 回にまとめる改善の説明 |",
  "| みかん | 進行 | 印刷で折り畳みを開き、リンクの URL を併記して紙に収める変更の説明 |",
  "| ぶどう | 完了 | 表の見出し行を画面の上端に留めて、縦に長い表を読み込みやすくする変更の説明 |",
  "",
].join("\n");

/** 描く先の要素の幅を決める */
const setRootWidth = ({
  root,
  width,
}: {
  root: HTMLElement;
  width: number;
}): void => {
  root.style.boxSizing = "border-box";
  root.style.width = `${String(width)}px`;
};

/** 描画の更新を 2 回待つ（`ResizeObserver` の呼び出しが済むまで） */
const nextFrames = (): Promise<void> => {
  return new Promise((resolve) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        resolve();
      }),
    );
  });
};

/** 親の表の囲み・行の詳細の中の表の囲み・親の表を返却する */
const nestedTableParts = (root: HTMLElement) => {
  const parent = root.querySelector<HTMLElement>(".mdmark-table");
  const nested = parent?.querySelector<HTMLElement>(".mdmark-table");
  const parentTable = parent?.querySelector("table");
  if (!parent || !nested || !parentTable) {
    throw new Error("親の表か中の表が無い");
  }
  return { parent, nested, parentTable };
};

// 行の詳細の中の表の要素を、親の表の操作が取得しない（正常系）
test("test_attach_tables_when_nested_table", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { attachSections } = await import(
    "../../../../src/section/section.interact.ts"
  );
  const wideHeaders = Array.from(
    { length: 10 },
    (...[, i]) => `とても長い列の名前${String(i + 1)}`,
  );
  const { root } = createRoot(
    [
      `<!-- table: {"kind": "data", "columns": {"${String(wideHeaders[0])}": {"filter": {}}}} -->`,
      "",
      `| ${wideHeaders.join(" | ")} |`,
      `| ${wideHeaders.map(() => "---").join(" | ")} |`,
      `| ${wideHeaders.map((...[, i]) => `値${String(i + 1)}`).join(" | ")} |`,
      `| ${wideHeaders.map((...[, i]) => `別${String(i + 1)}`).join(" | ")} |`,
      "",
      "<!-- /table -->",
      "",
      '<!-- row-detail: {"at": 1} -->',
      "",
      '<!-- table: {"kind": "data", "features": {"sort": {"enabled": false}}, "columns": {"引数": {"filter": {}}}} -->',
      "",
      "| 引数 | 値 |",
      "| --- | --- |",
      "| secret | 隠れた値 |",
      "",
      "<!-- /table -->",
      "",
      "<!-- /row-detail -->",
      "",
    ].join("\n"),
  );
  setRootWidth({ root, width: 320 });
  detachers.push(attachSections({ root, sections: true, rowDetails: true }));
  detachers.push(attachTables({ root }));
  const { parent, nested, parentTable } = nestedTableParts(root);
  const parentHead = parentTable.tHead?.rows[0];
  if (!parentHead) {
    throw new Error("親の表の見出しが無い");
  }
  // 実行: 付けた後に描く先の要素の幅を変え、続けて親の表の囲みの幅だけを変えて、親の表の `ResizeObserver` にピン止めのボタンの表示を最後にもう一度決めせる
  setRootWidth({ root, width: 300 });
  await nextFrames();
  parent.style.width = "250px";
  await nextFrames();
  // 検証: 親の表のピン止めのボタンは出て、中の表のピン止めのボタンは隠れたまま
  const hiddenOfPins = (element: HTMLElement) =>
    [...element.querySelectorAll<HTMLButtonElement>("button.mdmark-pin")].map(
      (pin) => pin.hasAttribute("hidden"),
    );
  expect(hiddenOfPins(parentHead)).toEqual(Array(10).fill(false));
  expect(hiddenOfPins(nested)).toEqual([true, true]);
  // 実行: 親の表の 1 列目の絞り込みのボタンを押す
  const button = parentHead.querySelector<HTMLButtonElement>(
    "button.mdmark-filter",
  );
  const controls = button?.getAttribute("aria-controls");
  if (!button || !controls) {
    throw new Error("親の表の絞り込みのボタンが無い");
  }
  button.click();
  // 検証: 開くのは親の表の 1 列目のドロワーだけで、値の候補に中の表のセルの文字が無い
  const drawer = document.getElementById(controls);
  expect(drawer?.hasAttribute("hidden")).toBe(false);
  expect(drawer?.textContent).toContain("値1");
  expect(drawer?.textContent).not.toContain("隠れた値");
  const nestedDrawers = nested.querySelectorAll<HTMLElement>(
    ".mdmark-filter-drawer",
  );
  expect(nestedDrawers).toHaveLength(1);
  expect(defined(nestedDrawers[0]).hasAttribute("hidden")).toBe(true);
  // 検証: 中の表の囲みに親の表のドロワーが配置されない
  expect(nested.querySelector(`[id="${controls}"]`)).toBeNull();
});

// 行の詳細の中の表の並べ替えのボタンを押しても、親の表を並べ替えない（正常系）
test("test_attach_tables_when_nested_table_sorted", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { attachSections } = await import(
    "../../../../src/section/section.interact.ts"
  );
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"filter": {"enabled": false}}} -->',
      "",
      "| 名前 | 値 |",
      "| --- | --- |",
      "| a | 1 |",
      "| b | 2 |",
      "",
      "<!-- /table -->",
      "",
      '<!-- row-detail: {"at": 1} -->',
      "",
      '<!-- table: {"kind": "data", "features": {"filter": {"enabled": false}}} -->',
      "",
      "| 引数 | 値 |",
      "| --- | --- |",
      "| y | 1 |",
      "| x | 2 |",
      "",
      "<!-- /table -->",
      "",
      "<!-- /row-detail -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachSections({ root, sections: true, rowDetails: true }));
  detachers.push(attachTables({ root }));
  const { nested, parentTable } = nestedTableParts(root);
  const nestedHead = nested.querySelector("th");
  if (!nestedHead) {
    throw new Error("中の表の見出しが無い");
  }
  // 実行: 中の表の 1 列目の並べ替えのボタンを押す
  findButtonLike({
    parent: nestedHead,
    selector: "button.mdmark-sort",
  }).click();
  // 検証: 中の表だけが降順になり、親の表の行の並びと見出しは変わらない
  expect(nestedHead.getAttribute("aria-sort")).toBe("descending");
  const parentRows = [...(parentTable.tBodies[0]?.rows ?? [])].filter(
    (row) => !row.classList.contains("mdmark-row-detail"),
  );
  expect(parentRows.map((row) => row.cells[0]?.textContent)).toEqual([
    "a",
    "b",
  ]);
  for (const cell of parentTable.tHead?.rows[0]?.cells ?? []) {
    expect(cell.hasAttribute("aria-sort")).toBe(false);
  }
});

/** 見出しが 2 行で、分類の列を `^^` で結合した表（数値は上から `3`・`1`・`4`・`2`） */
const MERGED_TABLE = [
  '<!-- table: {"kind": "data", "features": {"copy": {}}, "columns": {"分類": {"filter": {}}}, "header": {"rows": 2}} -->',
  "",
  "| 区分 | << |",
  "| --- | --- |",
  "| 分類 | 数値 |",
  "| A | 3 |",
  "| ^^ | 1 |",
  "| B | 4 |",
  "| ^^ | 2 |",
  "",
  "<!-- /table -->",
  "",
].join("\n");

// 最下段の見出しにボタンを配置し、並べ替え・絞り込みの後にもう一度結合する（正常系）
test("test_attach_tables_when_merged_sorted", async () => {
  // 準備
  const writeText = vi.fn<(text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  stubClipboard(writeText);
  const { attachTables } = await loadTables();
  const { root } = createRoot(MERGED_TABLE);
  detachers.push(attachTables({ root }));
  const headRows = root.querySelectorAll<HTMLTableRowElement>("thead tr");
  const sortButton =
    headRows[1]?.cells[1]?.querySelector<HTMLButtonElement>(
      "button.mdmark-sort",
    );
  // 検証: ボタンは 2 行目の th にだけある
  expect(headRows[0]?.querySelector("button")).toBeNull();
  expect(sortButton).toBeTruthy();
  // 実行: 数値の列を降順に並べ替える
  sortButton?.click();
  // 検証: 隣り合う同じ値が無く、分類のセルを結合しない
  expect(columnTexts({ root, column: 1 })).toEqual(["4", "3", "2", "1"]);
  for (const cell of columnCells({ root, column: 0 }).slice(1)) {
    expect(cell.hasAttribute("rowspan")).toBe(false);
    expect(cell.hasAttribute("hidden")).toBe(false);
  }
  // 実行: 分類を A に絞り込む
  const { drawer } = openDrawer(root);
  findCheckbox({ drawer, text: "A" }).click();
  // 検証: A の 2 行を出し、1 行目の分類のセルをもう一度結合する
  const visible = bodyRows(root).filter((row) => !row.hidden);
  expect(visible).toHaveLength(2);
  expect(visible[0]?.cells[0]?.getAttribute("rowspan")).toBe("2");
  // 実行: TSV でコピーする
  chooseCopyFormat({ root, format: "tsv" });
  await vi.waitFor(() => {
    expect(writeText).toHaveBeenCalledTimes(1);
  });
  // 検証: 各行の分類が A で、結合の記号を含まない
  const [text] = writeText.mock.calls[0] ?? [""];
  const rows = text.split("\n").slice(-2);
  for (const row of rows) {
    expect(row.split("\t")[0]).toBe("A");
  }
  expect(text).not.toContain("^^");
  expect(text).not.toContain("<<");
});

// 行見出しを持つはみ出す表を、描いた直後に行見出しの全ての列を留める（正常系）
test("test_attach_tables_when_row_header_pinned", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const headers = Array.from(
    { length: 10 },
    (...[, i]) => `とても長い列の名前${String(i + 1)}`,
  );
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "header": {"columns": 2}} -->',
      "",
      `| ${headers.join(" | ")} |`,
      `| ${headers.map(() => "---").join(" | ")} |`,
      ...Array.from(
        { length: 5 },
        (...[, row]) =>
          `| ${headers.map((...[, i]) => `値${String(row + 1)}-${String(i + 1)}`).join(" | ")} |`,
      ),
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  // 行見出しの 2 列が見えている範囲に収まる幅
  setRootWidth({ root, width: 800 });
  // 実行
  detachers.push(attachTables({ root, options: { pinDefault: true } }));
  // 検証: 1・2 列目のピン止めが押した状態で、行見出しの全ての列を留める
  const pins = root.querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  await vi.waitFor(() => {
    expect(pins[1]?.getAttribute("aria-pressed")).toBe("true");
  });
  expect(pins[0]?.getAttribute("aria-pressed")).toBe("true");
  const cells = root.querySelector<HTMLTableRowElement>("tbody tr")?.cells;
  if (!cells) {
    throw new Error("本文の行が無い");
  }
  expect(getComputedStyle(defined(cells[0])).position).toBe("sticky");
  expect(getComputedStyle(defined(cells[1])).position).toBe("sticky");
  expect(getComputedStyle(defined(cells[2])).position).not.toBe("sticky");
});

// 留めた列より左を表示している間は、留めた列を右端に並べて留める（正常系）
test("test_attach_tables_when_pinned_at_end", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(wideTable({ count: 10 }).join("\n"));
  setRootWidth({ root, width: 800 });
  detachers.push(attachTables({ root }));
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  const scroller = root.querySelector<HTMLElement>(".mdmark-table-scroll");
  const pins = root.querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  if (!table || !scroller) {
    throw new Error("表が無い");
  }
  await vi.waitFor(() => {
    expect(pins[8]?.hasAttribute("hidden")).toBe(false);
  });
  // 実行: 右端までスクロールして 8・9 列目を押し、左端まで戻す
  scroller.scrollLeft = scroller.scrollWidth;
  defined(pins[7]).click();
  defined(pins[8]).click();
  scroller.scrollLeft = 0;
  scroller.dispatchEvent(new Event("scroll"));
  // 検証
  const cells = table.querySelector<HTMLTableRowElement>("tbody tr")?.cells;
  if (!cells) {
    throw new Error("本文の行が無い");
  }
  expect(defined(cells[7]).style.right).toBe(
    `${String(defined(cells[8]).offsetWidth)}px`,
  );
  expect(defined(cells[8]).style.right).toBe("0px");
  // 表を包む要素の見えている範囲の右端（縦のスクロールバーを除く）
  const visibleRight =
    scroller.getBoundingClientRect().left +
    scroller.clientLeft +
    scroller.clientWidth;
  await vi.waitFor(() => {
    expect(Math.round(defined(cells[8]).getBoundingClientRect().right)).toBe(
      Math.round(visibleRight),
    );
  });
  expect(defined(cells[7]).classList.contains("is-pinned-edge-end")).toBe(true);
  expect(defined(cells[8]).classList.contains("is-pinned-edge-end")).toBe(
    false,
  );
});

// pinMode: through の表は押した列までを左端に留め、押した列のボタンだけを押した状態にする（正常系）
test("test_attach_tables_when_pinned_through", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(wideTable({ count: 10 }).join("\n"));
  // 1〜3 列目の幅の合計が見えている範囲に収まる幅
  setRootWidth({ root, width: 800 });
  detachers.push(attachTables({ root, options: { pinMode: "through" } }));
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  const pins = root.querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  if (!table) {
    throw new Error("表が無い");
  }
  await vi.waitFor(() => {
    expect(pins[2]?.hasAttribute("hidden")).toBe(false);
  });
  // 実行: 3 列目を押す
  defined(pins[2]).click();
  // 検証
  expect(stickyColumns(table).slice(0, 4)).toEqual([true, true, true, false]);
  const cells = table.querySelector<HTMLTableRowElement>("tbody tr")?.cells;
  expect(defined(cells?.[0]).style.right).toBe("");
  expect([...pins].map((pin) => pin.getAttribute("aria-pressed"))).toEqual([
    "false",
    "false",
    "true",
    ...Array.from({ length: 7 }, () => "false"),
  ]);
  expect(defined(pins[2]).getAttribute("aria-label")).toBe(
    "「とても長い列の名前3」の列までピン止め",
  );
  // 実行・検証: もう一度押すと全て解除する
  defined(pins[2]).click();
  expect(stickyColumns(table).some(Boolean)).toBe(false);
});

/** どの列も同じ長さの値を持つ 10 列の表の Markdown（390px では留める列が 2 列までしか収まらない） */
const evenTable = (): string => {
  const names = Array.from(
    { length: 10 },
    (...[, i]) => `列名${String(i + 1)}`,
  );
  return [
    `| ${names.join(" | ")} |`,
    `| ${names.map(() => "---").join(" | ")} |`,
    `| ${names.map(() => "あいうえおかきくけこ").join(" | ")} |`,
    "",
  ].join("\n");
};

/** 見出しのセルの指定した列の `offsetWidth` の合計 */
const headWidths = ({
  table,
  columns,
}: {
  table: HTMLElement;
  columns: number[];
}): number => {
  const heads = table.querySelectorAll<HTMLTableCellElement>("thead th");
  return columns.reduce(
    (...[sum, column]) => sum + (heads[column]?.offsetWidth ?? 0),
    0,
  );
};

const UNPINNED_SUFFIX = "（表の幅に収まらないため留まっていません）";

// 見えている幅に収まらない選んだ列は留めず、ボタンを留まっていない状態にし、幅が広がれば再び留める（正常系）
test("test_attach_tables_when_pinned_exceed_visible_width", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(evenTable());
  setRootWidth({ root, width: 390 });
  detachers.push(attachTables({ root, options: { pinDefault: true } }));
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  const scroller = root.querySelector<HTMLElement>(".mdmark-table-scroll");
  const pins = root.querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  if (!table || !scroller) {
    throw new Error("表が無い");
  }
  await vi.waitFor(() => {
    expect(pins[8]?.hasAttribute("hidden")).toBe(false);
  });
  // 前提: 1・3 列目は収まり、1・3・9 列目は収まらない
  expect(headWidths({ table, columns: [0, 2] })).toBeLessThanOrEqual(
    scroller.clientWidth,
  );
  expect(headWidths({ table, columns: [0, 2, 8] })).toBeGreaterThan(
    scroller.clientWidth,
  );
  // 実行: 3 列目と 9 列目を押す
  defined(pins[2]).click();
  defined(pins[8]).click();
  // 検証
  const cells = table.querySelector<HTMLTableRowElement>("tbody tr")?.cells;
  if (!cells) {
    throw new Error("本文の行が無い");
  }
  expect(stickyColumns(table).slice(0, 9)).toEqual([
    true,
    false,
    true,
    false,
    false,
    false,
    false,
    false,
    false,
  ]);
  expect(defined(cells[8]).style.left).toBe("");
  expect(defined(cells[8]).style.right).toBe("");
  expect(defined(pins[8]).getAttribute("aria-pressed")).toBe("true");
  expect(defined(pins[8]).classList.contains("is-unpinned")).toBe(true);
  expect(defined(pins[8]).getAttribute("aria-label")).toBe(
    `「列名9」の列をピン止め${UNPINNED_SUFFIX}`,
  );
  expect(defined(pins[8]).getAttribute("title")).toBe(
    `「列名9」の列をピン止め${UNPINNED_SUFFIX}`,
  );
  expect(defined(pins[0]).classList.contains("is-unpinned")).toBe(false);
  expect(defined(pins[2]).classList.contains("is-unpinned")).toBe(false);
  // 実行・検証: 幅を広げると 9 列目も留まる
  setRootWidth({ root, width: 800 });
  await vi.waitFor(() => {
    expect(getComputedStyle(defined(cells[8])).position).toBe("sticky");
  });
  expect(defined(pins[8]).classList.contains("is-unpinned")).toBe(false);
  expect(defined(pins[8]).getAttribute("aria-label")).toBe(
    "「列名9」の列をピン止め",
  );
  // 実行・検証: 幅を戻すと 9 列目は再び留まらない
  setRootWidth({ root, width: 390 });
  await vi.waitFor(() => {
    expect(getComputedStyle(defined(cells[8])).position).not.toBe("sticky");
  });
  expect(defined(pins[8]).classList.contains("is-unpinned")).toBe(true);
});

// through の表は、押した列までのうち収まる列だけを留め、押した列のボタンを留まっていない状態にする（正常系）
test("test_attach_tables_when_pinned_through_exceed_visible_width", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(evenTable());
  setRootWidth({ root, width: 390 });
  detachers.push(attachTables({ root, options: { pinMode: "through" } }));
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  const scroller = root.querySelector<HTMLElement>(".mdmark-table-scroll");
  const pins = root.querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  if (!table || !scroller) {
    throw new Error("表が無い");
  }
  await vi.waitFor(() => {
    expect(pins[2]?.hasAttribute("hidden")).toBe(false);
  });
  expect(headWidths({ table, columns: [0, 1, 2] })).toBeGreaterThan(
    scroller.clientWidth,
  );
  // 実行
  defined(pins[2]).click();
  // 検証
  expect(stickyColumns(table).slice(0, 4)).toEqual([true, true, false, false]);
  expect([...pins].map((pin) => pin.getAttribute("aria-pressed"))).toEqual([
    "false",
    "false",
    "true",
    ...Array.from({ length: 7 }, () => "false"),
  ]);
  expect([...pins].map((pin) => pin.classList.contains("is-unpinned"))).toEqual(
    [false, false, true, ...Array.from({ length: 7 }, () => false)],
  );
  expect(defined(pins[2]).getAttribute("aria-label")).toBe(
    `「列名3」の列までピン止め${UNPINNED_SUFFIX}`,
  );
});

// 留まっていない列があるとき、列の幅の上限は実際に留まっている列だけを引き、列を狭めて収まれば再び留める（正常系）
test("test_attach_tables_when_resized_with_unpinned", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const names = Array.from({ length: 10 }, (...[, i]) => `列${String(i + 1)}`);
  const values = names.map((...[, i]) =>
    i === 2 ? "とても長い説明の文".repeat(3).slice(0, 30) : "値",
  );
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "columns": {"列3": {"width": {"min": 20}}}} -->',
      "",
      `| ${names.join(" | ")} |`,
      `| ${names.map(() => "---").join(" | ")} |`,
      `| ${values.join(" | ")} |`,
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  setRootWidth({ root, width: 410 });
  detachers.push(attachTables({ root, options: { pinDefault: true } }));
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  const scroller = root.querySelector<HTMLElement>(".mdmark-table-scroll");
  const pins = root.querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  const handles = root.querySelectorAll<HTMLElement>(".mdmark-col-resize");
  const heads = root.querySelectorAll<HTMLTableCellElement>("thead th");
  if (!table || !scroller) {
    throw new Error("表が無い");
  }
  await vi.waitFor(() => {
    expect(pins[8]?.hasAttribute("hidden")).toBe(false);
  });
  defined(pins[2]).click();
  defined(pins[8]).click();
  defined(handles[2]).focus();
  // 検証: 狭める前は 3・9 列目が留まらず、3 列目の上限は見えている幅と最も長い行の幅の大きい方で、1 列目の幅を引かない
  const limit = Math.floor(
    scroller.clientWidth - defined(heads[0]).offsetWidth,
  );
  expect(headWidths({ table, columns: [0, 2, 8] })).toBeGreaterThan(
    scroller.clientWidth,
  );
  expect(defined(pins[8]).classList.contains("is-unpinned")).toBe(true);
  expect(defined(heads[2]).offsetWidth).toBeGreaterThan(limit);
  expect(stickyColumns(table)[2]).toBe(false);
  expect(
    Number(defined(handles[2]).getAttribute("aria-valuemax")),
  ).toBeGreaterThanOrEqual(scroller.clientWidth);
  // 実行: 3 列目が留まるまで ← キーを押す
  for (let i = 0; i < 10 && stickyColumns(table)[2] !== true; i += 1) {
    pressResizeKey({ handle: defined(handles[2]), key: "ArrowLeft" });
  }
  // 検証: 3 列目が留まり、上限は 1 列目の幅だけを引く（留まっていない 9 列目の幅は引かない）
  expect(stickyColumns(table)[2]).toBe(true);
  expect(defined(pins[8]).classList.contains("is-unpinned")).toBe(true);
  expect(defined(handles[2]).getAttribute("aria-valuemax")).toBe(String(limit));
  // 実行: 3 列目を列の最小幅まで狭める
  for (let i = 0; i < 200; i += 1) {
    if (
      defined(handles[2]).getAttribute("aria-valuenow") ===
      defined(handles[2]).getAttribute("aria-valuemin")
    ) {
      break;
    }
    pressResizeKey({ handle: defined(handles[2]), key: "ArrowLeft" });
  }
  // 検証: 収まり、9 列目が留まる
  expect(defined(handles[2]).getAttribute("aria-valuenow")).toBe(
    defined(handles[2]).getAttribute("aria-valuemin"),
  );
  expect(headWidths({ table, columns: [0, 2, 8] })).toBeLessThanOrEqual(
    scroller.clientWidth,
  );
  const cells = table.querySelector<HTMLTableRowElement>("tbody tr")?.cells;
  await vi.waitFor(() => {
    expect(cells && getComputedStyle(defined(cells[8])).position).toBe(
      "sticky",
    );
  });
  expect(defined(pins[8]).classList.contains("is-unpinned")).toBe(false);
});

// 結合した見出しの下の 1 列だけを留めると、結合したセルは留めない（正常系）
test("test_attach_tables_when_pinned_under_merged_header", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const long = "とても長い説明の文".repeat(8);
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "columns": {"備考": {"width": {"mode": "nowrap"}}}, "header": {"rows": 2}} -->',
      "",
      "| 名前 | 設定 | << | << | 備考 |",
      "| --- | --- | --- | --- | --- |",
      "| 名前 | 型 | 既定 | 必須 | 備考 |",
      `| table.pin | string | each | false | ${long} |`,
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  // 留める名前と既定の列が見えている範囲に収まる幅
  setRootWidth({ root, width: 1000 });
  detachers.push(attachTables({ root, options: { pinDefault: true } }));
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  if (!table) {
    throw new Error("表が無い");
  }
  const defaultHead = [
    ...table.querySelectorAll<HTMLTableCellElement>("thead tr:last-child th"),
  ].find((cell) => cell.textContent.includes("既定"));
  const pin =
    defaultHead?.querySelector<HTMLButtonElement>("button.mdmark-pin");
  await vi.waitFor(() => {
    expect(pin?.hasAttribute("hidden")).toBe(false);
  });
  // 実行
  pin?.click();
  // 検証
  const cells = table.querySelector<HTMLTableRowElement>("tbody tr")?.cells;
  if (!cells || !defaultHead) {
    throw new Error("セルが無い");
  }
  expect(getComputedStyle(defaultHead).position).toBe("sticky");
  expect(getComputedStyle(defined(cells[2])).position).toBe("sticky");
  expect(defined(cells[2]).style.left).toBe(
    `${String(defined(cells[0]).offsetWidth)}px`,
  );
  const groupHead = [
    ...table.querySelectorAll<HTMLTableCellElement>("thead tr:first-child th"),
  ].find((cell) => cell.textContent.includes("設定"));
  expect(groupHead && getComputedStyle(groupHead).position).not.toBe("sticky");
});

// 描いた直後に留める列を、pin・行見出し・先頭の列の順に決め、through は最も右の列まで広げる（正常系）
test("test_initial_pinned_columns", async () => {
  // 準備
  const { initialPinnedColumns } = await loadLogic();
  // 実行・検証
  expect(
    initialPinnedColumns({
      pin: [0, 2],
      rowHeadCount: 0,
      mode: "each",
      pinDefault: true,
    }),
  ).toEqual([0, 2]);
  expect(
    initialPinnedColumns({
      pin: [],
      rowHeadCount: 2,
      mode: "each",
      pinDefault: true,
    }),
  ).toEqual([0, 1]);
  expect(
    initialPinnedColumns({
      pin: [],
      rowHeadCount: 0,
      mode: "each",
      pinDefault: true,
    }),
  ).toEqual([0]);
  expect(
    initialPinnedColumns({
      pin: [2],
      rowHeadCount: 0,
      mode: "through",
      pinDefault: true,
    }),
  ).toEqual([0, 1, 2]);
});

// pinDefault が false なら pin の列だけを留め、pin が無ければ空にする（正常系）
test("test_initial_pinned_columns_when_not_pin_default", async () => {
  // 準備
  const { initialPinnedColumns } = await loadLogic();
  // 実行・検証
  expect(
    initialPinnedColumns({
      pin: [],
      rowHeadCount: 2,
      mode: "each",
      pinDefault: false,
    }),
  ).toEqual([]);
  expect(
    initialPinnedColumns({
      pin: [],
      rowHeadCount: 0,
      mode: "through",
      pinDefault: false,
    }),
  ).toEqual([]);
  expect(
    initialPinnedColumns({
      pin: [1],
      rowHeadCount: 0,
      mode: "each",
      pinDefault: false,
    }),
  ).toEqual([1]);
  expect(
    initialPinnedColumns({
      pin: [1],
      rowHeadCount: 0,
      mode: "through",
      pinDefault: false,
    }),
  ).toEqual([0, 1]);
});

// each は押した列だけを出し入れし、through は押した列までにするか解除する（正常系）
test("test_toggle_pinned_column", async () => {
  // 準備
  const { togglePinnedColumn } = await loadLogic();
  const pinned = [0];
  // 実行・検証
  expect(togglePinnedColumn({ pinned, column: 2, mode: "each" })).toEqual([
    0, 2,
  ]);
  expect(
    togglePinnedColumn({ pinned: [0, 2], column: 2, mode: "each" }),
  ).toEqual([0]);
  expect(togglePinnedColumn({ pinned, column: 2, mode: "through" })).toEqual([
    0, 1, 2,
  ]);
  expect(
    togglePinnedColumn({ pinned: [0, 1, 2], column: 2, mode: "through" }),
  ).toEqual([]);
  expect(pinned).toEqual([0]);
});

// 左右で留めた列の幅だけを足し合わせる（正常系）
test("test_pin_offsets", async () => {
  // 準備
  const { pinOffsets } = await loadLogic();
  // 実行
  const offsets = pinOffsets({
    widths: [100, 80, 60, 40, 30],
    pinned: [0, 2, 4],
  });
  // 検証
  expect(offsets.get(0)).toEqual({ start: 0, end: 90 });
  expect(offsets.get(2)).toEqual({ start: 100, end: 30 });
  expect(offsets.get(4)).toEqual({ start: 160, end: 0 });
  expect(offsets.has(1)).toBe(false);
  expect(offsets.has(3)).toBe(false);
});

// 見えている幅を超える列から右を留めない（正常系）
test("test_fit_pinned_columns", async () => {
  // 準備
  const { fitPinnedColumns } = await loadLogic();
  const widths = [125, 125, 111, 40, 40, 40, 40, 40, 143, 40];
  const pinned = [0, 2, 8];
  // 実行・検証
  expect(fitPinnedColumns({ widths, pinned, visibleWidth: 303 })).toEqual({
    fitted: [0, 2],
    unpinned: [8],
  });
  expect(fitPinnedColumns({ widths, pinned, visibleWidth: 379 })).toEqual({
    fitted: [0, 2, 8],
    unpinned: [],
  });
  expect(fitPinnedColumns({ widths, pinned, visibleWidth: 200 })).toEqual({
    fitted: [0],
    unpinned: [2, 8],
  });
});

// 超えた列より右の列は、幅が小さくても留めない（正常系）
test("test_fit_pinned_columns_when_later_column_narrow", async () => {
  // 準備
  const { fitPinnedColumns } = await loadLogic();
  // 実行
  const result = fitPinnedColumns({
    widths: [100, 200, 10],
    pinned: [0, 1, 2],
    visibleWidth: 250,
  });
  // 検証
  expect(result).toEqual({ fitted: [0], unpinned: [1, 2] });
});

// 同じ範囲と同じピン止めの側だけを許す（正常系）
test("test_can_move_column", async () => {
  // 準備
  const { canMoveColumn } = await loadLogic();
  // 実行・検証
  expect(
    canMoveColumn({
      from: { group: "0:1", pinned: false },
      to: { group: "0:1", pinned: false },
    }),
  ).toBe(true);
  expect(
    canMoveColumn({
      from: { group: "0:1", pinned: false },
      to: { group: undefined, pinned: false },
    }),
  ).toBe(false);
  expect(
    canMoveColumn({
      from: { group: undefined, pinned: true },
      to: { group: undefined, pinned: false },
    }),
  ).toBe(false);
});

// 列を前と後ろへ動かす（正常系）
test("test_move_column", async () => {
  // 準備
  const { moveColumn } = await loadLogic();
  const order = [0, 1, 2, 3];
  // 実行
  const before = moveColumn({ order, column: 3, target: 0, side: "before" });
  const after = moveColumn({ order, column: 1, target: 2, side: "after" });
  // 検証
  expect(before).toEqual([3, 0, 1, 2]);
  expect(after).toEqual([0, 2, 1, 3]);
  expect(order).toEqual([0, 1, 2, 3]);
});

// 縦に結合したセルと 2 行目のセルを選ぶ（正常系）
test("test_bottom_head_cells", async () => {
  // 準備
  const { bottomHeadCells } = await loadLogic();
  const rows = [
    [
      { rowSpan: 2, colSpan: 1 },
      { rowSpan: 1, colSpan: 2 },
    ],
    [
      { rowSpan: 1, colSpan: 1 },
      { rowSpan: 1, colSpan: 1 },
    ],
  ];
  // 実行
  const cells = bottomHeadCells(rows);
  // 検証
  expect(cells).toEqual([
    { row: 0, cell: 0 },
    { row: 1, cell: 0 },
    { row: 1, cell: 1 },
  ]);
});

// またぐセルしか無い列を undefined にする（正常系）
test("test_bottom_head_cells_when_spanning", async () => {
  // 準備
  const { bottomHeadCells } = await loadLogic();
  const rows = [
    [
      { rowSpan: 1, colSpan: 1 },
      { rowSpan: 1, colSpan: 2 },
    ],
  ];
  // 実行
  const cells = bottomHeadCells(rows);
  // 検証
  expect(cells).toEqual([{ row: 0, cell: 0 }, undefined, undefined]);
});

// 隣り合う同じ値だけを結合する（正常系）
test("test_merge_spans", async () => {
  // 準備
  const { mergeSpans } = await loadLogic();
  // 実行
  const spans = mergeSpans({
    values: [["A"], ["A"], ["B"], ["A"]],
    columns: [0],
  });
  // 検証
  expect(spans).toEqual([[2], [0], [1], [1]]);
});

// 左の列の切れ目で右の列も切る（正常系）
test("test_merge_spans_when_left_breaks", async () => {
  // 準備
  const { mergeSpans } = await loadLogic();
  // 実行
  const spans = mergeSpans({
    values: [
      ["東", "札幌"],
      ["東", "札幌"],
      ["西", "札幌"],
    ],
    columns: [0, 1],
  });
  // 検証
  expect(spans).toEqual([
    [2, 2],
    [0, 0],
    [1, 1],
  ]);
});

// 値が `undefined` のセルを結合せず、その前後で範囲を切る（正常系）
test("test_merge_spans_when_excluded", async () => {
  // 準備
  const { mergeSpans } = await loadLogic();
  // 実行
  const spans = mergeSpans({
    values: [["A"], [undefined], [undefined], ["A"], ["A"]],
    columns: [0],
  });
  // 検証
  expect(spans).toEqual([[1], [1], [1], [2], [0]]);
});

// 隣り合う範囲を 1 つに結合する（正常系）
test("test_left_merge_spans", async () => {
  // 準備
  const { leftMergeSpans } = await loadLogic();
  // 実行
  const spans = leftMergeSpans({
    starts: [0, 1, 1, 1],
    order: [0, 1, 2, 3],
    hidden: new Set(),
  });
  // 検証
  expect(spans).toEqual([1, 3, 0, 0]);
});

// 範囲の列を隠すと、残りの列のみで結合する（正常系）
test("test_left_merge_spans_when_hidden", async () => {
  // 準備
  const { leftMergeSpans } = await loadLogic();
  // 実行
  const spans = [[1], [2], [1, 2, 3]].map((hidden) =>
    leftMergeSpans({
      starts: [0, 1, 1, 1],
      order: [0, 1, 2, 3],
      hidden: new Set(hidden),
    }),
  );
  // 検証
  expect(spans).toEqual([
    [1, 0, 2, 0],
    [1, 2, 0, 0],
    [1, 0, 0, 0],
  ]);
});

// 離れた列はそれぞれ表示し、間の列を隠すと結合する（正常系）
test("test_left_merge_spans_when_separated", async () => {
  // 準備
  const { leftMergeSpans } = await loadLogic();
  // 実行
  const spans = [[], [3]].map((hidden) =>
    leftMergeSpans({
      starts: [0, 1, 1, 3],
      order: [0, 1, 3, 2],
      hidden: new Set(hidden),
    }),
  );
  // 検証
  expect(spans).toEqual([
    [1, 1, 1, 1],
    [1, 2, 0, 0],
  ]);
});

/** `+columns` の表の Markdown（列 `名前`・`状態`・`説明`）。`hide` を指定すると最初から隠す列を指定する */
const columnsTable = (hide?: string): string => {
  return [
    hide
      ? `<!-- table: {"kind": "data", "columns": {"${hide}": {"hidden": true}}} -->`
      : '<!-- table: {"kind": "data", "features": {"columns": {}}} -->',
    "",
    "| 名前 | 状態 | 説明 |",
    "| --- | --- | --- |",
    "| a | 完了 | 一つ目 |",
    "| b | 作業中 | 二つ目 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

/** テーブル設定のパネルを開き、列ごとの目のアイコンを返却する */
const columnEyes = (wrapper: HTMLElement): HTMLButtonElement[] => {
  chooseMenuItem({ root: wrapper, action: "settings" });
  return [
    ...wrapper.querySelectorAll<HTMLButtonElement>(
      ".mdmark-table-settings button.mdmark-table-settings-eye",
    ),
  ];
};

// 階層の表のコピーに畳んだ行を含め、キーを全体のパスで記載し、補った行を含めない（正常系）
test("test_attach_tables_when_tree_copied", async () => {
  // 準備
  const writeText = vi.fn<(text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  stubClipboard(writeText);
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"copy": {}}, "tree": {"key": {"column": "キー"}}} -->',
      "",
      "| キー | 説明 |",
      "| --- | --- |",
      "| features.table | 表の機能 |",
      "| aliases[].id | 別名の ID |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  findButton({
    root,
    selector: 'tr[data-path="aliases[]"] button.mdmark-tree-toggle',
  }).click();
  // 実行
  chooseCopyFormat({ root, format: "markdown" });
  // 検証
  await vi.waitFor(() => {
    expect(writeText).toHaveBeenCalledTimes(1);
  });
  expect(writeText).toHaveBeenCalledWith(
    "| キー | 説明 |\n| --- | --- |\n| features.table | 表の機能 |\n| aliases[].id | 別名の ID |",
  );
});

// 列の表示を切り替えるたびに、表の番号と隠している列の見出しで通知する（正常系）
test("test_attach_tables_when_columns_notified", async () => {
  // 準備: 1 つ目は削除したブロックの中、2 つ目は 3 列目を隠した表、3 つ目は隠していない表
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [columnsTable(), columnsTable("説明"), columnsTable()].join("\n"),
  );
  const wrappers = [...root.querySelectorAll<HTMLElement>(".mdmark-table")];
  const deleted = document.createElement("div");
  deleted.className = "mdmark-diff-block";
  deleted.dataset["kind"] = "del";
  wrappers[0]?.before(deleted);
  deleted.append(wrappers[0] as HTMLElement);
  const third = wrappers[2];
  if (!third) {
    throw new Error("3 つ目の表が無い");
  }
  const onColumnsChange = vi.fn();
  // 実行・検証: 付けた時点では通知しない
  detachers.push(attachTables({ root, options: { onColumnsChange } }));
  expect(onColumnsChange).not.toHaveBeenCalled();
  // 実行・検証: 3 つ目の表のテーブル設定で `状態` を目のアイコンで隠す
  const thirdEyes = columnEyes(third);
  thirdEyes[1]?.click();
  expect(onColumnsChange).toHaveBeenLastCalledWith({
    tableIndex: 1,
    hidden: ["状態"],
  });
  // 実行・検証: もう一度押して表示する
  thirdEyes[1]?.click();
  expect(onColumnsChange).toHaveBeenLastCalledWith({
    tableIndex: 1,
    hidden: [],
  });
  expect(onColumnsChange).toHaveBeenCalledTimes(2);
});

// 通知が例外を投げても列の表示を切り替える（異常系）
test("test_attach_tables_when_columns_callback_throws", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(columnsTable());
  const error = new Error("通知の失敗");
  const onColumnsChange = vi.fn(() => {
    throw error;
  });
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  detachers.push(attachTables({ root, options: { onColumnsChange } }));
  // 実行: 2 列目を目のアイコンで隠す
  columnEyes(root)[1]?.click();
  // 検証
  for (const cell of columnCells({ root, column: 1 })) {
    expect(cell.hasAttribute("hidden")).toBe(true);
  }
  expect(onColumnsChange).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(
    expect.any(String),
    "onColumnsChange",
    error,
  );
});

/** 表のメニューのボタンのバッジの文字（隠していれば null） */
const badgeText = (root: HTMLElement): string | null => {
  const badge = root.querySelector<HTMLElement>(
    "button.mdmark-table-menu .mdmark-table-tool-badge",
  );
  return badge && !badge.hidden ? badge.textContent : null;
};

/** 表のメニューのボタンのスクリーンリーダー向けの名前 */
const toggleName = (root: HTMLElement): string => {
  return menuLabel(root);
};

/** テーブル設定のパネルの、元の位置 `column` の列の目のアイコンを押す */
const clickEye = ({
  root,
  column,
}: {
  root: HTMLElement;
  column: number;
}): void => {
  findButton({
    root,
    selector: `.mdmark-table-settings-item[data-column="${String(column)}"] button.mdmark-table-settings-eye`,
  }).click();
};

// 列の表示を切り替えるたびにバッジとスクリーンリーダー向けの名前を書き換える（正常系）
test("test_attach_tables_when_columns_badge", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "columns": {"説明": {"hidden": true}}} -->',
      "",
      "| 名前 | 説明 | 更新日 |",
      "| --- | --- | --- |",
      "| りんご | 描画を速くする | 2026-10-01 |",
      "| みかん | 印刷を修正する | 2026-10-10 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  // 実行・検証: 付けた直後
  detachers.push(attachTables({ root }));
  expect(badgeText(root)).toBe("1");
  expect(toggleName(root)).toBe("表のメニュー・1 列を非表示");
  const toggle = findButton({ root, selector: "button.mdmark-table-menu" });
  chooseMenuItem({ root, action: "settings" });
  // 実行・検証: 2 列目を表示する
  clickEye({ root, column: 1 });
  expect(badgeText(root)).toBeNull();
  expect(toggle.classList.contains("is-active")).toBe(false);
  expect(toggleName(root)).toBe("表のメニュー");
  // 実行・検証: 2 列目と 3 列目を隠す
  clickEye({ root, column: 1 });
  clickEye({ root, column: 2 });
  expect(badgeText(root)).toBe("2");
  expect(toggleName(root)).toBe("表のメニュー・2 列を非表示");
  // 実行・検証: 3 列目を表示する
  clickEye({ root, column: 2 });
  expect(badgeText(root)).toBe("1");
});

// 包む要素がはみ出す間だけピン止めを適用する（正常系）
test("test_attach_tables_when_scroll_wrapper", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const wide = Array.from(
    { length: 12 },
    (...[, i]) => `列${String(i + 1)}の見出し`,
  );
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 数量 |",
      "| --- | --- |",
      "| りんご | 3 |",
      "",
      "<!-- /table -->",
      "",
      '<!-- table: {"kind": "data"} -->',
      "",
      `| ${wide.join(" | ")} |`,
      `| ${wide.map(() => "---").join(" | ")} |`,
      `| ${wide.map((...[, i]) => `値${String(i + 1)}の長い文字`).join(" | ")} |`,
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  root.style.width = "1000px";
  // 実行
  detachers.push(attachTables({ root }));
  // 検証
  const [narrow, many] = [
    ...root.querySelectorAll<HTMLElement>(".mdmark-table"),
  ];
  const narrowScroll = narrow?.querySelector<HTMLElement>(
    ".mdmark-table-scroll",
  );
  const manyScroll = many?.querySelector<HTMLElement>(".mdmark-table-scroll");
  if (!narrow || !many || !narrowScroll || !manyScroll) {
    throw new Error("表か包む要素が無い");
  }
  expect(
    [...narrow.querySelectorAll<HTMLElement>("button.mdmark-pin")].every(
      (pin) => pin.hidden,
    ),
  ).toBe(true);
  const table = narrow.querySelector("table");
  expect(table?.getBoundingClientRect().width ?? 0).toBeLessThan(
    narrowScroll.getBoundingClientRect().width,
  );
  expect(narrowScroll.scrollWidth).toBeLessThanOrEqual(
    narrowScroll.clientWidth,
  );
  expect(
    [...many.querySelectorAll<HTMLElement>("button.mdmark-pin")].some(
      (pin) => !pin.hidden,
    ),
  ).toBe(true);
  expect(manyScroll.scrollWidth).toBeGreaterThan(manyScroll.clientWidth);
});

// 最小幅と上限の間に収める（正常系）
test("test_clamp_column_width", async () => {
  // 準備
  const { clampColumnWidth } = await loadLogic();
  // 実行・検証
  expect(clampColumnWidth({ width: 50, min: 100, max: 300 })).toBe(100);
  expect(clampColumnWidth({ width: 200, min: 100, max: 300 })).toBe(200);
  expect(clampColumnWidth({ width: 400, min: 100, max: 300 })).toBe(300);
  expect(clampColumnWidth({ width: 200, min: 100, max: 80 })).toBe(100);
});

// ほかに留めた列の幅だけを引く（正常系）
test("test_column_width_limit", async () => {
  // 準備
  const { columnWidthLimit } = await loadLogic();
  const base = { visibleWidth: 300, widths: [100, 80, 60], pinned: [0, 2] };
  // 実行・検証: はみ出しているとき
  expect(columnWidthLimit({ ...base, overflowing: true, column: 0 })).toBe(240);
  expect(columnWidthLimit({ ...base, overflowing: true, column: 1 })).toBe(300);
  // 実行・検証: はみ出していないとき
  expect(columnWidthLimit({ ...base, overflowing: false, column: 0 })).toBe(
    300,
  );
  expect(columnWidthLimit({ ...base, overflowing: false, column: 1 })).toBe(
    300,
  );
});

// 留まっていない列は、見える幅と最も長い行の幅の大きい方を上限にする（正常系）
test("test_column_width_limit_when_natural", async () => {
  // 準備
  const { columnWidthLimit } = await loadLogic();
  const base = {
    visibleWidth: 360,
    overflowing: true,
    widths: [96, 288, 288],
    pinned: [0],
  };
  // 実行・検証
  expect(columnWidthLimit({ ...base, column: 1, natural: 1900 })).toBe(1900);
  expect(columnWidthLimit({ ...base, column: 1, natural: 200 })).toBe(360);
  expect(columnWidthLimit({ ...base, column: 0, natural: 1900 })).toBe(360);
});

/** つまみにキーを送信する */
const pressResizeKey = ({
  handle,
  key,
}: {
  handle: HTMLElement;
  key: string;
}): void => {
  handle.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
};

// resize の表は、留めた列の幅を変えると留める位置を計算し直し、上限で止める（正常系）
test("test_attach_tables_when_column_resized", async () => {
  // 準備
  addStyles();
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(
    () => undefined,
  );
  const { attachTables } = await loadTables();
  // 列名が短く、留めた 1 列目と 3 列目の幅の合計が見えている幅に収まる 10 列の表
  const names = Array.from({ length: 10 }, (...[, i]) => `列${String(i + 1)}`);
  const { root } = createRoot(
    [
      `| ${names.join(" | ")} |`,
      `| ${names.map(() => "---").join(" | ")} |`,
      `| ${names.map((...[, i]) => `値${String(i + 1)}`).join(" | ")} |`,
      "",
    ].join("\n"),
  );
  setRootWidth({ root, width: 320 });
  detachers.push(attachTables({ root, options: { pinDefault: true } }));
  const table = root.querySelector<HTMLElement>(".mdmark-table");
  const scroll = root.querySelector<HTMLElement>(".mdmark-table-scroll");
  const pins = root.querySelectorAll<HTMLButtonElement>("button.mdmark-pin");
  const handles = root.querySelectorAll<HTMLElement>(".mdmark-col-resize");
  const heads = root.querySelectorAll<HTMLTableCellElement>("thead th");
  if (!table || !scroll) {
    throw new Error("表が無い");
  }
  expect(table.dataset["features"]?.split(" ")).toContain("resize");
  await vi.waitFor(() => {
    expect(pins[2]?.hasAttribute("hidden")).toBe(false);
  });
  defined(pins[2]).click();
  // 実行: 1 列目のつまみで → を押す
  pressResizeKey({ handle: defined(handles[0]), key: "ArrowRight" });
  // 検証: 3 列目は広げた 1 列目の右に留まる
  const third = table.querySelector<HTMLTableRowElement>("tbody tr")?.cells[2];
  expect(third?.style.left).toBe(`${String(defined(heads[0]).offsetWidth)}px`);
  // 実行: 1 列目のつまみを右へ 2000px ドラッグする
  const rect = defined(handles[0]).getBoundingClientRect();
  const init = { bubbles: true, cancelable: true, pointerId: 1 };
  defined(handles[0]).dispatchEvent(
    new PointerEvent("pointerdown", { ...init, clientX: rect.left }),
  );
  defined(handles[0]).dispatchEvent(
    new PointerEvent("pointermove", { ...init, clientX: rect.left + 2000 }),
  );
  defined(handles[0]).dispatchEvent(
    new PointerEvent("pointerup", { ...init, clientX: rect.left + 2000 }),
  );
  // 検証: 上限で止まる
  expect(defined(heads[0]).offsetWidth).toBeLessThanOrEqual(
    scroll.clientWidth - defined(heads[2]).offsetWidth,
  );
  expect(defined(handles[0]).getAttribute("aria-valuenow")).toBe(
    defined(handles[0]).getAttribute("aria-valuemax"),
  ); // 実行・検証: 3 列目のつまみにフォーカスすると、広げた 1 列目の幅を引いた上限になる
  defined(handles[2]).focus();
  expect(defined(handles[2]).getAttribute("aria-valuemax")).toBe(
    String(Math.floor(scroll.clientWidth - defined(heads[0]).offsetWidth)),
  );
});

// resize を持たない表には、つまみの操作を付けない（正常系）
test("test_attach_tables_when_resize_off", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    dataTable({ values: ["10", "2", "33"] }).replace(
      '<!-- table: {"kind": "data"} -->',
      '<!-- table: {"kind": "data", "features": {"resize": {"enabled": false}}} -->',
    ),
  );
  // 実行
  detachers.push(attachTables({ root }));
  // 検証
  expect(root.querySelector(".mdmark-col-resize")).toBeNull();
});
// 狭い幅でも最終列を畳まず、列の幅を自動で決めてから、はみ出す表にピン止めを付ける（正常系）
test("test_attach_tables_when_auto_width", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    `<!-- table: {"kind": "data"} -->\n\n${FOLDABLE_TABLE}\n<!-- /table -->\n`,
  );
  setRootWidth({ root, width: 390 });
  // 実行
  detachers.push(attachTables({ root, options: { pinDefault: true } }));
  // 検証
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  const table = wrapper?.querySelector("table");
  const scroller = wrapper?.querySelector<HTMLElement>(".mdmark-table-scroll");
  if (!wrapper || !table || !scroller) {
    throw new Error("表が無い");
  }
  expect(wrapper.dataset["long"]).toBe("2");
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  const lastCells = [
    ...table.querySelectorAll<HTMLElement>("tbody td:last-child"),
  ];
  expect(
    lastCells.every((cell) => getComputedStyle(cell).display !== "none"),
  ).toBe(true);
  expect(
    root.querySelector(".mdmark-fold-toggle, .mdmark-fold-col"),
  ).toBeNull();
  expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
  await vi.waitFor(() => {
    expect(
      getComputedStyle(defined(defined(table.rows[1]).cells[0])).position,
    ).toBe("sticky");
  });
});

// 列を隠しても、残った列の幅を変えない（正常系）
test("test_attach_tables_when_column_hidden_keeps_widths", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    `<!-- table: {"kind": "data", "features": {"columns": {"enabled": true}}} -->\n\n${FOLDABLE_TABLE}\n<!-- /table -->\n`,
  );
  setRootWidth({ root, width: 1280 });
  detachers.push(attachTables({ root }));
  const table = root.querySelector<HTMLTableElement>(".mdmark-table table");
  if (!table) {
    throw new Error("表が無い");
  }
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  const heads = [...table.querySelectorAll<HTMLElement>("thead th")];
  const before = heads.map((th) => th.offsetWidth);
  // 実行: 状態の列を隠す
  clickEye({ root, column: 1 });
  // 検証: 残った名前・説明の列の幅は隠す前と同じ
  expect(heads[1]?.hidden).toBe(true);
  for (const column of [0, 2]) {
    expect(
      Math.abs((heads[column]?.offsetWidth ?? 0) - (before[column] ?? 0)),
    ).toBeLessThanOrEqual(1);
  }
});

// つまみで列の幅を変えた後と戻した後に、列の幅を決め直す（正常系）
test("test_attach_tables_when_resized_refreshes_width", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    `<!-- table: {"kind": "data"} -->\n\n${FOLDABLE_TABLE}\n<!-- /table -->\n`,
  );
  setRootWidth({ root, width: 1280 });
  detachers.push(attachTables({ root }));
  const table = root.querySelector<HTMLTableElement>(".mdmark-table table");
  const handle = root.querySelector<HTMLElement>(".mdmark-col-resize");
  const nameHead = root.querySelector<HTMLElement>("thead th");
  if (!table || !handle || !nameHead) {
    throw new Error("表かつまみが無い");
  }
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  // 実行: 名前の列のつまみで → を 2 回押す
  pressResizeKey({ handle, key: "ArrowRight" });
  pressResizeKey({ handle, key: "ArrowRight" });
  // 検証: 名前の列は自動の幅を持たず、表の幅の合計に広げた幅が入る
  await vi.waitFor(() => {
    expect(nameHead.style.getPropertyValue("--mdmark-auto-width")).toBe("");
  });
  const sum = [...table.querySelectorAll<HTMLElement>("thead th")].reduce(
    (...[total, th]) => total + th.offsetWidth,
    0,
  );
  expect(
    Number.parseFloat(
      table.style.getPropertyValue("--mdmark-auto-table-width"),
    ),
  ).toBeCloseTo(sum, -1);
  // 実行: Enter で戻す
  pressResizeKey({ handle, key: "Enter" });
  // 検証: 名前の列に自動の幅が入り直す
  await vi.waitFor(() => {
    expect(nameHead.style.getPropertyValue("--mdmark-auto-width")).not.toBe("");
  });
});

/** 列のキーを持つ 4 列・5 行の data の表を描き、表の操作を付けた要素。`features` は既定の機能に加える機能 */
const keyedTable = async ({
  columns,
  features = [],
  onStateChange,
}: {
  columns: Array<{ key: string; title: string }>;
  features?: string[];
  onStateChange?: () => void;
}): Promise<{ root: HTMLElement; wrapper: HTMLElement }> => {
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const { attachTables } = await loadTables();
  const values: Record<string, string[]> = {
    title: ["設計", "列の幅", "並べ替え", "ピン止め", "行を押す"],
    state: ["未着手", "進行中", "進行中", "完了", "未着手"],
    owner: ["佐藤", "鈴木", "佐藤", "田中", "鈴木"],
    updated: [
      "2026-11-20",
      "2026-11-22",
      "2026-11-18",
      "2026-11-15",
      "2026-11-21",
    ],
  };
  const options = {
    kind: "data" as const,
    features: ["sort", "pin", "filter", "columns", ...features],
    columns: columns.map((column) => column.title),
    columnKeys: columns.map((column) => column.key),
    rows: defined(values["title"]).map((...[, row]) =>
      columns.map((column) => values[column.key]?.[row] ?? ""),
    ),
    filters: columns.flatMap((...[column, index]) =>
      column.key === "state"
        ? [{ column: index, kind: "select" as const }]
        : [],
    ),
  };
  // 記法の表と同じく、操作を付ける前の表を囲みの中に配置する
  const root = createRootFromHtml(
    renderTable({ ...options, body: renderPlainTable(options) }),
  );
  detachers.push(attachTables({ root, options: { onStateChange } }));
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  return { root, wrapper };
};

/** 4 列（タイトル・状態・担当・更新日）の列のキーと列名 */
const keyedColumns = [
  { key: "title", title: "タイトル" },
  { key: "state", title: "状態" },
  { key: "owner", title: "担当" },
  { key: "updated", title: "更新日" },
];

/** 4 列の表で、更新日を降順に並べ、状態を 進行中 に絞り込み、担当を隠す */
const operateKeyedTable = (root: HTMLElement): void => {
  const updated = root
    .querySelectorAll("thead th")[3]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort");
  updated?.click();
  root.querySelector<HTMLButtonElement>(".mdmark-filter")?.click();
  const drawer = root.querySelector<HTMLElement>(
    ".mdmark-filter-drawer:not([hidden])",
  );
  if (drawer) {
    findCheckbox({ drawer, text: "進行中" }).click();
  }
  chooseMenuItem({ root, action: "settings" });
  const eye = root.querySelector<HTMLButtonElement>(
    '[data-column="2"] button[aria-pressed]',
  );
  eye?.click();
};

// 操作した状態を列のキーで記録する（正常系）
test("test_capture_table_state", async () => {
  // 準備
  const { captureTableState } = await loadTables();
  const { root, wrapper } = await keyedTable({ columns: keyedColumns });
  operateKeyedTable(root);
  // 実行
  const state = captureTableState(wrapper);
  // 検証
  expect(state.sort).toEqual({ key: "updated", direction: "descending" });
  expect(state.filters.map((filter) => filter.key)).toEqual(["state"]);
  expect(JSON.stringify(state.filters[0]?.value)).toContain("進行中");
  expect(state.hidden).toEqual(["owner"]);
});

// 幅を変えた列を隠しても、変えた幅を記録する（正常系）
test("test_capture_table_state_when_resized_column_hidden", async () => {
  // 準備
  addStyles();
  const { attachTables, captureTableState } = await loadTables();
  const keyed = await keyedTable({
    columns: keyedColumns,
    features: ["resize"],
  });
  setRootWidth({ root: keyed.root, width: 800 });
  const narrow = await createNarrowRoot(["resize"]);
  setRootWidth({ root: narrow, width: 900 });
  detachers.push(
    attachTables({ root: narrow, options: { narrowTarget: narrow } }),
  );
  await nextFrames();
  const narrowWrapper = defined(
    narrow.querySelector<HTMLElement>(".mdmark-table"),
  );
  // 実行: 担当の列を広げてから、テーブル設定と狭い幅のそれぞれで隠す
  pressWidthKey({ root: keyed.root, column: 2, key: "ArrowRight" });
  pressWidthKey({ root: narrow, column: 2, key: "ArrowRight" });
  const before = [keyed.wrapper, narrowWrapper].map(
    (wrapper) => captureTableState(wrapper).widths,
  );
  clickEye({ root: keyed.root, column: 2 });
  setRootWidth({ root: narrow, width: 390 });
  await vi.waitFor(() => {
    expect(narrowHiddenCount(narrow)).toBeGreaterThan(0);
  });
  const after = [keyed.wrapper, narrowWrapper].map(
    (wrapper) => captureTableState(wrapper).widths,
  );
  // 検証
  expect(before.map((widths) => widths.map(({ key }) => key))).toEqual([
    ["owner"],
    ["owner"],
  ]);
  expect(after).toEqual(before);
});

// 描き直した表に記録した状態を戻す（正常系）
test("test_restore_table_state", async () => {
  // 準備
  const { captureTableState, restoreTableState } = await loadTables();
  const first = await keyedTable({ columns: keyedColumns });
  operateKeyedTable(first.root);
  const state = captureTableState(first.wrapper);
  const second = await keyedTable({ columns: keyedColumns });
  // 実行
  restoreTableState({ wrapper: second.wrapper, state });
  // 検証
  expect(
    second.root.querySelectorAll("thead th")[3]?.getAttribute("aria-sort"),
  ).toBe("descending");
  expect(
    bodyRows(second.root)
      .filter((row) => !row.hidden)
      .map((row) => row.children[1]?.textContent),
  ).toEqual(["進行中", "進行中"]);
  expect(
    elementOf({
      value: second.root.querySelectorAll("thead th")[2],
      type: HTMLElement,
    }).hidden,
  ).toBe(true);
});

// 今の表に無い列の状態は無視する（正常系）
test("test_restore_table_state_when_column_removed", async () => {
  // 準備
  const { restoreTableState } = await loadTables();
  const { root, wrapper } = await keyedTable({
    columns: keyedColumns.slice(0, 3),
  });
  const before = bodyRows(root).map((row) => row.children[0]?.textContent);
  // 実行
  const call = () => {
    restoreTableState({
      wrapper,
      state: {
        sort: { key: "updated", direction: "descending" },
        filters: [],
        hidden: [],
        order: [],
        widths: [],
        pinned: [],
        page: 1,
      },
    });
  };
  // 検証
  expect(call).not.toThrow();
  expect(bodyRows(root).map((row) => row.children[0]?.textContent)).toEqual(
    before,
  );
});

/** 3 列 3 行の表を、指定した `features` の表のマーカーで囲んだ Markdown */
const menuTable = (features: string[]): string => {
  const json = Object.fromEntries(features.map((name) => [name, {}]));
  return [
    `<!-- table: {"kind": "data", "features": ${JSON.stringify(json)}} -->`,
    "",
    "| 名前 | 説明 | 更新日 |",
    "| --- | --- | --- |",
    "| りんご | 描画を速くする | 2026-10-01 |",
    "| みかん | 印刷を修正する | 2026-10-10 |",
    "| りんご飴 | 描画の崩れを修正する | 2026-10-20 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

// 表のメニューを開閉し、最初の項目へフォーカスを移し、Esc と外で閉じる（正常系）
test("test_attach_tables_when_menu_opened", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    `${menuTable(["count", "columns", "copy"])}\n${menuTable(["count"])}`,
  );
  detachers.push(attachTables({ root }));
  const [first, second] = [
    ...root.querySelectorAll<HTMLElement>(":scope .mdmark-table"),
  ];
  if (!first || !second) {
    throw new Error("表が 2 つ無い");
  }
  const pressEscape = (): void => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  };
  // 実行・検証: 1 つ目の表のメニューを開く
  const button = findButton({
    root: first,
    selector: "button.mdmark-table-menu",
  });
  const panel = findButtonLike({
    parent: first,
    selector: ".mdmark-table-menu-panel",
  });
  button.click();
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(panel.hasAttribute("hidden")).toBe(false);
  expect(document.activeElement).toBe(
    first.querySelector(
      'button.mdmark-table-menu-item[data-action="settings"]',
    ),
  );
  // 実行・検証: Esc で閉じてボタンへフォーカスを戻す
  pressEscape();
  expect(panel.hasAttribute("hidden")).toBe(true);
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(button);
  // 実行・検証: メニューの外を押すと閉じる
  button.click();
  document.body.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true }),
  );
  expect(panel.hasAttribute("hidden")).toBe(true);
  // 実行・検証: 項目の無いメニューはメニューそのものへフォーカスを移す
  const countOnly = findButton({
    root: second,
    selector: "button.mdmark-table-menu",
  });
  const countPanel = findButtonLike({
    parent: second,
    selector: ".mdmark-table-menu-panel",
  });
  countOnly.click();
  expect(countPanel.getAttribute("tabindex")).toBe("-1");
  expect(document.activeElement).toBe(countPanel);
  pressEscape();
  expect(countPanel.hasAttribute("hidden")).toBe(true);
  expect(document.activeElement).toBe(countOnly);
});

// 最後の列を隠すと、表のメニューのボタンの余白を取る列を付け直す（正常系）
test("test_attach_tables_when_menu_space_moved", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const { root } = createRoot(menuTable(["columns"]));
  setRootWidth({ root, width: 900 });
  detachers.push(attachTables({ root }));
  const spaced = (): number[] =>
    [...root.querySelectorAll<HTMLElement>("thead th")].flatMap(
      (...[cell, index]) =>
        cell.classList.contains("mdmark-th-menu-space") ? [index] : [],
    );
  // 実行・検証: 付けた直後は 3 列目
  expect(spaced()).toEqual([2]);
  // 実行・検証: 3 列目を隠すと 2 列目
  chooseMenuItem({ root, action: "settings" });
  clickEye({ root, column: 2 });
  expect(spaced()).toEqual([1]);
  // 実行・検証: 3 列目を出すと 3 列目に戻る
  clickEye({ root, column: 2 });
  expect(spaced()).toEqual([2]);
});

/** 部品設計の状態 ArrayValues の表（タグの列が値の配列）を描いて操作を付ける */
const arrayTable = async ({
  onStateChange,
}: {
  onStateChange?: () => void;
} = {}): Promise<{ root: HTMLElement; wrapper: HTMLElement }> => {
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const { attachTables } = await loadTables();
  const chips = (values: string[]) =>
    values
      .map((value) => `<span class="mdmark-cell-chip">${value}</span>`)
      .join("");
  const tableOptions = {
    kind: "data" as const,
    features: ["sort", "pin", "filter", "columns", "resize"],
    columns: ["タイトル", "状態", "担当", "更新日", "タグ"],
    columnKeys: ["title", "state", "owner", "updated", "tags"],
    rows: [
      ["設計", "未着手", "佐藤", "2026-11-20", chips(["設計", "表"])],
      ["実装", "進行中", "鈴木", "2026-11-22", chips(["表"])],
      ["取り下げた案", "完了", "佐藤", "2026-11-18", chips(["設計"])],
      ["ピン止め", "完了", "田中", "2026-11-15", ""],
      ["行を押す", "未着手", "鈴木", "2026-11-21", chips(["設計", "表", "図"])],
    ],
    filters: [{ column: 4, kind: "select" as const, match: "any" as const }],
    arrayColumns: [4],
  };
  const root = createRootFromHtml(
    renderTable(
      unchecked<Parameters<typeof renderTable>[0]>({
        ...tableOptions,
        body: renderPlainTable(tableOptions),
      }),
    ),
  );
  detachers.push(attachTables({ root, options: { onStateChange } }));
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  return { root, wrapper };
};

/** 表示している本文の行のタイトル */
const shownTitles = (root: HTMLElement): string[] => {
  return bodyRows(root)
    .filter((row) => !row.hidden)
    .map((row) => row.cells[0]?.textContent ?? "");
};

/** タグのドロワーを開いて設計・表を選び、全てを含むを押す */
const filterTagsAll = (root: HTMLElement): HTMLElement => {
  const { drawer } = openDrawer(root);
  findCheckbox({ drawer, text: "設計" }).click();
  findCheckbox({ drawer, text: "表" }).click();
  findButton({
    root: drawer,
    selector: '.mdmark-filter-match [data-match="all"]',
  }).click();
  return drawer;
};

// 配列の値の列はチップごとの値を候補にし、どれか・全てで絞り込む（正常系）
test("test_attach_tables_when_array_column_filtered", async () => {
  // 準備
  const { root } = await arrayTable();
  // 実行
  const { drawer } = openDrawer(root);
  const candidates = [
    ...drawer.querySelectorAll(".mdmark-filter-options label"),
  ].map((label) => label.textContent.trim());
  findCheckbox({ drawer, text: "設計" }).click();
  findCheckbox({ drawer, text: "表" }).click();
  const anyRows = shownTitles(root);
  const all = findButton({
    root: drawer,
    selector: '.mdmark-filter-match [data-match="all"]',
  });
  all.click();
  // 検証
  expect(candidates).toEqual(["設計", "表", "図"]);
  expect(anyRows).toHaveLength(4);
  expect(shownTitles(root)).toEqual(["設計", "行を押す"]);
  expect(all.getAttribute("aria-pressed")).toBe("true");
});

// 利用者の操作ごとに onStateChange を 1 回呼ぶ（正常系）
test("test_attach_tables_when_state_changed", async () => {
  // 準備
  const { captureTableState, restoreTableState } = await loadTables();
  const onStateChange = vi.fn();
  const { root, wrapper } = await arrayTable({ onStateChange });
  root.style.width = "1280px";
  const table = root.querySelector("table");
  await vi.waitFor(() => {
    expect(table?.hasAttribute("data-auto-width")).toBe(true);
  });
  // 実行: 並べ替え・絞り込み・ピン止め・列を隠す
  root
    .querySelectorAll("thead th")[3]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort")
    ?.click();
  const { drawer } = openDrawer(root);
  findCheckbox({ drawer, text: "設計" }).click();
  root.querySelector<HTMLButtonElement>("thead th .mdmark-pin")?.click();
  chooseMenuItem({ root, action: "settings" });
  root
    .querySelector<HTMLButtonElement>('[data-column="2"] button[aria-pressed]')
    ?.click();
  // 実行: 列の幅のつまみをドラッグする
  const handle = root.querySelector<HTMLElement>(
    "thead th > .mdmark-col-resize",
  );
  if (handle) {
    const rect = handle.getBoundingClientRect();
    const init = {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
    };
    const y = rect.top + rect.height / 2;
    const x = rect.left + rect.width / 2;
    handle.dispatchEvent(
      new PointerEvent("pointerdown", { ...init, clientX: x, clientY: y }),
    );
    for (const step of [1, 2, 3]) {
      handle.dispatchEvent(
        new PointerEvent("pointermove", {
          ...init,
          clientX: x + step * 10,
          clientY: y,
        }),
      );
    }
    handle.dispatchEvent(
      new PointerEvent("pointerup", { ...init, clientX: x + 30, clientY: y }),
    );
  }
  const afterOperations = onStateChange.mock.calls.length;
  // 実行: 状態を戻す
  restoreTableState({ wrapper, state: captureTableState(wrapper) });
  // 検証
  expect(afterOperations).toBe(5);
  expect(onStateChange).toHaveBeenCalledTimes(5);
});

// 配列の値の列の絞り込みの方法を記録し、戻す（正常系）
test("test_capture_table_state_when_array_column", async () => {
  // 準備
  const { captureTableState, restoreTableState } = await loadTables();
  const first = await arrayTable();
  filterTagsAll(first.root);
  // 実行
  const state = captureTableState(first.wrapper);
  const second = await arrayTable();
  restoreTableState({ wrapper: second.wrapper, state });
  // 検証
  expect(state.filters).toEqual([
    { key: "tags", value: { values: ["設計", "表"], match: "all" } },
  ]);
  expect(shownTitles(second.root)).toEqual(["設計", "行を押す"]);
  expect(
    second.root
      .querySelector('.mdmark-filter-match [data-match="all"]')
      ?.getAttribute("aria-pressed"),
  ).toBe("true");
});

/** 担当と更新日を 767px 以下で隠す 4 列の表を描く。`features` は既定の機能に加える機能 */
const createNarrowRoot = async (
  features: string[] = [],
): Promise<HTMLElement> => {
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const tableOptions = {
    kind: "data" as const,
    features: ["sort", "pin", "filter", "columns", ...features],
    columns: ["タイトル", "状態", "担当", "更新日"],
    columnKeys: ["title", "state", "owner", "updated"],
    rows: [
      ["列の幅を広げる", "進行中", "佐藤", "2026-11-20"],
      ["狭い幅で列を隠す", "未着手", "鈴木", "2026-11-28"],
    ],
    narrowHide: [
      { column: 2, maxWidth: 767 },
      { column: 3, maxWidth: 767 },
    ],
  };
  return createRootFromHtml(
    renderTable(
      unchecked<Parameters<typeof renderTable>[0]>({
        ...tableOptions,
        body: renderPlainTable(
          unchecked<Parameters<typeof renderTable>[0]>(tableOptions),
        ),
      }),
    ),
  );
};

/** 担当と更新日を 767px 以下で隠す 4 列の表を、中身の幅が 767px を超える `narrowTarget`（幅 900px。描く先の余白を除いても広い） の中で付ける */
const narrowTable = async ({
  onStateChange,
}: {
  onStateChange?: () => void;
} = {}): Promise<{
  root: HTMLElement;
  wrapper: HTMLElement;
  target: HTMLElement;
}> => {
  addStyles();
  const { attachTables } = await loadTables();
  const root = await createNarrowRoot();
  setRootWidth({ root, width: 900 });
  detachers.push(
    attachTables({ root, options: { onStateChange, narrowTarget: root } }),
  );
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  await nextFrames();
  return { root, wrapper, target: root };
};

/** 列の位置の見出し・本文のセル */
const cellsOfColumn = ({
  root,
  column,
}: {
  root: HTMLElement;
  column: number;
}): HTMLElement[] => {
  return [
    ...root.querySelectorAll<HTMLElement>(
      `.mdmark-table table :is(th, td)[data-col="${String(column)}"]`,
    ),
  ];
};

/** 狭い幅で隠れているセルの数 */
const narrowHiddenCount = (root: HTMLElement): number =>
  root.querySelectorAll(".is-narrow-hidden").length;

// 通知を待たずに、今の幅で狭い幅の列を隠す（正常系）
test.each([
  { boxSizing: "content-box", width: 390 },
  // 左右の余白を除いた中身の幅は 740px で、しきい値の 767px 以下
  { boxSizing: "border-box", width: 780 },
])("test_hide_narrow_columns_steps ($boxSizing)", async (style) => {
  // 準備
  addStyles();
  const { attachTables, hideNarrowColumnsSteps } = await loadTables();
  const root = await createNarrowRoot();
  root.style.cssText = `box-sizing: ${style.boxSizing}; width: ${String(style.width)}px; padding: 0 20px; max-width: none`;
  detachers.push(attachTables({ root, options: { narrowTarget: root } }));
  const cells = [2, 3].flatMap((column) => cellsOfColumn({ root, column }));
  const before = narrowHiddenCount(root);
  // 実行
  runSteps(
    hideNarrowColumnsSteps(
      defined(root.querySelector<HTMLElement>(".mdmark-table")),
    ),
  );
  const hidden = narrowHiddenCount(root);
  await nextFrames();
  // 検証
  expect(before).toBe(0);
  expect(hidden).toBe(cells.length);
  expect(narrowHiddenCount(root)).toBe(cells.length);
});

// しきい値より広い幅では列を隠さない（正常系）
test("test_hide_narrow_columns_steps_when_wide", async () => {
  // 準備
  addStyles();
  const { attachTables, hideNarrowColumnsSteps } = await loadTables();
  const wide = await createNarrowRoot();
  wide.style.cssText = "width: 900px; padding: 0; max-width: none";
  const plain = await createNarrowRoot();
  const unattached = await createNarrowRoot();
  const wrapperOf = (root: HTMLElement) =>
    defined(root.querySelector<HTMLElement>(".mdmark-table"));
  delete wrapperOf(plain).dataset["narrowHide"];
  for (const root of [plain, unattached]) {
    root.style.cssText = "width: 390px; padding: 0";
  }
  for (const root of [wide, plain]) {
    detachers.push(attachTables({ root, options: { narrowTarget: root } }));
  }
  for (const root of [wide, plain, unattached]) {
    // 実行
    runSteps(hideNarrowColumnsSteps(wrapperOf(root)));
    // 検証
    expect(narrowHiddenCount(root)).toBe(0);
  }
});

// 要素の幅がしきい値以下の間だけ列を隠し、状態の通知をしない（正常系）
test("test_attach_tables_when_narrow_hidden", async () => {
  // 準備
  const { captureTableState } = await loadTables();
  const onStateChange = vi.fn();
  const { root, wrapper } = await narrowTable({ onStateChange });
  const narrowed = (column: number) =>
    cellsOfColumn({ root, column }).every((cell) =>
      cell.classList.contains("is-narrow-hidden"),
    );
  // 検証: 900px では隠さない
  for (const column of [2, 3]) {
    expect(cellsOfColumn({ root, column }).length).toBeGreaterThan(0);
    expect(
      cellsOfColumn({ root, column }).some((cell) =>
        cell.classList.contains("is-narrow-hidden"),
      ),
    ).toBe(false);
  }
  // 実行: 390px にしてテーブル設定を開く
  setRootWidth({ root, width: 390 });
  await vi.waitFor(() => {
    expect(narrowed(2) && narrowed(3)).toBe(true);
  });
  chooseMenuItem({ root, action: "settings" });
  // 検証: 390px
  const table = root.querySelector<HTMLTableElement>(".mdmark-table table");
  const scroller = root.querySelector<HTMLElement>(".mdmark-table-scroll");
  await vi.waitFor(() => {
    expect(table?.offsetWidth ?? 0).toBeLessThanOrEqual(
      scroller?.clientWidth ?? 0,
    );
  });
  const eye = (column: number) =>
    findButton({
      root,
      selector: `.mdmark-table-settings-item[data-column="${String(column)}"] button.mdmark-table-settings-eye`,
    });
  expect(eye(2).disabled).toBe(true);
  expect(eye(2).getAttribute("aria-label")).toBe(
    "「担当」は幅が狭いため隠れています",
  );
  expect(eye(3).disabled).toBe(true);
  expect(
    root.querySelector(".mdmark-table-settings-note")?.textContent,
  ).toContain("幅が狭いため隠れている列は、表示を切り替えられません");
  // 実行: 900px に戻す
  setRootWidth({ root, width: 900 });
  await vi.waitFor(() => {
    expect(
      root.querySelectorAll(".mdmark-table table .is-narrow-hidden"),
    ).toHaveLength(0);
  });
  // 検証: 900px に戻した後
  expect(eye(2).disabled).toBe(false);
  expect(eye(3).disabled).toBe(false);
  expect(onStateChange).not.toHaveBeenCalled();
  expect(captureTableState(wrapper).hidden).toEqual([]);
});

// 利用者が隠した列は幅を戻しても隠したままにする（正常系）
test("test_attach_tables_when_narrow_hidden_with_user_hidden", async () => {
  // 準備
  const { root } = await narrowTable();
  const badge = () =>
    root.querySelector<HTMLElement>(".mdmark-table-tool-badge")?.textContent;
  // 実行: 担当を目のアイコンで隠してから 390px にする
  chooseMenuItem({ root, action: "settings" });
  clickEye({ root, column: 2 });
  setRootWidth({ root, width: 390 });
  await vi.waitFor(() => {
    expect(
      cellsOfColumn({ root, column: 3 }).every((cell) =>
        cell.classList.contains("is-narrow-hidden"),
      ),
    ).toBe(true);
  });
  // 検証: 390px の間も隠した列の数は 1
  expect(badge()).toBe("1");
  // 実行: 900px に戻す
  setRootWidth({ root, width: 900 });
  await vi.waitFor(() => {
    expect(
      root.querySelectorAll(".mdmark-table table .is-narrow-hidden"),
    ).toHaveLength(0);
  });
  // 検証
  for (const cell of cellsOfColumn({ root, column: 2 })) {
    expect(cell.hidden).toBe(true);
  }
  for (const cell of cellsOfColumn({ root, column: 3 })) {
    expect(cell.hidden).toBe(false);
  }
  expect(badge()).toBe("1");
});

// 狭い幅で隠れている列を hidden・widths に持つ状態を戻すと、幅を広げても隠したまま・記録した幅になる（正常系）
test("test_restore_table_state_when_narrow_hidden", async () => {
  // 準備: 幅 390px の描く先に付け、付けた直後（ResizeObserver の通知の前）に状態を戻す
  addStyles();
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const { attachTables, restoreTableState } = await loadTables();
  const tableOptions = {
    kind: "data" as const,
    features: ["sort", "pin", "filter", "columns", "resize"],
    columns: ["タイトル", "状態", "担当", "更新日"],
    columnKeys: ["title", "state", "owner", "updated"],
    rows: [
      ["列の幅を広げる", "進行中", "佐藤", "2026-11-20"],
      ["狭い幅で列を隠す", "未着手", "鈴木", "2026-11-28"],
    ],
    narrowHide: [
      { column: 2, maxWidth: 767 },
      { column: 3, maxWidth: 767 },
    ],
  };
  const root = createRootFromHtml(
    renderTable(
      unchecked<Parameters<typeof renderTable>[0]>({
        ...tableOptions,
        body: renderPlainTable(
          unchecked<Parameters<typeof renderTable>[0]>(tableOptions),
        ),
      }),
    ),
  );
  setRootWidth({ root, width: 390 });
  detachers.push(attachTables({ root, options: { narrowTarget: root } }));
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  // 実行
  restoreTableState({
    wrapper,
    state: {
      sort: undefined,
      filters: [],
      hidden: ["owner"],
      order: ["title", "state", "owner", "updated"],
      widths: [{ key: "updated", width: 200 }],
      pinned: [],
      page: 1,
    },
  });
  await vi.waitFor(() => {
    expect(
      cellsOfColumn({ root, column: 3 }).every((cell) =>
        cell.classList.contains("is-narrow-hidden"),
      ),
    ).toBe(true);
  });
  setRootWidth({ root, width: 900 });
  await vi.waitFor(() => {
    expect(
      root.querySelectorAll(".mdmark-table table .is-narrow-hidden"),
    ).toHaveLength(0);
  });
  // 検証
  for (const cell of cellsOfColumn({ root, column: 2 })) {
    expect(cell.hidden).toBe(true);
  }
  const updatedHead = cellsOfColumn({ root, column: 3 }).find(
    (cell) => cell.tagName === "TH",
  );
  expect(Math.abs((updatedHead?.offsetWidth ?? 0) - 200)).toBeLessThanOrEqual(
    1,
  );
});

// 狭い幅で隠す列が変わると、表示している列の幅を今の見える幅で決め直す（正常系）
test("test_attach_tables_when_narrow_hidden_redistributes", async () => {
  // 準備: 表を描く要素は幅 900px のまま、幅を測る要素（narrowTarget）だけを別に持つ。長文の列（最小の幅 10em）のタイトルは中身の幅が見える幅より広い
  addStyles();
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const { attachTables } = await loadTables();
  const words = "幅を 広げて 並べる 列の 名前の 欄に 入れる 長い 文字 ".repeat(
    3,
  );
  const tableOptions = {
    kind: "data" as const,
    features: ["sort", "pin", "filter", "columns"],
    columns: ["タイトル", "状態", "担当", "更新日"],
    columnKeys: ["title", "state", "owner", "updated"],
    rows: [
      [words, "進行中", "佐藤", "2026-11-20"],
      [words, "未着手", "鈴木", "2026-11-28"],
    ],
    long: [0],
    narrowHide: [
      { column: 2, maxWidth: 767 },
      { column: 3, maxWidth: 767 },
    ],
  };
  const root = createRootFromHtml(
    renderTable(
      unchecked<Parameters<typeof renderTable>[0]>({
        ...tableOptions,
        body: renderPlainTable(
          unchecked<Parameters<typeof renderTable>[0]>(tableOptions),
        ),
      }),
    ),
  );
  setRootWidth({ root, width: 900 });
  const target = document.createElement("div");
  target.style.width = "900px";
  document.body.append(target);
  detachers.push(() => {
    target.remove();
  });
  detachers.push(
    attachTables({
      root,
      options: { narrowTarget: target, longColumnMin: 10 },
    }),
  );
  const table = root.querySelector<HTMLTableElement>(".mdmark-table table");
  const scroller = root.querySelector<HTMLElement>(".mdmark-table-scroll");
  if (!table || !scroller) {
    throw new Error("表が無い");
  }
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  const wideTitle = table.querySelector<HTMLElement>("thead th")?.offsetWidth;
  // 実行: 幅を測る要素だけを 600px（しきい値の 767px 以下）にする（表の見える幅は変わらない）
  target.style.width = "600px";
  await vi.waitFor(() => {
    expect(
      cellsOfColumn({ root, column: 2 }).every((cell) =>
        cell.classList.contains("is-narrow-hidden"),
      ),
    ).toBe(true);
  });
  await nextFrames();
  // 検証: 隠した 2 列の空いた幅をタイトルの列が使い、表は見える幅に収まる
  expect(
    table.querySelector<HTMLElement>("thead th")?.offsetWidth ?? 0,
  ).toBeGreaterThan(wideTitle ?? 0);
  expect(table.offsetWidth).toBeLessThanOrEqual(scroller.clientWidth);
});

/** 名前・状態・値の列を持つ data の表（状態の列は絞り込める）。`extra` を指定すると列を 1 つ加える */
const stateTable = (extra?: string): string => {
  const head = extra === undefined ? "" : ` ${extra} |`;
  const rule = extra === undefined ? "" : " --- |";
  const cell = extra === undefined ? "" : " - |";
  return [
    '<!-- table: {"kind": "data", "columns": {"状態": {"filter": {"type": "select"}}}} -->',
    "",
    `| 名前 | 状態 | 値 |${head}`,
    `| --- | --- | --- |${rule}`,
    `| a | 進行中 | 10 |${cell}`,
    `| b | 完了 | 33 |${cell}`,
    `| c | 進行中 | 2 |${cell}`,
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

/** 値の列を降順に並べ、状態を 進行中 に絞り込む */
const sortAndFilterStateTable = (root: HTMLElement): void => {
  root
    .querySelectorAll("thead th")[2]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort")
    ?.click();
  root.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const drawer = root.querySelector<HTMLElement>(
    ".mdmark-filter-drawer:not([hidden])",
  );
  if (!drawer) {
    throw new Error("絞り込みのドロワーが無い");
  }
  findCheckbox({ drawer, text: "進行中" }).click();
};

/** 表示している行のその列の文字 */
const visibleColumnTexts = ({
  root,
  column,
}: {
  root: HTMLElement;
  column: number;
}): string[] => {
  return bodyRows(root)
    .filter((row) => !row.hidden)
    .map((row) => row.cells[column]?.textContent ?? "");
};

// Markdown の表の並べ替えと絞り込みを記録し、描き直しで戻す（正常系）
test("test_attach_tables_when_sort_filter_states", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const sortFilterStates: TableSortFilterStates = new Map();
  const first = createRoot(stateTable()).root;
  const detachFirst = attachTables({
    root: first,
    options: { sortFilterStates },
  });
  sortAndFilterStateTable(first);
  detachFirst();
  removeRoots();
  // 実行: 同じ HTML を描き直して同じ記録で付ける
  const same = createRoot(stateTable()).root;
  detachers.push(attachTables({ root: same, options: { sortFilterStates } }));
  // 検証
  expect(same.querySelectorAll("thead th")[2]?.getAttribute("aria-sort")).toBe(
    "descending",
  );
  expect(visibleColumnTexts({ root: same, column: 1 })).toEqual([
    "進行中",
    "進行中",
  ]);
  expect([...sortFilterStates.keys()]).toEqual(["table||0"]);
  // 実行: 列を 1 つ加えた HTML に同じ記録で付ける
  removeRoots();
  const added = createRoot(stateTable("備考")).root;
  detachers.push(attachTables({ root: added, options: { sortFilterStates } }));
  // 検証
  expect(columnTexts({ root: added, column: 2 })).toEqual(["10", "33", "2"]);
  expect(visibleColumnTexts({ root: added, column: 2 })).toHaveLength(3);
  // 実行: 見出しの文字が同じ列を 2 つ持つ表を並べ替える
  removeRoots();
  const duplicateStates: TableSortFilterStates = new Map();
  const duplicate = createRoot(
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 値 | 値 |",
      "| --- | --- | --- |",
      "| a | 10 | 1 |",
      "| b | 33 | 3 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  ).root;
  detachers.push(
    attachTables({
      root: duplicate,
      options: { sortFilterStates: duplicateStates },
    }),
  );
  duplicate
    .querySelectorAll("thead th")[1]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort")
    ?.click();
  // 検証
  expect(
    [...duplicateStates.values()].map(({ sort, filters, widths }) => ({
      sort,
      filters,
      widths,
    })),
  ).toEqual([{ sort: undefined, filters: [], widths: [] }]);
});

// 列のキーの無い表は見出しの文字で記録する（正常系）
test("test_capture_table_state_when_markdown_table", async () => {
  // 準備
  const { attachTables, captureTableState } = await loadTables();
  const { root } = createRoot(dataTable({ values: ["10", "2", "33"] }));
  detachers.push(attachTables({ root }));
  root
    .querySelectorAll("thead th")[1]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort")
    ?.click();
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表を囲む要素が無い");
  }
  // 実行
  const state = captureTableState(wrapper);
  // 検証
  expect(state.sort).toEqual({ key: "値", direction: "descending" });
});

/** 表の部品の引数で描いた表に操作を付け、根と囲みを返却する */
const attachedTable = async (
  tableOptions: Record<string, unknown>,
): Promise<{ root: HTMLElement; wrapper: HTMLElement }> => {
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const { attachTables } = await loadTables();
  const options = unchecked<Parameters<typeof renderTable>[0]>(tableOptions);
  // 記法の表と同じく、操作を付ける前の表を囲みの中に配置する
  const root = createRootFromHtml(
    renderTable({ ...options, body: renderPlainTable(options) }),
  );
  detachers.push(attachTables({ root }));
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  return { root, wrapper };
};

/** ドロワーの候補の文字（`shownOnly` のときは見えている候補だけ）を並んだ順に返却する */
const drawerCandidates = ({
  drawer,
  shownOnly = false,
}: {
  drawer: HTMLElement;
  shownOnly?: boolean;
}): string[] => {
  return [...drawer.querySelectorAll<HTMLElement>(".mdmark-filter-options li")]
    .filter((item) => !shownOnly || !item.hidden)
    .map((item) => item.textContent.trim());
};

// チップの無い値の配列の列も `data-values` の値で候補を作り、絞り込む（正常系）
test("test_attach_tables_when_array_values_rendered", async () => {
  // 準備
  const { root } = await attachedTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態", "担当", "更新日", "タグ"],
    rows: [
      [
        "設計",
        "未着手",
        "佐藤",
        "2026-11-20",
        '<span class="app-tags">設計 / 表</span>',
      ],
      [
        "実装",
        "進行中",
        "鈴木",
        "2026-11-22",
        '<span class="app-tags">表</span>',
      ],
      [
        "取り下げた案",
        "完了",
        "佐藤",
        "2026-11-18",
        '<span class="app-tags">設計</span>',
      ],
      ["ピン止め", "完了", "田中", "2026-11-15", ""],
      [
        "行を押す",
        "未着手",
        "鈴木",
        "2026-11-21",
        '<span class="app-tags">設計 / 表 / 図</span>',
      ],
    ],
    filters: [{ column: 4, kind: "select", match: "any" }],
    arrayColumns: [4],
    arrayValues: [
      { 4: ["設計", "表"] },
      { 4: ["表"] },
      { 4: ["設計"] },
      { 4: [] },
      { 4: ["設計", "表", "図"] },
    ],
  });
  // 実行
  const { drawer } = openDrawer(root);
  const candidates = drawerCandidates({ drawer });
  findCheckbox({ drawer, text: "表" }).click();
  // 検証
  expect(candidates).toEqual(["設計", "表", "図"]);
  expect(shownTitles(root)).toEqual(["設計", "実装", "行を押す"]);
});

// `data-filter-options` の並びで候補を並べ、候補の検索欄で絞っても並びを保つ（正常系）
test("test_attach_tables_when_filter_options", async () => {
  // 準備
  const { root } = await attachedTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態"],
    rows: [
      ["設計", "完了"],
      ["実装", "blocked"],
      ["取り下げた案", "未着手"],
      ["ピン止め", "archived"],
      ["行を押す", "進行中"],
    ],
    filters: [
      {
        column: 1,
        kind: "select",
        options: ["未着手", "停止中", "進行中", "完了"],
      },
    ],
  });
  // 実行
  const { drawer } = openDrawer(root);
  const opened = drawerCandidates({ drawer });
  const search = drawer.querySelector<HTMLInputElement>(
    ".mdmark-filter-search",
  );
  if (!search) {
    throw new Error("候補の検索欄が無い");
  }
  search.value = "中";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  // 検証
  expect(opened).toEqual(["未着手", "進行中", "完了", "archived", "blocked"]);
  expect(drawerCandidates({ drawer, shownOnly: true })).toEqual(["進行中"]);
});

// 数値の列の候補を、数を文字にした値で `data-filter-options` と照合して並べる（正常系）
test("test_attach_tables_when_filter_options_numbers", async () => {
  // 準備
  const root = createRootFromHtml(
    [
      '<div class="mdmark-table" data-kind="data" data-features="sort pin filter" data-filter="0:select" data-filter-options="{&quot;0&quot;:[&quot;3&quot;,&quot;1&quot;]}">',
      "<table><thead><tr><th>値</th></tr></thead>",
      "<tbody><tr><td>10</td></tr><tr><td>2</td></tr><tr><td>3</td></tr><tr><td>1</td></tr></tbody>",
      "</table></div>",
    ].join(""),
  );
  const { attachTables } = await loadTables();
  detachers.push(attachTables({ root }));
  // 実行
  const { drawer } = openDrawer(root);
  // 検証
  expect(drawerCandidates({ drawer })).toEqual(["3", "1", "2", "10"]);
});

/** 状態の列の値ごとの並べ替えの順の data-sort-order の値 */
const STATE_SORT_ORDER = '{"1":{"未着手":1,"停止中":2,"進行中":3,"完了":4}}';

// 整数の番号の組だけを真にする（正常系）
test("test_is_sort_order", async () => {
  // 準備
  const { isSortOrder } = await loadLogic();
  const values: unknown[] = [
    { 未着手: 1, 完了: 4 },
    {},
    { 完了: "4" },
    { 完了: 1.5 },
    [1],
    null,
    "未着手",
  ];
  // 実行
  const results = values.map((value) => isSortOrder(value));
  // 検証
  expect(results).toEqual([true, true, false, false, false, false, false]);
});

// 昇順・降順とも番号の順にし、番号の無いセルを後ろに配置する（正常系）
test("test_compare_sort_cells", async () => {
  // 準備
  const { compareSortCells } = await loadLogic();
  const order = { 未着手: 1, 完了: 4 };
  const cell = (text: string) => ({ text, values: [text] });
  const compare = ({
    a,
    b,
    direction,
  }: {
    a: string;
    b: string;
    direction: 1 | -1;
  }) =>
    compareSortCells({ a: cell(a), b: cell(b), options: { direction, order } });
  // 実行・検証: 番号のあるセルどうしは向きで前後が変わる
  expect(compare({ a: "未着手", b: "完了", direction: 1 })).toBeLessThan(0);
  expect(compare({ a: "未着手", b: "完了", direction: -1 })).toBeGreaterThan(0);
  // 実行・検証: 番号の無いセルは向きによらず後ろ
  expect(compare({ a: "完了", b: "保留", direction: 1 })).toBeLessThan(0);
  expect(compare({ a: "完了", b: "保留", direction: -1 })).toBeLessThan(0);
  expect(compare({ a: "保留", b: "完了", direction: 1 })).toBeGreaterThan(0);
  expect(compare({ a: "保留", b: "完了", direction: -1 })).toBeGreaterThan(0);
});

// 番号で前後を決定できないセルは今の比べ方で比べ、値の配列は最も小さい番号で比べる（正常系）
test("test_compare_sort_cells_when_tie_or_array", async () => {
  // 準備
  const { compareSortCells } = await loadLogic();
  const order = { 未着手: 1, 完了: 4 };
  // 実行・検証: 両方が番号無しは文字の順
  expect(
    compareSortCells({
      a: { text: "b", values: ["b"] },
      b: { text: "a", values: ["a"] },
      options: { direction: 1, order },
    }),
  ).toBeGreaterThan(0);
  // 実行・検証: 値の配列は最も小さい番号、照合は前後の空白を除く
  expect(
    compareSortCells({
      a: { text: "完了, 未着手", values: ["完了", "未着手"] },
      b: { text: " 完了 ", values: [" 完了 "] },
      options: { direction: 1, order },
    }),
  ).toBeLessThan(0);
  // 実行・検証: order が無ければ compareCells と同じ
  expect(
    compareSortCells({
      a: { text: "10", values: ["10"] },
      b: { text: "2", values: ["2"] },
      options: { direction: 1 },
    }),
  ).toBeGreaterThan(0);
});

// 値ごとの並べ替えの順の列を 3 回の押下で番号の降順・昇順・元の並びにする（正常系）
test("test_attach_tables_when_sort_order", async () => {
  // 準備
  const { attachTables } = await loadTables();
  const states = ["完了", "保留", "未着手", "進行中", "停止中", "未着手"];
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 状態 |",
      "| --- | --- |",
      ...states.map(
        (...[state, index]) => `| R${String(index + 1)} | ${state} |`,
      ),
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  root
    .querySelector<HTMLElement>(".mdmark-table")
    ?.setAttribute("data-sort-order", STATE_SORT_ORDER);
  detachers.push(attachTables({ root }));
  const header = root.querySelectorAll("thead th")[1];
  const button = header?.querySelector<HTMLButtonElement>("button.mdmark-sort");
  // 実行・検証
  button?.click();
  expect(columnTexts({ root, column: 0 })).toEqual([
    "R1",
    "R4",
    "R5",
    "R3",
    "R6",
    "R2",
  ]);
  expect(header?.getAttribute("aria-sort")).toBe("descending");
  button?.click();
  expect(columnTexts({ root, column: 0 })).toEqual([
    "R3",
    "R6",
    "R5",
    "R4",
    "R1",
    "R2",
  ]);
  expect(header?.getAttribute("aria-sort")).toBe("ascending");
  button?.click();
  expect(columnTexts({ root, column: 0 })).toEqual([
    "R1",
    "R2",
    "R3",
    "R4",
    "R5",
    "R6",
  ]);
  expect(header?.hasAttribute("aria-sort")).toBe(false);
});

// 値の配列のセルを最も小さい番号で並べ、読み込めない属性は組を持たない列として並べる（正常系）
test("test_attach_tables_when_sort_order_array_or_invalid", async () => {
  // 準備: 値の配列の列の表
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const { attachTables } = await loadTables();
  const options = unchecked<Parameters<typeof renderTable>[0]>({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["名前", "状態"],
    rows: [
      ["A", "完了, 未着手"],
      ["B", "停止中"],
      ["C", "完了"],
    ],
    arrayColumns: [1],
    arrayValues: [
      { 1: ["完了", "未着手"] },
      { 1: ["停止中"] },
      { 1: ["完了"] },
    ],
  });
  const arrayRoot = createRootFromHtml(
    renderTable({ ...options, body: renderPlainTable(options) }),
  );
  arrayRoot
    .querySelector<HTMLElement>(".mdmark-table")
    ?.setAttribute("data-sort-order", STATE_SORT_ORDER);
  detachers.push(attachTables({ root: arrayRoot }));
  // 準備: 読み込めない属性の表
  const { root: invalidRoot } = createRoot(
    dataTable({ values: ["10", "2", "33"] }),
  );
  invalidRoot
    .querySelector<HTMLElement>(".mdmark-table")
    ?.setAttribute("data-sort-order", "{");
  detachers.push(attachTables({ root: invalidRoot }));
  // 実行
  const arrayButton = arrayRoot
    .querySelectorAll("thead th")[1]
    ?.querySelector<HTMLButtonElement>("button.mdmark-sort");
  arrayButton?.click();
  arrayButton?.click();
  invalidRoot
    .querySelectorAll("thead th")[1]
    ?.querySelector<HTMLButtonElement>("button.mdmark-sort")
    ?.click();
  // 検証
  expect(columnTexts({ root: arrayRoot, column: 0 })).toEqual(["A", "B", "C"]);
  expect(columnTexts({ root: invalidRoot, column: 1 })).toEqual([
    "33",
    "10",
    "2",
  ]);
});

// 全ページ数と今のページの行の範囲を返却する（正常系）
test("test_table_page_range", async () => {
  // 準備
  const { tablePageRange } = await loadLogic();
  // 実行
  const ranges = [
    tablePageRange({ total: 5, pageSize: 2, page: 1 }),
    tablePageRange({ total: 5, pageSize: 2, page: 3 }),
    tablePageRange({ total: 500, pageSize: 50, page: 2 }),
  ];
  // 検証
  expect(ranges).toEqual([
    { page: 1, pages: 3, first: 1, last: 2 },
    { page: 3, pages: 3, first: 5, last: 5 },
    { page: 2, pages: 10, first: 51, last: 100 },
  ]);
});

// 範囲の外のページを収め、0 行は 1 ページにする（正常系）
test("test_table_page_range_when_clamped", async () => {
  // 準備
  const { tablePageRange } = await loadLogic();
  // 実行
  const over = tablePageRange({ total: 5, pageSize: 2, page: 9 });
  const under = tablePageRange({ total: 5, pageSize: 2, page: 0 });
  const empty = tablePageRange({ total: 0, pageSize: 2, page: 3 });
  // 検証
  expect(over).toEqual({ page: 3, pages: 3, first: 5, last: 5 });
  expect(under.page).toBe(1);
  expect(empty).toEqual({ page: 1, pages: 1, first: 0, last: 0 });
});

/** 1 ページ 2 行で区切る 3 列・5 行（タイトルは R1〜R5）の表を描き、表の操作を付けた要素 */
const pagedTable = async (
  onStateChange?: () => void,
): Promise<{ root: HTMLElement; wrapper: HTMLElement }> => {
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const { attachTables } = await loadTables();
  const options = unchecked<Parameters<typeof renderTable>[0]>({
    kind: "data",
    features: ["sort", "filter", "count"],
    columns: ["タイトル", "状態", "更新日"],
    columnKeys: ["title", "state", "updated"],
    rows: [
      ["R1", "レビュー中", "2026-11-20"],
      ["R2", "完了", "2026-11-22"],
      ["R3", "レビュー中", "2026-11-18"],
      ["R4", "未着手", "2026-11-15"],
      ["R5", "レビュー中", "2026-11-21"],
    ],
    filters: [{ column: 1, kind: "select" }],
    pager: { page: 1, pageSize: 2, total: 5 },
  });
  const root = createRootFromHtml(
    renderTable({ ...options, body: renderPlainTable(options) }),
  );
  detachers.push(attachTables({ root, options: { onStateChange } }));
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  return { root, wrapper };
};

/** 今のページに出ている本文の行のタイトルを、並んだ順に返却する */
const pageTitles = (root: HTMLElement): string[] => {
  return bodyRows(root)
    .filter((row) => !row.hidden && !row.classList.contains("is-page-hidden"))
    .map((row) => row.cells[0]?.textContent ?? "");
};

/** ページの操作の前へ・次へのボタン */
const pagerButton = ({
  root,
  action,
}: {
  root: HTMLElement;
  action: "prev" | "next";
}): HTMLButtonElement => {
  return findButton({
    root,
    selector: `.mdmark-table-pager button[data-action="${action}"]`,
  });
};

/** ページの操作の範囲の文字 */
const pagerRange = (root: HTMLElement): string => {
  return (
    root.querySelector(".mdmark-table-pager-range")?.textContent ?? ""
  ).trim();
};

/** ページの操作の `{今} / {全}` の文字 */
const pagerPage = (root: HTMLElement): string => {
  return (
    root.querySelector('.mdmark-table-pager-page [aria-hidden="true"]')
      ?.textContent ?? ""
  ).trim();
};

/** タイトルの行を返却する */
const rowOf = ({
  root,
  title,
}: {
  root: HTMLElement;
  title: string;
}): HTMLTableRowElement => {
  const row = bodyRows(root).find(
    (candidate) => candidate.cells[0]?.textContent === title,
  );
  if (!row) {
    throw new Error(`行がありません: ${title}`);
  }
  return row;
};

// 絞り込み・並べ替えの後の行をページで区切り、前へ・次へでページを移る（正常系）
test("test_attach_tables_when_paged", async () => {
  // 準備
  const onStateChange = vi.fn();
  const { root } = await pagedTable(onStateChange);
  const first = pageTitles(root);
  const firstRange = pagerRange(root);
  const next = pagerButton({ root, action: "next" });
  next.focus();
  // 実行
  next.click();
  next.click();
  // 検証
  expect(first).toEqual(["R1", "R2"]);
  expect(firstRange).toBe("5 件中 1〜2 件");
  expect(pageTitles(root)).toEqual(["R5"]);
  expect(pagerRange(root)).toBe("5 件中 5〜5 件");
  expect(pagerPage(root)).toBe("3 / 3");
  expect(next.getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(next);
  // 実行
  next.click();
  // 検証
  expect(pagerPage(root)).toBe("3 / 3");
  expect(pageTitles(root)).toEqual(["R5"]);
  // 実行
  pagerButton({ root, action: "prev" }).click();
  // 検証
  expect(pagerPage(root)).toBe("2 / 3");
  expect(pageTitles(root)).toEqual(["R3", "R4"]);
  expect(onStateChange).toHaveBeenCalledTimes(3);
  expect(countText(root)).toBe("5 / 5 件を表示");
});

// 絞り込み・並べ替えを変えると 1 ページ目に戻し、状態の通知を 1 回にまとめる（正常系）
test("test_attach_tables_when_page_reset", async () => {
  // 準備
  const onStateChange = vi.fn();
  const { root } = await pagedTable(onStateChange);
  pagerButton({ root, action: "next" }).click();
  const callsBeforeSort = onStateChange.mock.calls.length;
  // 実行: 更新日を降順に並べる
  root
    .querySelectorAll("thead th")[2]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort")
    ?.click();
  // 検証
  expect(pageTitles(root)).toEqual(["R2", "R5"]);
  expect(pagerPage(root)).toBe("1 / 3");
  expect(onStateChange.mock.calls.length - callsBeforeSort).toBe(1);
  // 実行: 2 ページ目に移ってから レビュー中 で絞り込む
  pagerButton({ root, action: "next" }).click();
  const { drawer } = openDrawer(root);
  findCheckbox({ drawer, text: "レビュー中" }).click();
  // 検証
  expect(pageTitles(root)).toEqual(["R5", "R1"]);
  expect(pagerRange(root)).toBe("3 件中 1〜2 件");
  expect(pagerPage(root)).toBe("1 / 2");
});

// 今のページを記録する（正常系）
test("test_capture_table_state_when_paged", async () => {
  // 準備
  const { captureTableState } = await loadTables();
  const paged = await pagedTable();
  const plain = await keyedTable({ columns: keyedColumns });
  pagerButton({ root: paged.root, action: "next" }).click();
  // 実行
  const pagedState = captureTableState(paged.wrapper);
  const plainState = captureTableState(plain.wrapper);
  // 検証
  expect(pagedState.page).toBe(2);
  expect(plainState.page).toBe(1);
});

// 絞り込みと今のページを戻し、全ページ数を超えるページは最後のページに合わせる（正常系）
test("test_restore_table_state_when_paged", async () => {
  // 準備
  const { restoreTableState } = await loadTables();
  const onStateChange = vi.fn();
  const sorted = await pagedTable(onStateChange);
  const over = await pagedTable(onStateChange);
  const empty = {
    filters: [],
    hidden: [],
    order: [],
    widths: [],
    pinned: [],
  };
  // 実行
  restoreTableState({
    wrapper: sorted.wrapper,
    state: {
      ...empty,
      sort: { key: "updated", direction: "descending" },
      page: 2,
    },
  });
  restoreTableState({
    wrapper: over.wrapper,
    state: { ...empty, sort: undefined, page: 9 },
  });
  // 検証
  expect(pageTitles(sorted.root)).toEqual(["R1", "R3"]);
  expect(pagerPage(sorted.root)).toBe("2 / 3");
  expect(pageTitles(over.root)).toEqual(["R5"]);
  expect(pagerPage(over.root)).toBe("3 / 3");
  expect(onStateChange).not.toHaveBeenCalled();
});

// 別のページの行のページへ移り、今のページの行では何もしない（正常系）
test("test_reveal_table_row", async () => {
  // 準備
  const { revealTableRow } = await loadTables();
  const onStateChange = vi.fn();
  const { root, wrapper } = await pagedTable(onStateChange);
  const row = rowOf({ root, title: "R5" });
  // 実行
  const moved = revealTableRow({ wrapper, row });
  // 検証
  expect(moved).toBe(true);
  expect(pagerPage(root)).toBe("3 / 3");
  expect(row.classList.contains("is-page-hidden")).toBe(false);
  expect(onStateChange).toHaveBeenCalledTimes(1);
  // 実行
  const again = revealTableRow({ wrapper, row });
  // 検証
  expect(again).toBe(true);
  expect(onStateChange).toHaveBeenCalledTimes(1);
});

// 絞り込みで隠れた行ではページを変えない（異常系）
test("test_reveal_table_row_when_filtered", async () => {
  // 準備
  const { revealTableRow } = await loadTables();
  const onStateChange = vi.fn();
  const { root, wrapper } = await pagedTable(onStateChange);
  const { drawer } = openDrawer(root);
  findCheckbox({ drawer, text: "完了" }).click();
  const row = rowOf({ root, title: "R5" });
  const page = pagerPage(root);
  const calls = onStateChange.mock.calls.length;
  // 実行
  const moved = revealTableRow({ wrapper, row });
  // 検証
  expect(moved).toBe(false);
  expect(pagerPage(root)).toBe(page);
  expect(onStateChange).toHaveBeenCalledTimes(calls);
});

/** アプリが行を処理する表の、行の値と描く指定から `tr` の HTML を作る */
const appRowsHtmlOf = async (
  options: Parameters<typeof appTableOptions>[0],
): Promise<string> => {
  const { renderPlainTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const template = document.createElement("template");
  template.innerHTML = renderPlainTable(appTableOptions(options));
  return template.content.querySelector("tbody")?.innerHTML ?? "";
};

/** アプリが行を処理する表の、行の値から `tr` の HTML を作る */
const appRowsHtml = (rows: string[][]): Promise<string> =>
  appRowsHtmlOf({ rows });

/** アプリが行を処理する表の、描く指定（タイトルは文字、状態は候補で絞り込む） */
const appTableOptions = ({
  rows,
  total = 5,
  extra = {},
}: {
  rows: string[][];
  total?: number;
  extra?: Record<string, unknown>;
}) =>
  unchecked<TableOptions>({
    kind: "data",
    features: ["sort", "pin", "filter", "resize", "count"],
    columns: ["タイトル", "状態", "更新日", "備考"],
    columnKeys: ["title", "state", "updated", "note"],
    rows,
    rowKeys: rows.map((row) => row[0] ?? ""),
    filters: [
      { column: 0, kind: "text" },
      {
        column: 1,
        kind: "select",
        options: ["未着手", "レビュー中", "完了", "保留"],
      },
    ],
    wide: [3],
    pressable: true,
    pager: { page: 1, pageSize: 2, total },
    ...extra,
  });

/** 1 ページ 2 行の、アプリが行を処理する表を描いて表の操作を付ける */
const appTable = async ({
  rows = [
    ["R1", "レビュー中", "2026-11-20", "備考"],
    ["R2", "完了", "2026-11-22", "備考"],
  ],
  total = 5,
  processing = "app",
  extra = {},
}: {
  rows?: string[][];
  total?: number;
  processing?: "app" | "element";
  extra?: Record<string, unknown>;
} = {}) => {
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const { attachTables } = await loadTables();
  const onStateChange = vi.fn();
  const options = appTableOptions({ rows, total, extra });
  const root = createRootFromHtml(
    renderTable({ ...options, body: renderPlainTable(options) }),
  );
  detachers.push(
    attachTables({
      root,
      options: {
        onStateChange,
        rowProcessing: processing,
        totalRows: total,
      },
    }),
  );
  const wrapper = elementOf({
    value: root.querySelector(".mdmark-table"),
    type: HTMLElement,
  });
  return { root, wrapper, onStateChange };
};

/** 本文の行のキーと、隠しているか・ページの外か */
const rowStates = (root: HTMLElement): string[] =>
  bodyRows(root).map(
    (row) =>
      `${row.dataset["key"] ?? ""}:${String(row.hidden)}:${String(row.classList.contains("is-page-hidden"))}`,
  );

// アプリが行を処理する表は、操作で行を並べ替えず隠さず、状態のみを通知する（正常系）
test("test_attach_tables_when_app_rows", async () => {
  // 準備
  const { root, onStateChange } = await appTable();
  const drawn = rowStates(root);
  const range = pagerRange(root);
  const heads = root.querySelectorAll("thead th");
  // 実行: 更新日で並べ替える
  heads[2]?.querySelector<HTMLButtonElement>(".mdmark-sort")?.click();
  // 検証
  expect(drawn).toEqual(["R1:false:false", "R2:false:false"]);
  expect(rowStates(root)).toEqual(drawn);
  expect(heads[2]?.getAttribute("aria-sort")).toBe("descending");
  expect(onStateChange).toHaveBeenCalledTimes(1);
  // 実行: 状態を レビュー中 で絞り込む
  heads[1]?.querySelector<HTMLButtonElement>(".mdmark-filter")?.click();
  const drawer = defined(
    root.querySelector<HTMLElement>(".mdmark-filter-drawer:not([hidden])"),
  );
  const candidates = [
    ...drawer.querySelectorAll<HTMLInputElement>(
      ".mdmark-filter-options input",
    ),
  ].map((input) => input.value);
  findCheckbox({ drawer, text: "レビュー中" }).click();
  // 検証
  expect(candidates).toEqual(["未着手", "レビュー中", "完了", "保留"]);
  expect(rowStates(root)).toEqual(drawn);
  expect(onStateChange).toHaveBeenCalledTimes(2);
  expect(countText(root)).toBe("5 件");
  // 実行: 次のページへ移る
  pagerButton({ root, action: "next" }).click();
  // 検証
  expect(range).toBe("5 件中 1〜2 件");
  expect(pagerRange(root)).toBe("5 件中 3〜4 件");
  expect(rowStates(root)).toEqual(drawn);
  expect(onStateChange).toHaveBeenCalledTimes(3);
});

// アプリが行を処理する表は、戻す状態で全ページ数を超えた場合のみ 1 回通知する（正常系）
test("test_attach_tables_when_app_page_clamped", async () => {
  // 準備
  const { root, wrapper, onStateChange } = await appTable();
  const { captureTableState, restoreTableState } = await loadTables();
  const state = captureTableState(wrapper);
  // 実行
  restoreTableState({ wrapper, state: { ...state, page: 9 } });
  // 検証
  expect(pagerPage(root)).toBe("3 / 3");
  expect(onStateChange).toHaveBeenCalledTimes(1);
  // 実行
  restoreTableState({ wrapper, state: { ...state, page: 3 } });
  // 検証
  expect(pagerPage(root)).toBe("3 / 3");
  expect(onStateChange).toHaveBeenCalledTimes(1);
});

// 上限まで狭めた列は、狭める前の幅で留まるかを判定する（正常系）
test("test_attach_tables_when_capped_pinned", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 説明 | 状態 | 更新日 |",
      "| --- | --- | --- | --- |",
      `| 表の幅 | ${wide(120)} | レビュー中 | 2026-11-20 |`,
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  setRootWidth({ root, width: 390 });
  detachers.push(attachTables({ root }));
  const table = elementOf({
    value: root.querySelector(".mdmark-table"),
    type: HTMLElement,
  });
  await nextFrames();
  const head = defined(root.querySelectorAll<HTMLElement>("thead th")[1]);
  const pin = defined(head.querySelector<HTMLButtonElement>(".mdmark-pin"));
  // 実行
  pin.click();
  // 検証
  expect(head.classList.contains("is-capped")).toBe(true);
  expect(stickyColumns(table)[1]).toBe(false);
  expect(pin.classList.contains("is-unpinned")).toBe(true);
  // 実行
  setRootWidth({ root, width: 750 });
  await nextFrames();
  // 検証
  expect(head.classList.contains("is-capped")).toBe(true);
  expect(stickyColumns(table)[1]).toBe(true);
  expect(pin.classList.contains("is-unpinned")).toBe(false);
});

// 描いたときの幅が上限より広い列も、表の操作を付けると上限まで狭める（正常系）
test("test_attach_tables_when_capped_url", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 参照先 |",
      "| --- | --- |",
      `| 表 | https://example.com/${"a".repeat(80)} |`,
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  setRootWidth({ root, width: 390 });
  // 実行
  detachers.push(attachTables({ root }));
  // 検証
  const scroller = elementOf({
    value: root.querySelector(".mdmark-table-scroll"),
    type: HTMLElement,
  });
  const head = defined(root.querySelectorAll<HTMLElement>("thead th")[1]);
  expect(head.classList.contains("is-capped")).toBe(true);
  expect(head.offsetWidth).toBeLessThanOrEqual(scroller.clientWidth);
  expect(
    [...root.querySelectorAll("tbody td")].every(
      (cell) => cell.scrollWidth <= cell.clientWidth,
    ),
  ).toBe(true);
});

/** 描く先の要素に Markdown を描いて表の操作を付け、描く先の要素と、付ける間に増えたレイアウトの計算の回数を返却する */
const attachCounted = async ({
  markdown,
  width,
  prepare,
}: {
  markdown: string;
  width: number;
  /** 付ける前に描く先の要素を整える */
  prepare?: (root: HTMLElement) => void;
}): Promise<{ root: HTMLElement; layouts: number }> => {
  const { attachTables } = await loadTables();
  const { root } = createRoot(markdown);
  setRootWidth({ root, width });
  prepare?.(root);
  const { result: detach, layouts } = await countLayouts(() =>
    attachTables({ root }),
  );
  detachers.push(detach);
  return { root, layouts };
};

/** 並べ替え・ピン止め・列の幅の変更を持つ 3 列・3 行の表を、指定した数だけ並べた Markdown */
const manyTables = (count: number): string =>
  Array.from({ length: count }, () =>
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 状態 | 説明 |",
      "| --- | --- | --- |",
      ...["a", "b", "c"].map(
        (name) => `| ${name} | レビュー中 | ${wide(60)} |`,
      ),
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  ).join("\n");

/** 表の見出しのセルの幅（表ごと） */
const tableHeadWidths = (root: HTMLElement): number[][] =>
  [...root.querySelectorAll("table")].map((table) =>
    [...table.querySelectorAll<HTMLElement>("thead th")].map(
      (head) => head.offsetWidth,
    ),
  );

// 表の数を増やしても、レイアウトの計算の回数が増えない（正常系）
test("test_attach_tables_when_many_tables", async () => {
  // 準備
  addStyles();
  // 実行
  const one = await attachCounted({ markdown: manyTables(1), width: 800 });
  const two = await attachCounted({ markdown: manyTables(2), width: 800 });
  const six = await attachCounted({ markdown: manyTables(6), width: 800 });
  // 検証
  expect(six.layouts).toBe(two.layouts);
  expect(tableHeadWidths(six.root)).toEqual(
    Array.from({ length: 6 }, () => tableHeadWidths(one.root)[0]),
  );
  expect(six.root.querySelectorAll("table[data-auto-width]")).toHaveLength(6);
});

/** 先頭の列を最初から留め、集計の行・表のメニュー・行の詳細を持つ、横にはみ出す 5 列の表を、指定した数だけ並べた Markdown */
const manyPinnedTables = (count: number): string =>
  Array.from({ length: count }, () =>
    [
      '<!-- table: {"kind": "data", "features": {"columns": {}}, "columns": {"列1": {"pinned": true}, "列2": {"total": [{"calc": "count"}]}}} -->',
      "",
      "| 列1 | 列2 | 列3 | 列4 | 列5 |",
      "| --- | --- | --- | --- | --- |",
      `| 値 |${` ${wide(8)} |`.repeat(4)}`,
      "",
      "<!-- /table -->",
      "",
      '<!-- row-detail: {"at": 1} -->',
      "",
      "詳細の文。",
      "",
      "<!-- /row-detail -->",
      "",
    ].join("\n"),
  ).join("\n");

// 最初から留める列・集計の行・表のメニュー・行の詳細を持つ表でも、レイアウトの計算の回数が増えない（正常系）
test("test_attach_tables_when_many_pinned_tables", async () => {
  // 準備
  addStyles();
  // 実行
  const two = await attachCounted({
    markdown: manyPinnedTables(2),
    width: 300,
  });
  const six = await attachCounted({
    markdown: manyPinnedTables(6),
    width: 300,
  });
  // 検証
  expect(six.layouts).toBe(two.layouts);
  const wrappers = [...six.root.querySelectorAll<HTMLElement>(".mdmark-table")];
  expect(wrappers).toHaveLength(6);
  for (const wrapper of wrappers) {
    const table = elementOf({
      value: wrapper.querySelector("table"),
      type: HTMLTableElement,
    });
    const head = defined(table.tHead?.rows[0]?.cells[0]);
    expect(
      wrapper.querySelector<HTMLButtonElement>("button.mdmark-pin")?.hidden,
    ).toBe(false);
    expect(head.classList.contains("is-pinned-col")).toBe(true);
    expect(head.style.left).toBe("0px");
    const total = defined(table.tFoot?.rows[0]?.cells[0]);
    expect(total.classList.contains("is-pinned-col")).toBe(true);
    expect(total.style.left).toBe("0px");
    expect(wrapper.style.getPropertyValue("--mdmark-table-menu-top")).toMatch(
      /px$/,
    );
    expect(
      table.style.getPropertyValue("--mdmark-table-visible-width"),
    ).toMatch(/px$/);
  }
});

// 見える表と見えない表が混在しても、レイアウトの計算の回数が増えない（正常系）
test("test_attach_tables_when_hidden_tables_mixed", async () => {
  // 準備
  addStyles();
  /** 偶数番目の表を `display: none` の要素で囲む */
  const hideEven = (root: HTMLElement): void => {
    const wrappers = root.querySelectorAll<HTMLElement>(".mdmark-table");
    for (const [index, wrapper] of wrappers.entries()) {
      if (index % 2 === 1) {
        const hidden = document.createElement("div");
        hidden.style.display = "none";
        wrapper.replaceWith(hidden);
        hidden.append(wrapper);
      }
    }
  };
  // 実行
  const four = await attachCounted({
    markdown: manyTables(4),
    width: 800,
    prepare: hideEven,
  });
  const twelve = await attachCounted({
    markdown: manyTables(12),
    width: 800,
    prepare: hideEven,
  });
  // 検証
  expect(twelve.layouts).toBe(four.layouts);
  expect(
    [...twelve.root.querySelectorAll("table")].map((table) =>
      table.hasAttribute("data-auto-width"),
    ),
  ).toEqual(Array.from({ length: 12 }, (...[, index]) => index % 2 === 0));
});

/** 列の幅のつまみにキーを送り、その列の見出しのセルの幅を返却する */
const pressWidthKey = ({
  root,
  column,
  key,
}: {
  root: HTMLElement;
  column: number;
  key: string;
}): number => {
  const head = defined(root.querySelectorAll<HTMLElement>("thead th")[column]);
  pressResizeKey({
    handle: defined(head.querySelector<HTMLElement>(".mdmark-col-resize")),
    key,
  });
  return head.offsetWidth;
};

/** 列ごとの見出しのセルの幅 */
const allHeadWidths = (root: HTMLElement): number[] =>
  [...root.querySelectorAll<HTMLElement>("thead th")].map(
    (head) => head.offsetWidth,
  );

// つまみで変えた列の幅を記録し、描き直しで変えた列のみを戻す（正常系）
test("test_attach_tables_when_widths_states", async () => {
  // 準備
  addStyles();
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(
    () => undefined,
  );
  const { attachTables } = await loadTables();
  const sortFilterStates: TableSortFilterStates = new Map();
  /** 前の描画を片付けて描き直し、同じ記録で付ける */
  const draw = (markdown: string): HTMLElement => {
    for (const detach of detachers.splice(0)) {
      detach();
    }
    removeRoots();
    const { root } = createRoot(markdown);
    setRootWidth({ root, width: 600 });
    detachers.push(attachTables({ root, options: { sortFilterStates } }));
    return root;
  };
  const first = draw(stateTable());
  const drawn = allHeadWidths(first);
  // 実行: 名前の列を 32px 広げて描き直す
  pressWidthKey({ root: first, column: 0, key: "ArrowRight" });
  const widened = pressWidthKey({
    root: first,
    column: 0,
    key: "ArrowRight",
  });
  const second = draw(stateTable());
  // 検証
  expect(widened).toBe((drawn[0] ?? 0) + 32);
  expect(allHeadWidths(second)).toEqual([widened, ...drawn.slice(1)]);
  // 実行: 列を 1 つ加えた表に付ける
  const added = draw(stateTable("備考"));
  // 検証
  expect(added.querySelector("th.is-resized")).toBeNull();
  // 実行: 幅を戻してから描き直す
  const third = draw(stateTable());
  pressWidthKey({ root: third, column: 0, key: "Enter" });
  const cleared = [...sortFilterStates.values()].map((state) => state.widths);
  const fourth = draw(stateTable());
  // 検証
  expect(cleared).toEqual([[]]);
  expect(allHeadWidths(fourth)).toEqual(drawn);
  // 実行: 見出しが重なる表の 2 列目を広げて描き直す
  sortFilterStates.clear();
  const duplicated = [
    '<!-- table: {"kind": "data"} -->',
    "",
    "| 名前 | 名前 |",
    "| --- | --- |",
    "| a | b |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  const fifth = draw(duplicated);
  const [other] = allHeadWidths(fifth);
  const second2 = pressWidthKey({ root: fifth, column: 1, key: "ArrowRight" });
  const recorded = [...sortFilterStates.values()].map((state) => state.widths);
  const sixth = draw(duplicated);
  // 検証
  expect(recorded).toEqual([[{ column: 1, width: second2 }]]);
  expect(allHeadWidths(sixth)).toEqual([other, second2]);
});

// 幅を変えた列を隠した後に記録しても、描き直しで変えた幅に戻す（正常系）
test("test_attach_tables_when_hidden_widths_states", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const sortFilterStates: TableSortFilterStates = new Map();
  const markdown = stateTable().replace(
    '"kind": "data"',
    '"kind": "data", "features": {"columns": {}}',
  );
  const draw = (): { root: HTMLElement; detach: () => void } => {
    const { root } = createRoot(markdown);
    setRootWidth({ root, width: 600 });
    const detach = attachTables({ root, options: { sortFilterStates } });
    detachers.push(detach);
    return { root, detach };
  };
  const first = draw();
  pressWidthKey({ root: first.root, column: 1, key: "ArrowRight" });
  const widened = pressWidthKey({
    root: first.root,
    column: 1,
    key: "ArrowRight",
  });
  // 実行: 状態の列を隠し、値の列で並べ替えてから描き直す
  clickEye({ root: first.root, column: 1 });
  defined(
    first.root
      .querySelectorAll("thead th")[2]
      ?.querySelector<HTMLButtonElement>(".mdmark-sort"),
  ).click();
  const recorded = [...sortFilterStates.values()].map((state) => state.widths);
  first.detach();
  removeRoots();
  const second = draw();
  // 検証
  expect(recorded).toEqual([[{ column: 1, width: widened }]]);
  expect(
    Math.abs(defined(allHeadWidths(second.root)[1]) - widened),
  ).toBeLessThanOrEqual(1);
});

/** 表の操作を、行を置き換える処理を最後まで進める関数にして読み込む */
const loadRowReplacer = async () => {
  const { replaceTableRows, ...rest } = await loadTables();
  return {
    ...rest,
    replaceTableRows: (params: Parameters<typeof replaceTableRows>[0]) =>
      runSteps(replaceTableRows(params)),
  };
};

// 行と件数のみを置き換え、開いているドロワーと入力欄と横のスクロールの位置を保つ（正常系）
test("test_replace_table_rows", async () => {
  // 準備
  addStyles();
  const { replaceTableRows } = await loadRowReplacer();
  const long = wide(40);
  const { root, wrapper, onStateChange } = await appTable({
    rows: [
      ["R1", "完了", "2026-11-20", long],
      ["R2", "完了", "2026-11-22", long],
    ],
    total: 40,
  });
  setRootWidth({ root, width: 400 });
  await nextFrames();
  const { drawer } = openDrawer(root);
  const input = elementOf({
    value: drawer.querySelector("input"),
    type: HTMLInputElement,
  });
  input.focus();
  input.value = "R";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.setSelectionRange(0, 0);
  const scroller = elementOf({
    value: root.querySelector(".mdmark-table-scroll"),
    type: HTMLElement,
  });
  scroller.scrollLeft = 120;
  onStateChange.mockClear();
  // 実行
  const replaced = replaceTableRows({
    wrapper,
    rowsHtml: await appRowsHtml([
      ["R8", "完了", "2026-11-01", long],
      ["R9", "完了", "2026-11-02", long],
    ]),
    totalRows: 12,
  });
  // 検証
  expect(replaced).toBe(true);
  expect(columnTexts({ root, column: 0 })).toEqual(["R8", "R9"]);
  expect(pagerRange(root)).toBe("12 件中 1〜2 件");
  expect(countText(root)).toBe("12 件");
  expect(root.querySelector(".mdmark-filter-drawer:not([hidden])")).toBe(
    drawer,
  );
  expect(document.activeElement).toBe(input);
  expect([input.value, input.selectionStart]).toEqual(["R", 0]);
  expect(scroller.scrollLeft).toBe(120);
  expect(
    bodyRows(root).every((row) =>
      [...row.cells].every(
        (...[cell, column]) => cell.dataset["col"] === String(column),
      ),
    ),
  ).toBe(true);
  expect(onStateChange).not.toHaveBeenCalled();
});

// 全体の件数が減ったら最後のページに合わせて 1 回通知する（正常系）
test("test_replace_table_rows_when_page_clamped", async () => {
  // 準備
  const { captureTableState, replaceTableRows, restoreTableState } =
    await loadRowReplacer();
  const rows = [["R5", "完了", "2026-11-20", "備考"]];
  const { root, wrapper, onStateChange } = await appTable({ rows });
  restoreTableState({
    wrapper,
    state: { ...captureTableState(wrapper), page: 3 },
  });
  const rowsHtml = await appRowsHtml(rows);
  // 実行
  const results = [5, 3].map((totalRows) => {
    replaceTableRows({ wrapper, rowsHtml, totalRows });
    return [pagerPage(root), onStateChange.mock.calls.length];
  });
  // 検証
  expect(results).toEqual([
    ["3 / 3", 0],
    ["2 / 2", 1],
  ]);
});

// 列の幅を決めた後に restoreFocus を 1 回呼び、行に tabindex を付けない（正常系）
test("test_replace_table_rows_when_restore_focus", async () => {
  // 準備
  addStyles();
  const { replaceTableRows } = await loadRowReplacer();
  const unpressable = { pressable: false, editable: [3] };
  const { root, wrapper } = await appTable({ extra: unpressable });
  setRootWidth({ root, width: 1200 });
  await nextFrames();
  /** 自動で決めた列の幅 */
  const autoWidths = (): string[] =>
    [...root.querySelectorAll<HTMLElement>("thead th")].map((head) =>
      head.style.getPropertyValue("--mdmark-auto-width"),
    );
  const before = autoWidths();
  const calls: Array<{ keys: string[]; widths: string[] }> = [];
  // 実行
  replaceTableRows({
    wrapper,
    rowsHtml: await appRowsHtmlOf({
      rows: [
        ["R1", "完了", "2026-11-20", wide(20)],
        ["R9", "完了", "2026-11-20", "備考"],
      ],
      extra: unpressable,
    }),
    totalRows: 5,
    restoreFocus: () => {
      calls.push({
        keys: bodyRows(root).map((row) => row.dataset["key"] ?? ""),
        widths: autoWidths(),
      });
    },
  });
  // 検証
  expect(calls).toEqual([{ keys: ["R1", "R9"], widths: autoWidths() }]);
  expect(autoWidths()).not.toEqual(before);
  expect(
    bodyRows(root).filter((row) => row.hasAttribute("tabindex")),
  ).toHaveLength(0);
});

/** 表示している本文の行のキー */
const visibleKeys = (root: HTMLElement): string[] =>
  bodyRows(root)
    .filter((row) => !row.hidden && !row.classList.contains("is-page-hidden"))
    .map((row) => row.dataset["key"] ?? "");

/** 状態の列の絞り込みのドロワーを開いて返却する */
const openStateDrawer = (root: HTMLElement): HTMLElement => {
  findButton({
    root,
    selector: 'th[data-column-key="state"] button.mdmark-filter',
  }).click();
  return elementOf({
    value: root.querySelector(".mdmark-filter-drawer:not([hidden])"),
    type: HTMLElement,
  });
};

// 表の部品が行を処理する表は、置き換えた行に今の並べ替えと絞り込みとページを適用する（正常系）
test("test_replace_table_rows_when_element", async () => {
  // 準備
  const { replaceTableRows } = await loadRowReplacer();
  const row = (...[key, state, updated]: [string, string, string]) => [
    key,
    state,
    updated,
    "備考",
  ];
  const { root, wrapper, onStateChange } = await appTable({
    processing: "element",
    total: 6,
    rows: [
      row("A1", "進行中", "2026-11-01"),
      row("A2", "進行中", "2026-11-02"),
      row("A3", "進行中", "2026-11-03"),
      row("A4", "完了", "2026-11-04"),
      row("A5", "完了", "2026-11-05"),
      row("A6", "完了", "2026-11-06"),
    ],
  });
  const sort = findButton({
    root,
    selector: 'th[data-column-key="updated"] .mdmark-sort',
  });
  sort.click();
  sort.click();
  findCheckbox({ drawer: openStateDrawer(root), text: "進行中" }).click();
  findButton({
    root,
    selector: '.mdmark-table-pager-button[data-action="next"]',
  }).click();
  const kept = () => [
    root.querySelector("table"),
    ...root.querySelectorAll("thead th, .mdmark-filter-drawer"),
  ];
  const elements = kept();
  onStateChange.mockClear();
  const dates = new Map([
    ["B1", "2026-11-04"],
    ["B3", "2026-11-01"],
    ["B4", "2026-11-03"],
    ["B6", "2026-11-02"],
  ]);
  // 実行
  replaceTableRows({
    wrapper,
    rowsHtml: await appRowsHtml([
      row("B1", "進行中", "-"),
      row("B2", "完了", "-"),
      row("B3", "進行中", "-"),
      row("B4", "進行中", "-"),
      row("B5", "完了", "-"),
      row("B6", "進行中", "-"),
    ]),
    totalRows: 0,
    beforeMeasure: () => {
      for (const tr of bodyRows(root)) {
        const cell = defined(tr.cells[2]);
        cell.dataset["value"] = dates.get(tr.dataset["key"] ?? "") ?? "";
      }
    },
  });
  // 検証
  expect(visibleKeys(root)).toEqual(["B4", "B1"]);
  expect(pagerPage(root)).toBe("2 / 2");
  expect(countText(root)).toBe("4 / 6 件を表示");
  expect(onStateChange).not.toHaveBeenCalled();
  // 実行
  replaceTableRows({
    wrapper,
    rowsHtml: await appRowsHtml([
      row("C1", "完了", "2026-11-01"),
      row("C2", "進行中", "2026-11-02"),
    ]),
    totalRows: 0,
  });
  // 検証
  expect(visibleKeys(root)).toEqual(["C2"]);
  expect(pagerPage(root)).toBe("1 / 1");
  expect(onStateChange).toHaveBeenCalledTimes(1);
  expect(kept()).toEqual(elements);
  expect(
    kept().every((...[element, index]) => element === elements[index]),
  ).toBe(true);
});

/** 状態の値だけが違う行 */
const stateRows = (states: string[]): string[][] =>
  states.map((state) => [`行${state}`, state, "2026-11-20", "備考"]);

/** 値の候補の並びを指定しない、状態の絞り込み */
const stateFilter = { filters: [{ column: 1, kind: "select" }] };

/** 候補のチェックボックス */
const candidatesOf = (drawer: HTMLElement): HTMLInputElement[] => [
  ...drawer.querySelectorAll<HTMLInputElement>(".mdmark-filter-options input"),
];

// select の候補を新規の行から作り直し、選択・スクロール・フォーカスを保つ（正常系）
test("test_replace_table_rows_when_candidates_changed", async () => {
  // 準備
  addStyles();
  const { replaceTableRows } = await loadRowReplacer();
  const states = Array.from(
    { length: 20 },
    (...[, index]) => `状態${String(index + 1).padStart(2, "0")}`,
  );
  const added = [...states, "状態21"];
  /** 3 番目と 5 番目を選び、5 番目がフォーカスを持つ状態から、値を 1 つ加えた行に置き換える */
  const createAdded = async () => {
    const { root, wrapper } = await appTable({
      processing: "element",
      rows: stateRows(states),
      extra: stateFilter,
    });
    const drawer = openStateDrawer(root);
    const [, , third, , fifth] = candidatesOf(drawer);
    third?.click();
    fifth?.click();
    fifth?.focus({ preventScroll: true });
    drawer.scrollTop = 40;
    const replaceWith = async (values: string[]) => {
      replaceTableRows({
        wrapper,
        rowsHtml: await appRowsHtmlOf({
          rows: stateRows(values),
          extra: stateFilter,
        }),
        totalRows: 0,
      });
      const active = document.activeElement;
      return {
        candidates: candidatesOf(drawer).map(({ value }) => value),
        checked: candidatesOf(drawer)
          .filter((input) => input.checked)
          .map(({ value }) => value),
        focused:
          active instanceof HTMLInputElement
            ? active.value
            : active === drawer && drawer.tabIndex === -1
              ? "ドロワー"
              : "ほか",
        scrollTop: drawer.scrollTop,
      };
    };
    const first = await replaceWith(added);
    return { first, replaceWith };
  };
  // 実行・検証: 値を加える
  const kept = await createAdded();
  expect(kept.first).toEqual({
    candidates: added,
    checked: ["状態03", "状態05"],
    focused: "状態05",
    scrollTop: 40,
  });
  // 実行・検証: フォーカスを持つ値を除く
  expect(
    await kept.replaceWith(added.filter((state) => state !== "状態05")),
  ).toMatchObject({ checked: ["状態03"], focused: "状態06", scrollTop: 40 });
  // 実行・検証: 後ろの値も無くなる
  const tail = await createAdded();
  expect(await tail.replaceWith(states.slice(0, 4))).toMatchObject({
    checked: ["状態03"],
    focused: "状態04",
  });
  // 実行・検証: 候補が無くなる
  const none = await createAdded();
  expect(await none.replaceWith([])).toMatchObject({
    candidates: [],
    checked: [],
    focused: "ドロワー",
  });
});

// 候補の並びが変わらなければ、候補の要素を作り直さない（正常系）
test("test_replace_table_rows_when_candidates_same", async () => {
  // 準備
  const { replaceTableRows } = await loadRowReplacer();
  const states = ["未着手", "進行中", "完了"];
  const { root, wrapper } = await appTable({
    processing: "element",
    rows: stateRows(states),
    extra: stateFilter,
  });
  const drawer = openStateDrawer(root);
  const search = elementOf({
    value: drawer.querySelector(".mdmark-filter-search"),
    type: HTMLInputElement,
  });
  search.focus();
  search.value = "中";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  const before = candidatesOf(drawer);
  const hiddenItems = () =>
    candidatesOf(drawer).map((input) => input.closest("li")?.hidden);
  const hidden = hiddenItems();
  // 実行
  const replaced = replaceTableRows({
    wrapper,
    rowsHtml: await appRowsHtmlOf({
      rows: stateRows([...states, "進行中"]),
      extra: stateFilter,
    }),
    totalRows: 0,
  });
  // 検証
  expect(replaced).toBe(true);
  expect(bodyRows(root)).toHaveLength(4);
  const after = candidatesOf(drawer);
  expect(after).toHaveLength(3);
  expect(after.every((...[input, index]) => input === before[index])).toBe(
    true,
  );
  expect(document.activeElement).toBe(search);
  expect(search.value).toBe("中");
  expect(hidden).toEqual([true, false, true]);
  expect(hiddenItems()).toEqual(hidden);
});

// 最下段の見出しの列のキーを、今の並びの位置で返却する（正常系）
test("test_column_key_at", async () => {
  // 準備
  const { columnKeyAt } = await loadTables();
  const root = createRootFromHtml(
    '<div class="mdmark-table"><table><thead><tr><th colspan="2">まとめ</th></tr><tr><th data-column-key="owner">担当</th><th><span class="mdmark-th-label is-sortable">状態 </span><button class="mdmark-sort" aria-label="状態"></button></th></tr></thead></table></div>',
  );
  const wrapper = defined(root.querySelector<HTMLElement>(".mdmark-table"));
  // 実行
  const keys = [0, 1, 2].map((position) => columnKeyAt({ wrapper, position }));
  // 検証
  expect(keys).toEqual(["owner", "状態", ""]);
});

// tabindex の無い要素には -1 を付け、ある要素の値は変えない（正常系）
test("test_focus_table_scroller", async () => {
  // 準備
  const { focusTableScroller } = await loadTables();
  const root = createRootFromHtml(
    '<div class="mdmark-table-scroll">1</div><div class="mdmark-table-scroll" tabindex="0">2</div>',
  );
  const scrollers = [
    ...root.querySelectorAll<HTMLElement>(".mdmark-table-scroll"),
  ];
  // 実行
  const results = scrollers.map((scroller) => {
    focusTableScroller(scroller);
    return [document.activeElement === scroller, scroller.tabIndex];
  });
  // 検証
  expect(results).toEqual([
    [true, -1],
    [true, 0],
  ]);
});

// 操作を付けていない表は置き換えない（異常系）
test("test_replace_table_rows_when_not_attached", async () => {
  // 準備
  const { replaceTableRows } = await loadRowReplacer();
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const options = appTableOptions({
    rows: [["R1", "完了", "2026-11-20", "備考"]],
  });
  const root = createRootFromHtml(
    renderTable({ ...options, body: renderPlainTable(options) }),
  );
  // 実行
  const replaced = replaceTableRows({
    wrapper: elementOf({
      value: root.querySelector(".mdmark-table"),
      type: HTMLElement,
    }),
    rowsHtml: await appRowsHtml([["R9", "完了", "2026-11-20", "備考"]]),
    totalRows: 1,
  });
  // 検証
  expect(replaced).toBe(false);
  expect(columnTexts({ root, column: 0 })).toEqual(["R1"]);
});

// セルの中身を差し替えてから列の幅を測り直す（正常系）
test("test_replace_table_rows_when_measured_after_render", async () => {
  // 準備
  addStyles();
  const { replaceTableRows } = await loadRowReplacer();
  const { root, wrapper } = await appTable();
  setRootWidth({ root, width: 1200 });
  await nextFrames();
  const head = defined(root.querySelectorAll<HTMLElement>("thead th")[3]);
  const before = head.offsetWidth;
  let link: HTMLElement | undefined;
  // 実行
  replaceTableRows({
    wrapper,
    rowsHtml: await appRowsHtml([["R9", "完了", "2026-11-20", "備考"]]),
    totalRows: 1,
    beforeMeasure: () => {
      link = document.createElement("a");
      link.textContent = "a".repeat(60);
      bodyRows(root)[0]?.cells[3]?.replaceChildren(link);
    },
  });
  // 検証
  const linkWidth = link?.getBoundingClientRect().width ?? 0;
  expect(linkWidth).toBeGreaterThan(before);
  expect(
    Number.parseFloat(head.style.getPropertyValue("--mdmark-auto-width")),
  ).toBeGreaterThan(linkWidth);
});

// 多段の見出しから、列ごとの最下段のセルを返却する（正常系）
test("test_column_heads_of", async () => {
  // 準備
  const { columnHeadsOf } = await loadTables();
  const root = createRootFromHtml(
    '<table><thead><tr><th rowspan="2">名前</th><th colspan="2">期間</th></tr><tr><th>開始</th><th>終了</th></tr></thead></table>',
  );
  const table = defined(root.querySelector("table") ?? undefined);
  // 実行
  const heads = columnHeadsOf(table);
  // 検証
  expect(heads.map((cell) => cell.textContent)).toEqual([
    "名前",
    "開始",
    "終了",
  ]);
  expect(heads.every((cell) => table.contains(cell))).toBe(true);
});

/** 地域・支店・件数・備考の 4 列で、2 行目の件数を支店と `<<` で結合した表。`counts` は 3・4 行目の件数 */
const leftMergedTable = ({
  features,
  counts = ["9", "^^"],
}: {
  features: Record<string, { enabled?: boolean }>;
  counts?: [string, string];
}): string =>
  [
    `<!-- table: ${JSON.stringify({ kind: "data", features, columns: { 支店: { filter: {} } } })} -->`,
    "",
    "| 地域 | 支店 | 件数 | 備考 |",
    "| --- | --- | --- | --- |",
    "| 東日本 | 札幌 | 14 | あり |",
    "| ^^ | 仙台 | << | なし |",
    `| 西日本 | 福岡 | ${counts[0]} | あり |`,
    `| ^^ | 大阪 | ${counts[1]} | なし |`,
    "",
    "<!-- /table -->",
    "",
  ].join("\n");

/** 1 行目が `支店`・`実績`（2 列）・`備考`、2 行目が `件数`・`金額` の見出しの表 */
const GROUPED_HEAD_TABLE = [
  '<!-- table: {"kind": "data", "features": {"columns": {}}, "header": {"rows": 2}} -->',
  "",
  "| 支店 | 実績 | << | 備考 |",
  "| --- | --- | --- | --- |",
  "| ^^ | 件数 | 金額 | ^^ |",
  "| 札幌 | 14 | 120 | あり |",
  "| 仙台 | 11 | 98 | なし |",
  "",
  "<!-- /table -->",
  "",
].join("\n");

/** 表の全てのセルの、結合に関わる属性 */
const mergeAttributes = (
  root: HTMLElement,
): Array<Array<string | boolean | null>> =>
  [...root.querySelectorAll("th, .mdmark-table tbody td")]
    .filter((cell) => !cell.closest(".mdmark-table-empty"))
    .map((cell) => [
      cell.hasAttribute("hidden"),
      cell.getAttribute("colspan"),
      cell.getAttribute("rowspan"),
    ]);

/** 支店の文字が `branch` の行の、支店と件数のセル（元の列の位置で探す） */
const mergedCells = ({
  root,
  branch,
}: {
  root: HTMLElement;
  branch: string;
}): { shop: HTMLTableCellElement; count: HTMLTableCellElement } => {
  const cellOf = ({
    row,
    column,
  }: {
    row: HTMLTableRowElement;
    column: number;
  }) =>
    row.querySelector<HTMLTableCellElement>(`[data-col="${String(column)}"]`) ??
    undefined;
  const row = defined(
    bodyRows(root).find(
      (item) => cellOf({ row: item, column: 1 })?.textContent === branch,
    ),
  );
  return {
    shop: defined(cellOf({ row, column: 1 })),
    count: defined(cellOf({ row, column: 2 })),
  };
};

/** セルの、隠しているかと `colspan` と `rowspan` */
const spanState = (cell: HTMLTableCellElement) => ({
  hidden: cell.hidden,
  colspan: cell.getAttribute("colspan"),
  rowspan: cell.getAttribute("rowspan"),
});

/** 結合していない、表示しているセルの状態 */
const SINGLE_CELL = { hidden: false, colspan: null, rowspan: null };

/** テーブル設定のつまみのキーで、列を 1 つ動かす */
const moveColumnByKey = ({
  root,
  column,
  key,
}: {
  root: HTMLElement;
  column: number;
  key: "ArrowUp" | "ArrowDown";
}): void => {
  findButton({
    root,
    selector: `.mdmark-table-settings-item[data-column="${String(column)}"] button.mdmark-table-settings-grip`,
  }).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
};

/** Markdown の表を描いて操作を付ける */
const attachMarkdown = async (markdown: string) => {
  const { attachTables } = await loadTables();
  const { root } = createRoot(markdown);
  const before = mergeAttributes(root);
  const detach = attachTables({ root });
  detachers.push(detach);
  return { root, before, detach };
};

// 横に結合したセルの列を隠すと、残りの列で結合し直す（正常系）
test("test_attach_tables_when_left_merged_column_hidden", async () => {
  // 準備
  const { root } = await attachMarkdown(
    leftMergedTable({ features: { columns: {} } }),
  );
  const attached = mergeAttributes(root);
  // 実行・検証: 件数を隠す
  clickEye({ root, column: 2 });
  expect(spanState(mergedCells({ root, branch: "仙台" }).shop)).toEqual(
    SINGLE_CELL,
  );
  clickEye({ root, column: 2 });
  expect(mergeAttributes(root)).toEqual(attached);
  // 実行・検証: 支店を隠す
  clickEye({ root, column: 1 });
  const { count } = mergedCells({ root, branch: "仙台" });
  expect(count.textContent).toBe("仙台");
  expect(spanState(count)).toEqual(SINGLE_CELL);
  clickEye({ root, column: 1 });
  expect(mergeAttributes(root)).toEqual(attached);
});

// 横に結合したセルの列を離すと、それぞれのセルに値を出し、縦に結合しない（正常系）
test("test_attach_tables_when_left_merged_column_reordered", async () => {
  // 準備
  const { root } = await attachMarkdown(
    leftMergedTable({
      features: { columns: {}, reorder: {} },
      counts: ["仙台", "^^"],
    }),
  );
  // 実行: 件数を備考の後ろへ動かす
  moveColumnByKey({ root, column: 2, key: "ArrowDown" });
  // 検証
  const { shop, count } = mergedCells({ root, branch: "仙台" });
  expect(spanState(shop)).toEqual(SINGLE_CELL);
  expect(spanState(count)).toEqual(SINGLE_CELL);
  expect(
    mergedCells({ root, branch: "福岡" }).count.getAttribute("rowspan"),
  ).toBe("2");
  // 実行: 備考を隠す
  clickEye({ root, column: 3 });
  // 検証
  expect(shop.getAttribute("colspan")).toBe("2");
  expect(count.hidden).toBe(true);
});

// 列の表示と列の並べ替えを持たない表でも、`<<` のセルを隠したままにする（正常系）
test("test_attach_tables_when_left_merged_without_columns", async () => {
  // 準備
  const { root } = await attachMarkdown(
    leftMergedTable({
      features: { pin: { enabled: false }, resize: { enabled: false } },
    }),
  );
  const expectMerged = (label: string): void => {
    const { shop, count } = mergedCells({ root, branch: "仙台" });
    expect(shop.getAttribute("colspan"), label).toBe("2");
    expect(count.hidden, label).toBe(true);
  };
  // 検証
  expectMerged("付けた直後");
  // 実行・検証: 並べ替え
  findButton({ root, selector: 'th[data-col="1"] button.mdmark-sort' }).click();
  expectMerged("並べ替え");
  // 実行・検証: 絞り込みと解除
  const { drawer } = openDrawer(root);
  const checkbox = findCheckbox({ drawer, text: "仙台" });
  checkbox.click();
  expect(bodyRows(root).filter((row) => !row.hidden)).toHaveLength(1);
  expectMerged("絞り込み");
  checkbox.click();
  expectMerged("絞り込みの解除");
});

// 列の並べ替えのみを持つ表でも、並べ替えた後に横の結合を決定する（正常系）
test("test_attach_tables_when_left_merged_reordered_without_columns", async () => {
  // 準備
  const { root } = await attachMarkdown(
    leftMergedTable({ features: { reorder: {} } }),
  );
  const attached = mergeAttributes(root);
  // 実行・検証
  moveColumnByKey({ root, column: 2, key: "ArrowDown" });
  const { shop, count } = mergedCells({ root, branch: "仙台" });
  expect(spanState(shop)).toEqual(SINGLE_CELL);
  expect(spanState(count)).toEqual(SINGLE_CELL);
  // 実行・検証
  moveColumnByKey({ root, column: 2, key: "ArrowUp" });
  expect(mergeAttributes(root)).toEqual(attached);
  expect(count.hidden).toBe(true);
});

/** 見出しの 1 行目の、文字が `text` のセル */
const topHead = ({
  root,
  text,
}: {
  root: HTMLElement;
  text: string;
}): HTMLTableCellElement =>
  defined(
    [
      ...root.querySelectorAll<HTMLTableCellElement>("thead tr:first-child th"),
    ].find((cell) => cell.textContent.includes(text)),
  );

// 結合した見出しの下の列を隠すと、見出しの colSpan を表示している列の数にする（正常系）
test("test_attach_tables_when_grouped_head_column_hidden", async () => {
  // 準備
  const { root } = await attachMarkdown(GROUPED_HEAD_TABLE);
  const group = topHead({ root, text: "実績" });
  // 実行・検証: 件数を隠す
  clickEye({ root, column: 1 });
  expect([group.hidden, group.colSpan]).toEqual([false, 1]);
  expect(topHead({ root, text: "備考" }).hidden).toBe(false);
  // 実行・検証: 金額も隠す
  clickEye({ root, column: 2 });
  expect(group.hidden).toBe(true);
  // 実行・検証: 表示に戻す
  clickEye({ root, column: 1 });
  clickEye({ root, column: 2 });
  expect([group.hidden, group.colSpan]).toEqual([false, 2]);
});

// 列を隠して描いた結合した見出しの表で、列を表示すると元の列の数に戻す（正常系）
test("test_attach_tables_when_grouped_head_rendered_hidden", async () => {
  // 準備
  const { renderTable } = await import("../../../../src/table/table.part.ts");
  const { attachTables } = await loadTables();
  const root = createRootFromHtml(
    renderTable({
      kind: "data",
      features: ["sort", "pin", "filter", "columns"],
      columns: ["地域", "支店", "売上", "件数", "売上", "件数"],
      rows: [["東日本", "札幌", "120", "14", "135", "16"]],
      headRows: [
        [
          { html: "地域", column: 0, rowspan: 2 },
          { html: "支店", column: 1, rowspan: 2 },
          { html: "上期", column: 2, colspan: 2 },
          { html: "下期", column: 4, colspan: 2 },
        ],
        [
          { html: "売上", column: 2 },
          { html: "件数", column: 3 },
          { html: "売上", column: 4 },
          { html: "件数", column: 5 },
        ],
      ],
      hiddenColumns: [3, 4],
      hide: [3, 4],
    }),
  );
  detachers.push(attachTables({ root }));
  const groups = ["上期", "下期"].map((text) => topHead({ root, text }));
  // 検証
  expect(groups.map((cell) => cell.colSpan)).toEqual([1, 1]);
  // 実行
  clickEye({ root, column: 3 });
  clickEye({ root, column: 4 });
  // 検証
  expect(groups.map((cell) => cell.colSpan)).toEqual([2, 2]);
});

// 列を隠したまま操作を取り外すと、描いた直後の結合に戻す（正常系）
test("test_attach_tables_when_merged_detached", async () => {
  for (const { markdown, column } of [
    {
      markdown: leftMergedTable({ features: { columns: {} } }),
      column: 1,
    },
    { markdown: GROUPED_HEAD_TABLE, column: 1 },
  ]) {
    // 準備
    const { root, before, detach } = await attachMarkdown(markdown);
    clickEye({ root, column });
    // 実行
    detach();
    // 検証
    expect(mergeAttributes(root)).toEqual(before);
    expect(root.querySelector("[data-colspan]")).toBeNull();
  }
});

// 結合した見出しの下の列を隠した後も、列ごとの見出しのセルが変わらない（正常系）
test("test_column_heads_of_when_grouped_column_hidden", async () => {
  // 準備
  const { columnHeadsOf } = await loadTables();
  const { root } = await attachMarkdown(GROUPED_HEAD_TABLE);
  const table = defined(root.querySelector("table") ?? undefined);
  const heads = columnHeadsOf(table);
  // 実行
  clickEye({ root, column: 1 });
  // 検証
  const after = columnHeadsOf(table);
  expect(after).toHaveLength(4);
  expect(after.every((...[cell, index]) => cell === heads[index])).toBe(true);
});

/** 表を 1 つずつ持つ要素を、指定した数だけ配置する */
const manyRoots = ({
  count,
  width,
}: {
  count: number;
  width: number;
}): HTMLElement[] =>
  Array.from({ length: count }, () => {
    const { root } = createRoot(manyTables(1));
    setRootWidth({ root, width });
    return root;
  });

/** 付けた操作を解除し、配置した要素を取り除く */
const clearRoots = (): void => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
};

// 別々の要素の表でも、レイアウトの計算の回数を同じにする（正常系）
test("test_attach_tables_steps_when_many_roots", async () => {
  // 準備
  addStyles();
  const { attachTables, attachTablesSteps } = await loadTables();
  const attachMany = async (count: number) => {
    clearRoots();
    const roots = manyRoots({ count, width: 800 });
    const { result, layouts } = await countLayouts(() =>
      runLayoutSteps(roots.map((root) => attachTablesSteps({ root }))),
    );
    detachers.push(...result);
    return { layouts, widths: roots.map(allHeadWidths) };
  };
  const singles = manyRoots({ count: 6, width: 800 });
  for (const root of singles) {
    detachers.push(attachTables({ root }));
  }
  const expected = singles.map(allHeadWidths);
  // 実行
  const two = await attachMany(2);
  const six = await attachMany(6);
  // 検証
  expect(six.layouts).toBe(two.layouts);
  expect(six.widths).toEqual(expected);
});

/** 並べた要素を `container` に入れ、片付けで取り除く */
const wrapRoots = ({
  roots,
  width,
}: {
  roots: HTMLElement[];
  width: number;
}): HTMLElement => {
  const container = document.createElement("div");
  document.body.append(container);
  container.append(...roots);
  setRootWidth({ root: container, width });
  detachers.push(() => {
    container.remove();
  });
  return container;
};

/** 操作の後の通知を終えるまでに増えた、レイアウトの計算の回数を返却する */
const countAfter = async (run: () => void | Promise<void>): Promise<number> => {
  const { layouts } = await countLayouts(async () => {
    await run();
    await nextFrames();
    await nextFrames();
  });
  return layouts;
};

// 多数の表の大きさが同時に変わっても、レイアウトの計算の回数を同じにする（正常系）
test("test_attach_tables_steps_when_many_resized", async () => {
  // 準備
  addStyles();
  const { attachTablesSteps } = await loadTables();
  /** 表の列の幅と、ピン止めのボタンの表示 */
  const statesOf = (roots: HTMLElement[]) =>
    roots.map((root) => ({
      widths: allHeadWidths(root),
      pins: [...root.querySelectorAll<HTMLElement>("button.mdmark-pin")].map(
        (pin) => pin.hidden,
      ),
    }));
  const resizeMany = async (count: number) => {
    clearRoots();
    const roots = Array.from(
      { length: count },
      () => createRoot(manyTables(1)).root,
    );
    const container = wrapRoots({ roots, width: 800 });
    detachers.push(
      ...runLayoutSteps(roots.map((root) => attachTablesSteps({ root }))),
    );
    await nextFrames();
    const resized = await countAfter(() => {
      setRootWidth({ root: container, width: 300 });
    });
    const resizedStates = statesOf(roots);
    const shown = await countAfter(async () => {
      container.style.display = "none";
      await nextFrames();
      container.style.display = "";
    });
    return { resized, shown, states: [resizedStates, statesOf(roots)] };
  };
  // 実行
  const one = await resizeMany(1);
  const two = await resizeMany(2);
  const six = await resizeMany(6);
  // 検証
  expect(six.resized).toBe(two.resized);
  expect(six.shown).toBe(two.shown);
  expect(six.states).toEqual(
    one.states.map(([state]) => Array.from({ length: 6 }, () => state)),
  );
  expect(defined(one.states[0]?.[0]).pins).toContain(false);
});

// 多数の表の列を狭い幅で同時に隠しても、レイアウトの計算の回数を同じにし、error イベントを発生させない（正常系）
test("test_attach_tables_steps_when_many_narrow_hidden", async () => {
  // 準備
  addStyles();
  const { attachTablesSteps } = await loadTables();
  const errors: string[] = [];
  const onError = (event: ErrorEvent): void => {
    errors.push(event.message);
  };
  /** 要素ごとの、狭い幅で隠した列の位置 */
  const hiddenColumns = (roots: HTMLElement[]): number[][] =>
    roots.map((root) =>
      [0, 1, 2, 3].filter((column) => {
        const cells = cellsOfColumn({ root, column });
        return (
          cells.length > 0 &&
          cells.every((cell) => cell.classList.contains("is-narrow-hidden"))
        );
      }),
    );
  const resizeMany = async (count: number) => {
    clearRoots();
    const roots = await Promise.all(
      Array.from({ length: count }, () => createNarrowRoot()),
    );
    const container = wrapRoots({ roots, width: 900 });
    detachers.push(
      ...runLayoutSteps(
        roots.map((root) =>
          attachTablesSteps({ root, options: { narrowTarget: root } }),
        ),
      ),
    );
    await nextFrames();
    window.addEventListener("error", onError);
    detachers.push(() => {
      window.removeEventListener("error", onError);
    });
    const narrowed = await countAfter(() => {
      setRootWidth({ root: container, width: 390 });
    });
    const narrowedColumns = hiddenColumns(roots);
    const widened = await countAfter(() => {
      setRootWidth({ root: container, width: 900 });
    });
    return {
      narrowed,
      widened,
      columns: [narrowedColumns, hiddenColumns(roots)],
    };
  };
  // 実行
  const two = await resizeMany(2);
  const six = await resizeMany(6);
  // 検証
  expect(six.narrowed).toBe(two.narrowed);
  expect(six.widened).toBe(two.widened);
  expect(six.columns).toEqual([
    Array.from({ length: 6 }, () => [2, 3]),
    Array.from({ length: 6 }, () => []),
  ]);
  expect(errors).toEqual([]);
});

// 表がはみ出すかが変わらなければ、ピン止めのボタンの hidden を書き直さない（正常系）
test("test_attach_tables_steps_when_pins_unchanged", async () => {
  // 準備
  addStyles();
  const { attachTablesSteps } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data"} -->',
      "",
      "| 名前 | 状態 |",
      "| --- | --- |",
      "| a | レビュー中 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  setRootWidth({ root, width: 600 });
  detachers.push(runSteps(attachTablesSteps({ root })));
  await nextFrames();
  await nextFrames();
  const pins = [...root.querySelectorAll<HTMLElement>("button.mdmark-pin")];
  const records: MutationRecord[] = [];
  const watch = new MutationObserver((list) => records.push(...list));
  for (const pin of pins) {
    watch.observe(pin, { attributes: true, attributeFilter: ["hidden"] });
  }
  // 実行・検証: はみ出さないまま広げる
  setRootWidth({ root, width: 610 });
  await nextFrames();
  await nextFrames();
  expect(pins.map((pin) => pin.hidden)).toEqual([true, true]);
  expect(records).toHaveLength(0);
  // 実行・検証: はみ出すまで狭める
  setRootWidth({ root, width: 80 });
  await vi.waitFor(() => {
    expect(pins.map((pin) => pin.hidden)).toEqual([false, false]);
  });
  watch.disconnect();
});

// 付ける途中で例外が起きたら、付けた受け取りを取り除いて投げる（異常系）
test("test_attach_tables_steps_when_failed", async () => {
  // 準備
  const { attachTablesSteps } = await loadTables();
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "features": {"rowlink": {}}} -->',
      "",
      "| 名前 | 状態 |",
      "| --- | --- |",
      "| a | レビュー中 |",
      "",
      "<!-- /table -->",
      "",
    ].join("\n"),
  );
  const error = new Error("監視の失敗");
  vi.stubGlobal(
    "ResizeObserver",
    vi.fn(function observer() {
      return {
        observe: () => {
          throw error;
        },
        unobserve: vi.fn(),
        disconnect: vi.fn(),
      };
    }),
  );
  const added = vi.spyOn(window, "addEventListener");
  const removed = vi.spyOn(window, "removeEventListener");
  /** `hashchange` に指定した関数 */
  const hashListeners = (calls: unknown[][]): unknown[] =>
    calls.filter(([type]) => type === "hashchange").map((call) => call[1]);
  // 実行・検証
  expect(() => runSteps(attachTablesSteps({ root }))).toThrow(error);
  expect(hashListeners(added.mock.calls)).toHaveLength(1);
  expect(hashListeners(removed.mock.calls)).toEqual(
    hashListeners(added.mock.calls),
  );
});

/** 列の幅の変更・列の並べ替えを持つ 4 列の表に戻す、全ての項目を持つ状態 */
const fullTableState = async (): Promise<TableState> => {
  const { captureTableState } = await loadTables();
  const { root, wrapper } = await keyedTable({ columns: keyedColumns });
  operateKeyedTable(root);
  const operated = captureTableState(wrapper);
  clearRoots();
  return {
    ...operated,
    order: ["state", "title", "updated", "owner"],
    widths: [{ key: "title", width: 200 }],
    pinned: ["state"],
  };
};

// 表の数によらず、レイアウトとスタイルの計算の回数を同じにする（正常系）
test("test_restore_table_state_steps_when_many_tables", async () => {
  // 準備
  addStyles();
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(
    () => undefined,
  );
  const { captureTableState, restoreTableState, restoreTableStateSteps } =
    await loadTables();
  const state = await fullTableState();
  /** 列の幅の変更と列の並べ替えを持つ表を 1 つずつ持つ要素を並べる */
  const createMany = async (count: number) => {
    clearRoots();
    const tables: Array<Awaited<ReturnType<typeof keyedTable>>> = [];
    for (let index = 0; index < count; index += 1) {
      const table = await keyedTable({
        columns: keyedColumns,
        features: ["resize", "reorder"],
      });
      setRootWidth({ root: table.root, width: 500 });
      tables.push(table);
    }
    await nextFrames();
    return tables;
  };
  const resultOf = (
    tables: Array<{ root: HTMLElement; wrapper: HTMLElement }>,
  ) =>
    tables.map(({ root, wrapper }) => ({
      state: captureTableState(wrapper),
      widths: allHeadWidths(root),
    }));
  const restoreMany = async (count: number) => {
    const tables = await createMany(count);
    const { layouts, styles } = await countLayouts(() =>
      runLayoutSteps(
        tables.map(({ wrapper }) => restoreTableStateSteps({ wrapper, state })),
      ),
    );
    return { layouts, styles, results: resultOf(tables) };
  };
  const singles = await createMany(6);
  for (const { wrapper } of singles) {
    restoreTableState({ wrapper, state });
  }
  const expected = resultOf(singles);
  // 実行
  const two = await restoreMany(2);
  const six = await restoreMany(6);
  // 検証
  expect([six.layouts, six.styles]).toEqual([two.layouts, two.styles]);
  expect(six.results).toEqual(expected);
  expect(six.results[0]?.state).toEqual({
    ...state,
    widths: [{ key: "title", width: 200 }],
  });
});

// 列の幅を、つまみのドラッグと同じ範囲で戻す（正常系）
test("test_restore_table_state_steps_when_width_restored", async () => {
  // 準備
  addStyles();
  const { captureTableState, restoreTableStateSteps } = await loadTables();
  const onStateChange = vi.fn();
  /** 1 列目の幅を戻し、戻した幅とつまみの範囲を返却する */
  const restoreWidthOf = async (widthOf: (drawn: number) => number) => {
    const { root, wrapper } = await keyedTable({
      columns: keyedColumns,
      features: ["resize"],
      onStateChange,
    });
    setRootWidth({ root, width: 800 });
    await nextFrames();
    const head = defined(root.querySelector<HTMLElement>("thead th"));
    const width = widthOf(head.offsetWidth);
    runSteps(
      restoreTableStateSteps({
        wrapper,
        state: {
          ...captureTableState(wrapper),
          widths: [{ key: "title", width }],
        },
      }),
    );
    const handle = defined(head.querySelector(".mdmark-col-resize"));
    return {
      wanted: width,
      recorded: captureTableState(wrapper).widths,
      restored: head.offsetWidth,
      min: Number(handle.getAttribute("aria-valuemin")),
      max: Number(handle.getAttribute("aria-valuemax")),
    };
  };
  // 実行
  const wider = await restoreWidthOf((drawn) => drawn + 80);
  const narrow = await restoreWidthOf(() => 10);
  const over = await restoreWidthOf(() => 5000);
  // 検証
  expect(Math.abs(wider.restored - wider.wanted)).toBeLessThanOrEqual(1);
  expect(Math.abs(narrow.restored - narrow.min)).toBeLessThanOrEqual(1);
  expect(Math.abs(over.restored - over.max)).toBeLessThanOrEqual(1);
  expect(narrow.restored).toBeGreaterThan(narrow.wanted);
  expect(over.restored).toBeLessThan(over.wanted);
  for (const { recorded, wanted } of [wider, narrow, over]) {
    expect(recorded).toEqual([{ key: "title", width: wanted }]);
  }
  expect(onStateChange).not.toHaveBeenCalled();
});

/** 状態・担当・更新日を 767px 以下で隠し、表のメニューのボタンを持つ、短い値の 4 列の表を、幅 390px の描く先に付ける */
const attachNarrowResizeTable = async (): Promise<{
  wrapper: HTMLElement;
  head: HTMLElement;
}> => {
  const { renderPlainTable, renderTable } = await import(
    "../../../../src/table/table.part.ts"
  );
  const { attachTables } = await loadTables();
  const tableOptions = unchecked<TableOptions>({
    kind: "data",
    features: ["count", "resize"],
    columns: keyedColumns.map((column) => column.title),
    columnKeys: keyedColumns.map((column) => column.key),
    rows: [["設計", "進行中", "佐藤", "2026-11-20"]],
    narrowHide: [1, 2, 3].map((column) => ({ column, maxWidth: 767 })),
  });
  const root = createRootFromHtml(
    renderTable({ ...tableOptions, body: renderPlainTable(tableOptions) }),
  );
  setRootWidth({ root, width: 390 });
  detachers.push(attachTables({ root, options: { narrowTarget: root } }));
  return {
    wrapper: defined(root.querySelector<HTMLElement>(".mdmark-table")),
    head: defined(root.querySelector<HTMLElement>("thead th")),
  };
};

// 狭い幅でほかの列が隠れる表でも、隠した後の表の上限で列の幅を戻す（正常系）
test("test_restore_table_state_steps_when_width_restored_in_narrow", async () => {
  // 準備
  addStyles();
  const { captureTableState, restoreTableStateSteps } = await loadTables();
  const first = await attachNarrowResizeTable();
  await nextFrames();
  // 1 列目を上限まで広げる
  const handle = defined(
    first.head.querySelector<HTMLElement>(".mdmark-col-resize"),
  );
  const drawn = first.head.offsetWidth;
  while (
    first.head.offsetWidth < Number(handle.getAttribute("aria-valuemax"))
  ) {
    pressResizeKey({ handle, key: "ArrowRight" });
  }
  const widened = first.head.offsetWidth;
  const state = captureTableState(first.wrapper);
  const second = await attachNarrowResizeTable();
  // 実行
  runSteps(restoreTableStateSteps({ wrapper: second.wrapper, state }));
  const restored = second.head.offsetWidth;
  await nextFrames();
  // 検証
  expect(widened).toBeGreaterThan(drawn);
  expect(Math.abs(restored - widened)).toBeLessThanOrEqual(1);
  expect(Math.abs(second.head.offsetWidth - widened)).toBeLessThanOrEqual(1);
});

// 利用者が隠した列の幅は、列を出した時に描く（正常系）
test("test_restore_table_state_steps_when_width_restored_hidden", async () => {
  // 準備
  addStyles();
  const { captureTableState, restoreTableStateSteps } = await loadTables();
  const onStateChange = vi.fn();
  const { root, wrapper } = await keyedTable({
    columns: keyedColumns,
    features: ["resize"],
    onStateChange,
  });
  setRootWidth({ root, width: 800 });
  await nextFrames();
  // 実行
  runSteps(
    restoreTableStateSteps({
      wrapper,
      state: {
        ...captureTableState(wrapper),
        hidden: ["owner"],
        widths: [{ key: "owner", width: 200 }],
      },
    }),
  );
  const recorded = captureTableState(wrapper);
  clickEye({ root, column: 2 });
  // 検証
  expect(recorded.hidden).toEqual(["owner"]);
  expect(recorded.widths).toEqual([{ key: "owner", width: 200 }]);
  expect(Math.abs(defined(allHeadWidths(root)[2]) - 200)).toBeLessThanOrEqual(
    1,
  );
  expect(onStateChange).toHaveBeenCalledTimes(1);
});

// 見えていない表に戻した列の幅は、表が見えた時に描く（正常系）
test("test_restore_table_state_steps_when_width_restored_invisible", async () => {
  // 準備
  addStyles();
  const { captureTableState, restoreTableStateSteps } = await loadTables();
  const { root, wrapper } = await keyedTable({
    columns: keyedColumns,
    features: ["resize"],
  });
  setRootWidth({ root, width: 800 });
  root.style.display = "none";
  await nextFrames();
  // 実行
  runSteps(
    restoreTableStateSteps({
      wrapper,
      state: {
        ...captureTableState(wrapper),
        widths: [{ key: "title", width: 240 }],
      },
    }),
  );
  const recorded = captureTableState(wrapper).widths;
  root.style.display = "";
  await nextFrames();
  // 検証
  expect(recorded).toEqual([{ key: "title", width: 240 }]);
  expect(Math.abs(defined(allHeadWidths(root)[0]) - 240)).toBeLessThanOrEqual(
    1,
  );
});

// 戻し終えた後の操作は、その場で再計算する（正常系）
test("test_restore_table_state_steps_when_operated_after", async () => {
  // 準備
  addStyles();
  const { captureTableState, restoreTableStateSteps } = await loadTables();
  const onStateChange = vi.fn();
  const { root, wrapper } = await keyedTable({
    columns: keyedColumns,
    onStateChange,
  });
  setRootWidth({ root, width: 240 });
  await nextFrames();
  await nextFrames();
  runSteps(
    restoreTableStateSteps({
      wrapper,
      state: {
        ...captureTableState(wrapper),
        sort: { key: "updated", direction: "descending" },
      },
    }),
  );
  const notified = onStateChange.mock.calls.length;
  // 実行
  findButton({ root, selector: "button.mdmark-pin" }).click();
  // 検証
  expect(notified).toBe(0);
  expect(
    columnCells({ root, column: 0 }).every((cell) =>
      cell.classList.contains("is-pinned-col"),
    ),
  ).toBe(true);
  expect(onStateChange).toHaveBeenCalledTimes(1);
});

// ページの操作の有無で今のページを返却する（正常系）
test("test_current_page_of", async () => {
  // 準備
  const { currentPageOf } = await loadTables();
  const paged = await pagedTable();
  pagerButton({ root: paged.root, action: "next" }).click();
  const plain = await keyedTable({ columns: keyedColumns });
  // 実行
  const pages = [paged, plain].map(({ wrapper }) => currentPageOf(wrapper));
  // 検証
  expect(pages).toEqual([2, 1]);
});

// 表の数によらず、行の置き換えのレイアウトの計算の回数を同じにする（正常系）
test("test_replace_table_rows_when_many_tables", async () => {
  // 準備
  addStyles();
  const { replaceTableRows } = await loadTables();
  const long = wide(40);
  const rowsHtml = await appRowsHtml([
    ["R8", "完了", "2026-11-01", long],
    ["R9", "未着手", "2026-11-02", "備考"],
  ]);
  /** 先頭の列をピン止めした、横にはみ出す表を並べる */
  const createMany = async (count: number) => {
    clearRoots();
    const tables: Array<Awaited<ReturnType<typeof appTable>>> = [];
    for (let index = 0; index < count; index += 1) {
      const table = await appTable({
        rows: [
          ["R1", "完了", "2026-11-20", long],
          ["R2", "完了", "2026-11-22", long],
        ],
      });
      setRootWidth({ root: table.root, width: 400 });
      tables.push(table);
    }
    await nextFrames();
    await nextFrames();
    for (const { root } of tables) {
      findButton({ root, selector: "button.mdmark-pin" }).click();
    }
    return tables;
  };
  const replaceMany = async (count: number) => {
    const tables = await createMany(count);
    const { layouts } = await countLayouts(() =>
      runLayoutSteps(
        tables.map(({ wrapper }) =>
          replaceTableRows({ wrapper, rowsHtml, totalRows: 5 }),
        ),
      ),
    );
    return { layouts, tables };
  };
  const singles = await createMany(6);
  for (const { wrapper } of singles) {
    runSteps(replaceTableRows({ wrapper, rowsHtml, totalRows: 5 }));
  }
  const expected = singles.map(({ root }) => allHeadWidths(root));
  // 実行
  const two = await replaceMany(2);
  const six = await replaceMany(6);
  // 検証
  expect(six.layouts).toBe(two.layouts);
  expect(six.tables.map(({ root }) => allHeadWidths(root))).toEqual(expected);
  for (const { root } of six.tables) {
    expect(columnTexts({ root, column: 0 })).toEqual(["R8", "R9"]);
    expect(
      columnCells({ root, column: 0 }).every((cell) =>
        cell.classList.contains("is-pinned-col"),
      ),
    ).toBe(true);
  }
});

// 2 列以上のピン止めを、全て戻す（正常系）
test("test_restore_table_state_steps_when_columns_pinned", async () => {
  // 準備
  addStyles();
  const { captureTableState, restoreTableStateSteps } = await loadTables();
  const { root, wrapper } = await keyedTable({ columns: keyedColumns });
  setRootWidth({ root, width: 400 });
  await nextFrames();
  await nextFrames();
  // 実行
  runSteps(
    restoreTableStateSteps({
      wrapper,
      state: { ...captureTableState(wrapper), pinned: ["title", "updated"] },
    }),
  );
  // 検証
  const scroller = defined(root.querySelector(".mdmark-table-scroll"));
  expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
  expect(captureTableState(wrapper).pinned).toEqual(["title", "updated"]);
  expect(
    [0, 1, 2, 3].map((column) =>
      columnCells({ root, column }).every((cell) =>
        cell.classList.contains("is-pinned-col"),
      ),
    ),
  ).toEqual([true, false, false, true]);
});

/** 列ごとの値を指定した、表のメニューを持つ data の表 */
const spacedMenuTable = ({
  values,
  extra = {},
}: {
  values: string[];
  /** 表のマーカーの引数に加えるキー */
  extra?: object;
}): string => {
  const line = (cells: string[]): string => `| ${cells.join(" | ")} |`;
  return [
    `<!-- table: ${JSON.stringify({ kind: "data", features: { count: {}, reorder: {} }, ...extra })} -->`,
    "",
    line(values.map((...[, index]) => `列${String(index + 1)}`)),
    line(values.map(() => "---")),
    line(values),
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

/** 表のメニューのボタンの余白を取る見出しのセルの列の文字 */
const spacedHeads = (root: HTMLElement): string[] =>
  [...root.querySelectorAll<HTMLElement>("thead th.mdmark-th-menu-space")].map(
    (cell) => cell.dataset["col"] ?? "",
  );

// つまみのドラッグ中は場所を変えず、離した後に決める（正常系）
test("test_attach_tables_when_menu_space_dragged", async () => {
  // 準備
  addStyles();
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(
    () => undefined,
  );
  const { attachTables } = await loadTables();
  const onStateChange = vi.fn();
  const { root } = createRoot(spacedMenuTable({ values: ["a", "b", "c"] }));
  setRootWidth({ root, width: 640 });
  detachers.push(attachTables({ root, options: { onStateChange } }));
  const wrapper = defined(root.querySelector<HTMLElement>(".mdmark-table"));
  const heads = [...root.querySelectorAll<HTMLElement>("thead th")];
  const handle = defined(
    root.querySelector<HTMLElement>("thead th > .mdmark-col-resize"),
  );
  const spaced = () => wrapper.hasAttribute("data-menu-space");
  const others = () => heads.slice(1).map((head) => head.offsetWidth);
  const before = others();
  const initial = heads.map((head) => head.offsetWidth);
  expect(spaced()).toBe(false);
  const rect = handle.getBoundingClientRect();
  const init = { bubbles: true, cancelable: true, pointerId: 1 };
  const send = ({ type, dx }: { type: string; dx: number }) =>
    handle.dispatchEvent(
      new PointerEvent(type, { ...init, clientX: rect.left + dx }),
    );
  // 実行・検証: ドラッグ中
  send({ type: "pointerdown", dx: 0 });
  send({ type: "pointermove", dx: 200 });
  send({ type: "pointermove", dx: 400 });
  const scroller = defined(
    root.querySelector<HTMLElement>(".mdmark-table-scroll"),
  );
  expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
  expect(spaced()).toBe(false);
  // 実行・検証: 離した直後
  send({ type: "pointerup", dx: 400 });
  expect(spaced()).toBe(true);
  expect(others()).toEqual(before);
  expect(onStateChange).toHaveBeenCalledTimes(1);
  // 実行・検証: Enter で元の幅に戻す
  pressResizeKey({ handle, key: "Enter" });
  expect(spaced()).toBe(false);
  expect(heads.map((head) => head.offsetWidth)).toEqual(initial);
});

// 列を並べ替えると、余白を取る列を付け直す（正常系）
test("test_attach_tables_when_menu_space_reordered", async () => {
  // 準備
  addStyles();
  const { attachTables } = await loadTables();
  const { root } = createRoot(spacedMenuTable({ values: ["a", "b", "c"] }));
  setRootWidth({ root, width: 900 });
  detachers.push(attachTables({ root }));
  expect(spacedHeads(root)).toEqual(["2"]);
  // 実行
  chooseMenuItem({ root, action: "settings" });
  moveColumnByKey({ root, column: 2, key: "ArrowUp" });
  moveColumnByKey({ root, column: 2, key: "ArrowUp" });
  // 検証
  expect(spacedHeads(root)).toEqual(["1"]);
});

// 場所の有無で、ボタンの縦の位置と高さを変える（正常系）
test("test_place_table_menu_button", async () => {
  // 準備
  addStyles();
  const { attachTables, placeTableMenuButton } = await loadTables();
  for (const extra of [{}, { collapse: { open: true } }]) {
    const { root } = createRoot(
      spacedMenuTable({
        values: Array.from({ length: 12 }, () => "ab"),
        extra,
      }),
    );
    setRootWidth({ root, width: 480 });
    detachers.push(attachTables({ root }));
    const find = (selector: string): HTMLElement =>
      defined(root.querySelector<HTMLElement>(selector));
    const wrapper = find(".mdmark-table");
    const button = find("button.mdmark-table-menu");
    const variable = (name: string): string =>
      wrapper.style.getPropertyValue(`--mdmark-table-menu-${name}`);
    // 実行・検証: 場所を取る
    wrapper.setAttribute("data-menu-space", "");
    placeTableMenuButton(wrapper);
    const head = find("thead").getBoundingClientRect();
    // 折りたたむ表では、折り畳みの中身を基準に位置を決める
    const frame = "collapse" in extra ? find(".mdmark-fold-body") : wrapper;
    const top = frame.getBoundingClientRect().top;
    const scroller = find(".mdmark-table-scroll").getBoundingClientRect();
    expect(
      Math.abs(Number.parseFloat(variable("top")) - (scroller.top - top)),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        Number.parseFloat(variable("height")) - (head.bottom - scroller.top),
      ),
    ).toBeLessThanOrEqual(0.5);
    const outside =
      frame === wrapper
        ? 0
        : Number.parseFloat(getComputedStyle(frame).paddingRight);
    expect(
      Math.abs(Number.parseFloat(variable("end")) - outside),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(button.getBoundingClientRect().left - scroller.right),
    ).toBeLessThanOrEqual(1);
    // 実行・検証: 場所を取らない
    wrapper.removeAttribute("data-menu-space");
    placeTableMenuButton(wrapper);
    expect(variable("height")).toBe("");
    const placed = button.getBoundingClientRect();
    const row = find("thead").getBoundingClientRect();
    expect(
      Math.abs(placed.top + placed.height / 2 - (row.top + row.height / 2)),
    ).toBeLessThanOrEqual(1);
  }
});

/** 縦と横にはみ出す表の列の定義（1 列目は値の候補で絞り込む） */
const filledColumns = () =>
  wideColumns({ count: 12 }).map((...[column, index]) =>
    index === 0
      ? {
          ...column,
          filter: { type: "select" as const, options: ["c0-1", "c0-2"] },
        }
      : column,
  );

/** 高さ 240px の要素に収めた、縦と横にはみ出す表を描いて表の操作を付ける */
const filledTable = async ({
  rows,
  processing = "element",
  page = 1,
}: {
  rows: number;
  processing?: "app" | "element";
  page?: number;
}) => {
  addStyles();
  const { attachTables, restoreTableState, captureTableState } =
    await loadTables();
  const onStateChange = vi.fn();
  const columns = filledColumns();
  const isApp = processing === "app";
  const parts = createFilledTable({
    columns,
    rows: filledRows({ count: rows, columns }),
    pageSize: 20,
    height: 240,
    ...(isApp ? { rowProcessing: processing, totalRows: 40 } : {}),
  });
  const { root, wrapper, scroller } = parts;
  detachers.push(
    attachTables({
      root,
      options: {
        onStateChange,
        rowProcessing: processing,
        ...(isApp ? { totalRows: 40 } : {}),
      },
    }),
  );
  if (page > 1) {
    restoreTableState({
      wrapper,
      state: { ...captureTableState(wrapper), page },
    });
  }
  await nextFrames();
  const setScroll = () => {
    scroller.scrollTo(50, 100);
  };
  const scrolled = () => [scroller.scrollTop, scroller.scrollLeft];
  return { ...parts, onStateChange, setScroll, scrolled };
};

/** 収めた表の本文の行の HTML */
const filledRowsHtml = (count: number): string => {
  const columns = filledColumns();
  return rowsHtmlOf({
    columns,
    rows: filledRows({ count, columns, from: 101 }),
    pageSize: 20,
    rowProcessing: "app",
    totalRows: 40,
  });
};

// 収めた表で、ページ・並べ替え・絞り込みを変えた時点で縦の位置のみを先頭へ戻す（正常系）
test.each(["element", "app"] as const)(
  "test_attach_tables_when_filled_rows_switched (%s)",
  async (processing) => {
    // 準備
    const { root, setScroll, scrolled } = await filledTable({
      rows: processing === "app" ? 20 : 40,
      processing,
    });
    const operations = [
      () => {
        pagerButton({ root, action: "next" }).click();
      },
      () => {
        root.querySelector<HTMLButtonElement>("thead .mdmark-sort")?.click();
      },
      () => {
        const { drawer } = openDrawer(root);
        findCheckbox({ drawer, text: "c0-1" }).click();
      },
    ];
    for (const operate of operations) {
      setScroll();
      const before = scrolled();
      // 実行
      operate();
      // 検証
      expect(before).toEqual([100, 50]);
      expect(scrolled()).toEqual([0, 50]);
    }
  },
);

// 収めた表で、ピン止めの操作では縦の位置を変えない（正常系）
test("test_attach_tables_when_filled_pinned", async () => {
  // 準備
  const { root, setScroll, scrolled } = await filledTable({ rows: 40 });
  setScroll();
  // 実行
  root.querySelector<HTMLButtonElement>("thead .mdmark-pin")?.click();
  // 検証
  expect(root.querySelector(".is-pinned-col")).not.toBeNull();
  expect(scrolled()[0]).toBe(100);
});

// 収めた表で、行を置き換えた後も縦と横の位置を保つ（正常系）
test("test_replace_table_rows_when_filled", async () => {
  // 準備
  const { replaceTableRows } = await loadRowReplacer();
  const { wrapper, scroller, setScroll, scrolled } = await filledTable({
    rows: 20,
    processing: "app",
  });
  setScroll();
  // 実行
  replaceTableRows({
    wrapper,
    rowsHtml: filledRowsHtml(20),
    totalRows: 40,
  });
  const same = scrolled();
  replaceTableRows({
    wrapper,
    rowsHtml: filledRowsHtml(8),
    totalRows: 40,
  });
  // 検証
  const end = scroller.scrollHeight - scroller.clientHeight;
  expect(same).toEqual([100, 50]);
  expect(end).toBeGreaterThan(0);
  expect(scrolled()[0]).toBe(Math.min(100, end));
});

// 収めた表で resetScroll を指定すると、縦の位置のみを先頭へ戻す（正常系）
test("test_replace_table_rows_when_reset_scroll", async () => {
  // 準備
  const { replaceTableRows } = await loadRowReplacer();
  const { wrapper, onStateChange, setScroll, scrolled } = await filledTable({
    rows: 20,
    processing: "app",
  });
  setScroll();
  onStateChange.mockClear();
  // 実行
  replaceTableRows({
    wrapper,
    rowsHtml: filledRowsHtml(20),
    totalRows: 40,
    resetScroll: true,
  });
  // 検証
  expect(scrolled()).toEqual([0, 50]);
  expect(onStateChange).not.toHaveBeenCalled();
});

// 収めた表で、最後のページに合わせた場合は縦の位置を先頭へ戻す（正常系）
test("test_replace_table_rows_when_filled_page_clamped", async () => {
  // 準備
  const { replaceTableRows } = await loadRowReplacer();
  const { root, wrapper, onStateChange, setScroll, scrolled } =
    await filledTable({ rows: 20, processing: "app", page: 2 });
  const page = pagerPage(root);
  setScroll();
  onStateChange.mockClear();
  // 実行
  replaceTableRows({
    wrapper,
    rowsHtml: filledRowsHtml(20),
    totalRows: 20,
  });
  // 検証
  expect(page).toBe("2 / 2");
  expect(pagerPage(root)).toBe("1 / 1");
  expect(scrolled()[0]).toBe(0);
  expect(onStateChange).toHaveBeenCalledTimes(1);
});

// 収めた表を縦にスクロールした状態で呼んでも、ボタンの位置を変えない（正常系）
test.each([true, false])(
  "test_place_table_menu_button_when_filled_scrolled (data-menu-space: %s)",
  async (spaced) => {
    // 準備
    const { attachStickyRows } = await import(
      "../../../../src/table/table-sticky.interact.ts"
    );
    const { placeTableMenuButton } = await loadTables();
    const { root, wrapper, scroller } = await filledTable({ rows: 40 });
    detachers.push(attachStickyRows(root));
    wrapper.toggleAttribute("data-menu-space", spaced);
    const top = () => wrapper.style.getPropertyValue("--mdmark-table-menu-top");
    const middleOf = (selector: string): number => {
      const { top: start, height } = defined(
        root.querySelector(selector),
      ).getBoundingClientRect();
      return start + height / 2;
    };
    placeTableMenuButton(wrapper);
    const before = top();
    // 実行
    scroller.scrollTop = 200;
    placeTableMenuButton(wrapper);
    // 検証
    expect(scroller.scrollTop).toBe(200);
    expect(top()).toBe(before);
    expect(
      Math.abs(middleOf("button.mdmark-table-menu") - middleOf("thead")),
    ).toBeLessThanOrEqual(1);
  },
);
