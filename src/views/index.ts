import { SEPARATE_RANGE_ATTRIBUTE } from "../shared/own-scope.interact.ts";
import { visibleText } from "../shared/text.interact.ts";
import { DRAG_THRESHOLD } from "../shared/zoom.interact.ts";
import { attachTableRows } from "../table/mdmark-table.interact.ts";
import { attachTables } from "../table/table.interact.ts";
import { attachTablePrint } from "../table/table-print.interact.ts";
import type { MdmarkViewRenderCard } from "./mdmark-view.element.ts";
import {
  isViewSpec,
  type MdmarkViewBoardColumn,
  type MdmarkViewOptions,
  type ViewSpec,
} from "./spec.ts";
import { renderView, renderViewBoard, renderViewSwitch } from "./view.part.ts";
import { isInColumnFooter, viewElements } from "./view-scope.interact.ts";

/** ビューの部品のモジュール（`dist/view.js`）が export する関数 */
export type ViewPartModule = {
  /** `mountView` とビューのカスタム要素が呼ぶ */
  drawView: (args: {
    el: HTMLElement;
    opts: MdmarkViewOptions;
    hooks?: ViewHooks;
  }) => () => void;
  /** `mount` が描いた `div.mdmark-view` ごとに呼ぶ */
  attachView: (view: HTMLElement) => () => void;
  /** ビューのカスタム要素が、描き直さずに選択中の項目を移すときに呼ぶ */
  selectViewItem: (args: { el: HTMLElement; key: string | undefined }) => void;
  /** ビューのカスタム要素が、描き直さずにボードを縦に並べるかを切り替えるときに呼ぶ */
  setViewStacked: (args: { el: HTMLElement; stacked: boolean }) => void;
};

/** ビューのカスタム要素だけが `drawView` に指定する、項目を押せるようにする指定 */
export type ViewHooks = {
  /** 項目ごとのキー（`items` と同じ並び） */
  keys?: string[] | undefined;
  /** ボードの項目か表形式の行を押したときに、その項目のキーで呼ぶ */
  onItemClick?: ((key: string) => void) | undefined;
  /** ボードのカードの中身の描き方 */
  renderCard?: MdmarkViewRenderCard | undefined;
  /** 選択中の項目のキー */
  selected?: string | undefined;
  /** ボードの列の値の並び */
  order?: string[] | undefined;
  /** ボードの 0 件の列に出す、値ごとの文言 */
  columnEmptyText?: Record<string, string> | undefined;
  /** ボードの列の値ごとの、見出しの件数と末尾の要素 */
  boardColumns?: Record<string, MdmarkViewBoardColumn | undefined> | undefined;
  /** `false` のときはボードと表形式の切り替えを出さない */
  viewSwitch?: boolean | undefined;
  /** `false` のときは表形式の絞り込みを出さない */
  filterDrawer?: boolean | undefined;
  /** ボードの列を縦に並べるか */
  stacked?: boolean | undefined;
  /** ボードの背景のドラッグで横にスクロールするか */
  dragScroll?: boolean | undefined;
};

/** 押しても項目の押下にしない要素 */
const INTERACTIVE = "button, input, a, select, textarea, label";

/** ビューの要素の `id` を文書の中で重ならせないための通し番号 */
let viewCounter = 0;

/** 何もしない片付けの関数 */
const noop = (): void => {};

/** 切り替えのボタンを押すとボードと表形式を出し分け、`aria-pressed` を修正する。受け取りを解除する関数を返却する */
const attachSwitch = ({
  view,
  mode: modeOption,
}: {
  /** ビューの要素 */
  view: HTMLElement;
  /** 最初のビュー */
  mode: "board" | "table";
}): (() => void) => {
  const [board] = viewElements({ root: view, selector: ".mdmark-view-board" });
  const [table] = viewElements({ root: view, selector: ".mdmark-view-table" });
  const [bar] = viewElements({ root: view, selector: ".mdmark-view-switch" });
  /** 今のビューを出し、もう片方を隠す */
  const show = (mode: string): void => {
    if (board) {
      board.hidden = mode !== "board";
    }
    if (table) {
      table.hidden = mode !== "table";
    }
    for (const button of viewElements({
      root: view,
      selector: ".mdmark-view-switch-item",
    })) {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset["mode"] === mode),
      );
    }
  };
  const onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>(
      ".mdmark-view-switch-item",
    );
    if (button && !button.disabled && button.dataset["mode"]) {
      show(button.dataset["mode"]);
    }
  };
  show(modeOption);
  bar?.addEventListener("click", onClick);
  return () => bar?.removeEventListener("click", onClick);
};

