import {
  focusTargetIn,
  isPressable,
  keyedRows,
  setFocusRow,
  shownRows,
} from "./mdmark-table.interact.ts";
import {
  focusableCellsOf,
  setFocusCell,
} from "./mdmark-table-cells.interact.ts";
import {
  type FocusItem,
  matchingItemIndex,
  nearestKeys,
} from "./mdmark-table-focus.logic.ts";
import { columnKeyAt, focusTableScroller } from "./table.interact.ts";

/** 表の中でフォーカスを持つ要素の場所 */
export type TableFocusPlace =
  /** 行を押せる表の行 */
  | { kind: "row"; row: string }
  /** 行を押せない表の編集できるセル */
  | { kind: "cell"; row: string; column: string }
  /** 本文のセルの中の要素 */
  | {
      kind: "content";
      row: string;
      column: string;
      element: HTMLElement;
      /** セルの中のフォーカスできる要素の並び */
      items: FocusItem[];
      /** `items` のうち `element` の位置 */
      index: number;
    }
  /** 本文の外の要素 */
  | {
      kind: "control";
      element: HTMLElement;
      /** 描き直された後に、同じ役割の要素か、閉じたものを開くボタンを探すセレクター */
      selector: string;
      /** 見出しと絞り込みのドロワーの要素の、列のキー */
      column?: string | undefined;
    };

/** 行の代入と描き直しの前に記録する、行の並び・Tab の対象・フォーカスの場所 */
export type TableFocusRecord = {
  /** 絞り込みで隠れていない行のキーの、今の表示の順（今のページの外の行を含む） */
  order: string[];
  /** `tabindex="0"` の行か、編集できるセルの行と列のキー */
  stop: { row: string; column?: string } | undefined;
  /** フォーカスの場所（表の中の要素がフォーカスを持たなければ `undefined`） */
  place: TableFocusPlace | undefined;
};

/** フォーカスできる要素の候補 */
const FOCUSABLE =
  "a[href], button, input, select, textarea, summary, [contenteditable], [tabindex]";

/** 本文のセル */
const BODY_CELL = "tbody tr[data-key] > :is(td, th)";

/** 表のスクロールする要素 */
const SCROLLER = ".mdmark-table-scroll";

/** 見出しの中の要素 */
const HEAD_CONTROLS = [
  ".mdmark-sort",
  ".mdmark-filter",
  ".mdmark-pin",
  ".mdmark-col-resize",
];

/** 描き直しで閉じるものと、それを開くボタン */
const OPENERS = [
  {
    area: ".mdmark-table-menu, .mdmark-table-menu-panel, .mdmark-table-settings, .mdmark-copy-panel",
    selector: "button.mdmark-table-menu",
  },
  {
    area: ".mdmark-table-add, .mdmark-table-add-input",
    selector: ".mdmark-table-add-button",
  },
  { area: "table", selector: "table" },
];

/** セルの行のキーと列のキー */
const cellKeysOf = ({
  wrapper,
  cell,
}: {
  wrapper: HTMLElement;
  cell: HTMLTableCellElement;
}): { row: string; column: string } => ({
  row: cell.closest("tr")?.dataset["key"] ?? "",
  column: columnKeyAt({ wrapper, position: cell.cellIndex }),
});

/** 要素の中の文字と画像の代替の文字 */
const innerTextOf = (node: Node): string => {
  if (node instanceof HTMLImageElement) {
    return node.alt;
  }
  return node instanceof Text
    ? node.data
    : [...node.childNodes].map(innerTextOf).join("");
};

/** 要素の読み上げ用の名前（無ければ空の文字） */
const nameOf = (element: HTMLElement): string => {
  const labels = (element.getAttribute("aria-labelledby") ?? "")
    .split(/\s+/)
    .flatMap((id) => document.getElementById(id) ?? []);
  return (
    [
      labels.map(innerTextOf).join(" "),
      element.getAttribute("aria-label") ?? "",
      innerTextOf(element),
      element.title,
    ]
      .map((name) => name.trim())
      .find((name) => name !== "") ?? ""
  );
};

/** Tab キーで移れる要素か（編集できる要素の `tabIndex` は、属性が無ければ負になるブラウザがある） */
const isTabbable = (element: HTMLElement): boolean =>
  !element.matches(":disabled") &&
  (element.tabIndex >= 0 ||
    (element.isContentEditable && !element.hasAttribute("tabindex")));

/** セルの中のフォーカスできる要素 */
const contentsOf = (cell: HTMLElement): HTMLElement[] =>
  [...cell.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isTabbable);

/** 要素のタグ名と名前 */
const itemOf = (element: HTMLElement): FocusItem => ({
  tag: element.localName,
  name: nameOf(element),
});

/** 見出しのセルの列のキー */
const headKeyOf = (element: Element | null): string | undefined =>
  element?.closest<HTMLElement>("th")?.dataset["columnKey"];

