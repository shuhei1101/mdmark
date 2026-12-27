import type { TablePinMode } from "../config.ts";
import type { MdmarkColumnsChange } from "../mount.ts";
import { COPIED_NOTICE_MS, copyText } from "../shared/clipboard.interact.ts";
import { nearestKeys } from "../shared/focus-target.logic.ts";
import { iconSvg } from "../shared/icons.part.ts";
import {
  joinLayoutSteps,
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { defined, oneOf } from "../shared/narrow.logic.ts";
import { ownedElements } from "../shared/own-scope.interact.ts";
import { type PartStates, partKey } from "../shared/part-states.interact.ts";
import { watchResize } from "../shared/resize-watch.interact.ts";
import { rowIdFromHash } from "../shared/row-hash.logic.ts";
import { cellValue, visibleText } from "../shared/text.interact.ts";
import type { MdmarkTableRowProcessing } from "./mdmark-table.logic.ts";
import {
  bottomHeadCells,
  columnWidthLimit,
  compareCells,
  compareSortCells,
  computeTotal,
  DEFAULT_COLUMN_MAX_RATIO,
  DEFAULT_LONG_COLUMN_MIN_EM,
  FILTER_KINDS,
  type FilterKind,
  type FilterValue,
  findUnreadableTotals,
  fitPinnedColumns,
  initialPinnedColumns,
  isSortOrder,
  leftMergeSpans,
  matchesFilter,
  mergeSpans,
  pinOffsets,
  TOTAL_CALCS,
  TOTAL_LABELS,
  type TotalCalc,
  tablePageRange,
  tableToMarkdown,
  tableToTsv,
  togglePinnedColumn,
} from "./table.logic.ts";
import {
  COPY_FORMATS,
  type CopyFormat,
  type CopyState,
  matchesArrayFilter,
  narrowHiddenEyeLabel,
  orderFilterCandidates,
  PIN_UNPINNED_SUFFIX,
  renderCopyPanel,
  renderFilterOptions,
  renderNarrowHiddenNote,
  renderTableMenu,
  renderTableMenuButtonContent,
  renderTablePager,
  renderTableTools,
  renderTotalRows,
  type TableMenuCount,
  type TableTotal,
  updateTableMenuButton,
} from "./table.part.ts";
import {
  isFillScroller,
  overflowsFill,
  resetFillScroll,
} from "./table-fill.interact.ts";
import {
  attachColumnResize,
  COLUMN_RESIZE_STEP_PX,
} from "./table-resize.interact.ts";
import {
  attachTableSettings,
  reorderRowCells,
} from "./table-settings.interact.ts";
import {
  attachTableTree,
  type TableTreeHandle,
  TREE_FOLDED_ATTRIBUTE,
} from "./table-tree.interact.ts";
import {
  type AutoColumnWidths,
  attachAutoColumnWidths,
  MENU_SPACE_ATTRIBUTE,
  TABLE_MENU_SPACE,
} from "./table-width.interact.ts";

export { compareCells, type FilterValue, matchesFilter };

// 表を横にスクロールさせる、表を包む要素の class
const SCROLL_CLASS = "mdmark-table-scroll";

// 並べ替えの向きの順番（押すたびに次へ進み、最後の次は先頭へ戻る）
const SORT_CYCLE = ["none", "descending", "ascending"] as const;

// ドロワーとボタンの間の隙間と、画面の端に残す余白（px）
const DRAWER_GAP = 4;
const VIEWPORT_GUTTER = 16;

// 表の id を文書の中で重ならせないための通し番号
let tableCounter = 0;

// 記録した状態を適用している表（適用の間は状態の変化を通知しない）
const restoringTables = new WeakSet<HTMLElement>();

/** 状態を戻している表で、まだ進めていない計測の処理（`div.mdmark-table` ごと） */
const restoreQueues = new WeakMap<HTMLElement, Array<LayoutSteps<void>>>();

/** 列の幅を変える処理（`div.mdmark-table` ごと） */
const widthSetters = new WeakMap<
  HTMLElement,
  (args: { column: number; width: number }) => LayoutSteps<void>
>();

/** 絞り込みを付ける列と種類を、`data-filter`（`0:select 2:date 4:select:all`）から読み込む */
const readFilterKinds = (
  value: string | undefined,
): Map<number, FilterKind> => {
  const kinds = new Map<number, FilterKind>();
  for (const item of (value ?? "").split(/\s+/).filter(Boolean)) {
    const [column, kind] = item.split(":");
    if (oneOf(FILTER_KINDS)(kind)) {
      kinds.set(Number(column), kind);
    }
  }
  return kinds;
};

/** 値の配列の列の、描いた直後の絞り込みの方法を `data-filter` の 3 つ目の値から読み込む */
const readFilterMatches = (
  value: string | undefined,
): Map<number, "any" | "all"> => {
  const matches = new Map<number, "any" | "all">();
  for (const item of (value ?? "").split(/\s+/).filter(Boolean)) {
    const [column, , match] = item.split(":");
    if (match === "any" || match === "all") {
      matches.set(Number(column), match);
    }
  }
  return matches;
};

/** `data-filter-options`（列の位置をキーにした候補の並びの JSON）を読み込む */
const readFilterOptions = (
  value: string | undefined,
): Map<number, string[]> => {
  const options = new Map<number, string[]>();
  if (!value) {
    return options;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return options;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return options;
  }
  for (const [column, list] of Object.entries(parsed)) {
    if (Array.isArray(list)) {
      options.set(Number(column), list.map(String));
    }
  }
  return options;
};

/** `data-sort-order`（列の位置をキーにした JSON）から、列ごとの値の並べ替えの順の組を読み込む。読み込めない属性と組でない値の列は持たない */
const readSortOrders = (
  raw: string | undefined,
): Map<number, Record<string, number>> => {
  const orders = new Map<number, Record<string, number>>();
  if (raw === undefined) {
    return orders;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return orders;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return orders;
  }
  for (const [column, order] of Object.entries(parsed)) {
    if (isSortOrder(order)) {
      orders.set(Number(column), order);
    }
  }
  return orders;
};

/** 値の配列のセルの値（`data-values` があればその値、無ければチップの文字） */
const arrayCellValues = (cell: HTMLElement | undefined): string[] => {
  const raw = cell?.dataset["values"];
  if (raw !== undefined) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(String);
      }
    } catch {
      // 読めない属性はチップの文字で照合する
    }
  }
  return chipTexts(cell);
};

/** セルのチップの文字（値の配列のセル） */
const chipTexts = (cell: Element | undefined): string[] => {
  return cell
    ? [...cell.querySelectorAll(".mdmark-cell-chip")].map(
        (chip) => chip.textContent,
      )
    : [];
};

