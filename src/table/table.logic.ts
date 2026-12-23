import type { TablePinMode } from "../config.ts";
import { defined } from "../shared/narrow.logic.ts";

/** 設定の `table.pin` が `through` でないときと、表の部品に `pinMode` を省いたときのピン止めの動き */
export const DEFAULT_TABLE_PIN_MODE: TablePinMode = "each";

/** 絞り込みの種類 */
export type FilterKind = "select" | "text" | "date";

/** `filter=` に記載できる絞り込みの種類。省いたときは先頭 */
export const FILTER_KINDS: readonly FilterKind[] = ["select", "text", "date"];

/** 列 1 つに適用した絞り込み */
export type FilterValue = {
  /** 列の位置 */
  column: number;
  /** `select` の選んだ値 */
  values?: string[] | undefined;
  /** `text` のキーワード */
  text?: string | undefined;
  /** `date` の開始日（`YYYY-MM-DD`） */
  from?: string | undefined;
  /** `date` の終了日（`YYYY-MM-DD`） */
  to?: string | undefined;
  /** 値の配列の列の絞り込みの方法（どれかを含む・全てを含む） */
  match?: "any" | "all" | undefined;
};

/** セルの文字の前後の空白と `,` を除いて数にする。空か数として読み込めなければ `undefined` */
export const parseNumberCell = (text: string): number | undefined => {
  const normalized = text.replaceAll(",", "").trim();
  if (normalized === "" || !Number.isFinite(Number(normalized))) {
    return undefined;
  }
  return Number(normalized);
};

/** 文字の並べ替えの照合: 日本語の辞書の順で、数字を数として比べる */
const collator = new Intl.Collator("ja", { numeric: true });

/** 並べ替えの比較。両方が数値なら数の大きさ、それ以外は辞書の順で比べる */
export const compareCells = ({ a, b }: { a: string; b: string }): number => {
  const left = parseNumberCell(a);
  const right = parseNumberCell(b);
  if (left !== undefined && right !== undefined) {
    return left - right;
  }
  return collator.compare(a, b);
};

/** 値ごとの並べ替えの順で比べるセル */
export type SortCell = {
  /** セルの文字。順の番号で前後を決定できないときに `compareCells` で比べる */
  text: string;
  /** 順の番号と照合するセルの値。前後の空白を除いて照合する */
  values: string[];
};

/** 値が、文字のキーと整数の番号の組のオブジェクトか */
export const isSortOrder = (
  value: unknown,
): value is Record<string, number> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((number) => Number.isInteger(number));
};

/** セルの値のうち順の番号を持つ値の最も小さい番号。持つ値が無ければ `undefined` */
const sortNumberOf = ({
  cell,
  order,
}: {
  cell: SortCell;
  order: Record<string, number>;
}): number | undefined => {
  const numbers = cell.values
    .map((value) => value.trim())
    .filter((value) => Object.hasOwn(order, value))
    .map((value) => defined(order[value]) satisfies number);
  return numbers.length ? Math.min(...numbers) : undefined;
};

/** 順の番号でセルを比べ、番号の無いセルを向きによらず後ろに配置する */
export const compareSortCells = ({
  a,
  b,
  options,
}: {
  a: SortCell;
  b: SortCell;
  options: { direction: 1 | -1; order?: Record<string, number> | undefined };
}): number => {
  const { direction, order } = options;
  if (order) {
    const left = sortNumberOf({ cell: a, order });
    const right = sortNumberOf({ cell: b, order });
    if (left !== undefined && right === undefined) {
      return -1;
    }
    if (left === undefined && right !== undefined) {
      return 1;
    }
    if (left !== undefined && right !== undefined && left !== right) {
      return direction * (left - right);
    }
  }
  return direction * compareCells({ a: a.text, b: b.text });
};

/** 日付として読み込めるセルの文字を `YYYY-MM-DD` にする。読み込めなければ `undefined` */
const toIsoDate = (text: string): string | undefined => {
  const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text.trim());
  if (!match) {
    return undefined;
  }
  const [, year, month, day] = match;
  return `${String(year)}-${String(month?.padStart(2, "0"))}-${String(day?.padStart(2, "0"))}`;
};

