import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as MdmarkViewElementModule from "../../../../src/views/mdmark-view.element.ts";
import { unchecked } from "../../../unchecked.ts";
import { addStyles } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { nextFrames } from "../../helpers/long-table.ts";
import { settlePart } from "../../helpers/part-modules.ts";

/** ビューのカスタム要素を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadElement = () =>
  loadSource(
    import.meta.glob<typeof MdmarkViewElementModule>(
      "../../../../src/views/mdmark-view.element.ts",
    ),
  );

/** 部品のモジュールを読み込む処理を読み込む */
const loadPartModules = () => import("../../../../src/part-modules.ts");

/** ビューの部品のモジュールを読み込む */
const loadViews = () => import("../../../../src/views/index.ts");

const elements: HTMLElement[] = [];

beforeAll(async () => {
  addStyles();
  // ビューの部品の初回の読み込みを、各テストの待ちに含めない
  await loadViews();
  const { defineViewElement } = await loadElement().catch(() => ({
    defineViewElement: undefined,
  }));
  defineViewElement?.(customElements);
});

beforeEach(async () => {
  const { clearPartModules, partModuleLoaders, setPartModuleLoader } =
    await loadPartModules();
  clearPartModules();
  partModuleLoaders.clear();
  setPartModuleLoader({ name: "view", loader: loadViews });
});

afterEach(() => {
  for (const element of elements.splice(0)) {
    element.remove();
  }
});

/** タイトル・状態・担当の列名 */
const columns = () => ["タイトル", "状態", "担当"];

/** 状態が未着手・進行中・完了の 3 件 */
const items = () => [
  { key: "T1", values: { タイトル: "設計", 状態: "未着手", 担当: "佐藤" } },
  { key: "T2", values: { タイトル: "実装", 状態: "進行中", 担当: "鈴木" } },
  { key: "T3", values: { タイトル: "確認", 状態: "完了", 担当: "田中" } },
];

/** 型 MdmarkViewElement のプロパティを持つ要素 */
type ViewElement = HTMLElement & {
  columns?: unknown;
  items?: unknown;
  group?: unknown;
  default?: unknown;
  filter?: unknown;
  icons?: unknown;
};

/** ページに配置した <mdmark-view> */
const createView = (parent: HTMLElement = document.body): ViewElement => {
  const element: ViewElement = document.createElement("mdmark-view");
  parent.append(element);
  elements.push(element);
  return element;
};

/** 描き終えるまで待つ（部品のモジュールの読み込みを含む） */
const flush = () => settlePart("view");

/** ビューの部品の代役のモジュール。`drawView` を呼ばれた回数と片付けを記録する */
const recordingModule = () => {
  const record = { draws: 0, detaches: 0 };
  const module = {
    drawView: ({ el }: { el: HTMLElement }) => {
      record.draws += 1;
      el.replaceChildren(document.createElement("div"));
      return () => {
        record.detaches += 1;
      };
    },
    attachView: () => () => {},
  };
  return { record, module };
};

/** 表形式の本文の行のうち、隠れていない行のキー */
const shownKeys = (element: HTMLElement): string[] => {
  return [
    ...element.querySelectorAll<HTMLTableRowElement>(
      ".mdmark-view-table tbody tr",
    ),
  ]
    .filter((row) => !row.classList.contains("mdmark-table-empty"))
    .filter((row) => !row.hidden)
    .map((row) => row.dataset["key"] ?? "");
};

// 登録する前に代入したプロパティで描く（正常系）
test("test_connected_callback_when_upgraded", async () => {
  // 準備
  const { MdmarkViewElement } = await loadElement();
  const element: ViewElement = document.createElement("mdmark-view-upgrade");
  element.columns = columns();
  element.items = items();
  document.body.append(element);
  elements.push(element);
  // 実行
  customElements.define(
    "mdmark-view-upgrade",
    class extends MdmarkViewElement {},
  );
  // 検証
  await vi.waitFor(() => {
    expect(element.querySelector("div.mdmark-view")).not.toBeNull();
  });
});

// 取り除くと片付け、戻すと描き直す（正常系）
test("test_disconnected_callback", async () => {
  // 準備
  await loadElement();
  const { clearPartModules, setPartModuleLoader } = await loadPartModules();
  clearPartModules();
  const { record, module } = recordingModule();
  setPartModuleLoader({ name: "view", loader: () => Promise.resolve(module) });
  const element = createView();
  element.columns = columns();
  element.items = items();
  await flush();
  const parent = element.parentElement;
  // 実行
  element.remove();
  const detachesWhileRemoved = record.detaches;
  parent?.append(element);
  await flush();
  // 検証
  expect(detachesWhileRemoved).toBe(1);
  expect(record.draws).toBe(2);
});