/** 本文の外の要素の、描き直された後に探すセレクターと列のキー */
const controlOf = ({
  wrapper,
  element,
}: {
  wrapper: HTMLElement;
  element: HTMLElement;
}): { selector: string; column?: string | undefined } => {
  const drawer = element.closest(".mdmark-filter-drawer");
  if (drawer) {
    const button = wrapper.querySelector(`[aria-controls="${drawer.id}"]`);
    return { selector: ".mdmark-filter", column: headKeyOf(button) };
  }
  const head = HEAD_CONTROLS.find((selector) =>
    element.closest(`thead ${selector}`),
  );
  if (head !== undefined) {
    return { selector: head, column: headKeyOf(element) };
  }
  const pager = element.closest<HTMLElement>(".mdmark-table-pager-button");
  if (pager) {
    return {
      selector: `.mdmark-table-pager-button[data-action="${pager.dataset["action"] ?? ""}"]`,
    };
  }
  return {
    selector:
      OPENERS.find(({ area }) => element.closest(area))?.selector ?? SCROLLER,
  };
};

/** 表の中の要素の場所 */
const placeOf = ({
  wrapper,
  element,
}: {
  wrapper: HTMLElement;
  element: HTMLElement;
}): TableFocusPlace => {
  const key = element.dataset["key"];
  if (
    element instanceof HTMLTableRowElement &&
    isPressable(element) &&
    key !== undefined
  ) {
    return { kind: "row", row: key };
  }
  const cell = element.closest<HTMLTableCellElement>(BODY_CELL);
  if (!cell) {
    return {
      kind: "control",
      element,
      ...controlOf({ wrapper, element }),
    };
  }
  const keys = cellKeysOf({ wrapper, cell });
  if (element === cell) {
    return { kind: "cell", ...keys };
  }
  const contents = contentsOf(cell);
  return {
    kind: "content",
    ...keys,
    element,
    items: contents.map(itemOf),
    index: contents.indexOf(element),
  };
};

/** `tabindex="0"` の押せる行か、編集できるセルの行と列のキー */
const stopOf = (wrapper: HTMLElement): TableFocusRecord["stop"] => {
  const row = keyedRows(wrapper).find(
    (candidate) => isPressable(candidate) && candidate.tabIndex === 0,
  );
  if (row) {
    return { row: row.dataset["key"] ?? "" };
  }
  const cell = focusableCellsOf(wrapper).find(
    (candidate) => candidate.tabIndex === 0,
  );
  return cell && cellKeysOf({ wrapper, cell });
};

/** 表の行の並びと Tab の対象と、フォーカスを持つ要素の場所を記録する（編集中のセルは、呼ぶ前に取り消す） */
export const captureTableFocus = (wrapper: HTMLElement): TableFocusRecord => {
  const element = focusTargetIn(wrapper);
  return {
    order: keyedRows(wrapper)
      .filter((row) => !row.hidden)
      .map((row) => row.dataset["key"] ?? ""),
    stop: stopOf(wrapper),
    place: element && placeOf({ wrapper, element }),
  };
};

/** 行の、列のキーのセル */
const cellIn = ({
  wrapper,
  row,
  column,
}: {
  wrapper: HTMLElement;
  row: HTMLTableRowElement;
  column: string;
}): HTMLTableCellElement | undefined =>
  [...row.cells].find(
    (cell) => cellKeysOf({ wrapper, cell }).column === column,
  );

/** 表示している編集できるセルを、行ごとにまとめる */
const focusableCellsByRow = (
  wrapper: HTMLElement,
): Map<Element | null, HTMLTableCellElement[]> => {
  const byRow = new Map<Element | null, HTMLTableCellElement[]>();
  for (const cell of focusableCellsOf(wrapper)) {
    const cells = byRow.get(cell.parentElement);
    if (cells) {
      cells.push(cell);
    } else {
      byRow.set(cell.parentElement, [cell]);
    }
  }
  return byRow;
};

/** 1 行の編集できるセルのうち、同じ列のセル（`anyColumn` が真なら、無い場合に行の最初のセル） */
const cellOfSameColumn = ({
  wrapper,
  cells,
  column,
  anyColumn,
}: {
  wrapper: HTMLElement;
  cells: HTMLTableCellElement[];
  column: string | undefined;
  anyColumn: boolean;
}): HTMLTableCellElement | undefined => {
  const same = cells.find(
    (cell) => cellKeysOf({ wrapper, cell }).column === column,
  );
  return same ?? (anyColumn ? cells[0] : undefined);
};

/** 押せる行か編集できるセルを、ただ 1 つの Tab の対象にする */
const setStop = ({
  wrapper,
  target,
}: {
  wrapper: HTMLElement;
  target: HTMLElement;
}): void => {
  if (target instanceof HTMLTableRowElement) {
    setFocusRow({ wrapper, target });
  } else if (target instanceof HTMLTableCellElement) {
    setFocusCell({ wrapper, target });
  }
};