/** セルが絞り込みに合うか。値が空の絞り込みは全てに合う */
export const matchesFilter = ({
  cell,
  kind,
  value,
}: {
  cell: string;
  kind: FilterKind;
  value: FilterValue;
}): boolean => {
  if (kind === "select") {
    return !value.values?.length || value.values.includes(cell);
  }
  if (kind === "text") {
    return !value.text || cell.toLowerCase().includes(value.text.toLowerCase());
  }
  return matchesDateRange({ cell, value });
};

/** セルの日付が、絞り込みの期間（`from`・`to`。両方空なら全て）に入るか。日付として読めないセルは入らない */
const matchesDateRange = ({
  cell,
  value,
}: {
  cell: string;
  value: FilterValue;
}): boolean => {
  const { from, to } = value;
  if (!from && !to) {
    return true;
  }
  const date = toIsoDate(cell);
  if (date === undefined) {
    return false;
  }
  return (!from || date >= from) && (!to || date <= to);
};

/** 集計の計算 */
export type TotalCalc = "sum" | "avg" | "count";

/** `total=列名:計算` に記載できる計算。集計の行のタイトルは `TOTAL_LABELS` */
export const TOTAL_CALCS: readonly TotalCalc[] = ["sum", "avg", "count"];

/** 集計の行に出すタイトル */
export const TOTAL_LABELS: Readonly<Record<TotalCalc, string>> = {
  sum: "合計",
  avg: "平均",
  count: "件数",
};

/** 平均する値が無いときの表示 */
const NO_VALUE = "—";

/** 集計の値の書式: 桁区切りを付け、小数は 2 桁までにする */
const totalFormat = new Intl.NumberFormat("ja", { maximumFractionDigits: 2 });

/** セルの文字を集計して表示する文字にする。`sum`・`avg` は数として読み込めるセルだけ、`count` は空でないセルを数える */
export const computeTotal = ({
  cells,
  calc,
}: {
  cells: string[];
  calc: TotalCalc;
}): string => {
  if (calc === "count") {
    return totalFormat.format(
      cells.filter((cell) => cell.trim() !== "").length,
    );
  }
  const numbers = cells
    .map(parseNumberCell)
    .filter((value): value is number => value !== undefined);
  const sum = numbers.reduce((...[total, value]) => total + value, 0);
  if (calc === "sum") {
    return totalFormat.format(sum);
  }
  return numbers.length > 0
    ? totalFormat.format(sum / numbers.length)
    : NO_VALUE;
};

/** 集計する列と計算 */
export type TotalSpec = { column: number; calc: TotalCalc };

/** 数として読み込めない値を持つ、集計する列と計算 */
export type UnreadableTotal = {
  column: number;
  calc: "sum" | "avg";
  /** 読み込めないセルの文字（重なりを除いて現れた順） */
  values: string[];
};

/** `sum`・`avg` の列ごとに、空でなく数として読み込めないセルの文字を集める。読み込めないセルが無い列と計算、`count` は返却しない */
export const findUnreadableTotals = ({
  rows,
  totals,
}: {
  rows: string[][];
  totals: TotalSpec[];
}): UnreadableTotal[] => {
  const found: UnreadableTotal[] = [];
  for (const { column, calc } of totals) {
    if (calc === "count") {
      continue;
    }
    const values = new Set<string>();
    for (const row of rows) {
      const cell = row[column] ?? "";
      if (cell.trim() !== "" && parseNumberCell(cell) === undefined) {
        values.add(cell);
      }
    }
    if (values.size > 0) {
      found.push({ column, calc, values: [...values] });
    }
  }
  return found;
};

/** 行ごとのセルの文字を、セルをタブで、行を改行で区切った文字にする。セルの中のタブと改行は空白 1 つにする */
export const tableToTsv = (rows: string[][]): string => {
  return rows
    .map((row) => row.map((cell) => cell.replace(/[\t\r\n]+/g, " ")).join("\t"))
    .join("\n");
};