/** `data-hide`（`1 3`）から隠す列の位置を読み込む */
export const readColumnList = (value: string | undefined): number[] => {
  return (value ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map(Number)
    .filter(Number.isInteger);
};

/** `data-narrow-hide`（`2:767 3:767`）から狭い幅で隠す列としきい値（px）を取り出す */
const readNarrowHide = (
  value: string | undefined,
): Array<{ column: number; maxWidth: number }> => {
  return (value ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((item) => {
      const [column, maxWidth] = item.split(":").map(Number);
      return Number.isInteger(column) && Number.isInteger(maxWidth)
        ? [
            {
              column: defined(column) satisfies number,
              maxWidth: defined(maxWidth) satisfies number,
            },
          ]
        : [];
    });
};

/** 表の全てのセルに、狭い幅で隠している列かを class `is-narrow-hidden` で付ける */
const markNarrowHiddenCells = ({
  table,
  narrowHidden,
}: {
  table: HTMLTableElement;
  narrowHidden: Set<number>;
}): void => {
  for (const row of table.rows) {
    [...row.cells].forEach((...[cell, index]) => {
      const column =
        cell.dataset["col"] === undefined ? index : Number(cell.dataset["col"]);
      // 複数の列をまたぐ見出しは `hideColumnCells` がまたぐ列の数を減らす
      const isGroup = row.parentElement === table.tHead && gridSpanOf(cell) > 1;
      cell.classList.toggle(
        "is-narrow-hidden",
        !isGroup && narrowHidden.has(column),
      );
    });
  }
};

/** テーブル設定の案内の、狭い幅で隠している列の文を、隠している列がある間だけ配置する */
const updateNarrowHiddenNote = ({
  menu,
  shown,
}: {
  menu: HTMLElement | null;
  shown: boolean;
}): void => {
  menu?.querySelector(".mdmark-table-settings-narrow-note")?.remove();
  if (shown) {
    menu
      ?.querySelector(".mdmark-table-settings-note")
      ?.insertAdjacentHTML("beforeend", renderNarrowHiddenNote());
  }
};

/** 幅を測る要素（`narrowTarget` を省くと描いた要素） */
const narrowTargetOf = ({
  narrowTarget,
  root,
}: {
  narrowTarget: HTMLElement | undefined;
  root: HTMLElement;
}): HTMLElement => {
  return narrowTarget ?? root;
};

/** 余白と枠線を除いた中身の幅（px。`ResizeObserver` の `contentRect.width` と同じ。求められなければ 0） */
const contentWidthOf = (element: HTMLElement): number => {
  const style = getComputedStyle(element);
  const width = Number.parseFloat(style.width) || 0;
  if (style.boxSizing !== "border-box") {
    return width;
  }
  return [
    style.paddingLeft,
    style.paddingRight,
    style.borderLeftWidth,
    style.borderRightWidth,
  ].reduce((...[rest, edge]) => rest - (Number.parseFloat(edge) || 0), width);
};

/** `narrowTarget` の幅を `watchResize` で確認し、狭い幅で隠す列の集まりが変わったときだけ `apply` の処理を進める。最初の判定は最初の通知で行い、付けた直後に続けて戻す表の状態を、全ての列を表示した状態で適用させる。狭い幅で隠す列が無ければ何もしない。通知を待たずに今の幅で判定する処理を `narrowHiders` に記録し、監視を止める関数を返却する */
const attachNarrowHide = ({
  wrapper,
  narrowTarget,
  narrowHide,
  current,
  apply,
}: {
  wrapper: HTMLElement;
  narrowTarget: HTMLElement;
  narrowHide: Array<{ column: number; maxWidth: number }>;
  current: Set<number>;
  apply: (next: Set<number>) => LayoutSteps<void>;
}): (() => void) => {
  if (narrowHide.length === 0) {
    return () => {};
  }
  /** 幅で隠す列を判定し、変わったときだけ `apply` の処理を進める */
  const updateSteps = function* (width: number): LayoutSteps<void> {
    // 付ける前（幅 0）は判定しない
    if (width <= 0) {
      return;
    }
    const next = new Set(
      narrowHide
        .filter((item) => width <= item.maxWidth)
        .map((item) => item.column),
    );
    const same =
      next.size === current.size &&
      [...next].every((column) => current.has(column));
    if (!same) {
      yield* apply(next);
    }
  };
  narrowHiders.set(wrapper, function* () {
    yield "read";
    const width = contentWidthOf(narrowTarget);
    yield "write";
    yield* updateSteps(width);
  });
  return watchResize({
    target: narrowTarget,
    phase: "hide",
    update: ({ contentRect }) => [updateSteps(contentRect.width)],
  });
};

/** `data-total`（`2:sum 0:count`）から集計する列と計算を読み込む */
const readTotalSpecs = (value: string | undefined): TableTotal[] => {
  const totals: TableTotal[] = [];
  for (const item of (value ?? "").split(/\s+/).filter(Boolean)) {
    const [column, calc] = item.split(":");
    if (oneOf(TOTAL_CALCS)(calc)) {
      totals.push({ column: Number(column), calc });
    }
  }
  return totals;
};

/** 行の直後に続く行の詳細の行を返却する */
const detailsOf = (row: HTMLTableRowElement): HTMLTableRowElement[] => {
  const details: HTMLTableRowElement[] = [];
  for (
    let next = row.nextElementSibling;
    next instanceof HTMLTableRowElement &&
    next.classList.contains("mdmark-row-detail");
    next = next.nextElementSibling
  ) {
    details.push(next);
  }
  return details;
};

/** 表の本文の行（行の詳細の行と一致なしの行を除く）を返却する */
const bodyRows = (table: HTMLTableElement): HTMLTableRowElement[] => {
  return [...(table.tBodies[0]?.rows ?? [])].filter(
    (row) =>
      !row.classList.contains("mdmark-row-detail") &&
      !row.classList.contains("mdmark-table-empty"),
  );
};

/** 今のページの外の行とその行の詳細の行に付ける class */
const PAGE_HIDDEN_CLASS = "is-page-hidden";

/** ページの操作を持つ表の、ページを変える関数と行のページへ移る関数（`div.mdmark-table` ごと） */
const pageControls = new WeakMap<
  HTMLElement,
  {
    setPage: (page: number) => void;
    revealRow: (row: HTMLTableRowElement) => boolean;
    /** アプリが行を処理する表で、今のページが `wanted` と違えば（全ページ数を超えて最後のページに合わせた）通知する */
    notifyClamped: (wanted: number) => void;
  }
>();

/** アプリが行を処理する表の、本文の行と全体の件数を置き換える関数（`div.mdmark-table` ごと） */
const rowReplacers = new WeakMap<
  HTMLElement,
  (options: Omit<ReplaceRowsOptions, "wrapper">) => LayoutSteps<void>
>();

/** 狭い幅で隠す列を、通知を待たずに今の幅で判定する処理を返却する関数（狭い幅で隠す列を持つ `div.mdmark-table` ごと） */
const narrowHiders = new WeakMap<HTMLElement, () => LayoutSteps<void>>();

/** 列の幅を決めた後に 1 回だけ呼ぶ関数を受け取る関数（`div.mdmark-table` ごと。決めた後の表はその場で呼ぶ） */
const widthDecisions = new WeakMap<
  HTMLElement,
  (callback: () => void) => void
>();

/** ページで区切る本文の行（絞り込みで隠れた行を除く）を今の並びで返却する */
const pageableRows = (table: HTMLTableElement): HTMLTableRowElement[] =>
  bodyRows(table).filter((row) => !row.hidden);

/** 今のページの外の行とその行の詳細の行に `is-page-hidden` を付ける（絞り込みで隠れた行には付けない） */
const markPageRows = ({
  rows,
  inPage,
}: {
  rows: HTMLTableRowElement[];
  inPage: Set<HTMLTableRowElement>;
}): void => {
  for (const row of rows) {
    const outside = !row.hidden && !inPage.has(row);
    for (const element of [row, ...detailsOf(row)]) {
      element.classList.toggle(PAGE_HIDDEN_CLASS, outside);
    }
  }
};

/** ページの操作の範囲・番号・`data-page`・前へと次への `aria-disabled` を書き換える（ボタンの要素は置き換えず、フォーカスを保つ） */
const updatePager = ({
  pager,
  value,
}: {
  pager: HTMLElement;
  value: Parameters<typeof renderTablePager>[0];
}): void => {
  const template = document.createElement("template");
  template.innerHTML = renderTablePager(value);
  const fresh = template.content.firstElementChild;
  pager.dataset["page"] = String(value.page);
  for (const selector of [
    ".mdmark-table-pager-range",
    ".mdmark-table-pager-page",
  ]) {
    const current = pager.querySelector(selector);
    const next = fresh?.querySelector(selector);
    if (current && next && current.innerHTML !== next.innerHTML) {
      current.innerHTML = next.innerHTML;
    }
  }
  for (const button of pager.querySelectorAll<HTMLElement>(
    ".mdmark-table-pager-button",
  )) {
    const disabled = fresh
      ?.querySelector(
        `.mdmark-table-pager-button[data-action="${String(button.dataset["action"])}"]`,
      )
      ?.getAttribute("aria-disabled");
    button.setAttribute("aria-disabled", disabled ?? "true");
  }
};

/** 表の今のページと、今のページで区切り直す関数 */
type Paging = {
  /** 1 ページの行数 */
  pageSize: number;
  /** 今のページ */
  current: () => number;
  /** 望むページ（全ページ数の外は収める）で区切り直す */
  apply: (page: number) => void;
};

/** ページの操作の `data-page`・`data-page-size` から今のページを持ち、区切り直す関数を作る。ページの操作が無い表と階層の表は何もしない関数にする */
const createPaging = ({
  table,
  pager,
  tree,
  rowsOf,
  totalRows,
}: {
  table: HTMLTableElement;
  pager: HTMLElement | null;
  /** 階層の表か */
  tree: boolean;
  /** 本文の行を返却する */
  rowsOf: () => HTMLTableRowElement[];
  /** アプリが行を処理する表の全体の件数を返却する（ほかの表は `undefined`） */
  totalRows: () => number | undefined;
}): Paging => {
  if (!pager || tree) {
    return { pageSize: 1, current: () => 1, apply: () => undefined };
  }
  const pageSize = Number(pager.dataset["pageSize"]);
  let page = Number(pager.dataset["page"]);
  return {
    pageSize,
    current: () => page,
    apply: (next) => {
      const rows = pageableRows(table);
      const appTotal = totalRows();
      const total = appTotal ?? rows.length;
      const range = tablePageRange({ total, pageSize, page: next });
      page = range.page;
      if (appTotal === undefined) {
        markPageRows({
          rows: rowsOf(),
          inPage: new Set(rows.slice(range.first - 1, range.last)),
        });
      }
      updatePager({ pager, value: { page, pageSize, total } });
    },
  };
};

/** 囲みの中の要素のうち、その囲み自身の表に属するもの（中の表の囲みの要素を除く）を返却する */
const ownElements = <T extends Element>({
  wrapper,
  selector,
  type,
}: {
  wrapper: HTMLElement;
  selector: string;
  /** 返却する要素の種類（`instanceof` で確認し、違う種類の要素は除く） */
  type: abstract new () => T;
}): T[] => {
  return [...wrapper.querySelectorAll(selector)].filter(
    (element): element is T =>
      element instanceof type && element.closest(".mdmark-table") === wrapper,
  );
};

/** 囲みの中の要素のうち、その囲み自身の表に属する最初のもの（無ければ `null`）を返却する */
const ownElement = <T extends Element>({
  wrapper,
  selector,
  type,
}: {
  wrapper: HTMLElement;
  selector: string;
  /** 返却する要素の種類（`instanceof` で確認し、違う種類の要素は除く） */
  type: abstract new () => T;
}): T | null => {
  const [found] = ownElements({ wrapper, selector, type });
  return found ?? null;
};

/** 見出しのセルがまたぐ元の列の数。列を隠して `colSpan` を減らしたセルは `data-colspan` に持つ */
const gridSpanOf = (cell: HTMLTableCellElement): number =>
  Number(cell.dataset["colspan"] ?? cell.colSpan);

/** 見出しのセルがまたぐ格子のマスを、埋まったマスに加える */
const markTaken = ({
  taken,
  row,
  column,
  cell,
}: {
  taken: Array<Set<number>>;
  row: number;
  column: number;
  cell: HTMLTableCellElement;
}): void => {
  for (let r = row; r < row + cell.rowSpan; r++) {
    const line = taken[r] ?? new Set<number>();
    taken[r] = line;
    for (let c = column; c < column + gridSpanOf(cell); c++) {
      line.add(c);
    }
  }
};

/** 見出しの行ごとのセルの左端の列の位置を、`rowspan`・`colspan` の格子から決める */
const headColumnsOf = (
  table: HTMLTableElement,
): Map<HTMLTableCellElement, number> => {
  const columns = new Map<HTMLTableCellElement, number>();
  const taken: Array<Set<number>> = [];
  for (const [row, line] of [...(table.tHead?.rows ?? [])].entries()) {
    let column = 0;
    for (const cell of line.cells) {
      while (taken[row]?.has(column)) {
        column += 1;
      }
      columns.set(cell, column);
      markTaken({ taken, row, column, cell });
      column += gridSpanOf(cell);
    }
  }
  return columns;
};

/** 列ごとの、ボタンを配置する見出しのセルを返却する。見出しが多段なら `bottomHeadCells` で決めた最下段のセルで、複数の列をまたぐセルしか無い列は DOM に配置しない空のセルにする */
export const columnHeadsOf = (
  table: HTMLTableElement,
): HTMLTableCellElement[] => {
  const rows = [...(table.tHead?.rows ?? [])];
  if (rows.length <= 1) {
    return [...(rows[0]?.cells ?? [])];
  }
  return bottomHeadCells(
    rows.map((row) =>
      [...row.cells].map((cell) => ({
        rowSpan: cell.rowSpan,
        colSpan: gridSpanOf(cell),
      })),
    ),
  ).map(
    (item) =>
      (item ? rows[item.row]?.cells[item.cell] : undefined) ??
      document.createElement("th"),
  );
};

/** 描いた直後に留める列（元の列の位置）。`data-pin` の列、無ければ `pinDefault` のときだけ行見出しの列（行見出しも無ければ先頭の列）を `initialPinnedColumns` で決める。`pin` の無い表は空 */
const initialPinned = ({
  wrapper,
  features,
  originalRows,
  mode,
  pinDefault,
}: {
  wrapper: HTMLElement;
  features: string[];
  originalRows: HTMLTableRowElement[];
  mode: TablePinMode;
  pinDefault: boolean;
}): number[] => {
  if (!features.includes("pin")) {
    return [];
  }
  const pin = readColumnList(wrapper.dataset["pin"]);
  const rowHeadCount = [...(originalRows[0]?.cells ?? [])].findIndex(
    (cell) => !(cell.tagName === "TH" && cell.scope === "row"),
  );
  return initialPinnedColumns({
    pin,
    rowHeadCount,
    mode,
    pinDefault,
    unpin: readColumnList(wrapper.dataset["unpin"]),
  });
};

/** 見出しの `aria-sort` の次の並べ替えの向き（降順 → 昇順 → 元の並び） */
const nextSortDirection = (
  cell: HTMLTableCellElement,
): (typeof SORT_CYCLE)[number] => {
  const sort = cell.getAttribute("aria-sort");
  const current = oneOf(SORT_CYCLE)(sort) ? sort : "none";
  return (
    SORT_CYCLE[(SORT_CYCLE.indexOf(current) + 1) % SORT_CYCLE.length] ?? "none"
  );
};

/** 今の列の並びでの、列ごとの幅（`offsetWidth`。隠した列は 0）と留める列の位置 */
type PinLayout = {
  /** 並びの位置ごとの元の列の位置 */
  order: number[];
  /** 並びの位置ごとの幅 */
  widths: number[];
  /** 並びの位置ごとの、それより左の列の幅の合計 */
  naturalLefts: number[];
  /** 留める列の並びの位置から左右の位置 */
  offsets: Map<number, { start: number; end: number }>;
};

/** 左端に留まった最も右の列と、右端に留まった最も左の列（元の列の位置） */
type PinnedEdges = {
  startColumn: number | undefined;
  endColumn: number | undefined;
};

/** 見えている範囲（スクロールの位置からの左右）で、左端に留まった最も右の列と、右端に留まった最も左の列を決める。`through` は留めた列の最も右の列だけ */
const pinnedEdges = ({
  layout,
  view,
  mode,
}: {
  layout: PinLayout;
  view: { start: number; end: number };
  mode: TablePinMode;
}): PinnedEdges => {
  const { order: positions, widths, naturalLefts, offsets } = layout;
  const starts: number[] = [];
  const ends: number[] = [];
  for (const [position, offset] of offsets) {
    const left = naturalLefts[position] ?? 0;
    const right = left + (widths[position] ?? 0);
    if (mode === "through" || left < view.start + offset.start + 1) {
      starts.push(position);
    }
    if (mode !== "through" && right > view.end - offset.end - 1) {
      ends.push(position);
    }
  }
  return {
    startColumn: starts.length > 0 ? positions[Math.max(...starts)] : undefined,
    endColumn: ends.length > 0 ? positions[Math.min(...ends)] : undefined,
  };
};

/** 留めたセルが左端・右端の境の列なら、境の線の class を付ける */
const markEdgeCell = ({
  cell,
  headColumns,
  edges,
}: {
  cell: HTMLTableCellElement;
  headColumns: Map<HTMLTableCellElement, number>;
  edges: PinnedEdges;
}): void => {
  const first = Number(cell.dataset["col"]);
  const last = first + (headColumns.has(cell) ? gridSpanOf(cell) : 1) - 1;
  const isPinned = cell.classList.contains("is-pinned-col");
  cell.classList.toggle(
    "is-pinned-edge",
    isPinned && edges.startColumn !== undefined && last === edges.startColumn,
  );
  cell.classList.toggle(
    "is-pinned-edge-end",
    isPinned && edges.endColumn !== undefined && first === edges.endColumn,
  );
};

/** 並びの位置ごとの、それより左の列の幅の合計 */
const cumulativeLefts = (widths: number[]): number[] => {
  const lefts: number[] = [];
  let left = 0;
  for (const width of widths) {
    lefts.push(left);
    left += width;
  }
  return lefts;
};

/** 1 つのセルが全ての列にまたがる行（行の詳細の行と一致なしの行）か */
const isWideRow = (row: HTMLTableRowElement): boolean => {
  return (
    row.classList.contains("mdmark-row-detail") ||
    row.classList.contains("mdmark-table-empty")
  );
};

/** セルを、またぐ列が全て留める列のときだけ `left`（`each` は `right` も）で留め、それ以外は留めを外す。見出しのセルは格子の列で数える */
const pinCell = ({
  cell,
  span,
  applied,
  positionOf,
  offsets,
  mode,
}: {
  cell: HTMLTableCellElement;
  /** セルがまたぐ列の数 */
  span: number;
  /** 留める列（元の列の位置） */
  applied: Set<number>;
  positionOf: Map<number, number>;
  offsets: PinLayout["offsets"];
  mode: TablePinMode;
}): void => {
  const first =
    cell.dataset["col"] === undefined
      ? cell.cellIndex
      : Number(cell.dataset["col"]);
  const covered = Array.from({ length: span }, (...[, i]) => first + i);
  const isPinned =
    applied.size > 0 && covered.every((column) => applied.has(column));
  cell.classList.toggle("is-pinned-col", isPinned);
  if (!isPinned) {
    cell.style.left = "";
    cell.style.right = "";
    return;
  }
  const positions = covered.map((column) => positionOf.get(column) ?? 0);
  const startOffset = offsets.get(Math.min(...positions));
  const endOffset = offsets.get(Math.max(...positions));
  cell.style.left = `${String(startOffset?.start ?? 0)}px`;
  cell.style.right = mode === "each" ? `${String(endOffset?.end ?? 0)}px` : "";
};

/** ピン止めのボタンに、押した状態と、収まらずに留まっていないことを示す */
const updatePinButton = ({
  pin,
  state,
}: {
  pin: HTMLElement;
  state: { pressed: boolean; notFit: boolean };
}): void => {
  const { pressed, notFit } = state;
  pin.setAttribute("aria-pressed", String(pressed));
  pin.classList.toggle("is-unpinned", notFit);
  const current = pin.getAttribute("aria-label") ?? "";
  const base = current.endsWith(PIN_UNPINNED_SUFFIX)
    ? current.slice(0, -PIN_UNPINNED_SUFFIX.length)
    : current;
  if (notFit) {
    pin.setAttribute("aria-label", `${base}${PIN_UNPINNED_SUFFIX}`);
    pin.setAttribute("title", `${base}${PIN_UNPINNED_SUFFIX}`);
  } else {
    pin.setAttribute("aria-label", base);
    pin.removeAttribute("title");
  }
};

/** 結合に関わるセルの、操作で変えて取り外すときに戻す属性 */
const MERGE_ATTRIBUTES = ["hidden", "colspan", "rowspan", "data-colspan"];

/** 行ごとの、横に結合した範囲の始まりの列の位置（元の列の位置ごと。結合していない列は自分の位置）。横の結合を持たない行は含めない */
type LeftMerges = Map<HTMLTableRowElement, number[]>;

/** 描いたときの `data-merge="left"` のセルから、本文の行ごとの横に結合した範囲を読み取る */
const readLeftMerges = (rows: HTMLTableRowElement[]): LeftMerges =>
  new Map(
    rows
      .filter((row) => row.querySelector(':scope > [data-merge="left"]'))
      .map((row) => {
        let start = 0;
        const starts = [...row.cells].map((...[cell, column]) => {
          if (cell.dataset["merge"] !== "left") {
            start = column;
          }
          return start;
        });
        return [row, starts];
      }),
  );

/** 列が横に結合した範囲に属するか */
const isLeftMerged = ({
  starts,
  column,
}: {
  starts: number[] | undefined;
  column: number;
}): boolean =>
  starts !== undefined &&
  (starts[column] !== column || starts[column + 1] === column);

/** 横に結合した範囲のセルに、またぐ列の数を付ける。0 なら隠す */
const setCellSpan = ({
  cell,
  span,
}: {
  cell: HTMLTableCellElement;
  span: number;
}): void => {
  cell.hidden = span === 0;
  if (span > 1) {
    cell.colSpan = span;
  } else {
    cell.removeAttribute("colspan");
  }
};

/** 複数の列をまたぐ見出しのセルの `colSpan` を、表示している列の数にする。減らしたときは元の列の数を `data-colspan` に残し、0 列なら隠す */
const shrinkGroupHead = ({
  cell,
  first,
  hidden,
}: {
  cell: HTMLTableCellElement;
  /** 最も左の列の元の位置 */
  first: number;
  /** 隠している列の元の位置 */
  hidden: Set<number>;
}): void => {
  const span = gridSpanOf(cell);
  const shown = Array.from(
    { length: span },
    (...[, index]) => first + index,
  ).filter((column) => !hidden.has(column)).length;
  cell.hidden = shown === 0;
  if (shown === 0 || shown === span) {
    cell.colSpan = span;
    delete cell.dataset["colspan"];
  } else {
    cell.colSpan = shown;
    cell.dataset["colspan"] = String(span);
  }
};

/** 隠している列のセルを隠し、横に結合した範囲と複数の列をまたぐ見出しを、表示している列の今の並びで結合する。行の詳細の行と一致なしの行（1 つのセルが全ての列にまたがる）は、利用者が隠した列と狭い幅で隠した列を除いた列の数にまたがらせる */
const hideColumnCells = ({
  table,
  options,
}: {
  table: HTMLTableElement;
  options: {
    hiddenColumns: Set<number>;
    narrowHidden: Set<number>;
    /** 今の並びの順の、元の列の位置 */
    order: number[];
    leftMerges: LeftMerges;
  };
}): void => {
  const { hiddenColumns, narrowHidden, order, leftMerges } = options;
  const unseen = new Set([...hiddenColumns, ...narrowHidden]);
  const shownCount = order.length - unseen.size;
  for (const row of table.rows) {
    if (isWideRow(row)) {
      const cell = row.cells[0];
      if (cell) {
        cell.colSpan = shownCount;
      }
      continue;
    }
    const isHead = row.parentElement === table.tHead;
    const starts = leftMerges.get(row);
    const spans =
      starts && leftMergeSpans({ starts, order, hidden: hiddenColumns });
    [...row.cells].forEach((...[cell, index]) => {
      const column =
        cell.dataset["col"] === undefined ? index : Number(cell.dataset["col"]);
      if (isHead && gridSpanOf(cell) > 1) {
        shrinkGroupHead({ cell, first: column, hidden: unseen });
      } else if (spans && isLeftMerged({ starts, column })) {
        setCellSpan({ cell, span: spans[column] ?? 0 });
      } else {
        cell.hidden = hiddenColumns.has(column);
      }
    });
  }
};

/** 列の表示のメニューの目のボタンに、列を隠しているかを示す。Markdown に記載した先頭の列と、狭い幅で隠している列は切り替えられない */
const updateEyeButton = ({
  eye,
  hiddenColumns,
  narrowHidden,
}: {
  eye: HTMLButtonElement;
  hiddenColumns: Set<number>;
  narrowHidden: Set<number>;
}): void => {
  const item = eye.closest<HTMLElement>(".mdmark-table-settings-item");
  const column = Number(item?.dataset["column"]);
  if (narrowHidden.has(column)) {
    eye.removeAttribute("aria-pressed");
    eye.setAttribute(
      "aria-label",
      narrowHiddenEyeLabel(item?.dataset["name"] ?? ""),
    );
    eye.innerHTML = iconSvg("eye-off");
    eye.disabled = true;
    return;
  }
  const hidden = hiddenColumns.has(column);
  eye.setAttribute("aria-pressed", String(hidden));
  eye.setAttribute(
    "aria-label",
    `「${item?.dataset["name"] ?? ""}」を${hidden ? "表示" : "隠す"}`,
  );
  eye.innerHTML = iconSvg(hidden ? "eye-off" : "eye");
  eye.disabled = column === 0;
};

/** 適用している、列の絞り込み */
type ActiveFilter = { value: FilterValue; kind: FilterKind };

/** 行の詳細の行を、親の行が隠れたら一緒に隠す。出すときは開閉の状態に戻す */
const hideDetails = ({
  row,
  shown,
}: {
  row: HTMLTableRowElement;
  shown: boolean;
}): void => {
  const toggle = row.querySelector(".mdmark-row-toggle");
  const folded =
    toggle !== null && toggle.getAttribute("aria-expanded") !== "true";
  for (const detail of detailsOf(row)) {
    detail.hidden = !shown || folded;
  }
};

/** 横にスクロールさせる、表を包む要素（包まれていない表はその表） */
const scrollerOf = (table: HTMLTableElement): HTMLElement => {
  const parent = table.parentElement;
  return parent?.classList.contains(SCROLL_CLASS) === true ? parent : table;
};

/** 囲みの `data-*` から、表の機能・絞り込みの種類・並べ替えない列・結合する列・隠す列・集計を読み込む */
const readTableSpec = (
  wrapper: HTMLElement,
): {
  features: string[];
  filterKinds: ReturnType<typeof readFilterKinds>;
  filterMatches: ReturnType<typeof readFilterMatches>;
  filterOptions: ReturnType<typeof readFilterOptions>;
  arrayColumns: Set<number>;
  noSort: Set<number>;
  sortOrders: Map<number, Record<string, number>>;
  mergeColumns: number[];
  hiddenColumns: Set<number>;
  narrowHide: ReturnType<typeof readNarrowHide>;
  totalSpecs: ReturnType<typeof readTotalSpecs>;
} => {
  const { dataset } = wrapper;
  const features = (dataset["features"] ?? "").split(/\s+/).filter(Boolean);
  return {
    features,
    filterKinds: readFilterKinds(dataset["filter"]),
    filterMatches: readFilterMatches(dataset["filter"]),
    filterOptions: readFilterOptions(dataset["filterOptions"]),
    arrayColumns: new Set(readColumnList(dataset["arrayColumns"])),
    // 並べ替えを付けない列（長文の列と `columns.{列名}.sort` の `false`）
    noSort: new Set(readColumnList(dataset["noSort"])),
    sortOrders: readSortOrders(dataset["sortOrder"]),
    mergeColumns: readColumnList(dataset["mergeColumns"]),
    hiddenColumns: new Set(
      features.includes("columns") ? readColumnList(dataset["hide"]) : [],
    ),
    narrowHide: readNarrowHide(dataset["narrowHide"]),
    totalSpecs: features.includes("total")
      ? readTotalSpecs(dataset["total"])
      : [],
  };
};

/** 列を並べ替えてもセルの元の列の位置で参照できるよう、各セルに描いたときの列の位置を持たせる */
const numberCells = ({
  rows,
  headColumns,
}: {
  rows: HTMLTableRowElement[];
  headColumns: Map<HTMLTableCellElement, number>;
}): void => {
  for (const row of rows) {
    [...row.cells].forEach((...[cell, column]) => {
      cell.dataset["col"] = String(column);
    });
  }
  for (const [cell, column] of headColumns) {
    cell.dataset["col"] = String(column);
  }
};

/** 階層の表なら、キーの列の位置と階層の操作の取っ手 */
const treeOf = ({
  wrapper,
  partStates,
}: {
  wrapper: HTMLElement;
  partStates: PartStates | undefined;
}): { treeColumn: number | undefined; tree: TableTreeHandle | undefined } => {
  if (wrapper.dataset["tree"] === undefined) {
    return { treeColumn: undefined, tree: undefined };
  }
  return {
    treeColumn: Number(wrapper.dataset["tree"]),
    tree: attachTableTree({ wrapper, placement: "top", states: partStates }),
  };
};

/** 並べ替え・絞り込み・ピン止め・列の幅の機能があれば、見出しにボタンを、囲みに絞り込みのドロワーを配置し、列の位置からドロワーを参照できる構造で返却する */
const insertHeadTools = ({
  wrapper,
  id,
  headCells,
  features,
  filter,
  pinMode,
  valuesOf,
}: {
  wrapper: HTMLElement;
  id: string;
  headCells: HTMLTableCellElement[];
  features: string[];
  filter: {
    kinds: ReturnType<typeof readFilterKinds>;
    matches: ReturnType<typeof readFilterMatches>;
    arrayColumns: Set<number>;
    noSort: Set<number>;
  };
  pinMode: TablePinMode;
  valuesOf: (column: number) => string[];
}): Map<number, HTMLElement> => {
  const drawers = new Map<number, HTMLElement>();
  const tools = features.some((feature) =>
    ["sort", "filter", "pin", "resize"].includes(feature),
  );
  if (!tools) {
    return drawers;
  }
  headCells.forEach((...[cell, column]) => {
    const kind = filter.kinds.get(column);
    const parts = renderTableTools({
      id,
      column,
      label: visibleText(cell),
      features,
      sortable: !filter.noSort.has(column),
      pinMode,
      filter: kind && {
        kind,
        values: valuesOf(column),
        match: filter.arrayColumns.has(column)
          ? (filter.matches.get(column) ?? "any")
          : undefined,
      },
    });
    cell.innerHTML = parts.header;
    if (parts.drawer) {
      wrapper.insertAdjacentHTML("beforeend", parts.drawer);
    }
  });
  for (const drawer of ownElements({
    type: HTMLElement,
    wrapper,
    selector: ".mdmark-filter-drawer",
  })) {
    drawers.set(Number(drawer.dataset["column"]), drawer);
  }
  return drawers;
};

/** 本文の幅に広げる前の見出しのセルの幅を、列の最小の幅にする */
const fixMinWidths = function* ({
  table,
  headCells,
}: {
  table: HTMLTableElement;
  headCells: HTMLTableCellElement[];
}): LayoutSteps<void> {
  const width = table.style.width;
  table.style.width = "auto";
  yield "read";
  const drawn = headCells.map((cell) => ({ cell, width: cell.offsetWidth }));
  yield "write";
  for (const { cell, width: cellWidth } of drawn) {
    cell.style.setProperty(
      "--mdmark-column-min-width",
      `${String(cellWidth)}px`,
    );
  }
  table.style.width = width;
};

/** 絞り込みで 1 行も無いときに出す、一致なしの行 */
const emptyRow = (columns: number): HTMLTableRowElement => {
  const empty = document.createElement("tr");
  empty.className = "mdmark-table-empty";
  empty.hidden = true;
  empty.innerHTML = `<td colspan="${String(columns)}">一致する行がありません</td>`;
  return empty;
};

/** 列のまとまりの見出しのセルの文字を、まとまりの鍵（`{見出しの行}:{列}`）から参照できる構造で返却する */
const groupLabelsOf = ({
  headColumns,
  groups,
}: {
  headColumns: Map<HTMLTableCellElement, number>;
  groups: Array<string | undefined>;
}): Record<string, string> => {
  const labels: Record<string, string> = {};
  for (const [cell, column] of headColumns) {
    const row = (cell.parentElement as HTMLTableRowElement | null)
      ?.sectionRowIndex;
    const key = `${String(row)}:${String(column)}`;
    if (groups.includes(key)) {
      labels[key] = visibleText(cell);
    }
  }
  return labels;
};

/** 列の表示の一覧を分ける、留めた列の数。分けるのは `through` の表の `pin=` で留めた列だけ（既定の先頭の列の留めは、表がはみ出す間だけ該当する。`each` の表は分けない） */
const barPinnedCount = ({
  mode,
  wrapper,
  features,
  originalRows,
  pinDefault,
}: {
  wrapper: HTMLElement;
  features: string[];
  originalRows: HTMLTableRowElement[];
  mode: TablePinMode;
  pinDefault: boolean;
}): number => {
  if (mode !== "through" || wrapper.dataset["pin"] === undefined) {
    return 0;
  }
  return initialPinned({ mode, wrapper, features, originalRows, pinDefault })
    .length;
};

/** 表のメニューのボタンを表を包む要素の後ろに、表のメニュー・テーブル設定のパネルをその後ろに配置し、取り除く関数を返却する */
const insertTableMenu = ({
  wrapper,
  scroller,
  parts,
}: {
  wrapper: HTMLElement;
  scroller: HTMLElement;
  parts: { button: string; menus: string };
}): (() => void) => {
  const before = new Set(wrapper.children);
  scroller.insertAdjacentHTML("afterend", `${parts.button}${parts.menus}`);
  const added = [...wrapper.children].filter((child) => !before.has(child));
  return () => {
    for (const element of added) {
      element.remove();
    }
  };
};

/** 表のメニュー・テーブル設定のパネル・絞り込みのドロワーを、押したボタンの下に右端をそろえて配置する。画面の端からはみ出さないようにし、下に入らなければボタンの上に配置する */
const placeDrawerAt = ({
  drawer,
  button,
}: {
  drawer: HTMLElement;
  button: HTMLElement;
}): void => {
  const rect = button.getBoundingClientRect();
  const left = Math.min(
    Math.max(rect.right - drawer.offsetWidth, VIEWPORT_GUTTER),
    window.innerWidth - drawer.offsetWidth - VIEWPORT_GUTTER,
  );
  const below = rect.bottom + DRAWER_GAP;
  const top =
    below + drawer.offsetHeight > window.innerHeight - VIEWPORT_GUTTER
      ? Math.max(VIEWPORT_GUTTER, rect.top - drawer.offsetHeight - DRAWER_GAP)
      : below;
  drawer.style.left = `${String(left)}px`;
  drawer.style.top = `${String(top)}px`;
};

/** 囲む要素の中の `hidden` を持たない表のメニューとテーブル設定のパネルを、表のメニューのボタンの下に右端をそろえて配置する。ボタンが無ければ何もしない */
export const placeOpenTablePanels = (wrapper: HTMLElement): void => {
  const button = ownElement({
    type: HTMLElement,
    wrapper,
    selector: "button.mdmark-table-menu",
  });
  if (!button) {
    return;
  }
  for (const panel of ownElements({
    type: HTMLElement,
    wrapper,
    selector: ".mdmark-table-menu-panel, .mdmark-table-settings",
  })) {
    if (!panel.hidden) {
      placeDrawerAt({ drawer: panel, button });
    }
  }
};

/** 表のメニューのボタンの位置（囲む要素の上端と右端からの px） */
type MenuButtonPlace = {
  top: number;
  end: number;
  /** ボタンの高さ（場所を取らない表では、CSS の高さのままにする） */
  height: number | undefined;
};

/** 囲む要素の上端から見出し行までの距離（px）。`position: sticky` で留めた見出し行の `offsetTop` はスクロールの量で変わるため、包む要素の位置から決める */
const headTopOf = ({
  scroller,
  table,
}: {
  scroller: HTMLElement;
  table: HTMLTableElement;
}): number =>
  overflowsFill(scroller)
    ? scroller.offsetTop + scroller.clientTop
    : table.offsetTop + (table.tHead?.offsetTop ?? 0);

/** 表のメニューのボタンを見出し行の縦の中央と表の見えている右端に合わせる位置を測る。場所を取っている表では、表の上端と場所の右端に合わせ、表の上の枠線から見出し行の下端までの高さにする。ボタンや表が無ければ `undefined` */
const measureMenuButton = (
  wrapper: HTMLElement,
): MenuButtonPlace | undefined => {
  const button = ownElement({
    type: HTMLElement,
    wrapper,
    selector: "button.mdmark-table-menu",
  });
  const scroller = ownElement({
    type: HTMLElement,
    wrapper,
    selector: `.${SCROLL_CLASS}`,
  });
  const table = scroller?.querySelector<HTMLTableElement>(":scope > table");
  if (!button || !scroller || !table) {
    return undefined;
  }
  const headTop = headTopOf({ scroller, table });
  const headHeight = table.tHead?.offsetHeight ?? 0;
  // 位置を決める基準の要素（折りたたむ表では折り畳みの中身、それ以外は囲む要素）
  const frameWidth = (button.offsetParent ?? wrapper).clientWidth;
  if (wrapper.hasAttribute(MENU_SPACE_ATTRIBUTE)) {
    const right = scroller.offsetLeft + scroller.offsetWidth + TABLE_MENU_SPACE;
    return {
      // 表の上の枠線から見出し行の下端までに合わせ、枠線と見出し行の下線をボタンへ続ける
      top: headTop,
      end: Math.max(0, frameWidth - right),
      height: table.clientTop + headHeight,
    };
  }
  const right =
    scroller.offsetLeft + Math.min(table.offsetWidth, scroller.clientWidth);
  return {
    top: Math.max(0, headTop + (headHeight - button.offsetHeight) / 2),
    end: Math.max(0, frameWidth - right),
    height: undefined,
  };
};

/** 表のメニューのボタンの位置と高さを CSS 変数（`--mdmark-table-menu-top`・`--mdmark-table-menu-end`・`--mdmark-table-menu-height`）で入れる。位置が無ければ何もしない */
const writeMenuButton = ({
  wrapper,
  place,
}: {
  wrapper: HTMLElement;
  place: MenuButtonPlace | undefined;
}): void => {
  if (!place) {
    return;
  }
  wrapper.style.setProperty(
    "--mdmark-table-menu-top",
    `${String(place.top)}px`,
  );
  wrapper.style.setProperty(
    "--mdmark-table-menu-end",
    `${String(place.end)}px`,
  );
  if (place.height === undefined) {
    wrapper.style.removeProperty("--mdmark-table-menu-height");
  } else {
    wrapper.style.setProperty(
      "--mdmark-table-menu-height",
      `${String(place.height)}px`,
    );
  }
};

/** 表のメニューのボタンを持つ囲む要素に、ボタンを見出し行の縦の中央と表の見えている右端に合わせる位置を CSS 変数で入れる。ボタンや表が無ければ何もしない */
export const placeTableMenuButton = (wrapper: HTMLElement): void => {
  writeMenuButton({ wrapper, place: measureMenuButton(wrapper) });
};

/** 表 1 つに、並べ替え・ピン止め・絞り込みを付け、取り除く処理を `cleanups`・`finalCleanups` に加える */
const attachTable = function* ({
  wrapper,
  table,
  options,
  cleanups,
  finalCleanups,
}: {
  /** 付けたものを取り除く処理（付けるたびに加える） */
  cleanups: Array<() => void>;
  /** `cleanups` を全て呼んだ後に呼ぶ、表を付ける前に戻す処理 */
  finalCleanups: Array<() => void>;
  wrapper: HTMLElement;
  table: HTMLTableElement;
  options: {
    notifyColumns: ((hidden: string[]) => void) | undefined;
    pinMode: TablePinMode;
    pinDefault: boolean;
    longColumnMin: number;
    columnMaxRatio: number;
    /** アプリが行を処理する表の全体の件数（ほかの表は `undefined`） */
    appTotal: number | undefined;
    partStates: PartStates | undefined;
    followHash: boolean;
    onStateChange: (() => void) | undefined;
    narrowTarget: HTMLElement;
  };
}): LayoutSteps<void> {
  /** ドロワーを閉じる。`returnFocus` が真なら、開いたボタンへフォーカスを戻す */
  const closeDrawer = (returnFocus: boolean): void => {
    if (!openState) {
      return;
    }
    const { drawer, button } = openState;
    openState = undefined;
    drawer.hidden = true;
    if (drawer === menuPanel) {
      closeSubmenus();
    }
    button.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onPointerDown);
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("scroll", onScrollOrResize, true);
    window.removeEventListener("resize", onScrollOrResize);
    if (returnFocus) {
      button.focus();
    }
  };
  /** 件数と集計の行を、表示している行に合わせる */
  const updateSummary = (): void => {
    updateCount();
    renderTotals();
  };
  /** 表のメニューの項目を押したときの動き。テーブル設定は表のメニューを閉じてパネルを開き、集計・コピーは中のメニューを開閉する。元の CSV を表示は表のメニューを閉じる（切り替えは `attachCsvRaw`） */
  const chooseMenuItem = (item: HTMLElement): void => {
    const action = item.dataset["action"];
    if (action === "settings" && menu && menuButton) {
      closeDrawer(false);
      openDrawer({ drawer: menu, button: menuButton });
      // ボタンの aria-expanded は、ボタンが指す表のメニューの開閉だけを表す
      menuButton.setAttribute("aria-expanded", "false");
    } else if (action === "totals" && totalsMenu) {
      toggleSubmenu({ submenu: totalsMenu, item });
    } else if (action === "copy" && copyMenu) {
      toggleSubmenu({ submenu: copyMenu, item });
    } else if (action === "raw") {
      closeDrawer(false);
    }
  };
  /** 表のメニューの中の集計・コピーの形式のメニューを開閉する（同時に開くのは 1 つ） */
  const toggleSubmenu = ({
    submenu,
    item,
  }: {
    submenu: HTMLElement;
    item: HTMLElement;
  }): void => {
    const opening = submenu.hidden;
    closeSubmenus();
    if (!opening) {
      item.focus();
      return;
    }
    submenu.hidden = false;
    item.setAttribute("aria-expanded", "true");
    submenu
      .querySelector<HTMLElement>("input:not(:disabled), .mdmark-copy-format")
      ?.focus({ preventScroll: true });
    if (openState && menuButton) {
      placeDrawer({ drawer: openState.drawer, button: menuButton });
    }
  };
  /** 表のメニューの中のメニューを全て閉じる */
  const closeSubmenus = (): void => {
    for (const submenu of submenus) {
      submenu.hidden = true;
    }
    for (const item of ownElements({
      type: HTMLElement,
      wrapper,
      selector: ".mdmark-table-menu-item[aria-expanded]",
    })) {
      item.setAttribute("aria-expanded", "false");
    }
  };
  /** 帯のメニューがあれば開く・閉じ、メニューがあるかを返却する */
  const menuAction = ({
    menuElement,
    button,
  }: {
    menuElement: HTMLElement | null;
    button: HTMLElement;
  }): boolean => {
    if (menuElement) {
      toggleMenu({ menuElement, button });
    }
    return menuElement !== null;
  };
  /** 帯のメニューを開く・閉じる */
  const toggleMenu = ({
    menuElement,
    button,
  }: {
    menuElement: HTMLElement;
    button: HTMLElement;
  }): void => {
    if (menuElement.hidden) {
      openDrawer({ drawer: menuElement, button });
    } else {
      closeDrawer(false);
    }
  };
  /** 隠している列の見出しを列の順に並べて通知する */
  const notifyHidden = (): void => {
    notifyColumns?.(
      [...hiddenColumns]
        .sort((...[a, b]) => a - b)
        .map((column) => labels[column] ?? ""),
    );
  };
  const {
    notifyColumns,
    pinMode,
    pinDefault,
    longColumnMin,
    partStates,
    followHash,
    onStateChange,
    narrowTarget,
  } = options;
  tableCounter += 1;
  const id = `mdmark-table-${String(tableCounter)}`;
  // 横にスクロールさせる、表を包む要素（包まれていない表はその表）
  const scroller = scrollerOf(table);
  const {
    features,
    filterKinds,
    filterMatches,
    filterOptions,
    arrayColumns,
    noSort,
    sortOrders,
    mergeColumns,
    hiddenColumns,
    narrowHide,
    totalSpecs,
  } = readTableSpec(wrapper);
  // 狭い幅で隠している列（表の状態に入れない）
  const narrowHidden = new Set<number>();
  const headCells = columnHeadsOf(table);
  const headColumns = headColumnsOf(table);
  /** 見出しのセルの列の位置（`cellIndex` は多段の見出しで列と合わないため使用しない） */
  const columnOf = (cell: HTMLTableCellElement | null | undefined): number =>
    cell ? headCells.indexOf(cell) : -1;
  const tbody = table.tBodies[0];
  let originalRows = bodyRows(table);
  // アプリが行を処理する表の全体の件数。ほかの表は持たない
  let totalRows = options.appTotal;
  /** 並べ替え・絞り込み・ページ分けをアプリが行う表か */
  const isApp = totalRows !== undefined;
  // URL の `#ID` の指す行へ移るか
  const followRows = followHash && features.includes("rowlink");
  numberCells({ rows: originalRows, headColumns });
  /** 行の元の列の位置のセル（並べ替えた後もセルの `data-col` で参照する） */
  const cellAt = ({
    row,
    column,
  }: {
    row: HTMLTableRowElement;
    column: number;
  }): HTMLTableCellElement | undefined =>
    row.querySelector<HTMLTableCellElement>(
      `:scope > [data-col="${String(column)}"]`,
    ) ??
    row.cells[column] ??
    undefined;
  const originalHeads = headCells.map((cell) => cell.innerHTML);
  // 階層の表は、キーの列の絞り込み・開閉・行の選択を階層の操作に任せる
  const { treeColumn, tree } = treeOf({ wrapper, partStates });
  /** 件数に数える本文の行（階層の表の補った行を除く） */
  const countedRows = (): HTMLTableRowElement[] =>
    originalRows.filter((row) => !row.classList.contains("is-virtual"));
  // 見出しのボタンを配置する前の列名（列の表示のメニューとコピーの見出しの行に使用する）
  const labels = headCells.map((cell) => visibleText(cell));
  const shownCalcs = new Set<TotalCalc>(totalSpecs.map((total) => total.calc));
  /** 行の指定した列のセルの値（`data-value` があればその値） */
  const cellText = ({
    row,
    column,
  }: {
    row: HTMLTableRowElement;
    column: number;
  }): string => {
    const cell = cellAt({ row, column });
    return cell ? cellValue(cell) : "";
  };
  /** 描いたときの横の結合 */
  const leftMerges = readLeftMerges(originalRows);
  // 結合に関わるセルの、描いたときの結合（削除するときに戻す）
  const originalMerges = [
    ...[...headColumns.keys()].filter((cell) => gridSpanOf(cell) > 1),
    ...originalRows.flatMap((row) =>
      [...row.cells].filter(
        (...[, column]) =>
          mergeColumns.includes(column) ||
          isLeftMerged({ starts: leftMerges.get(row), column }),
      ),
    ),
  ].map((cell) => ({
    cell,
    attributes: MERGE_ATTRIBUTES.map((name) => ({
      name,
      value: cell.getAttribute(name),
    })),
    merged: cell.classList.contains("is-merged"),
  }));
  /** 縦に結合する列のセル。横に結合した範囲のセルは縦に結合しない */
  const upMergeCell = ({
    row,
    column,
  }: {
    row: HTMLTableRowElement;
    column: number;
  }): HTMLTableCellElement | undefined =>
    isLeftMerged({ starts: leftMerges.get(row), column })
      ? undefined
      : cellAt({ row, column });
  /** 表示している本文の行の並びで、結合する列の隣り合う同じ値をもう一度結合する。結合で隠したセルも値を持ったまま残す */
  const applyMerges = (): void => {
    if (mergeColumns.length === 0) {
      return;
    }
    const shownRows = bodyRows(table).filter(
      (row) => !row.hidden && !row.classList.contains(PAGE_HIDDEN_CLASS),
    );
    const spans = mergeSpans({
      values: shownRows.map((row) =>
        mergeColumns.map((column) => {
          const cell = upMergeCell({ row, column });
          return cell && cellValue(cell);
        }),
      ),
      columns: mergeColumns,
    });
    for (const row of originalRows) {
      for (const column of mergeColumns) {
        const cell = upMergeCell({ row, column });
        cell?.removeAttribute("rowspan");
        cell?.classList.remove("is-merged");
      }
    }
    shownRows.forEach((...[row, position]) => {
      mergeColumns.forEach((...[column, index]) => {
        const cell = upMergeCell({ row, column });
        const span = spans[position]?.[index] ?? 1;
        if (!cell) {
          return;
        }
        if (span > 1) {
          cell.rowSpan = span;
          cell.classList.add("is-merged");
        }
        cell.hidden = span === 0 || hiddenColumns.has(column);
      });
    });
  };

  // ─── ページで区切る（階層の表は区切らない） ───
  const pager = ownElement({
    type: HTMLElement,
    wrapper,
    selector: ".mdmark-table-pager",
  });
  const hasPager = pager !== null;
  const paging = createPaging({
    table,
    pager,
    tree: tree !== undefined,
    rowsOf: () => originalRows,
    totalRows: () => totalRows,
  });
  /** 今のページを変えて区切り直す（全ページ数の外のページは収める） */
  const setPage = (next: number): void => {
    resetFillScroll(scroller);
    paging.apply(next);
    applyMerges();
  };
  /** 絞り込み・並べ替えを適用した後に 1 ページ目へ戻して区切り直す */
  const resetPage = (): void => {
    resetFillScroll(scroller);
    paging.apply(1);
  };
  paging.apply(paging.current());
  applyMerges();

  // ─── 見出しのボタンとドロワー ───
  /** 列の select の絞り込みの候補（アプリが行を処理する表は、行の値を参照せず列の定義の候補を全て出す） */
  const candidatesOf = (column: number): string[] =>
    isApp
      ? (filterOptions.get(column) ?? [])
      : orderFilterCandidates({
          values: [
            ...new Set(
              originalRows.flatMap((row) =>
                arrayColumns.has(column)
                  ? arrayCellValues(cellAt({ row, column }))
                  : [cellText({ row, column })],
              ),
            ),
          ],
          options: filterOptions.get(column),
        });
  const drawers = insertHeadTools({
    wrapper,
    id,
    headCells,
    features,
    filter: {
      kinds: filterKinds,
      matches: filterMatches,
      arrayColumns,
      noSort,
    },
    pinMode,
    valuesOf: candidatesOf,
  });
  // 絞り込み・並べ替えで列の幅が変わらないよう、描いたときの幅を最小の幅にする（本文の幅に広げる前の幅で測る）
  yield* fixMinWidths({ table, headCells });
  const empty = emptyRow(headCells.length);
  if (drawers.size > 0) {
    tbody?.append(empty);
  }

  // ─── 表のメニューとテーブル設定のパネル ───
  // 今の列の順（元の列の位置の並び）。覚えず、再描画すると Markdown に記載した順に戻る
  let order = labels.map((...[, column]) => column);
  const groups = headCells.map((cell) => cell.dataset["group"]);
  const menuParts = renderTableMenu({
    id,
    features,
    labels,
    shown: countedRows().length,
    total: countedRows().length,
    hiddenColumns: [...hiddenColumns],
    totals: totalSpecs.map((total) => total.calc),
    order,
    groups,
    groupLabels: groupLabelsOf({ headColumns, groups }),
    pinned: barPinnedCount({
      wrapper,
      features,
      originalRows,
      mode: pinMode,
      pinDefault,
    }),
    raw: wrapper.dataset["source"] === "csv",
  });
  cleanups.push(insertTableMenu({ wrapper, scroller, parts: menuParts }));
  const menuButton = ownElement({
    type: HTMLElement,
    wrapper,
    selector: "button.mdmark-table-menu",
  });
  const menuPanel = ownElement({
    type: HTMLElement,
    wrapper,
    selector: ".mdmark-table-menu-panel",
  });
  const menu = ownElement({
    type: HTMLElement,
    wrapper,
    selector: ".mdmark-table-settings",
  });
  const totalsMenu = ownElement({
    type: HTMLElement,
    wrapper,
    selector: ".mdmark-totals-menu",
  });
  const copyMenu = ownElement({
    type: HTMLElement,
    wrapper,
    selector: ".mdmark-copy-menu",
  });
  const submenus = [totalsMenu, copyMenu].filter(
    (element): element is HTMLElement => element !== null,
  );
  /** 表のメニューのボタンを持つ表の、最も右の見えている列（ボタンが無ければ `undefined`） */
  const menuColumn = (): number | undefined =>
    menuButton
      ? order
          .filter(
            (column) => !hiddenColumns.has(column) && !narrowHidden.has(column),
          )
          .at(-1)
      : undefined;
  cleanups.push(() => {
    wrapper.style.removeProperty("--mdmark-table-menu-height");
    wrapper.style.removeProperty("--mdmark-table-menu-top");
    wrapper.style.removeProperty("--mdmark-table-menu-end");
  });
  /** 帯のスクリーンリーダー向けの要素に通知を入れる */
  const announce = (message: string): void => {
    const status = ownElement({
      type: Element,
      wrapper,
      selector: ".mdmark-table-status",
    });
    if (status) {
      status.textContent = message;
    }
  };

  // ─── 並べ替え ───
  /** 見出しの並べ替えの向きを `aria-sort` に適用する */
  const setSortState = ({
    cell,
    direction,
  }: {
    cell: HTMLTableCellElement;
    direction: (typeof SORT_CYCLE)[number];
  }): void => {
    if (direction === "none") {
      cell.removeAttribute("aria-sort");
    } else {
      cell.setAttribute("aria-sort", direction);
    }
  };
  /** 列の値で本文の行を並べ替える（向きが無ければ元の並び） */
  const sortRows = ({
    column,
    direction,
  }: {
    column: number;
    direction: (typeof SORT_CYCLE)[number];
  }): void => {
    const rows = [...originalRows];
    if (direction !== "none") {
      const sign = direction === "ascending" ? 1 : -1;
      const order = sortOrders.get(column);
      const sortCell = (row: HTMLTableRowElement) => {
        const text = cellText({ row, column });
        return {
          text,
          values: arrayColumns.has(column)
            ? arrayCellValues(cellAt({ row, column }))
            : [text],
        };
      };
      rows.sort((...[a, b]) =>
        compareSortCells({
          a: sortCell(a),
          b: sortCell(b),
          options: { direction: sign, order },
        }),
      );
    }
    // 行の詳細の行は、親の行に付けたまま動かす
    for (const row of rows) {
      tbody?.append(row, ...detailsOf(row));
    }
    if (drawers.size > 0) {
      tbody?.append(empty);
    }
  };
  /** 列の並べ替えの向きを降順 → 昇順 → 元の並びの順に進め、行を並べ替える（アプリが行を処理する表は向きだけを変える） */
  const sortBy = (cell: HTMLTableCellElement): void => {
    const direction = nextSortDirection(cell);
    if (!isApp) {
      sortRows({ column: columnOf(cell), direction });
    }
    for (const other of headCells) {
      setSortState({
        cell: other,
        direction: other === cell ? direction : "none",
      });
    }
    resetPage();
    applyMerges();
  };

  // ─── 絞り込み ───
  /** ドロワーの入力から、適用している絞り込みを読み込む */
  const readFilterValue = ({
    column,
    kind,
    drawer,
  }: {
    column: number;
    kind: FilterKind;
    drawer: HTMLElement;
  }): FilterValue => {
    if (kind === "select") {
      const values = inputValues({
        drawer,
        selector: ".mdmark-filter-options input:checked",
      });
      return arrayColumns.has(column)
        ? { column, values, match: pressedMatch(drawer) ?? "any" }
        : { column, values };
    }
    return { column, ...typedFilterValue({ kind, drawer }) };
  };
  /** 絞り込みを適用しているか */
  const isActive = (value: FilterValue): boolean =>
    Boolean(value.values?.length || value.text || value.from || value.to);
  /** 全ての列の絞り込みを当て、絞り込み中の列のボタンを示し、1 行も無ければ一致なしの行を出す */
  /** 列の絞り込みのボタンに、絞り込み中かを示す */
  const markFilterButton = ({
    drawer,
    active,
  }: {
    drawer: HTMLElement;
    active: boolean;
  }): void => {
    const button = ownElement({
      type: Element,
      wrapper,
      selector: `[aria-controls="${drawer.id}"]`,
    });
    button?.classList.toggle("is-active", active);
    const status = button?.querySelector(".mdmark-visually-hidden");
    if (status) {
      status.textContent = active ? "（絞り込み中）" : "";
    }
  };
  /** 全ての列のドロワーから、適用している絞り込みを読み込み、ボタンに絞り込み中かを示す */
  const collectFilters = (): ActiveFilter[] => {
    const values: ActiveFilter[] = [];
    for (const [column, drawer] of drawers) {
      const kind = filterKinds.get(column) ?? "select";
      const value = readFilterValue({ column, kind, drawer });
      const active = isActive(value);
      markFilterButton({ drawer, active });
      if (active) {
        values.push({ value, kind });
      }
    }
    return values;
  };
  /** 行が全ての絞り込みに一致するか */
  const matchesAll = ({
    row,
    values,
  }: {
    row: HTMLTableRowElement;
    values: ActiveFilter[];
  }): boolean =>
    values.every(({ value, kind }) =>
      arrayColumns.has(value.column)
        ? matchesArrayFilter({
            chips: arrayCellValues(cellAt({ row, column: value.column })),
            value,
          })
        : matchesFilter({
            cell: cellText({ row, column: value.column }),
            kind,
            value,
          }),
    );
  /** 階層の表に絞り込みを当て、表示している行の数を返却する。キーの列の文字の絞り込みは、末尾の名前で照合して祖先の行を残す */
  const filterTree = ({
    handle,
    values,
  }: {
    handle: TableTreeHandle;
    values: ActiveFilter[];
  }): number => {
    const keyFilter = values.find(
      ({ value, kind }) => kind === "text" && value.column === treeColumn,
    );
    const others = values.filter((entry) => entry !== keyFilter);
    return handle.refresh({
      word: keyFilter?.value.text ?? "",
      matches: (row) => matchesAll({ row, values: others }),
    });
  };
  /** 階層でない表の行に絞り込みを当て、表示している行の数を返却する */
  const filterRows = (values: ActiveFilter[]): number => {
    let shown = 0;
    for (const row of originalRows) {
      const match = matchesAll({ row, values });
      row.hidden = !match;
      hideDetails({ row, shown: match });
      if (match) {
        shown += 1;
      }
    }
    return shown;
  };
  /** アプリが行を処理する表で、絞り込み中に 1 行も無ければ一致なしの行を出す */
  const markEmpty = (values: ActiveFilter[]): void => {
    empty.hidden = originalRows.length > 0 || values.length === 0;
  };
  /** 全ての列の絞り込みを当て、絞り込み中の列のボタンを示し、1 行も無ければ一致なしの行を出す */
  const applyFilters = (): void => {
    const values = collectFilters();
    if (isApp) {
      markEmpty(values);
    } else {
      const shown = tree
        ? filterTree({ handle: tree, values })
        : filterRows(values);
      empty.hidden = shown > 0;
    }
    resetPage();
    applyMerges();
    updateSummary();
    // 作り直した集計の行にも、留める列を適用する
    if (totalSpecs.length > 0) {
      refreshPins();
    }
  };
  /** 利用者の操作で表の状態が変わったことを通知する */
  const notifyState = (): void => {
    if (!restoringTables.has(wrapper)) {
      onStateChange?.();
    }
  };
  /** 絞り込みの方法のボタンを押した状態にして、絞り込みをもう一度当てる */
  const chooseMatch = (button: HTMLElement): void => {
    const group = button.closest(".mdmark-filter-match");
    for (const other of group?.querySelectorAll<HTMLElement>("[data-match]") ??
      []) {
      other.setAttribute("aria-pressed", String(other === button));
    }
    applyFilters();
    notifyState();
  };
  /** 値の候補を、検索欄の文字を含むものだけにする */
  const narrowOptions = ({
    drawer,
    query,
  }: {
    drawer: HTMLElement;
    query: string;
  }): void => {
    const needle = query.trim().toLowerCase();
    let shown = 0;
    for (const item of drawer.querySelectorAll<HTMLElement>(
      ".mdmark-filter-options li",
    )) {
      const match = item.textContent.toLowerCase().includes(needle);
      item.hidden = !match;
      if (match) {
        shown += 1;
      }
    }
    const none = drawer.querySelector<HTMLElement>(".mdmark-filter-none");
    if (none) {
      none.hidden = shown > 0;
    }
  };

  /** ドロワーの入力を全て空にして、候補の絞り込みも戻す */
  const clearDrawer = (drawer: HTMLElement): void => {
    for (const input of drawer.querySelectorAll<HTMLInputElement>("input")) {
      if (input.type === "checkbox") {
        input.checked = false;
      } else {
        input.value = "";
      }
    }
    narrowOptions({ drawer, query: "" });
  };
  /** この表の全ての列の絞り込みを解除する */
  const clearFilters = (): void => {
    for (const drawer of drawers.values()) {
      clearDrawer(drawer);
    }
    applyFilters();
  };

  // ─── ドロワーの開閉 ───
  let openState: { drawer: HTMLElement; button: HTMLElement } | undefined;
  /** ドロワーを押したボタンの下に配置し、画面の端からはみ出さないようにする */
  const placeDrawer = ({
    drawer,
    button,
  }: {
    drawer: HTMLElement;
    button: HTMLElement;
  }): void => {
    placeDrawerAt({ drawer, button });
  };
  /** 開いている間だけ受け取る: ドロワーの外を押したら閉じる */
  const onPointerDown = (event: Event): void => {
    const target = event.target as Node;
    if (
      openState &&
      !openState.drawer.contains(target) &&
      !openState.button.contains(target)
    ) {
      closeDrawer(false);
    }
  };
  /** 開いている間だけ受け取る: Esc で閉じてボタンへフォーカスを戻す */
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape" && openState) {
      closeDrawer(true);
    }
  };
  /** 開いている間だけ受け取る: ボタンに付いて動かし、ボタンが画面から出たら閉じる */
  const onScrollOrResize = (event: Event): void => {
    if (!openState) {
      return;
    }
    // ドロワーの中のスクロール（候補の並び）では動かさない
    if (
      event.target instanceof Node &&
      openState.drawer.contains(event.target)
    ) {
      return;
    }
    const rect = openState.button.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      closeDrawer(false);
    } else {
      placeDrawer({ drawer: openState.drawer, button: openState.button });
    }
  };
  /** ドロワーを開いてボタンの下に配置し、最初の入力欄へフォーカスを移す。ほかのドロワーは閉じる */
  const openDrawer = ({
    drawer,
    button,
  }: {
    drawer: HTMLElement;
    button: HTMLElement;
  }): void => {
    closeDrawer(false);
    drawer.hidden = false;
    button.setAttribute("aria-expanded", "true");
    placeDrawer({ drawer, button });
    const first = drawer.querySelector<HTMLElement>(
      ".mdmark-table-menu-item, .mdmark-table-settings-grip:not(:disabled), .mdmark-table-settings-eye:not(:disabled), input:not(:disabled), .mdmark-copy-format",
    );
    // 項目の無い表のメニューは、メニューそのものがフォーカスを受ける
    (first ?? (drawer.hasAttribute("tabindex") ? drawer : null))?.focus({
      preventScroll: true,
    });
    openState = { drawer, button };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
  };

  // ─── ピン止め ───
  // 留める列（元の列の位置）: 描いた直後は `initialPinned`、ボタンを押すと `togglePinnedColumn`。表がはみ出す間だけ適用する
  /** 留める列のうち、表の見えている幅に収まって実際に留まっている列（元の列の位置） */
  let stuckColumns: number[] = [];
  let pinned = initialPinned({
    wrapper,
    features,
    originalRows,
    mode: pinMode,
    pinDefault,
  });
  /** 表が横にはみ出しているか */
  const isOverflowing = (): boolean =>
    scroller.scrollWidth > scroller.clientWidth ||
    (scroller === table && table.scrollWidth > wrapper.clientWidth);
  /** 今の列の並びでの、列ごとの幅（`offsetWidth`。隠した列は 0）と留める列の位置 */
  let pinLayout: PinLayout = {
    order: [],
    widths: [],
    naturalLefts: [],
    offsets: new Map(),
  };
  /** 左端に留まった最も右の列に `is-pinned-edge`、右端に留まった最も左の列に `is-pinned-edge-end` を付ける */
  const drawPinnedEdges = (view: { start: number; end: number }): void => {
    const edges = pinnedEdges({ layout: pinLayout, view, mode: pinMode });
    for (const row of [...table.rows]) {
      for (const cell of row.cells) {
        markEdgeCell({ cell, headColumns, edges });
      }
    }
  };
  /** 表の見えている範囲（スクロールの位置からの左右） */
  const visibleRange = (): { start: number; end: number } => ({
    start: scroller.scrollLeft,
    end: scroller.scrollLeft + scroller.clientWidth,
  });
  /** 今のスクロールの位置で、留まった列の境の線を引き直す */
  const markPinnedEdges = (): void => {
    drawPinnedEdges(visibleRange());
  };
  // 列の幅を自動で決める処理（付ける前は無い）
  const autoWidths: { current?: AutoColumnWidths } = {};
  /** 留まるかを決める列の幅。上限まで狭めた列は、つまみで幅を変えていなければ狭める前の幅で数える */
  const fitWidth = ({
    column,
    width,
  }: {
    column: number;
    /** 描いた幅（隠した列は 0） */
    width: number;
  }): number =>
    width === 0 || headCells[column]?.classList.contains("is-resized")
      ? width
      : Math.max(width, autoWidths.current?.uncappedWidth(column) ?? 0);
  /** 留める位置を決めるための、今の列の並びでの列ごとの幅（見出しの列ごとのセルの幅。隠した列は 0）・表がはみ出しているか・見えている範囲を測る */
  const measurePins = () => ({
    widths: order.map((column) => {
      const cell = headCells[column];
      return cell && !cell.hidden ? cell.offsetWidth : 0;
    }),
    overflowing: isOverflowing(),
    view: visibleRange(),
  });
  /** 留める列を `columns` にし、表がはみ出す間だけ、留める列のセルを `left`（`each` は `right` も）で留める（空で削除する） */
  const applyPins = ({
    columns,
    measured: { widths, overflowing, view },
  }: {
    columns: number[];
    measured: ReturnType<typeof measurePins>;
  }): void => {
    pinned = columns;
    const positionOf = new Map(
      order.map((...[column, position]) => [column, position]),
    );
    // 選んだ列を左から順に足し、表の見えている幅に収まる列だけを留める
    const fit = fitPinnedColumns({
      widths: order.map((...[column, position]) =>
        fitWidth({ column, width: widths[position] ?? 0 }),
      ),
      pinned: (overflowing ? columns : [])
        .map((column) => positionOf.get(column) ?? -1)
        .filter((position) => position >= 0),
      visibleWidth: view.end - view.start,
    });
    /** 並びの位置を元の列の位置にする */
    const columnsAt = (positions: number[]): number[] =>
      positions.flatMap((position) => {
        const column = order[position];
        return column === undefined ? [] : [column];
      });
    const applied = new Set(columnsAt(fit.fitted));
    const unpinned = new Set(columnsAt(fit.unpinned));
    stuckColumns = [...applied];
    const offsets = pinOffsets({
      widths,
      pinned: [...applied].map((column) => positionOf.get(column) ?? -1),
    });
    pinLayout = {
      order: [...order],
      widths,
      naturalLefts: cumulativeLefts(widths),
      offsets,
    };
    for (const row of [...table.rows]) {
      // 行の詳細の行（1 つのセルが全ての列にまたがる）は留めない
      if (isWideRow(row)) {
        continue;
      }
      for (const cell of row.cells) {
        pinCell({
          cell,
          span: headColumns.has(cell) ? gridSpanOf(cell) : 1,
          applied,
          positionOf,
          offsets,
          mode: pinMode,
        });
      }
    }
    const last = Math.max(-1, ...columns);
    headCells.forEach((...[cell, column]) => {
      const pin = cell.querySelector<HTMLElement>(".mdmark-pin");
      if (!pin) {
        return;
      }
      const each = pinMode === "each";
      const pressed = each ? columns.includes(column) : column === last;
      // 押した列（`each` はその列、`through` は最も右の列）が収まらないときは、留まっていないことを示す
      const notFit =
        pressed && (each ? unpinned.has(column) : unpinned.size > 0);
      updatePinButton({ pin, state: { pressed, notFit } });
    });
    drawPinnedEdges(view);
  };
  /** 計測の処理を進める。状態を戻している間は、ためて戻す処理に進めさせる */
  const schedule = (steps: LayoutSteps<void>): void => {
    const queue = restoreQueues.get(wrapper);
    if (queue) {
      queue.push(steps);
    } else {
      runLayoutSteps([steps]);
    }
  };
  /** 今の幅を測って、今の留める列を留め直す */
  const pinSteps = function* (): LayoutSteps<void> {
    yield "read";
    const measured = measurePins();
    yield "write";
    applyPins({ columns: pinned, measured });
  };
  /** 留める列があれば、今の幅で決め直す */
  const refreshPinSteps = function* (): LayoutSteps<void> {
    if (pinned.length > 0) {
      yield* pinSteps();
    }
  };
  /** 今の幅を測って、留める列を `columns` にする */
  const pinColumns = (columns: number[]): void => {
    // 計測をためている間に続けて押された列も加えられるよう、測る前に留める列を変える
    pinned = columns;
    schedule(pinSteps());
  };
  /** 留める列があれば、今の幅で決め直す */
  const refreshPins = (): void => {
    schedule(refreshPinSteps());
  };
  /** 表が横にはみ出すときだけピン止めのボタンを出す */
  const showPins = (overflowing: boolean): void => {
    for (const pin of ownElements({
      type: HTMLElement,
      wrapper,
      selector: ".mdmark-pin",
    })) {
      if (pin.hidden === overflowing) {
        pin.hidden = !overflowing;
      }
    }
  };
  /** 表の幅で決まる、表のメニューのボタンの位置・ピン止めのボタンの表示・留める列・行の詳細の中身を収める幅を、測ってから入れる */
  const layoutSteps = function* (): LayoutSteps<void> {
    yield "read";
    const place = measureMenuButton(wrapper);
    const overflowing = isOverflowing();
    const measured = pinned.length > 0 ? measurePins() : undefined;
    const detail = ownElement({
      type: Element,
      wrapper,
      selector: ".mdmark-row-detail",
    });
    const visibleWidth = detail ? table.clientWidth : undefined;
    yield "write";
    writeMenuButton({ wrapper, place });
    showPins(overflowing);
    if (measured) {
      applyPins({ columns: pinned, measured });
    }
    if (visibleWidth !== undefined) {
      table.style.setProperty(
        "--mdmark-table-visible-width",
        `${String(visibleWidth)}px`,
      );
    }
  };

  // ─── 件数と集計の行 ───
  // 数として読み込めないセルを持つ列と計算は、絞り込んでも集計のセルを空にする
  const unreadableTotals = findUnreadableTotals({
    rows: originalRows.map((row) =>
      labels.map((...[, column]) => cellText({ row, column })),
    ),
    totals: totalSpecs,
  });
  /** 表の上の件数を、表示している行の数と全ての行の数に書き換える */
  const counting = features.includes("count");
  /** 表示している行の数と全ての行の数（`count` の機能が無ければ `undefined`）。アプリが行を処理する表は全体の件数だけを持つ */
  const countOf = (): TableMenuCount | undefined => {
    if (!counting) {
      return undefined;
    }
    return totalRows === undefined
      ? {
          shown: countedRows().filter((row) => !row.hidden).length,
          total: countedRows().length,
        }
      : { total: totalRows };
  };
  /** 表のメニューのボタンの件数・隠した列の数を書き換える */
  const refreshMenuButton = (): void => {
    if (menuButton) {
      updateTableMenuButton({
        button: menuButton,
        options: {
          count: countOf(),
          hidden: hiddenColumns.size,
        },
      });
    }
  };
  let lastCount = "";
  /** 表のメニューの件数とボタンの名前を、表示している行の数と全ての行の数に書き換え、変わったら `{全ての行の数} 件中 {表示している行の数} 件を表示` を読み上げる */
  const updateCount = (): void => {
    const count = countOf();
    refreshMenuButton();
    if (!count) {
      return;
    }
    const total = `${String(count.total)} 件`;
    const text =
      count.shown === undefined
        ? total
        : `${String(count.shown)} / ${total}を表示`;
    const element = ownElement({
      type: Element,
      wrapper,
      selector: ".mdmark-table-count",
    });
    if (element) {
      element.textContent = text;
    }
    const live = ownElement({
      type: Element,
      wrapper,
      selector: ".mdmark-table-count-live",
    });
    if (live && lastCount !== "" && lastCount !== text) {
      live.textContent =
        count.shown === undefined
          ? total
          : `${total}中 ${String(count.shown)} 件を表示`;
    }
    lastCount = text;
  };
  /** 集計の行を、表示している行でもう一度計算して置き換える */
  const renderTotals = (): void => {
    if (totalSpecs.length === 0) {
      return;
    }
    table.tFoot?.remove();
    const shownRows = originalRows.filter((row) => !row.hidden);
    table.insertAdjacentHTML(
      "beforeend",
      renderTotalRows({
        columns: headCells.length,
        totals: totalSpecs.map((total) => ({
          ...total,
          value: unreadableTotals.some(
            (item) => item.column === total.column && item.calc === total.calc,
          )
            ? ""
            : computeTotal({
                cells: shownRows.map((row) =>
                  cellText({ row, column: total.column }),
                ),
                calc: total.calc,
              }),
        })),
        shown: [...shownCalcs],
        hiddenColumns: [...hiddenColumns],
        narrowHidden: [...narrowHidden],
        labels,
      }),
    );
    // 列の配置は、本文のセルから写す
    for (const footRow of table.tFoot?.rows ?? []) {
      [...footRow.cells].forEach((...[cell, index]) => {
        cell.dataset["col"] = String(index);
        const source = originalRows[0]
          ? cellAt({ row: originalRows[0], column: index })
          : undefined;
        for (const name of source?.classList ?? []) {
          if (name.startsWith("mdmark-align-")) {
            cell.classList.add(name);
          }
        }
        cell.classList.toggle(
          "is-capped",
          headCells[index]?.classList.contains("is-capped") === true,
        );
      });
      reorderRowCells({ row: footRow, order });
    }
  };
  cleanups.push(() => table.tFoot?.remove());

  /** 集計のメニューのチェックボックスに合わせて、計算の行を出す・隠す */
  const toggleTotal = ({
    calc,
    shown,
  }: {
    calc: TotalCalc;
    shown: boolean;
  }): void => {
    if (shown) {
      shownCalcs.add(calc);
    } else {
      shownCalcs.delete(calc);
    }
    for (const footRow of table.tFoot?.rows ?? []) {
      footRow.hidden = !oneOf([...shownCalcs])(footRow.dataset["totalKind"]);
    }
    const hiding = totalSpecs
      .map((total) => total.calc)
      .filter((...[value, index, all]) => all.indexOf(value) === index)
      .filter((value) => !shownCalcs.has(value)).length;
    const toggle = ownElement({
      type: Element,
      wrapper,
      selector: '.mdmark-table-menu-item[data-action="totals"]',
    });
    toggle?.classList.toggle("is-active", hiding > 0);
    const spoken = toggle?.querySelector(".mdmark-visually-hidden");
    if (spoken) {
      spoken.textContent =
        hiding > 0 ? `（${String(hiding)} 件を非表示にしています）` : "";
    }
    announce(
      `${TOTAL_LABELS[calc]}の行を${shown ? "出しました" : "隠しました"}`,
    );
  };

  // ─── 列の表示の切り替え ───
  /** 隠している列と今の並びを、見出し・セル・集計のセルと結合に当てる */
  const hideCells = (): void => {
    hideColumnCells({
      table,
      options: { hiddenColumns, narrowHidden, order, leftMerges },
    });
    applyMerges();
  };
  /** 隠している列を見出し・セル・集計のセルに当て、メニューとボタンの状態を合わせる（留める列は決め直さない） */
  const showColumns = (): void => {
    hideCells();
    for (const eye of menu?.querySelectorAll<HTMLButtonElement>(
      ".mdmark-table-settings-eye",
    ) ?? []) {
      updateEyeButton({ eye, hiddenColumns, narrowHidden });
    }
    refreshMenuButton();
    renderTotals();
  };
  /** 隠している列を当て、留める列を今の幅で決め直す */
  const applyColumns = (): void => {
    showColumns();
    refreshPins();
  };
  /** 狭い幅で隠す列を `next` にし、セルの class・列にまたがる行・目のアイコン・案内を合わせる（表の状態は変えず、通知しない） */
  const applyNarrowHidden = (next: Set<number>): void => {
    narrowHidden.clear();
    for (const column of next) {
      narrowHidden.add(column);
    }
    markNarrowHiddenCells({ table, narrowHidden });
    hideCells();
    for (const eye of menu?.querySelectorAll<HTMLButtonElement>(
      ".mdmark-table-settings-eye",
    ) ?? []) {
      updateEyeButton({ eye, hiddenColumns, narrowHidden });
    }
    updateNarrowHiddenNote({
      menu,
      shown: narrowHidden.size > 0 && features.includes("columns"),
    });
  };
  // 付ける際の隠している列の適用と集計の行の作成では留める列を決め直さず、列の幅を決めた後に `layoutSteps` が決める
  if (features.includes("columns")) {
    showColumns();
    cleanups.push(() => {
      for (const row of table.rows) {
        const wide =
          row.classList.contains("mdmark-row-detail") ||
          row.classList.contains("mdmark-table-empty");
        for (const cell of row.cells) {
          cell.hidden = false;
        }
        if (wide && row.cells[0]) {
          row.cells[0].colSpan = headCells.length;
        }
      }
    });
  }
  updateSummary();

  // ─── 表のコピー ───
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  /** 表のメニューのボタンにコピーの結果のアイコンを適用する */
  const setCopyState = (state: CopyState): void => {
    if (menuButton) {
      menuButton.dataset["state"] = state;
      menuButton.innerHTML = renderTableMenuButtonContent({
        copyState: state,
        hidden: hiddenColumns.size,
      });
    }
  };
  /** 手でコピーさせるパネルを取り除く。`returnFocus` が真なら表のメニューのボタンへフォーカスを戻す */
  const closeCopyPanel = (returnFocus: boolean): void => {
    ownElement({
      type: Element,
      wrapper,
      selector: ".mdmark-copy-panel",
    })?.remove();
    if (returnFocus) {
      menuButton?.focus();
    }
  };
  /** 見出しの行と、画面の並びで表示している行の、表示している列を選んだ形式でクリップボードへコピーし、結果をボタンとスクリーンリーダーで通知する。書き込めなければ手でコピーさせるパネルを出す */
  const copyTable = async (format: CopyFormat): Promise<void> => {
    clearTimeout(copyTimer);
    closeCopyPanel(false);
    const columns = order.filter((column) => !hiddenColumns.has(column));
    // 階層の表は、畳んで隠した行も含め、補った行を除き、キーの列を全体のパスで記載する
    const copied = (row: HTMLTableRowElement): boolean =>
      treeColumn === undefined
        ? !row.hidden
        : !row.classList.contains("is-virtual") &&
          (!row.hidden || row.hasAttribute(TREE_FOLDED_ATTRIBUTE));
    const copiedText = ({
      row,
      column,
    }: {
      row: HTMLTableRowElement;
      column: number;
    }): string =>
      column === treeColumn
        ? (row.dataset["path"] ?? "")
        : cellText({ row, column });
    const rows = [
      columns.map((column) => labels[column] ?? ""),
      ...bodyRows(table)
        .filter(copied)
        .map((row) => columns.map((column) => copiedText({ row, column }))),
    ];
    const text =
      format === "markdown" ? tableToMarkdown(rows) : tableToTsv(rows);
    const name = COPY_FORMATS[format].name;
    if (await copyText(text)) {
      setCopyState("copied");
      announce(`${name}をコピーしました`);
      copyTimer = setTimeout(() => {
        setCopyState("idle");
      }, COPIED_NOTICE_MS);
      return;
    }
    // 書き込めなかったことはボタンで通知し、中身を選択したパネルで手でコピーさせる
    setCopyState("failed");
    scroller.insertAdjacentHTML(
      "beforebegin",
      renderCopyPanel({ id: `${id}-panel`, format, text }),
    );
    const textarea = ownElement({
      type: HTMLTextAreaElement,
      wrapper,
      selector: ".mdmark-copy-panel-text",
    });
    textarea?.focus();
    textarea?.select();
    announce(
      `クリップボードにコピーできませんでした。選択した${name}を手動でコピーできます`,
    );
  };
  cleanups.push(() => {
    clearTimeout(copyTimer);
    closeCopyPanel(false);
  });

  // ─── 行へのリンク ───
  /** 行を強調して画面に出す。閉じた表を開き、絞り込みで隠れていれば絞り込みを解除してから移り、その行だけを強調する */
  const revealTarget = (target: HTMLTableRowElement): void => {
    for (const row of originalRows) {
      if (row !== target) {
        row.removeAttribute("data-target");
      }
    }
    for (
      let details = target.closest("details");
      details;
      details = details.parentElement?.closest("details") ?? null
    ) {
      details.open = true;
    }
    if (target.hidden) {
      clearFilters();
    }
    target.setAttribute("data-target", "");
    target.scrollIntoView({ block: "center" });
  };
  /** URL の `#ID` がこの表の行を指すとき、その行へ移る。指さないときは強調を解除する */
  const revealRow = (): void => {
    const id = rowIdFromHash(location.hash);
    const target = id ? originalRows.find((row) => row.id === id) : undefined;
    if (target) {
      revealTarget(target);
      return;
    }
    for (const row of originalRows) {
      row.removeAttribute("data-target");
    }
  };
  const noticeTimers = new Map<Element, ReturnType<typeof setTimeout>>();
  /** 行へのリンクのマーカーを押したとき、行へ移る動きはそのままに、行を指す絶対 URL をコピーして結果をマーカーの横に出す */
  const copyRowLink = async (anchor: HTMLAnchorElement): Promise<void> => {
    const row = anchor.closest("tr");
    if (row && originalRows.includes(row)) {
      revealTarget(row);
    }
    const notice = anchor.parentElement?.querySelector<HTMLElement>(
      ".mdmark-row-link-notice",
    );
    if (!notice) {
      return;
    }
    clearTimeout(noticeTimers.get(notice));
    const copied = await copyText(anchor.href);
    notice.dataset["state"] = copied ? "copied" : "failed";
    notice.innerHTML = copied
      ? `${iconSvg("check")}リンクをコピーしました`
      : `${iconSvg("circle-alert")}リンクをコピーできませんでした`;
    noticeTimers.set(
      notice,
      setTimeout(() => {
        notice.textContent = "";
        delete notice.dataset["state"];
      }, COPIED_NOTICE_MS),
    );
  };
  if (followRows) {
    window.addEventListener("hashchange", revealRow);
    cleanups.push(() => {
      window.removeEventListener("hashchange", revealRow);
      for (const timer of noticeTimers.values()) {
        clearTimeout(timer);
      }
      for (const row of originalRows) {
        row.removeAttribute("data-target");
      }
    });
  }

  // ─── 受け取り ───
  /** 見出しの絞り込みのボタンで、列のドロワーを開く・閉じる */
  const toggleFilterDrawer = (filter: HTMLElement): void => {
    const drawer = drawers.get(columnOf(filter.closest("th")));
    if (!drawer) {
      return;
    }
    if (drawer.hidden) {
      openDrawer({ drawer, button: filter });
    } else {
      closeDrawer(false);
    }
  };
  /** 列の表示のメニューの目のボタンで、列を隠す・出す */
  const toggleColumn = (eye: HTMLButtonElement): void => {
    const column = Number(
      eye.closest<HTMLElement>(".mdmark-table-settings-item")?.dataset[
        "column"
      ],
    );
    if (hiddenColumns.has(column)) {
      hiddenColumns.delete(column);
    } else {
      hiddenColumns.add(column);
    }
    applyColumns();
    schedule(widthControls.columnsChanged());
    notifyHidden();
    notifyState();
    if (!eye.closest<HTMLElement>(".mdmark-table-settings")?.hidden) {
      eye.focus();
    }
  };
  /** 押した要素の selector と、その要素での動き。動きが偽を返却したら、次の selector を探す */
  const clickActions: Array<{
    selector: string;
    run: (args: {
      element: HTMLElement;
      cell: HTMLTableCellElement | null;
    }) => boolean;
  }> = [
    {
      selector: ".mdmark-table-pager-button",
      run: ({ element: button }) => {
        if (button.getAttribute("aria-disabled") !== "true") {
          setPage(
            paging.current() + (button.dataset["action"] === "next" ? 1 : -1),
          );
          notifyState();
        }
        return true;
      },
    },
    {
      selector: ".mdmark-sort",
      run: ({ cell }) => {
        if (cell) {
          sortBy(cell);
          notifyState();
        }
        return cell !== null;
      },
    },
    {
      selector: ".mdmark-filter",
      run: ({ element: filter }) => {
        toggleFilterDrawer(filter);
        return true;
      },
    },
    {
      selector: ".mdmark-pin",
      run: ({ cell }) => {
        if (cell) {
          pinColumns(
            togglePinnedColumn({
              pinned,
              column: columnOf(cell),
              mode: pinMode,
            }),
          );
          // 留まっているかで列の幅の上限が変わる
          if (refreshResizeValues) {
            schedule(refreshResizeValues());
          }
          notifyState();
        }
        return cell !== null;
      },
    },
    {
      selector: ".mdmark-filter-clear",
      run: ({ element: clear }) => {
        const drawer = clear.closest<HTMLElement>(".mdmark-filter-drawer");
        if (drawer) {
          clearDrawer(drawer);
          applyFilters();
          notifyState();
        }
        return true;
      },
    },
    {
      selector: ".mdmark-filter-match-button",
      run: ({ element: button }) => {
        chooseMatch(button);
        return true;
      },
    },
    {
      selector: "button.mdmark-table-menu",
      run: ({ element: button }) =>
        menuAction({ menuElement: menuPanel, button }),
    },
    {
      selector: ".mdmark-table-menu-item",
      run: ({ element: item }) => {
        chooseMenuItem(item);
        return true;
      },
    },
    {
      selector: ".mdmark-table-settings-eye",
      run: ({ element: eye }) => {
        const button = eye as HTMLButtonElement;
        if (!button.disabled) {
          toggleColumn(button);
        }
        return !button.disabled;
      },
    },

    {
      selector: ".mdmark-copy-format",
      run: ({ element: copyFormat }) => {
        closeDrawer(true);
        void copyTable(
          copyFormat.dataset["format"] === "tsv" ? "tsv" : "markdown",
        );
        return true;
      },
    },
    {
      selector: ".mdmark-copy-panel-close",
      run: () => {
        closeCopyPanel(true);
        return true;
      },
    },
    {
      selector: ".mdmark-row-anchor",
      run: ({ element: anchor }) => {
        void copyRowLink(anchor as HTMLAnchorElement);
        return true;
      },
    },
  ];
  const onClick = (event: Event): void => {
    const target = event.target as HTMLElement;
    if (target.closest(".mdmark-table") !== wrapper) {
      return;
    }
    const cell = target.closest<HTMLTableCellElement>("th");
    for (const { selector, run } of clickActions) {
      const element = target.closest<HTMLElement>(selector);
      if (element && run({ element, cell })) {
        return;
      }
    }
  };
  /** 手でコピーさせるパネルの中の Esc で、パネルを閉じる */
  const onPanelKeyDown = (event: KeyboardEvent): void => {
    if (
      event.key === "Escape" &&
      event.target instanceof Element &&
      event.target.closest(".mdmark-table") === wrapper &&
      event.target.closest(".mdmark-copy-panel")
    ) {
      closeCopyPanel(true);
    }
  };
  /** 集計のメニューのチェックボックスに合わせて計算の行を出す・隠す */
  const onChange = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    if (input.closest(".mdmark-table") !== wrapper) {
      return;
    }
    if (input.closest(".mdmark-totals-options")) {
      if (oneOf(TOTAL_CALCS)(input.value)) {
        toggleTotal({ calc: input.value, shown: input.checked });
      }
    }
  };
  const onInput = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    const drawer = input.closest<HTMLElement>(".mdmark-filter-drawer");
    if (!drawer || input.closest(".mdmark-table") !== wrapper) {
      return;
    }
    if (input.classList.contains("mdmark-filter-search")) {
      narrowOptions({ drawer, query: input.value });
    } else {
      applyFilters();
      notifyState();
    }
  };
  if (features.includes("reorder")) {
    cleanups.push(
      attachTableSettings({
        wrapper,
        table,
        onReorder: (next) => {
          order = next;
          hideCells();
          schedule(widthControls.columnsChanged());
          refreshPins();
          notifyState();
        },
      }),
    );
  }
  // 表と囲みの大きさの変化の監視を止める関数
  const resizeReleases: Array<() => void> = [];
  // 付ける途中で例外が起きても取り除けるよう、受け取りを付ける前に登録する
  finalCleanups.push(() => {
    tree?.detach();
    closeDrawer(false);
    for (const release of resizeReleases) {
      release();
    }
    wrapper.removeEventListener("keydown", onPanelKeyDown);
    wrapper.removeEventListener("click", onClick);
    wrapper.removeEventListener("input", onInput);
    wrapper.removeEventListener("change", onChange);
    headCells.forEach((...[cell, index]) => {
      cell.innerHTML = originalHeads[index] ?? "";
      cell.removeAttribute("aria-sort");
      cell.style.removeProperty("--mdmark-column-min-width");
    });
    for (const drawer of drawers.values()) {
      drawer.remove();
    }
    empty.remove();
    pageControls.delete(wrapper);
    rowReplacers.delete(wrapper);
    widthDecisions.delete(wrapper);
    widthSetters.delete(wrapper);
    for (const row of originalRows) {
      row.hidden = false;
      for (const element of [row, ...detailsOf(row)]) {
        element.classList.remove(PAGE_HIDDEN_CLASS);
      }
      tbody?.append(row, ...detailsOf(row));
    }
    applyPins({
      columns: [],
      measured: {
        widths: order.map(() => 0),
        overflowing: false,
        view: { start: 0, end: 0 },
      },
    });
    scroller.removeEventListener("scroll", markPinnedEdges);
    table.style.removeProperty("--mdmark-table-visible-width");
    for (const { cell, attributes, merged } of originalMerges) {
      for (const { name, value } of attributes) {
        if (value === null) {
          cell.removeAttribute(name);
        } else {
          cell.setAttribute(name, value);
        }
      }
      cell.classList.toggle("is-merged", merged);
    }
  });
  wrapper.addEventListener("click", onClick);
  wrapper.addEventListener("keydown", onPanelKeyDown);
  // 左端・右端に留まった列はスクロールの位置で変わるので、境の線を引き直す
  scroller.addEventListener("scroll", markPinnedEdges, { passive: true });
  wrapper.addEventListener("input", onInput);
  wrapper.addEventListener("change", onChange);
  const updateLayout = (): Array<LayoutSteps<void>> => [layoutSteps()];
  for (const target of [table, wrapper]) {
    resizeReleases.push(
      watchResize({ target, phase: "layout", update: updateLayout }),
    );
  }
  /** 列の幅のつまみをドラッグしているか */
  const isResizing = (): boolean =>
    wrapper.querySelector(".mdmark-col-resize.is-dragging") !== null;
  // つまみのドラッグで幅を変え、離したときに通知を待っているか
  let resizePending = false;
  // 列の幅のつまみの値を書き換える関数（つまみの操作を付ける前は無い）
  let refreshResizeValues: (() => LayoutSteps<void>) | undefined;
  // 列の幅を中身から決め、幅を入れた後に留める位置を、列の幅を決め直した後につまみの値を決め直す
  const decidedCallbacks: Array<() => void> = [];
  const widthControls = yield* attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin,
      columnMaxRatio: options.columnMaxRatio,
      menuColumn,
      menuSpaceFixed: isResizing,
      onApply: layoutSteps,
      onDecided: function* () {
        if (refreshResizeValues) {
          yield* refreshResizeValues();
        }
        for (const callback of decidedCallbacks.splice(0)) {
          callback();
        }
      },
    },
  });
  autoWidths.current = widthControls;
  cleanups.push(widthControls.detach);
  widthDecisions.set(wrapper, (callback) => {
    if (table.hasAttribute("data-auto-width")) {
      callback();
    } else {
      decidedCallbacks.push(callback);
    }
  });
  cleanups.push(
    attachNarrowHide({
      wrapper,
      narrowTarget,
      narrowHide,
      current: narrowHidden,
      apply: function* (next) {
        applyNarrowHidden(next);
        yield* widthControls.redistribute();
        yield* refreshPinSteps();
      },
    }),
  );
  yield* layoutSteps();
  if (features.includes("resize")) {
    const columnResize = yield* attachColumnResize({
      table,
      options: {
        headCells,
        maxWidth: (column) =>
          columnWidthLimit({
            visibleWidth: scroller.clientWidth,
            overflowing: isOverflowing(),
            widths: headCells.map((cell) =>
              cell.hidden ? 0 : cell.offsetWidth,
            ),
            pinned: stuckColumns,
            column,
            natural: widthControls.naturalWidth(column),
          }),
        onWidthWritten: widthControls.refresh,
        schedule,
        // 幅を変えた後と戻した後は、列の幅と留める位置と境の線を今の列の幅で決め直す
        onResize: function* () {
          yield* widthControls.refresh();
          yield* refreshPinSteps();
          // ドラッグの間は離したときに 1 回だけ通知し、キーでの変更はすぐに通知する
          if (isResizing()) {
            resizePending = true;
          } else {
            notifyState();
          }
        },
      },
    });
    cleanups.push(columnResize.detach);
    widthSetters.set(wrapper, columnResize.setWidth);
    const onResizeEnd = (): void => {
      if (resizePending && !isResizing()) {
        resizePending = false;
        // ドラッグの間は変えなかった、表のメニューのボタンの場所の有無を決める
        schedule(widthControls.refresh());
        refreshPins();
        notifyState();
      }
    };
    wrapper.addEventListener("pointerup", onResizeEnd);
    wrapper.addEventListener("lostpointercapture", onResizeEnd);
    cleanups.push(() => {
      wrapper.removeEventListener("pointerup", onResizeEnd);
      wrapper.removeEventListener("lostpointercapture", onResizeEnd);
    });
    refreshResizeValues = columnResize.refreshValues;
  }
  if (followRows) {
    revealRow();
  }
  pageControls.set(wrapper, {
    setPage,
    revealRow: (row) => {
      const position = pageableRows(table).indexOf(row);
      if (position === -1) {
        return false;
      }
      setPage(Math.floor(position / paging.pageSize) + 1);
      notifyState();
      return true;
    },
    notifyClamped: (wanted) => {
      if (isApp && hasPager && paging.current() !== wanted) {
        notifyState();
      }
    },
  });
  /** 新しい本文の行に、列の表示・並び・つまみで変えた幅の印を付ける */
  const dressRows = (): void => {
    numberCells({ rows: originalRows, headColumns });
    for (const row of originalRows) {
      for (const [column, head] of headCells.entries()) {
        if (head.classList.contains("is-resized")) {
          cellAt({ row, column })?.classList.add("is-resized");
        }
      }
      reorderRowCells({ row, order });
    }
    markNarrowHiddenCells({ table, narrowHidden });
    hideColumnCells({
      table,
      options: { hiddenColumns, narrowHidden, order, leftMerges },
    });
  };
  /** 本文の行の要素を `rowsHtml` の行に置き換える */
  const swapRows = (rowsHtml: string): void => {
    const template = document.createElement("template");
    template.innerHTML = `<table><tbody>${rowsHtml}</tbody></table>`;
    tbody?.replaceChildren(
      ...(template.content.querySelector("tbody")?.children ?? []),
      ...(drawers.size > 0 ? [empty] : []),
    );
    originalRows = bodyRows(table);
    dressRows();
  };
  /** フォーカスを持っていた候補か、最も近い候補か、候補が無ければドロワーへフォーカスを移す */
  const focusCandidate = ({
    drawer,
    value,
    before,
  }: {
    drawer: HTMLElement;
    value: string;
    before: string[];
  }): void => {
    const inputs = [
      ...drawer.querySelectorAll<HTMLInputElement>(
        ".mdmark-filter-options li:not([hidden]) input",
      ),
    ];
    const [nearest] = nearestKeys({
      key: value,
      before,
      after: inputs.map((input) => input.value),
    });
    const target = inputs.find((input) => input.value === nearest);
    if (!target) {
      drawer.tabIndex = -1;
    }
    (target ?? drawer).focus({ preventScroll: true });
  };
  /** 並びが変わった候補の一覧を、選択と検索欄の文字による表示を保って作り直す */
  const redrawCandidates = ({
    drawer,
    column,
  }: {
    drawer: HTMLElement;
    column: number;
  }): void => {
    const list = drawer.querySelector<HTMLElement>(".mdmark-filter-options");
    if (!list) {
      return;
    }
    const inputs = [...list.querySelectorAll<HTMLInputElement>("input")];
    const before = inputs.map((input) => input.value);
    const candidates = candidatesOf(column);
    if (JSON.stringify(candidates) === JSON.stringify(before)) {
      return;
    }
    const focused = inputs.find((input) => input === document.activeElement);
    list.innerHTML = renderFilterOptions({
      candidates,
      checked: inputs
        .filter((input) => input.checked)
        .map((input) => input.value),
    });
    narrowOptions({
      drawer,
      query:
        drawer.querySelector<HTMLInputElement>(".mdmark-filter-search")
          ?.value ?? "",
    });
    if (focused) {
      focusCandidate({ drawer, value: focused.value, before });
    }
  };
  /** 置き換えた行に、今の並べ替えと絞り込みを適用する */
  const arrangeRows = (): void => {
    if (isApp) {
      markEmpty(collectFilters());
      return;
    }
    for (const [column, drawer] of drawers) {
      redrawCandidates({ drawer, column });
    }
    const sorted = headCells.find((cell) => cell.hasAttribute("aria-sort"));
    if (sorted) {
      sortRows({
        column: columnOf(sorted),
        direction:
          sorted.getAttribute("aria-sort") === "ascending"
            ? "ascending"
            : "descending",
      });
    }
    const values = collectFilters();
    empty.hidden = filterRows(values) > 0 || values.length === 0;
  };
  /** 縦のスクロールの位置を、`resets` が真なら先頭（収めた表のみ）、`top` があればその位置にする */
  const writeTop = ({
    resets,
    top,
  }: {
    resets: boolean;
    top: number | undefined;
  }): void => {
    if (resets) {
      resetFillScroll(scroller);
    } else if (top !== undefined) {
      scroller.scrollTop = top;
    }
  };
  /** 本文の行と全体の件数だけを置き換える */
  const replaceRows = function* ({
    rowsHtml,
    totalRows: total,
    beforeMeasure,
    restoreFocus,
    resetScroll,
  }: Omit<ReplaceRowsOptions, "wrapper">): LayoutSteps<void> {
    yield "read";
    const { scrollLeft, scrollTop } = scroller;
    yield "write";
    const page = paging.current();
    if (isApp) {
      totalRows = total;
    }
    swapRows(rowsHtml);
    // 並べ替えと絞り込みは、差し替えたセルの値を参照する
    beforeMeasure?.();
    arrangeRows();
    paging.apply(page);
    updateSummary();
    yield* widthControls.remeasure();
    yield* refreshPinSteps();
    restoreFocus?.();
    yield "read";
    const moved = scroller.scrollLeft !== scrollLeft;
    const movedTop =
      isFillScroller(scroller) && scroller.scrollTop !== scrollTop;
    yield "write";
    if (moved) {
      scroller.scrollLeft = scrollLeft;
    }
    writeTop({
      resets: resetScroll || paging.current() !== page,
      top: movedTop ? scrollTop : undefined,
    });
    if (hasPager && paging.current() !== page) {
      notifyState();
    }
  };
  rowReplacers.set(wrapper, replaceRows);
};

