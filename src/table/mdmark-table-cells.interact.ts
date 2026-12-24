import { focusTableScroller } from "./table.interact.ts";

/** キーの移動先を決める値 */
type CellKey = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey"
>;

/** 行を押せない表の編集できるセル（隠れたセルを含む） */
const editableCellsOf = (wrapper: HTMLElement): HTMLTableCellElement[] => [
  ...wrapper.querySelectorAll<HTMLTableCellElement>(
    "tbody tr[data-key]:not(.mdmark-row-pressable) > .mdmark-cell-editable",
  ),
];

/** 行を押せない表で表示している編集できるセルを、文書の順に返却する（行を押せる表では空） */
export const focusableCellsOf = (
  wrapper: HTMLElement,
): HTMLTableCellElement[] =>
  editableCellsOf(wrapper).filter(
    (cell) =>
      !cell.hidden &&
      !cell.classList.contains("is-narrow-hidden") &&
      !cell.closest("tr:is([hidden], .is-page-hidden)"),
  );

/** 行を押せない表の編集できるセルのうち、`target` のみを `tabindex="0"` にする（ほかは `-1`） */
export const setFocusCell = ({
  wrapper,
  target,
}: {
  wrapper: HTMLElement;
  target: HTMLTableCellElement;
}): void => {
  for (const cell of editableCellsOf(wrapper)) {
    cell.tabIndex = cell === target ? 0 : -1;
  }
};

/** 表を包む横にスクロールする要素 */
const scrollerOf = (wrapper: HTMLElement): HTMLElement | null =>
  wrapper.querySelector<HTMLElement>(".mdmark-table-scroll");

/** 表のスクロールする要素へフォーカスを移す */
const focusScroller = (wrapper: HTMLElement): void => {
  const scroller = scrollerOf(wrapper);
  if (scroller) {
    focusTableScroller(scroller);
  }
};

/** `tabindex="0"` のセルが表示されていなければ、表示している最初の編集できるセルへ替え、隠れたセルがフォーカスを持っていればフォーカスも移す */
export const keepFocusCell = (wrapper: HTMLElement): void => {
  const shown = focusableCellsOf(wrapper);
  if (shown.some((cell) => cell.tabIndex === 0)) {
    return;
  }
  const cells = editableCellsOf(wrapper);
  const hadFocus = cells.some((cell) => cell.contains(document.activeElement));
  const first = shown[0];
  if (first && hadFocus) {
    focusTableCell({ wrapper, cell: first });
  } else if (first) {
    setFocusCell({ wrapper, target: first });
  } else {
    for (const cell of cells) {
      cell.tabIndex = -1;
    }
    if (hadFocus) {
      focusScroller(wrapper);
    }
  }
};

/** 2 つのセルが同じ行にあるか */
const isSameRow = (
  ...[one, other]: [HTMLTableCellElement, HTMLTableCellElement]
): boolean => one.parentElement === other.parentElement;

/** 2 つのセルが同じ列にあるか */
const isSameColumn = (
  ...[one, other]: [HTMLTableCellElement, HTMLTableCellElement]
): boolean => one.cellIndex === other.cellIndex;

/** 矢印のキーごとの、移る向き（同じ列か同じ行で、文書の順にいくつ先のセルへ移るか） */
const ARROW_MOVES = new Map([
  ["ArrowUp", { isInLine: isSameColumn, step: -1 }],
  ["ArrowDown", { isInLine: isSameColumn, step: 1 }],
  ["ArrowLeft", { isInLine: isSameRow, step: -1 }],
  ["ArrowRight", { isInLine: isSameRow, step: 1 }],
]);

/** Home・End のキーごとの、並びの中の移動先の位置（末尾は `-1`） */
const EDGE_MOVES = new Map([
  ["Home", 0],
  ["End", -1],
]);

/** 移動のキーに対応する移動先のセルを返却する。移動のキーでなければ `undefined`、移動先が無ければ今のセルを返却する */
export const cellAfterKey = ({
  wrapper,
  cell,
  event,
}: {
  wrapper: HTMLElement;
  cell: HTMLTableCellElement;
  event: CellKey;
}): HTMLTableCellElement | undefined => {
  if (event.altKey || event.metaKey || event.shiftKey) {
    return undefined;
  }
  const cells = focusableCellsOf(wrapper);
  const edge = EDGE_MOVES.get(event.key);
  if (edge !== undefined) {
    const range = cells.filter(
      (other) => event.ctrlKey || isSameRow(other, cell),
    );
    return range.at(edge) ?? cell;
  }
  const move = ARROW_MOVES.get(event.key);
  if (!move || event.ctrlKey) {
    return undefined;
  }
  const line = cells.filter((other) => move.isInLine(other, cell));
  return line[line.indexOf(cell) + move.step] ?? cell;
};