/** 行ごとのセルの文字を、先頭の行を見出しの行にした Markdown の表にする。セルの中の `|` は `\|` にし、改行は空白 1 つにする */
export const tableToMarkdown = (rows: string[][]): string => {
  const line = (row: string[]): string =>
    `| ${row.map((cell) => cell.replace(/[\r\n]+/g, " ").replaceAll("|", "\\|")).join(" | ")} |`;
  const [head, ...body] = rows;
  if (head === undefined) {
    return "";
  }
  const separator = `| ${head.map(() => "---").join(" | ")} |`;
  return [line(head), separator, ...body.map(line)].join("\n");
};

/** `animation-timeline` を持たないブラウザで、見出し行を下げる量（0 以上）と集計の行を動かす量（0 以下。集計の行が無ければ 0）を、ずらす前の位置から求める */
export const stickyShift = ({
  stickyTop,
  viewportBottom,
  headTop,
  headBottom,
  bodyTop,
  bodyBottom,
  footTop,
  footBottom,
}: {
  stickyTop: number;
  viewportBottom: number;
  headTop: number;
  headBottom: number;
  bodyTop: number;
  bodyBottom: number;
  footTop?: number | undefined;
  footBottom?: number | undefined;
}): { head: number; foot: number } => {
  const headMax = Math.max(bodyBottom - headBottom, 0);
  const head = Math.min(Math.max(stickyTop - headTop, 0), headMax);
  if (footTop === undefined || footBottom === undefined) {
    return { head, foot: 0 };
  }
  const footMin = Math.min(bodyTop - footTop, 0);
  const foot = Math.max(Math.min(viewportBottom - footBottom, 0), footMin);
  return { head, foot };
};

/** `animation-timeline` を持つブラウザで、CSS のアニメーションが使用する動く範囲（px）を求める。集計の行が無ければ `footMax`・`footEnd` は 0 */
export const stickyRange = ({
  tableTop,
  tableBottom,
  headTop,
  headBottom,
  bodyTop,
  bodyBottom,
  footTop,
  footBottom,
}: {
  tableTop: number;
  tableBottom: number;
  headTop: number;
  headBottom: number;
  bodyTop: number;
  bodyBottom: number;
  footTop?: number | undefined;
  footBottom?: number | undefined;
}): {
  headStart: number;
  headMax: number;
  footMax: number;
  footEnd: number;
} => {
  const headStart = headTop - tableTop;
  const headMax = Math.max(bodyBottom - headBottom, 0);
  if (footTop === undefined || footBottom === undefined) {
    return { headStart, headMax, footMax: 0, footEnd: 0 };
  }
  return {
    headStart,
    headMax,
    footMax: Math.max(footTop - bodyTop, 0),
    footEnd: tableBottom - footBottom,
  };
};

/** 見出しの格子のうち、セルが覆うマス（格子の最下段まで）にセルの位置を記録する */
const fillGrid = ({
  grid,
  at,
}: {
  grid: Array<Array<{ row: number; cell: number; colSpan: number }>>;
  at: {
    row: number;
    cell: number;
    column: number;
    span: { rowSpan: number; colSpan: number };
  };
}): void => {
  const { row, cell, column, span } = at;
  const end = Math.min(grid.length, row + span.rowSpan);
  for (const line of grid.slice(row, end)) {
    for (let c = column; c < column + span.colSpan; c++) {
      line[c] = { row, cell, colSpan: span.colSpan };
    }
  }
};

/** 見出しの行ごとのセルの `rowspan`・`colspan` から、列ごとに、その列だけを覆い最下段まで届くセルの位置を返却する。複数の列をまたぐセルしか無い列は `undefined` */
export const bottomHeadCells = (
  rows: Array<Array<{ rowSpan: number; colSpan: number }>>,
): Array<{ row: number; cell: number } | undefined> => {
  // 格子の行ごとに、上の行から縦に結合したセルが覆う列を記録する
  const grid: Array<Array<{ row: number; cell: number; colSpan: number }>> =
    rows.map(() => []);
  for (const [row, cells] of rows.entries()) {
    let column = 0;
    for (const [cell, span] of cells.entries()) {
      while (grid[row]?.[column]) {
        column += 1;
      }
      fillGrid({ grid, at: { row, cell, column, span } });
      column += span.colSpan;
    }
  }
  const bottom = grid.at(-1) ?? [];
  // 結合したセルが覆わない列は空き（undefined）になる
  return Array.from(
    bottom,
    (item: { row: number; cell: number; colSpan: number } | undefined) =>
      item && item.colSpan === 1
        ? { row: item.row, cell: item.cell }
        : undefined,
  );
};