/** 表 1 つを付け、取り除く関数を返却する。途中で例外が起きたら、付けた分を取り除いてから投げる */
const attachOrRollback = function* (
  args: Omit<Parameters<typeof attachTable>[0], "cleanups" | "finalCleanups">,
): LayoutSteps<() => void> {
  const cleanups: Array<() => void> = [];
  const finalCleanups: Array<() => void> = [];
  const detach = (): void => {
    for (const cleanup of [...cleanups, ...finalCleanups]) {
      cleanup();
    }
  };
  try {
    yield* attachTable({ ...args, cleanups, finalCleanups });
  } catch (error) {
    detach();
    throw error;
  }
  return detach;
};

/** 表の列の表示の切り替えを、文書の順の位置を添えて通知する関数。通知が例外を投げたらコンソールに出す（通知を指定しなければ `undefined`） */
const columnsNotifier = ({
  onColumnsChange,
  tableIndex,
}: {
  onColumnsChange: ((event: MdmarkColumnsChange) => void) | undefined;
  tableIndex: number;
}): ((hidden: string[]) => void) | undefined => {
  if (!onColumnsChange) {
    return undefined;
  }
  return (hidden) => {
    try {
      onColumnsChange({ tableIndex, hidden });
    } catch (error) {
      console.error(
        "[mdmark] 列の表示の通知が例外を投げました",
        "onColumnsChange",
        error,
      );
    }
  };
};