// 同じマイクロタスクの代入を 1 回にまとめる（正常系）
test("test_schedule_render", async () => {
  // 準備
  await loadElement();
  const { clearPartModules, setPartModuleLoader } = await loadPartModules();
  clearPartModules();
  const { record, module } = recordingModule();
  setPartModuleLoader({ name: "view", loader: () => Promise.resolve(module) });
  const element = createView();
  // 実行
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  await flush();
  // 検証
  expect(record.draws).toBe(1);
});

// 列名と項目からビューを描き、項目が data-key を持つ（正常系）
test("test_render_now", async () => {
  // 準備
  await loadElement();
  const element = createView();
  // 実行
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  await flush();
  // 検証
  expect(element.children).toHaveLength(1);
  expect(element.firstElementChild?.classList.contains("mdmark")).toBe(true);
  const cards = [...element.querySelectorAll<HTMLElement>(".mdmark-view-card")];
  expect(cards.map((card) => card.dataset["key"]).sort()).toEqual([
    "T1",
    "T2",
    "T3",
  ]);
  expect(shownKeys(element)).toEqual(["T1", "T2", "T3"]);
});

// 誤った指定は例外を投げずに通知ブロックを描く（異常系）
test("test_render_now_when_invalid", async () => {
  // 準備
  await loadElement();
  const element = createView();
  element.columns = columns();
  // 実行
  const assign = () => {
    element.items = [items()[0], { ...items()[1], key: "T1" }];
  };
  expect(assign).not.toThrow();
  await flush();
  const noticeHtml = element.querySelector(".mdmark-notice")?.innerHTML ?? "";
  element.items = items();
  await flush();
  // 検証
  expect(noticeHtml).toContain("この箇所を表示できません");
  expect(noticeHtml).toContain("<code>items[1].key</code>");
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(element.querySelector("div.mdmark-view")).not.toBeNull();
});

// 項目の押下を要素のイベントで送信する（正常系）
test("test_render_now_when_item_clicked", async () => {
  // 準備
  await loadElement();
  const wrapper = document.createElement("div");
  document.body.append(wrapper);
  elements.push(wrapper);
  const element = createView(wrapper);
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  await flush();
  const clicks = vi.fn();
  wrapper.addEventListener("mdmark-item-click", (event) => {
    clicks((event as CustomEvent).detail);
  });
  // 実行
  element
    .querySelector<HTMLElement>('.mdmark-view-card[data-key="T2"]')
    ?.click();
  // 検証
  expect(clicks).toHaveBeenCalledTimes(1);
  expect(clicks).toHaveBeenCalledWith({ key: "T2" });
});

// 項目を代入し直すと表示していたビューと絞り込みを保つ（正常系）
test("test_render_now_when_items_reassigned", async () => {
  // 準備
  await loadElement();
  const element = createView();
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  element.filter = { 担当: "select" };
  await flush();
  element
    .querySelector<HTMLButtonElement>(
      '.mdmark-view-switch button[data-mode="table"]',
    )
    ?.click();
  element.querySelector<HTMLButtonElement>(".mdmark-filter")?.click();
  const checkbox = [
    ...element.querySelectorAll<HTMLInputElement>(
      ".mdmark-filter-drawer:not([hidden]) input[type=checkbox]",
    ),
  ].find((input) => input.closest("label")?.textContent.includes("佐藤"));
  checkbox?.click();
  // 実行
  element.items = [
    ...items(),
    { key: "T4", values: { タイトル: "公開", 状態: "未着手", 担当: "佐藤" } },
  ];
  await flush();
  // 検証
  expect(element.querySelector<HTMLElement>(".mdmark-view-table")?.hidden).toBe(
    false,
  );
  expect(shownKeys(element)).toEqual(["T1", "T4"]);
});

// 未登録なら登録し、登録済みなら何もしない（正常系）
test("test_define_view_element", async () => {
  // 準備
  const { defineViewElement, MdmarkViewElement } = await loadElement();
  const define = vi.fn();
  const registered: Array<CustomElementConstructor | undefined> = [
    undefined,
    class extends HTMLElement {},
  ];
  const registry = unchecked<CustomElementRegistry>({
    get: vi.fn(() => registered.shift()),
    define,
  });
  // 実行
  defineViewElement(registry);
  defineViewElement(registry);
  // 検証
  expect(define).toHaveBeenCalledTimes(1);
  expect(define).toHaveBeenCalledWith("mdmark-view", MdmarkViewElement);
});