/** 結合する列の範囲に行を加える: 範囲の始まりの行の `rowspan` を 1 つ増やし、加えた行を 0 にする */
const joinSpan = ({
  spans,
  at,
}: {
  spans: number[][];
  at: { start: number; row: number; index: number };
}): void => {
  const startSpans = spans[at.start];
  const rowSpans = spans[at.row];
  if (startSpans && rowSpans) {
    startSpans[at.index] = (startSpans[at.index] ?? 1) + 1;
    rowSpans[at.index] = 0;
  }
};

/** 表示している行の結合する列の値から、列ごとに隣り合う同じ値の範囲の `rowspan` を決める。範囲の始まりは覆う行の数、続く行は 0。左にある結合する列の範囲の切れ目でも切る */
export const mergeSpans = ({
  values,
  columns,
}: {
  values: string[][];
  columns: number[];
}): number[][] => {
  const spans = values.map(() => columns.map(() => 1));
  // 列ごとの、今の範囲の始まりの行
  const starts = columns.map(() => 0);
  for (let row = 1; row < values.length; row++) {
    // 最初に値が変わった列から右は、範囲を切る
    const found = columns.findIndex(
      (...[, index]) =>
        values[row]?.[index] !== values[starts[index] ?? 0]?.[index],
    );
    const breakAt = found === -1 ? columns.length : found;
    for (const [index] of columns.entries()) {
      if (index >= breakAt) {
        starts[index] = row;
      } else {
        joinSpan({ spans, at: { start: starts[index] ?? 0, row, index } });
      }
    }
  }
  return spans;
};

/** 先頭から `last` までの列の位置を返却する（`last` が負なら空） */
const columnsThrough = (last: number): number[] =>
  Array.from({ length: Math.max(0, last + 1) }, (...[, index]) => index);

/** `data-pin` の位置・行見出しの列の数・ピン止めの動きから、描いた直後に留める列の位置を小さい順に返却する */
export const initialPinnedColumns = ({
  pin,
  rowHeadCount,
  mode,
  pinDefault,
  unpin = [],
}: {
  /** `data-pin` の位置（無ければ空） */
  pin: number[];
  /** `th scope="row"` の行見出しの列の数 */
  rowHeadCount: number;
  /** ピン止めの動き */
  mode: TablePinMode;
  /** `data-pin` が無いときに既定の列を留めるか（設定の `table.pin_default`） */
  pinDefault: boolean;
  /** `data-unpin` の位置（既定で留める列から除く。無ければ空） */
  unpin?: number[];
}): number[] => {
  // 留める元の列は、pinned の列、無ければ pinDefault のときだけ行見出しの全ての列（行見出しも無ければ先頭の列）から pinned の false の列を除いたもの
  const base =
    pin.length > 0
      ? [...new Set(pin)].sort((...[a, b]) => a - b)
      : pinDefault
        ? columnsThrough(Math.max(1, rowHeadCount) - 1).filter(
            (column) => !unpin.includes(column),
          )
        : [];
  if (base.length === 0) {
    return [];
  }
  return mode === "each" ? base : columnsThrough(Math.max(...base));
};

