import {
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { removeHiddenText } from "../shared/text.interact.ts";
import { columnHeadsOf, readColumnList } from "./table.interact.ts";
import { hasLongWord, printStackRules } from "./table-print.logic.ts";
import { LINE_BREAK_SELECTOR } from "./table-width.interact.ts";

/** 印刷に必要な幅を持つ表の属性 */
const PRINT_WIDTH_ATTRIBUTE = "data-print-width";

/** 印刷に必要な幅を、表を包む要素に入れる変数 */
const PRINT_WIDTH_VARIABLE = "--mdmark-print-width";

/** 印刷に必要な幅を測る間、表を包む要素に付ける class */
const MEASURING_CLASS = "is-print-measuring";

/** 印刷に必要な幅を持つ表を包む要素の class */
const CONTAINER_CLASS = "is-print-container";

/** 印刷で折り返す列のセルの class */
const BREAK_CLASS = "is-print-break";

/** 「列名: 値」の並びで行の幅いっぱいに広げる、長文の列のセルの class */
const LONG_CLASS = "is-print-long";

/** 結合で隠し、「列名: 値」の並びで出すセルの class */
const MERGED_CLASS = "is-print-merged";

/** 列と 1 対 1 でない行（行の詳細・一致する行が無いときの通知） */
const IRREGULAR_ROW_SELECTOR = ".mdmark-row-detail, .mdmark-table-empty";

/** セルの中で単語を区切る要素（行を分ける要素と、値の配列のチップ） */
const WORD_BREAK_SELECTOR = `${LINE_BREAK_SELECTOR}, .mdmark-cell-chip`;

/** 印刷の間に付けたものを取り除く関数 */
type Cleanup = () => void;

/** コンテナクエリ・`contain-intrinsic-inline-size`・`adoptedStyleSheets` の全てに対応するブラウザかを返却する */
export const supportsPrintStack = (): boolean =>
  CSS.supports("container-type", "inline-size") &&
  CSS.supports("contain-intrinsic-inline-size", "1px") &&
  typeof CSSStyleSheet === "function" &&
  "adoptedStyleSheets" in document;

/** 列とセルが 1 対 1 の本文と集計の行 */
const regularRows = ({
  rows,
  columnCount,
}: {
  rows: Iterable<HTMLTableRowElement>;
  columnCount: number;
}): HTMLTableRowElement[] =>
  [...rows].filter(
    (row) =>
      row.cells.length === columnCount && !row.matches(IRREGULAR_ROW_SELECTOR),
  );

/** 長文の列（元の列の位置） */
const longColumnsOf = (wrapper: HTMLElement): Set<number> =>
  new Set(readColumnList(wrapper.dataset["long"]));

/** セルの元の列の位置（列を並べ替えていなければ今の並びの位置） */
const sourceColumn = ({
  cell,
  index,
}: {
  cell: HTMLTableCellElement;
  index: number;
}): number => Number(cell.dataset["col"] ?? index);

/** 途中で折り返せない長い単語か、印刷で後ろに URL を併記するリンクを持つセルか */
const needsBreak = (cell: HTMLTableCellElement): boolean => {
  if (cell.querySelector('a[href^="http"]')) {
    return true;
  }
  const copy = cell.cloneNode(true) as HTMLTableCellElement;
  removeHiddenText(copy);
  // 改行とチップで区切った単語をつなげて数えないよう、区切りの後ろに空白を入れる
  for (const separator of copy.querySelectorAll(WORD_BREAK_SELECTOR)) {
    separator.after(" ");
  }
  return hasLongWord(copy.textContent);
};

/** 印刷で折り返す列（長文の列と、長い単語かリンクを持つ列）の今の並びの位置を返却する */
export const printBreakColumns = ({
  table,
  wrapper,
  columnCount,
}: {
  /** 表 */
  table: HTMLTableElement;
  /** 表の囲み（`div.mdmark-table`） */
  wrapper: HTMLElement;
  /** 列の数 */
  columnCount: number;
}): Set<number> => {
  const long = longColumnsOf(wrapper);
  const columns = new Set<number>();
  for (const [index, cell] of columnHeadsOf(table).entries()) {
    if (long.has(sourceColumn({ cell, index }))) {
      columns.add(index);
    }
  }
  const bodyRows = [...table.tBodies].flatMap((body) => [...body.rows]);
  for (const row of regularRows({ rows: bodyRows, columnCount })) {
    for (const [index, cell] of [...row.cells].entries()) {
      if (!columns.has(index) && needsBreak(cell)) {
        columns.add(index);
      }
    }
  }
  return columns;
};

/** 表を印刷と同じ条件にして、表の組みに必要な幅（px。端数は切り上げる）を測る処理を返却する。折り返す列の class は先に付けておく */
export const measurePrintWidth = function* (
  table: HTMLTableElement,
): LayoutSteps<number> {
  const scroller = table.parentElement;
  scroller?.classList.add(MEASURING_CLASS);
  yield "read";
  const width = Math.ceil(table.getBoundingClientRect().width);
  yield "write";
  scroller?.classList.remove(MEASURING_CLASS);
  return width;
};

/** `printStackRules` の規則をルートの `adoptedStyleSheets` の末尾に加え、取り除く関数を返却する */
export const addPrintStackRules = ({
  root,
  widths,
}: {
  /** 表の属するルート */
  root: Document | ShadowRoot;
  /** 表ごとの必要な幅（px） */
  widths: number[];
}): Cleanup => {
  // 別の document で作った `CSSStyleSheet` は加えられないため、ルートの document のものを使用する
  const view = (root instanceof Document ? root : root.ownerDocument)
    .defaultView;
  if (!view || typeof CSSStyleSheet === "undefined") {
    return () => undefined;
  }
  const sheet = new view.CSSStyleSheet();
  sheet.replaceSync(printStackRules(widths));
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  return () => {
    root.adoptedStyleSheets = root.adoptedStyleSheets.filter(
      (item) => item !== sheet,
    );
  };
};

/** class を付け、付けた要素から取り除く関数を返却する */
const markCells = ({
  cells,
  name,
}: {
  cells: HTMLTableCellElement[];
  name: string;
}): Cleanup => {
  for (const cell of cells) {
    cell.classList.add(name);
  }
  return () => {
    for (const cell of cells) {
      cell.classList.remove(name);
      if (cell.classList.length === 0) {
        cell.removeAttribute("class");
      }
    }
  };
};

/** 印刷の対象の表と、列ごとの見出しのセル */
type PrintTarget = {
  table: HTMLTableElement;
  scroller: HTMLElement;
  wrapper: HTMLElement;
  heads: HTMLTableCellElement[];
};

/** 要素の中の、配置があり、まだ測っていない表を返却する */
const printTargets = (root: HTMLElement): PrintTarget[] =>
  [
    ...root.querySelectorAll<HTMLTableElement>(".mdmark-table-scroll > table"),
  ].flatMap((table) => {
    const scroller = table.parentElement;
    const wrapper = table.closest<HTMLElement>(".mdmark-table");
    return scroller &&
      wrapper &&
      table.getClientRects().length > 0 &&
      !table.hasAttribute(PRINT_WIDTH_ATTRIBUTE)
      ? [{ table, scroller, wrapper, heads: columnHeadsOf(table) }]
      : [];
  });

/** 折り返す列・長文の列・結合で隠したセルに class を付け、取り除く関数を返却する */
const markColumns = ({ table, wrapper, heads }: PrintTarget): Cleanup => {
  const columnCount = heads.length;
  const breaks = printBreakColumns({ table, wrapper, columnCount });
  const long = longColumnsOf(wrapper);
  const rows = regularRows({
    rows: [...table.tBodies, table.tFoot].flatMap((part) => [
      ...(part?.rows ?? []),
    ]),
    columnCount,
  });
  /** 列の位置が条件に合うセル。見出しのセルを含む */
  const cellsOf = (
    matches: (place: { cell: HTMLTableCellElement; index: number }) => boolean,
  ): HTMLTableCellElement[] =>
    [heads, ...rows.map((row) => [...row.cells])].flatMap((cells) =>
      cells.filter((...[cell, index]) => matches({ cell, index })),
    );
  /** 表示している列か */
  const isShown = (index: number): boolean => {
    const head = heads[index];
    return (
      head !== undefined &&
      !head.hidden &&
      !head.classList.contains("is-narrow-hidden")
    );
  };
  const cleanups = [
    markCells({
      cells: cellsOf(({ index }) => breaks.has(index)),
      name: BREAK_CLASS,
    }),
    markCells({
      cells: cellsOf((place) => long.has(sourceColumn(place))),
      name: LONG_CLASS,
    }),
    markCells({
      cells: cellsOf(({ cell, index }) => cell.hidden && isShown(index)),
      name: MERGED_CLASS,
    }),
  ];
  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
};

/** 表に必要な幅を付け、取り除く関数を返却する */
const applyPrintWidth = ({
  target: { table, scroller },
  width,
}: {
  target: PrintTarget;
  width: number;
}): Cleanup => {
  const hadStyle = scroller.hasAttribute("style");
  table.setAttribute(PRINT_WIDTH_ATTRIBUTE, String(width));
  scroller.classList.add(CONTAINER_CLASS);
  scroller.style.setProperty(PRINT_WIDTH_VARIABLE, `${String(width)}px`);
  return () => {
    table.removeAttribute(PRINT_WIDTH_ATTRIBUTE);
    scroller.classList.remove(CONTAINER_CLASS);
    scroller.style.removeProperty(PRINT_WIDTH_VARIABLE);
    // 元の属性の有無まで戻す。Chromium は、値を読み込む前に取り除くと空の属性を残す
    if (!hadStyle && scroller.getAttribute("style") === "") {
      scroller.removeAttribute("style");
    }
  };
};

/** 要素の中の表を測り、印刷の属性・class・規則を付け、全て取り除く関数を返却する */
const preparePrint = (root: HTMLElement): Cleanup => {
  const targets = printTargets(root);
  const cleanups = targets.map(markColumns);
  const widths = runLayoutSteps(
    targets.map(({ table }) => measurePrintWidth(table)),
  );
  const widthsOf = new Map<Document | ShadowRoot, number[]>();
  for (const [index, target] of targets.entries()) {
    const width = widths[index] ?? 0;
    cleanups.push(applyPrintWidth({ target, width }));
    const owner = target.table.getRootNode();
    if (owner instanceof Document || owner instanceof ShadowRoot) {
      widthsOf.set(owner, [...(widthsOf.get(owner) ?? []), width]);
    }
  }
  for (const [owner, ownerWidths] of widthsOf) {
    cleanups.push(addPrintStackRules({ root: owner, widths: ownerWidths }));
  }
  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
};

/** 印刷の前に要素の中の表を測って紙の幅に収める属性と規則を付け、印刷の後に取り除く受け取りを `window` に付け、削除する関数を返却する。受け取りは登録した順に呼ばれるため、閉じた範囲を開く受け取りと表を描き直す受け取りより後に付ける */
export const attachTablePrint = (root: HTMLElement): (() => void) => {
  let cleanup: Cleanup | undefined;
  /** 付けたものを取り除く */
  const clear = (): void => {
    cleanup?.();
    cleanup = undefined;
  };
  /** 印刷の前: 表を測って付ける。前の印刷の後のイベントが届いていなければ、先に取り除く */
  const onBeforePrint = (): void => {
    clear();
    if (supportsPrintStack()) {
      cleanup = preparePrint(root);
    }
  };
  window.addEventListener("beforeprint", onBeforePrint);
  window.addEventListener("afterprint", clear);
  return () => {
    window.removeEventListener("beforeprint", onBeforePrint);
    window.removeEventListener("afterprint", clear);
    clear();
  };
};
