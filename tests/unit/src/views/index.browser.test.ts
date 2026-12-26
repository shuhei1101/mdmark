import { afterEach, expect, test, vi } from "vitest";
import type * as IndexModule from "../../../../src/views/index.ts";
import { unchecked } from "../../../unchecked.ts";
import { textAt } from "../../../value-at.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** ビューの部品のモジュールを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadViews = () =>
  loadSource(
    import.meta.glob<typeof IndexModule>("../../../../src/views/index.ts"),
  );

const detachers: Array<() => void> = [];
const hosts: HTMLElement[] = [];

/** ビューを描く先の要素をページに配置する */
const createHost = (html = ""): HTMLElement => {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  hosts.push(host);
  return host;
};

/** タイトル・状態・担当の列名 */
const COLUMNS = ["タイトル", "状態", "担当"];

/** 状態が上から未着手・進行中・未着手・完了・進行中、担当が佐藤・鈴木・佐藤・田中・鈴木の 5 件 */
const ITEMS = [
  { タイトル: "<script>alert(1)</script>設計", 状態: "未着手", 担当: "佐藤" },
  { タイトル: "余白の変数を決める", 状態: "進行中", 担当: "鈴木" },
  { タイトル: "印刷の見え方を確認する", 状態: "未着手", 担当: "佐藤" },
  { タイトル: "配色を修正する", 状態: "完了", 担当: "田中" },
  { タイトル: "表を絞り込む", 状態: "進行中", 担当: "鈴木" },
];

/** ボードの列の見出しの値を、並びの順に返却する */
const columnNames = (root: HTMLElement): string[] => {
  return [...root.querySelectorAll(".mdmark-view-column-name")].map(
    (name) => name.textContent,
  );
};

/** 切り替えのボタンを返却する */
const switchButton = ({
  root,
  mode,
}: {
  root: HTMLElement;
  mode: string;
}): HTMLButtonElement => {
  const button = root.querySelector<HTMLButtonElement>(
    `.mdmark-view-switch button[data-mode="${mode}"]`,
  );
  if (!button) {
    throw new Error(`切り替えのボタンが無い: ${mode}`);
  }
  return button;
};

/** 表形式の本文の行のうち、隠れていない行の数 */
const visibleRows = (root: HTMLElement): number => {
  return [...root.querySelectorAll<HTMLElement>(".mdmark-view-table tbody tr")]
    .filter((row) => !row.classList.contains("mdmark-table-empty"))
    .filter((row) => !row.hidden).length;
};

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  for (const host of hosts.splice(0)) {
    host.remove();
  }
});

// ボードで描き、切り替えで表形式に替える（正常系）
test("test_draw_view", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  // 実行
  detachers.push(
    drawView({ el, opts: { columns: COLUMNS, items: ITEMS, group: "状態" } }),
  );
  // 検証
  expect(el.querySelector(":scope > .mdmark > .mdmark-view")).not.toBeNull();
  expect(columnNames(el)).toEqual(["未着手", "進行中", "完了"]);
  expect(el.textContent).toContain("<script>alert(1)</script>設計");
  expect(el.querySelector("script")).toBeNull();
  // 実行
  switchButton({ root: el, mode: "table" }).click();
  // 検証
  expect(el.querySelector<HTMLElement>(".mdmark-view-table")?.hidden).toBe(
    false,
  );
  expect(el.querySelector<HTMLElement>(".mdmark-view-board")?.hidden).toBe(
    true,
  );
  expect(
    switchButton({ root: el, mode: "table" }).getAttribute("aria-pressed"),
  ).toBe("true");
});

// 表形式の絞り込みはボードに該当せず、戻すと残っている（正常系）
test("test_draw_view_when_filtered", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  detachers.push(
    drawView({
      el,
      opts: {
        columns: COLUMNS,
        items: ITEMS,
        group: "状態",
        default: "table",
        filter: { 担当: "select" },
      },
    }),
  );
  const drawer = el.querySelector<HTMLElement>(".mdmark-filter-drawer");
  el.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const label = [...(drawer?.querySelectorAll("label") ?? [])].find(
    (candidate) => candidate.textContent.includes("佐藤"),
  );
  // 実行
  (label?.control as HTMLInputElement | null)?.click();
  // 検証
  expect(visibleRows(el)).toBe(2);
  // 実行
  switchButton({ root: el, mode: "board" }).click();
  // 検証
  expect(el.querySelectorAll(".mdmark-view-card")).toHaveLength(5);
  // 実行
  switchButton({ root: el, mode: "table" }).click();
  // 検証
  expect(visibleRows(el)).toBe(2);
});