/** 列の幅を決める指定（省いた指定は既定にする） */
const widthOptionsOf = ({
  longColumnMin = DEFAULT_LONG_COLUMN_MIN_EM,
  columnMaxRatio = DEFAULT_COLUMN_MAX_RATIO,
}: {
  longColumnMin?: number | undefined;
  columnMaxRatio?: number | undefined;
}): { longColumnMin: number; columnMaxRatio: number } => ({
  longColumnMin,
  columnMaxRatio,
});

/** アプリが行を処理する表の全体の件数（ほかの表は `undefined`） */
const appTotalOf = ({
  rowProcessing,
  totalRows = 0,
}: {
  rowProcessing: MdmarkTableRowProcessing | undefined;
  totalRows: number | undefined;
}): number | undefined => (rowProcessing === "app" ? totalRows : undefined);

/** `attachTables` の処理を、レイアウトの書き込みと読み取りの工程に区切って返却する。各 `mdmark-table` の `data-features`・`data-filter`・`data-pin` を読み込み、見出しにボタンとドロワーを配置して、並べ替え・ピン止め・絞り込みを付ける。`onColumnsChange` を指定したときは列の表示を切り替えるたびに通知する。ボタン・ドロワー・受け取り・`ResizeObserver` を削除する関数を返却する */
export const attachTablesSteps = function* ({
  root,
  options = {},
}: {
  root: HTMLElement;
  options?: {
    /** 列の表示を切り替えたときに通知する */
    onColumnsChange?: ((event: MdmarkColumnsChange) => void) | undefined;
    /** ピン止めの動き（既定 `each`） */
    pinMode?: TablePinMode | undefined;
    /** `data-pin` が無いときに描いた直後に既定の列を留めるか（既定 `false`） */
    pinDefault?: boolean | undefined;
    /** 長文の列の最小の幅（em。既定 `DEFAULT_LONG_COLUMN_MIN_EM`） */
    longColumnMin?: number | undefined;
    /** 1 列の幅の上限を決める、表の見える幅に掛ける割合（既定 `DEFAULT_COLUMN_MAX_RATIO`） */
    columnMaxRatio?: number | undefined;
    /** 並べ替え・絞り込み・ページ分けの担当。`app` は操作で行を変えず、表の状態だけを変えて通知する（既定 `element`） */
    rowProcessing?: MdmarkTableRowProcessing | undefined;
    /** アプリが行を処理する表の、全てのページの行の数 */
    totalRows?: number | undefined;
    /** 階層の表に指定する部品の開閉の記録（省くと記録しない） */
    partStates?: PartStates | undefined;
    /** `data-narrow-hide` の表で幅を測る要素（省くと `root`） */
    narrowTarget?: HTMLElement | undefined;
    /** URL の `#ID` を追うか。`false` なら `#ID` の指す行へ移らない（既定 `true`） */
    followHash?: boolean | undefined;
    /** 利用者の操作で並べ替え・絞り込み・ピン止め・列の表示・列の並び・列の幅・今のページが変わった後に呼ぶ */
    onStateChange?: (() => void) | undefined;
    /** 文書のキーで保つ並べ替え・絞り込み・列の幅の記録（省くと記録しない） */
    sortFilterStates?: TableSortFilterStates | undefined;
  };
}): LayoutSteps<() => void> {
  const {
    onColumnsChange,
    pinMode = "each",
    rowProcessing,
    totalRows,
    partStates,
    followHash,
  } = options;
  // 付ける処理と、付けた後に戻す記録（表ごと）
  const attached: Array<{
    wrapper: HTMLElement;
    record: { current?: ReturnType<typeof sortFilterRecord> };
    steps: LayoutSteps<() => void>;
  }> = [];
  // 列の表示を付けた表の、削除したブロックの中を除いた文書の順の位置
  let columnsIndex = 0;
  for (const wrapper of ownedElements<HTMLElement>({
    root,
    selector: ".mdmark-table",
  })) {
    const table = wrapper.querySelector("table");
    if (!table) {
      continue;
    }
    const counted =
      (wrapper.dataset["features"] ?? "").split(/\s+/).includes("columns") &&
      wrapper.closest('.mdmark-diff-block[data-kind="del"]') === null;
    const tableIndex = columnsIndex;
    if (counted) {
      columnsIndex += 1;
    }
    // 列のキーは見出しのボタンを配置した後に読み込むため、記録は付けた後に作る
    // 見出しのボタンを配置する前に通知されたときは記録しない
    const record: { current?: ReturnType<typeof sortFilterRecord> } = {};
    attached.push({
      wrapper,
      record,
      steps: attachOrRollback({
        wrapper,
        table,
        options: {
          notifyColumns: counted
            ? columnsNotifier({ onColumnsChange, tableIndex })
            : undefined,
          pinMode,
          pinDefault: options.pinDefault === true,
          ...widthOptionsOf(options),
          appTotal: appTotalOf({ rowProcessing, totalRows }),
          partStates,
          followHash: followHash !== false,
          onStateChange: () => {
            options.onStateChange?.();
            record.current?.write();
          },
          narrowTarget: narrowTargetOf({
            narrowTarget: options.narrowTarget,
            root,
          }),
        },
      }),
    });
  }
  const detachers = yield* joinLayoutSteps(attached.map(({ steps }) => steps));
  for (const { wrapper, record } of attached) {
    record.current = restoredSortFilterRecord({
      root,
      wrapper,
      states: options.sortFilterStates,
    });
  }
  return () => {
    for (const detach of detachers) {
      detach();
    }
  };
};