/** ボードの押せる項目を、列ごとの並びで返却する */
const boardColumns = (view: HTMLElement): HTMLElement[][] => {
  return viewElements({ root: view, selector: ".mdmark-view-cards" }).map(
    (list) => [
      ...list.querySelectorAll<HTMLElement>(".mdmark-view-card[data-key]"),
    ],
  );
};

/** ↑・↓・←・→ で移る先のボードの項目。移れなければ `undefined` */
const nextCard = ({
  columns,
  card,
  key,
}: {
  columns: HTMLElement[][];
  card: HTMLElement;
  key: string;
}): HTMLElement | undefined => {
  const column = columns.findIndex((cards) => cards.includes(card));
  const row = columns[column]?.indexOf(card) ?? -1;
  if (key === "ArrowUp" || key === "ArrowDown") {
    return columns[column]?.[row + (key === "ArrowUp" ? -1 : 1)];
  }
  const target = columns[column + (key === "ArrowLeft" ? -1 : 1)];
  return target?.[Math.min(row, target.length - 1)];
};

/** ボードの押せる項目に押下・Enter と矢印キーの移動を付け、受け取りを解除する関数を返却する */
const attachBoardItems = ({
  view,
  onItemClick,
  wasDragged,
}: {
  view: HTMLElement;
  onItemClick: (key: string) => void;
  wasDragged: () => boolean;
}): (() => void) => {
  const board = view.querySelector<HTMLElement>(".mdmark-view-board");
  if (!board) {
    return noop;
  }
  /** 操作したカード（列の末尾の要素の中のカードは、このビューのものではない） */
  const cardOf = (event: Event): HTMLElement | null => {
    const target = event.target as Element;
    return isInColumnFooter({ root: board, element: target })
      ? null
      : target.closest<HTMLElement>(".mdmark-view-card[data-key]");
  };
  const onClick = (event: MouseEvent): void => {
    const card = cardOf(event);
    if (
      card &&
      !wasDragged() &&
      !(event.target as Element).closest(INTERACTIVE)
    ) {
      onItemClick(card.dataset["key"] ?? "");
    }
  };
  const onKeydown = (event: KeyboardEvent): void => {
    const card = cardOf(event);
    if (!card || event.target !== card) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      onItemClick(card.dataset["key"] ?? "");
      return;
    }
    const next = nextCard({
      columns: boardColumns(view),
      card,
      key: event.key,
    });
    if (next) {
      event.preventDefault();
      card.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
  };
  board.addEventListener("click", onClick);
  board.addEventListener("keydown", onKeydown);
  return () => {
    board.removeEventListener("click", onClick);
    board.removeEventListener("keydown", onKeydown);
  };
};

/** 表形式の押せる行に、表のカスタム要素と同じ押下とキー操作を付ける（セルの編集・行の追加は無い） */
const attachTableItems = ({
  view,
  onItemClick,
}: {
  view: HTMLElement;
  onItemClick: (key: string) => void;
}): (() => void) => {
  const [wrapper] = viewElements({
    root: view,
    selector: ".mdmark-view-table .mdmark-table",
  });
  if (!wrapper) {
    return noop;
  }
  return attachTableRows({
    wrapper,
    handlers: {
      onRowClick: onItemClick,
      onCellEdit: () => false,
      onRowAdd: noop,
      renderCell: noop,
      valueOf: () => null,
    },
  });
};

/** 列ごとの指定を、`renderView` が受け取る、件数と末尾の要素の有無にする（値が `undefined` の列は除く） */
const boardColumnProps = (
  boardColumns: Record<string, MdmarkViewBoardColumn | undefined> = {},
): NonNullable<Parameters<typeof renderView>[0]["boardColumns"]> =>
  Object.fromEntries(
    Object.entries(boardColumns).flatMap(([value, column]) =>
      column === undefined
        ? []
        : [
            [
              value,
              { count: column.count, footer: column.footer !== undefined },
            ],
          ],
    ),
  );