// sortOrder の列の見出しを押すと番号の降順に並べる（正常系）
test("test_draw_view_when_sort_order", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  detachers.push(
    drawView({
      el,
      opts: {
        columns: COLUMNS,
        items: ITEMS,
        group: "状態",
        default: "table",
        sortOrder: { 状態: { 未着手: 1, 進行中: 2, 完了: 3 } },
      } satisfies Parameters<typeof drawView>[0]["opts"],
    }),
  );
  const wrapper = el.querySelector<HTMLElement>(
    ".mdmark-view-table .mdmark-table",
  );
  const header = el.querySelectorAll(".mdmark-view-table thead th")[1];
  // 実行
  header?.querySelector<HTMLButtonElement>("button.mdmark-sort")?.click();
  // 検証
  expect(wrapper?.hasAttribute("data-sort-order")).toBe(true);
  const states = [
    ...el.querySelectorAll<HTMLTableRowElement>(".mdmark-view-table tbody tr"),
  ]
    .filter((row) => !row.classList.contains("mdmark-table-empty"))
    .map((row) => row.cells[1]?.textContent.trim() ?? "");
  expect(states).toEqual(["完了", "進行中", "進行中", "未着手", "未着手"]);
});

// 削除すると el が空になる（正常系）
test("test_draw_view_when_destroyed", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  const detach = drawView({
    el,
    opts: {
      columns: COLUMNS,
      items: ITEMS,
      group: "状態",
    },
  });
  // 実行
  detach();
  // 検証
  expect(el.childNodes).toHaveLength(0);
});

/** タイトル・状態の表を `div.mdmark-view` に入れた HTML。`data-view` を指定する */
const viewHtml = (spec: string): string => {
  return [
    `<div class="mdmark-view" data-view='${spec}'>`,
    '<div class="mdmark-table" data-kind="data" data-features="sort">',
    "<table><thead><tr><th>タイトル</th><th>状態</th></tr></thead>",
    "<tbody><tr><td>配色を修正する</td><td>未着手</td></tr>",
    "<tr><td>表を絞り込む</td><td>完了</td></tr></tbody></table>",
    "</div></div>",
  ].join("");
};

// マーカーの表からボードを追加し、削除すると戻す（正常系）
test("test_attach_view", async () => {
  // 準備
  const { attachView } = await loadViews();
  const host = createHost(
    viewHtml('{"group":1,"mode":"board","boardDisabled":"","icons":{}}'),
  );
  const view = host.querySelector<HTMLElement>(".mdmark-view");
  if (!view) {
    throw new Error("ビューの要素が無い");
  }
  // 実行
  const detach = attachView(view);
  // 検証
  expect(view.querySelector(".mdmark-view-switch")).not.toBeNull();
  expect(view.querySelector(".mdmark-view-board")).not.toBeNull();
  expect(view.querySelector<HTMLElement>(".mdmark-view-table")?.hidden).toBe(
    true,
  );
  // 実行
  detach();
  // 検証
  expect(view.querySelector(".mdmark-view-switch")).toBeNull();
  expect(view.querySelector(".mdmark-view-board")).toBeNull();
  expect(view.querySelector(".mdmark-view-table")).toBeNull();
  expect(view.querySelector<HTMLElement>(".mdmark-table")?.hidden).toBe(false);
});

// group の列が無いとボードを押せない（正常系）
test("test_attach_view_when_board_disabled", async () => {
  // 準備
  const { attachView } = await loadViews();
  const host = createHost(
    viewHtml('{"group":null,"mode":"table","boardDisabled":"w1","icons":{}}'),
  );
  const view = host.querySelector<HTMLElement>(".mdmark-view");
  if (!view) {
    throw new Error("ビューの要素が無い");
  }
  // 実行
  detachers.push(attachView(view));
  // 検証
  const board = switchButton({ root: view, mode: "board" });
  expect(board.disabled).toBe(true);
  expect(board.getAttribute("aria-describedby")).toBe("w1");
  expect(view.querySelector<HTMLElement>(".mdmark-view-table")?.hidden).toBe(
    false,
  );
});