/** `root` の中の全ての表に操作を付け、取り除く関数を返却する（`attachTablesSteps` を最後まで進める） */
export const attachTables = (
  args: Parameters<typeof attachTablesSteps>[0],
): (() => void) => {
  const [detach = () => {}] = runLayoutSteps([attachTablesSteps(args)]);
  return detach;
};

/** 表の操作の状態（列を列のキーで指す） */
export type TableState = {
  /** 並べ替えた列と向き */
  sort: { key: string; direction: "ascending" | "descending" } | undefined;
  /** 適用している絞り込み */
  filters: Array<{ key: string; value: Omit<FilterValue, "column"> }>;
  /** 隠している列 */
  hidden: string[];
  /** 今の列の順 */
  order: string[];
  /** つまみで変えた列の幅（px） */
  widths: Array<{ key: string; width: number }>;
  /** ピン止めのボタンが押された列 */
  pinned: string[];
  /** 今のページ（1 始まり）。ページの操作を持たない表は `1` */
  page: number;
};

/** 最下段の見出しのセル（今の並び） */
const keyedHeads = (wrapper: HTMLElement): HTMLTableCellElement[] => [
  ...wrapper.querySelectorAll<HTMLTableCellElement>("thead tr:last-child th"),
];

/** 見出しのセルの列のキー（`data-column-key` が無ければ、前後の空白を除いた見出しの列名） */
const keyOf = (head: HTMLTableCellElement | undefined): string =>
  head?.dataset["columnKey"] ??
  head?.querySelector(".mdmark-th-label")?.textContent.trim() ??
  "";