/** ビューの HTML を入れた class `mdmark` の要素。操作が自分で追加する絞り込みのドロワーと一致なしの行は取り除く */
const viewRoot = ({
  opts,
  hooks,
  mode,
}: {
  opts: MdmarkViewOptions;
  hooks: ViewHooks;
  mode: "board" | "table";
}): HTMLElement => {
  const { columns, group, filter = {}, icons } = opts;
  viewCounter += 1;
  const root = document.createElement("div");
  root.className = "mdmark";
  root.innerHTML = renderView({
    columns,
    items: opts.items.map((item) =>
      columns.map((column) => item[column] ?? ""),
    ),
    group,
    mode,
    filters: Object.entries(filter).map(([name, kind]) => ({
      column: columns.indexOf(name),
      kind,
    })),
    icons,
    sortOrder: opts.sortOrder,
    keys: hooks.keys,
    cardSlots: hooks.renderCard !== undefined && hooks.keys !== undefined,
    selected: hooks.selected,
    order: hooks.order,
    columnEmptyText: hooks.columnEmptyText,
    boardColumns: boardColumnProps(hooks.boardColumns),
    viewSwitch: hooks.viewSwitch,
    filterDrawer: hooks.filterDrawer,
    stacked: hooks.stacked,
    dragScroll: hooks.dragScroll,
    id: `mdmark-view-${String(viewCounter)}`,
  });
  // 部品の HTML は操作を付けた後の外観（絞り込みのドロワーと一致なしの行）を持つため、操作が自分で追加する分と重ならないよう取り除く
  for (const part of root.querySelectorAll(
    ".mdmark-filter-drawer, .mdmark-table-empty",
  )) {
    part.remove();
  }
  return root;
};

/** `hooks.keys` と `onItemClick` があれば、ボードの項目と表形式の行に押下を付け、解除の関数を返却する */
const attachItems = ({
  view,
  hooks,
  wasDragged,
}: {
  view: HTMLElement;
  hooks: ViewHooks;
  wasDragged: () => boolean;
}): Array<() => void> => {
  const { onItemClick } = hooks;
  return hooks.keys && onItemClick
    ? [
        attachBoardItems({ view, onItemClick, wasDragged }),
        attachTableItems({ view, onItemClick }),
      ]
    : [];
};

/** ドラッグを始めない要素（カードと押せる要素） */
const DRAG_IGNORE = "li, button, input, a, select, textarea";

/** `data-drag-scroll` のボードの列の背景と列の見出しで押したポインターを動かすと、動かした分だけボードを横にスクロールする */
export const attachBoardDragScroll = (
  board: HTMLElement,
): {
  detach: () => void;
  wasDragged: () => boolean;
} => {
  let start:
    | { x: number; y: number; scrollLeft: number; id: number }
    | undefined;
  let dragging = false;
  let dragged = false;
  const end = (): void => {
    start = undefined;
    dragging = false;
    board.removeAttribute("data-dragging");
  };
  const onDown = (event: PointerEvent): void => {
    dragged = false;
    const target = event.target as Element;
    if (
      event.button !== 0 ||
      target.closest(DRAG_IGNORE) ||
      isInColumnFooter({ root: board, element: target })
    ) {
      start = undefined;
      return;
    }
    start = {
      x: event.clientX,
      y: event.clientY,
      scrollLeft: board.scrollLeft,
      id: event.pointerId,
    };
  };
  const onMove = (event: PointerEvent): void => {
    if (!start || event.pointerId !== start.id) {
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!dragging) {
      if (Math.abs(dy) > DRAG_THRESHOLD && Math.abs(dy) >= Math.abs(dx)) {
        // 縦の移動が先に超えたときはページの縦のスクロールに任せる
        start = undefined;
        return;
      }
      if (Math.abs(dx) <= DRAG_THRESHOLD) {
        return;
      }
      dragging = true;
      dragged = true;
      board.setAttribute("data-dragging", "");
      try {
        board.setPointerCapture(event.pointerId);
      } catch {
        // 捕捉できないポインター（合成したイベントなど）はそのまま動かす
      }
    }
    board.scrollLeft = start.scrollLeft - dx;
    event.preventDefault();
  };
  const onClick = (): void => {
    // 項目の押下の判定が終わってから、次の押下に備えて戻す
    setTimeout(() => {
      dragged = false;
    }, 0);
  };
  board.addEventListener("pointerdown", onDown);
  board.addEventListener("pointermove", onMove);
  board.addEventListener("pointerup", end);
  board.addEventListener("pointercancel", end);
  board.addEventListener("click", onClick);
  return {
    detach: () => {
      end();
      board.removeEventListener("pointerdown", onDown);
      board.removeEventListener("pointermove", onMove);
      board.removeEventListener("pointerup", end);
      board.removeEventListener("pointercancel", end);
      board.removeEventListener("click", onClick);
    },
    wasDragged: () => dragged,
  };
};