// keys を指定すると項目を押せ、onItemClick を呼ぶ（正常系）
test("test_draw_view_when_item_clicked", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  const clicks: string[] = [];
  detachers.push(
    drawView({
      el,
      opts: { columns: COLUMNS, items: ITEMS, group: "状態" },
      hooks: {
        keys: ["K1", "K2", "K3", "K4", "K5"],
        onItemClick: (key: string) => clicks.push(key),
      },
    }),
  );
  // 実行
  el.querySelector<HTMLElement>('.mdmark-view-card[data-key="K2"]')?.click();
  switchButton({ root: el, mode: "table" }).click();
  el.querySelector<HTMLElement>(
    '.mdmark-view-table tbody tr[data-key="K3"]',
  )?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  // 検証
  expect(clicks).toEqual(["K2", "K3"]);
});

/** キーが T1〜T5 の項目 */
const KEYS = ["T1", "T2", "T3", "T4", "T5"];

/** `div.app-card` の中に `button.app-star` を持つカードの中身を返却する描き方 */
const starCard = (item: { key: string; values: Record<string, string> }) => {
  const card = document.createElement("div");
  card.className = "app-card";
  card.dataset["item"] = item.key;
  const star = document.createElement("button");
  star.type = "button";
  star.className = "app-star";
  star.textContent = "★";
  card.append(star);
  return card;
};

/** ボードのカード（`li`）を項目のキーで返却する */
const boardCard = ({
  el,
  key,
}: {
  el: HTMLElement;
  key: string;
}): HTMLElement => {
  const card = el.querySelector<HTMLElement>(
    `.mdmark-view-board li[data-key="${key}"]`,
  );
  if (!card) {
    throw new Error(`カードが無い: ${key}`);
  }
  return card;
};

/** `aria-current="true"` を持つカードと `aria-selected="true"` を持つ表形式の行の `data-key` */
const selectedKeys = (el: HTMLElement): string[] => {
  return [
    ...el.querySelectorAll<HTMLElement>(
      'li[aria-current="true"], tr[aria-selected="true"]',
    ),
  ].map(
    (element) =>
      `${element.tagName.toLowerCase()}:${element.dataset["key"] ?? ""}`,
  );
};

// renderCard と selected を指定するとカードの中身を差し替え、選択中を示す（正常系）
test("test_draw_view_when_card_rendered", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  const clicked: string[] = [];
  // 実行
  detachers.push(
    drawView({
      el,
      opts: { columns: COLUMNS, items: ITEMS, group: "状態" },
      hooks: {
        keys: KEYS,
        renderCard: starCard,
        selected: "T2",
        onItemClick: (key: string) => clicked.push(key),
      } satisfies Parameters<typeof drawView>[0]["hooks"],
    }),
  );
  boardCard({ el, key: "T1" })
    .querySelector<HTMLButtonElement>(".app-star")
    ?.click();
  // 検証
  for (const key of KEYS) {
    expect(boardCard({ el, key }).querySelector("div.app-card")).not.toBeNull();
  }
  expect(boardCard({ el, key: "T2" }).getAttribute("aria-current")).toBe(
    "true",
  );
  expect(clicked).toEqual([]);
});

/** ボードを描き、カードの中身を差し込む場所だけを持つビューを返却する */
const slotView = async (): Promise<HTMLElement> => {
  const { renderView } = await import("../../../../src/views/view.part.ts");
  const el = createHost(
    renderView({
      columns: COLUMNS,
      items: ITEMS.map((item) =>
        COLUMNS.map((column) => textAt({ value: item, path: [column] })),
      ),
      group: "状態",
      keys: KEYS.slice(0, 3),
      cardSlots: true,
      id: "slot-view",
    } satisfies Parameters<typeof renderView>[0]),
  );
  const view = el.querySelector<HTMLElement>(".mdmark-view");
  if (!view) {
    throw new Error("ビューが無い");
  }
  return view;
};

/** 差し込む場所を項目のキーで返却する */
const cardBody = ({
  view,
  key,
}: {
  view: HTMLElement;
  key: string;
}): HTMLElement => {
  const body = view.querySelector<HTMLElement>(
    `.mdmark-view-card-body[data-key="${key}"]`,
  );
  if (!body) {
    throw new Error(`差し込む場所が無い: ${key}`);
  }
  return body;
};

