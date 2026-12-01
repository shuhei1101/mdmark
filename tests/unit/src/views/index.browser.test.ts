import { afterEach, expect, test, vi } from "vitest";
import { loadSource } from "../../helpers/lazy.ts";

/** ビューの部品のモジュールを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadViews = () =>
  loadSource(
    import.meta.glob<typeof import("../../../../src/views/index.ts")>(
      "../../../../src/views/index.ts",
    ),
  );

const detachers: Array<() => void> = [];
const hosts: HTMLElement[] = [];

/** ビューを描く先の要素をページに配置する */
function createHost(html = ""): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  hosts.push(host);
  return host;
}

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
function columnNames(root: HTMLElement): string[] {
  return [...root.querySelectorAll(".mdmark-view-column-name")].map(
    (name) => name.textContent ?? "",
  );
}

/** 切り替えのボタンを返却する */
function switchButton(root: HTMLElement, mode: string): HTMLButtonElement {
  const button = root.querySelector<HTMLButtonElement>(
    `.mdmark-view-switch button[data-mode="${mode}"]`,
  );
  if (!button) {
    throw new Error(`切り替えのボタンが無い: ${mode}`);
  }
  return button;
}

/** 表形式の本文の行のうち、隠れていない行の数 */
function visibleRows(root: HTMLElement): number {
  return [...root.querySelectorAll<HTMLElement>(".mdmark-view-table tbody tr")]
    .filter((row) => !row.classList.contains("mdmark-table-empty"))
    .filter((row) => !row.hidden).length;
}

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
    drawView(el, { columns: COLUMNS, items: ITEMS, group: "状態" }),
  );
  // 検証
  expect(el.querySelector(":scope > .mdmark > .mdmark-view")).not.toBeNull();
  expect(columnNames(el)).toEqual(["未着手", "進行中", "完了"]);
  expect(el.textContent).toContain("<script>alert(1)</script>設計");
  expect(el.querySelector("script")).toBeNull();
  // 実行
  switchButton(el, "table").click();
  // 検証
  expect(el.querySelector<HTMLElement>(".mdmark-view-table")?.hidden).toBe(
    false,
  );
  expect(el.querySelector<HTMLElement>(".mdmark-view-board")?.hidden).toBe(
    true,
  );
  expect(switchButton(el, "table").getAttribute("aria-pressed")).toBe("true");
});

// 表形式の絞り込みはボードに該当せず、戻すと残っている（正常系）
test("test_draw_view_when_filtered", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  detachers.push(
    drawView(el, {
      columns: COLUMNS,
      items: ITEMS,
      group: "状態",
      default: "table",
      filter: { 担当: "select" },
    }),
  );
  const drawer = el.querySelector<HTMLElement>(".mdmark-filter-drawer");
  el.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const label = [...(drawer?.querySelectorAll("label") ?? [])].find(
    (candidate) => candidate.textContent?.includes("佐藤"),
  );
  // 実行
  (label?.control as HTMLInputElement | null)?.click();
  // 検証
  expect(visibleRows(el)).toBe(2);
  // 実行
  switchButton(el, "board").click();
  // 検証
  expect(el.querySelectorAll(".mdmark-view-card")).toHaveLength(5);
  // 実行
  switchButton(el, "table").click();
  // 検証
  expect(visibleRows(el)).toBe(2);
});

// 削除すると el が空になる（正常系）
test("test_draw_view_when_destroyed", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  const detach = drawView(el, {
    columns: COLUMNS,
    items: ITEMS,
    group: "状態",
  });
  // 実行
  detach();
  // 検証
  expect(el.childNodes).toHaveLength(0);
});

/** タイトル・状態の表を `div.mdmark-view` に入れた HTML。`data-view` を指定する */
function viewHtml(spec: string): string {
  return [
    `<div class="mdmark-view" data-view='${spec}'>`,
    '<div class="mdmark-table" data-kind="data" data-features="sort">',
    "<table><thead><tr><th>タイトル</th><th>状態</th></tr></thead>",
    "<tbody><tr><td>配色を修正する</td><td>未着手</td></tr>",
    "<tr><td>表を絞り込む</td><td>完了</td></tr></tbody></table>",
    "</div></div>",
  ].join("");
}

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
  const board = switchButton(view, "board");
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
    drawView(
      el,
      { columns: COLUMNS, items: ITEMS, group: "状態" },
      {
        keys: ["K1", "K2", "K3", "K4", "K5"],
        onItemClick: (key: string) => clicks.push(key),
      },
    ),
  );
  // 実行
  el.querySelector<HTMLElement>('.mdmark-view-card[data-key="K2"]')?.click();
  switchButton(el, "table").click();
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
  card.dataset.item = item.key;
  const star = document.createElement("button");
  star.type = "button";
  star.className = "app-star";
  star.textContent = "★";
  card.append(star);
  return card;
};

