import { expect, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { defined } from "../../../src/shared/narrow.logic.ts";

/** 1px の誤差 */
const TOLERANCE_PX = 1;

/** 全角の文字を指定した数だけ並べる */
const fullWidth = (count: number): string => "あ".repeat(count);

/** 1 つの表の列名と本文のセル（Markdown の記載どおり） */
type TableSource = { mark: string; columns: string[]; rows: string[][] };

/** 表の指定を、マーカーで囲んだ Markdown にする */
export const tableMarkdown = ({ mark, columns, rows }: TableSource): string =>
  [
    `<!-- table: ${mark} -->`,
    "",
    `| ${columns.join(" | ")} |`,
    `|${" --- |".repeat(columns.length)}`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
    "",
    "<!-- /table -->",
    "",
  ].join("\n");

/** 種類 `data` の表のマーカーの引数 */
export const DATA_MARK = '{"kind": "data"}';

/** 最後の列が全角 120 文字の 6 列の表の列名と行 */
const SIX_COLUMNS = {
  columns: ["番号", "工程", "更新日", "状態", "担当", "説明"],
  rows: [["1", "受付", "2026-10-01", "確認中", "窓口", fullWidth(120)]],
};

/** 半角 160 文字の単語 */
const LONG_WORD = "example_identifier_".repeat(9).slice(0, 160);

/** 文字数の多い 4 つの表（長文・長い単語・長い行内のコード・`nowrap` の長文） */
export const LONG_TEXT_TABLES: TableSource[] = [
  { mark: DATA_MARK, ...SIX_COLUMNS },
  {
    mark: DATA_MARK,
    columns: ["名前", "状態", "識別子"],
    rows: [["表の幅", "確認中", LONG_WORD]],
  },
  {
    mark: DATA_MARK,
    columns: ["名前", "状態", "コード"],
    rows: [["表の幅", "確認中", `\`${LONG_WORD}\``]],
  },
  {
    mark: '{"kind": "data", "columns": {"説明": {"width": {"mode": "nowrap"}}}}',
    ...SIX_COLUMNS,
  },
];

/** 文字数の多い 4 つの表を持つ Markdown */
export const LONG_TEXT_MARKDOWN =
  LONG_TEXT_TABLES.map(tableMarkdown).join("\n");

/** 列名が `列1` から、値が `v1` からの連番の表の Markdown。`cell` で値を差し替える */
export const manyColumnsMarkdown = ({
  columns,
  rows = 3,
  mark = DATA_MARK,
  cell,
}: {
  columns: number;
  rows?: number;
  mark?: string;
  cell?: (place: { row: number; column: number }) => string | undefined;
}): string => {
  const numbers = Array.from({ length: columns }, (...[, index]) => index + 1);
  return tableMarkdown({
    mark,
    columns: numbers.map((column) => `列${String(column)}`),
    rows: Array.from({ length: rows }, (...[, index]) =>
      numbers.map(
        (column) => cell?.({ row: index + 1, column }) ?? `v${String(column)}`,
      ),
    ),
  });
};

/** 画面の幅を紙の幅に、媒体を印刷にする */
export const showPaper = async (width: number): Promise<void> => {
  await commands.emulateMedia("print");
  await page.viewport(width, 800);
};

/** 画面の幅を `width` に、媒体を画面に戻す */
export const showScreen = async (width: number): Promise<void> => {
  await commands.emulateMedia(null);
  await page.viewport(width, 800);
};

/** 画面の幅を 1280px にして `run` を実行し、終わったら媒体と画面の大きさを元に戻す */
export const withPrintPage = async (run: () => Promise<void>) => {
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(1280, 800);
  try {
    await run();
  } finally {
    await commands.emulateMedia(null);
    await page.viewport(original.width, original.height);
  }
};

/** 要素の中の表を全て返却する */
export const tablesIn = (el: Element): HTMLTableElement[] => [
  ...el.querySelectorAll("table"),
];

/** 表の本文の行のうち、行の詳細と通知を除いた行 */
export const dataRows = (table: HTMLTableElement): HTMLTableRowElement[] =>
  [...defined(table.tBodies[0]).rows].filter(
    (row) => !row.matches(".mdmark-row-detail, .mdmark-table-empty"),
  );

/** 行の `index` 番目のセル */
export const cellAt = ({
  row,
  index,
}: {
  row: HTMLTableRowElement | undefined;
  index: number;
}): HTMLTableCellElement => defined(defined(row).cells[index]);

/** 表示されているか（配置された矩形を持つか） */
export const isLaidOut = (element: Element | null): boolean =>
  (element?.getClientRects().length ?? 0) > 0;

/** セルの前に出す列名（`::before` の文字） */
export const labelOf = (cell: Element): string =>
  getComputedStyle(cell, "::before").content;

/** セルの中の文字の行の数 */
export const lineCountOf = (cell: Element): number => {
  const range = document.createRange();
  range.selectNodeContents(cell);
  const tops = [...range.getClientRects()]
    .filter((rect) => rect.width > 0)
    .map((rect) => rect.top)
    .sort((...[a, b]) => a - b);
  return tops.filter(
    (...[top, index]) => index === 0 || top - defined(tops[index - 1]) > 4,
  ).length;
};

/** 全ての表の右端が親の要素の右端以下で、親が横にはみ出さないことを確認する */
export const expectFits = async (tables: HTMLTableElement[]): Promise<void> => {
  await vi.waitFor(() => {
    for (const table of tables) {
      const parent = defined(table.parentElement ?? undefined);
      expect(isLaidOut(table)).toBe(true);
      expect(table.getBoundingClientRect().right).toBeLessThanOrEqual(
        parent.getBoundingClientRect().right + TOLERANCE_PX,
      );
      expect(parent.scrollWidth).toBeLessThanOrEqual(parent.clientWidth);
    }
  });
};

/** 全ての本文のセルの中身が、セルの幅に収まることを確認する */
export const expectBodyCellsFit = (tables: HTMLTableElement[]): void => {
  for (const cell of tables.flatMap((table) => [
    ...table.querySelectorAll("tbody td"),
  ])) {
    expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth);
  }
};