// 返却した Node と文字をカードに入れる（正常系）
test("test_fill_card_slots", async () => {
  // 準備
  const { fillCardSlots } = await loadViews();
  const view = await slotView();
  const calls: unknown[] = [];
  const renderCard = (item: {
    key: string;
    values: Record<string, string>;
  }) => {
    calls.push(item);
    return item.key === "T1" ? starCard(item) : "<b>x</b>";
  };
  // 実行
  fillCardSlots({
    view,
    columns: COLUMNS,
    items: ITEMS.slice(0, 3),
    keys: KEYS.slice(0, 3),
    group: "状態",
    renderCard,
  });
  // 検証
  expect(
    cardBody({ view, key: "T1" }).querySelector("div.app-card"),
  ).not.toBeNull();
  expect(cardBody({ view, key: "T2" }).textContent).toBe("<b>x</b>");
  expect(cardBody({ view, key: "T2" }).querySelector("b")).toBeNull();
  expect(calls).toContainEqual({ key: "T1", values: ITEMS[0] });
});

// 例外と不正な戻り値のカードは既定の中身にする（異常系）
test("test_fill_card_slots_when_failed", async () => {
  // 準備
  const { fillCardSlots } = await loadViews();
  const view = await slotView();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const renderCard = (item: {
    key: string;
    values: Record<string, string>;
  }) => {
    if (item.key === "T1") {
      throw new Error("描けない");
    }
    return unchecked<Node>(item.key === "T2" ? 3 : starCard(item));
  };
  // 実行
  fillCardSlots({
    view,
    columns: COLUMNS,
    items: ITEMS.slice(0, 3),
    keys: KEYS.slice(0, 3),
    group: "状態",
    renderCard,
  });
  // 検証
  for (const key of ["T1", "T2"]) {
    expect(
      cardBody({ view, key }).querySelector("p.mdmark-view-card-title"),
    ).not.toBeNull();
    expect(cardBody({ view, key }).querySelector("dl")).not.toBeNull();
  }
  expect(consoleError).toHaveBeenCalledTimes(2);
  expect(
    cardBody({ view, key: "T3" }).querySelector("div.app-card"),
  ).not.toBeNull();
  consoleError.mockRestore();
});

// 描き直さずに選択中を移す（正常系）
test("test_select_view_item", async () => {
  // 準備
  const { drawView, selectViewItem } = await loadViews();
  const el = createHost();
  detachers.push(
    drawView({
      el,
      opts: {
        columns: COLUMNS,
        items: ITEMS,
        group: "状態",
        filter: { 状態: "select" },
      },
      hooks: { keys: KEYS, selected: "T2" } satisfies Parameters<
        typeof drawView
      >[0]["hooks"],
    }),
  );
  switchButton({ root: el, mode: "table" }).click();
  el.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const drawer = el.querySelector<HTMLElement>(".mdmark-filter-drawer");
  const label = [...(drawer?.querySelectorAll("label") ?? [])].find(
    (candidate) => candidate.textContent.includes("未着手"),
  );
  label?.control?.click();
  const row = el.querySelector<HTMLElement>(
    '.mdmark-view-table tr[data-key="T3"]',
  );
  row?.focus();
  const root = el.querySelector(":scope > .mdmark");
  const shownBefore = visibleRows(el);
  // 実行
  selectViewItem({ el, key: "T3" });
  // 検証
  expect(selectedKeys(el).sort()).toEqual(["li:T3", "tr:T3"]);
  expect(
    switchButton({ root: el, mode: "table" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(visibleRows(el)).toBe(shownBefore);
  expect(document.activeElement).toBe(row);
  expect(el.querySelector(":scope > .mdmark")).toBe(root);
});

// 列の並び・表示の指定を renderView に指定する（正常系）
test("test_draw_view_when_board_options", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  // 実行
  detachers.push(
    drawView({
      el,
      opts: {
        columns: COLUMNS,
        items: ITEMS,
        group: "状態",
        filter: { 担当: "select" },
      },
      hooks: {
        keys: KEYS,
        order: ["完了", "保留", "進行中", "未着手"],
        columnEmptyText: { 保留: "保留中の項目はありません" },
        viewSwitch: false,
        filterDrawer: false,
        stacked: true,
      } satisfies Parameters<typeof drawView>[0]["hooks"],
    }),
  );
  // 検証
  expect(columnNames(el)).toEqual(["完了", "保留", "進行中", "未着手"]);
  expect(el.querySelector(".mdmark-view-column-empty")?.textContent).toBe(
    "保留中の項目はありません",
  );
  expect(el.querySelector(".mdmark-view-switch")).toBeNull();
  expect(
    el.querySelector(".mdmark-view-table button.mdmark-filter"),
  ).toBeNull();
  expect(
    el.querySelector(".mdmark-view-board")?.classList.contains("is-stacked"),
  ).toBe(true);
});

/** 横にはみ出す 8 列のボードの項目（状態ごとに 1 件） */
const WIDE_ITEMS = Array.from({ length: 8 }, (...[, index]) => ({
  タイトル: `項目 ${String(index + 1)}`,
  状態: `工程 ${String(index + 1)}`,
  担当: "佐藤",
}));

/** ポインターのイベントを送る */
const pointer = ({
  target,
  type,
  at,
}: {
  target: Element;
  type: string;
  at: { x: number; y: number; pointerType?: string };
}): void => {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: at.x,
      clientY: at.y,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      pointerId: 1,
      isPrimary: true,
      pointerType: at.pointerType ?? "mouse",
    }),
  );
};