/** 最下段の見出しの、今の並びの位置にある列のキー（位置に見出しが無ければ空） */
export const columnKeyAt = ({
  wrapper,
  position,
}: {
  wrapper: HTMLElement;
  position: number;
}): string => keyOf(keyedHeads(wrapper)[position]);

/** 読者が変えた表の並べ替え・絞り込み・列の幅を、`partKey`（種類 `table`）の鍵で参照する記録 */
export type TableSortFilterStates = Map<
  string,
  {
    /** 並べ替えた列と向き */
    sort: TableState["sort"];
    /** 適用している絞り込み */
    filters: TableState["filters"];
    /** つまみで変えた列の、元の列の位置と幅（px） */
    widths: Array<{ column: number; width: number }>;
    /** 記録したときの元の列の順の列のキーの配列の `JSON.stringify` */
    marker: string;
  }
>;

/** つまみで幅を変えた列の、元の列の位置と幅（px） */
const resizedWidths = (
  wrapper: HTMLElement,
): Array<{ column: number; width: number }> =>
  keyedHeads(wrapper)
    .filter((head) => head.classList.contains("is-resized"))
    .map((head) => ({
      column: Number(head.dataset["col"]),
      width: head.offsetWidth,
    }));

/** 元の列の位置の見出しのセルへ、記録した列の幅を通知せずに戻す */
const restoreWidths = ({
  wrapper,
  widths,
}: {
  wrapper: HTMLElement;
  widths: Array<{ column: number; width: number }>;
}): void => {
  restoringTables.add(wrapper);
  try {
    for (const { column, width } of widths) {
      runLayoutSteps([
        restoreWidth({
          wrapper,
          head: keyedHeads(wrapper).find(
            (head) => head.dataset["col"] === String(column),
          ),
          width,
        }),
      ]);
    }
  } finally {
    restoringTables.delete(wrapper);
  }
};