/** ピン止めのボタンを押した列と今の留める列から、新しい留める列の位置を小さい順に返却する（指定された配列は書き換えない） */
export const togglePinnedColumn = ({
  pinned,
  column,
  mode,
}: {
  /** 今の留める列 */
  pinned: number[];
  /** 押した列の位置 */
  column: number;
  /** ピン止めの動き */
  mode: TablePinMode;
}): number[] => {
  if (mode === "each") {
    // 押した列が留める列にあれば除き、無ければ加える
    return pinned.includes(column)
      ? pinned.filter((item) => item !== column)
      : [...pinned, column].sort((...[a, b]) => a - b);
  }
  // 押した列が留める列の最も右なら解除し、それ以外は押した列までにする
  return Math.max(-1, ...pinned) === column ? [] : columnsThrough(column);
};

/** 列ごとの幅と留める列から、留める列ごとにそれより左で留めた列の幅の合計（`start`）と右で留めた列の幅の合計（`end`）を返却する */
export const pinOffsets = ({
  widths,
  pinned,
}: {
  /** 列ごとの幅（隠した列は 0） */
  widths: number[];
  /** 留める列の位置 */
  pinned: number[];
}): Map<number, { start: number; end: number }> => {
  const sorted = [...new Set(pinned)].sort((...[a, b]) => a - b);
  const total = sorted.reduce(
    (...[sum, column]) => sum + (widths[column] ?? 0),
    0,
  );
  const offsets = new Map<number, { start: number; end: number }>();
  let start = 0;
  for (const column of sorted) {
    const width = widths[column] ?? 0;
    offsets.set(column, { start, end: total - start - width });
    start += width;
  }
  return offsets;
};

/** 選んだ列を左から順に幅を足し、表の見えている幅に収まる列（`fitted`）と、見えている幅を超える列から右の列（`unpinned`）に分けて返却する */
export const fitPinnedColumns = ({
  widths,
  pinned,
  visibleWidth,
}: {
  /** 列ごとの幅（隠した列は 0） */
  widths: number[];
  /** 選んだ列の位置 */
  pinned: number[];
  /** 表を包む要素の `clientWidth` */
  visibleWidth: number;
}): { fitted: number[]; unpinned: number[] } => {
  const sorted = [...new Set(pinned)].sort((...[a, b]) => a - b);
  const fitted: number[] = [];
  let total = 0;
  for (const [index, column] of sorted.entries()) {
    total += widths[column] ?? 0;
    // 超えた列より右の列は、幅が小さくても留めない
    if (total > visibleWidth) {
      return { fitted, unpinned: sorted.slice(index) };
    }
    fitted.push(column);
  }
  return { fitted, unpinned: [] };
};

/** 列の幅を、列の最小幅から上限までに収めた値を返却する。上限が最小幅より小さいときは最小幅を返す */
export const clampColumnWidth = ({
  width,
  min,
  max,
}: {
  /** 指定したい幅（px） */
  width: number;
  /** 列の最小幅（px） */
  min: number;
  /** 上限（px） */
  max: number;
}): number => {
  return Math.max(min, Math.min(width, max));
};

/** 表の見えている幅から、ほかに留めている列の幅の合計を引いた幅を返却する。表がはみ出していないときは見えている幅をそのまま返す */
export const columnWidthLimit = ({
  visibleWidth,
  overflowing,
  widths,
  pinned,
  column,
  natural = 0,
}: {
  /** 表を包む要素の `clientWidth` */
  visibleWidth: number;
  /** 表がはみ出しているか */
  overflowing: boolean;
  /** 列ごとの幅（隠した列は 0） */
  widths: number[];
  /** 留めている列の位置 */
  pinned: number[];
  /** 幅を変える列の位置 */
  column: number;
  /** その列の最も長い行が折り返さずに収まる幅（px） */
  natural?: number | undefined;
}): number => {
  if (!overflowing || !pinned.includes(column)) {
    return Math.max(visibleWidth, natural);
  }
  const others = [...new Set(pinned)]
    .filter((item) => item !== column)
    .reduce((...[sum, item]) => sum + (widths[item] ?? 0), 0);
  return visibleWidth - others;
};

/** 改行で分けた 1 行がこの文字数（コードポイントの数）以上のセルを持つ列を長文の列にする */
export const LONG_COLUMN_CHARS = 20;

/** 設定の `table.long_column_min` が無いか読み込めないときの、長文の列の最小の幅（em） */
export const DEFAULT_LONG_COLUMN_MIN_EM = 45;

