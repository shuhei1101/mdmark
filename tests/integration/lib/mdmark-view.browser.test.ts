import { createElement, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, inject, onTestFinished, test, vi } from "vitest";
import { cdp, commands, userEvent } from "vitest/browser";
import type { MdmarkViewItem } from "../../../src/index.ts";
import { preloadParts } from "../part-modules.ts";
import {
  expectFocusAfter,
  type FocusCase,
  placeAfter,
  selectIn,
} from "./focus-check.ts";
import {
  expectHeldAtEnds,
  expectPageScrolled,
  prepareScrollPage,
  scrollGestures,
} from "./scroll-gestures.ts";

/** ビューのカスタム要素のプロパティ */
type ViewElement = HTMLElement & {
  columns?: unknown;
  items?: unknown;
  group?: unknown;
  filter?: unknown;
};

const placed: HTMLElement[] = [];
let built: Promise<unknown> | undefined;
let stylesheetLoaded: Promise<void> | undefined;

afterEach(() => {
  for (const element of placed.splice(0)) {
    element.remove();
  }
  window.getSelection()?.removeAllRanges();
  sessionStorage.clear();
});

/** ビルドした配布物のファイルを、テスト用の開発サーバーが配る URL にする */
const distUrl = (file: string): string =>
  `/@fs${inject("builtRoot")}/dist/${file}`;

/** ビルドした CSS と JS を 1 度だけ読み込み、部品のカスタム要素を登録した状態にする */
const loadBuilt = async (): Promise<void> => {
  stylesheetLoaded ??= new Promise((...[resolve, reject]) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = distUrl("index.css");
    link.onload = () => {
      resolve();
    };
    link.onerror = reject;
    document.head.append(link);
  });
  await stylesheetLoaded;
  built ??= import(/* @vite-ignore */ distUrl("index.js"));
  await built;
  await preloadParts(["view.js"]);
};

/** 要素をページに配置し、後ろに文字 `後ろの段落` の `p` を続ける */
const place = <T extends HTMLElement>(element: T): T => {
  const wrapper = document.createElement("div");
  const after = document.createElement("p");
  after.className = "after";
  after.textContent = "後ろの段落";
  wrapper.append(element, after);
  document.body.append(wrapper);
  placed.push(wrapper);
  return element;
};

/** タイトル・状態・担当の 3 列と 5 件（1 件目のタイトルは HTML の文字） */
const items = (): MdmarkViewItem[] => [
  {
    key: "T1",
    values: {
      タイトル: "<script>alert(1)</script>設計",
      状態: "未着手",
      担当: "佐藤",
    },
  },
  { key: "T2", values: { タイトル: "実装", 状態: "進行中", 担当: "鈴木" } },
  { key: "T3", values: { タイトル: "確認", 状態: "未着手", 担当: "田中" } },
  { key: "T4", values: { タイトル: "公開", 状態: "完了", 担当: "佐藤" } },
  { key: "T5", values: { タイトル: "整理", 状態: "進行中", 担当: "鈴木" } },
];

/** 正常系と同じ指定を代入した <mdmark-view> を描く */
const drawView = async (): Promise<ViewElement> => {
  await loadBuilt();
  const element = place(
    document.createElement("mdmark-view") satisfies ViewElement,
  );
  element.columns = ["タイトル", "状態", "担当"];
  element.items = items();
  element.group = "状態";
  element.filter = { 担当: "select" };
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-view")).not.toBeNull();
  });
  return element;
};

/** 表形式の行のうち、隠れていない行のキー */
const shownKeys = (element: HTMLElement): string[] =>
  [
    ...element.querySelectorAll<HTMLTableRowElement>(
      ".mdmark-view-table tbody tr[data-key]",
    ),
  ]
    .filter((row) => !row.hidden)
    .map((row) => row.dataset["key"] ?? "");

/** 表形式に切り替える */
const showTable = (element: HTMLElement): void => {
  element
    .querySelector<HTMLButtonElement>(
      '.mdmark-view-switch button[data-mode="table"]',
    )
    ?.click();
};

/** 担当の絞り込みで 1 人を選ぶ */
const filterOwner = ({
  element,
  name,
}: {
  element: HTMLElement;
  name: string;
}): void => {
  element.querySelector<HTMLButtonElement>(".mdmark-filter")?.click();
  const checkbox = [
    ...element.querySelectorAll<HTMLInputElement>(
      ".mdmark-filter-drawer:not([hidden]) input[type=checkbox]",
    ),
  ].find((input) => input.closest("label")?.textContent.includes(name));
  checkbox?.click();
};

// 列名と項目からボード表示を描き、表形式に切り替えて絞り込む（正常系）
test("test_normal", async () => {
  // 準備・実行
  const element = await drawView();
  // 検証: ボードの 3 列と切り替え
  expect(element.querySelectorAll(":scope > .mdmark")).toHaveLength(1);
  expect(element.querySelectorAll(".mdmark-view-column")).toHaveLength(3);
  expect(element.querySelector(".mdmark-view-switch")).not.toBeNull();
  // 検証: HTML の文字は文字のまま出す
  expect(element.querySelector("script")).toBeNull();
  expect(element.textContent).toContain("<script>alert(1)</script>設計");
  // 実行: 表形式に切り替えて担当で絞り込む
  showTable(element);
  expect(shownKeys(element)).toEqual(["T1", "T2", "T3", "T4", "T5"]);
  filterOwner({ element, name: "佐藤" });
  // 検証
  expect(shownKeys(element)).toEqual(["T1", "T4"]);
  // 実行: 項目を指定し直す
  element.items = [...items()];
  await vi.waitFor(() => {
    expect(shownKeys(element)).toEqual(["T1", "T4"]);
  });
  // 検証: 表形式と絞り込みの選択が残る
  expect(element.querySelector<HTMLElement>(".mdmark-view-table")?.hidden).toBe(
    false,
  );
});

// 項目を押すか、フォーカスして Enter を押すと、項目の押下のイベントを送信する（正常系）
test("test_normal_when_item_clicked", async () => {
  // 準備
  const element = await drawView();
  const keys: string[] = [];
  element.addEventListener("mdmark-item-click", (event) => {
    keys.push(event.detail.key);
  });
  // 実行: ボードの T2 の項目を押す
  element
    .querySelector<HTMLElement>('.mdmark-view-card[data-key="T2"]')
    ?.click();
  // 検証
  expect(keys).toEqual(["T2"]);
  // 実行: 表形式の T3 の行にフォーカスして Enter を押す
  showTable(element);
  element
    .querySelector<HTMLElement>('.mdmark-view-table tr[data-key="T3"]')
    ?.focus();
  await userEvent.keyboard("{Enter}");
  // 検証
  expect(keys).toEqual(["T2", "T3"]);
  // 実行: 切り替え・並べ替え・絞り込みのボタンを押す
  element
    .querySelector<HTMLButtonElement>(
      '.mdmark-view-switch button[data-mode="board"]',
    )
    ?.click();
  showTable(element);
  element.querySelector<HTMLButtonElement>(".mdmark-sort")?.click();
  element.querySelector<HTMLButtonElement>(".mdmark-filter")?.click();
  // 検証: 届かない
  expect(keys).toEqual(["T2", "T3"]);
});

// 指定に誤りがあると、例外を投げずに要素の中へ通知ブロックを配置する（異常系）
test("test_error_when_data_invalid", async () => {
  // 準備
  await loadBuilt();
  const cases: Array<{ assign: (element: ViewElement) => void; name: string }> =
    [
      {
        assign: (element) => {
          element.items = "T1";
        },
        name: "items",
      },
      {
        assign: (element) => {
          element.items = [items()[0], { ...items()[1], key: "T1" }];
        },
        name: "items[1].key",
      },
      {
        assign: (element) => {
          element.items = items();
          element.group = "優先度";
        },
        name: "group",
      },
      {
        assign: (element) => {
          element.items = items();
          Object.assign(element, { fill: "yes" });
        },
        name: "fill",
      },
      ...[
        { scrollPosition: "top", name: "scrollPosition" },
        { scrollPosition: { key: "a" }, name: "scrollPosition.key" },
        { scrollPosition: { resetKey: 1 }, name: "scrollPosition.resetKey" },
      ].map(({ scrollPosition, name }) => ({
        assign: (element: ViewElement) => {
          element.items = items();
          Object.assign(element, { scrollPosition });
        },
        name,
      })),
    ];
  for (const { assign, name } of cases) {
    const element = place(
      document.createElement("mdmark-view") satisfies ViewElement,
    );
    element.columns = ["タイトル", "状態", "担当"];
    // 実行
    expect(() => {
      assign(element);
    }).not.toThrow();
    // 検証
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-notice")).not.toBeNull();
    });
    const notice = element.querySelector(".mdmark-notice");
    expect(notice?.getAttribute("role")).toBe("status");
    expect(notice?.textContent).toContain("この箇所を表示できません");
    expect(notice?.innerHTML).toContain(`<code>${name}</code>`);
    expect(element.parentElement?.querySelector(".after")?.textContent).toBe(
      "後ろの段落",
    );
    // 実行: 正しい指定を代入し直す
    element.items = items();
    element.group = "状態";
    Object.assign(element, { fill: undefined, scrollPosition: undefined });
    // 検証
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-view")).not.toBeNull();
    });
    expect(element.querySelector(".mdmark-notice")).toBeNull();
  }
});