/** 表 1 つの並べ替え・絞り込み・列の幅を記録から戻す関数と記録する関数。記録が無ければ `undefined`。列のキーが重なる表は、列の幅だけを記録して戻す */
const sortFilterRecord = ({
  root,
  wrapper,
  states,
}: {
  root: HTMLElement;
  wrapper: HTMLElement;
  states: TableSortFilterStates | undefined;
}): { restore: () => void; write: () => void } | undefined => {
  if (states === undefined || !wrapper.matches("div.mdmark-table")) {
    return undefined;
  }
  const keys = keysByOriginal(wrapper);
  const named = keys.filter(Boolean);
  const distinct = new Set(named).size === named.length;
  // 列の幅を決める前（表が見えていない間）で、まだ戻していない記録の列の幅
  let waiting: Array<{ column: number; width: number }> | undefined;
  const key = partKey({ root, part: wrapper, kind: "table" });
  const marker = JSON.stringify(keys);
  return {
    restore: () => {
      const recorded = states.get(key);
      if (recorded?.marker !== marker) {
        return;
      }
      if (distinct) {
        restoreTableState({
          wrapper,
          state: {
            ...captureTableState(wrapper),
            sort: recorded.sort,
            filters: recorded.filters,
          },
        });
      }
      if (recorded.widths.length === 0) {
        return;
      }
      waiting = recorded.widths;
      widthDecisions.get(wrapper)?.(() => {
        waiting = undefined;
        restoreWidths({ wrapper, widths: recorded.widths });
      });
    },
    write: () => {
      const { sort, filters } = distinct
        ? captureTableState(wrapper)
        : { sort: undefined, filters: [] };
      states.set(key, {
        sort,
        filters,
        widths: waiting ?? resizedWidths(wrapper),
        marker,
      });
    },
  };
};