/** カードの中身と選択中の項目を持つ <mdmark-view> */
type CardViewElement = ViewElement & {
  renderCard?: unknown;
  selected?: unknown;
};

/** `div.app-card` の中に `button.app-star` を持つカードの中身 */
const starCard = (item: { key: string }) => {
  const card = document.createElement("div");
  card.className = "app-card";
  card.dataset["item"] = item.key;
  const star = document.createElement("button");
  star.type = "button";
  star.className = "app-star";
  card.append(star);
  return card;
};

// renderCard と selected を drawView に指定し、カードの中のボタンでは項目の押下を送信しない（正常系）
test("test_render_now_when_card_rendered", async () => {
  // 準備
  await loadElement();
  const element: CardViewElement = createView();
  const clicked = vi.fn();
  element.addEventListener("mdmark-item-click", clicked);
  // 実行
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  element.renderCard = starCard;
  element.selected = "T2";
  await flush();
  element
    .querySelector('.mdmark-view-board li[data-key="T1"] .app-star')
    ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  // 検証
  const cards = [
    ...element.querySelectorAll(".mdmark-view-board li[data-key]"),
  ];
  expect(cards).toHaveLength(3);
  for (const card of cards) {
    expect(card.querySelector("div.app-card")).not.toBeNull();
  }
  expect(
    element
      .querySelector('.mdmark-view-board li[data-key="T2"]')
      ?.getAttribute("aria-current"),
  ).toBe("true");
  expect(clicked).not.toHaveBeenCalled();
});

// selected の代入し直しは描き直さずに選択中を移す（正常系）
test("test_render_now_when_selected_reassigned", async () => {
  // 準備
  await loadElement();
  const views = await loadViews();
  const { clearPartModules, setPartModuleLoader } = await loadPartModules();
  clearPartModules();
  let draws = 0;
  setPartModuleLoader({
    name: "view",
    loader: () =>
      Promise.resolve({
        ...views,
        drawView: (...args: Parameters<typeof views.drawView>) => {
          draws += 1;
          return views.drawView(...args);
        },
      }),
  });
  const element: CardViewElement = createView();
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  element.selected = "T2";
  await flush();
  element
    .querySelector<HTMLButtonElement>(
      '.mdmark-view-switch button[data-mode="table"]',
    )
    ?.click();
  // 実行
  element.selected = "T3";
  await flush();
  // 検証
  expect(draws).toBe(1);
  const selectedRows = [
    ...element.querySelectorAll<HTMLElement>(
      '.mdmark-view-table tr[aria-selected="true"]',
    ),
  ].map((row) => row.dataset["key"]);
  expect(selectedRows).toEqual(["T3"]);
  expect(element.querySelector<HTMLElement>(".mdmark-view-table")?.hidden).toBe(
    false,
  );
});

// 関数でない renderCard と文字列でない selected は通知ブロックにする（異常系）
test("test_render_now_when_render_card_invalid", async () => {
  // 準備
  await loadElement();
  const element: CardViewElement = createView();
  element.columns = columns();
  element.items = items();
  // 実行
  const assignCard = () => {
    element.renderCard = "card";
  };
  expect(assignCard).not.toThrow();
  await flush();
  const cardNotice = element.querySelector(".mdmark-notice")?.innerHTML ?? "";
  element.renderCard = undefined;
  const assignSelected = () => {
    element.selected = 3;
  };
  expect(assignSelected).not.toThrow();
  await flush();
  const selectedNotice = element.querySelector(".mdmark-notice");
  // 検証
  expect(element.querySelector(".mdmark-notice")?.textContent ?? "").toContain(
    "この箇所を表示できません",
  );
  expect(cardNotice).toContain("<code>renderCard</code>");
  expect(selectedNotice?.innerHTML).toContain("<code>selected</code>");
});

/** 型 MdmarkViewElement の追加した指定を持つ要素 */
type BoardViewElement = ViewElement & {
  order?: unknown;
  columnEmptyText?: unknown;
  viewSwitch?: unknown;
  filterDrawer?: unknown;
  stackMaxWidth?: unknown;
  dragScroll?: unknown;
  boardColumns?: unknown;
};