// カードの中身をアプリの関数が描き、選択中の項目をカードと行で示す。カードの中のボタンでは項目の押下を送信しない（正常系（カードの中身を差し替えて選択中の項目を示す））
test("test_normal_when_card_rendered", async () => {
  // 準備
  await loadBuilt();
  const element = place(
    document.createElement("mdmark-view") satisfies ViewElement & {
      renderCard?: ((item: MdmarkViewItem) => Node | string) | undefined;
      selected?: string | undefined;
    },
  );
  const rendered: MdmarkViewItem[] = [];
  const keys: string[] = [];
  element.addEventListener("mdmark-item-click", (event) => {
    keys.push(event.detail.key);
  });
  // 実行
  element.columns = ["タイトル", "状態", "担当"];
  element.items = items();
  element.group = "状態";
  element.filter = { 担当: "select" };
  element.renderCard = (item) => {
    rendered.push(item);
    const card = document.createElement("div");
    card.className = "app-card";
    const title = document.createElement("span");
    title.textContent = String(item.values["タイトル"]);
    const star = document.createElement("button");
    star.type = "button";
    star.className = "app-star";
    star.textContent = "★";
    card.append(title, star);
    return card;
  };
  element.selected = "T2";
  await vi.waitFor(() => {
    expect(element.querySelectorAll("div.app-card")).toHaveLength(5);
  });
  const cardOf = (key: string): HTMLElement => {
    const card = element.querySelector<HTMLElement>(
      `.mdmark-view-card[data-key="${key}"]`,
    );
    if (!card) {
      throw new Error(`カードが無い: ${key}`);
    }
    return card;
  };
  const current = (): string[] =>
    [
      ...element.querySelectorAll<HTMLElement>(
        '.mdmark-view-card[aria-current="true"]',
      ),
    ].map((card) => card.dataset["key"] ?? "");
  const selectedRows = (): string[] =>
    [
      ...element.querySelectorAll<HTMLElement>(
        '.mdmark-view-table tr[aria-selected="true"]',
      ),
    ].map((row) => row.dataset["key"] ?? "");
  // 検証: 差し替えたカード
  for (const item of items()) {
    expect(cardOf(item.key).querySelectorAll("div.app-card")).toHaveLength(1);
    expect(rendered.find((value) => value.key === item.key)).toEqual(item);
  }
  expect(current()).toEqual(["T2"]);
  // 実行・検証: カードの中のボタンでは項目の押下は届かない
  cardOf("T1").querySelector<HTMLButtonElement>(".app-star")?.click();
  expect(keys).toEqual([]);
  // 実行・検証: 表形式の選択中の行
  showTable(element);
  expect(selectedRows()).toEqual(["T2"]);
  // 実行: 選択中を T3 に移す
  element.selected = "T3";
  await vi.waitFor(() => {
    expect(selectedRows()).toEqual(["T3"]);
  });
  // 検証: 表示していたビューのまま
  expect(element.querySelector<HTMLElement>(".mdmark-view-table")?.hidden).toBe(
    false,
  );
  expect(current()).toEqual(["T3"]);
});

/** ボードの列の名前・件数・0 件の文言を、並んだ順に返却する */
const boardColumns = (
  element: HTMLElement,
): Array<{ name: string; count: string; empty: string | undefined }> =>
  [...element.querySelectorAll<HTMLElement>(".mdmark-view-column")].map(
    (column) => ({
      name: column.querySelector(".mdmark-view-column-name")?.textContent ?? "",
      count:
        column.querySelector(".mdmark-view-column-count")?.textContent ?? "",
      empty:
        column.querySelector(".mdmark-view-column-empty")?.textContent ??
        undefined,
    }),
  );

// 列の値の配列の順に列を並べ、0 件の列と 0 件の文言を出し、配列に無い値の列を後ろに並べる（正常系（列の並びと 0 件の列））
test("test_normal_when_columns_ordered", async () => {
  // 準備
  await loadBuilt();
  const element = place(
    document.createElement("mdmark-view") satisfies ViewElement & {
      order?: string[] | undefined;
      columnEmptyText?: Record<string, string> | undefined;
    },
  );
  const withHold = [
    ...items().filter((item) => item.values["状態"] !== "進行中"),
    { key: "T6", values: { タイトル: "待機", 状態: "保留", 担当: "田中" } },
  ];
  // 実行
  element.columns = ["タイトル", "状態", "担当"];
  element.items = withHold;
  element.group = "状態";
  element.order = ["未着手", "進行中", "完了"];
  element.columnEmptyText = { 進行中: "この工程の項目はありません。" };
  await vi.waitFor(() => {
    expect(element.querySelectorAll(".mdmark-view-column")).toHaveLength(4);
  });
  // 検証: order の順・0 件の列・order に無い値の列
  expect(boardColumns(element)).toEqual([
    { name: "未着手", count: "2", empty: undefined },
    { name: "進行中", count: "0", empty: "この工程の項目はありません。" },
    { name: "完了", count: "1", empty: undefined },
    { name: "保留", count: "1", empty: undefined },
  ]);
  // 実行: 表形式に切り替える
  showTable(element);
  // 検証: 行は項目の順のまま
  expect(shownKeys(element)).toEqual(withHold.map((item) => item.key));
});

// 切り替えと絞り込みのドロワーを出さず、要素の幅がしきい値以下のとき列を縦に並べる（正常系（切り替えと絞り込みを出さない・狭い幅で縦に並べる））
test("test_normal_when_controls_hidden_and_stacked", async () => {
  // 準備
  await loadBuilt();
  const element = place(
    document.createElement("mdmark-view") satisfies ViewElement & {
      viewSwitch?: boolean | undefined;
      filterDrawer?: boolean | undefined;
      stackMaxWidth?: number | undefined;
    },
  );
  element.style.display = "block";
  element.style.width = "1000px";
  // 実行
  element.columns = ["タイトル", "状態", "担当"];
  element.items = items();
  element.group = "状態";
  element.filter = { 担当: "select" };
  element.viewSwitch = false;
  element.filterDrawer = false;
  element.stackMaxWidth = 767;
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-view-board")).not.toBeNull();
  });
  const board = (): HTMLElement => {
    const found = element.querySelector<HTMLElement>(".mdmark-view-board");
    if (!found) {
      throw new Error("ボードが無い");
    }
    return found;
  };
  const columnTops = (): number[] =>
    [...element.querySelectorAll<HTMLElement>(".mdmark-view-column")].map(
      (column) => Math.round(column.getBoundingClientRect().top),
    );
  // 検証: 切り替えと絞り込みのボタンが無く、ボードだけがある
  expect(element.querySelector(".mdmark-view-switch")).toBeNull();
  expect(element.querySelector(".mdmark-filter")).toBeNull();
  expect(element.querySelector<HTMLElement>(".mdmark-view-table")?.hidden).toBe(
    true,
  );
  expect(board().hidden).toBe(false);
  expect(new Set(columnTops()).size).toBe(1);
  // 実行: カードにフォーカスして幅を 600px にする
  const card = element.querySelector<HTMLElement>(
    '.mdmark-view-card[data-key="T2"]',
  );
  card?.focus();
  element.style.width = "600px";
  // 検証: 縦に 1 列に並び、横のスクロールが無い
  await vi.waitFor(() => {
    expect(board().classList.contains("is-stacked")).toBe(true);
  });
  const tops = columnTops();
  expect(tops).toEqual([...tops].sort((...[a, b]) => a - b));
  expect(new Set(tops).size).toBe(tops.length);
  expect(board().scrollWidth).toBeLessThanOrEqual(board().clientWidth);
  expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
  // 実行: 幅を 1000px に戻す
  element.style.width = "1000px";
  // 検証: 横に並び、フォーカスを持ったまま
  await vi.waitFor(() => {
    expect(board().classList.contains("is-stacked")).toBe(false);
  });
  expect(new Set(columnTops()).size).toBe(1);
  expect(document.activeElement).toBe(card);
});

/** `target` の中心から左へ `dx` だけポインターを動かして離す */
const dragLeft = ({ target, dx }: { target: Element; dx: number }): void => {
  const rect = target.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + Math.min(rect.height / 2, 10);
  const fire = ({ type, at }: { type: string; at: number }): void => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: at,
        clientY: y,
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        pointerId: 1,
        isPrimary: true,
        pointerType: "mouse",
      }),
    );
  };
  fire({ type: "pointerdown", at: x });
  fire({ type: "pointermove", at: x - dx / 2 });
  fire({ type: "pointermove", at: x - dx });
  fire({ type: "pointerup", at: x - dx });
};