/** 表 1 つの並べ替えと絞り込みの記録を作り、記録から戻して返却する */
const restoredSortFilterRecord = (
  options: Parameters<typeof sortFilterRecord>[0],
): ReturnType<typeof sortFilterRecord> => {
  const record = sortFilterRecord(options);
  record?.restore();
  return record;
};

/** 記載した順の列の位置ごとの列のキー（テーブル設定のパネルがあれば、その並びから引く） */
const keysByOriginal = (wrapper: HTMLElement): string[] => {
  const heads = keyedHeads(wrapper);
  const items = [
    ...wrapper.querySelectorAll<HTMLElement>(".mdmark-table-settings-item"),
  ];
  if (items.length !== heads.length) {
    return heads.map(keyOf);
  }
  const keys: string[] = [];
  for (const [position, item] of items.entries()) {
    keys[Number(item.dataset["column"])] = keyOf(heads[position]);
  }
  return keys;
};

/** ドロワーの入力欄の値 */
const inputValues = ({
  drawer,
  selector,
}: {
  drawer: HTMLElement;
  selector: string;
}): string[] =>
  [...drawer.querySelectorAll<HTMLInputElement>(selector)].map(
    (input) => input.value,
  );

/** ドロワーの絞り込みの方法のボタンで押している方（ボタンが無ければ `undefined`） */
const pressedMatch = (drawer: HTMLElement): "any" | "all" | undefined => {
  const match = drawer.querySelector<HTMLElement>(
    '.mdmark-filter-match [aria-pressed="true"]',
  )?.dataset["match"];
  return match === "any" || match === "all" ? match : undefined;
};

/** 文字か日付の絞り込みのドロワーの入力欄の値（空の入力も含める） */
const typedFilterValue = ({
  kind,
  drawer,
}: {
  kind: FilterKind;
  drawer: HTMLElement;
}): Omit<FilterValue, "column"> => {
  const inputs = [...drawer.querySelectorAll<HTMLInputElement>("input")];
  return kind === "text"
    ? { text: inputs[0]?.value.trim() ?? "" }
    : { from: inputs[0]?.value ?? "", to: inputs[1]?.value ?? "" };
};

/** 候補の絞り込みのドロワーで選んだ値と方法（選んでいなければ `undefined`） */
const selectDrawerValue = (
  drawer: HTMLElement,
): Omit<FilterValue, "column"> | undefined => {
  const values = inputValues({
    drawer,
    selector: "input[type=checkbox]:checked",
  });
  if (values.length === 0) {
    return undefined;
  }
  const match = pressedMatch(drawer);
  return match === undefined ? { values } : { values, match };
};

/** 絞り込みのドロワーに入れた値（絞り込んでいなければ `undefined`） */
const drawerValue = (
  drawer: HTMLElement,
): Omit<FilterValue, "column"> | undefined => {
  const kind = drawer.dataset["filterKind"];
  if (kind === "select") {
    return selectDrawerValue(drawer);
  }
  if (kind === "text") {
    const [text = ""] = inputValues({ drawer, selector: "input[type=text]" });
    return text === "" ? undefined : { text };
  }
  const [from = "", to = ""] = inputValues({
    drawer,
    selector: "input[type=date]",
  });
  return from || to ? { from, to } : undefined;
};

/** 並べ替えた列と向き */
const sortStateOf = (heads: HTMLTableCellElement[]): TableState["sort"] => {
  const sorted = heads.find((head) => head.hasAttribute("aria-sort"));
  const direction = sorted?.getAttribute("aria-sort");
  return direction === "ascending" || direction === "descending"
    ? { key: keyOf(sorted), direction }
    : undefined;
};

/** 表の今のページ（1 始まり）。ページの操作を持たない表は `1` */
export const currentPageOf = (wrapper: HTMLElement): number =>
  Number(
    ownElement({
      type: HTMLElement,
      wrapper,
      selector: ".mdmark-table-pager",
    })?.dataset["page"] ?? 1,
  );

/** `attachTables` を付けた表から、並べ替え・絞り込み・列の表示と順・列の幅・ピン止めを記録する */
export const captureTableState = (wrapper: HTMLElement): TableState => {
  const heads = keyedHeads(wrapper).filter((head) => keyOf(head) !== "");
  const original = keysByOriginal(wrapper);
  const filters = [
    ...wrapper.querySelectorAll<HTMLElement>(
      ".mdmark-filter-drawer[data-column]",
    ),
  ].flatMap((drawer) => {
    const key = original[Number(drawer.dataset["column"])];
    const value = drawerValue(drawer);
    return key && value ? [{ key, value }] : [];
  });
  const pressed = (head: HTMLTableCellElement): boolean =>
    head.querySelector(".mdmark-pin")?.getAttribute("aria-pressed") === "true";
  return {
    sort: sortStateOf(heads),
    filters,
    hidden: heads.filter((head) => head.hidden).map(keyOf),
    order: heads.map(keyOf),
    widths: heads
      .filter((head) => head.classList.contains("is-resized"))
      .map((head) => ({ key: keyOf(head), width: head.offsetWidth })),
    pinned: heads.filter(pressed).map(keyOf),
    page: currentPageOf(wrapper),
  };
};

/** キーを押す */
const pressKey = ({ target, key }: { target: Element; key: string }): void => {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
};

/** 列のキーの見出しのセル（今の並び） */
const headOfKey = ({
  wrapper,
  key,
}: {
  wrapper: HTMLElement;
  key: string;
}): HTMLTableCellElement | undefined =>
  keyedHeads(wrapper).find((head) => keyOf(head) === key);

/** 記載した順の列の位置のテーブル設定の項目の中の要素 */
const settingsControl = <T extends HTMLElement>({
  wrapper,
  target,
  type,
}: {
  wrapper: HTMLElement;
  target: { original: string[]; key: string; selector: string };
  /** 返却する要素の種類（`instanceof` で確認する。違う種類なら `null`） */
  type: abstract new () => T;
}): T | null => {
  const column = target.original.indexOf(target.key);
  const found =
    column < 0
      ? null
      : wrapper.querySelector(
          `.mdmark-table-settings-item[data-column="${String(column)}"] ${target.selector}`,
        );
  return found instanceof type ? found : null;
};

/** 列の今の位置 */
const positionOf = ({
  wrapper,
  key,
}: {
  wrapper: HTMLElement;
  key: string;
}): number => keyedHeads(wrapper).findIndex((head) => keyOf(head) === key);

/** 記録した列の順に、列の並べ替えのつまみの ↑ キーで並べ直す */
const restoreOrder = ({
  wrapper,
  state,
  original,
}: {
  wrapper: HTMLElement;
  state: TableState;
  original: string[];
}): void => {
  const wanted = state.order.filter((key) => original.includes(key));
  for (const [position, key] of wanted.entries()) {
    const grip = settingsControl({
      type: HTMLElement,
      wrapper,
      target: {
        original,
        key,
        selector: ".mdmark-table-settings-grip",
      },
    });
    let tries = original.length;
    while (grip && tries > 0 && positionOf({ wrapper, key }) > position) {
      pressKey({ target: grip, key: "ArrowUp" });
      tries -= 1;
    }
  }
};

/** 入力欄に値を入れて `input` を送る */
const fillInput = ({
  input,
  text,
}: {
  input: HTMLInputElement | undefined;
  text: string | undefined;
}): void => {
  if (input && text !== undefined) {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
};

/** 記録した絞り込みをドロワーの入力欄に入れて適用する */
const restoreFilter = ({
  drawer,
  value,
}: {
  drawer: HTMLElement;
  value: Omit<FilterValue, "column">;
}): void => {
  for (const input of drawer.querySelectorAll<HTMLInputElement>(
    "input[type=checkbox]",
  )) {
    if ((value.values ?? []).includes(input.value) !== input.checked) {
      input.click();
    }
  }
  fillInput({
    input:
      drawer.querySelector<HTMLInputElement>("input[type=text]") ?? undefined,
    text: value.text,
  });
  const [from, to] =
    drawer.querySelectorAll<HTMLInputElement>("input[type=date]");
  fillInput({ input: from, text: value.from });
  fillInput({ input: to, text: value.to });
  if (value.match !== undefined) {
    drawer
      .querySelector<HTMLButtonElement>(
        `.mdmark-filter-match [data-match="${value.match}"]`,
      )
      ?.click();
  }
};

/** 記録した列の幅にする（合わなければ、つまみの ←・→ キーと同じ幅ずつ近づける） */
const restoreWidth = function* ({
  wrapper,
  head,
  width,
}: {
  wrapper: HTMLElement;
  head: HTMLTableCellElement | undefined;
  width: number;
}): LayoutSteps<void> {
  const setWidth = widthSetters.get(wrapper);
  if (!setWidth || !head?.querySelector(".mdmark-col-resize")) {
    return;
  }
  const column = Number(head.dataset["col"]);
  yield "read";
  let current = head.offsetWidth;
  if (current !== width) {
    yield* setWidth({ column, width });
    yield "read";
    current = head.offsetWidth;
  }
  for (
    let tries = 200;
    tries > 0 && Math.abs(width - current) >= 8;
    tries -= 1
  ) {
    const before = current;
    yield* setWidth({
      column,
      width: before + Math.sign(width - before) * COLUMN_RESIZE_STEP_PX,
    });
    yield "read";
    current = head.offsetWidth;
    // 上限か最小幅に達した
    if (current === before) {
      break;
    }
  }
  yield "write";
};

/** 記録した向きになるまで並べ替えのボタンを押す */
const restoreSort = ({
  wrapper,
  sort,
}: {
  wrapper: HTMLElement;
  sort: TableState["sort"];
}): void => {
  const head = sort ? headOfKey({ wrapper, key: sort.key }) : undefined;
  const button = head?.querySelector<HTMLButtonElement>(".mdmark-sort");
  let tries = 3;
  while (
    head &&
    button &&
    tries > 0 &&
    head.getAttribute("aria-sort") !== sort?.direction
  ) {
    button.click();
    tries -= 1;
  }
};

/** 記録した隠す列を、テーブル設定の目のアイコンで隠す */
const restoreHidden = ({
  wrapper,
  state,
  original,
}: {
  wrapper: HTMLElement;
  state: TableState;
  original: string[];
}): void => {
  for (const key of state.hidden) {
    const eye = settingsControl({
      type: HTMLButtonElement,
      wrapper,
      target: {
        original,
        key,
        selector: ".mdmark-table-settings-eye",
      },
    });
    if (eye?.getAttribute("aria-pressed") === "false") {
      eye.click();
    }
  }
};

/** 記録したピン止めを、列のピン止めのボタンで留める */
const restorePins = ({
  wrapper,
  state,
}: {
  wrapper: HTMLElement;
  state: TableState;
}): void => {
  for (const key of state.pinned) {
    const pin = headOfKey({ wrapper, key })?.querySelector<HTMLButtonElement>(
      ".mdmark-pin",
    );
    if (pin?.getAttribute("aria-pressed") === "false") {
      pin.click();
    }
  }
};

/** 記録した絞り込みを、列ごとのドロワーに入れて適用する */
const restoreFilters = ({
  wrapper,
  state,
  original,
}: {
  wrapper: HTMLElement;
  state: TableState;
  original: string[];
}): void => {
  for (const { key, value } of state.filters) {
    const column = original.indexOf(key);
    const drawer =
      column < 0
        ? null
        : wrapper.querySelector<HTMLElement>(
            `.mdmark-filter-drawer[data-column="${String(column)}"]`,
          );
    if (drawer) {
      restoreFilter({ drawer, value });
    }
  }
};

/** `restoreTableState` の処理を、レイアウトの書き込みと読み取りの工程に区切って返却する。`attachTables` を付けた直後の表に、記録した状態のうち今の表にある列の状態を、利用者の操作と同じ処理で適用する */
export const restoreTableStateSteps = function* ({
  wrapper,
  state,
}: {
  wrapper: HTMLElement;
  state: TableState;
}): LayoutSteps<void> {
  restoringTables.add(wrapper);
  restoreQueues.set(wrapper, []);
  try {
    yield* applyTableState({ wrapper, state });
  } finally {
    restoringTables.delete(wrapper);
    restoreQueues.delete(wrapper);
  }
  pageControls.get(wrapper)?.notifyClamped(state.page);
};

/** `attachTables` を付けた直後の表に、記録した状態を適用する（`restoreTableStateSteps` を最後まで進める） */
export const restoreTableState = (args: {
  wrapper: HTMLElement;
  state: TableState;
}): void => {
  runLayoutSteps([restoreTableStateSteps(args)]);
};

/** ためた計測の処理を、ためた順に進める */
const drainQueue = function* (wrapper: HTMLElement): LayoutSteps<void> {
  const queue = restoreQueues.get(wrapper) ?? [];
  for (let steps = queue.shift(); steps; steps = queue.shift()) {
    yield* steps;
  }
};

/** 記録した状態を、利用者の操作と同じ処理で適用する */
const applyTableState = function* ({
  wrapper,
  state,
}: {
  wrapper: HTMLElement;
  state: TableState;
}): LayoutSteps<void> {
  const original = keysByOriginal(wrapper);
  restoreOrder({ wrapper, state, original });
  yield* drainQueue(wrapper);
  restoreHidden({ wrapper, state, original });
  yield* drainQueue(wrapper);
  for (const { key, width } of state.widths) {
    yield* restoreWidth({ wrapper, head: headOfKey({ wrapper, key }), width });
  }
  restorePins({ wrapper, state });
  yield* drainQueue(wrapper);
  restoreFilters({ wrapper, state, original });
  yield* drainQueue(wrapper);
  restoreSort({ wrapper, sort: state.sort });
  yield* drainQueue(wrapper);
  pageControls.get(wrapper)?.setPage(state.page);
};

/** 行が今のページの外にあるとき、その行のページへ移って `onStateChange` を 1 回呼ぶ。移った後に行が表示されているかを返却する（絞り込みで隠れた行はページを変えず `false`） */
export const revealTableRow = ({
  wrapper,
  row,
}: {
  wrapper: HTMLElement;
  row: HTMLTableRowElement;
}): boolean => {
  if (row.hidden) {
    return false;
  }
  if (!row.classList.contains(PAGE_HIDDEN_CLASS)) {
    return true;
  }
  return pageControls.get(wrapper)?.revealRow(row) ?? false;
};

/** 狭い幅で隠す列を、通知を待たずに今の幅で判定して適用する。工程に区切った処理で、狭い幅で隠す列を持たない表と、操作を付けていない表では何もしない */
export const hideNarrowColumnsSteps = function* (
  wrapper: HTMLElement,
): LayoutSteps<void> {
  const hide = narrowHiders.get(wrapper);
  if (hide) {
    yield* hide();
  }
};

/** `replaceTableRows` の引数 */
type ReplaceRowsOptions = {
  /** `attachTables` を付けた `div.mdmark-table` */
  wrapper: HTMLElement;
  /** `renderTable` の本文の行と同じ構造の `tr` の HTML */
  rowsHtml: string;
  /** 全てのページの行の数（アプリが行を処理する表のみ参照する） */
  totalRows: number;
  /** 行を入れた後・並べ替えの前に呼ぶ（セルの中身を差し替える） */
  beforeMeasure?: (() => void) | undefined;
  /** 列の幅を決めた後に呼ぶ（本文のフォーカスを戻す） */
  restoreFocus?: (() => void) | undefined;
  /** 要素の高さに収めた表の、縦のスクロールの位置を先頭へ戻すか（既定 `false`） */
  resetScroll?: boolean | undefined;
};

/** 表を包む横にスクロールする要素へ、スクロールせずにフォーカスを移す（`tabindex` が無ければ `-1` を付ける） */
export const focusTableScroller = (scroller: HTMLElement): void => {
  if (!scroller.hasAttribute("tabindex")) {
    scroller.tabIndex = -1;
  }
  scroller.focus({ preventScroll: true });
};

/** `<mdmark-table>` の表の本文の行だけを置き換え、開いているドロワー・メニュー・入力欄・並べ替え・絞り込み・横のスクロールの位置を保つ。工程に区切った処理で、戻り値は置き換えたか（操作を付けていない表では `false`） */
export const replaceTableRows = function* ({
  wrapper,
  ...options
}: ReplaceRowsOptions): LayoutSteps<boolean> {
  const replace = rowReplacers.get(wrapper);
  if (replace) {
    yield* replace(options);
  }
  return replace !== undefined;
};