/** 押した要素の中心から左へ `dx` だけ動かして放す */
const dragLeft = ({
  target,
  dx,
  pointerType = "mouse",
}: {
  target: Element;
  dx: number;
  pointerType?: string;
}): void => {
  const rect = target.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  pointer({ target, type: "pointerdown", at: { x: x, y: y, pointerType } });
  pointer({
    target,
    type: "pointermove",
    at: { x: x - dx / 2, y: y, pointerType },
  });
  pointer({
    target,
    type: "pointermove",
    at: { x: x - dx, y: y, pointerType },
  });
  pointer({ target, type: "pointerup", at: { x: x - dx, y: y, pointerType } });
};

/** 幅 600px の要素に 8 列のボードを描く */
const wideBoard = async (
  hooks: Record<string, unknown>,
): Promise<HTMLElement> => {
  const { addStyles } = await import("../../helpers/dom.ts");
  addStyles();
  const { drawView } = await loadViews();
  const el = createHost();
  el.style.width = "600px";
  detachers.push(
    drawView({
      el,
      opts: { columns: COLUMNS, items: WIDE_ITEMS, group: "状態" },
      hooks: hooks satisfies Parameters<typeof drawView>[0]["hooks"],
    }),
  );
  return el;
};

/** ボードの列の背景（列の見出し） */
const columnBackground = (el: HTMLElement): HTMLElement => {
  const head = el.querySelector<HTMLElement>(".mdmark-view-column-head");
  if (!head) {
    throw new Error("列の見出しがありません");
  }
  return head;
};

// 背景のドラッグで横にスクロールし、動かした後は項目の押下を通知しない（正常系）
test("test_draw_view_when_drag_scroll", async () => {
  // 準備
  const clicks: string[] = [];
  const el = await wideBoard({
    keys: WIDE_ITEMS.map((...[, index]) => `W${String(index + 1)}`),
    onItemClick: (key: string) => clicks.push(key),
    dragScroll: true,
  });
  const board = el.querySelector<HTMLElement>(".mdmark-view-board");
  if (!board) {
    throw new Error("ボードがありません");
  }
  const card = boardCard({ el, key: "W1" });
  // 実行
  const before = board.scrollLeft;
  dragLeft({ target: columnBackground(el), dx: 200 });
  columnBackground(el).click();
  const afterBackground = board.scrollLeft;
  dragLeft({ target: card, dx: 200 });
  const afterCard = board.scrollLeft;
  card.click();
  // 検証
  expect(afterBackground - before).toBe(200);
  expect(afterCard).toBe(afterBackground);
  expect(clicks).toEqual(["W1"]);
});

// 背景のドラッグだけでスクロールし、しきい値以下の動きはドラッグにしない（正常系）
test("test_attach_board_drag_scroll", async () => {
  // 準備
  const views = unchecked<{
    attachBoardDragScroll: (board: HTMLElement) => {
      detach: () => void;
      wasDragged: () => boolean;
    };
  }>(await loadViews());
  const el = await wideBoard({});
  const board = el.querySelector<HTMLElement>(".mdmark-view-board");
  if (!board) {
    throw new Error("ボードがありません");
  }
  const handle = views.attachBoardDragScroll(board);
  detachers.push(handle.detach);
  const card = el.querySelector<HTMLElement>(".mdmark-view-board li");
  if (!card) {
    throw new Error("カードがありません");
  }
  for (const pointerType of ["mouse", "touch"]) {
    board.scrollLeft = 0;
    // 実行・検証: しきい値以下
    dragLeft({ target: columnBackground(el), dx: 3, pointerType });
    expect(board.scrollLeft).toBe(0);
    expect(handle.wasDragged()).toBe(false);
    // 実行・検証: 動かしている間と放した後
    const head = columnBackground(el);
    const rect = head.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    pointer({
      target: head,
      type: "pointerdown",
      at: { x: x, y: y, pointerType },
    });
    pointer({
      target: head,
      type: "pointermove",
      at: { x: x - 120, y: y, pointerType },
    });
    const dragging = board.hasAttribute("data-dragging");
    pointer({
      target: head,
      type: "pointerup",
      at: { x: x - 120, y: y, pointerType },
    });
    expect(dragging).toBe(true);
    expect(board.scrollLeft).toBe(120);
    expect(board.hasAttribute("data-dragging")).toBe(false);
    expect(handle.wasDragged()).toBe(true);
    // 実行・検証: カードの上
    dragLeft({ target: card, dx: 120, pointerType });
    expect(board.scrollLeft).toBe(120);
  }
});