/** drawView の hooks を記録する代役をビューの部品のモジュールに重ねる */
const recordDrawView = async () => {
  const views = await loadViews();
  const { clearPartModules, setPartModuleLoader } = await loadPartModules();
  clearPartModules();
  const calls: Array<Record<string, unknown> | undefined> = [];
  setPartModuleLoader({
    name: "view",
    loader: () =>
      Promise.resolve({
        ...views,
        drawView: (...args: Parameters<typeof views.drawView>) => {
          calls.push(
            args[0].hooks satisfies Record<string, unknown> | undefined,
          );
          return views.drawView(...args);
        },
      }),
  });
  return calls;
};

// 列の並び・0 件の文言・切り替えと絞り込みの有無・ドラッグを drawView に指定する（正常系）
test("test_render_now_when_board_options", async () => {
  // 準備
  await loadElement();
  const calls = await recordDrawView();
  const element: BoardViewElement = createView();
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  element.filter = { 担当: "select" };
  // 実行
  element.order = ["完了", "保留", "進行中", "未着手"];
  element.columnEmptyText = { 保留: "保留中の項目はありません" };
  element.viewSwitch = false;
  element.filterDrawer = false;
  element.dragScroll = true;
  await flush();
  const first = calls.at(-1);
  element.order = ["未着手", "進行中", "完了"];
  await flush();
  // 検証
  expect(first).toMatchObject({
    order: ["完了", "保留", "進行中", "未着手"],
    columnEmptyText: { 保留: "保留中の項目はありません" },
    viewSwitch: false,
    filterDrawer: false,
    dragScroll: true,
  });
  expect(calls.at(-1)).toMatchObject({ order: ["未着手", "進行中", "完了"] });
  expect(
    [...element.querySelectorAll(".mdmark-view-column-name")].map(
      (name) => name.textContent,
    ),
  ).toEqual(["未着手", "進行中", "完了"]);
  expect(element.querySelector<HTMLElement>(".mdmark-view-board")?.hidden).toBe(
    false,
  );
});

// 誤った order・stackMaxWidth は通知ブロックにする（異常系）
test("test_render_now_when_element_options_invalid", async () => {
  // 準備
  await loadElement();
  const element: BoardViewElement = createView();
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  // 実行
  const assignOrder = () => {
    element.order = "完了";
  };
  expect(assignOrder).not.toThrow();
  await flush();
  const orderNotice = element.querySelector(".mdmark-notice")?.innerHTML ?? "";
  element.order = undefined;
  const assignWidth = () => {
    element.stackMaxWidth = -1;
  };
  expect(assignWidth).not.toThrow();
  await flush();
  const widthNotice = element.querySelector(".mdmark-notice")?.innerHTML ?? "";
  // 検証
  expect(orderNotice).toContain("この箇所を表示できません");
  expect(orderNotice).toContain("<code>order</code>");
  expect(widthNotice).toContain("この箇所を表示できません");
  expect(widthNotice).toContain("<code>stackMaxWidth</code>");
});

// 幅の変化で縦の並びを切り替え、描き直さない（正常系）
test("test_apply_stacked_when_resized", async () => {
  // 準備
  await loadElement();
  const calls = await recordDrawView();
  const wrapper = document.createElement("div");
  wrapper.style.width = "800px";
  document.body.append(wrapper);
  elements.push(wrapper);
  const element: BoardViewElement = createView(wrapper);
  element.style.display = "block";
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  element.stackMaxWidth = 600;
  await flush();
  const board = () => element.querySelector<HTMLElement>(".mdmark-view-board");
  const second = () =>
    element.querySelectorAll<HTMLElement>(".mdmark-view-board li[data-key]")[1];
  second()?.focus();
  const focused = document.activeElement;
  const waitFrames = () =>
    new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  // 実行
  wrapper.style.width = "500px";
  await waitFrames();
  await flush();
  const narrow = board()?.classList.contains("is-stacked");
  wrapper.style.width = "800px";
  await waitFrames();
  await flush();
  const wide = board()?.classList.contains("is-stacked");
  // 検証
  expect(narrow).toBe(true);
  expect(wide).toBe(false);
  expect(calls).toHaveLength(1);
  expect(document.activeElement).toBe(focused);
  expect(focused).not.toBe(document.body);
});

