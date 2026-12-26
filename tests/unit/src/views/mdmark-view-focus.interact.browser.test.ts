import { afterEach, beforeAll, expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as ViewFocusModule from "../../../../src/views/mdmark-view-focus.interact.ts";
import { elementOf } from "../../../checked.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import {
  addOutsideButton,
  removeOutsideButtons,
} from "../../helpers/unpressable-table.ts";

/** ビューのフォーカスの記録と復元を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFocus = () =>
  loadSource(
    import.meta.glob<typeof ViewFocusModule>(
      "../../../../src/views/mdmark-view-focus.interact.ts",
    ),
  );

/** ビューの部品のモジュールを読み込む */
const loadViews = () => import("../../../../src/views/index.ts");

const detachers: Array<() => void> = [];

beforeAll(() => {
  addStyles();
});

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeOutsideButtons();
  removeRoots();
});

/** 項目のキーと、列に分ける値 */
type Item = { key: string; state: string };

/** 左の列に `a`・`b`、右の列に `c` を持つ項目 */
const items = (): Item[] => [
  { key: "a", state: "左" },
  { key: "b", state: "左" },
  { key: "c", state: "右" },
];

/** カードごとのボタンの文字 */
type Labels = (key: string) => string[];

type DrawOptions = {
  items?: Item[];
  /** カードの中に並べるボタンの文字（省くと値を並べた既定のカード） */
  labels?: Labels;
  /** ボードで列に分けるか */
  grouped?: boolean;
  viewSwitch?: boolean;
  /** 列ごとの指定 */
  boardColumns?: Record<string, { footer: HTMLElement }>;
};

/** ビューを描く */
const drawItems = async (options: DrawOptions = {}): Promise<HTMLElement> => {
  const { labels, grouped = true, viewSwitch, boardColumns } = options;
  const { drawView } = await loadViews();
  const root = createRootFromHtml("");
  const shown = options.items ?? items();
  detachers.push(
    drawView({
      el: root,
      opts: {
        columns: ["タイトル", "状態"],
        items: shown.map(({ key, state }) => ({ タイトル: key, 状態: state })),
        ...(grouped ? { group: "状態" } : {}),
      },
      hooks: {
        keys: shown.map(({ key }) => key),
        onItemClick: () => {},
        viewSwitch,
        boardColumns,
        ...(labels === undefined
          ? {}
          : {
              renderCard: ({ key }: { key: string }) => {
                const content = document.createElement("div");
                content.append(
                  ...labels(key).map((label) => {
                    const button = document.createElement("button");
                    button.textContent = label;
                    return button;
                  }),
                );
                return content;
              },
            }),
      },
    }),
  );
  return root;
};

/** 開く・削除のボタン */
const openAndRemove: Labels = () => ["開く", "削除"];

/** ビューの中の要素 */
const find = ({
  root,
  selector,
}: {
  root: HTMLElement;
  selector: string;
}): HTMLElement =>
  elementOf({ value: root.querySelector(selector), type: HTMLElement });

/** 項目のカード */
const cardOf = ({ root, key }: { root: HTMLElement; key: string }) =>
  find({ root, selector: `.mdmark-view-card[data-key="${key}"]` });

/** 表形式の項目の行 */
const rowOf = ({ root, key }: { root: HTMLElement; key: string }) =>
  find({ root, selector: `.mdmark-view-table tr[data-key="${key}"]` });

/** ビューの切り替えのボタン */
const switchOf = ({
  root,
  mode,
}: {
  root: HTMLElement;
  mode: "board" | "table";
}) => find({ root, selector: `.mdmark-view-switch-item[data-mode="${mode}"]` });

/** カードの中の、文字が `label` のボタン */
const buttonOf = ({
  root,
  key,
  label,
}: {
  root: HTMLElement;
  key: string;
  label: string;
}): HTMLButtonElement =>
  defined(
    [...cardOf({ root, key }).querySelectorAll("button")].find(
      (button) => button.textContent === label,
    ),
  );

/** `tabindex="0"` のカードのキー */
const stopsOf = (root: HTMLElement): Array<string | undefined> =>
  [
    ...root.querySelectorAll<HTMLElement>('.mdmark-view-card[tabindex="0"]'),
  ].map((card) => card.dataset["key"]);

const BOARD = ".mdmark-view-board";

// カード・カードの中のボタン・切り替えのボタン・表の行を見分けて記録する（正常系）
test("test_capture_view_focus", async () => {
  // 準備
  const { captureViewFocus } = await loadFocus();
  const root = await drawItems({ labels: openAndRemove });
  const outside = addOutsideButton({ root, place: "after" });
  /** 要素へフォーカスを移して記録する */
  const captureAt = (target: HTMLElement) => {
    target.focus();
    expect(document.activeElement).toBe(target);
    return captureViewFocus(root);
  };
  const button = buttonOf({ root, key: "b", label: "削除" });
  const tableSwitch = switchOf({ root, mode: "table" });
  // 実行
  const board = [cardOf({ root, key: "b" }), button, tableSwitch].map(
    captureAt,
  );
  tableSwitch.click();
  const rest = [rowOf({ root, key: "b" }), outside].map(captureAt);
  // 検証
  expect(board[0]?.order).toEqual(["a", "b", "c"]);
  const places = [...board, ...rest].map(({ place }) => place);
  expect(places.map((place) => place?.kind)).toEqual([
    "card",
    "card",
    "control",
    "table",
    undefined,
  ]);
  const [card, content] = places;
  expect(card).toMatchObject({ key: "b" });
  expect(card?.kind === "card" ? card.content : "").toBeUndefined();
  expect(content).toMatchObject({
    key: "b",
    content: { element: button, index: 1 },
  });
});