// 描き直さずに is-stacked を切り替え、フォーカスを保つ（正常系）
test("test_set_view_stacked", async () => {
  // 準備
  const views = await loadViews();
  const { setViewStacked } = views;
  const el = createHost();
  detachers.push(
    views.drawView({
      el,
      opts: { columns: COLUMNS, items: ITEMS, group: "状態" },
      hooks: { keys: KEYS },
    }),
  );
  const board = el.querySelector(".mdmark-view-board");
  const second = el.querySelectorAll<HTMLElement>(
    ".mdmark-view-board li[data-key]",
  )[1];
  second?.focus();
  // 実行
  setViewStacked({ el, stacked: true });
  const stacked = board?.classList.contains("is-stacked");
  setViewStacked({ el, stacked: false });
  // 検証
  expect(stacked).toBe(true);
  expect(board?.classList.contains("is-stacked")).toBe(false);
  expect(el.querySelector(".mdmark-view-board")).toBe(board);
  expect(document.activeElement).toBe(second);
});

// 表形式のビューの表を印刷の前に測り、削除した後は測らない（正常系）
test("test_draw_view_when_printed", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  const detach = drawView({
    el,
    opts: {
      columns: COLUMNS,
      items: ITEMS,
      group: "状態",
      default: "table",
    },
  });
  detachers.push(detach);
  const table = el.querySelector(".mdmark-table-scroll > table");
  const count = document.adoptedStyleSheets.length;
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  const printing = table?.hasAttribute("data-print-width");
  window.dispatchEvent(new Event("afterprint"));
  const printed = table?.hasAttribute("data-print-width");
  detach();
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(printing).toBe(true);
  expect(printed).toBe(false);
  expect(document.adoptedStyleSheets).toHaveLength(count);
});

/** 中にボタンを持つ、アプリの列の末尾の要素 */
const pagerOf = (label = "次へ"): HTMLElement => {
  const pager = document.createElement("div");
  pager.className = "app-pager";
  pager.style.padding = "8px";
  pager.innerHTML = `<span>1 / 25 ページ</span><button type="button">${label}</button>`;
  return pager;
};

/** 要素の中の、`selector` に該当する最初の要素 */
const findIn = ({
  root,
  selector,
}: {
  root: ParentNode;
  selector: string;
}): HTMLElement => {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`要素が無い: ${selector}`);
  }
  return found;
};

/** 列の末尾の要素の差し込む場所を、列の値で探すセレクター */
const footerSlot = (value: string): string =>
  `.mdmark-view-column-footer[data-column="${value}"]`;

// 列ごとの件数と末尾の要素を出し、要素の中の操作で項目の押下を通知しない（正常系）
test("test_draw_view_when_board_columns", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  const clicked: string[] = [];
  const pager = pagerOf();
  const button = findIn({ root: pager, selector: "button" });
  // 実行
  const detach = drawView({
    el,
    opts: { columns: COLUMNS, items: ITEMS, group: "状態" },
    hooks: {
      keys: KEYS,
      onItemClick: (key: string) => clicked.push(key),
      dragScroll: true,
      boardColumns: {
        未着手: { count: 1234, footer: pager },
        完了: { count: 0 },
        進行中: undefined,
      },
    } satisfies Parameters<typeof drawView>[0]["hooks"],
  });
  const counts = [...el.querySelectorAll(".mdmark-view-column-count")].map(
    (count) => count.textContent,
  );
  const slots = [...el.querySelectorAll(".mdmark-view-column-footer")];
  const placed = slots[0]?.parentElement?.lastElementChild === slots[0];
  button.focus();
  button.click();
  for (const key of ["ArrowDown", "ArrowRight", "Enter"]) {
    button.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  }
  const focused = document.activeElement;
  // 検証
  expect(columnNames(el)).toEqual(["未着手", "進行中", "完了"]);
  expect(counts).toEqual(["1,234", "2", "0"]);
  expect(slots).toHaveLength(1);
  expect(slots[0]?.firstChild).toBe(pager);
  expect(placed).toBe(true);
  expect(clicked).toEqual([]);
  expect(focused).toBe(button);
  // 実行・検証: 削除しても、アプリの要素の中身を残す
  detach();
  expect(pager.querySelector("button")).toBe(button);
});