/** 設定の `table.column_max_ratio` が無いか読み込めないときの、1 列の幅の上限を決める割合（表の見える幅に掛ける） */
export const DEFAULT_COLUMN_MAX_RATIO = 0.8;

/** 数値（`,`・`.`・`%` を含む）の文字 */
const NUMBER_TEXT = /^[-+]?[\d,.]+%?$/;

/** 日付（`YYYY-MM-DD`・`YYYY/M/D`）の文字 */
const DATE_TEXT = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/;

/** チェックの印 */
const CHECK_TEXT = /^[✓✔]$/;

/** セルの文字が、空・数値・日付・✓ のどれかなら `true` */
export const isCompactCellText = (text: string): boolean =>
  text === "" ||
  NUMBER_TEXT.test(text) ||
  DATE_TEXT.test(text) ||
  CHECK_TEXT.test(text);

/** 列ごとのセルを改行で分けた行（`findLongColumns` の引数） */
export type ColumnLines = {
  /** 見出しのセルの行 */
  head: string[];
  /** 本文のセルごとの行と、短い値だけのセルか */
  cells: { lines: string[]; compact: boolean }[];
};

/** 行の文字数（コードポイントの数）が `LONG_COLUMN_CHARS` 以上か */
const isLongLine = (line: string): boolean =>
  Array.from(line).length >= LONG_COLUMN_CHARS;

/** 本文のセルが全て短い値でなく、見出しか本文のセルの行のどれかが `LONG_COLUMN_CHARS` 文字以上の列の位置を、小さい順に返却する */
export const findLongColumns = (columns: ColumnLines[]): number[] =>
  columns.flatMap((...[column, index]) => {
    const allCompact =
      column.cells.length > 0 && column.cells.every((cell) => cell.compact);
    const longCell = column.cells.some(
      (cell) => !cell.compact && cell.lines.some(isLongLine),
    );
    return !allCompact && (column.head.some(isLongLine) || longCell)
      ? [index]
      : [];
  });

/** 長文の列のうち `sorts` で `true` を指定していない列と、`sorts` で `false` を指定した列の位置を、小さい順に返却する */
export const findNoSortColumns = ({
  long,
  sorts,
}: {
  /** 長文の列の位置 */
  long: number[];
  /** `columns.{列名}.sort` を記載した列と値 */
  sorts: Array<{ column: number; sort: boolean }>;
}): number[] => {
  const sortOf = new Map(sorts.map(({ column, sort }) => [column, sort]));
  const columns = new Set([
    ...long.filter((column) => sortOf.get(column) !== true),
    ...sorts.filter(({ sort }) => !sort).map(({ column }) => column),
  ]);
  return [...columns].sort((...[a, b]) => a - b);
};

/** `filter.type` を省いた列の絞り込みの種類。候補から選べない列（長文の列・候補を持たない列）なら `text`、ほかは `select` */
export const defaultFilterKind = (unselectable: boolean): FilterKind =>
  unselectable ? "text" : "select";

/** 列の折り返すかと最小の幅・望む幅（px） */
export type ColumnBounds = { wraps: boolean; min: number; wanted: number };

/** 列が折り返すかと最小の幅・望む幅を決める（読者がつまみで幅を変えた列は呼ぶ側で除く） */
export const columnBounds = ({
  nowrap,
  long,
  range,
  longest,
  longestWord,
  em,
  longColumnMin,
}: {
  /** `width.mode` が `nowrap` か */
  nowrap: boolean;
  /** 長文の列か */
  long: boolean;
  /** `data-width` の範囲（em） */
  range?: { min?: number; max?: number };
  /** 最も長い行の幅（px。セルの余白と罫線を含む） */
  longest: number;
  /** 最も長い半角の単語の幅（px。セルの余白と罫線を含む） */
  longestWord: number;
  /** 表の文字の大きさ（px） */
  em: number;
  /** 長文の列の最小の幅（em） */
  longColumnMin: number;
}): ColumnBounds => {
  if (nowrap || (range === undefined && !long)) {
    return { wraps: false, min: longest, wanted: longest };
  }
  const max =
    range?.max === undefined ? Number.POSITIVE_INFINITY : range.max * em;
  const base =
    range?.min === undefined
      ? Math.min(longest, Math.max(longColumnMin * em, longestWord))
      : range.min * em;
  // 最も長い半角の単語は折り返せないため、`range.max` より優先する
  const min = Math.max(Math.min(base, max), longestWord);
  return { wraps: true, min, wanted: Math.max(min, Math.min(longest, max)) };
};