// 同じカード、次、前の順に戻し、Tab の対象を 1 つにする（正常系）
test("test_restore_view_focus_when_card", async () => {
  // 準備
  const { captureViewFocus, restoreViewFocus } = await loadFocus();
  const before = await drawItems();
  cardOf({ root: before, key: "b" }).focus();
  const record = captureViewFocus(before);
  const [a, , c] = items();
  const cases = [
    {
      items: [defined(a), defined(c), { key: "b", state: "右" }],
      expected: "b",
    },
    { items: [defined(a), defined(c)], expected: "c" },
    { items: [defined(a)], expected: "a" },
  ];
  for (const { items: next, expected } of cases) {
    const root = await drawItems({ items: next });
    // 実行
    restoreViewFocus({ root, record });
    // 検証
    expect(document.activeElement).toBe(cardOf({ root, key: expected }));
    expect(stopsOf(root)).toEqual([expected]);
  }
  // 実行
  const empty = await drawItems({ items: [] });
  restoreViewFocus({ root: empty, record });
  // 検証
  expect(document.activeElement).toBe(find({ root: empty, selector: BOARD }));
});

// カードの中の対応する要素へ戻し、無ければそのカードへ移す（正常系）
test("test_restore_view_focus_when_content", async () => {
  // 準備
  const { captureViewFocus, restoreViewFocus } = await loadFocus();
  const before = await drawItems({ labels: openAndRemove });
  buttonOf({ root: before, key: "b", label: "削除" }).focus();
  const record = captureViewFocus(before);
  const same = await drawItems({ labels: openAndRemove });
  const removed = await drawItems({
    items: items().filter(({ key }) => key !== "b"),
    labels: openAndRemove,
  });
  const narrowed = await drawItems({
    labels: (key) => (key === "b" ? ["開く"] : ["開く", "削除"]),
  });
  // 実行
  const focused = [same, removed, narrowed].map((root) => {
    restoreViewFocus({ root, record });
    return document.activeElement;
  });
  // 検証
  expect(focused).toEqual([
    buttonOf({ root: same, key: "b", label: "削除" }),
    buttonOf({ root: removed, key: "c", label: "削除" }),
    cardOf({ root: narrowed, key: "b" }),
  ]);
});

// 表形式の行とビューの切り替えのボタンへ戻し、表を表示しなくなったらボードへ移す（正常系）
test("test_restore_view_focus_when_table", async () => {
  // 準備
  const { captureViewFocus, restoreViewFocus } = await loadFocus();
  const before = await drawItems();
  switchOf({ root: before, mode: "table" }).click();
  const records = [
    rowOf({ root: before, key: "b" }),
    switchOf({ root: before, mode: "table" }),
  ].map((target) => {
    target.focus();
    return captureViewFocus(before);
  });
  const root = await drawItems({
    items: items().filter(({ key }) => key !== "b"),
  });
  switchOf({ root, mode: "table" }).click();
  // 実行
  const focused = records.map((record) => {
    restoreViewFocus({ root, record });
    return document.activeElement;
  });
  // 検証
  expect(focused).toEqual([
    rowOf({ root, key: "c" }),
    switchOf({ root, mode: "table" }),
  ]);
  // 実行
  const board = await drawItems({ viewSwitch: false });
  restoreViewFocus({ root: board, record: defined(records[0]) });
  // 検証
  expect(document.activeElement).toBe(find({ root: board, selector: BOARD }));
});

// 要素の外のフォーカスは移さず、Tab の対象のカードを保つ（正常系）
test("test_restore_view_focus_when_no_place", async () => {
  // 準備
  const { captureViewFocus, restoreViewFocus } = await loadFocus();
  const before = await drawItems();
  cardOf({ root: before, key: "a" }).tabIndex = -1;
  cardOf({ root: before, key: "b" }).tabIndex = 0;
  const outside = addOutsideButton({ root: before, place: "after" });
  outside.focus();
  const record = captureViewFocus(before);
  const root = await drawItems();
  // 実行
  restoreViewFocus({ root, record });
  // 検証
  expect(document.activeElement).toBe(outside);
  expect(stopsOf(root)).toEqual(["b"]);
});