// sortOrder を drawView に指定し、誤った sortOrder は通知ブロックにする（正常系）
test("test_render_now_when_sort_order", async () => {
  // 準備
  await loadElement();
  const views = await loadViews();
  const { clearPartModules, setPartModuleLoader } = await loadPartModules();
  clearPartModules();
  const opts: Array<Record<string, unknown>> = [];
  setPartModuleLoader({
    name: "view",
    loader: () =>
      Promise.resolve({
        ...views,
        drawView: (...args: Parameters<typeof views.drawView>) => {
          opts.push(args[0].opts satisfies Record<string, unknown>);
          return views.drawView(...args);
        },
      }),
  });
  const element: ViewElement & { sortOrder?: unknown } = createView();
  element.columns = columns();
  element.items = items();
  // 実行
  element.sortOrder = { 状態: { 未着手: 1, 完了: 4 } };
  await flush();
  const first = opts.at(-1);
  const invalids = [{ 状態: { 未着手: 1, 完了: "4" } }, { 優先度: { 高: 1 } }];
  const notices: string[] = [];
  for (const invalid of invalids) {
    expect(() => {
      element.sortOrder = invalid;
    }).not.toThrow();
    await flush();
    notices.push(element.querySelector(".mdmark-notice")?.innerHTML ?? "");
  }
  // 検証
  expect(first?.["sortOrder"]).toEqual({ 状態: { 未着手: 1, 完了: 4 } });
  for (const notice of notices) {
    expect(notice).toContain("この箇所を表示できません");
    expect(notice).toContain("<code>sortOrder</code>");
  }
});

/** 高さに収める確認で使用する、`fill` を持つ要素 */
type FillViewElement = ViewElement & { fill?: unknown };

/** 幅 400px・高さ 240px の、ページに配置した <mdmark-view> */
const createSizedView = (): FillViewElement => {
  const element: FillViewElement = createView();
  element.style.width = "400px";
  element.style.height = "240px";
  return element;
};

/** 状態が 1 つの列に偏る 20 件と、ほかの 5 列の 1 件ずつ */
const manyItems = () => [
  ...Array.from({ length: 20 }, (...[, index]) => ({
    key: `A${String(index)}`,
    values: { タイトル: `項目 ${String(index)}`, 状態: "未着手", 担当: "佐藤" },
  })),
  ...["進行中", "保留", "確認中", "完了", "中止"].map((...[state, index]) => ({
    key: `B${String(index)}`,
    values: {
      タイトル: `別の項目 ${String(index)}`,
      状態: state,
      担当: "鈴木",
    },
  })),
];

/** セレクターに合う要素の中の最初の要素 */
const partOf = ({
  element,
  selector,
}: {
  element: HTMLElement;
  selector: string;
}): HTMLElement => defined(element.querySelector<HTMLElement>(selector));

/** 表形式に切り替える */
const switchToTable = (element: HTMLElement): void => {
  partOf({
    element,
    selector: '.mdmark-view-switch-item[data-mode="table"]',
  }).click();
};

// fill で要素に data-fill を付け、ボードと表形式の表を要素の高さに収める（正常系）
test("test_render_now_when_fill", async () => {
  // 準備
  await loadElement();
  const element = createSizedView();
  const measure = (selector: string) => {
    const area = partOf({ element, selector });
    return {
      over:
        area.getBoundingClientRect().bottom -
        element.getBoundingClientRect().bottom,
      hidden: area.scrollHeight - area.clientHeight,
      height: area.getBoundingClientRect().height,
    };
  };
  // 実行
  element.columns = columns();
  element.items = manyItems();
  element.group = "状態";
  element.fill = true;
  await flush();
  const marked = element.hasAttribute("data-fill");
  const board = measure(".mdmark-view-board");
  switchToTable(element);
  const table = measure(".mdmark-view-table .mdmark-table-scroll");
  const section = measure(".mdmark-view-table");
  const area = partOf({
    element,
    selector: ".mdmark-view-table .mdmark-table-scroll",
  });
  const headOffset = () =>
    partOf({ element, selector: "thead th" }).getBoundingClientRect().top -
    area.getBoundingClientRect().top;
  area.scrollTop = area.scrollHeight;
  await vi.waitFor(() => {
    expect(Math.abs(headOffset())).toBeLessThanOrEqual(1);
  });
  element.fill = false;
  await flush();
  const released = measure(".mdmark-view-table");
  // 検証
  expect(marked).toBe(true);
  expect(board.over).toBeLessThanOrEqual(0.5);
  expect(board.hidden).toBeGreaterThan(0);
  expect(table.over).toBeLessThanOrEqual(0.5);
  expect(table.hidden).toBeGreaterThan(0);
  expect(section.hidden).toBe(0);
  expect(element.hasAttribute("data-fill")).toBe(false);
  expect(released.height).toBeGreaterThan(240);
});