/** 折り返す列へ、残りの幅を望む幅の比で分ける。最小の幅を下回る列は最小の幅で止めて、止めた列を除いた残りを分け直す */
const shareRest = ({
  wrapping,
  rest,
  widths,
}: {
  wrapping: Array<{ index: number; min: number; wanted: number }>;
  rest: number;
  widths: number[];
}): void => {
  let open = wrapping;
  let left = rest;
  for (;;) {
    const total = open.reduce((...[sum, column]) => sum + column.wanted, 0);
    const stopped = open.filter(
      (column) => (left * column.wanted) / total < column.min,
    );
    if (stopped.length === 0) {
      for (const column of open) {
        widths[column.index] = (left * column.wanted) / total;
      }
      return;
    }
    for (const column of stopped) {
      widths[column.index] = column.min;
      left -= column.min;
    }
    open = open.filter((column) => !stopped.includes(column));
    if (open.length === 0) {
      return;
    }
  }
};

/** 上限まで狭めた列へ、残りの幅を狭める前の幅の比で分ける。狭める前の幅を超える列はその幅で止めて、止めた列を除いた残りを分け直す */
const shareCappedRest = ({
  columns,
  rest,
  widths,
}: {
  columns: Array<{ index: number; min: number }>;
  rest: number;
  /** 上限まで狭めた幅。余りを加えた幅に書き換える */
  widths: number[];
}): void => {
  let open = columns;
  let left = rest;
  while (open.length > 0) {
    const total = open.reduce((...[sum, column]) => sum + column.min, 0);
    const widened = open.map((column) => ({
      ...column,
      width: (widths[column.index] ?? 0) + (left * column.min) / total,
    }));
    const stopped = widened.filter((column) => column.width > column.min);
    if (stopped.length === 0) {
      for (const column of widened) {
        widths[column.index] = column.width;
      }
      return;
    }
    for (const column of stopped) {
      left -= column.min - (widths[column.index] ?? 0);
      widths[column.index] = column.min;
    }
    const indexes = new Set(stopped.map((column) => column.index));
    open = open.filter((column) => !indexes.has(column.index));
  }
};

/** 幅を分ける列 1 つ */
export type DistributedColumn = ColumnBounds & {
  /** 読者がつまみで幅を変えた列か（`wanted` の幅のまま分けない） */
  fixed?: boolean;
  /** 上限まで狭めてよい列か */
  cappable?: boolean;
  /** 狭める下限（px） */
  floor?: number;
  /** 幅を指定していない場合の最小の幅（px。省くと `min`） */
  natural?: number;
};

/** 見える幅を超える表の、上限を超える列の位置。`fixed` の列も幅を指定していない場合の幅で数える */
const cappedColumnsOf = ({
  columns,
  available,
  cap,
}: {
  columns: DistributedColumn[];
  available: number;
  cap: number;
}): number[] => {
  const naturals = columns.map((column) => column.natural ?? column.min);
  if (naturals.reduce((...[sum, width]) => sum + width, 0) <= available) {
    return [];
  }
  return columns.flatMap((...[column, index]) =>
    column.cappable && (naturals[index] ?? 0) > cap ? [index] : [],
  );
};