/** `el` の中のボードの `is-stacked` を `stacked` に合わせる（描き直さない） */
export const setViewStacked = ({
  el,
  stacked,
}: {
  el: HTMLElement;
  stacked: boolean;
}): void => {
  el.querySelector(".mdmark-view-board")?.classList.toggle(
    "is-stacked",
    stacked,
  );
};

/** ボードの背景のドラッグと、項目の押下を付け、外す関数を返却する */
const attachBoard = ({
  view,
  hooks,
}: {
  view: HTMLElement;
  hooks: ViewHooks;
}): (() => void) => {
  const board = view.querySelector<HTMLElement>(".mdmark-view-board");
  const drag =
    hooks.dragScroll && board ? attachBoardDragScroll(board) : undefined;
  const detachItems = attachItems({
    view,
    hooks,
    wasDragged: () => drag?.wasDragged() ?? false,
  });
  return () => {
    for (const detach of detachItems) {
      detach();
    }
    drag?.detach();
  };
};

/** カードと列の末尾の差し込む場所に、利用側の中身を入れる */
const fillSlots = ({
  view,
  opts: { columns, items, group },
  hooks: { keys, renderCard, boardColumns },
}: {
  view: HTMLElement;
  opts: MdmarkViewOptions;
  hooks: ViewHooks;
}): void => {
  if (renderCard && keys) {
    fillCardSlots({ view, columns, items, keys, group, renderCard });
  }
  if (boardColumns) {
    fillColumnFooters({ view, boardColumns });
  }
};

/** `mountView` の指定から、`el` の中に class `mdmark` の要素を配置してビューを描き、表の操作と切り替えを付ける。`hooks.keys` があれば項目を押せるようにする */
export const drawView = ({
  el,
  opts,
  hooks = {},
}: {
  el: HTMLElement;
  opts: MdmarkViewOptions;
  hooks?: ViewHooks;
}): (() => void) => {
  const mode = opts.default ?? (opts.group === undefined ? "table" : "board");
  const root = viewRoot({ opts, hooks, mode });
  el.replaceChildren(root);
  const view = root.querySelector<HTMLElement>(".mdmark-view");
  if (view) {
    fillSlots({ view, opts, hooks });
  }
  const detachTables = attachTables({ root });
  const detachTablePrint = attachTablePrint(root);
  const detachSwitch = view ? attachSwitch({ view, mode }) : noop;
  const detachBoard = view ? attachBoard({ view, hooks }) : noop;
  return () => {
    detachBoard();
    detachSwitch();
    detachTablePrint();
    detachTables();
    el.replaceChildren();
  };
};

/** カードの既定の中身（`cardSlots` を省いたボードが描くタイトルと値の並び）の HTML */
const defaultCardContent = ({
  columns,
  values,
  group,
}: {
  columns: string[];
  values: string[];
  group: string | undefined;
}): string => {
  const html = renderViewBoard({
    columns,
    items: [values],
    group: group === undefined ? 0 : columns.indexOf(group),
    icons: {},
  });
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.querySelector(".mdmark-view-card")?.innerHTML ?? "";
};

/** ボードの差し込む場所ごとに `renderCard` を呼び、返却した `Node` か文字を入れる。失敗したカードは既定の中身を入れる */
export const fillCardSlots = ({
  view,
  columns,
  items,
  keys,
  group,
  renderCard,
}: {
  view: HTMLElement;
  columns: string[];
  items: Array<Record<string, string>>;
  keys: string[];
  group: string | undefined;
  renderCard: MdmarkViewRenderCard;
}): void => {
  for (const slot of view.querySelectorAll<HTMLElement>(
    ".mdmark-view-card-body",
  )) {
    const key = slot.dataset["key"] ?? "";
    const index = keys.indexOf(key);
    const values = items[index] ?? {};
    const fallback = (problem: unknown): void => {
      slot.innerHTML = defaultCardContent({
        columns,
        values: columns.map((column) => values[column] ?? ""),
        group,
      });
      console.error(problem);
    };
    try {
      const content = renderCard({ key, values });
      if (content instanceof Node) {
        slot.replaceChildren(content);
      } else if (typeof content === "string") {
        slot.textContent = content;
      } else {
        fallback(content);
      }
    } catch (error) {
      fallback(error);
    }
  }
};