// fill の描き直しで、表示しているビューのスクロールの位置を保つ（正常系）
test("test_render_now_when_fill_redrawn", async () => {
  // 準備
  await loadElement();
  const element = createSizedView();
  const longColumns = [...columns(), "備考"];
  const longItems = () =>
    manyItems().map(({ key, values }) => ({
      key,
      values: { ...values, 備考: "x".repeat(120) },
    }));
  element.columns = longColumns;
  element.items = longItems();
  element.group = "状態";
  element.fill = true;
  await flush();
  const area = (selector: string) => partOf({ element, selector });
  // 実行（ボード）
  area(".mdmark-view-board").scrollTo(60, 80);
  element.items = longItems();
  await flush();
  const board = {
    top: area(".mdmark-view-board").scrollTop,
    left: area(".mdmark-view-board").scrollLeft,
  };
  // 実行（表形式）
  switchToTable(element);
  area(".mdmark-view-table th button").click();
  const orderBefore = shownKeys(element);
  area(".mdmark-view-table .mdmark-table-scroll").scrollTo(40, 90);
  element.items = longItems();
  await flush();
  // 検証
  expect(board).toEqual({ top: 80, left: 60 });
  const scroller = area(".mdmark-view-table .mdmark-table-scroll");
  expect([scroller.scrollTop, scroller.scrollLeft]).toEqual([90, 40]);
  expect(shownKeys(element)).toEqual(orderBefore);
  expect(orderBefore).not.toEqual(longItems().map(({ key }) => key));
});

// fill を指定しない描き直しでも、ボードと表の横のスクロールの位置を保つ（正常系）
test("test_render_now_when_scrolled_redrawn", async () => {
  // 準備
  await loadElement();
  const element = createSizedView();
  const longItems = () =>
    manyItems().map(({ key, values }) => ({
      key,
      values: { ...values, 備考: "x".repeat(120) },
    }));
  element.columns = [...columns(), "備考"];
  element.items = longItems();
  element.group = "状態";
  await flush();
  const area = (selector: string) => partOf({ element, selector });
  // 実行（ボード）
  area(".mdmark-view-board").scrollTo(60, 0);
  element.items = longItems();
  await flush();
  const boardLeft = area(".mdmark-view-board").scrollLeft;
  // 実行（表形式）
  switchToTable(element);
  area(".mdmark-view-table .mdmark-table-scroll").scrollTo(40, 0);
  element.items = longItems();
  await flush();
  // 検証
  expect(boardLeft).toBe(60);
  expect(area(".mdmark-view-table .mdmark-table-scroll").scrollLeft).toBe(40);
});

// 真偽値でない fill は通知ブロックにし、data-fill を取り除く（異常系）
test("test_render_now_when_fill_invalid", async () => {
  // 準備
  await loadElement();
  const element = createSizedView();
  element.columns = columns();
  element.items = items();
  element.fill = true;
  await flush();
  const marked = element.hasAttribute("data-fill");
  // 実行
  const assign = () => {
    element.fill = "yes";
  };
  // 検証
  expect(assign).not.toThrow();
  await flush();
  expect(marked).toBe(true);
  const notice = element.querySelector(".mdmark-notice")?.innerHTML ?? "";
  expect(notice).toContain("この箇所を表示できません");
  expect(notice).toContain("<code>fill</code>");
  expect(element.hasAttribute("data-fill")).toBe(false);
});