/** 表が行ごとの「列名: 値」を段に並べ、1 行目の 1 つ目と 2 つ目のセルが横に並ぶことを確認する */
export const expectStacked = (table: HTMLTableElement): void => {
  const [row] = dataRows(table);
  const first = cellAt({ row, index: 0 }).getBoundingClientRect();
  const second = cellAt({ row, index: 1 }).getBoundingClientRect();
  expect(isLaidOut(table.tHead)).toBe(false);
  expect(second.top).toBe(first.top);
  expect(second.left).toBeGreaterThan(first.left);
};

/** 2 つの長さの差が 1px 以内であることを確認する */
export const expectNear = ({
  actual,
  expected,
}: {
  actual: number;
  expected: number;
}): void => {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(TOLERANCE_PX);
};

/** 行の余白を除いた内側の幅 */
export const rowInnerWidth = (row: Element): number => {
  const style = getComputedStyle(row);
  return (
    row.clientWidth -
    Number.parseFloat(style.paddingLeft) -
    Number.parseFloat(style.paddingRight)
  );
};

/** 列名が `列一の名前` から、値が 7 文字の日本語と数字の、連番の列（`columns` は 9 以下） */
const SHORT_VALUE_COLUMNS = [
  "一",
  "二",
  "三",
  "四",
  "五",
  "六",
  "七",
  "八",
  "九",
].map((number) => `列${number}の名前`);

/** 必要な幅の異なる表の列名と 3 行の値 */
export const shortValueTable = (
  columns: number,
): Pick<TableSource, "columns" | "rows"> => ({
  columns: SHORT_VALUE_COLUMNS.slice(0, columns),
  rows: Array.from({ length: 3 }, (...[, row]) =>
    Array.from(
      { length: columns },
      (...[, column]) => `値の文字列${String(row + 1)}${String(column + 1)}`,
    ),
  ),
});

/** 表の右端が、包む要素の右端以下（差が 1px 以内）であることを確認する */
export const expectRightInside = ({
  table,
  area,
}: {
  table: HTMLTableElement;
  area: Element | null;
}): void => {
  expect(table.getBoundingClientRect().right).toBeLessThanOrEqual(
    defined(area ?? undefined).getBoundingClientRect().right + TOLERANCE_PX,
  );
};