// ボードの背景のドラッグで横にスクロールし、ドラッグでは項目の押下を送信しない（正常系（背景のドラッグで横にスクロールする））
test("test_normal_when_board_dragged", async () => {
  // 準備
  await loadBuilt();
  const states = [
    "案",
    "未着手",
    "進行中",
    "確認",
    "差し戻し",
    "保留",
    "完了",
    "中止",
  ];
  const wide = (): MdmarkViewItem[] =>
    states.map((...[state, index]) => ({
      key: `T${String(index + 1)}`,
      values: {
        タイトル: `項目 ${String(index + 1)}`,
        状態: state,
        担当: "佐藤",
      },
    }));
  const drawBoard = async (
    dragScroll: boolean | undefined,
  ): Promise<{ element: ViewElement; board: HTMLElement; keys: string[] }> => {
    const element = place(
      document.createElement("mdmark-view") satisfies ViewElement & {
        dragScroll?: boolean | undefined;
      },
    );
    element.style.display = "block";
    element.style.width = "600px";
    const keys: string[] = [];
    element.addEventListener("mdmark-item-click", (event) => {
      keys.push(event.detail.key);
    });
    element.columns = ["タイトル", "状態", "担当"];
    element.items = wide();
    element.group = "状態";
    if (dragScroll !== undefined) {
      element.dragScroll = dragScroll;
    }
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-view-board")).not.toBeNull();
    });
    const board = element.querySelector<HTMLElement>(".mdmark-view-board");
    if (!board) {
      throw new Error("ボードが無い");
    }
    return { element, board, keys };
  };
  const { element, board, keys } = await drawBoard(true);
  const background = element.querySelector(".mdmark-view-column");
  if (!background) {
    throw new Error("列が無い");
  }
  expect(board.scrollWidth).toBeGreaterThan(board.clientWidth + 200);
  // 実行: 列の背景を左へ 200px 動かす
  dragLeft({ target: background, dx: 200 });
  // 検証
  expect(board.scrollLeft).toBe(200);
  // 実行: 3px だけ動かして離す
  dragLeft({ target: background, dx: 3 });
  // 検証: スクロールしない
  expect(board.scrollLeft).toBe(200);
  // 実行: カードを押して 200px 動かして離す（押下はボードへ届く）
  const card = element.querySelector<HTMLElement>(
    '.mdmark-view-card[data-key="T5"]',
  );
  if (!card) {
    throw new Error("カードが無い");
  }
  dragLeft({ target: card, dx: 200 });
  board.click();
  // 検証: スクロールせず、項目の押下は届かない
  expect(board.scrollLeft).toBe(200);
  expect(keys).toEqual([]);
  // 実行: 動かさずにカードを押して離す
  card.click();
  // 検証: 1 回届く
  expect(keys).toEqual(["T5"]);
  // 実行: dragScroll を持たない要素で背景を動かす
  const plain = await drawBoard(undefined);
  const plainBackground = plain.element.querySelector(".mdmark-view-column");
  if (!plainBackground) {
    throw new Error("列が無い");
  }
  dragLeft({ target: plainBackground, dx: 200 });
  // 検証: スクロールしない
  expect(plain.board.scrollLeft).toBe(0);
});

/** 名前・状態の 2 列と 6 件。状態は上から 完了・保留・未着手・進行中・停止中・未着手 */
const sortOrderItems = (): MdmarkViewItem[] =>
  ["完了", "保留", "未着手", "進行中", "停止中", "未着手"].map(
    (...[state, index]) => ({
      key: `R${String(index + 1)}`,
      values: { 名前: `R${String(index + 1)}`, 状態: state },
    }),
  );

/** 値ごとの並べ替えの順 */
const SORT_ORDER = { 状態: { 未着手: 1, 停止中: 2, 進行中: 3, 完了: 4 } };

/** 表形式の見出しのうち、位置の列の並べ替えのボタンと見出しを返却する */
const sortHead = ({
  element,
  index,
}: {
  element: HTMLElement;
  index: number;
}): { head: HTMLElement; button: HTMLButtonElement } => {
  const head = element.querySelectorAll<HTMLElement>(
    ".mdmark-view-table thead th",
  )[index];
  const button = head?.querySelector<HTMLButtonElement>("button.mdmark-sort");
  if (!head || !button) {
    throw new Error(`${String(index)} 番目の列の並べ替えのボタンが無い`);
  }
  return { head, button };
};

// sortOrder の列を表形式で番号の順に並べ、番号の無い値を向きによらず末尾に並べる（正常系（ビューの列に並べ替えの順を指定する））
test("test_normal_when_sort_order_specified", async () => {
  // 準備
  await loadBuilt();
  const element = place(
    document.createElement("mdmark-view") satisfies ViewElement,
  );
  Object.assign(element, {
    columns: ["名前", "状態"],
    items: sortOrderItems(),
    default: "table",
    sortOrder: SORT_ORDER,
  });
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-view-table")).not.toBeNull();
  });
  const state = sortHead({ element, index: 1 });
  // 実行・検証: 状態の列の見出しを 2 回押す
  state.button.click();
  expect(state.head.getAttribute("aria-sort")).toBe("descending");
  expect(shownKeys(element)).toEqual(["R1", "R4", "R5", "R3", "R6", "R2"]);
  state.button.click();
  expect(state.head.getAttribute("aria-sort")).toBe("ascending");
  expect(shownKeys(element)).toEqual(["R3", "R6", "R5", "R4", "R1", "R2"]);
  // 実行・検証: sortOrder を指定しない名前の列は、指定しないときと同じく並べる
  const name = sortHead({ element, index: 0 });
  name.button.click();
  expect(name.head.getAttribute("aria-sort")).toBe("descending");
  expect(shownKeys(element)).toEqual(["R6", "R5", "R4", "R3", "R2", "R1"]);
});

// 読み込めない sortOrder を代入すると、例外を投げずに要素の中へ通知ブロックを配置する（異常系（ビューの並べ替えの順の誤り））
test("test_error_when_sort_order_invalid", async () => {
  // 準備
  await loadBuilt();
  const cases: unknown[] = [
    { 状態: { 未着手: 1, 完了: "4" } },
    { 優先度: { 高: 1 } },
  ];
  for (const sortOrder of cases) {
    const element = place(
      document.createElement("mdmark-view") satisfies ViewElement,
    );
    // 実行
    expect(() =>
      Object.assign(element, {
        columns: ["名前", "状態"],
        items: sortOrderItems(),
        default: "table",
        sortOrder,
      }),
    ).not.toThrow();
    // 検証
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-notice")).not.toBeNull();
    });
    const notice = element.querySelector(".mdmark-notice");
    expect(notice?.textContent).toContain("この箇所を表示できません");
    expect(notice?.innerHTML).toContain("<code>sortOrder</code>");
    expect(element.querySelector(".mdmark-view")).toBeNull();
    expect(element.parentElement?.querySelector(".after")?.textContent).toBe(
      "後ろの段落",
    );
  }
});

/** 要素の高さに収める確認の項目: 40 件を 5 種の状態に分け、`未着手` に 20 件を偏らせる */
const fillItems = (): MdmarkViewItem[] =>
  Array.from({ length: 40 }, (...[, index]) => ({
    key: `F${String(index + 1)}`,
    values: {
      タイトル: `項目 ${String(index + 1)}`,
      状態:
        index < 20
          ? "未着手"
          : (["進行中", "確認", "保留", "完了"][index % 4] ?? ""),
      担当: "佐藤",
    },
  }));

/** アプリの CSS で `css` の大きさを決めた <mdmark-view> に、40 件の項目を描く */
const drawSized = async ({
  className,
  css,
  fill,
  extra = {},
}: {
  className: string;
  css: string;
  fill: boolean;
  /** 加える指定・上書きする指定 */
  extra?: Record<string, unknown>;
}): Promise<HTMLElement> => {
  await loadBuilt();
  const element = document.createElement("mdmark-view");
  element.className = className;
  place(element);
  const style = document.createElement("style");
  style.textContent = `.${className} { ${css} }`;
  element.before(style);
  Object.assign(element, {
    columns: ["タイトル", "状態", "担当"],
    items: fillItems(),
    group: "状態",
    dragScroll: true,
    stackMaxWidth: 600,
    ...(fill ? { fill } : {}),
    ...extra,
  });
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-view-board")).not.toBeNull();
  });
  return element;
};

/** 要素の中の、セレクターに合う最初の要素 */
const partOf = ({
  element,
  selector,
}: {
  element: HTMLElement;
  selector: string;
}): HTMLElement => {
  const part = element.querySelector<HTMLElement>(selector);
  if (!part) {
    throw new Error(`${selector} が無い`);
  }
  return part;
};

/** 要素の上端・下端の、画面の中の位置 */
const edges = (element: Element): { top: number; bottom: number } => {
  const { top, bottom } = element.getBoundingClientRect();
  return { top, bottom };
};

/** `inner` が `outer` の上端と下端の間に入る（1px 未満の丸めの差を許す） */
const expectInside = ({
  inner,
  outer,
}: {
  inner: Element;
  outer: Element;
}): void => {
  expect(edges(inner).top).toBeGreaterThanOrEqual(edges(outer).top - 1);
  expect(edges(inner).bottom).toBeLessThanOrEqual(edges(outer).bottom + 1);
};

