import {
  captureContent,
  contentIn,
  type FocusableElement,
  type FocusContent,
  focusedElementIn,
  focusFirst,
} from "../shared/focus-target.interact.ts";
import { nearestKeys } from "../shared/focus-target.logic.ts";
import {
  captureTableFocus,
  restoreTableFocus,
  type TableFocusRecord,
} from "../table/mdmark-table-focus.interact.ts";
import { focusTableScroller } from "../table/table.interact.ts";
import { isInColumnFooter, viewElements } from "./view-scope.interact.ts";

/** ビューの中でフォーカスを持つ要素の場所 */
export type ViewFocusPlace =
  /** ボードのカードか、カードの中の要素 */
  | { kind: "card"; key: string; content: FocusContent | undefined }
  /** 列の末尾の要素か、その中の要素（描き直しでも同じ要素を配置する） */
  | { kind: "footer"; element: FocusableElement }
  /** ビューの切り替えのボタンとボード（描き直した後に同じ役割の要素を探すセレクター） */
  | { kind: "control"; selector: string }
  /** 表形式の表の中の要素（場所は記録の `table` が持つ） */
  | { kind: "table" };

/** 描き直しの前に記録する、カードの並び・Tab の対象・表の記録・フォーカスの場所 */
export type ViewFocusRecord = {
  /** ボードのカードのキーの、左の列から順に、列の中は上からの並び */
  order: string[];
  /** `tabindex="0"` のカードのキー */
  stop: string | undefined;
  /** 表形式の表の記録（表が無ければ `undefined`） */
  table: TableFocusRecord | undefined;
  /** フォーカスの場所（要素の中の要素がフォーカスを持たなければ `undefined`） */
  place: ViewFocusPlace | undefined;
};

/** ボードの押せるカード */
const CARD = ".mdmark-view-card[data-key]";

/** ボード */
const BOARD = ".mdmark-view-board";

/** 表形式の表の囲み */
const TABLE = ".mdmark-view-table .mdmark-table";

/** ボードのカード（左の列から順に、列の中は上から） */
const cardsIn = (root: HTMLElement): HTMLElement[] =>
  viewElements({ root, selector: CARD });

/** 表形式の表の囲み（無ければ `undefined`） */
const tableIn = (root: HTMLElement): HTMLElement | undefined =>
  viewElements({ root, selector: TABLE })[0];

/** カードの項目のキー */
const keyOf = (card: HTMLElement): string => card.dataset["key"] ?? "";

/** ビューの中の要素の場所 */
const placeOf = ({
  root,
  element,
}: {
  root: HTMLElement;
  element: FocusableElement;
}): ViewFocusPlace => {
  // 末尾の要素の中の表とカードは、このビューのものではないため、先に判定する
  if (isInColumnFooter({ root, element })) {
    return { kind: "footer", element };
  }
  if (element.closest(TABLE)) {
    return { kind: "table" };
  }
  const card = element.closest<HTMLElement>(CARD);
  if (card) {
    const content =
      element !== card && element instanceof HTMLElement
        ? captureContent({ area: card, element })
        : undefined;
    return { kind: "card", key: keyOf(card), content };
  }
  const mode = element.closest<HTMLElement>(".mdmark-view-switch-item")
    ?.dataset["mode"];
  return {
    kind: "control",
    selector:
      mode === undefined
        ? BOARD
        : `.mdmark-view-switch-item[data-mode="${CSS.escape(mode)}"]`,
  };
};

/** カードの並びと Tab の対象と、フォーカスを持つ要素の場所を記録する */
export const captureViewFocus = (root: HTMLElement): ViewFocusRecord => {
  const cards = cardsIn(root);
  const stop = cards.find((card) => card.tabIndex === 0);
  const table = tableIn(root);
  const element = focusedElementIn(root);
  return {
    order: cards.map(keyOf),
    stop: stop && keyOf(stop),
    table: table ? captureTableFocus(table) : undefined,
    place: element && placeOf({ root, element }),
  };
};

/** 指定したカードのみを Tab の対象にする */
const setCardStop = ({
  cards,
  target,
}: {
  cards: HTMLElement[];
  target: HTMLElement | undefined;
}): void => {
  for (const card of cards) {
    card.tabIndex = card === target ? 0 : -1;
  }
};

/** カードを戻す候補（最初の候補のカードの中の対応する要素と、同じカード・次・前の近い順と、先頭のカード） */
const cardTargets = ({
  cards,
  order,
  place,
}: {
  cards: HTMLElement[];
  order: string[];
  place: Extract<ViewFocusPlace, { kind: "card" }>;
}): Array<HTMLElement | undefined> => {
  const byKey = new Map(cards.map((card) => [keyOf(card), card]));
  const candidates = [
    ...nearestKeys({
      key: place.key,
      before: order,
      after: [...byKey.keys()],
    }).map((key) => byKey.get(key)),
    cards[0],
  ];
  return place.content
    ? [
        contentIn({ area: candidates[0], content: place.content }),
        ...candidates,
      ]
    : candidates;
};

/** 表のスクロールする要素へフォーカスを移す */
const focusTableIn = (table: HTMLElement | undefined): void => {
  const scroller = table?.querySelector<HTMLElement>(".mdmark-table-scroll");
  if (scroller) {
    focusTableScroller(scroller);
  }
};

/** 記録した場所を戻す候補 */
const targetsOf = ({
  root,
  cards,
  record: { order, place },
}: {
  root: HTMLElement;
  cards: HTMLElement[];
  record: ViewFocusRecord;
}): Array<FocusableElement | null | undefined> => {
  switch (place?.kind) {
    case "card":
      return cardTargets({ cards, order, place });
    case "footer":
      return root.contains(place.element) ? [place.element] : [];
    case "control":
      return viewElements({ root, selector: place.selector });
    case "table":
    case undefined:
      return [];
  }
};

/** 記録に対応するカード・カードの中の要素・列の末尾の要素・切り替えのボタン・表の行へフォーカスを移し、Tab の対象のカードを 1 つにする */
export const restoreViewFocus = ({
  root,
  record,
}: {
  root: HTMLElement;
  record: ViewFocusRecord;
}): void => {
  const { stop, place } = record;
  const table = tableIn(root);
  if (table && record.table) {
    restoreTableFocus({ wrapper: table, record: record.table });
  }
  const cards = cardsIn(root);
  setCardStop({
    cards,
    target: cards.find((card) => keyOf(card) === stop) ?? cards[0],
  });
  // 表形式の行へは、表を表示していれば、表の復元が既に移している
  if (!place || (place.kind === "table" && focusedElementIn(root))) {
    return;
  }
  const focused = focusFirst([
    ...targetsOf({ root, cards, record }),
    ...viewElements({ root, selector: BOARD }),
  ]);
  if (!focused) {
    focusTableIn(table);
    return;
  }
  const card = focused.closest<HTMLElement>(CARD);
  if (card) {
    setCardStop({ cards, target: card });
  }
};