/** ボードのカード（`li`）を項目のキーで返却する */
function boardCard(el: HTMLElement, key: string): HTMLElement {
  const card = el.querySelector<HTMLElement>(
    `.mdmark-view-board li[data-key="${key}"]`,
  );
  if (!card) {
    throw new Error(`カードが無い: ${key}`);
  }
  return card;
}

/** `aria-current="true"` を持つカードと `aria-selected="true"` を持つ表形式の行の `data-key` */
function selectedKeys(el: HTMLElement): string[] {
  return [
    ...el.querySelectorAll<HTMLElement>(
      'li[aria-current="true"], tr[aria-selected="true"]',
    ),
  ].map(
    (element) =>
      `${element.tagName.toLowerCase()}:${element.dataset.key ?? ""}`,
  );
}

// renderCard と selected を指定するとカードの中身を差し替え、選択中を示す（正常系）
test("test_draw_view_when_card_rendered", async () => {
  // 準備
  const { drawView } = await loadViews();
  const el = createHost();
  const clicked: string[] = [];
  // 実行
  detachers.push(
    drawView(el, { columns: COLUMNS, items: ITEMS, group: "状態" }, {
      keys: KEYS,
      renderCard: starCard,
      selected: "T2",
      onItemClick: (key: string) => clicked.push(key),
    } as Parameters<typeof drawView>[2]),
  );
  boardCard(el, "T1").querySelector<HTMLButtonElement>(".app-star")?.click();
  // 検証
  for (const key of KEYS) {
    expect(boardCard(el, key).querySelector("div.app-card")).not.toBeNull();
  }
  expect(boardCard(el, "T2").getAttribute("aria-current")).toBe("true");
  expect(clicked).toEqual([]);
});

/** ボードを描き、カードの中身を差し込む場所だけを持つビューを返却する */
async function slotView(): Promise<HTMLElement> {
  const { renderView } = await import("../../../../src/views/view.part.ts");
  const el = createHost(
    renderView({
      columns: COLUMNS,
      items: ITEMS.map((item) =>
        COLUMNS.map((column) => item[column as keyof typeof item]),
      ),
      group: "状態",
      keys: KEYS.slice(0, 3),
      cardSlots: true,
      id: "slot-view",
    } as Parameters<typeof renderView>[0]),
  );
  const view = el.querySelector<HTMLElement>(".mdmark-view");
  if (!view) {
    throw new Error("ビューが無い");
  }
  return view;
}

/** 差し込む場所を項目のキーで返却する */
function cardBody(view: HTMLElement, key: string): HTMLElement {
  const body = view.querySelector<HTMLElement>(
    `.mdmark-view-card-body[data-key="${key}"]`,
  );
  if (!body) {
    throw new Error(`差し込む場所が無い: ${key}`);
  }
  return body;
}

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
  expect(cardBody(view, "T1").querySelector("div.app-card")).not.toBeNull();
  expect(cardBody(view, "T2").textContent).toBe("<b>x</b>");
  expect(cardBody(view, "T2").querySelector("b")).toBeNull();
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
    return (item.key === "T2" ? 3 : starCard(item)) as unknown as Node;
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
      cardBody(view, key).querySelector("p.mdmark-view-card-title"),
    ).not.toBeNull();
    expect(cardBody(view, key).querySelector("dl")).not.toBeNull();
  }
  expect(consoleError).toHaveBeenCalledTimes(2);
  expect(cardBody(view, "T3").querySelector("div.app-card")).not.toBeNull();
  consoleError.mockRestore();
});

// 描き直さずに選択中を移す（正常系）
test("test_select_view_item", async () => {
  // 準備
  const { drawView, selectViewItem } = await loadViews();
  const el = createHost();
  detachers.push(
    drawView(
      el,
      {
        columns: COLUMNS,
        items: ITEMS,
        group: "状態",
        filter: { 状態: "select" },
      },
      { keys: KEYS, selected: "T2" } as Parameters<typeof drawView>[2],
    ),
  );
  switchButton(el, "table").click();
  el.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const drawer = el.querySelector<HTMLElement>(".mdmark-filter-drawer");
  const label = [...(drawer?.querySelectorAll("label") ?? [])].find(
    (candidate) => candidate.textContent?.includes("未着手"),
  );
  (label?.control as HTMLInputElement | undefined)?.click();
  const row = el.querySelector<HTMLElement>(
    '.mdmark-view-table tr[data-key="T3"]',
  );
  row?.focus();
  const root = el.querySelector(":scope > .mdmark");
  const shownBefore = visibleRows(el);
  // 実行
  selectViewItem(el, "T3");
  // 検証
  expect(selectedKeys(el).sort()).toEqual(["li:T3", "tr:T3"]);
  expect(switchButton(el, "table").getAttribute("aria-pressed")).toBe("true");
  expect(visibleRows(el)).toBe(shownBefore);
  expect(document.activeElement).toBe(row);
  expect(el.querySelector(":scope > .mdmark")).toBe(root);
});