// ボードと表形式の表を要素の高さに収め、中でスクロールさせる（正常系（要素の高さに収める））
test("test_normal_when_filled", async () => {
  // 準備・実行: 高さを決めた要素・fill を持たない要素・高さを決めない要素に描く
  const element = await drawSized({
    className: "app-filled",
    css: "width: 800px; height: 400px;",
    fill: true,
  });
  const plain = await drawSized({
    className: "app-plain",
    css: "display: block; width: 800px; height: 400px;",
    fill: false,
  });
  const free = await drawSized({
    className: "app-free",
    css: "width: 800px;",
    fill: true,
  });
  const board = () => partOf({ element, selector: ".mdmark-view-board" });
  const card = (key: string) =>
    partOf({ element, selector: `.mdmark-view-card[data-key="${key}"]` });
  // 検証: ボードが要素の高さに収まり、中で縦と横にスクロールする
  expect(edges(board()).bottom).toBeLessThanOrEqual(edges(element).bottom + 1);
  expect(board().scrollHeight).toBeGreaterThan(board().clientHeight);
  expect(board().scrollWidth).toBeGreaterThan(board().clientWidth);
  board().scrollTop = board().scrollHeight;
  expectInside({ inner: card("F20"), outer: element });
  // 実行・検証: 背景のドラッグは横にのみスクロールする
  board().scrollTo(0, 100);
  dragLeft({
    target: partOf({ element, selector: ".mdmark-view-column" }),
    dx: 200,
  });
  expect(board().scrollLeft).toBe(200);
  expect(board().scrollTop).toBe(100);
  // 実行・検証: 右端と下端までスクロールし、items を指定し直してもスクロールの位置を保つ
  board().scrollTo(board().scrollWidth, board().scrollHeight);
  const before = { top: board().scrollTop, left: board().scrollLeft };
  expect(before.top).toBeGreaterThan(0);
  expect(before.left).toBeGreaterThan(0);
  const drawn = board();
  Object.assign(element, { items: fillItems() });
  await vi.waitFor(() => {
    expect(board()).not.toBe(drawn);
  });
  expect({ top: board().scrollTop, left: board().scrollLeft }).toEqual(before);
  // 実行・検証: 幅 500px では列を縦に並べ、中で縦にのみスクロールする
  element.style.width = "500px";
  await vi.waitFor(() => {
    expect(board().classList.contains("is-stacked")).toBe(true);
  });
  const columns = [...element.querySelectorAll(".mdmark-view-column")];
  expect(columns).toHaveLength(5);
  expect(new Set(columns.map((column) => edges(column).top)).size).toBe(5);
  expect(
    new Set(columns.map((column) => column.getBoundingClientRect().left)).size,
  ).toBe(1);
  expect(edges(board()).bottom).toBeLessThanOrEqual(edges(element).bottom + 1);
  expect(board().scrollWidth).toBeLessThanOrEqual(board().clientWidth);
  board().scrollTop = board().scrollHeight;
  const lastCard = [
    ...element.querySelectorAll(".mdmark-view-column:last-child li"),
  ].at(-1);
  if (!lastCard) {
    throw new Error("最後の列に項目が無い");
  }
  expectInside({ inner: lastCard, outer: element });
  // 実行・検証: 表形式では表の中でスクロールし、見出し行が表を包む要素の上端に留まる
  element.style.width = "";
  showTable(element);
  const area = partOf({ element, selector: ".mdmark-table-scroll" });
  await vi.waitFor(() => {
    expect(area.scrollHeight).toBeGreaterThan(area.clientHeight);
  });
  expect(edges(area).bottom).toBeLessThanOrEqual(edges(element).bottom + 1);
  area.scrollTop = area.scrollHeight;
  expectInside({
    inner: partOf({ element, selector: 'tbody tr[data-key="F40"]' }),
    outer: element,
  });
  await vi.waitFor(() => {
    const head = partOf({ element, selector: "thead th" });
    expect(Math.abs(edges(head).top - edges(area).top)).toBeLessThanOrEqual(1);
  });
  // 検証: fill を持たない要素のボードは中身の高さまで伸び、高さを決めない要素のボードも同じ高さになる
  const plainBoard = partOf({
    element: plain,
    selector: ".mdmark-view-board",
  });
  const freeBoard = partOf({ element: free, selector: ".mdmark-view-board" });
  expect(plainBoard.offsetHeight).toBeGreaterThan(400);
  expect(plainBoard.scrollHeight).toBeLessThanOrEqual(plainBoard.clientHeight);
  expect(freeBoard.offsetHeight).toBe(plainBoard.offsetHeight);
});

/** 幅 800px に収まらない 12 列の列名 */
const WIDE_COLUMNS = [
  "タイトル",
  "状態",
  ...Array.from({ length: 10 }, (...[, index]) => `列${String(index + 3)}`),
];

/** 12 列の値を持つ `count` 件の項目 */
const wideItems = (count: number): MdmarkViewItem[] =>
  Array.from({ length: count }, (...[, index]) => ({
    key: `W${String(index + 1)}`,
    values: Object.fromEntries(
      WIDE_COLUMNS.map((name) => [
        name,
        name === "状態"
          ? (["未着手", "進行中"][index % 2] ?? "")
          : `${name}の長い値 ${String(index + 1)}`,
      ]),
    ),
  }));

/** 幅 800px の <mdmark-view> に、12 列・`count` 件の表形式を描く。`isFilled` が真なら高さ 400px の要素に収める */
const drawWideTable = async ({
  count,
  isFilled,
}: {
  count: number;
  isFilled: boolean;
}): Promise<{ element: HTMLElement; scroller: () => HTMLElement }> => {
  await loadBuilt();
  const element = place(document.createElement("mdmark-view"));
  element.style.width = "800px";
  if (isFilled) {
    element.style.height = "400px";
  }
  Object.assign(element, {
    columns: WIDE_COLUMNS,
    items: wideItems(count),
    group: "状態",
    default: "table",
    ...(isFilled ? { fill: true } : {}),
  });
  await vi.waitFor(() => {
    expect(element.querySelector("table[data-auto-width]")).not.toBeNull();
  });
  return {
    element,
    scroller: () => partOf({ element, selector: ".mdmark-table-scroll" }),
  };
};

// 表形式の表を要素の高さに収め、表の中で縦と横にスクロールさせる（正常系（表形式の表を要素の高さに収める））
test("test_normal_when_filled_table", async () => {
  // 準備・実行: 40 件と 3 件を高さを決めた要素に、3 件を fill も高さも持たない要素に描く
  const { element, scroller } = await drawWideTable({
    count: 40,
    isFilled: true,
  });
  const few = await drawWideTable({ count: 3, isFilled: true });
  const plain = await drawWideTable({ count: 3, isFilled: false });
  const position = () => ({
    left: scroller().scrollLeft,
    top: scroller().scrollTop,
  });
  /** 同じ項目を指定し直し、描き直しを待つ */
  const reassign = async (): Promise<void> => {
    const drawn = scroller();
    Object.assign(element, { items: wideItems(40) });
    await vi.waitFor(() => {
      expect(scroller()).not.toBe(drawn);
      expect(element.querySelector("table[data-auto-width]")).not.toBeNull();
    });
  };
  // 検証: 表が要素の高さに収まり、表の中で縦と横にはみ出す。区画は縦にスクロールしない
  expect(edges(scroller()).bottom).toBeLessThanOrEqual(
    edges(element).bottom + 1,
  );
  expect(scroller().scrollHeight).toBeGreaterThan(scroller().clientHeight);
  expect(scroller().scrollWidth).toBeGreaterThan(scroller().clientWidth);
  const area = partOf({ element, selector: ".mdmark-view-table" });
  expect(area.scrollHeight).toBeLessThanOrEqual(area.clientHeight);
  // 実行・検証: 縦と横にスクロールしても、見出し行が上端に留まる
  const scrolled = { left: 300, top: 700 };
  scroller().scrollTo(scrolled);
  await vi.waitFor(() => {
    const head = partOf({ element, selector: "thead th" });
    expect(position()).toEqual(scrolled);
    expect(
      Math.abs(edges(head).top - edges(scroller()).top),
    ).toBeLessThanOrEqual(1);
  });
  // 実行・検証: 項目を指定し直してもスクロールの位置を保つ
  await reassign();
  expect(position()).toEqual(scrolled);
  // 検証: 3 件の表は縦にはみ出さず、fill を持たない表と同じ高さになる
  expect(few.scroller().scrollHeight).toBeLessThanOrEqual(
    few.scroller().clientHeight,
  );
  expect(
    Math.abs(few.scroller().offsetHeight - plain.scroller().offsetHeight),
  ).toBeLessThanOrEqual(1);
  // 実行・検証: 並べ替えると縦を先頭へ戻し、項目を指定し直しても先頭のままにする
  partOf({ element, selector: "thead .mdmark-sort" }).click();
  expect(position()).toEqual({ left: 300, top: 0 });
  await reassign();
  expect(position()).toEqual({ left: 300, top: 0 });
});

/** 代入して、`area` の要素が置き換わるまで待つ */
const assignRedrawn = async ({
  element,
  area,
  change,
}: {
  element: HTMLElement;
  area: () => HTMLElement;
  change: Record<string, unknown>;
}): Promise<void> => {
  const drawn = area();
  Object.assign(element, change);
  await vi.waitFor(() => {
    expect(area()).not.toBe(drawn);
  });
  await nextFrames();
};