// ボードが無くなったら、表のスクロールする要素へ移す（正常系）
test("test_restore_view_focus_when_board_removed", async () => {
  // 準備
  const { captureViewFocus, restoreViewFocus } = await loadFocus();
  const before = await drawItems();
  const records = [
    cardOf({ root: before, key: "b" }),
    switchOf({ root: before, mode: "board" }),
  ].map((target) => {
    target.focus();
    return captureViewFocus(before);
  });
  before.remove();
  for (const record of records) {
    const root = await drawItems({ grouped: false, viewSwitch: false });
    // 実行
    restoreViewFocus({ root, record });
    // 検証
    const scroller = find({ root, selector: ".mdmark-table-scroll" });
    expect(document.activeElement).toBe(scroller);
    expect(scroller.getAttribute("tabindex")).toBe("-1");
    root.remove();
  }
});

/** `tabindex` を持ち、中にボタンと、別のビューのカードを持つ列の末尾の要素 */
const footerElement = (): {
  footer: HTMLElement;
  button: HTMLButtonElement;
  card: HTMLElement;
} => {
  const footer = document.createElement("div");
  footer.tabIndex = -1;
  const button = document.createElement("button");
  button.textContent = "次へ";
  const card = document.createElement("div");
  card.className = "mdmark-view-card";
  card.dataset["key"] = "a";
  card.tabIndex = -1;
  footer.append(button, card);
  return { footer, button, card };
};

// 列の末尾の要素の中のフォーカスを、要素そのもので記録する（正常系）
test("test_capture_view_focus_when_column_footer", async () => {
  // 準備
  const { captureViewFocus } = await loadFocus();
  const { footer, button, card } = footerElement();
  const root = await drawItems({ boardColumns: { 左: { footer } } });
  // 実行
  const places = [footer, button, card].map((target) => {
    target.focus();
    expect(document.activeElement).toBe(target);
    return captureViewFocus(root).place;
  });
  // 検証
  expect(places).toEqual([
    { kind: "footer", element: footer },
    { kind: "footer", element: button },
    { kind: "footer", element: card },
  ]);
});

// 列の末尾の要素の同じ要素へ戻し、無いか受け取れなければボードへ移す（正常系）
test("test_restore_view_focus_when_column_footer", async () => {
  // 準備
  const { captureViewFocus, restoreViewFocus } = await loadFocus();
  const { footer, button, card } = footerElement();
  card.remove();
  const before = await drawItems({ boardColumns: { 左: { footer } } });
  cardOf({ root: before, key: "a" }).tabIndex = -1;
  cardOf({ root: before, key: "b" }).tabIndex = 0;
  button.focus();
  const record = captureViewFocus(before);
  before.remove();
  const cases = [
    { boardColumns: { 右: { footer } }, disabled: false, expected: "button" },
    { boardColumns: {}, disabled: false, expected: BOARD },
    { boardColumns: { 左: { footer } }, disabled: true, expected: BOARD },
  ];
  for (const { boardColumns, disabled, expected } of cases) {
    button.disabled = disabled;
    const root = await drawItems({ boardColumns });
    // 実行
    restoreViewFocus({ root, record });
    // 検証
    expect(document.activeElement).toBe(
      expected === "button" ? button : find({ root, selector: expected }),
    );
    expect(stopsOf(root)).toEqual(["b"]);
    root.remove();
  }
});

// 末尾の要素の中の別のビューでは、自分のカードとして記録し、外側のビューは中のカードを変えない（正常系）
test("test_restore_view_focus_when_view_in_footer", async () => {
  // 準備
  const { captureViewFocus, restoreViewFocus } = await loadFocus();
  const inner = await drawItems();
  const footer = document.createElement("div");
  footer.append(inner);
  const outer = await drawItems({ boardColumns: { 左: { footer } } });
  const card = cardOf({ root: inner, key: "c" });
  cardOf({ root: inner, key: "a" }).tabIndex = -1;
  card.tabIndex = 0;
  card.focus();
  // 実行
  const innerRecord = captureViewFocus(inner);
  const outerRecord = captureViewFocus(outer);
  restoreViewFocus({ root: outer, record: outerRecord });
  // 検証
  expect(innerRecord.place).toMatchObject({ kind: "card", key: "c" });
  expect(outerRecord.place).toEqual({ kind: "footer", element: card });
  expect(outerRecord.order).toEqual(["a", "b", "c"]);
  expect(document.activeElement).toBe(card);
  expect(stopsOf(inner)).toEqual(["c"]);
});

// 外側のビューの切り替えが無くなったとき、末尾の要素の中の別のビューの切り替えではなく、外側のボードへ移す（正常系）
test("test_restore_view_focus_when_switch_removed_with_view_in_footer", async () => {
  // 準備
  const { captureViewFocus, restoreViewFocus } = await loadFocus();
  const footer = document.createElement("div");
  footer.append(await drawItems());
  const outer = await drawItems({ boardColumns: { 左: { footer } } });
  const own = defined(
    outer.querySelector<HTMLElement>(".mdmark-view-switch-item"),
  );
  own.focus();
  const record = captureViewFocus(outer);
  // 実行
  defined(own.closest(".mdmark-view-switch") ?? undefined).remove();
  restoreViewFocus({ root: outer, record });
  // 検証
  expect(record.place).toMatchObject({ kind: "control" });
  expect(document.activeElement).toBe(
    outer.querySelector(".mdmark-view-board"),
  );
});