/** 列ごとの最小の幅・望む幅と表の見える幅から、列の幅（px）と横にスクロールさせるかと、上限まで狭める列の位置を返却する */
export const distributeColumnWidths = ({
  columns,
  available,
  cap,
}: {
  columns: DistributedColumn[];
  available: number;
  /** 1 列の幅の上限（px。省くと狭めない） */
  cap?: number;
}): { widths: number[]; overflow: boolean; capped: number[] } => {
  const capped =
    cap === undefined ? [] : cappedColumnsOf({ columns, available, cap });
  const minimum = columns.reduce((...[sum, column]) => sum + column.min, 0);
  if (minimum > available) {
    const narrowed = capped.flatMap((index) => {
      const column = columns[index];
      return column && !column.fixed ? [{ index, min: column.min }] : [];
    });
    const widths = columns.map((column) => column.min);
    for (const { index, min } of narrowed) {
      // 下限が狭める前の幅より広い列は、狭める前の幅より広げない
      widths[index] = Math.min(
        min,
        Math.max(cap ?? 0, columns[index]?.floor ?? 0),
      );
    }
    const rest = available - widths.reduce((...[sum, width]) => sum + width, 0);
    if (rest < 0) {
      return { widths, overflow: true, capped };
    }
    shareCappedRest({ columns: narrowed, rest, widths });
    return { widths, overflow: false, capped };
  }
  // 収まる表は狭めない。読者が幅を変えた列は、折り返しを変えないよう上限を超える列のまま残す
  const kept = capped.filter((index) => columns[index]?.fixed);
  const widths = columns.map((column) => column.wanted);
  const wanted = widths.reduce((...[sum, width]) => sum + width, 0);
  if (wanted <= available) {
    return { widths, overflow: false, capped: kept };
  }
  const wrapping = columns.flatMap((...[column, index]) =>
    column.wraps && !column.fixed
      ? [{ index, min: column.min, wanted: column.wanted }]
      : [],
  );
  const fixed = columns
    .filter((column) => !column.wraps || column.fixed)
    .reduce((...[sum, column]) => sum + column.wanted, 0);
  shareRest({ wrapping, rest: available - fixed, widths });
  return { widths, overflow: false, capped: kept };
};

/** 列が属する結合した見出しの範囲とピン止めの側 */
export type ColumnPlace = {
  /** 結合した見出しの範囲（`{行}:{位置}`。範囲の外は `undefined`） */
  group: string | undefined;
  /** ピン止めした列か */
  pinned: boolean;
};

/** 動かす列と動かす先の列が同じ結合した見出しの範囲で、ピン止めの同じ側にあるときだけ `true` を返却する */
export const canMoveColumn = ({
  from,
  to,
}: {
  from: ColumnPlace;
  to: ColumnPlace;
}): boolean => {
  return from.group === to.group && from.pinned === to.pinned;
};

/** 列の順（元の列の位置の並び）の `column` を `target` の前か後ろへ動かした新しい並びを返却する */
export const moveColumn = ({
  order,
  column,
  target,
  side,
}: {
  /** 今の列の順 */
  order: number[];
  /** 動かす列（元の列の位置） */
  column: number;
  /** 動かす先の列（元の列の位置） */
  target: number;
  /** `target` の前か後ろか */
  side: "before" | "after";
}): number[] => {
  if (column === target) {
    return [...order];
  }
  const rest = order.filter((value) => value !== column);
  const at = rest.indexOf(target);
  if (at === -1) {
    return [...order];
  }
  rest.splice(side === "before" ? at : at + 1, 0, column);
  return rest;
};

/** 区切る前の行の数・1 ページの行数・望むページから、全ページ数・1〜全ページ数に収めた今のページ・今のページの先頭と末尾の行の番号（1 始まり。0 行はどちらも 0）を返却する */
export const tablePageRange = ({
  total,
  pageSize,
  page,
}: {
  /** 絞り込みを適用した後で、区切る前の行の数 */
  total: number;
  /** 1 ページの行数 */
  pageSize: number;
  /** 望むページ（1 始まり） */
  page: number;
}): { page: number; pages: number; first: number; last: number } => {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(pages, Math.max(1, page));
  if (total === 0) {
    return { page: current, pages, first: 0, last: 0 };
  }
  const first = (current - 1) * pageSize + 1;
  return {
    page: current,
    pages,
    first,
    last: Math.min(total, current * pageSize),
  };
};