// 縦にはみ出すボードと表の端に達した後はページを動かさず、はみ出さない表の上ではページをスクロールさせる（正常系（要素の高さに収めたビューの端でスクロールを止める））
test("test_normal_when_filled_view_overscrolled_across_browsers", async () => {
  // 準備
  const css = "width: 800px; height: 400px;";
  const board = await drawSized({ className: "app-board", css, fill: true });
  const table = await drawSized({
    className: "app-table",
    css,
    fill: true,
    extra: { default: "table" },
  });
  const few = await drawSized({
    className: "app-few",
    css,
    fill: true,
    extra: { default: "table", items: fillItems().slice(0, 3) },
  });
  await prepareScrollPage(
    [board, table, few].flatMap(({ parentElement }) => parentElement ?? []),
  );
  await nextFrames();
  const boardArea = () =>
    partOf({ element: board, selector: ".mdmark-view-board" });
  const scrollerOf = (element: HTMLElement) => () =>
    partOf({ element, selector: ".mdmark-table-scroll" });
  for (const { name, gesture } of scrollGestures()) {
    // 実行・検証: 列を横に並べたボードと、縦に並べたボード
    for (const width of [800, 500]) {
      board.style.width = `${String(width)}px`;
      await vi.waitFor(() => {
        expect(boardArea().classList.contains("is-stacked")).toBe(width < 600);
      });
      await nextFrames();
      await expectHeldAtEnds({
        scroller: boardArea,
        gesture,
        label: `${name}・幅 ${String(width)}px のボード`,
      });
    }
    board.style.width = "";
    // 実行・検証: 表形式の表
    await expectHeldAtEnds({
      scroller: scrollerOf(table),
      gesture,
      label: `${name}・40 件の表`,
    });
    await expectPageScrolled({
      target: scrollerOf(few)(),
      gesture,
      label: `${name}・3 件の表`,
    });
    // 実行・検証: ボードの項目を、どの列も収まる 5 件にする
    await assignRedrawn({
      element: board,
      area: boardArea,
      change: { items: fillItems().slice(19, 24) },
    });
    expect(boardArea().scrollHeight).toBeLessThanOrEqual(
      boardArea().clientHeight,
    );
    await expectPageScrolled({
      target: boardArea(),
      gesture,
      label: `${name}・5 件のボード`,
    });
    await assignRedrawn({
      element: board,
      area: boardArea,
      change: { items: fillItems() },
    });
  }
}, 60_000);

/** 5 種の状態に同じ件数ずつ分けた、12 列の `count` 件の項目 */
const evenItems = (count: number): MdmarkViewItem[] =>
  wideItems(count).map((...[{ key, values }, index]) => ({
    key,
    values: {
      ...values,
      状態: ["未着手", "進行中", "確認", "保留", "完了"][index % 5] ?? "",
    },
  }));

// scrollPosition.resetKey が変わった場合のみ、ボードと表形式の表の縦の位置を先頭へ戻す（正常系（先頭へ戻す判定のキーを変える））
test.each([
  { mode: "board", selector: ".mdmark-view-board", item: ".mdmark-view-card" },
  { mode: "table", selector: ".mdmark-table-scroll", item: "tbody tr" },
])(
  "test_normal_when_scroll_reset_key_changed ($mode)",
  async ({ mode, selector, item }) => {
    // 準備
    const keyOf = (resetKey: string) => ({ scrollPosition: { resetKey } });
    const extra = {
      columns: WIDE_COLUMNS,
      items: evenItems(90),
      default: mode,
      ...keyOf("a"),
    };
    const element = await drawSized({
      className: "app-reset",
      css: "width: 800px; height: 400px;",
      fill: true,
      extra,
    });
    const area = () => partOf({ element, selector });
    const position = () => ({
      left: area().scrollLeft,
      top: area().scrollTop,
    });
    const scrolled = { left: 200, top: 500 };
    /** スクロールしてから代入し、代入の後の位置を確認する */
    const check = async ({
      change,
      top,
      label,
    }: {
      change: Record<string, unknown>;
      top: number;
      label: string;
    }): Promise<void> => {
      area().scrollTo(scrolled);
      await nextFrames();
      expect(position(), `${label}（代入の前）`).toEqual(scrolled);
      await assignRedrawn({ element, area, change });
      expect(position(), label).toEqual({ left: scrolled.left, top });
    };
    // 実行・検証: resetKey が同じ間は位置を保ち、変わると縦を先頭へ戻す
    await check({
      change: { items: evenItems(60) },
      top: 500,
      label: "60 件のみ",
    });
    await check({
      change: { items: evenItems(90), ...keyOf("b") },
      top: 0,
      label: "90 件と b",
    });
    await check({ change: keyOf("c"), top: 0, label: "c のみ" });
    await check({
      change: { items: evenItems(91), ...keyOf("c") },
      top: 500,
      label: "91 件と、同じ c の別のオブジェクト",
    });
    // 実行・検証: 最後の項目のフォーカスを保ち、項目の位置へスクロールしない
    const last = () => partOf({ element, selector: `${item}[data-key="W91"]` });
    last().focus();
    expect(document.activeElement).toBe(last());
    await check({ change: keyOf("d"), top: 0, label: "d とフォーカス" });
    expect(document.activeElement).toBe(last());
    // 準備: fill を省いたビューを配置し、ページとビューをスクロールする
    const plain = await drawSized({
      className: "app-reset-plain",
      css: "display: block; width: 800px;",
      fill: false,
      extra,
    });
    await prepareScrollPage(plain.parentElement ? [plain.parentElement] : []);
    const plainArea = () => partOf({ element: plain, selector });
    window.scrollTo(0, 600);
    plainArea().scrollLeft = 200;
    await nextFrames();
    const place = () => [window.scrollY, plainArea().scrollLeft];
    expect(place()).toEqual([600, 200]);
    // 実行
    await assignRedrawn({
      element: plain,
      area: plainArea,
      change: keyOf("b"),
    });
    // 検証
    expect(place()).toEqual([600, 200]);
  },
  60_000,
);

/** 要素の幅を変えて、描画の更新を 2 回待つ */
const resizeElement = async ({
  element,
  width,
}: {
  element: HTMLElement;
  width: number;
}): Promise<void> => {
  element.style.width = `${String(width)}px`;
  for (let i = 0; i < 2; i += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** `low`（条件を満たさない幅）と `high`（満たす幅）の間を二分し、条件を満たす最小の要素の幅を探す */
const smallestWidth = async ({
  element,
  low,
  high,
  holds,
}: {
  element: HTMLElement;
  low: number;
  high: number;
  holds: () => boolean;
}): Promise<number> => {
  let [no, yes] = [low, high];
  while (yes - no > 1) {
    const middle = Math.floor((no + yes) / 2);
    await resizeElement({ element, width: middle });
    if (holds()) {
      yes = middle;
    } else {
      no = middle;
    }
  }
  return yes;
};

// 要素の高さに収めた表形式の表を、1 列の幅の上限を適用する前と後の境目の幅でも、列の幅の計算を繰り返さずに描く（正常系（要素の高さに収めた表を境目の幅で描く））
test("test_normal_when_filled_table_at_boundary_widths", async () => {
  // 準備
  const element = await drawSized({
    className: "app-boundary",
    css: "height: 400px;",
    fill: true,
  });
  Object.assign(element, {
    columns: ["タイトル", "状態"],
    items: fillItems().map((item) => ({
      ...item,
      values: { タイトル: "あ".repeat(120), 状態: item.values["状態"] ?? "" },
    })),
  });
  await vi.waitFor(() => {
    expect(element.textContent).toContain("あ".repeat(120));
  });
  showTable(element);
  await vi.waitFor(() => {
    expect(element.querySelector("table[data-auto-width]")).not.toBeNull();
    expect(element.querySelectorAll("thead th")).toHaveLength(2);
  });
  const scroller = partOf({ element, selector: ".mdmark-table-scroll" });
  const heads = [...element.querySelectorAll<HTMLElement>("thead th")];
  const title = partOf({ element, selector: "thead th" });
  const fits = (): boolean => scroller.scrollWidth <= scroller.clientWidth;
  const capped = (): boolean => title.classList.contains("is-capped");
  // 前提: 狭い幅でははみ出し、広い幅では上限を適用せずに収まる
  await resizeElement({ element, width: 300 });
  expect([fits(), capped()]).toEqual([false, true]);
  await resizeElement({ element, width: 2200 });
  expect([fits(), capped()]).toEqual([true, false]);
  const range = { element, low: 300, high: 2200 };
  const boundaries = [
    await smallestWidth({ ...range, holds: () => !capped() }),
    await smallestWidth({ ...range, holds: fits }),
  ];
  const outside = document.createElement("button");
  const pressed = vi.fn();
  outside.addEventListener("click", pressed);
  element.before(outside);
  const autoWidths = (): string[] =>
    heads.map((head) => head.style.getPropertyValue("--mdmark-auto-width"));
  for (const width of boundaries.flatMap((boundary) => [
    boundary - 1,
    boundary,
    boundary + 1,
  ])) {
    // 実行: 境目から離れた幅から、境目の幅へ変える
    await resizeElement({ element, width: width + 40 });
    let last = autoWidths();
    const changes = heads.map(() => 0);
    const observer = new MutationObserver(() => {
      const next = autoWidths();
      next.forEach((...[value, column]) => {
        if (value !== last[column]) {
          changes[column] = (changes[column] ?? 0) + 1;
        }
      });
      last = next;
    });
    observer.observe(element, {
      attributes: true,
      attributeFilter: ["style"],
      subtree: true,
    });
    const started = performance.now();
    await resizeElement({ element, width });
    pressed.mockClear();
    outside.click();
    const elapsed = performance.now() - started;
    await resizeElement({ element, width });
    observer.disconnect();
    // 検証
    const label = `${String(width)}px（境目 ${boundaries.join("・")}px）`;
    expect(pressed, label).toHaveBeenCalledTimes(1);
    expect(elapsed, label).toBeLessThan(1000);
    expect(Math.max(...changes), label).toBeLessThanOrEqual(1);
    expect(edges(scroller).bottom, label).toBeLessThanOrEqual(
      edges(element).bottom + 1,
    );
    expect(scroller.scrollHeight, label).toBeGreaterThan(scroller.clientHeight);
  }
});

/** 印刷の表示（`print` のメディア）に切り替え、元に戻す関数を返却する */
const emulatePrint = async (): Promise<() => Promise<void>> => {
  const session = cdp();
  await session.send("Emulation.setEmulatedMedia", { media: "print" });
  return async () => {
    await session.send("Emulation.setEmulatedMedia", { media: "" });
  };
};

// 印刷では要素の高さの制限を解除し、全ての項目を後ろの内容と重ねずに出す（正常系（要素の高さに収めたビューを印刷する））
test("test_normal_when_filled_view_printed", async () => {
  // 準備
  const element = await drawSized({
    className: "app-printed",
    css: "width: 800px; height: 400px; max-height: 400px;",
    fill: true,
  });
  const after = element.parentElement?.querySelector(".after");
  if (!after) {
    throw new Error("後ろの段落が無い");
  }
  const itemSelectors = [
    ".mdmark-view-card",
    ".mdmark-view-table tbody tr[data-key]",
  ];
  for (const selector of itemSelectors) {
    if (selector !== ".mdmark-view-card") {
      showTable(element);
    }
    expect(element.offsetHeight).toBe(400);
    // 実行
    const restore = await emulatePrint();
    try {
      // 検証: 要素が中身の高さまで伸び、全ての項目が要素の中に入る
      await vi.waitFor(() => {
        expect(element.offsetHeight).toBeGreaterThan(400);
      });
      const shown = [...element.querySelectorAll(selector)];
      expect(shown).toHaveLength(40);
      for (const item of shown) {
        expect(item.getBoundingClientRect().height).toBeGreaterThan(0);
        expectInside({ inner: item, outer: element });
      }
      expect(edges(after).top).toBeGreaterThanOrEqual(edges(element).bottom);
    } finally {
      await restore();
    }
    // 検証: 印刷の表示を終えると元の高さに戻る
    await vi.waitFor(() => {
      expect(element.offsetHeight).toBe(400);
    });
  }
});

/** フォーカスの確認の 5 件。`T5` と `done` の項目の状態は完了、ほかは未着手 */
const focusItems = ({
  without = [],
  done = [],
}: {
  /** 除く項目のキー */
  without?: string[];
  /** 完了にする項目のキー */
  done?: string[];
} = {}): MdmarkViewItem[] =>
  ["T1", "T2", "T3", "T4", "T5"]
    .filter((key) => !without.includes(key))
    .map((key) => ({
      key,
      values: {
        タイトル: `${key} のタイトル`,
        状態: key === "T5" || done.includes(key) ? "完了" : "未着手",
        担当: "佐藤",
      },
    }));

/** 文字のボタンを並べるカードの中身の描き方 */
const renderButtons =
  (...labels: string[]) =>
  (): Node => {
    const content = document.createElement("div");
    content.append(
      ...labels.map((label) => {
        const button = document.createElement("button");
        button.className = label === "削除" ? "remove" : "finish";
        button.textContent = label;
        return button;
      }),
    );
    return content;
  };

/** 描画を 2 回待つ */
const nextFrames = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        resolve();
      }),
    );
  });