// 列の末尾の要素の文字と余白から始めた動きはドラッグにしない（正常系）
test("test_attach_board_drag_scroll_when_column_footer", async () => {
  // 準備
  const { attachBoardDragScroll } = await loadViews();
  const pager = pagerOf();
  const el = await wideBoard({
    boardColumns: { "工程 1": { footer: pager } },
  });
  const board = findIn({ root: el, selector: ".mdmark-view-board" });
  const handle = attachBoardDragScroll(board);
  detachers.push(handle.detach);
  // 実行・検証
  expect(board.contains(pager)).toBe(true);
  for (const target of [findIn({ root: pager, selector: "span" }), pager]) {
    dragLeft({ target, dx: 120 });
    expect(board.scrollLeft).toBe(0);
    expect(board.hasAttribute("data-dragging")).toBe(false);
    expect(handle.wasDragged()).toBe(false);
  }
});

/** 末尾の要素の差し込む場所を持つビューを、表形式も含めて返却する */
const footerView = async (mode: "board" | "table"): Promise<HTMLElement> => {
  const { renderView } = await import("../../../../src/views/view.part.ts");
  return createHost(
    `<div class="mdmark">${renderView({
      columns: COLUMNS,
      items: ITEMS.map((item) =>
        COLUMNS.map((column) => textAt({ value: item, path: [column] })),
      ),
      group: "状態",
      mode,
      boardColumns: { 未着手: { footer: true }, 完了: { footer: true } },
      id: "test-view",
    } satisfies Parameters<typeof renderView>[0])}</div>`,
  );
};

// 列ごとの要素を、複製せずに入れる（正常系）
test("test_fill_column_footers", async () => {
  // 準備
  const { fillColumnFooters } = await loadViews();
  const view = await footerView("board");
  const nested = pagerOf();
  const inner = document.createElement("div");
  inner.className = "mdmark-view-column-footer";
  inner.dataset["column"] = "完了";
  nested.append(inner);
  const last = pagerOf("最後へ");
  const before = [nested.outerHTML, last.outerHTML];
  // 実行
  fillColumnFooters({
    view,
    boardColumns: {
      未着手: { footer: nested },
      進行中: undefined,
      完了: { footer: last },
    },
  });
  // 検証
  expect([
    ...findIn({ root: view, selector: footerSlot("未着手") }).childNodes,
  ]).toEqual([nested]);
  const slots = [...view.querySelectorAll(footerSlot("完了"))];
  expect(slots.map((slot) => slot.firstChild)).toEqual([null, last]);
  expect([nested.outerHTML, last.outerHTML]).toEqual(before);
});

// 末尾の要素の中の表に、ビューの表の操作と見出し行の固定を付けない（正常系）
test("test_fill_column_footers_when_table_in_footer", async () => {
  // 準備
  const { fillColumnFooters } = await loadViews();
  const { attachTables } = await import(
    "../../../../src/table/table.interact.ts"
  );
  const { attachStickyRows } = await import(
    "../../../../src/table/table-sticky.interact.ts"
  );
  const { addStyles } = await import("../../helpers/dom.ts");
  addStyles();
  const view = await footerView("table");
  const table = findIn({
    root: view,
    selector: ".mdmark-view-table .mdmark-table",
  });
  const footer = pagerOf();
  footer.append(table.cloneNode(true));
  // 実行
  fillColumnFooters({ view, boardColumns: { 未着手: { footer } } });
  const before = { footer: footer.outerHTML, table: table.outerHTML };
  detachers.push(attachTables({ root: view }));
  const operated = table.outerHTML;
  detachers.push(attachStickyRows(view));
  // 検証
  expect(footer.outerHTML).toBe(before.footer);
  expect(operated).not.toBe(before.table);
  expect(table.querySelector("[data-mdmark-sticky]")).not.toBeNull();
});