/** ボードの列の末尾の差し込む場所ごとに、その列の `footer` の要素を、複製せずに入れる。中の表などに、ビューの操作を付けない */
export const fillColumnFooters = ({
  view,
  boardColumns,
}: {
  view: HTMLElement;
  boardColumns: Record<string, MdmarkViewBoardColumn | undefined>;
}): void => {
  // 入れた要素の中の同じ class の要素を対象にしないよう、入れる前に全ての場所を集める
  for (const slot of [
    ...view.querySelectorAll<HTMLElement>(".mdmark-view-column-footer"),
  ]) {
    const footer = boardColumns[slot.dataset["column"] ?? ""]?.footer;
    if (footer) {
      slot.setAttribute(SEPARATE_RANGE_ATTRIBUTE, "");
      slot.replaceChildren(footer);
    }
  }
};

/** 描いたビューのカードの `aria-current` と表形式の行の `aria-selected` を、`key` の項目だけ `true` にする（描き直さない） */
export const selectViewItem = ({
  el,
  key,
}: {
  el: HTMLElement;
  key: string | undefined;
}): void => {
  const targets: [string, string][] = [
    [".mdmark-view-card[data-key]", "aria-current"],
    [".mdmark-view-table tr[data-key]", "aria-selected"],
  ];
  for (const [selector, attribute] of targets) {
    for (const item of viewElements({ root: el, selector })) {
      if (key !== undefined && item.dataset["key"] === key) {
        item.setAttribute(attribute, "true");
      } else {
        item.removeAttribute(attribute);
      }
    }
  }
};

/** `data-view` を `ViewSpec` として読み込む。読み込めなければ `undefined` */
const readSpec = (view: HTMLElement): ViewSpec | undefined => {
  try {
    const spec: unknown = JSON.parse(view.dataset["view"] ?? "");
    return isViewSpec(spec) ? spec : undefined;
  } catch {
    return undefined;
  }
};

/** 本文の行のセルの文字を並べる（行の詳細と一致なしの行は除く） */
const readRows = (table: HTMLTableElement): string[][] => {
  return [...(table.tBodies[0]?.rows ?? [])]
    .filter(
      (row) =>
        !row.classList.contains("mdmark-table-empty") &&
        !row.classList.contains("mdmark-row-detail"),
    )
    .map((row) => [...row.cells].map((cell) => visibleText(cell)));
};

/** 見出しの行のセルの文字を並べる */
const readColumns = (table: HTMLTableElement): string[] => {
  return [...(table.tHead?.rows[0]?.cells ?? [])].map((cell) =>
    visibleText(cell),
  );
};

/** 表（表の部品で包んでいればその枠）を `div.mdmark-view-table` で包み、包んだ要素と包みを返却する */
const wrapTable = (
  table: HTMLTableElement,
): {
  target: HTMLElement;
  holder: HTMLElement;
} => {
  const target = table.closest<HTMLElement>(".mdmark-table") ?? table;
  const holder = document.createElement("div");
  holder.className = "mdmark-view-table";
  target.before(holder);
  holder.append(target);
  return { target, holder };
};

/** `render` が描いた `div.mdmark-view` の `data-view` と中の表から、切り替えとボードを配置して付ける。追加した要素を取り除き、表を元に戻す関数を返却する */
export const attachView = (view: HTMLElement): (() => void) => {
  const spec = readSpec(view);
  const table = view.querySelector("table");
  if (!spec || !table || (spec.group === null && spec.boardDisabled === "")) {
    return noop;
  }
  const columns = readColumns(table);
  const { target, holder } = wrapTable(table);
  const mode = spec.boardDisabled === "" ? spec.mode : "table";
  holder.insertAdjacentHTML(
    "beforebegin",
    renderViewSwitch({
      mode,
      boardDisabled: spec.boardDisabled || undefined,
    }) +
      renderViewBoard({
        columns,
        items: readRows(table),
        group: spec.group ?? -1,
        icons: spec.icons,
      }),
  );
  const detachSwitch = attachSwitch({ view, mode });
  return () => {
    detachSwitch();
    view.querySelector(".mdmark-view-switch")?.remove();
    view.querySelector(".mdmark-view-board")?.remove();
    holder.before(target);
    holder.remove();
  };
};