/** 列の幅の計算が終わり、中身の幅が変わらなくなるまで待つ */
const settleWidth = async (area: () => Element): Promise<void> => {
  await vi.waitFor(async () => {
    const before = area().scrollWidth;
    await nextFrames();
    expect(area().scrollWidth).toBe(before);
  });
};

// items の代入の前後で、カード・カードの中のボタン・切り替えのボタン・表形式の行のフォーカスを保つ（正常系（項目を代入し直してもフォーカスを保つ））
test("test_normal_when_focus_kept_on_items_assigned_across_browsers", async () => {
  // 準備
  await loadBuilt();
  const element: ViewElement & { order?: unknown; renderCard?: unknown } =
    place(document.createElement("mdmark-view"));
  const outside = placeAfter(element);
  const clicks: string[] = [];
  element.addEventListener("mdmark-item-click", ({ detail }) => {
    clicks.push(detail.key);
  });
  Object.assign(element, {
    columns: ["タイトル", "状態", "担当"],
    items: focusItems(),
    group: "状態",
    order: ["未着手", "完了"],
    filter: { 担当: "select" },
    renderCard: renderButtons("完了にする", "削除"),
  });
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-view")).not.toBeNull();
  });
  const at = selectIn(element);
  const card = (key: string) => at(`.mdmark-view-card[data-key="${key}"]`);
  const removeOf = (key: string) =>
    at(`.mdmark-view-card[data-key="${key}"] .remove`);
  const finishOf = (key: string) =>
    at(`.mdmark-view-card[data-key="${key}"] .finish`);
  const row = (key: string) => at(`.mdmark-view-table tr[data-key="${key}"]`);
  const board = at(".mdmark-view-board");
  const boardArea = () => element.querySelector(".mdmark-view-board");
  const check = (
    focusCase: Omit<FocusCase, "assign" | "replaced"> & { spec: object },
  ): Promise<void> => {
    const { spec, ...rest } = focusCase;
    return expectFocusAfter({
      scroller: boardArea,
      ...rest,
      assign: () => {
        Object.assign(element, spec);
      },
      replaced: at(".mdmark-view"),
    });
  };
  const same = { items: focusItems() };
  // 実行・検証: 同じ内容
  const boardSwitch = at('.mdmark-view-switch-item[data-mode="board"]');
  for (const [label, target] of Object.entries({
    カード: card("T2"),
    カードの中のボタン: finishOf("T2"),
    切り替えのボタン: boardSwitch,
    ボード: board,
  })) {
    await check({ label, from: target, spec: same, to: target });
  }
  // 実行・検証: 別の列へ移った項目と、無くなった項目
  await check({
    label: "T1 を完了にする",
    from: finishOf("T1"),
    spec: { items: focusItems({ done: ["T1"] }) },
    to: finishOf("T1"),
  });
  expect(
    [...element.querySelectorAll(".mdmark-view-column")].map(
      (column) => column.querySelectorAll(".mdmark-view-card").length,
    ),
  ).toEqual([3, 2]);
  for (const [name, target] of [
    ["削除", removeOf],
    ["カード", card],
  ] as const) {
    Object.assign(element, { items: focusItems({ done: ["T1"] }) });
    await vi.waitFor(() => {
      card("T2")();
    });
    for (const [removed, next] of [
      [["T2"], "T3"],
      [["T2", "T4"], "T1"],
      [["T2", "T4", "T5"], "T1"],
    ] as const) {
      await check({
        label: `${name}: ${removed.join("・")} を除く`,
        from: target(removed.at(-1) ?? ""),
        spec: { items: focusItems({ done: ["T1"], without: [...removed] }) },
        to: target(next),
      });
      if (name === "カード") {
        expect(card(next)().getAttribute("tabindex")).toBe("0");
      }
    }
  }
  // 実行・検証: フォーカスを持つボタンが無くなる
  await check({
    label: "同じ内容に戻す",
    from: removeOf("T3"),
    spec: same,
    to: removeOf("T3"),
  });
  await check({
    label: "削除を返却しない",
    spec: { renderCard: renderButtons("完了にする") },
    to: card("T3"),
  });
  // 実行・検証: 全て異なるキーと、0 件
  const replacedItems = focusItems().map((item) => ({
    ...item,
    key: `X-${item.key}`,
  }));
  await check({
    label: "全て異なるキー",
    spec: { items: replacedItems },
    to: card("X-T1"),
  });
  await check({ label: "0 件", spec: { items: [] }, to: board });
  // 実行・検証: 要素の外
  await check({
    label: "要素の外",
    from: () => outside,
    spec: same,
    to: () => outside,
  });
  // 実行・検証: 表形式（表が横にはみ出す幅にする）
  element.style.display = "block";
  element.style.width = "200px";
  showTable(element);
  const tableScroll = at(".mdmark-table-scroll");
  const sort = at(".mdmark-view-table thead .mdmark-sort");
  for (const [label, target] of Object.entries({
    表形式の行: row("T2"),
    並べ替えのボタン: sort,
  })) {
    await settleWidth(tableScroll);
    await check({
      label,
      from: target,
      spec: same,
      to: target,
      scroller: tableScroll,
    });
  }
  await check({
    label: "表形式の 0 件",
    from: row("T2"),
    spec: { items: [] },
    to: tableScroll,
    scroller: () => null,
  });
  expect(clicks).toEqual([]);
});

/** 状態ごとに指定した件数の項目 */
const stateItems = (counts: Record<string, number>): MdmarkViewItem[] =>
  Object.entries(counts).flatMap(([state, count]) =>
    Array.from({ length: count }, (...[, index]) => ({
      key: `${state}${String(index + 1)}`,
      values: {
        タイトル: `${state}の項目 ${String(index + 1)}`,
        状態: state,
        担当: "佐藤",
      },
    })),
  );