/** 記録した Tab の対象と同じキーの行かセルを Tab の対象にする。表示していなければ、表示している最初のものにする */
const restoreStop = ({
  wrapper,
  stop,
}: {
  wrapper: HTMLElement;
  stop: TableFocusRecord["stop"];
}): void => {
  const rows = shownRows(wrapper).filter(isPressable);
  const cells = focusableCellsOf(wrapper);
  const target =
    rows.find((row) => row.dataset["key"] === stop?.row) ??
    rows[0] ??
    cells.find(
      (cell) =>
        cell.closest("tr")?.dataset["key"] === stop?.row &&
        cellKeysOf({ wrapper, cell }).column === stop?.column,
    ) ??
    cells[0];
  if (target) {
    setStop({ wrapper, target });
  }
};

/** フォーカスを戻す候補の行（同じ行・次の行・前の行の近い順と、表示している先頭の行） */
const candidateRows = ({
  wrapper,
  key,
  order,
}: {
  wrapper: HTMLElement;
  key: string;
  order: string[];
}): HTMLTableRowElement[] => {
  const rows = shownRows(wrapper);
  const byKey = new Map(rows.map((row) => [row.dataset["key"] ?? "", row]));
  const nearest = nearestKeys({
    key,
    before: order,
    after: [...byKey.keys()],
  }).flatMap((candidate) => byKey.get(candidate) ?? []);
  return [...nearest, ...rows.slice(0, 1)];
};

/** 行か編集できるセルの移動先 */
const rowOrCellTarget = ({
  wrapper,
  rows,
  column,
}: {
  wrapper: HTMLElement;
  rows: HTMLTableRowElement[];
  column: string | undefined;
}): HTMLElement | undefined => {
  const [nearest] = rows;
  if (nearest && isPressable(nearest)) {
    return nearest;
  }
  const byRow = focusableCellsByRow(wrapper);
  for (const row of rows) {
    const cell = cellOfSameColumn({
      wrapper,
      cells: byRow.get(row) ?? [],
      column,
      anyColumn: column === undefined,
    });
    if (cell) {
      return cell;
    }
  }
  const [[first] = []] = byRow.values();
  return first;
};

/** セルの中の要素の移動先（最初の候補の行の外へは移さない） */
const contentTarget = ({
  wrapper,
  row,
  place,
}: {
  wrapper: HTMLElement;
  row: HTMLTableRowElement | undefined;
  place: Extract<TableFocusPlace, { kind: "content" }>;
}): HTMLElement | undefined => {
  if (!row) {
    return undefined;
  }
  const { column, element, items, index } = place;
  const cell = cellIn({ wrapper, row, column });
  if (cell?.contains(element)) {
    return element;
  }
  const contents = cell ? contentsOf(cell) : [];
  const matched = matchingItemIndex({
    before: items,
    index,
    after: contents.map(itemOf),
  });
  return (
    (matched === undefined ? undefined : contents[matched]) ??
    (isPressable(row)
      ? row
      : cellOfSameColumn({
          wrapper,
          cells: focusableCellsByRow(wrapper).get(row) ?? [],
          column,
          anyColumn: true,
        }))
  );
};

/** 本文の外の要素の移動先 */
const controlTarget = ({
  wrapper,
  place,
}: {
  wrapper: HTMLElement;
  place: Extract<TableFocusPlace, { kind: "control" }>;
}): HTMLElement | null | undefined => {
  const { selector, column } = place;
  if (column === undefined) {
    return wrapper.querySelector<HTMLElement>(selector);
  }
  return [...wrapper.querySelectorAll<HTMLElement>("thead th")]
    .find((head) => head.dataset["columnKey"] === column)
    ?.querySelector<HTMLElement>(selector);
};

/** 記録した場所に対応する要素 */
const targetOf = ({
  wrapper,
  place,
  order,
}: {
  wrapper: HTMLElement;
  place: TableFocusPlace;
  order: string[];
}): HTMLElement | null | undefined => {
  if (place.kind === "control") {
    return controlTarget({ wrapper, place });
  }
  const rows = candidateRows({ wrapper, key: place.row, order });
  return place.kind === "content"
    ? contentTarget({ wrapper, row: rows[0], place })
    : rowOrCellTarget({
        wrapper,
        rows,
        column: place.kind === "cell" ? place.column : undefined,
      });
};

/** 行の代入か描き直しの後に、記録に対応する要素へスクロールせずにフォーカスを移し、Tab の対象を 1 つにする */
export const restoreTableFocus = ({
  wrapper,
  record,
}: {
  wrapper: HTMLElement;
  record: TableFocusRecord;
}): void => {
  const { order, stop, place } = record;
  restoreStop({ wrapper, stop });
  // 作り直した絞り込みの候補かドロワーへは、行を置き換える処理が既に移している
  if (
    !place ||
    (place.kind === "control" &&
      (place.element.isConnected || wrapper.contains(document.activeElement)))
  ) {
    return;
  }
  const target = targetOf({ wrapper, place, order });
  target?.focus({ preventScroll: true });
  if (target && document.activeElement === target) {
    setStop({ wrapper, target });
    return;
  }
  const scroller = wrapper.querySelector<HTMLElement>(SCROLLER);
  if (scroller) {
    focusTableScroller(scroller);
  }
};