// resetKey が変わった場合のみ、縦の位置を先頭へ戻す（正常系）
test("test_render_now_when_reset_key_changed", async () => {
  // 準備
  await loadElement();
  const longItems = () =>
    manyItems().map(({ key, values }) => ({
      key,
      values: { ...values, 備考: "x".repeat(120) },
    }));
  const createLong = async (fill: boolean) => {
    const element = createSizedView();
    Object.assign(element, {
      columns: [...columns(), "備考"],
      items: longItems(),
      group: "状態",
      fill,
      scrollPosition: { resetKey: "a" },
    });
    await flush();
    return element;
  };
  const changes = [
    { change: { scrollPosition: { resetKey: "a" } }, items: true, top: 80 },
    { change: { scrollPosition: { resetKey: "b" } }, items: true, top: 0 },
    { change: { scrollPosition: { resetKey: "c" } }, items: false, top: 0 },
  ];
  const element = await createLong(true);
  for (const mode of ["board", "table"]) {
    const selector =
      mode === "board"
        ? ".mdmark-view-board"
        : ".mdmark-view-table .mdmark-table-scroll";
    if (mode === "table") {
      switchToTable(element);
    }
    Object.assign(element, { scrollPosition: { resetKey: "a" } });
    await flush();
    for (const { change, items: assignsItems, top } of changes) {
      partOf({ element, selector }).scrollTo(40, 80);
      // 実行
      Object.assign(
        element,
        change,
        assignsItems ? { items: longItems() } : {},
      );
      await flush();
      // 検証
      const { scrollTop, scrollLeft } = partOf({ element, selector });
      expect([mode, change, scrollTop, scrollLeft]).toEqual([
        mode,
        change,
        top,
        40,
      ]);
    }
  }
  // 実行・検証: fill を指定しないボードの横の位置は変えない
  const plain = await createLong(false);
  const board = () =>
    partOf({ element: plain, selector: ".mdmark-view-board" });
  board().scrollTo(60, 0);
  Object.assign(plain, { scrollPosition: { resetKey: "b" } });
  await flush();
  expect(board().scrollLeft).toBe(60);
});

// fill のビューは、縦にはみ出す要素にのみ、外側へ伝えない属性を付ける（正常系）
test("test_render_now_when_overscroll_contained", async () => {
  // 準備
  await loadElement();
  const element = createSizedView();
  Object.assign(element, {
    columns: columns(),
    items: manyItems(),
    group: "状態",
    fill: true,
  });
  await flush();
  const contained = async () => {
    await nextFrames();
    return [
      ...element.querySelectorAll<HTMLElement>("[data-mdmark-overscroll]"),
    ].map(({ classList }) => classList[0]);
  };
  // 実行
  const board = await contained();
  switchToTable(element);
  const table = await contained();
  element.items = manyItems().slice(0, 1);
  await flush();
  const few = await contained();
  element.items = manyItems();
  element.fill = false;
  await flush();
  const released = await contained();
  // 検証
  expect(board).toEqual(["mdmark-view-board"]);
  expect(table).toEqual(["mdmark-table-scroll"]);
  expect(few).toEqual([]);
  expect(released).toEqual([]);
});

// 誤った scrollPosition は通知ブロックにする（異常系）
test("test_render_now_when_scroll_position_invalid", async () => {
  // 準備
  await loadElement();
  const element = createSizedView();
  element.columns = columns();
  element.items = items();
  const assign = (scrollPosition: unknown) => () => {
    Object.assign(element, { scrollPosition });
  };
  // 実行・検証
  expect(assign({ key: "a" })).not.toThrow();
  await flush();
  expect(element.querySelector(".mdmark-notice")?.innerHTML).toContain(
    "<code>scrollPosition.key</code>",
  );
  expect(assign({ resetKey: "a" })).not.toThrow();
  await flush();
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(element.querySelector(".mdmark-view")).not.toBeNull();
});

// 描き直す直前のフォーカスを、描いた後に戻す（正常系）
test("test_render_now_when_focused", async () => {
  // 準備
  await loadElement();
  const element = createView();
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  await flush();
  const clicks = vi.fn();
  element.addEventListener("mdmark-item-click", clicks);
  const card = () =>
    element.querySelector<HTMLElement>('.mdmark-view-card[data-key="T2"]');
  const before = card();
  before?.focus();
  // 実行
  element.items = items();
  await flush();
  // 検証
  expect(before?.isConnected).toBe(false);
  expect(document.activeElement).toBe(card());
  // 準備: 部品のモジュールの読み込みを遅らせる
  const { clearPartModules, setPartModuleLoader } = await loadPartModules();
  clearPartModules();
  let release = (): void => {};
  setPartModuleLoader({
    name: "view",
    loader: () =>
      new Promise((resolve) => {
        release = () => {
          resolve(loadViews());
        };
      }),
  });
  const outside = document.createElement("button");
  document.body.append(outside);
  elements.push(outside);
  const drawn = card();
  // 実行: 読み込みを待つ間に、要素の外へ移す
  element.items = items();
  await Promise.resolve();
  outside.focus();
  release();
  await flush();
  // 検証
  expect(drawn?.isConnected).toBe(false);
  expect(document.activeElement).toBe(outside);
  expect(clicks).not.toHaveBeenCalled();
});

/** 中にボタンを持つ、列の末尾の要素 */
const createFooter = (): { footer: HTMLElement; button: HTMLElement } => {
  const footer = document.createElement("div");
  const button = document.createElement("button");
  button.textContent = "次へ";
  footer.append(button);
  return { footer, button };
};