/** 状態ごとの列のボードを、`style` の大きさの <mdmark-view> に描き、届いた項目の押下のキーを合わせて返却する */
const drawStateBoard = async ({
  style = {},
  spec,
}: {
  style?: Partial<CSSStyleDeclaration>;
  spec: object;
}): Promise<{ element: ViewElement; keys: string[] }> => {
  await loadBuilt();
  const element: ViewElement = place(document.createElement("mdmark-view"));
  Object.assign(element.style, style);
  const keys: string[] = [];
  element.addEventListener("mdmark-item-click", ({ detail }) => {
    keys.push(detail.key);
  });
  Object.assign(element, {
    columns: ["タイトル", "状態", "担当"],
    group: "状態",
    ...spec,
  });
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-view-board")).not.toBeNull();
  });
  return { element, keys };
};

/** 文字 `ページ` とボタンを持つ、アプリの列の末尾の要素 */
const createFooter = (): {
  footer: HTMLElement;
  label: HTMLElement;
  button: HTMLButtonElement;
  presses: () => number;
} => {
  const footer = document.createElement("div");
  footer.className = "app-footer";
  footer.style.padding = "12px";
  const label = document.createElement("span");
  label.textContent = "ページ";
  const button = document.createElement("button");
  button.textContent = "次へ";
  const onClick = vi.fn();
  button.addEventListener("click", onClick);
  footer.append(label, button);
  return { footer, label, button, presses: () => onClick.mock.calls.length };
};

/** 値の列の要素（無ければ `undefined`） */
const columnOf = ({
  element,
  value,
}: {
  element: HTMLElement;
  value: string;
}): HTMLElement | undefined =>
  [...element.querySelectorAll<HTMLElement>(".mdmark-view-column")].find(
    (column) =>
      column.querySelector(".mdmark-view-column-name")?.textContent === value,
  );

/** 列ごとの、最後の子の中の要素（末尾の要素の差し込む場所を持たない列は空） */
const footersIn = (element: HTMLElement): Record<string, Element[]> =>
  Object.fromEntries(
    boardColumns(element).map(({ name }) => {
      const last = columnOf({ element, value: name })?.lastElementChild;
      return [
        name,
        last?.matches(".mdmark-view-column-footer") ? [...last.children] : [],
      ];
    }),
  );

/** 表示されているか */
const isShown = (element: Element): boolean =>
  element.getClientRects().length > 0;

// 列ごとに件数と末尾の要素を出し、末尾の要素の中の操作をボードの操作にしない（正常系（ボードの列ごとに件数と末尾の要素を指定する））
test("test_normal_when_board_columns_specified_across_browsers", async () => {
  // 準備
  const [a, b, c, unused] = [
    createFooter(),
    createFooter(),
    createFooter(),
    createFooter(),
  ];
  const spec = {
    items: stateItems({ 未着手: 3, 完了: 1 }),
    order: ["未着手", "進行中", "完了"],
    dragScroll: true,
    columnEmptyText: { 進行中: "項目はありません。" },
  };
  const style = { display: "block", width: "400px" };
  // 実行
  const { element, keys } = await drawStateBoard({
    style,
    spec: {
      ...spec,
      boardColumns: {
        未着手: { count: 1234, footer: a.footer },
        進行中: { count: 0, footer: b.footer },
        完了: { count: undefined, footer: c.footer },
        保留: { count: 5, footer: unused.footer },
      },
    },
  });
  const { element: plain } = await drawStateBoard({ style, spec });
  // 検証: 件数と、カードの一覧か 0 件の表示の後の末尾の要素
  const counts = () =>
    boardColumns(element).map(({ name, count }) => [name, count]);
  expect(counts()).toEqual([
    ["未着手", "1,234"],
    ["進行中", "0"],
    ["完了", "1"],
  ]);
  const expectFooters = (expected: Record<string, HTMLElement>): void => {
    const shown = footersIn(element);
    expect(Object.keys(shown)).toEqual(Object.keys(expected));
    for (const [value, footer] of Object.entries(expected)) {
      expect(shown[value], value).toHaveLength(1);
      expect(shown[value]?.[0], value).toBe(footer);
    }
  };
  expectFooters({ 未着手: a.footer, 進行中: b.footer, 完了: c.footer });
  expect(
    spec.order.map(
      (value) =>
        columnOf({ element, value })?.lastElementChild?.previousElementSibling
          ?.className,
    ),
  ).toEqual([
    "mdmark-view-cards",
    "mdmark-view-column-empty",
    "mdmark-view-cards",
  ]);
  expect(unused.footer.isConnected).toBe(false);
  // 実行・検証: 末尾の要素の中のボタンの押下と Enter
  await userEvent.click(a.button);
  expect(a.presses()).toBe(1);
  a.button.focus();
  await userEvent.keyboard("{Enter}");
  expect(a.presses()).toBe(2);
  expect(keys).toEqual([]);
  // 実行・検証: 末尾の要素の中からのドラッグではスクロールせず、列の背景からはスクロールする
  const board = partOf({ element, selector: ".mdmark-view-board" });
  board.scrollLeft = 0;
  for (const target of [a.label, a.footer]) {
    dragLeft({ target, dx: 80 });
    expect(board.scrollLeft).toBe(0);
  }
  dragLeft({
    target: partOf({ element, selector: ".mdmark-view-column" }),
    dx: 80,
  });
  expect(board.scrollLeft).toBe(80);
  // 実行・検証: 表形式では出さず、ボードに戻すと同じ要素を出す
  const footers = [a.footer, b.footer, c.footer];
  showTable(element);
  expect(footers.map(isShown)).toEqual([false, false, false]);
  partOf({
    element,
    selector: '.mdmark-view-switch button[data-mode="board"]',
  }).click();
  expect(footers.map(isShown)).toEqual([true, true, true]);
  expectFooters({ 未着手: a.footer, 進行中: b.footer, 完了: c.footer });
  expect(keys).toEqual([]);
  // 実行・検証: 末尾の要素の列を入れ替える
  Object.assign(element, {
    boardColumns: {
      未着手: { count: 1234, footer: b.footer },
      進行中: { count: 0, footer: a.footer },
      完了: { footer: c.footer },
    },
  });
  await vi.waitFor(() => {
    expectFooters({ 未着手: b.footer, 進行中: a.footer, 完了: c.footer });
  });
  // 実行・検証: 省いた値に戻す
  Object.assign(element, { boardColumns: undefined });
  await vi.waitFor(() => {
    expect(counts()).toEqual([
      ["未着手", "3"],
      ["進行中", "0"],
      ["完了", "1"],
    ]);
  });
  expect(footersIn(element)).toEqual({ 未着手: [], 進行中: [], 完了: [] });
  expect(footers.map((footer) => footer.isConnected)).toEqual([
    false,
    false,
    false,
  ]);
  // 検証: boardColumns を持たない要素の列は、見出しと、カードの一覧か 0 件の表示のみを持つ
  expect(
    [...plain.querySelectorAll(".mdmark-view-column")].map((column) =>
      [...column.children].map((child) => child.className),
    ),
  ).toEqual([
    ["mdmark-view-column-head", "mdmark-view-cards"],
    ["mdmark-view-column-head", "mdmark-view-column-empty"],
    ["mdmark-view-column-head", "mdmark-view-cards"],
  ]);
  expect(plain.innerHTML).not.toContain("mdmark-view-column-footer");
});

/** 2 つの位置の差が 1px 以内であることを確認する */
const expectNear = ({
  actual,
  expected,
  label,
}: {
  actual: number;
  expected: number;
  label: string;
}): void => {
  expect(Math.abs(actual - expected), label).toBeLessThanOrEqual(1);
};

// アプリの CSS の position: sticky で、末尾の要素を要素の高さに収めたボードの下端に留める（正常系（列の末尾の要素を要素の高さに収めたボードの下端に留める））
test("test_normal_when_board_column_footer_sticky_across_browsers", async () => {
  // 準備
  const values = ["未着手", "進行中", "完了"];
  const footers = values.map(() => {
    const { footer } = createFooter();
    Object.assign(footer.style, {
      boxSizing: "border-box",
      height: "40px",
      padding: "0",
    });
    return footer;
  });
  const appStyle = document.createElement("style");
  appStyle.textContent =
    "@media not print { .app-footer { position: sticky; bottom: 0; } }";
  document.head.append(appStyle);
  placed.push(appStyle);
  // 実行
  const { element } = await drawStateBoard({
    style: { width: "800px", height: "400px" },
    spec: {
      items: stateItems({ 未着手: 40, 完了: 2 }),
      order: values,
      fill: true,
      stackMaxWidth: 767,
      boardColumns: Object.fromEntries(
        values.map((...[value, index]) => [value, { footer: footers[index] }]),
      ),
    },
  });
  const board = () => partOf({ element, selector: ".mdmark-view-board" });
  const footerOf = (value: string): HTMLElement => {
    const footer = footers[values.indexOf(value)];
    if (!footer) {
      throw new Error(`${value} の末尾の要素が無い`);
    }
    return footer;
  };
  /** 末尾の要素の上端と、列の最後のカードか 0 件の表示の下端の間隔 */
  const gapOf = (value: string): number => {
    const last = [
      ...(columnOf({ element, value })?.querySelectorAll(
        ".mdmark-view-card, .mdmark-view-column-empty",
      ) ?? []),
    ].at(-1);
    if (!last) {
      throw new Error(`${value} の列の中身が無い`);
    }
    return edges(footerOf(value)).top - edges(last).bottom;
  };
  /** 末尾の要素の下端が、ボードの内側の下端と一致することを確認する */
  const expectAtBottom = (label: string): void => {
    const padding = Number.parseFloat(getComputedStyle(board()).paddingBottom);
    expectNear({
      actual: edges(footerOf("未着手")).bottom,
      expected: edges(board()).bottom - padding,
      label,
    });
  };
  // 検証: 収まらない列では、スクロールの位置によらずボードの下端に留まる
  expect(board().scrollHeight).toBeGreaterThan(board().clientHeight + 300);
  expectAtBottom("幅 800px");
  // 検証: 収まる列では、カードどうしと同じ間隔で中身の直後に出る
  const [first, second] = element.querySelectorAll(".mdmark-view-card");
  if (!first || !second) {
    throw new Error("カードが無い");
  }
  const cardGap = edges(second).top - edges(first).bottom;
  expect(cardGap).toBeGreaterThan(0);
  for (const value of ["進行中", "完了"]) {
    expect(gapOf(value), value).toBeGreaterThan(0);
    expectNear({ actual: gapOf(value), expected: cardGap, label: value });
  }
  board().scrollTop = 300;
  expectAtBottom("幅 800px で 300px スクロール");
  // 実行・検証: 幅 600px で列を縦に並べる
  element.style.width = "600px";
  await vi.waitFor(() => {
    expect(board().classList.contains("is-stacked")).toBe(true);
  });
  board().scrollTop = 300;
  expectAtBottom("幅 600px");
  board().scrollTop = board().scrollHeight;
  expect(gapOf("完了")).toBeGreaterThan(0);
  expectInside({ inner: footerOf("完了"), outer: board() });
  // 実行・検証: 印刷では、カードの後に全ての末尾の要素を出す
  element.style.width = "800px";
  await vi.waitFor(() => {
    expect(board().classList.contains("is-stacked")).toBe(false);
  });
  onTestFinished(() => commands.emulateMedia(null));
  await commands.emulateMedia("print");
  await vi.waitFor(() => {
    expect(element.offsetHeight).toBeGreaterThan(400);
  });
  expect(footers.map(isShown)).toEqual([true, true, true]);
  for (const value of ["未着手", "完了"]) {
    expect(gapOf(value), `印刷の ${value}`).toBeGreaterThan(0);
  }
});