/** 見出し行の高さを、行とセルのスクロールの余白を決める CSS 変数に入れる */
const setHeadHeight = (wrapper: HTMLElement): void => {
  const height =
    wrapper.querySelector("thead")?.getBoundingClientRect().height ?? 0;
  wrapper.style.setProperty(
    "--mdmark-table-head-height",
    `${String(height)}px`,
  );
};

/** 行を押せない表のセルの全体が、留めた見出し行とピン止めの列に隠れずに見える位置までスクロールする */
export const revealCell = ({
  wrapper,
  cell,
}: {
  wrapper: HTMLElement;
  cell: HTMLTableCellElement;
}): void => {
  setHeadHeight(wrapper);
  cell.scrollIntoView({ block: "nearest", inline: "nearest" });
  const scroller = scrollerOf(wrapper);
  if (!scroller || cell.classList.contains("is-pinned-col")) {
    return;
  }
  const pinnedRights = [
    ...(cell.parentElement?.querySelectorAll<HTMLTableCellElement>(
      ":scope > .is-pinned-col:not([hidden], .is-narrow-hidden)",
    ) ?? []),
  ].map((pinned) => pinned.getBoundingClientRect().right);
  const covered = Math.max(...pinnedRights) - cell.getBoundingClientRect().left;
  if (covered > 0) {
    scroller.scrollLeft -= covered;
  }
};

/** セルを `tabindex="0"` にしてフォーカスを移し、留めた見出し行とピン止めの列に隠れない位置に出す */
export const focusTableCell = ({
  wrapper,
  cell,
}: {
  wrapper: HTMLElement;
  cell: HTMLTableCellElement;
}): void => {
  setFocusCell({ wrapper, target: cell });
  cell.focus({ preventScroll: true });
  revealCell({ wrapper, cell });
};

/** 行を押せない表の行を、フォーカスを移さずに画面に出し、その行か最も近い行（後、前の順）の編集できるセルを `tabindex="0"` にする */
export const showTableRow = ({
  wrapper,
  row,
}: {
  wrapper: HTMLElement;
  row: HTMLTableRowElement;
}): void => {
  const cells = focusableCellsOf(wrapper);
  const target =
    cells.find(
      (cell) =>
        (row.compareDocumentPosition(cell) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
        0,
    ) ?? cells.at(-1);
  if (target) {
    setFocusCell({ wrapper, target });
  }
  setHeadHeight(wrapper);
  row.scrollIntoView({ block: "nearest", inline: "nearest" });
};

/** セルの行のキーと列のキー */
const cellKeysOf = ({
  wrapper,
  cell,
}: {
  wrapper: HTMLElement;
  cell: HTMLTableCellElement;
}): { row: string | undefined; column: string | undefined } => ({
  row: cell.closest("tr")?.dataset["key"],
  column: wrapper.querySelectorAll<HTMLElement>("thead tr:last-child th")[
    cell.cellIndex
  ]?.dataset["columnKey"],
});

/** 行を押せない表の本文がフォーカスを持つ場合に、行を置き換えた後に同じ行と列のセルへフォーカスを戻す関数を返却する */
export const captureCellFocus = (
  wrapper: HTMLElement,
): (() => void) | undefined => {
  const focused = document.activeElement?.closest<HTMLTableCellElement>(
    "tbody tr[data-key]:not(.mdmark-row-pressable) > :is(td, th)",
  );
  if (!focused || !wrapper.contains(focused)) {
    return undefined;
  }
  const before = cellKeysOf({ wrapper, cell: focused });
  return () => {
    const cells = focusableCellsOf(wrapper);
    const target =
      cells.find((cell) => {
        const keys = cellKeysOf({ wrapper, cell });
        return keys.row === before.row && keys.column === before.column;
      }) ?? cells[0];
    if (target) {
      setFocusCell({ wrapper, target });
      target.focus({ preventScroll: true });
    } else {
      focusScroller(wrapper);
    }
  };
};