/** ビューのボードと表形式の要素。`root` の中に別のビューがあれば、その要素も含む */
const areasIn = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(
    ".mdmark-view-board, .mdmark-view-table",
  ),
];

/** 外側のビューのボードと表形式の要素（中のビューの要素を除く） */
const ownAreas = ({
  outer,
  inner,
}: {
  outer: HTMLElement;
  inner: HTMLElement;
}): HTMLElement[] => areasIn(outer).filter((area) => !inner.contains(area));

/** ボードと表形式の `hidden` */
const hiddenAreas = (
  areas: HTMLElement[],
): Record<"board" | "table", HTMLElement["hidden"] | undefined> => {
  const hiddenOf = (name: string): HTMLElement["hidden"] | undefined =>
    areas.find((area) => area.classList.contains(name))?.hidden;
  return {
    board: hiddenOf("mdmark-view-board"),
    table: hiddenOf("mdmark-view-table"),
  };
};

// 末尾の要素の中の別のビューと、外側のビューの操作と表示を分ける（正常系）
test("test_draw_view_when_view_in_footer", async () => {
  // 準備
  const { drawView, selectViewItem } = await loadViews();
  const { addStyles } = await import("../../helpers/dom.ts");
  addStyles();
  const outer = createHost();
  const footer = document.createElement("div");
  const inner = document.createElement("div");
  inner.style.width = "300px";
  footer.append(inner);
  const clicked: string[] = [];
  /** 押した項目を、ビューの名前を付けて記録する指定 */
  const hooksOf = (name: string) => ({
    onItemClick: (key: string) => clicked.push(`${name}:${key}`),
    dragScroll: true,
  });
  detachers.push(
    drawView({
      el: inner,
      opts: { columns: COLUMNS, items: WIDE_ITEMS, group: "状態" },
      hooks: {
        ...hooksOf("inner"),
        keys: ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"],
        selected: "T1",
      },
    }),
  );
  // 実行
  detachers.push(
    drawView({
      el: outer,
      opts: { columns: COLUMNS, items: ITEMS, group: "状態" },
      hooks: {
        ...hooksOf("outer"),
        keys: KEYS,
        boardColumns: { 完了: { footer } },
      } satisfies Parameters<typeof drawView>[0]["hooks"],
    }),
  );
  const board = findIn({ root: inner, selector: ".mdmark-view-board" });
  const card = boardCard({ el: inner, key: "T1" });
  card.click();
  card.focus();
  card.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  const pressed = [...clicked];
  // 実行: 外側のビューの選択と切り替え
  selectViewItem({ el: outer, key: "T2" });
  const selected = [...inner.querySelectorAll('[aria-current="true"]')];
  switchButton({ root: outer, mode: "table" }).click();
  const whenTable = {
    outer: hiddenAreas(ownAreas({ outer, inner })),
    inner: hiddenAreas(areasIn(inner)),
  };
  const innerPressed = switchButton({
    root: inner,
    mode: "board",
  }).getAttribute("aria-pressed");
  switchButton({ root: outer, mode: "board" }).click();
  dragLeft({ target: columnBackground(inner), dx: 120 });
  // 検証
  expect(pressed).toEqual(["inner:T1", "inner:T1"]);
  expect(selected).toEqual([card]);
  expect(whenTable).toEqual({
    outer: { board: true, table: false },
    inner: { board: false, table: true },
  });
  expect(innerPressed).toBe("true");
  expect(board.scrollLeft).toBe(120);
});

// 末尾の要素の中の別のビューの切り替えを、切り替えの無い外側のビューに適用しない（正常系）
test("test_draw_view_when_view_in_footer_without_switch", async () => {
  // 準備
  const { drawView } = await loadViews();
  const outer = createHost();
  const footer = document.createElement("div");
  const inner = document.createElement("div");
  footer.append(inner);
  const opts = { columns: COLUMNS, items: ITEMS, group: "状態" };
  detachers.push(drawView({ el: inner, opts }));
  detachers.push(
    drawView({
      el: outer,
      opts,
      hooks: { viewSwitch: false, boardColumns: { 完了: { footer } } },
    }),
  );
  // 実行
  switchButton({ root: inner, mode: "table" }).click();
  // 検証
  expect(hiddenAreas(areasIn(inner))).toEqual({ board: true, table: false });
  expect(hiddenAreas(ownAreas({ outer, inner }))).toEqual({
    board: false,
    table: true,
  });
});