/** 押した回数を状態に持つ、React のボタン */
const PressCounter = () => {
  const [presses, setPresses] = useState(0);
  return createElement(
    "button",
    {
      type: "button",
      onClick: () => {
        setPresses((count) => count + 1);
      },
    },
    `${String(presses)} 回`,
  );
};

/** `container` の中に、React の portal でボタンを描き、描いたボタンを返却する */
const drawPortalButton = async (
  container: HTMLElement,
): Promise<HTMLButtonElement> => {
  const root = createRoot(document.createElement("div"));
  onTestFinished(() => {
    root.unmount();
  });
  root.render(createPortal(createElement(PressCounter), container));
  return vi.waitFor(() => {
    const button = container.querySelector("button");
    if (!button) {
      throw new Error("portal のボタンが無い");
    }
    return button;
  });
};

// 項目や列ごとの指定を代入し直しても、末尾の要素とその中のフォーカス・状態を保つ（正常系（項目を代入し直しても列の末尾の要素とフォーカスを保つ））
test("test_normal_when_board_column_footer_kept_on_assigned_across_browsers", async () => {
  // 準備
  const { footer, button, presses } = createFooter();
  const input = document.createElement("input");
  input.value = "abc";
  // 列からはみ出すと、末尾の要素を除いたときにボードの横のスクロールの範囲が変わる
  input.style.width = "80px";
  const portalArea = document.createElement("div");
  footer.append(input, portalArea);
  const portalButton = await drawPortalButton(portalArea);
  portalButton.click();
  await vi.waitFor(() => {
    expect(portalButton.textContent).toBe("1 回");
  });
  const done = createFooter();
  const counts = { 未着手: 40, 完了: 1 };
  const { element, keys } = await drawStateBoard({
    style: { width: "300px", height: "400px" },
    spec: {
      items: stateItems(counts),
      fill: true,
      boardColumns: { 未着手: { footer }, 完了: { footer: done.footer } },
    },
  });
  const outside = placeAfter(element);
  const at = selectIn(element);
  const boardArea = () => element.querySelector(".mdmark-view-board");
  /** 代入の前後で、フォーカスとページ・ボードのスクロールの位置を保つことを確認する */
  const check = async ({
    label,
    from,
    spec,
    to,
  }: {
    label: string;
    from?: HTMLElement;
    spec: object;
    to: () => Element;
  }): Promise<void> => {
    await expectFocusAfter({
      label,
      ...(from ? { from: () => from } : {}),
      assign: () => {
        // フォーカスでスクロールした位置から、縦の途中の位置へ戻す
        partOf({ element, selector: ".mdmark-view-board" }).scrollTop = 100;
        Object.assign(element, spec);
      },
      to,
      replaced: at(".mdmark-view"),
      scroller: boardArea,
    });
    expect(boardArea()?.scrollTop, `${label}（ボードの縦の位置）`).toBe(100);
  };
  // 実行・検証: 別の項目を代入する
  const parts = [footer, button, input, portalButton];
  const changed = () => ({
    items: stateItems(counts).map((item) => ({
      ...item,
      values: { ...item.values, 担当: "鈴木" },
    })),
  });
  for (const [label, target] of Object.entries({
    ボタン: button,
    入力欄: input,
    "portal のボタン": portalButton,
  })) {
    await check({ label, from: target, spec: changed(), to: () => target });
    expect(footersIn(element)["未着手"]?.[0]).toBe(footer);
    expect(parts.map((part) => footer.contains(part))).toEqual(
      parts.map(() => true),
    );
    expect(footer.isConnected).toBe(true);
    expect(input.value).toBe("abc");
  }
  expect(element.textContent).toContain("鈴木");
  // 実行・検証: 代入の後も、登録済みの処理と portal の状態が残る
  button.click();
  expect(presses()).toBe(1);
  portalButton.click();
  await vi.waitFor(() => {
    expect(portalButton.textContent).toBe("2 回");
  });
  // 実行・検証: 末尾の要素の列を入れ替える
  await check({
    label: "列の入れ替え",
    from: button,
    spec: {
      boardColumns: { 未着手: { footer: done.footer }, 完了: { footer } },
    },
    to: () => button,
  });
  expect(footersIn(element)["完了"]?.[0]).toBe(footer);
  // 実行・検証: フォーカスを持つ要素を含む末尾の要素を除く
  await check({
    label: "末尾の要素を除く",
    spec: { boardColumns: { 未着手: { footer: done.footer } } },
    to: at(".mdmark-view-board"),
  });
  expect(footer.isConnected).toBe(false);
  // 実行・検証: 要素の外のフォーカス
  await check({
    label: "要素の外",
    from: outside,
    spec: {
      boardColumns: { 未着手: { footer }, 完了: { footer: done.footer } },
    },
    to: () => outside,
  });
  expect(keys).toEqual([]);
  // 実行・検証: ページから取り除いて戻す
  const { parentElement: parent } = element;
  element.remove();
  parent?.prepend(element);
  await vi.waitFor(() => {
    const shown = footersIn(element);
    expect(shown["未着手"]?.[0]).toBe(footer);
    expect(shown["完了"]?.[0]).toBe(done.footer);
  });
  expect(isShown(footer)).toBe(true);
});

// 列ごとの指定の誤りを通知ブロックで示し、正しい指定を代入し直すとボードを描く（異常系（ボードの列ごとの指定の誤り））
test("test_error_when_board_columns_invalid", async () => {
  // 準備
  await loadBuilt();
  const { footer } = createFooter();
  const cases: Array<{ boardColumns: unknown; name: string }> = [
    { boardColumns: [{ count: 3 }], name: "boardColumns" },
    { boardColumns: { 未着手: 5 }, name: "boardColumns.未着手" },
    ...[-1, 1.5, "3"].map((count) => ({
      boardColumns: { 未着手: { count } },
      name: "boardColumns.未着手.count",
    })),
    ...["文字", document.createDocumentFragment()].map((value) => ({
      boardColumns: { 未着手: { footer: value } },
      name: "boardColumns.未着手.footer",
    })),
    {
      boardColumns: { 未着手: { counts: 3 } },
      name: "boardColumns.未着手.counts",
    },
    {
      boardColumns: { 未着手: { footer }, 完了: { footer } },
      name: "boardColumns.完了.footer",
    },
  ];
  for (const { boardColumns: invalid, name } of cases) {
    const element: ViewElement = place(document.createElement("mdmark-view"));
    Object.assign(element, {
      columns: ["タイトル", "状態", "担当"],
      items: items(),
      group: "状態",
    });
    // 実行
    expect(() => {
      Object.assign(element, { boardColumns: invalid });
    }).not.toThrow();
    // 検証
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-notice")).not.toBeNull();
    });
    const notice = partOf({ element, selector: ".mdmark-notice" });
    expect(notice.textContent).toContain("この箇所を表示できません");
    expect(
      [...notice.querySelectorAll("code")].map((code) => code.textContent),
    ).toContain(name);
    const after = element.parentElement?.querySelector(".after");
    expect(after?.textContent).toBe("後ろの段落");
    expect(after && isShown(after)).toBe(true);
    // 実行: 正しい指定を代入し直す
    Object.assign(element, { boardColumns: { 未着手: { count: 3 } } });
    // 検証
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-view-board")).not.toBeNull();
    });
    expect(element.querySelector(".mdmark-notice")).toBeNull();
  }
});