/** 状態で列に分けたボードを持つ要素 */
const createBoard = (): BoardViewElement => {
  const element: BoardViewElement = createView();
  element.columns = columns();
  element.items = items();
  element.group = "状態";
  return element;
};

/** 要素が入っている列の見出しの値 */
const columnOf = (footer: HTMLElement): string | undefined =>
  footer
    .closest(".mdmark-view-column")
    ?.querySelector(".mdmark-view-column-name")?.textContent;

// boardColumns を drawView に指定し、boardColumns のみの代入でも描き直す（正常系）
test("test_render_now_when_board_columns", async () => {
  // 準備
  await loadElement();
  const calls = await recordDrawView();
  const element = createBoard();
  const { footer } = createFooter();
  const first = { 未着手: { count: 1234, footer } };
  // 実行
  element.boardColumns = first;
  await flush();
  const firstCalls = calls.length;
  const firstHooks = calls.at(-1);
  const firstColumn = columnOf(footer);
  element.boardColumns = { 完了: { footer } };
  await flush();
  // 検証
  expect(firstHooks?.["boardColumns"]).toEqual(first);
  expect(firstColumn).toBe("未着手");
  expect(calls).toHaveLength(firstCalls + 1);
  expect(element.contains(footer)).toBe(true);
  expect(columnOf(footer)).toBe("完了");
});

// 誤った boardColumns は通知ブロックにし、正しい指定で描き直す（異常系）
test("test_render_now_when_board_columns_invalid", async () => {
  // 準備
  await loadElement();
  const element = createBoard();
  // 実行
  const assign = () => {
    element.boardColumns = { 未着手: { count: -1 } };
  };
  expect(assign).not.toThrow();
  await flush();
  const notice = element.querySelector(".mdmark-notice")?.innerHTML ?? "";
  element.boardColumns = { 未着手: { count: 5 } };
  await flush();
  // 検証
  expect(notice).toContain("この箇所を表示できません");
  expect(notice).toContain("<code>boardColumns.未着手.count</code>");
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(element.querySelector(".mdmark-view-column-count")?.textContent).toBe(
    "5",
  );
});

// 列の末尾の要素の中のフォーカスを、描き直しの後に同じ要素へ戻す（正常系）
test("test_render_now_when_footer_focused", async () => {
  // 準備
  await loadElement();
  const element = createBoard();
  const { footer, button } = createFooter();
  element.boardColumns = { 未着手: { footer } };
  await flush();
  const clicks = vi.fn();
  element.addEventListener("mdmark-item-click", clicks);
  button.focus();
  const board = element.querySelector(".mdmark-view-board");
  // 実行
  element.items = items();
  await flush();
  const kept = document.activeElement;
  const redrawn = element.querySelector(".mdmark-view-board") !== board;
  element.boardColumns = {};
  await flush();
  // 検証
  expect(redrawn).toBe(true);
  expect(kept).toBe(button);
  expect(document.activeElement).toBe(
    element.querySelector(".mdmark-view-board"),
  );
  expect(clicks).not.toHaveBeenCalled();
});

// 末尾の要素の中の別のビューを、外側のビューのものとして扱わない（正常系）
test("test_render_now_when_view_in_footer", async () => {
  // 準備
  await loadElement();
  const { footer } = createFooter();
  const inner = createBoard();
  footer.append(inner);
  const element = createBoard();
  element.viewSwitch = false;
  element.boardColumns = { 未着手: { footer } };
  await flush();
  const card = () =>
    inner.querySelector<HTMLElement>('.mdmark-view-card[data-key="T2"]');
  /** 要素の最初のボードを隠しているか（外側のビューのボードは、中のビューより前にある） */
  const boardHidden = (view: HTMLElement) =>
    view.querySelector<HTMLElement>(".mdmark-view-board")?.hidden;
  // 実行: 中のビューのカードにフォーカスして、中のビューを描き直す
  const before = card();
  before?.focus();
  inner.items = items();
  await flush();
  // 検証
  expect(card()).not.toBe(before);
  expect(document.activeElement).toBe(card());
  // 実行: 中のビューを表形式にして、切り替えの無い外側のビューを描き直す
  inner.default = "table";
  await flush();
  const innerHidden = boardHidden(inner);
  element.items = items();
  await flush();
  // 検証
  expect(innerHidden).toBe(false);
  expect(boardHidden(element)).toBe(false);
  expect(boardHidden(inner)).toBe(true);
});
