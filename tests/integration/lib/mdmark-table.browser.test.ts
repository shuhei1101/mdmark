import { afterEach, expect, inject, test, vi } from "vitest";
import { cdp, page, server, userEvent } from "vitest/browser";
import type {
  MdmarkTableCellEditDetail,
  MdmarkTableColumn,
  MdmarkTableFeatures,
  MdmarkTableRow,
  MdmarkTableRowAddDetail,
  MdmarkTableState,
} from "../../../src/index.ts";
import { defined, isRecord } from "../../../src/shared/narrow.logic.ts";
import { checked, itemsOf } from "../../checked.ts";
import { unchecked } from "../../unchecked.ts";
import {
  hasTouch,
  holdMouse,
  moveMouseTo,
  pressCenter,
  releaseMouse,
} from "../pointer.ts";
import { scrollbarWidth } from "../scrollbar.ts";
import {
  dataRows,
  expectFits,
  expectRightInside,
  expectStacked,
  labelOf,
  shortValueTable,
  showPaper,
  showScreen,
  tablesIn,
  withPrintPage,
} from "./print-tables.ts";
import {
  countLayoutsDuring,
  expectSameStates,
  failRecalculation,
  hideAndShow,
  recordErrors,
  resizeTo,
  tableStateOf,
} from "./resized-tables.ts";
import {
  dragFinger,
  expectHeldAtEnds,
  expectPageScrolled,
  prepareScrollPage,
  scrollGestures,
} from "./scroll-gestures.ts";

/** 表のカスタム要素のプロパティ */
type TableElement = HTMLElement & {
  columns?: unknown;
  rows?: unknown;
  features?: unknown;
};

/** 描いた要素の幅（px） */
const TABLE_WIDTH = 800;
/** 2 行目のタイトルの文字数 */
const LONG_TITLE_LENGTH = 200;
/** 列の幅のつまみをドラッグする量（px） */
const RESIZE_DX = 80;
/** 表がはみ出す狭い要素の幅（px）。境目の幅を探す下端 */
const NARROW_WIDTH = 300;
/** 表がはみ出さない広い要素の幅（px）。境目の幅を探す上端（#849 の再現の幅の上限） */
const WIDE_WIDTH = 1600;

const placed: HTMLElement[] = [];
let built: Promise<unknown> | undefined;
let stylesheetLoaded: Promise<void> | undefined;

afterEach(() => {
  for (const element of placed.splice(0)) {
    element.remove();
  }
  vi.restoreAllMocks();
});

/** ビルドした配布物のファイルを、テスト用の開発サーバーが配る URL にする */
const distUrl = (file: string): string =>
  `/@fs${inject("builtRoot")}/dist/${file}`;

/** ビルドした CSS と JS を 1 度だけ読み込み、`<mdmark-table>` を登録した状態にする */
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
};

/** 4 列の列の定義 */
const columns = (
  overrides: Partial<Record<string, Partial<MdmarkTableColumn>>> = {},
): MdmarkTableColumn[] => [
  { key: "title", title: "タイトル", pinned: true, ...overrides["title"] },
  {
    key: "state",
    title: "状態",
    filter: { type: "select" },
    ...overrides["state"],
  },
  { key: "owner", title: "担当", ...overrides["owner"] },
  { key: "updated", title: "更新日", ...overrides["updated"] },
];

/** 5 行の行のデータ（1 行目は HTML の文字、2 行目は 200 文字のタイトル） */
const rows = (): MdmarkTableRow[] => [
  {
    key: "R1",
    values: {
      title: "<script>alert(1)</script>設計",
      state: "未着手",
      owner: "佐藤",
      updated: "2026-11-20",
    },
  },
  {
    key: "R2",
    values: {
      title: "長".repeat(LONG_TITLE_LENGTH),
      state: "進行中",
      owner: "鈴木",
      updated: "2026-11-22",
    },
  },
  {
    key: "R3",
    values: {
      title: "並べ替え",
      state: "進行中",
      owner: "佐藤",
      updated: "2026-11-18",
    },
  },
  {
    key: "R4",
    values: {
      title: "ピン止め",
      state: "完了",
      owner: "田中",
      updated: "2026-11-15",
    },
  },
  {
    key: "R5",
    values: {
      title: "行を押す",
      state: "未着手",
      owner: "鈴木",
      updated: "2026-11-21",
    },
  },
];

/** 既定の機能 */
const features = (extra: MdmarkTableFeatures = {}): MdmarkTableFeatures => ({
  count: {},
  columns: {},
  reorder: {},
  ...extra,
});

/** 幅 800px の `<mdmark-table>` を配置する（後ろに文字 `後ろの段落` の段落を持つ）。`display` が `false` なら利用側の CSS で `display` を指定しない */
const placeTable = async ({
  display,
}: {
  display?: boolean;
} = {}): Promise<TableElement> => {
  await loadBuilt();
  const container = document.createElement("div");
  const element: TableElement = document.createElement("mdmark-table");
  if (display !== false) {
    element.style.display = "block";
  }
  element.style.width = `${String(TABLE_WIDTH)}px`;
  const after = document.createElement("p");
  after.textContent = "後ろの段落";
  container.append(element, after);
  document.body.append(container);
  placed.push(container);
  return element;
};

/** 指定を代入して描き終えるまで待つ */
const assign = async ({
  element,
  spec,
}: {
  element: TableElement;
  spec: {
    columns?: unknown;
    rows?: unknown;
    features?: unknown;
    pageSize?: unknown;
    state?: unknown;
    rowProcessing?: unknown;
    totalRows?: unknown;
    fill?: unknown;
    scrollPosition?: unknown;
  };
}): Promise<void> => {
  Object.assign(element, spec);
  await new Promise((resolve) => setTimeout(resolve, 0));
};

/** 要素の中を CSS セレクタで 1 つ参照する（無ければ失敗する） */
const find = <T extends Element>({
  root,
  selector,
  type,
}: {
  root: Element;
  selector: string;
  /** 参照する要素の種類（\`instanceof\` で確認する） */
  type: abstract new () => T;
}): T => {
  const found = root.querySelector(selector);
  if (!(found instanceof type)) {
    throw new Error(`見つからない: ${selector}`);
  }
  return found;
};

/** 本文の行 */
const bodyRows = (element: Element): HTMLTableRowElement[] => [
  ...element.querySelectorAll<HTMLTableRowElement>(
    "tbody tr:not(.mdmark-table-empty)",
  ),
];

/** 表示している本文の行のキー */
const shownKeys = (element: Element): string[] =>
  bodyRows(element)
    .filter((row) => !row.hidden)
    .map((row) => row.dataset["key"] ?? "");

/** 最下段の見出しのセル */
const heads = (element: Element): HTMLTableCellElement[] => [
  ...element.querySelectorAll<HTMLTableCellElement>("thead tr:last-child th"),
];

/** 表示している見出しの列のキー */
const shownColumnKeys = (element: Element): string[] =>
  heads(element)
    .filter((head) => !head.hidden)
    .map((head) => head.dataset["columnKey"] ?? "");

/** 列のキーの見出しのセル */
const headOf = ({
  element,
  key,
}: {
  element: Element;
  key: string;
}): HTMLTableCellElement => {
  const head = heads(element).find((cell) => cell.dataset["columnKey"] === key);
  if (!head) {
    throw new Error(`見出しが無い: ${key}`);
  }
  return head;
};

/** 行のキーと列のキーのセル（今の並びで参照する） */
const cellOf = ({
  element,
  rowKey,
  columnKey,
}: {
  element: Element;
  rowKey: string;
  columnKey: string;
}): HTMLTableCellElement => {
  const position = heads(element).indexOf(headOf({ element, key: columnKey }));
  const row = bodyRows(element).find((tr) => tr.dataset["key"] === rowKey);
  const cell = row?.cells[position];
  if (!cell) {
    throw new Error(`セルが無い: ${rowKey} ${columnKey}`);
  }
  return cell;
};

/** 状態の絞り込みで値を 1 つ選ぶ */
const filterState = ({
  element,
  value,
}: {
  element: Element;
  value: string;
}): void => {
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "state" }),
    selector: ".mdmark-filter",
  }).click();
  const drawer = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-filter-drawer:not([hidden])",
  });
  const checkbox = [
    ...drawer.querySelectorAll<HTMLInputElement>("input[type=checkbox]"),
  ].find((input) => input.closest("label")?.textContent.includes(value));
  if (!checkbox) {
    throw new Error(`絞り込みの候補が無い: ${value}`);
  }
  checkbox.click();
};

/** 表のメニューのボタンの `aria-label` の件数（`{表示している行の数} / {全ての行の数} 件`） */
const countText = (element: Element): string =>
  /（(\d+ \/ \d+ 件)/.exec(
    find({
      type: Element,
      root: element,
      selector: "button.mdmark-table-menu",
    }).getAttribute("aria-label") ?? "",
  )?.[1] ?? "";

/** キーを押す */
const press = ({ target, key }: { target: Element; key: string }): void => {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
};

/** 表のメニューのテーブル設定を開き、記載した順の列の位置の項目の要素を返却する関数を返却する */
const openSettings = (
  element: Element,
): ((args: { column: number; selector: string }) => HTMLElement) => {
  find({
    type: HTMLButtonElement,
    root: element,
    selector: "button.mdmark-table-menu",
  }).click();
  find({
    type: HTMLButtonElement,
    root: element,
    selector: 'button.mdmark-table-menu-item[data-action="settings"]',
  }).click();
  const panel = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-table-settings",
  });
  return ({ column, selector }) =>
    find({
      type: HTMLElement,
      root: panel,
      selector: `.mdmark-table-settings-item[data-column="${String(column)}"] ${selector}`,
    });
};

/** 列の幅のつまみに `pointerdown` から `pointerup` までを送信する */
const dragResizeHandle = ({
  handle,
  dx,
}: {
  handle: HTMLElement;
  dx: number;
}): void => {
  const rect = handle.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const init = {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
  };
  handle.dispatchEvent(
    new PointerEvent("pointerdown", { ...init, clientX: x, clientY: y }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointermove", { ...init, clientX: x + dx, clientY: y }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointerup", { ...init, clientX: x + dx, clientY: y }),
  );
};

/** 2 つの矩形が重なるか */
const overlaps = ({ a, b }: { a: DOMRect; b: DOMRect }): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// 列の定義と行のデータから表を描き、並べ替え・絞り込み・列の幅・列の表示と並び順を操作する（正常系）
test("test_normal", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const element = await placeTable();
  // 実行
  await assign({
    element,
    spec: {
      columns: columns(),
      rows: rows(),
      features: features(),
    },
  });
  // 検証: 囲みと表
  expect(element.querySelectorAll(":scope > .mdmark")).toHaveLength(1);
  const table = find({
    type: HTMLTableElement,
    root: element,
    selector: ".mdmark table",
  });
  expect(table.querySelector("thead tr")).not.toBeNull();
  expect(
    headOf({ element, key: "title" }).querySelector(".mdmark-pin"),
  ).not.toBeNull();
  expect(
    headOf({ element, key: "state" }).querySelector(".mdmark-filter"),
  ).not.toBeNull();
  expect(bodyRows(element)).toHaveLength(5);
  // 検証: HTML の文字はそのまま出る
  expect(
    cellOf({ element, rowKey: "R1", columnKey: "title" }).textContent,
  ).toBe("<script>alert(1)</script>設計");
  expect(element.querySelector("script")).toBeNull();
  // 検証: 200 文字のタイトルは折り返し、隣のセルと重ならない
  const longCell = cellOf({ element, rowKey: "R2", columnKey: "title" });
  const nextCell = cellOf({ element, rowKey: "R2", columnKey: "state" });
  expect(longCell.getBoundingClientRect().height).toBeGreaterThan(
    nextCell.querySelector("*")?.getBoundingClientRect().height ??
      Number.parseFloat(getComputedStyle(nextCell).lineHeight),
  );
  expect(
    overlaps({
      a: longCell.getBoundingClientRect(),
      b: nextCell.getBoundingClientRect(),
    }),
  ).toBe(false);
  // 検証: 表は要素の中で横にスクロールし、右端までスクロールしてもタイトルの列は左端に留まる
  const scroller = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-table-scroll",
  });
  expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
  scroller.scrollLeft = scroller.scrollWidth;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(scroller.scrollLeft).toBeGreaterThan(0);
  const scrollerLeft = scroller.getBoundingClientRect().left;
  for (const pinned of [headOf({ element, key: "title" }), longCell]) {
    expect(
      Math.abs(pinned.getBoundingClientRect().left - scrollerLeft),
    ).toBeLessThan(1);
  }
  scroller.scrollLeft = 0;
  // 実行・検証: 更新日の見出しで並べ替える
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  expect(headOf({ element, key: "updated" }).getAttribute("aria-sort")).toBe(
    "descending",
  );
  expect(shownKeys(element)).toEqual(["R2", "R5", "R1", "R3", "R4"]);
  // 実行・検証: 状態で 進行中 に絞り込む
  filterState({ element, value: "進行中" });
  expect(shownKeys(element)).toEqual(["R2", "R3"]);
  expect(countText(element)).toBe("2 / 5 件");
  // 実行・検証: 担当の列の幅を広げる
  const owner = headOf({ element, key: "owner" });
  const before = owner.offsetWidth;
  dragResizeHandle({
    handle: find({
      type: HTMLElement,
      root: owner,
      selector: ":scope > .mdmark-col-resize",
    }),
    dx: RESIZE_DX,
  });
  expect(headOf({ element, key: "owner" }).offsetWidth).toBeGreaterThan(before);
  // 実行・検証: テーブル設定で更新日を隠し、担当を状態の前へ動かす
  const control = openSettings(element);
  control({ column: 3, selector: ".mdmark-table-settings-eye" }).click();
  expect(shownColumnKeys(element)).toEqual(["title", "state", "owner"]);
  press({
    target: control({ column: 2, selector: ".mdmark-table-settings-grip" }),
    key: "ArrowUp",
  });
  expect(shownColumnKeys(element)).toEqual(["title", "owner", "state"]);
  const firstRow = bodyRows(element).find((row) => !row.hidden);
  const shownCells = [...(firstRow?.cells ?? [])].filter(
    (cell) => !cell.hidden,
  );
  expect(shownCells.map((cell) => cell.dataset["label"])).toEqual([
    "タイトル",
    "担当",
    "状態",
  ]);
});

// 編集できない列のセルを押すか、行にフォーカスして Enter を押すと、行のキーで行の押下を送信する（正常系（行を押す））
test("test_normal_when_row_clicked", async () => {
  // 準備
  const element = await placeTable();
  const owner = columns().map((column) =>
    column.key === "owner"
      ? {
          ...column,
          render: (value: string | number | null) => {
            const link = document.createElement("a");
            link.href = "#owner";
            link.textContent = String(value);
            return link;
          },
        }
      : column,
  );
  await assign({
    element,
    spec: { columns: owner, rows: rows(), features: features() },
  });
  const keys: string[] = [];
  element.addEventListener("mdmark-row-click", (event) => {
    keys.push(event.detail.key);
  });
  // 実行: 3 行目の状態のセルを押す
  cellOf({ element, rowKey: "R3", columnKey: "state" }).click();
  // 実行: 3 行目から ↓ で 4 行目へ移して Enter を押す
  const third = bodyRows(element)[2];
  third?.focus();
  press({ target: document.activeElement ?? element, key: "ArrowDown" });
  press({ target: document.activeElement ?? element, key: "Enter" });
  const focused = document.activeElement;
  // 実行: 並べ替え・ピン止め・絞り込みのボタンとセルの中のリンクを押す
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "title" }),
    selector: ".mdmark-pin",
  }).click();
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "state" }),
    selector: ".mdmark-filter",
  }).click();
  find({
    type: HTMLAnchorElement,
    root: cellOf({ element, rowKey: "R1", columnKey: "owner" }),
    selector: "a",
  }).click();
  // 検証
  expect(keys).toEqual(["R3", "R4"]);
  expect(focused).toBe(
    bodyRows(element).find((row) => row.dataset["key"] === "R4"),
  );
  expect(
    bodyRows(element).filter((row) => row.getAttribute("tabindex") === "0"),
  ).toHaveLength(1);
});

// 編集できる列のセルを入力欄にし、確定するとセルの編集を送信する（正常系（セルを編集する））
test("test_normal_when_cell_edited", async () => {
  // 準備
  const element = await placeTable();
  await assign({
    element,
    spec: {
      columns: columns({ owner: { editable: true } }),
      rows: rows(),
      features: features(),
    },
  });
  const edits: MdmarkTableCellEditDetail[] = [];
  const clicks = vi.fn();
  element.addEventListener("mdmark-cell-edit", (event) => {
    edits.push(event.detail);
  });
  element.addEventListener("mdmark-row-click", clicks);
  // 実行: 2 行目の担当のセルを押す
  cellOf({ element, rowKey: "R2", columnKey: "owner" }).click();
  const input = find({
    type: HTMLInputElement,
    root: cellOf({ element, rowKey: "R2", columnKey: "owner" }),
    selector: "input",
  });
  // 検証
  expect(input.value).toBe("鈴木");
  expect(document.activeElement).toBe(input);
  expect(clicks).not.toHaveBeenCalled();
  // 実行: 田中 を入れて Enter を押す
  await userEvent.fill(input, "田中");
  press({ target: input, key: "Enter" });
  // 検証
  expect(edits).toEqual([
    { key: "R2", column: "owner", oldValue: "鈴木", value: "田中" },
  ]);
  expect(
    cellOf({ element, rowKey: "R2", columnKey: "owner" }).textContent,
  ).toBe("田中");
  // 実行: 3 行目で F2 を押し、入力して Esc を押す
  const third = bodyRows(element).find((row) => row.dataset["key"] === "R3");
  third?.focus();
  press({ target: third ?? element, key: "F2" });
  const escaped = find({
    type: HTMLInputElement,
    root: cellOf({ element, rowKey: "R3", columnKey: "owner" }),
    selector: "input",
  });
  escaped.value = "高橋";
  press({ target: escaped, key: "Escape" });
  // 実行: 4 行目を値を変えずに確定する
  cellOf({ element, rowKey: "R4", columnKey: "owner" }).click();
  press({
    target: find({
      type: HTMLInputElement,
      root: cellOf({ element, rowKey: "R4", columnKey: "owner" }),
      selector: "input",
    }),
    key: "Enter",
  });
  // 実行: タイトルのセルを押す
  cellOf({ element, rowKey: "R5", columnKey: "title" }).click();
  // 検証
  expect(
    cellOf({ element, rowKey: "R3", columnKey: "owner" }).textContent,
  ).toBe("佐藤");
  expect(edits).toHaveLength(1);
  expect(
    cellOf({ element, rowKey: "R5", columnKey: "title" }).querySelector(
      "input",
    ),
  ).toBeNull();
});

// 行追加 を押すと行の追加を送信し、指定し直した行のデータで並べ替えと絞り込みを保って行を更新する（正常系（行を追加する））
test("test_normal_when_row_added", async () => {
  // 準備
  const element = await placeTable();
  await assign({
    element,
    spec: {
      columns: columns(),
      rows: rows(),
      features: features({ add: {} }),
    },
  });
  const added = {
    key: "R6",
    values: {
      title: "行を追加",
      state: "進行中",
      owner: "佐藤",
      updated: "2026-11-21",
    },
  };
  const adds = vi.fn(() => {
    element.rows = [...rows(), added];
  });
  element.addEventListener("mdmark-row-add", adds);
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  filterState({ element, value: "進行中" });
  const button = find({
    type: HTMLButtonElement,
    root: element,
    selector: ".mdmark-table-add-button",
  });
  const table = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-table-scroll",
  });
  // 検証: 表の下の左端に 行追加 のボタン
  expect(button.textContent).toBe("行追加");
  expect(button.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    table.getBoundingClientRect().bottom,
  );
  expect(
    Math.abs(
      button.getBoundingClientRect().left - table.getBoundingClientRect().left,
    ),
  ).toBeLessThan(TABLE_WIDTH / 4);
  // 実行
  button.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証
  expect(adds).toHaveBeenCalledTimes(1);
  expect(countText(element)).toBe("3 / 6 件");
  expect(shownKeys(element)).toEqual(["R2", "R6", "R3"]);
  expect(headOf({ element, key: "updated" }).getAttribute("aria-sort")).toBe(
    "descending",
  );
  // 検証: 開いたままの絞り込みのドロワーの選択
  const checked = [
    ...element.querySelectorAll<HTMLInputElement>(
      ".mdmark-filter-drawer:not([hidden]) input[type=checkbox]:checked",
    ),
  ].map((input) => input.closest("label")?.textContent.trim());
  expect(checked).toEqual([expect.stringContaining("進行中")]);
});

// 描き方の関数が返却した要素をセルに配置し、並べ替えと絞り込みは行のデータの値で動かす（正常系（セルの中身を差し替える））
test("test_normal_when_cell_content_replaced", async () => {
  // 準備
  const element = await placeTable();
  const render = vi.fn(
    ({ value }: { value: string | number | null; row: MdmarkTableRow }) => {
      const badge = document.createElement("span");
      badge.className = "app-badge";
      badge.textContent = `● ${String(value)}`;
      return badge;
    },
  );
  const data = rows();
  // 実行
  await assign({
    element,
    spec: {
      columns: columns({ state: { render } }),
      rows: data,
      features: features(),
    },
  });
  // 検証
  for (const row of data) {
    expect(
      cellOf({ element, rowKey: row.key, columnKey: "state" }).querySelectorAll(
        "span.app-badge",
      ),
    ).toHaveLength(1);
  }
  for (const [index, row] of data.entries()) {
    expect(render.mock.calls[index]?.[0]?.row).toEqual(row);
  }
  // 実行: 状態の見出しで並べ替える
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "state" }),
    selector: ".mdmark-sort",
  }).click();
  // 検証: 最初の押下は降順
  const order = shownKeys(element).map(
    (key) => data.find((row) => row.key === key)?.values["state"],
  );
  expect(headOf({ element, key: "state" }).getAttribute("aria-sort")).toBe(
    "descending",
  );
  expect(order).toEqual(
    [...order].sort((...[a, b]) => String(b).localeCompare(String(a), "ja")),
  );
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "state" }),
    selector: ".mdmark-filter",
  }).click();
  const candidates = [
    ...element.querySelectorAll<HTMLInputElement>(
      ".mdmark-filter-drawer:not([hidden]) input[type=checkbox]",
    ),
  ].map((input) => input.value);
  expect(new Set(candidates)).toEqual(
    new Set(data.map((row) => String(row.values["state"]))),
  );
});

// 指定に誤りがあると、例外を投げずに通知ブロックを配置する（異常系（データの誤り・通知ブロック））
test("test_error_when_data_invalid", async () => {
  // 準備
  const invalid: Array<{
    spec: {
      columns: unknown;
      rows: unknown;
      features?: unknown;
      fill?: unknown;
      scrollPosition?: unknown;
    };
    name: string;
  }> = [
    { spec: { columns: columns(), rows: "R1" }, name: "rows" },
    {
      spec: {
        columns: [
          { key: "a", title: "担当" },
          { key: "b", title: "担当" },
        ],
        rows: [],
      },
      name: "columns[1].title",
    },
    {
      spec: { columns: columns(), rows: rows(), features: { total: {} } },
      name: "features.total",
    },
    {
      spec: { columns: columns(), rows: rows(), features: { rowpress: false } },
      name: "features.rowpress",
    },
    {
      spec: {
        columns: columns(),
        rows: rows(),
        features: { rowpress: { enabled: "false" } },
      },
      name: "features.rowpress.enabled",
    },
    { spec: { columns: columns(), rows: rows(), fill: "yes" }, name: "fill" },
    ...[
      { scrollPosition: "top", name: "scrollPosition" },
      { scrollPosition: { key: "a" }, name: "scrollPosition.key" },
      { scrollPosition: { resetKey: 1 }, name: "scrollPosition.resetKey" },
    ].map(({ scrollPosition, name }) => ({
      spec: { columns: columns(), rows: rows(), scrollPosition },
      name,
    })),
  ];
  for (const { spec, name } of invalid) {
    const element = await placeTable();
    // 実行
    const assignInvalid = () => Object.assign(element, spec);
    expect(assignInvalid).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // 検証
    const notice = find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-notice",
    });
    expect(notice.getAttribute("role")).toBe("status");
    expect(notice.textContent).toContain("この表を表示できません");
    expect(
      [...notice.querySelectorAll("code")].map((code) => code.textContent),
    ).toContain(name);
    expect(element.querySelector("table")).toBeNull();
    const after = element.nextElementSibling as HTMLElement;
    expect(after.textContent).toBe("後ろの段落");
    expect(after.getBoundingClientRect().height).toBeGreaterThan(0);
    // 実行・検証: 正しい指定を代入し直すと表を描く
    await assign({
      element,
      spec: {
        columns: columns(),
        rows: rows(),
        features: {},
        fill: undefined,
        scrollPosition: undefined,
      },
    });
    expect(element.querySelector(".mdmark-notice")).toBeNull();
    expect(element.querySelector("table")).not.toBeNull();
  }
});

/** 表の状態のイベントの detail を記録する配列を返却する */
const recordStates = (element: HTMLElement): MdmarkTableState[] => {
  const states: MdmarkTableState[] = [];
  element.addEventListener("mdmark-table-state", (event) => {
    states.push(event.detail);
  });
  return states;
};

/** 状態の値ごとの並べ替えの順 */
const STATE_SORT_ORDER = { 未着手: 1, 停止中: 2, 進行中: 3, 完了: 4 };

/** 状態の値が `R1`〜`R7` の順に `完了`・`保留`・`未着手`・`進行中`・`停止中`・`未着手`・`null` の 7 行の行のデータ */
const sortOrderRows = (): MdmarkTableRow[] =>
  ["完了", "保留", "未着手", "進行中", "停止中", "未着手", null].map(
    (...[state, index]) => ({
      key: `R${String(index + 1)}`,
      values: {
        title: `タスク${String(index + 1)}`,
        state,
        owner: "田中",
        updated: `2026-11-0${String(index + 1)}`,
      },
    }),
  );

/** 状態の絞り込みの候補の値 */
const stateOptions = (element: Element): string[] => {
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "state" }),
    selector: ".mdmark-filter",
  }).click();
  const drawer = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-filter-drawer:not([hidden])",
  });
  return [
    ...drawer.querySelectorAll<HTMLInputElement>("input[type=checkbox]"),
  ].map((input) => input.value);
};

// sortOrder を持つ列を押すと番号の順に並べ、state.sort で描いた直後も同じ順にする（正常系（値ごとの並べ替えの順））
test("test_normal_when_sort_order_specified", async () => {
  // 準備
  const element: TableElement & {
    state?: MdmarkTableState;
  } = await placeTable();
  const plain = await placeTable();
  await assign({
    element,
    spec: {
      columns: columns({ state: { sortOrder: STATE_SORT_ORDER } }),
      rows: sortOrderRows(),
      features: features(),
    },
  });
  await assign({
    element: plain,
    spec: {
      columns: columns(),
      rows: sortOrderRows(),
      features: features(),
    },
  });
  const states = recordStates(element);
  const sortButton = () =>
    find({
      type: HTMLButtonElement,
      root: headOf({ element, key: "state" }),
      selector: ".mdmark-sort",
    });
  const descending = ["R1", "R4", "R5", "R3", "R6", "R2", "R7"];
  // 実行・検証: 状態の列の見出しを 3 回押す
  sortButton().click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(shownKeys(element)).toEqual(descending);
  expect(states.at(-1)?.sort).toEqual({ key: "state", direction: "desc" });
  sortButton().click();
  expect(shownKeys(element)).toEqual([
    "R3",
    "R6",
    "R5",
    "R4",
    "R1",
    "R7",
    "R2",
  ]);
  sortButton().click();
  expect(shownKeys(element)).toEqual([
    "R1",
    "R2",
    "R3",
    "R4",
    "R5",
    "R6",
    "R7",
  ]);
  // 実行・検証: 状態の列の降順の state を代入する
  element.state = { sort: { key: "state", direction: "desc" } };
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(shownKeys(element)).toEqual(descending);
  // 検証: 絞り込みの選択肢の並びと、更新日の列の並べ替えは指定しないときと同じ
  expect(stateOptions(element)).toEqual(stateOptions(plain));
  for (const target of [element, plain]) {
    find({
      type: HTMLButtonElement,
      root: headOf({ element: target, key: "updated" }),
      selector: ".mdmark-sort",
    }).click();
  }
  expect(shownKeys(element)).toEqual(shownKeys(plain));
});

// 番号が整数でないかオブジェクトでない sortOrder は、表を描かずに通知ブロックを出す（異常系（読み込めない並べ替えの順））
test("test_error_when_sort_order_invalid", async () => {
  // 準備
  const invalid: unknown[] = [{ 未着手: 1, 完了: "4" }, ["未着手"]];
  for (const sortOrder of invalid) {
    const element = await placeTable();
    // 実行
    const assignInvalid = () =>
      Object.assign(element, {
        columns: columns({
          state: { sortOrder: unchecked<Record<string, number>>(sortOrder) },
        }),
        rows: rows(),
        features: features(),
      });
    expect(assignInvalid).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // 検証
    const notice = find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-notice",
    });
    expect(notice.textContent).toContain("この表を表示できません");
    expect(
      [...notice.querySelectorAll("code")].map((code) => code.textContent),
    ).toContain("columns[1].sortOrder");
    expect(element.querySelector("table")).toBeNull();
    const after = element.nextElementSibling as HTMLElement;
    expect(after.textContent).toBe("後ろの段落");
    expect(after.getBoundingClientRect().height).toBeGreaterThan(0);
  }
});

// 行ごとに編集の可否と class を指定し、並べ替えた後も同じ行とセルに付けたままにする（正常系（行ごとの指定））
test("test_normal_when_row_options_given", async () => {
  // 準備
  const element = await placeTable();
  const data = rows().map((row) => {
    if (row.key === "R2") {
      return { ...row, editable: false };
    }
    if (row.key === "R3") {
      return { ...row, className: "is-withdrawn" };
    }
    if (row.key === "R4") {
      return { ...row, cellClassNames: { owner: "is-dirty" } };
    }
    return row;
  });
  const clicks: string[] = [];
  element.addEventListener("mdmark-row-click", (event) => {
    clicks.push(event.detail.key);
  });
  // 実行
  await assign({
    element,
    spec: {
      columns: columns({ owner: { editable: true } }),
      rows: data,
      features: features(),
    },
  });
  // 検証: 行とセルの class
  const rowOf = (key: string): HTMLTableRowElement => {
    const row = bodyRows(element).find((tr) => tr.dataset["key"] === key);
    if (!row) {
      throw new Error(`行が無い: ${key}`);
    }
    return row;
  };
  expect(rowOf("R3").classList.contains("is-withdrawn")).toBe(true);
  expect(
    cellOf({ element, rowKey: "R4", columnKey: "owner" }).classList.contains(
      "is-dirty",
    ),
  ).toBe(true);
  expect(
    bodyRows(element).filter((row) => row.classList.contains("is-withdrawn")),
  ).toHaveLength(1);
  expect(element.querySelectorAll("td.is-dirty")).toHaveLength(1);
  // 実行・検証: 編集できない行の担当のセルは押しても入力欄にならず、行の押下が届く
  const locked = cellOf({ element, rowKey: "R2", columnKey: "owner" });
  expect(locked.classList.contains("mdmark-cell-editable")).toBe(false);
  locked.click();
  expect(locked.querySelector("input")).toBeNull();
  expect(clicks).toEqual(["R2"]);
  rowOf("R2").focus();
  press({ target: rowOf("R2"), key: "F2" });
  expect(
    cellOf({ element, rowKey: "R2", columnKey: "owner" }).querySelector(
      "input",
    ),
  ).toBeNull();
  // 実行: 更新日で並べ替える
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  // 検証
  expect(shownKeys(element)).toEqual(["R2", "R5", "R1", "R3", "R4"]);
  expect(rowOf("R3").classList.contains("is-withdrawn")).toBe(true);
  expect(
    cellOf({ element, rowKey: "R4", columnKey: "owner" }).classList.contains(
      "is-dirty",
    ),
  ).toBe(true);
});

// focusRow(key) でその行を画面に入れてフォーカスを移し、↑↓ の移動の起点にする（正常系（行へフォーカスを移す））
test("test_normal_when_row_focused", async () => {
  // 準備
  const element = await placeTable();
  element.style.height = "120px";
  element.style.overflow = "auto";
  await assign({
    element,
    spec: {
      columns: columns(),
      rows: rows(),
      features: features(),
    },
  });
  const table = checked({ value: element, is: isPagedElement });
  // 実行
  table.focusRow("R5");
  await new Promise((resolve) => requestAnimationFrame(resolve));
  // 検証
  const fifth = bodyRows(element).find((row) => row.dataset["key"] === "R5");
  expect(document.activeElement).toBe(fifth);
  expect(fifth?.getAttribute("tabindex")).toBe("0");
  const box = element.getBoundingClientRect();
  const rowBox = fifth?.getBoundingClientRect();
  expect(rowBox?.top ?? -1).toBeGreaterThanOrEqual(box.top - 1);
  expect(rowBox?.bottom ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(
    box.bottom + 1,
  );
  // 実行・検証: ↑ で 4 行目へ移る
  press({ target: document.activeElement ?? element, key: "ArrowUp" });
  expect((document.activeElement as HTMLElement | null)?.dataset["key"]).toBe(
    "R4",
  );
  // 実行・検証: 無いキーは例外を投げずフォーカスを動かさない
  const focusMissing = () => {
    table.focusRow("X");
  };
  expect(focusMissing).not.toThrow();
  expect((document.activeElement as HTMLElement | null)?.dataset["key"]).toBe(
    "R4",
  );
});

// 行の追加の入力行で行のキーと値を入れ、検査の誤りを出し、確定で行のキーと値を持つ行の追加を送信する（正常系（行のキーを入力して行を追加する））
test("test_normal_when_row_added_with_key", async () => {
  // 準備
  const element = await placeTable();
  const data = rows().map((...[row, index]) => ({
    ...row,
    key: `T-${String(index + 1)}`,
  }));
  const validateKey = ({ key }: { key: string }): string | null =>
    key.startsWith("T-") ? null : "T- で始めてください。";
  await assign({
    element,
    spec: {
      columns: columns(),
      rows: data,
      features: features({ add: { keyTitle: "行のキー", validateKey } }),
    },
  });
  const details: MdmarkTableRowAddDetail[] = [];
  element.addEventListener("mdmark-row-add", (event) => {
    details.push(event.detail);
    if (details.length === 1) {
      event.preventDefault();
    }
  });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const keyInput = () =>
    find({
      type: HTMLInputElement,
      root: element,
      selector: ".mdmark-table-add-key",
    });
  const submit = async () => {
    find({
      type: HTMLButtonElement,
      root: element,
      selector: ".mdmark-table-add-submit",
    }).click();
    await flush();
  };
  const errorText = () => {
    const id = keyInput().getAttribute("aria-describedby") ?? "";
    return element.querySelector(`#${CSS.escape(id)}`)?.textContent ?? "";
  };
  // 実行: 行追加 を押す
  find({
    type: HTMLButtonElement,
    root: element,
    selector: ".mdmark-table-add-button",
  }).click();
  await flush();
  // 検証: 入力行
  expect(details).toEqual([]);
  expect(document.activeElement).toBe(keyInput());
  expect(
    [...element.querySelectorAll("label.mdmark-table-add-label")].map((label) =>
      label.childNodes[0]?.textContent?.trim(),
    ),
  ).toEqual(["行のキー", "タイトル", "状態", "担当", "更新日"]);
  expect(
    find({
      type: Element,
      root: element,
      selector: ".mdmark-table-add-cancel",
    }).textContent.trim(),
  ).toBe("キャンセル");
  // 実行・検証: 空のキー
  await submit();
  expect(details).toEqual([]);
  expect(
    find({ type: Element, root: element, selector: ".mdmark-table-add-error" })
      .textContent,
  ).toBe(
    "行のキーが空のため追加できませんでした。行のキーを入力してください。",
  );
  // 実行・検証: 既にあるキー
  await userEvent.fill(keyInput(), "T-3");
  await submit();
  expect(details).toEqual([]);
  expect(keyInput().getAttribute("aria-invalid")).toBe("true");
  expect(errorText()).toBe(
    "行のキー T-3 は既にあるため追加できませんでした。別のキーを入力してください。",
  );
  expect(keyInput().value).toBe("T-3");
  // 実行・検証: validateKey の誤り
  await userEvent.fill(keyInput(), "X-1");
  await submit();
  expect(details).toEqual([]);
  expect(errorText()).toBe("T- で始めてください。");
  // 実行・検証: 確定して preventDefault すると入力行が残る
  await userEvent.fill(keyInput(), "T-6");
  await userEvent.fill(
    find({
      type: HTMLInputElement,
      root: element,
      selector: '.mdmark-table-add-value[data-field="0"]',
    }),
    "行のキーを入れる",
  );
  await submit();
  expect(details).toHaveLength(1);
  expect(details[0]?.key).toBe("T-6");
  expect(details[0]?.values?.["title"]).toBe("行のキーを入れる");
  expect(element.querySelector(".mdmark-table-add-input")).not.toBeNull();
  // 実行・検証: もう一度押すと入力行が閉じる
  await submit();
  expect(details).toHaveLength(2);
  expect(element.querySelector(".mdmark-table-add-input")).toBeNull();
  // 実行・検証: Esc で閉じてボタンへフォーカスを戻す
  find({
    type: HTMLButtonElement,
    root: element,
    selector: ".mdmark-table-add-button",
  }).click();
  await flush();
  press({ target: keyInput(), key: "Escape" });
  await flush();
  expect(details).toHaveLength(2);
  expect(element.querySelector(".mdmark-table-add-input")).toBeNull();
  expect(document.activeElement).toBe(
    find({
      type: Element,
      root: element,
      selector: ".mdmark-table-add-button",
    }),
  );
});

// 利用者の操作で状態のイベントを送信し、保存した状態を別の要素に代入すると同じ状態で描く（正常系（表の状態を保持して戻す））
test("test_normal_when_state_restored", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const first = await placeTable();
  const second: TableElement & {
    state?: MdmarkTableState;
  } = await placeTable();
  const spec = {
    columns: columns(),
    rows: rows(),
    features: features({ resize: {} }),
  };
  await assign({ element: first, spec });
  await assign({ element: second, spec });
  const states = recordStates(first);
  const secondStates = recordStates(second);
  // 実行: 5 つの操作
  find({
    type: HTMLButtonElement,
    root: headOf({ element: first, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  filterState({ element: first, value: "進行中" });
  find({
    type: HTMLButtonElement,
    root: headOf({ element: first, key: "owner" }),
    selector: ".mdmark-pin",
  }).click();
  openSettings(first)({
    column: 3,
    selector: ".mdmark-table-settings-eye",
  }).click();
  dragResizeHandle({
    handle: find({
      type: HTMLElement,
      root: headOf({ element: first, key: "owner" }),
      selector: ":scope > .mdmark-col-resize",
    }),
    dx: RESIZE_DX,
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証
  expect(states).toHaveLength(5);
  const last = defined(states.at(-1));
  expect(Object.keys(last).sort()).toEqual(
    ["filters", "hidden", "order", "page", "pinned", "sort", "widths"].sort(),
  );
  // 実行: 2 つ目の要素に代入する
  second.state = last;
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証
  expect(shownKeys(second)).toEqual(shownKeys(first));
  expect(shownColumnKeys(second)).toEqual(shownColumnKeys(first));
  expect(
    headOf({ element: second, key: "owner" })
      .querySelector(".mdmark-pin")
      ?.getAttribute("aria-pressed"),
  ).toBe("true");
  expect(
    Math.abs(
      headOf({ element: second, key: "owner" }).offsetWidth -
        headOf({ element: first, key: "owner" }).offsetWidth,
    ),
  ).toBeLessThan(2);
  expect(secondStates).toEqual([]);
  expect(second.state).toEqual(last);
  // 実行・検証: 無い列のキーは無視する
  second.state = { ...last, pinned: [...(last.pinned ?? []), "gone"] };
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(second.querySelector(".mdmark-notice")).toBeNull();
  expect(second.state.pinned ?? []).not.toContain("gone");
});

// 値が文字列の配列の列をチップで並べ、どれかを含む・全てを含むで絞り込む（正常系（配列の値の列））
test("test_normal_when_array_values_given", async () => {
  // 準備
  const element = await placeTable();
  const tags = [["設計", "表"], ["表"], ["設計"], [], ["設計", "表", "図"]];
  const data = rows().map((...[row, index]) => ({
    ...row,
    values: { ...row.values, tags: tags[index] ?? [] },
  }));
  // 実行
  await assign({
    element,
    spec: {
      columns: [
        ...columns(),
        { key: "tags", title: "タグ", filter: { type: "select" } },
      ],
      rows: data,
      features: features(),
    },
  });
  // 検証: チップ
  expect(
    cellOf({ element, rowKey: "R1", columnKey: "tags" }).querySelectorAll(
      "span.mdmark-cell-chip",
    ),
  ).toHaveLength(2);
  expect(cellOf({ element, rowKey: "R4", columnKey: "tags" }).textContent).toBe(
    "",
  );
  // 実行: 絞り込みを開く
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "tags" }),
    selector: ".mdmark-filter",
  }).click();
  const drawer = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-filter-drawer:not([hidden])",
  });
  const options = [
    ...drawer.querySelectorAll<HTMLInputElement>(
      ".mdmark-filter-options input[type=checkbox]",
    ),
  ];
  // 検証: 候補
  expect(new Set(options.map((input) => input.value))).toEqual(
    new Set(["設計", "表", "図"]),
  );
  // 実行・検証: どれかを含む
  for (const input of options) {
    if (input.value === "設計" || input.value === "表") {
      input.click();
    }
  }
  expect(shownKeys(element).sort()).toEqual(["R1", "R2", "R3", "R5"]);
  // 実行・検証: 全てを含む
  const all = find({
    type: HTMLButtonElement,
    root: drawer,
    selector: '.mdmark-filter-match-button[data-match="all"]',
  });
  all.click();
  expect(shownKeys(element).sort()).toEqual(["R1", "R5"]);
  expect(
    find({
      type: Element,
      root: element,
      selector:
        '.mdmark-filter-drawer:not([hidden]) .mdmark-filter-match-button[data-match="all"]',
    }).getAttribute("aria-pressed"),
  ).toBe("true");
  // 実行・検証: 並べ替えは値を , でつないだ文字列の順
  press({ target: document.activeElement ?? element, key: "Escape" });
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "tags" }),
    selector: ".mdmark-sort",
  }).click();
  const joined = shownKeys(element).map((key) =>
    (
      (data.find((row) => row.key === key)?.values.tags ??
        []) satisfies string[]
    ).join(", "),
  );
  expect(joined).toEqual(
    [...joined].sort((...[a, b]) => b.localeCompare(a, "ja")),
  );
});

/** 見出しの自動の幅（`--mdmark-auto-width`）の値の移り変わりを、見出しごとに数える */
const watchAutoWidths = (
  element: Element,
): { changes: () => number; stop: () => void } => {
  const last = new Map<Element, string>();
  let count = 0;
  for (const head of heads(element)) {
    last.set(
      head,
      (head as HTMLElement).style.getPropertyValue("--mdmark-auto-width"),
    );
  }
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      const head = record.target as HTMLElement;
      const value = head.style.getPropertyValue("--mdmark-auto-width");
      if (last.has(head) && last.get(head) !== value) {
        count += 1;
      }
      last.set(head, value);
    }
  });
  observer.observe(element, {
    attributes: true,
    attributeFilter: ["style"],
    subtree: true,
  });
  return {
    changes: () => count,
    stop: () => {
      observer.disconnect();
    },
  };
};

/** 要素の幅を変えて描き終えるまで待ち、表が要素の中で横にはみ出すかを返却する */
const overflowsAt = async ({
  element,
  scroller,
  width,
}: {
  element: HTMLElement;
  scroller: HTMLElement;
  width: number;
}): Promise<boolean> => {
  element.style.width = `${String(width)}px`;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  return scroller.scrollWidth > scroller.clientWidth;
};

/** 境目の幅 W（表がはみ出さなくなる最小の要素の幅）を、はみ出す狭い幅とはみ出さない広い幅 `widest` の間を二分して探す */
const findBoundary = async ({
  overflows,
  widest = WIDE_WIDTH,
}: {
  overflows: (width: number) => Promise<boolean>;
  widest?: number;
}): Promise<number> => {
  let low = NARROW_WIDTH;
  let high = widest;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (await overflows(middle)) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return high;
};

// 入力欄を返却する列の幅を見積もり、表がはみ出すかどうかの境目の幅でもページが応答する（正常系（入力欄の列をどの幅でも描く））
test("test_normal_when_input_cells_rendered", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const appStyle = document.createElement("style");
  appStyle.textContent =
    ".app-wide-controls input, .app-wide-controls select { padding: 0 14px; border: 3px solid; }";
  document.head.append(appStyle);
  placed.push(appStyle);
  const inputOf = ({
    value,
  }: {
    value: string | number | null;
  }): HTMLInputElement => {
    const input = document.createElement("input");
    input.type = "text";
    input.value = String(value ?? "");
    return input;
  };
  const inputColumns = (
    width?: MdmarkTableColumn["width"],
  ): MdmarkTableColumn[] => [
    { key: "word", title: "見出し", render: inputOf, width },
    { key: "reading", title: "読み", render: inputOf, width },
    {
      key: "part",
      title: "品詞",
      render: ({ value }) => {
        const select = document.createElement("select");
        for (const text of ["名詞", "動詞", "固有名詞（人名）"]) {
          const option = document.createElement("option");
          option.textContent = text;
          option.selected = text === value;
          select.append(option);
        }
        return select;
      },
    },
    { key: "priority", title: "優先度", render: inputOf },
    {
      key: "remove",
      title: "削除",
      render: () => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "削除";
        return button;
      },
    },
  ];
  const inputRows: MdmarkTableRow[] = [
    ["表示", "ひょうじ", "名詞"],
    ["描く", "えがく", "動詞"],
    ["佐藤", "さとう", "固有名詞（人名）"],
    ["表", "ひょう", "名詞"],
    ["図", "ず", "名詞"],
  ].map((...[[word, reading, part], index]) => ({
    key: `W${String(index + 1)}`,
    values: {
      word: defined(word),
      reading: defined(reading),
      part: defined(part),
      priority: index + 1,
      remove: "",
    },
  }));
  const outside = document.createElement("button");
  outside.type = "button";
  outside.textContent = "ページのボタン";
  const outsideClicks = vi.fn();
  outside.addEventListener("click", outsideClicks);
  document.body.append(outside);
  placed.push(outside);
  const tables: Array<{ name: string; width?: MdmarkTableColumn["width"] }> = [
    { name: "列の幅を指定しない表" },
    { name: "列の幅を指定する表", width: { min: 4, max: 12 } },
  ];
  for (const table of tables) {
    const element = await placeTable();
    element.classList.add("app-wide-controls");
    // 実行
    element.style.width = "900px";
    await assign({
      element,
      spec: {
        columns: inputColumns(table.width),
        rows: inputRows,
        features: { pin: {}, resize: {}, columns: {}, reorder: {} },
      },
    });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    // 検証: 品詞の列は最も長い選択肢が収まり、入力欄はセルからはみ出さない
    const select = find({
      type: HTMLSelectElement,
      root: cellOf({ element, rowKey: "W3", columnKey: "part" }),
      selector: "select",
    });
    expect(select.scrollWidth, table.name).toBeLessThanOrEqual(
      select.clientWidth + 1,
    );
    for (const row of inputRows) {
      for (const key of ["word", "reading", "part", "priority"]) {
        const cell = cellOf({ element, rowKey: row.key, columnKey: key });
        const control = find({
          type: HTMLElement,
          root: cell,
          selector: "input, select",
        });
        expect(
          control.getBoundingClientRect().right,
          `${table.name} ${row.key} ${key}`,
        ).toBeLessThanOrEqual(cell.getBoundingClientRect().right + 1);
      }
    }
    const scroller = find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-table-scroll",
    });
    const overflows = (width: number): Promise<boolean> =>
      overflowsAt({ element, scroller, width });
    const pinsShown = (): boolean =>
      [...element.querySelectorAll<HTMLElement>(".mdmark-pin")].some(
        (button) => !button.hidden,
      );
    expect(
      await overflows(NARROW_WIDTH),
      `${table.name} ${String(NARROW_WIDTH)}px`,
    ).toBe(true);
    expect(
      await overflows(WIDE_WIDTH),
      `${table.name} ${String(WIDE_WIDTH)}px`,
    ).toBe(false);
    const boundary = await findBoundary({ overflows });
    // 検証: W−1 でははみ出してピン止めのボタンが出て、W・W+1 でははみ出さずボタンが隠れる（W が境目の幅）
    expect(await overflows(boundary - 1), `${table.name} W−1`).toBe(true);
    expect(pinsShown(), `${table.name} W−1 のボタン`).toBe(true);
    expect(await overflows(boundary), `${table.name} W`).toBe(false);
    expect(await overflows(boundary + 1), `${table.name} W+1`).toBe(false);
    expect(pinsShown(), `${table.name} W+1 のボタン`).toBe(false);
    const nearBoundary = [boundary - 1, boundary, boundary + 1];
    const widths = [760, 900, boundary - 10, ...nearBoundary, boundary + 10];
    for (const width of widths) {
      // 実行: 幅を変え、見出しをピン止めし、読みの幅を変える
      const watch = watchAutoWidths(element);
      const started = performance.now();
      element.style.width = `${String(width)}px`;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      find({
        type: HTMLButtonElement,
        root: headOf({ element, key: "word" }),
        selector: ".mdmark-pin",
      }).click();
      dragResizeHandle({
        handle: find({
          type: HTMLElement,
          root: headOf({ element, key: "reading" }),
          selector: ":scope > .mdmark-col-resize",
        }),
        dx: RESIZE_DX / 4,
      });
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const elapsed = performance.now() - started;
      outsideClicks.mockClear();
      outside.click();
      watch.stop();
      // 検証
      const label = `${table.name} ${String(width)}px（W=${String(boundary)}）`;
      expect(elapsed, label).toBeLessThan(1000);
      expect(outsideClicks, label).toHaveBeenCalled();
      if (nearBoundary.includes(width)) {
        expect(watch.changes(), label).toBeLessThan(heads(element).length * 2);
      }
      expect(scroller.isConnected, label).toBe(true);
      find({
        type: HTMLButtonElement,
        root: headOf({ element, key: "word" }),
        selector: ".mdmark-pin",
      }).click();
    }
    element.parentElement?.remove();
  }
});

/** 画面に出している見出しの列のキー（`hidden` と `display: none` を除く） */
const visibleColumnKeys = (element: Element): string[] =>
  heads(element)
    .filter((head) => !head.hidden && getComputedStyle(head).display !== "none")
    .map((head) => head.dataset["columnKey"] ?? "");

/** 画面に出している本文の 1 行目のセルの数 */
const visibleCellCount = (element: Element): number =>
  [...(bodyRows(element)[0]?.cells ?? [])].filter(
    (cell) => !cell.hidden && getComputedStyle(cell).display !== "none",
  ).length;

/** `ResizeObserver` の通知と描画を待つ */
const nextFrames = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        resolve();
      }),
    );
  });

/** 5 行の行のデータのうち、1・2 行目のタイトルを 20 文字未満にしたもの（タイトルの列を長文の列にしない） */
const shortRows = (): MdmarkTableRow[] =>
  rows().map((row) => {
    const title = { R1: "設計", R2: "長いタイトル" }[row.key];
    return title === undefined
      ? row
      : { ...row, values: { ...row.values, title } };
  });

// 要素の幅がしきい値以下の間だけ列を隠し、表の状態と利用者が隠した列とは分けて扱う（正常系（狭い幅で列を隠す））
test("test_normal_when_columns_hidden_by_width", async () => {
  // 準備: 要素は `.mdmark` の外に配置し、`display` を指定しない
  const element: TableElement & {
    state?: MdmarkTableState;
  } = await placeTable({ display: false });
  await assign({
    element,
    spec: {
      columns: columns({
        owner: { hideMaxWidth: 767 },
        updated: { hideMaxWidth: 767 },
      }),
      rows: shortRows(),
      features: features(),
    },
  });
  const states = recordStates(element);
  await nextFrames();
  // 検証: 要素は mdmark の CSS でブロックになり、幅を持つ
  expect(element.closest(".mdmark")).toBeNull();
  expect(element.style.display).toBe("");
  expect(getComputedStyle(element).display).toBe("block");
  expect(element.getBoundingClientRect().width).toBeGreaterThan(0);
  // 検証: 幅 800px
  expect(visibleColumnKeys(element)).toEqual([
    "title",
    "state",
    "owner",
    "updated",
  ]);
  expect(visibleCellCount(element)).toBe(4);
  // 実行: 幅を 390px にする
  element.style.width = "390px";
  await vi.waitFor(() => {
    expect(visibleColumnKeys(element)).toEqual(["title", "state"]);
  });
  // 検証: 幅 390px
  expect(visibleCellCount(element)).toBe(2);
  const table = find({
    type: HTMLTableElement,
    root: element,
    selector: "table",
  });
  expect(table.getBoundingClientRect().width).toBeLessThanOrEqual(
    element.getBoundingClientRect().width + 0.5,
  );
  const item = openSettings(element);
  for (const column of [2, 3]) {
    expect(
      (
        item({
          column,
          selector: ".mdmark-table-settings-eye",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  }
  expect(
    (
      item({
        column: 1,
        selector: ".mdmark-table-settings-eye",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(false);
  expect(
    find({
      type: Element,
      root: element,
      selector: ".mdmark-table-settings",
    }).querySelectorAll(".mdmark-table-settings-item"),
  ).toHaveLength(4);
  // 実行: 幅を 800px に戻す
  element.style.width = `${String(TABLE_WIDTH)}px`;
  await vi.waitFor(() => {
    expect(visibleColumnKeys(element)).toEqual([
      "title",
      "state",
      "owner",
      "updated",
    ]);
  });
  // 検証
  expect(visibleCellCount(element)).toBe(4);
  expect(states).toEqual([]);
  expect(element.state?.hidden).toEqual([]);
});

// 並べ替えをオフにした列だけ並べ替えのボタンを出さず、その列を指す状態の並べ替えも無視する（正常系（列ごとに並べ替えをオフにする））
test("test_normal_when_column_sort_disabled", async () => {
  // 準備
  const element: TableElement & {
    state?: MdmarkTableState;
  } = await placeTable();
  const actions: MdmarkTableColumn = {
    key: "actions",
    title: "操作",
    sortable: false,
    render: () => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "メニュー";
      return button;
    },
  };
  await assign({
    element,
    spec: {
      columns: [...columns(), actions],
      rows: shortRows(),
      features: features(),
    },
  });
  const clicks = vi.fn();
  element.addEventListener("mdmark-row-click", clicks);
  const states = recordStates(element);
  // 検証: 見出し
  const actionsHead = headOf({ element, key: "actions" });
  expect(actionsHead.querySelector(".mdmark-sort")).toBeNull();
  expect(actionsHead.hasAttribute("aria-sort")).toBe(false);
  for (const key of ["title", "state", "owner", "updated"]) {
    expect(
      headOf({ element, key }).querySelector(".mdmark-sort"),
    ).not.toBeNull();
  }
  // 実行: 操作の列の見出しを押す
  find({
    type: HTMLElement,
    root: actionsHead,
    selector: ".mdmark-th-label",
  }).click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証
  expect(shownKeys(element)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
  expect(clicks).not.toHaveBeenCalled();
  expect(states).toEqual([]);
  // 実行: 更新日の見出しを押す
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証: 更新日の順に並ぶ
  const updated = shownKeys(element).map(
    (key) => rows().find((row) => row.key === key)?.values["updated"],
  );
  // 1 回目の押下は降順
  expect(updated).toEqual([...updated].map(String).sort().reverse());
  expect(headOf({ element, key: "updated" }).getAttribute("aria-sort")).toBe(
    "descending",
  );
  // 実行: 操作の列を指す状態を代入する
  element.state = { sort: { key: "actions", direction: "asc" } };
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(shownKeys(element)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
  expect(element.state.sort).toBeNull();
});

/** セルの中身の矩形（`top` は先頭の 1 文字の上端。行の高さの違いを含めない） */
const contentRect = (cell: HTMLTableCellElement): DOMRect => {
  const range = document.createRange();
  range.selectNodeContents(cell);
  const whole = range.getBoundingClientRect();
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  const text = walker.nextNode();
  if (!text?.textContent) {
    return whole;
  }
  const first = document.createRange();
  first.setStart(text, 0);
  first.setEnd(text, 1);
  const top = first.getBoundingClientRect().top;
  return new DOMRect(whole.left, top, whole.width, whole.bottom - top);
};

// 縦の位置を top にした列のセルの中身を行の上端に配置し、指定しない列は今と同じ中央に配置する（正常系（セルを上揃えにする））
test("test_normal_when_cells_aligned_top", async () => {
  // 準備
  const top = await placeTable();
  const middle = await placeTable();
  const topColumns = columns({
    title: { verticalAlign: "top" },
    state: { verticalAlign: "top" },
    owner: { verticalAlign: "top" },
    updated: { verticalAlign: "top" },
  });
  // 実行
  await assign({
    element: top,
    spec: {
      columns: topColumns,
      rows: rows(),
      features: features(),
    },
  });
  await assign({
    element: middle,
    spec: {
      columns: columns(),
      rows: rows(),
      features: features(),
    },
  });
  await nextFrames();
  // 検証: 1 つ目の要素は上端にそろう
  const titleTop = contentRect(
    cellOf({ element: top, rowKey: "R2", columnKey: "title" }),
  ).top;
  for (const key of ["state", "owner", "updated"]) {
    expect(
      Math.abs(
        contentRect(cellOf({ element: top, rowKey: "R2", columnKey: key }))
          .top - titleTop,
      ),
    ).toBeLessThanOrEqual(1);
  }
  // 検証: 2 つ目の要素はセルの内側（罫線を除く）の高さの中央
  for (const key of ["state", "owner", "updated"]) {
    const cell = cellOf({ element: middle, rowKey: "R2", columnKey: key });
    const box = cell.getBoundingClientRect();
    const innerCenter = box.top + cell.clientTop + cell.clientHeight / 2;
    const rect = contentRect(cell);
    expect(
      Math.abs(rect.top + rect.height / 2 - innerCenter),
    ).toBeLessThanOrEqual(1);
  }
  // 検証: 見出しのセルの縦の位置は同じ
  heads(top).forEach((...[head, index]) => {
    const other = heads(middle)[index];
    if (!other) {
      throw new Error("見出しの数が違う");
    }
    expect(getComputedStyle(head).verticalAlign).toBe(
      getComputedStyle(other).verticalAlign,
    );
  });
  // 実行: 更新日で並べ替える
  find({
    type: HTMLButtonElement,
    root: headOf({ element: top, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証: 200 文字の行も上端にそろったまま
  const sortedTitleTop = contentRect(
    cellOf({ element: top, rowKey: "R2", columnKey: "title" }),
  ).top;
  for (const key of ["state", "owner", "updated"]) {
    expect(
      Math.abs(
        contentRect(cellOf({ element: top, rowKey: "R2", columnKey: key }))
          .top - sortedTitleTop,
      ),
    ).toBeLessThanOrEqual(1);
  }
});

// addInput が false の列は行の追加の入力行に欄を配置せず、行の追加のイベントの値にその列のキーを含めない（正常系（行の追加で入力欄を出さない列））
test("test_normal_when_row_add_skips_columns", async () => {
  // 準備
  const actions: MdmarkTableColumn = {
    key: "actions",
    title: "操作",
    render: () => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "削除";
      return button;
    },
  };
  const data = rows().map((...[row, index]) => ({
    key: `T-${String(index + 1)}`,
    values: { ...row.values, actions: "" },
  }));
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const place = async (column: MdmarkTableColumn) => {
    const element = await placeTable();
    const details: MdmarkTableRowAddDetail[] = [];
    element.addEventListener("mdmark-row-add", (event) => {
      details.push(event.detail);
    });
    await assign({
      element,
      spec: {
        columns: [...columns(), column],
        rows: data,
        features: features({ add: { keyTitle: "行のキー" } }),
      },
    });
    return { element, details };
  };
  const valueLabels = (element: Element): Array<string | undefined> =>
    [
      ...element.querySelectorAll<HTMLInputElement>(".mdmark-table-add-value"),
    ].map((input) =>
      input.closest("label")?.childNodes[0]?.textContent?.trim(),
    );
  const skipped = await place({ ...actions, addInput: false });
  const shown = await place(actions);
  // 実行: 1 つ目の要素で 行追加 を押し、キーとタイトルを入れて確定する
  find({
    type: HTMLButtonElement,
    root: skipped.element,
    selector: ".mdmark-table-add-button",
  }).click();
  await flush();
  // 検証: 操作の欄が無い入力行
  expect(valueLabels(skipped.element)).toEqual([
    "タイトル",
    "状態",
    "担当",
    "更新日",
  ]);
  await userEvent.fill(
    find({
      type: HTMLInputElement,
      root: skipped.element,
      selector: ".mdmark-table-add-key",
    }),
    "T-6",
  );
  await userEvent.fill(
    find({
      type: HTMLInputElement,
      root: skipped.element,
      selector: '.mdmark-table-add-value[data-field="0"]',
    }),
    "設計",
  );
  find({
    type: HTMLButtonElement,
    root: skipped.element,
    selector: ".mdmark-table-add-submit",
  }).click();
  await flush();
  // 検証: 値に actions を含まない
  expect(skipped.details).toHaveLength(1);
  expect(skipped.details[0]?.key).toBe("T-6");
  expect(Object.keys(skipped.details[0]?.values ?? {}).sort()).toEqual([
    "owner",
    "state",
    "title",
    "updated",
  ]);
  expect(skipped.details[0]?.values?.["title"]).toBe("設計");
  // 実行: 2 つ目の要素で 行追加 を押す
  find({
    type: HTMLButtonElement,
    root: shown.element,
    selector: ".mdmark-table-add-button",
  }).click();
  await flush();
  // 検証: 操作の欄もある入力行
  expect(valueLabels(shown.element)).toEqual([
    "タイトル",
    "状態",
    "担当",
    "更新日",
    "操作",
  ]);
  // 検証: どちらも見出し行の列は 5 のまま
  expect(heads(skipped.element)).toHaveLength(5);
  expect(heads(shown.element)).toHaveLength(5);
});

/** `cell` の文字の `offset` 文字目の境目から右へ 1px の位置を押す（境目が無いときは値の右の余白を押す） */
const clickCellAt = ({
  cell,
  offset,
}: {
  cell: HTMLTableCellElement;
  offset: number | "padding";
}): void => {
  // 座標から文字の位置を求める処理は画面の中の点だけを読むため、セルを画面に入れる
  cell.scrollIntoView({ block: "center", inline: "center" });
  const cellRect = cell.getBoundingClientRect();
  const text = [...cell.childNodes].find(
    (node): node is Text => node.nodeType === Node.TEXT_NODE,
  );
  if (!text) {
    throw new Error("セルの文字が無い");
  }
  const range = document.createRange();
  range.selectNodeContents(text);
  const whole = range.getBoundingClientRect();
  let x = cellRect.right - 4;
  if (offset !== "padding") {
    range.setStart(text, offset - 1);
    range.setEnd(text, offset);
    x = range.getBoundingClientRect().right + 1;
  }
  cell.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: whole.top + whole.height / 2,
    }),
  );
};

// pointer の列では、セルを押した位置の文字の間に入力位置を配置して編集を始める（正常系（押した位置に入力位置を配置する））
test("test_normal_when_edit_caret_pointer", async () => {
  // 準備
  const element = await placeTable();
  const data = rows().map((row) =>
    row.key === "R2"
      ? { ...row, values: { ...row.values, owner: "鈴木太郎" } }
      : row,
  );
  Object.assign(element, { editCaret: "select" });
  await assign({
    element,
    spec: {
      // 画面に入れた担当のセルに留めた列が重ならないよう、タイトルの列を留めない
      columns: columns({
        title: { pinned: false },
        owner: { editable: true, editCaret: "pointer" },
        updated: { editable: true },
      }),
      rows: data,
      // 狭い画面では閉じたテーブル設定のパネルがセルに重なるため、テーブル設定を持たない機能にする
      features: { count: {} },
    },
  });
  const editor = ({
    rowKey,
    columnKey,
  }: {
    rowKey: string;
    columnKey: string;
  }): HTMLInputElement =>
    find({
      type: HTMLInputElement,
      root: cellOf({ element, rowKey, columnKey }),
      selector: "input",
    });
  const caret = (input: HTMLInputElement): [number | null, number | null] => [
    input.selectionStart,
    input.selectionEnd,
  ];
  // 実行: 鈴木 と 太郎 の間を押す
  clickCellAt({
    cell: cellOf({ element, rowKey: "R2", columnKey: "owner" }),
    offset: 2,
  });
  // 検証
  expect(document.activeElement).toBe(
    editor({ rowKey: "R2", columnKey: "owner" }),
  );
  expect(caret(editor({ rowKey: "R2", columnKey: "owner" }))).toEqual([2, 2]);
  // 実行: Esc を押し、値の右の余白を押す
  press({
    target: editor({ rowKey: "R2", columnKey: "owner" }),
    key: "Escape",
  });
  clickCellAt({
    cell: cellOf({ element, rowKey: "R2", columnKey: "owner" }),
    offset: "padding",
  });
  // 検証
  expect(caret(editor({ rowKey: "R2", columnKey: "owner" }))).toEqual([4, 4]);
  // 実行: Esc を押し、行にフォーカスして F2 を押す
  press({
    target: editor({ rowKey: "R2", columnKey: "owner" }),
    key: "Escape",
  });
  const second = bodyRows(element).find((row) => row.dataset["key"] === "R2");
  second?.focus();
  press({ target: second ?? element, key: "F2" });
  // 検証
  expect(caret(editor({ rowKey: "R2", columnKey: "owner" }))).toEqual([4, 4]);
  // 実行: Esc を押し、editCaret を持たない列のセルを押す
  press({
    target: editor({ rowKey: "R2", columnKey: "owner" }),
    key: "Escape",
  });
  cellOf({ element, rowKey: "R2", columnKey: "updated" }).click();
  // 検証: 値が全て選ばれる
  expect(caret(editor({ rowKey: "R2", columnKey: "updated" }))).toEqual([
    0,
    "2026-11-22".length,
  ]);
});

// 空のキーと重なるキーの誤りに、アプリが指定した文言を出す（正常系（行のキーの誤りの文言を指定する））
test("test_normal_when_key_messages_given", async () => {
  // 準備
  const element = await placeTable();
  const add = {
    keyTitle: "ID",
    emptyKeyMessage: "ID を入力してください",
    duplicateKeyMessage: "{key} はすでにあります",
  };
  await assign({
    element,
    spec: {
      columns: columns({ owner: { editable: true } }),
      rows: rows(),
      features: features({ add }),
    },
  });
  const details: MdmarkTableRowAddDetail[] = [];
  element.addEventListener("mdmark-row-add", (event) => {
    details.push(event.detail);
  });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const keyInput = () =>
    find({
      type: HTMLInputElement,
      root: element,
      selector: ".mdmark-table-add-key",
    });
  const submit = async () => {
    find({
      type: HTMLButtonElement,
      root: element,
      selector: ".mdmark-table-add-submit",
    }).click();
    await flush();
  };
  const errorText = () => {
    const id = keyInput().getAttribute("aria-describedby") ?? "";
    return element.querySelector(`#${CSS.escape(id)}`)?.textContent ?? "";
  };
  // 実行: 行追加を押し、空のまま追加を押す
  find({
    type: HTMLButtonElement,
    root: element,
    selector: ".mdmark-table-add-button",
  }).click();
  await flush();
  await submit();
  // 検証
  expect(errorText()).toBe("ID を入力してください");
  expect(details).toEqual([]);
  // 実行: R1 を入れて追加を押す
  await userEvent.fill(keyInput(), "R1");
  await submit();
  // 検証
  expect(errorText()).toBe("R1 はすでにあります");
  expect(keyInput().getAttribute("aria-invalid")).toBe("true");
  expect(details).toEqual([]);
  // 実行: duplicateKeyMessage を省いて代入し直し、R1 で追加を押す
  await assign({
    element,
    spec: {
      features: features({
        add: { keyTitle: add.keyTitle, emptyKeyMessage: add.emptyKeyMessage },
      }),
    },
  });
  find({
    type: HTMLButtonElement,
    root: element,
    selector: ".mdmark-table-add-button",
  }).click();
  await flush();
  await userEvent.fill(keyInput(), "R1");
  await submit();
  // 検証: 部品の文言
  expect(errorText()).toBe(
    "行のキー R1 は既にあるため追加できませんでした。別のキーを入力してください。",
  );
});

// render を持つ配列の値の列を行の値で絞り込み、options の順に候補を並べる（正常系（render のある配列の値の列と選択肢の並び））
test("test_normal_when_array_column_rendered", async () => {
  // 準備
  const first = await placeTable();
  const second: TableElement & {
    state?: MdmarkTableState;
  } = await placeTable();
  const tags = [["設計", "表"], ["表"], ["設計"], [], ["設計", "表", "図"]];
  const states = ["完了", "blocked", "未着手", "archived", "進行中"];
  const data = rows().map((...[row, index]) => ({
    ...row,
    values: {
      ...row.values,
      state: states[index] ?? "",
      tags: tags[index] ?? [],
    },
  }));
  const render = ({ value }: { value: unknown }): HTMLElement => {
    const span = document.createElement("span");
    span.className = "app-tags";
    span.textContent = String(value);
    return span;
  };
  const spec = {
    columns: [
      ...columns({
        state: {
          filter: {
            type: "select",
            options: ["未着手", "停止中", "進行中", "完了"],
          },
        },
      }),
      {
        key: "tags",
        title: "タグ",
        filter: { type: "select" },
        render,
      },
    ],
    rows: data,
    features: features(),
  };
  // 実行
  await assign({ element: first, spec });
  // 検証: render の中身を描いたタグの列
  expect(
    cellOf({
      element: first,
      rowKey: "R1",
      columnKey: "tags",
    }).querySelectorAll("span.app-tags"),
  ).toHaveLength(1);
  expect(
    cellOf({
      element: first,
      rowKey: "R1",
      columnKey: "tags",
    }).querySelectorAll("span.mdmark-cell-chip"),
  ).toHaveLength(0);
  // 実行: タグの絞り込みを開く
  find({
    type: HTMLButtonElement,
    root: headOf({ element: first, key: "tags" }),
    selector: ".mdmark-filter",
  }).click();
  const drawer = find({
    type: HTMLElement,
    root: first,
    selector: ".mdmark-filter-drawer:not([hidden])",
  });
  const options = [
    ...drawer.querySelectorAll<HTMLInputElement>(
      ".mdmark-filter-options input[type=checkbox]",
    ),
  ];
  // 検証: 候補
  expect(new Set(options.map((input) => input.value))).toEqual(
    new Set(["設計", "表", "図"]),
  );
  // 実行・検証: どれかを含む・全てを含む
  for (const input of options) {
    if (input.value === "設計" || input.value === "表") {
      input.click();
    }
  }
  expect(shownKeys(first).sort()).toEqual(["R1", "R2", "R3", "R5"]);
  find({
    type: HTMLButtonElement,
    root: drawer,
    selector: '.mdmark-filter-match-button[data-match="all"]',
  }).click();
  expect(shownKeys(first).sort()).toEqual(["R1", "R5"]);
  // 実行: 状態の絞り込みを開く
  press({ target: document.activeElement ?? first, key: "Escape" });
  find({
    type: HTMLButtonElement,
    root: headOf({ element: first, key: "state" }),
    selector: ".mdmark-filter",
  }).click();
  const stateCandidates = [
    ...find({
      type: HTMLElement,
      root: first,
      selector: ".mdmark-filter-drawer:not([hidden])",
    }).querySelectorAll<HTMLInputElement>(
      ".mdmark-filter-options input[type=checkbox]",
    ),
  ].map((input) => input.value);
  // 検証: options の順の候補
  expect(stateCandidates).toEqual([
    "未着手",
    "進行中",
    "完了",
    "archived",
    "blocked",
  ]);
  // 実行: 2 つ目の要素に state を代入する
  await assign({ element: second, spec });
  second.state = { filters: { tags: { values: ["表"], match: "any" } } };
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証
  expect(shownKeys(second).sort()).toEqual(["R1", "R2", "R5"]);
  expect(second.state.filters?.["tags"]).toEqual({
    values: ["表"],
    match: "any",
  });
});

// columns[].pinned で描いた直後にピン止めし、state.pinned を代入するとその値だけでピン止めの列を決める（正常系（表の状態のピン止めを列の定義より優先する））
test("test_normal_when_state_pinned_overrides_column", async () => {
  // 準備
  const element: TableElement & {
    state?: MdmarkTableState;
  } = await placeTable();
  const states = recordStates(element);
  const pressedKeys = (): string[] =>
    ["title", "state", "owner", "updated"].filter(
      (key) =>
        headOf({ element, key })
          .querySelector(".mdmark-pin")
          ?.getAttribute("aria-pressed") === "true",
    );
  const titlePosition = (): string =>
    getComputedStyle(cellOf({ element, rowKey: "R1", columnKey: "title" }))
      .position;
  // 実行
  await assign({
    element,
    spec: {
      columns: columns(),
      rows: rows(),
      features: features(),
    },
  });
  // 検証: 列の定義のとおりタイトルの列をピン止めする
  expect(pressedKeys()).toEqual(["title"]);
  expect(titlePosition()).toBe("sticky");
  // 実行: 更新日の列だけの state を代入する
  element.state = { pinned: ["updated"] };
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証
  expect(pressedKeys()).toEqual(["updated"]);
  expect(titlePosition()).not.toBe("sticky");
  // 実行: 空の配列の state を代入する
  element.state = { pinned: [] };
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証
  expect(pressedKeys()).toEqual([]);
  expect(element.state.pinned).toEqual([]);
  // 実行: columns を同じ値で指定し直す
  await assign({ element, spec: { columns: columns() } });
  // 検証
  expect(pressedKeys()).toEqual([]);
  expect(states).toEqual([]);
});

/** 表の状態を読み取れる要素 */
type StatefulTable = TableElement & { state?: MdmarkTableState };

/** 次のマイクロタスクで描き終えるまで待つ */
const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

/** 見出しに出している列のキーと、本文の行ごとに出しているセルの数（重なりを除く）、読み取った状態の隠した列 */
const shownState = (element: StatefulTable) => ({
  heads: shownColumnKeys(element),
  cells: [
    ...new Set(
      bodyRows(element).map(
        (row) => [...row.cells].filter((cell) => !cell.hidden).length,
      ),
    ),
  ],
  hidden: element.state?.hidden,
});

// columns[].hidden で描いた直後に列を隠し、state.hidden を代入するとその値のみで隠す列を決める（正常系（表の状態の列の表示を列の定義より優先する））
test("test_normal_when_state_hidden_overrides_column", async () => {
  // 準備
  const element: StatefulTable = await placeTable();
  const states = recordStates(element);
  // 実行
  await assign({
    element,
    spec: {
      columns: columns({ owner: { hidden: true }, updated: { hidden: true } }),
      rows: rows(),
    },
  });
  // 検証: 列の定義のとおり 2 列を隠す
  const byDefinition = {
    heads: ["title", "state"],
    cells: [2],
    hidden: ["owner", "updated"],
  };
  expect(shownState(element)).toEqual(byDefinition);
  // 実行: 担当の列のみの state を代入する
  await assign({ element, spec: { state: { hidden: ["owner"] } } });
  // 検証
  expect(shownState(element)).toEqual({
    heads: ["title", "state", "updated"],
    cells: [3],
    hidden: ["owner"],
  });
  // 実行: hidden を持たない state を代入する
  await assign({
    element,
    spec: { state: { sort: { key: "updated", direction: "desc" } } },
  });
  // 検証
  expect(shownState(element)).toEqual(byDefinition);
  expect(shownKeys(element)).toEqual(["R2", "R5", "R1", "R3", "R4"]);
  // 実行: 空の配列の state を代入する
  await assign({ element, spec: { state: { hidden: [] } } });
  // 検証
  expect(shownState(element)).toEqual({
    heads: ["title", "state", "owner", "updated"],
    cells: [4],
    hidden: [],
  });
  expect(states).toEqual([]);
  // 実行: テーブル設定で状態の列を隠す
  openSettings(element)({
    column: 1,
    selector: ".mdmark-table-settings-eye",
  }).click();
  await settle();
  // 検証
  expect(states.map(({ hidden }) => hidden)).toEqual([["state"]]);
});

/** 表示する列が 3 列の場合も表が横にはみ出し、ピン止めのボタンが出る要素の幅（px） */
const PINNABLE_WIDTH = 400;

/** 表を描いて列の表示とピン止めを変え、`rows` と `columns` を代入し直して、保つ列と加わった列を確認する（`processing` は行の処理の担当の指定） */
const expectColumnsKept = async (processing: {
  rowProcessing?: string;
  totalRows?: number;
}): Promise<void> => {
  // 準備
  const element: StatefulTable = await placeTable();
  element.style.width = `${String(PINNABLE_WIDTH)}px`;
  const definitions = (stateHidden: boolean): MdmarkTableColumn[] => [
    { key: "title", title: "タイトル", pinned: true },
    { key: "state", title: "状態", hidden: stateHidden },
    { key: "owner", title: "担当" },
    { key: "updated", title: "更新日", hidden: true },
  ];
  const data = (): MdmarkTableRow[] =>
    rows().map((row) => ({
      ...row,
      values: { ...row.values, priority: "高", due: "2026-12-31" },
    }));
  const pressedKeys = (): string[] =>
    shownColumnKeys(element).filter(
      (key) =>
        headOf({ element, key })
          .querySelector(".mdmark-pin")
          ?.getAttribute("aria-pressed") === "true",
    );
  await assign({
    element,
    spec: { columns: definitions(false), rows: data(), ...processing },
  });
  expect(shownColumnKeys(element)).toEqual(["title", "state", "owner"]);
  // 実行: 更新日を表示し、担当を隠し、タイトルのピン止めを解除する
  const item = openSettings(element);
  item({ column: 3, selector: ".mdmark-table-settings-eye" }).click();
  item({ column: 2, selector: ".mdmark-table-settings-eye" }).click();
  const titlePin = find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "title" }),
    selector: ".mdmark-pin",
  });
  expect(titlePin.checkVisibility()).toBe(true);
  titlePin.click();
  await settle();
  const states = recordStates(element);
  // 実行: rows を代入し直す
  await assign({ element, spec: { rows: data() } });
  // 検証
  expect(shownState(element)).toEqual({
    heads: ["title", "state", "updated"],
    cells: [3],
    hidden: ["owner"],
  });
  expect(element.state?.pinned).toEqual([]);
  // 実行: 状態を hidden に変え、優先度と期限を加えた columns を代入し直す
  await assign({
    element,
    spec: {
      columns: [
        ...definitions(true),
        { key: "priority", title: "優先度", hidden: true },
        { key: "due", title: "期限", pinned: true },
      ],
    },
  });
  // 検証: 描いていた状態の列は出たままで、加わった列は列の定義のとおりになる
  expect(shownState(element)).toEqual({
    heads: ["title", "state", "updated", "due"],
    cells: [4],
    hidden: ["owner", "priority"],
  });
  expect(pressedKeys()).toEqual(["due"]);
  expect(element.state?.pinned).toEqual(["due"]);
  expect(states).toEqual([]);
};

// state を代入せずに rows・columns を代入し直すと、描いていた列の表示とピン止めを保ち、加わった列のみ列の定義で決める（正常系（描き直しで列の表示を保つ））
test("test_normal_when_shown_columns_kept", async () => {
  await expectColumnsKept({});
  await expectColumnsKept({ rowProcessing: "app", totalRows: 5 });
});

/** `shownState` と、テーブル設定の目のアイコンの数 */
const switchState = (element: StatefulTable) => ({
  ...shownState(element),
  eyes: element.querySelectorAll("button.mdmark-table-settings-eye").length,
});

/** 4 列を全て表示し、目のアイコンを持つ表 */
const SWITCHABLE = {
  heads: ["title", "state", "owner", "updated"],
  cells: [4],
  hidden: [],
  eyes: 4,
};

/** 4 列を全て表示し、目のアイコンを持たない表 */
const NOT_SWITCHABLE = { ...SWITCHABLE, eyes: 0 };

/** 表を配置して、指定を代入して描く */
const placeAssigned = async (
  spec: Parameters<typeof assign>[0]["spec"],
): Promise<StatefulTable> => {
  const element: StatefulTable = await placeTable();
  await assign({ element, spec: { rows: rows(), ...spec } });
  return element;
};

/** テーブル設定を開き、記載した順の列の位置の目のアイコンを押す */
const pressEyes = async ({
  element,
  presses,
}: {
  element: Element;
  presses: number[];
}): Promise<void> => {
  const item = openSettings(element);
  for (const column of presses) {
    item({ column, selector: ".mdmark-table-settings-eye" }).click();
  }
  await settle();
};

// 隠した列があることにより付けたテーブル設定の目のアイコンを、全ての列を表示した後に描き直しても保つ（正常系（全ての列を表示した後の描き直しで列の表示の切り替えを保つ））
test("test_normal_when_table_settings_kept", async () => {
  // 準備
  const definitions = (updatedHidden = false): MdmarkTableColumn[] =>
    columns({ updated: updatedHidden ? { hidden: true } : {} }).map(
      ({ filter: _filter, ...column }) => column,
    );
  const state = { hidden: ["updated"] };
  const byState = await placeAssigned({ columns: definitions(), state });
  const byColumn = await placeAssigned({ columns: definitions(true) });
  const disabled = await placeAssigned({
    columns: definitions(),
    state,
    features: { columns: { enabled: false } },
  });
  const app = await placeAssigned({
    columns: definitions(),
    state,
    rowProcessing: "app",
    totalRows: 5,
  });
  const elements = [byState, byColumn, disabled, app];
  // 検証: 更新日を隠した 3 列の表が、目のアイコンを持つ
  for (const element of elements) {
    expect(switchState(element)).toEqual({
      heads: ["title", "state", "owner"],
      cells: [3],
      hidden: ["updated"],
      eyes: 4,
    });
  }
  // 実行: 更新日を表示する
  for (const element of elements) {
    await pressEyes({ element, presses: [3] });
  }
  const states = elements.map(recordStates);
  // 実行: columns と rows の同時の代入を 2 回続け、rows のみを代入する
  for (const element of elements) {
    const redrawn = (): object => ({
      columns: definitions(element === byColumn),
      rows: rows(),
    });
    for (const specOf of [redrawn, redrawn, () => ({ rows: rows() })]) {
      await assign({ element, spec: specOf() });
      // 検証
      expect(switchState(element)).toEqual(SWITCHABLE);
    }
  }
  // 実行: 1 つ目の要素に、ほかのプロパティを順に代入する
  for (const spec of [
    () => ({ features: { count: {} } }),
    () => ({ pageSize: 3 }),
    () => ({ columns: definitions() }),
    () => ({ state: byState.state }),
    () => ({ state: { sort: { key: "updated", direction: "desc" } } }),
  ]) {
    await assign({ element: byState, spec: spec() });
    // 検証
    expect(switchState(byState)).toEqual(SWITCHABLE);
  }
  // 実行: 1 つ目の要素をページから取り除き、ページへ戻す
  const parent = defined(byState.parentElement);
  byState.remove();
  await settle();
  parent.prepend(byState);
  await settle();
  // 検証
  expect(switchState(byState)).toEqual(SWITCHABLE);
  // 実行: 2 つ目の要素に hidden を持たない columns を代入する
  await assign({ element: byColumn, spec: { columns: definitions() } });
  // 検証
  expect(switchState(byColumn)).toEqual(SWITCHABLE);
  expect(states).toEqual([[], [], [], []]);
  // 実行: 担当を隠す
  for (const element of elements) {
    await pressEyes({ element, presses: [2] });
    // 検証
    expect(shownColumnKeys(element)).toEqual(["title", "state", "updated"]);
  }
  expect(
    states.map((received) => received.map(({ hidden }) => hidden)),
  ).toEqual(elements.map(() => [["owner"]]));
});

// 隠した列があることにより付けた表でない場合と、描き直す前の表が無い場合は、テーブル設定の目のアイコンを付けない（正常系（列の表示の切り替えを付けない表の描き直し））
test("test_normal_when_table_settings_not_added", async () => {
  // 準備
  const byFeature = await placeAssigned({
    columns: columns(),
    features: { columns: {} },
  });
  const empty = await placeAssigned({
    columns: columns(),
    state: { hidden: [] },
  });
  const firstColumn = await placeAssigned({
    columns: columns(),
    state: { hidden: ["title"] },
  });
  const invalid = await placeAssigned({
    columns: columns(),
    state: { hidden: ["updated"] },
  });
  // 検証
  expect(switchState(byFeature)).toEqual(SWITCHABLE);
  expect(switchState(empty)).toEqual(NOT_SWITCHABLE);
  expect(switchState(firstColumn)).toEqual(NOT_SWITCHABLE);
  expect(switchState(invalid).eyes).toBe(4);
  // 実行: 1 つ目の要素で更新日を隠してもう一度表示し、空の features を代入する
  await pressEyes({ element: byFeature, presses: [3, 3] });
  await assign({ element: byFeature, spec: { features: {} } });
  // 検証
  expect(switchState(byFeature)).toEqual(NOT_SWITCHABLE);
  // 実行: 2 つ目と 3 つ目の要素に、columns と rows を同時に代入し、続けて rows のみを代入する
  for (const element of [empty, firstColumn]) {
    for (const spec of [
      { columns: columns(), rows: rows() },
      { rows: rows() },
    ]) {
      await assign({ element, spec });
      // 検証
      expect(switchState(element)).toEqual(NOT_SWITCHABLE);
    }
  }
  // 実行: 4 つ目の要素で更新日を表示し、行のキーが重なる rows を代入する
  await pressEyes({ element: invalid, presses: [3] });
  const [first] = rows();
  await assign({ element: invalid, spec: { rows: [first, first] } });
  // 検証
  expect(invalid.querySelector(".mdmark-notice")).not.toBeNull();
  expect(invalid.querySelector("table")).toBeNull();
  // 実行: 始めの rows を代入する
  await assign({ element: invalid, spec: { rows: rows() } });
  // 検証
  expect(switchState(invalid)).toEqual(NOT_SWITCHABLE);
});

// 行の追加の入力行に、開いた時点で表示している列の欄を配置し、開いている間は欄を保つ（正常系（表示している列の入力欄で行を追加する））
test("test_normal_when_row_add_follows_shown_columns", async () => {
  // 準備: 状態の列は、しきい値が要素の幅より大きいため常に幅で隠れる
  const element = await placeTable();
  const details: MdmarkTableRowAddDetail[] = [];
  element.addEventListener("mdmark-row-add", (event) => {
    details.push(event.detail);
  });
  const validated: Array<Record<string, string>> = [];
  await assign({
    element,
    spec: {
      columns: columns({
        state: { hideMaxWidth: 2000 },
        updated: { hidden: true },
      }),
      rows: rows().map((...[row, index]) => ({
        ...row,
        key: `T-${String(index + 1)}`,
      })),
      features: {
        add: {
          keyTitle: "行のキー",
          validateKey: ({ values }: { values: Record<string, string> }) => {
            validated.push(values);
            return null;
          },
        },
      },
    },
  });
  await vi.waitFor(() => {
    expect(visibleColumnKeys(element)).toEqual(["title", "owner"]);
  });
  const fields = (): Array<[string, string]> =>
    [
      ...element.querySelectorAll<HTMLInputElement>(
        "input.mdmark-table-add-value",
      ),
    ].map((input) => [
      input.closest("label")?.childNodes[0]?.textContent?.trim() ?? "",
      input.value,
    ]);
  const click = (selector: string): void => {
    find({ type: HTMLButtonElement, root: element, selector }).click();
  };
  const item = openSettings(element);
  const toggle = (column: number): void => {
    item({ column, selector: ".mdmark-table-settings-eye" }).click();
  };
  // 実行: 更新日を表示し、担当を隠して、行追加 を押す
  toggle(3);
  toggle(2);
  click(".mdmark-table-add-button");
  await settle();
  // 検証: 幅で隠れている状態の欄を持ち、担当の欄を持たない
  expect(fields()).toEqual([
    ["タイトル", ""],
    ["状態", ""],
    ["更新日", ""],
  ]);
  // 実行: 値を入れてから、担当を表示して更新日を隠す
  await userEvent.fill(
    find({
      type: HTMLInputElement,
      root: element,
      selector: ".mdmark-table-add-key",
    }),
    "T-6",
  );
  await userEvent.fill(
    find({
      type: HTMLInputElement,
      root: element,
      selector: '.mdmark-table-add-value[data-field="2"]',
    }),
    "2026-12-01",
  );
  toggle(2);
  toggle(3);
  await settle();
  // 検証: 列の表示は変わり、欄と入力中の値は変わらない
  expect(shownColumnKeys(element)).toEqual(["title", "state", "owner"]);
  expect(fields()).toEqual([
    ["タイトル", ""],
    ["状態", ""],
    ["更新日", "2026-12-01"],
  ]);
  // 実行: 確定する
  click(".mdmark-table-add-submit");
  await settle();
  // 検証
  const values = { title: "", state: "", updated: "2026-12-01" };
  expect(details).toEqual([{ key: "T-6", values }]);
  expect(validated).toEqual([values]);
  // 実行: もう一度 行追加 を押す
  click(".mdmark-table-add-button");
  await settle();
  // 検証
  expect(fields().map(([label]) => label)).toEqual([
    "タイトル",
    "状態",
    "担当",
  ]);
});

/** ページで区切る表のプロパティ */
type PagedElement = TableElement & {
  pageSize?: unknown;
  state?: MdmarkTableState;
  focusRow: (key: string) => void;
};

/** ページで区切れる表の要素か（`focusRow` を持ち、`state` が無いかオブジェクト） */
const isPagedElement = (value: unknown): value is PagedElement =>
  value instanceof HTMLElement &&
  typeof Reflect.get(value, "focusRow") === "function" &&
  (Reflect.get(value, "state") === undefined ||
    isRecord(Reflect.get(value, "state")));

/** 状態の値が上から `レビュー中`・`完了`・`レビュー中`・`未着手`・`レビュー中` の 5 行 */
const pagedRows = (): MdmarkTableRow[] => {
  const states = ["レビュー中", "完了", "レビュー中", "未着手", "レビュー中"];
  return rows().map((...[row, index]) => ({
    ...row,
    values: { ...row.values, state: states[index] ?? null },
  }));
};

/** 今のページに表示している本文の行のキー */
const pagedKeys = (element: Element): string[] =>
  bodyRows(element)
    .filter((row) => !row.hidden && !row.classList.contains("is-page-hidden"))
    .map((row) => row.dataset["key"] ?? "");

/** 表の下のページの操作 */
const pagerOf = (element: Element): HTMLElement =>
  find({ type: HTMLElement, root: element, selector: ".mdmark-table-pager" });

/** ページの操作の件数の範囲（`{全} 件中 {先頭}〜{末尾} 件`）と、目に見えるページ番号（`{今} / {全}`） */
const pagerText = (element: Element): { range: string; page: string } => ({
  range: find({
    type: Element,
    root: pagerOf(element),
    selector: ".mdmark-table-pager-range",
  }).textContent,
  page: find({
    type: Element,
    root: pagerOf(element),
    selector: '.mdmark-table-pager-page > [aria-hidden="true"]',
  }).textContent,
});

/** ページの操作の前へ（`prev`）・次へ（`next`）のボタン */
const pagerButton = ({
  element,
  action,
}: {
  element: Element;
  action: "prev" | "next";
}): HTMLButtonElement =>
  find({
    type: HTMLButtonElement,
    root: pagerOf(element),
    selector: `.mdmark-table-pager-button[data-action="${action}"]`,
  });

/** ボタンの読み上げの名前（`aria-hidden="true"` の子孫を除いた文字） */
const spokenName = (button: Element): string => {
  const copy = button.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) {
    hidden.remove();
  }
  return copy.textContent.trim();
};

// 1 ページの行数で絞り込み・並べ替えの後の行を区切り、表の下の前へ・次へでページを移り、移るたびに表の状態のイベントを送信する（正常系（ページで区切る））
test("test_normal_when_paged", async () => {
  // 準備
  const element: PagedElement = checked({
    value: await placeTable(),
    is: isPagedElement,
  });
  const states = recordStates(element);
  // 実行
  await assign({
    element,
    spec: {
      columns: columns(),
      rows: pagedRows(),
      features: features({ sort: {} }),
      pageSize: 2,
    },
  });
  // 検証: 描いた直後は 1 ページ目
  expect(pagedKeys(element)).toEqual(["R1", "R2"]);
  expect(pagerOf(element).getAttribute("role")).toBe("group");
  expect(pagerOf(element).getAttribute("aria-label")).toBe("表のページ");
  expect(pagerText(element)).toEqual({
    range: "5 件中 1〜2 件",
    page: "1 / 3",
  });
  expect(
    pagerButton({ element, action: "prev" }).getAttribute("aria-disabled"),
  ).toBe("true");
  // 実行・検証: 次へを 2 回押す
  const next = pagerButton({ element, action: "next" });
  next.focus();
  next.click();
  expect(pagedKeys(element)).toEqual(["R3", "R4"]);
  expect(pagerText(element)).toEqual({
    range: "5 件中 3〜4 件",
    page: "2 / 3",
  });
  expect(states.map((state) => state.page)).toEqual([2]);
  next.click();
  expect(pagedKeys(element)).toEqual(["R5"]);
  expect(pagerText(element)).toEqual({
    range: "5 件中 5〜5 件",
    page: "3 / 3",
  });
  expect(next.getAttribute("aria-disabled")).toBe("true");
  expect(document.activeElement).toBe(next);
  // 実行・検証: 前へを押す
  pagerButton({ element, action: "prev" }).click();
  expect(pagedKeys(element)).toEqual(["R3", "R4"]);
  expect(pagerText(element).page).toBe("2 / 3");
  // 検証: 件数は区切る前の全行で数える
  expect(countText(element)).toBe("5 / 5 件");
  // 実行・検証: 更新日で並べ替えると 1 ページ目に戻る
  const beforeSort = states.length;
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(pagedKeys(element)).toEqual(["R2", "R5"]);
  expect(pagerText(element).page).toBe("1 / 3");
  expect(states).toHaveLength(beforeSort + 1);
  expect(states.at(-1)?.sort).toEqual({ key: "updated", direction: "desc" });
  expect(states.at(-1)?.page).toBe(1);
  // 実行・検証: 2 ページ目で絞り込むと 1 ページ目に戻る
  pagerButton({ element, action: "next" }).click();
  expect(pagerText(element).page).toBe("2 / 3");
  filterState({ element, value: "レビュー中" });
  expect(pagedKeys(element)).toEqual(["R5", "R1"]);
  expect(pagerText(element)).toEqual({
    range: "3 件中 1〜2 件",
    page: "1 / 2",
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(states.at(-1)?.filters).toEqual({ state: ["レビュー中"] });
  expect(states.at(-1)?.page).toBe(1);
  // 実行・検証: 空の行を指定し直す
  const beforeEmpty = states.length;
  await assign({ element, spec: { rows: [] } });
  expect(pagerText(element)).toEqual({ range: "0 件", page: "1 / 1" });
  for (const action of ["prev", "next"] as const) {
    expect(pagerButton({ element, action }).getAttribute("aria-disabled")).toBe(
      "true",
    );
  }
  expect(states).toHaveLength(beforeEmpty);
  // 実行・検証: aria-disabled の前へ・次へを押しても何も変わらない
  for (const action of ["prev", "next"] as const) {
    pagerButton({ element, action }).click();
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(pagerText(element)).toEqual({ range: "0 件", page: "1 / 1" });
  expect(states).toHaveLength(beforeEmpty);
});

// 代入した state.page のページで描き、rows と pageSize を指定し直したときに今のページを保つ・合わせる・1 に戻す（正常系（ページを表の状態で戻す））
test("test_normal_when_page_restored", async () => {
  // 準備
  const first = checked({ value: await placeTable(), is: isPagedElement });
  const second = checked({ value: await placeTable(), is: isPagedElement });
  const firstStates = recordStates(first);
  const secondStates = recordStates(second);
  const spec = {
    columns: columns(),
    rows: pagedRows(),
    features: features({ sort: {} }),
    pageSize: 2,
  };
  // 実行
  await assign({ element: first, spec: { ...spec, state: { page: 3 } } });
  await assign({ element: second, spec: { ...spec, state: { page: 9 } } });
  // 検証: 代入したページ（全ページ数を超えたら最後のページ）で描く
  expect(pagedKeys(first)).toEqual(["R5"]);
  expect(pagerText(first)).toEqual({ range: "5 件中 5〜5 件", page: "3 / 3" });
  expect(pagerText(second).page).toBe("3 / 3");
  expect(second.state?.page).toBe(3);
  expect(firstStates).toEqual([]);
  expect(secondStates).toEqual([]);
  // 実行・検証: 6 行で指定し直すと今のページを保つ
  const sixth: MdmarkTableRow = {
    key: "R6",
    values: {
      title: "6 行目",
      state: "完了",
      owner: "田中",
      updated: "2026-11-10",
    },
  };
  await assign({ element: first, spec: { rows: [...pagedRows(), sixth] } });
  expect(pagerText(first)).toEqual({ range: "6 件中 5〜6 件", page: "3 / 3" });
  expect(firstStates).toEqual([]);
  // 実行・検証: 4 行で指定し直すと最後のページに合わせる
  await assign({ element: first, spec: { rows: pagedRows().slice(0, 4) } });
  expect(pagedKeys(first)).toEqual(["R3", "R4"]);
  expect(pagerText(first)).toEqual({ range: "4 件中 3〜4 件", page: "2 / 2" });
  expect(firstStates.map((state) => state.page)).toEqual([2]);
  // 実行・検証: pageSize を指定し直すと 1 ページ目に戻す
  await assign({ element: first, spec: { pageSize: 3 } });
  expect(pagerText(first)).toEqual({ range: "4 件中 1〜3 件", page: "1 / 2" });
  expect(firstStates.map((state) => state.page)).toEqual([2, 1]);
});

// focusRow(key) の行が別のページにあるときは、その行のページへ移ってからフォーカスを移す（正常系（別のページの行へフォーカスを移す））
test("test_normal_when_row_on_other_page_focused", async () => {
  // 準備
  const element = checked({ value: await placeTable(), is: isPagedElement });
  await assign({
    element,
    spec: {
      columns: columns(),
      rows: rows(),
      features: features(),
      pageSize: 2,
    },
  });
  const states = recordStates(element);
  const rowOf = (key: string): HTMLTableRowElement | undefined =>
    bodyRows(element).find((row) => row.dataset["key"] === key);
  // 実行
  element.focusRow("R5");
  await new Promise((resolve) => requestAnimationFrame(resolve));
  // 検証
  expect(pagerText(element).page).toBe("3 / 3");
  expect(document.activeElement).toBe(rowOf("R5"));
  expect(rowOf("R5")?.getAttribute("tabindex")).toBe("0");
  expect(states.map((state) => state.page)).toEqual([3]);
  // 実行・検証: 今のページの行はページを移らずにフォーカスを移す
  pagerButton({ element, action: "prev" }).focus();
  element.focusRow("R5");
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(document.activeElement).toBe(rowOf("R5"));
  expect(pagerText(element).page).toBe("3 / 3");
  expect(states).toHaveLength(1);
  // 実行・検証: 無いキーはページ・スクロール・フォーカスを変えない
  const scroll = { x: window.scrollX, y: window.scrollY };
  const focusMissing = () => {
    element.focusRow("X");
  };
  expect(focusMissing).not.toThrow();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(pagerText(element).page).toBe("3 / 3");
  expect({ x: window.scrollX, y: window.scrollY }).toEqual(scroll);
  expect(document.activeElement).toBe(rowOf("R5"));
  expect(states).toHaveLength(1);
});

// どの幅でもページの操作の文字を折り返さずに要素の幅に収め、表が横にスクロールしてもページの操作は一緒にスクロールしない（正常系（狭い幅でページの操作を描く））
test("test_normal_when_pager_narrow", async () => {
  // 準備
  const original = { width: window.innerWidth, height: window.innerHeight };
  const manyRows: MdmarkTableRow[] = Array.from(
    { length: 500 },
    (...[, index]) => ({
      key: `R${String(index + 1)}`,
      values: {
        title: "長".repeat(LONG_TITLE_LENGTH),
        state: "未着手",
        owner: "佐藤",
        updated: "2026-11-20",
      },
    }),
  );
  try {
    for (const [width, height] of [
      [390, 844],
      [1280, 800],
    ] as const) {
      await page.viewport(width, height);
      const element = await placeTable();
      element.style.removeProperty("width");
      // 実行
      await assign({
        element,
        spec: {
          columns: columns(),
          rows: manyRows,
          features: features(),
          pageSize: 50,
        },
      });
      // 検証: 文字を折り返さずに要素の中に収める
      const pager = pagerOf(element);
      expect(pagerText(element), String(width)).toEqual({
        range: "500 件中 1〜50 件",
        page: "1 / 10",
      });
      const fontSize = Number.parseFloat(getComputedStyle(pager).fontSize);
      for (const selector of [
        ".mdmark-table-pager-range",
        '.mdmark-table-pager-page > [aria-hidden="true"]',
      ]) {
        expect(
          find({ type: Element, root: pager, selector }).getBoundingClientRect()
            .height,
          `${String(width)} ${selector}`,
        ).toBeLessThan(fontSize * 2);
      }
      for (const action of ["prev", "next"] as const) {
        const button = pagerButton({ element, action });
        expect(
          button.getBoundingClientRect().height,
          `${String(width)} ${action}`,
        ).toBeLessThan(fontSize * 3);
      }
      const box = element.getBoundingClientRect();
      const pagerBox = pager.getBoundingClientRect();
      expect(pagerBox.left).toBeGreaterThanOrEqual(box.left - 1);
      expect(pagerBox.right).toBeLessThanOrEqual(box.right + 1);
      // 検証: 読み上げの名前
      expect(spokenName(pagerButton({ element, action: "prev" }))).toBe("前へ");
      expect(spokenName(pagerButton({ element, action: "next" }))).toBe("次へ");
      expect(
        find({
          type: Element,
          root: pager,
          selector: ".mdmark-table-pager-page .mdmark-visually-hidden",
        }).textContent,
      ).toBe("10 ページ中 1 ページ目");
      // 実行・検証: 表を横にスクロールしてもページの操作は動かない
      if (width === 390) {
        const scroller = find({
          type: HTMLElement,
          root: element,
          selector: ".mdmark-table-scroll",
        });
        expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
        scroller.scrollLeft = scroller.scrollWidth;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        expect(scroller.scrollLeft).toBeGreaterThan(0);
        expect(pager.getBoundingClientRect().left).toBe(pagerBox.left);
      }
      // 実行・検証: 次へにフォーカスして Enter を押す
      pagerButton({ element, action: "next" }).focus();
      await userEvent.keyboard("{Enter}");
      expect(pagerText(element)).toEqual({
        range: "500 件中 51〜100 件",
        page: "2 / 10",
      });
      element.parentElement?.remove();
    }
  } finally {
    await page.viewport(original.width, original.height);
  }
});

// 1 以上の整数でない pageSize・state.page は、例外を投げずに要素の中へ誤りの通知ブロックを配置する（異常系（読み込めない 1 ページの行数））
test("test_error_when_page_size_invalid", async () => {
  // 準備
  const invalid: Array<{ extra: Record<string, unknown>; name: string }> = [
    { extra: { pageSize: 0 }, name: "pageSize" },
    { extra: { pageSize: -1 }, name: "pageSize" },
    { extra: { pageSize: 1.5 }, name: "pageSize" },
    { extra: { pageSize: "50" }, name: "pageSize" },
    { extra: { pageSize: 2, state: { page: 0 } }, name: "state.page" },
  ];
  for (const { extra, name } of invalid) {
    const element = await placeTable();
    // 実行
    const assignInvalid = () =>
      Object.assign(element, {
        columns: columns(),
        rows: rows(),
        features: features(),
        ...extra,
      });
    expect(assignInvalid).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // 検証
    const notice = find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-notice",
    });
    expect(notice.getAttribute("role")).toBe("status");
    expect(notice.textContent).toContain("この表を表示できません");
    expect(
      [...notice.querySelectorAll("code")].map((code) => code.textContent),
    ).toContain(name);
    expect(element.querySelector("table")).toBeNull();
    expect(element.querySelector(".mdmark-table-pager")).toBeNull();
    const after = element.nextElementSibling as HTMLElement;
    expect(after.textContent).toBe("後ろの段落");
    expect(after.getBoundingClientRect().height).toBeGreaterThan(0);
  }
  // 実行・検証: pageSize を持たない表は全行を描き、ページの操作を配置しない
  const plain = await placeTable();
  await assign({
    element: plain,
    spec: { columns: columns(), rows: rows(), features: features() },
  });
  expect(pagedKeys(plain)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
  expect(plain.querySelector(".mdmark-table-pager")).toBeNull();
});

/** 状態の絞り込みの候補 */
const APP_STATES = ["未着手", "レビュー中", "完了", "保留"];

/** アプリが行を処理する表の 4 列の定義（状態は候補を持つ） */
const appColumns = (
  overrides: Parameters<typeof columns>[0] = {},
): MdmarkTableColumn[] =>
  columns({
    state: { filter: { type: "select", options: APP_STATES } },
    ...overrides,
  });

/** 用意した 5 行のうち、キーの順に並べた行 */
const appRows = (...keys: string[]): MdmarkTableRow[] =>
  keys.map((key) => {
    const row = pagedRows().find((each) => each.key === key);
    if (!row) {
      throw new Error(`行が無い: ${key}`);
    }
    return row;
  });

/** アプリが行を処理する表の指定（1 ページ 2 行・全体 5 件の 1 ページ目） */
const appSpec = () => ({
  rowProcessing: "app",
  pageSize: 2,
  totalRows: 5,
  columns: appColumns(),
  rows: appRows("R1", "R2"),
  features: features({ sort: {} }),
});

/** ページで区切れる表の要素を配置する */
const placePagedTable = async (): Promise<PagedElement> =>
  checked({ value: await placeTable(), is: isPagedElement });

/** 表のメニューのボタンの読み上げの名前 */
const menuLabel = (element: Element): string =>
  find({
    type: Element,
    root: element,
    selector: "button.mdmark-table-menu",
  }).getAttribute("aria-label") ?? "";

/** 開いている絞り込みのドロワー */
const openedDrawer = (element: Element): HTMLElement =>
  find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-filter-drawer:not([hidden])",
  });

/** 列の絞り込みを開き、ドロワーを返却する */
const openFilter = ({
  element,
  key,
}: {
  element: Element;
  key: string;
}): HTMLElement => {
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key }),
    selector: ".mdmark-filter",
  }).click();
  return openedDrawer(element);
};

/** 開いているドロワー・メニュー・パネルを Esc で閉じる */
const closePanels = (): void => {
  press({ target: document.activeElement ?? document.body, key: "Escape" });
};

/** 要素とその子孫の、タグと class（状態の `is-` を除く）の道筋の集まり。同じ道筋の要素の数は数えない */
const structureOf = (roots: Iterable<Element>): string[] => {
  const paths = new Set<string>();
  const walk = ({ node, parent }: { node: Element; parent: string }): void => {
    const names = [...node.classList]
      .filter((name) => !name.startsWith("is-"))
      .sort();
    const path = `${parent}>${[node.tagName.toLowerCase(), ...names].join(".")}`;
    paths.add(path);
    for (const child of node.children) {
      walk({ node: child, parent: path });
    }
  };
  for (const root of roots) {
    walk({ node: root, parent: "" });
  }
  return [...paths].sort();
};

// アプリが行を処理する表は、代入した行をその順で全て描き、操作では状態だけを送信し、代入し直すまで行を変えない（正常系（アプリが行を処理する））
test("test_normal_when_rows_processed_by_app", async () => {
  // 準備
  const element = await placePagedTable();
  const states = recordStates(element);
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  // 実行
  await assign({ element, spec: appSpec() });
  // 検証: 描いた直後
  expect(pagedKeys(element)).toEqual(["R1", "R2"]);
  expect(pagerText(element)).toEqual({
    range: "5 件中 1〜2 件",
    page: "1 / 3",
  });
  expect(menuLabel(element)).toBe("表のメニュー（5 件）");
  expect(
    headOf({ element, key: "title" }).querySelector("button.mdmark-sort"),
  ).not.toBeNull();
  expect(states).toEqual([]);
  // 実行・検証: 次へを押すと状態だけが届き、代入し直すと 2 ページ目の行になる
  pagerButton({ element, action: "next" }).click();
  await flush();
  expect(states.map((state) => state.page)).toEqual([2]);
  expect(pagerText(element).page).toBe("2 / 3");
  expect(pagedKeys(element)).toEqual(["R1", "R2"]);
  await assign({ element, spec: { rows: appRows("R3", "R4"), totalRows: 5 } });
  expect(pagedKeys(element)).toEqual(["R3", "R4"]);
  expect(pagerText(element)).toEqual({
    range: "5 件中 3〜4 件",
    page: "2 / 3",
  });
  expect(states).toHaveLength(1);
  // 実行・検証: 更新日の見出しを押すと 1 ページ目に戻し、代入し直した順のまま並べる
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  await flush();
  expect(states).toHaveLength(2);
  expect(states.at(-1)?.sort).toEqual({ key: "updated", direction: "desc" });
  expect(states.at(-1)?.page).toBe(1);
  expect(headOf({ element, key: "updated" }).getAttribute("aria-sort")).toBe(
    "descending",
  );
  expect(pagerText(element).page).toBe("1 / 3");
  expect(pagedKeys(element)).toEqual(["R3", "R4"]);
  await assign({ element, spec: { rows: appRows("R4", "R3"), totalRows: 5 } });
  expect(pagedKeys(element)).toEqual(["R4", "R3"]);
  expect(states).toHaveLength(2);
  // 検証: 状態の候補は、行に無い値も含めて定義の順に出る
  expect(stateOptions(element)).toEqual(APP_STATES);
  closePanels();
  // 実行・検証: レビュー中 で絞り込んでも、代入し直すまで行を隠さない
  filterState({ element, value: "レビュー中" });
  await flush();
  expect(states).toHaveLength(3);
  expect(states.at(-1)?.filters).toEqual({ state: ["レビュー中"] });
  expect(states.at(-1)?.page).toBe(1);
  expect(pagedKeys(element)).toEqual(["R4", "R3"]);
  await assign({ element, spec: { rows: appRows("R3", "R1"), totalRows: 3 } });
  expect(pagedKeys(element)).toEqual(["R3", "R1"]);
  expect(pagerText(element)).toEqual({
    range: "3 件中 1〜2 件",
    page: "1 / 2",
  });
  expect(menuLabel(element)).toBe("表のメニュー（3 件）");
  expect(states).toHaveLength(3);
  // 検証: 見出し・ドロワー・ページの操作の構造と class が、rowProcessing を省いた表と同じ
  const short = { ...appSpec(), rows: shortRows().slice(0, 2) };
  const app = await placePagedTable();
  await assign({ element: app, spec: short });
  const plain = await placePagedTable();
  await assign({
    element: plain,
    spec: { ...short, rowProcessing: undefined },
  });
  const parts = (table: Element): Element[] => [
    ...table.querySelectorAll(
      "thead, .mdmark-filter-drawer, .mdmark-table-pager",
    ),
  ];
  expect(parts(app)).toHaveLength(3);
  expect(structureOf(parts(app))).toEqual(structureOf(parts(plain)));
});

// 全体の件数が減って今のページが全ページ数を超えたら、最後のページに合わせて状態を 1 回送信する（正常系（全体の件数が減る））
test("test_normal_when_total_decreased", async () => {
  // 準備
  const element = await placePagedTable();
  await assign({
    element,
    spec: { ...appSpec(), rows: appRows("R5"), state: { page: 3 } },
  });
  expect(pagerText(element).page).toBe("3 / 3");
  const states = recordStates(element);
  // 実行・検証
  await assign({ element, spec: { rows: [], totalRows: 3 } });
  expect(states.map((state) => state.page)).toEqual([2]);
  // 実行・検証: 2 ページ目の行を代入し直す
  await assign({ element, spec: { rows: appRows("R5"), totalRows: 3 } });
  expect(pagedKeys(element)).toEqual(["R5"]);
  expect(pagerText(element)).toEqual({
    range: "3 件中 3〜3 件",
    page: "2 / 2",
  });
  expect(states).toHaveLength(1);
});

/** 絞り込みの操作を続ける確認の行。`long` が真なら、1 行目を 200 文字のタイトルにして表の幅を保つ */
const filteringRows = ({
  keys,
  long = true,
}: {
  keys: string[];
  long?: boolean;
}): MdmarkTableRow[] =>
  keys.map((...[key, index]) => ({
    key,
    values: {
      title: long && index === 0 ? "長".repeat(LONG_TITLE_LENGTH) : "短い題名",
      state: "選択肢1",
      owner: `担当${key}`,
      updated: "2026-11-20",
    },
  }));

/** 絞り込みの操作を続ける確認の表（幅 800px ではみ出し、担当の列を広げてピン止めし、右へスクロールしてある） */
const drawFilteringTable = async () => {
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const element = await placePagedTable();
  await assign({
    element,
    spec: {
      ...appSpec(),
      totalRows: 40,
      columns: appColumns({
        title: { filter: { type: "text" } },
        state: {
          filter: {
            type: "select",
            options: Array.from(
              { length: 30 },
              (...[, index]) => `選択肢${String(index + 1)}`,
            ),
          },
        },
        owner: { editable: true },
      }),
      rows: filteringRows({ keys: ["K1", "K2"] }),
      features: features({ sort: {}, add: { keyTitle: "行のキー" } }),
    },
  });
  await nextFrames();
  const scroller = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-table-scroll",
  });
  const owner = headOf({ element, key: "owner" });
  dragResizeHandle({
    handle: find({
      type: HTMLElement,
      root: owner,
      selector: ":scope > .mdmark-col-resize",
    }),
    dx: RESIZE_DX,
  });
  find({
    type: HTMLButtonElement,
    root: owner,
    selector: ".mdmark-pin",
  }).click();
  await nextFrames();
  const ownerWidth = owner.offsetWidth;
  expect(scroller.scrollWidth - scroller.clientWidth).toBeGreaterThan(60);
  scroller.scrollLeft = 60;
  await nextFrames();
  /** 行と全体の件数を代入し直し、表の横の位置・担当の列の幅・ピン止めが変わらず、セルの中身がはみ出さないことを確認する */
  const replace = async (keys: string[]): Promise<void> => {
    const { scrollLeft } = scroller;
    await assign({
      element,
      spec: { rows: filteringRows({ keys }), totalRows: 40 },
    });
    expect(shownKeys(element)).toEqual(keys);
    expect(scroller.scrollLeft).toBe(scrollLeft);
    expect(
      Math.abs(headOf({ element, key: "owner" }).offsetWidth - ownerWidth),
    ).toBeLessThanOrEqual(1);
    for (const key of ["title", "owner"]) {
      expect(
        find({
          type: Element,
          root: headOf({ element, key }),
          selector: ".mdmark-pin",
        }).getAttribute("aria-pressed"),
      ).toBe("true");
    }
    for (const cell of bodyRows(element).flatMap((row) => [...row.cells])) {
      expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth);
    }
  };
  return { element, scroller, replace };
};

// 行を代入し直しても、開いているドロワー・入力中の文字・フォーカス・スクロールの位置を保つ（正常系（行を代入し直しても絞り込みの操作を続ける））
test("test_normal_when_rows_replaced_during_filtering", async () => {
  // 準備
  const { element, scroller, replace } = await drawFilteringTable();
  // 実行・検証: タイトルの絞り込みに 1 文字を入力して代入し直す
  const titleDrawer = openFilter({ element, key: "title" });
  const keyword = find({
    type: HTMLInputElement,
    root: titleDrawer,
    selector: "input[type=text]",
  });
  expect(document.activeElement).toBe(keyword);
  await userEvent.keyboard("a");
  await replace(["K3", "K4"]);
  expect(titleDrawer.hidden).toBe(false);
  expect(
    find({ type: Element, root: titleDrawer, selector: "input[type=text]" }),
  ).toBe(keyword);
  expect(document.activeElement).toBe(keyword);
  expect(keyword.value).toBe("a");
  expect(keyword.selectionStart).toBe(1);
  await userEvent.keyboard("b");
  expect(keyword.value).toBe("ab");
  // 実行・検証: 状態の選択肢を末尾までスクロールして選び、代入し直す
  const stateDrawer = openFilter({ element, key: "state" });
  expect(stateDrawer.scrollHeight).toBeGreaterThan(stateDrawer.clientHeight);
  stateDrawer.scrollTop = stateDrawer.scrollHeight;
  const checkbox = [
    ...stateDrawer.querySelectorAll<HTMLInputElement>("input[type=checkbox]"),
  ].at(-1);
  if (!checkbox) {
    throw new Error("選択肢が無い");
  }
  checkbox.focus({ preventScroll: true });
  checkbox.click();
  const drawerTop = stateDrawer.scrollTop;
  expect(drawerTop).toBeGreaterThan(0);
  await replace(["K5", "K6"]);
  expect(stateDrawer.hidden).toBe(false);
  expect(checkbox.checked).toBe(true);
  expect(document.activeElement).toBe(checkbox);
  expect(stateDrawer.scrollTop).toBe(drawerTop);
  closePanels();
  // 実行・検証: 次へを押して代入し直す
  const next = pagerButton({ element, action: "next" });
  next.focus();
  next.click();
  await replace(["K7", "K8"]);
  expect(document.activeElement).toBe(next);
  // 実行・検証: 表のメニューとテーブル設定のパネルを開いて代入し直す
  find({
    type: HTMLButtonElement,
    root: element,
    selector: "button.mdmark-table-menu",
  }).click();
  const menu = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-table-menu-panel",
  });
  expect(menu.hidden).toBe(false);
  await replace(["K9", "K10"]);
  expect(menu.isConnected).toBe(true);
  expect(menu.hidden).toBe(false);
  closePanels();
  openSettings(element);
  const settings = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-table-settings",
  });
  expect(settings.hidden).toBe(false);
  await replace(["K1", "K2"]);
  expect(settings.isConnected).toBe(true);
  expect(settings.hidden).toBe(false);
  closePanels();
  // 実行・検証: 行の追加の入力行に行のキーを入力して代入し直す
  find({
    type: HTMLButtonElement,
    root: element,
    selector: ".mdmark-table-add-button",
  }).click();
  const keyInput = find({
    type: HTMLInputElement,
    root: element,
    selector: ".mdmark-table-add-key",
  });
  await userEvent.fill(keyInput, "T-1");
  await replace(["K3", "K4"]);
  expect(
    find({ type: Element, root: element, selector: ".mdmark-table-add-key" }),
  ).toBe(keyInput);
  expect(keyInput.value).toBe("T-1");
  expect(document.activeElement).toBe(keyInput);
  press({ target: keyInput, key: "Escape" });
  // 実行・検証: 担当のセルの編集中に、同じキーの行を代入し直す
  const edits = vi.fn();
  element.addEventListener("mdmark-cell-edit", edits);
  cellOf({ element, rowKey: "K4", columnKey: "owner" }).click();
  await userEvent.fill(
    find({
      type: HTMLInputElement,
      root: element,
      selector: ".mdmark-cell-editing input",
    }),
    "編集中",
  );
  await replace(["K3", "K4"]);
  const rowOf = (key: string): Element =>
    find({ type: Element, root: element, selector: `tr[data-key="${key}"]` });
  expect(element.querySelector(".mdmark-cell-editing")).toBeNull();
  expect(document.activeElement).toBe(rowOf("K4"));
  expect(edits).not.toHaveBeenCalled();
  // 実行・検証: 行のフォーカスは、同じキーの行、代入の前のどの行のキーも無ければ先頭の行に移す
  await replace(["K5", "K4"]);
  expect(document.activeElement).toBe(rowOf("K4"));
  await replace(["K6", "K7"]);
  expect(document.activeElement).toBe(rowOf("K6"));
  // 実行・検証: 表の幅が縮んで前の位置に届かなければ、右端に合わせる
  scroller.scrollLeft = scroller.scrollWidth;
  await nextFrames();
  const end = scroller.scrollLeft;
  const titleWidth = headOf({ element, key: "title" }).offsetWidth;
  await assign({
    element,
    spec: { rows: filteringRows({ keys: ["K6", "K7"], long: false }) },
  });
  expect(headOf({ element, key: "title" }).offsetWidth).toBeLessThan(
    titleWidth,
  );
  const reachable = scroller.scrollWidth - scroller.clientWidth;
  expect(reachable).toBeLessThan(end);
  expect(Math.abs(scroller.scrollLeft - reachable)).toBeLessThanOrEqual(1);
  // 実行・検証: 空の行を代入すると、表のスクロールする要素がフォーカスを持つ
  expect(document.activeElement).toBe(rowOf("K6"));
  await assign({ element, spec: { rows: [], totalRows: 40 } });
  expect(document.activeElement).toBe(scroller);
});

// 空の行と 0 件を代入しても、列の定義で決めた絞り込みの操作を行がある場合と同じに出す（正常系（アプリの絞り込みの結果が 0 件））
test("test_normal_when_app_filter_returns_no_rows", async () => {
  // 準備
  const element = await placePagedTable();
  const tags = ["設計", "表", "図"];
  const [first, second] = appRows("R1", "R2");
  const tagged = [
    { ...defined(first), values: { ...first?.values, tags: ["設計", "表"] } },
    { ...defined(second), values: { ...second?.values, tags: "表" } },
  ];
  await assign({
    element,
    spec: {
      ...appSpec(),
      columns: [
        ...appColumns(),
        {
          key: "tags",
          title: "タグ",
          multiValue: true,
          filter: { options: tags },
        },
      ],
      rows: tagged,
    },
  });
  // 実行: 保留 で絞り込み、空の行と 0 件を代入し直す
  filterState({ element, value: "保留" });
  await assign({ element, spec: { rows: [], totalRows: 0 } });
  // 検証
  expect(shownColumnKeys(element)).toEqual([
    "title",
    "state",
    "owner",
    "updated",
    "tags",
  ]);
  expect(bodyRows(element)).toHaveLength(0);
  expect(pagerText(element)).toEqual({ range: "0 件", page: "1 / 1" });
  for (const action of ["prev", "next"] as const) {
    expect(pagerButton({ element, action }).getAttribute("aria-disabled")).toBe(
      "true",
    );
  }
  closePanels();
  expect(stateOptions(element)).toEqual(APP_STATES);
  closePanels();
  const drawer = openFilter({ element, key: "tags" });
  expect(
    [...drawer.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].map(
      (input) => input.value,
    ),
  ).toEqual(tags);
  expect(
    [...drawer.querySelectorAll(".mdmark-filter-match-button")].map((button) =>
      button.textContent.trim(),
    ),
  ).toEqual(["どれかを含む", "全てを含む"]);
  closePanels();
  // 実行・検証: 状態の絞り込みを解除し、1 ページ目の行を代入し直す
  filterState({ element, value: "保留" });
  await assign({ element, spec: { rows: tagged, totalRows: 5 } });
  expect(pagedKeys(element)).toEqual(["R1", "R2"]);
  expect(pagerText(element)).toEqual({
    range: "5 件中 1〜2 件",
    page: "1 / 3",
  });
  expect(
    [
      ...cellOf({
        element,
        rowKey: "R2",
        columnKey: "tags",
      }).querySelectorAll(".mdmark-cell-chip"),
    ].map((chip) => chip.textContent),
  ).toEqual(["表"]);
});

/** 誤った指定の代入が例外を投げず、要素の中に表が無く、誤りの指定の名前を持つ通知ブロックがあり、後ろの段落が表示されていることを確認する */
const expectInvalidSpec = async ({
  element,
  spec,
  name,
}: {
  element: HTMLElement;
  spec: Record<string, unknown>;
  name: string;
}): Promise<void> => {
  expect(() => {
    Object.assign(element, spec);
  }).not.toThrow();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const notice = find({
    type: HTMLElement,
    root: element,
    selector: ".mdmark-notice",
  });
  expect(notice.textContent).toContain("この表を表示できません");
  expect(
    [...notice.querySelectorAll("code")].map((code) => code.textContent),
  ).toContain(name);
  expect(element.querySelector("table")).toBeNull();
  expect(element.querySelector(".mdmark-table-pager")).toBeNull();
  const after = element.nextElementSibling as HTMLElement;
  expect(after.textContent).toBe("後ろの段落");
  expect(after.getBoundingClientRect().height).toBeGreaterThan(0);
};

// アプリが行を処理する表の totalRows が無いか 0 以上の整数でなければ、例外を投げずに誤りの通知ブロックを配置する（異常系（読み込めない全体の件数））
test("test_error_when_total_invalid", async () => {
  for (const totalRows of [-1, 1.5, "5", undefined]) {
    // 準備
    const element = await placeTable();
    const { totalRows: _total, ...spec } = appSpec();
    // 実行・検証
    await expectInvalidSpec({
      element,
      spec: totalRows === undefined ? spec : { ...spec, totalRows },
      name: "totalRows",
    });
    // 実行・検証: 5 を代入し直すと表を描く
    await assign({ element, spec: { totalRows: 5 } });
    expect(element.querySelector(".mdmark-notice")).toBeNull();
    expect(pagedKeys(element)).toEqual(["R1", "R2"]);
  }
  // 実行・検証: rowProcessing を省いた表は totalRows を参照しない
  const plain = await placeTable();
  await assign({
    element: plain,
    spec: { ...appSpec(), rowProcessing: undefined, totalRows: -1 },
  });
  expect(plain.querySelector(".mdmark-notice")).toBeNull();
  expect(pagedKeys(plain)).toEqual(["R1", "R2"]);
});

// アプリが行を処理する表の列の定義に要る指定が無いか、値を読み込めなければ、誤りの通知ブロックを配置する（異常系（アプリが行を処理する表の指定の不足））
test("test_error_when_app_spec_incomplete", async () => {
  // 準備
  const withState = (
    state: Record<string, unknown>,
  ): Array<Record<string, unknown>> => {
    const [title, , ...rest] = appColumns();
    return [
      { ...defined(title) },
      { key: "state", title: "状態", ...state },
      ...rest.map((column) => ({ ...column })),
    ];
  };
  const [first] = appRows("R1");
  const arrayOwner = [
    {
      ...defined(first),
      values: { ...first?.values, owner: ["佐藤", "鈴木"] },
    },
  ];
  const selectWithoutOptions = {
    columns: withState({ filter: { type: "select" } }),
  };
  const invalid: Array<{ extra: Record<string, unknown>; name: string }> = [
    { extra: selectWithoutOptions, name: "columns[1].filter.options" },
    {
      extra: { columns: withState({ multiValue: true, filter: {} }) },
      name: "columns[1].filter.options",
    },
    { extra: { rows: arrayOwner }, name: "columns[2].multiValue" },
    { extra: { rowProcessing: "server" }, name: "rowProcessing" },
    {
      extra: { columns: withState({ multiValue: "true" }) },
      name: "columns[1].multiValue",
    },
  ];
  for (const { extra, name } of invalid) {
    // 実行・検証
    await expectInvalidSpec({
      element: await placeTable(),
      spec: { ...appSpec(), ...extra },
      name,
    });
  }
  // 実行・検証: rowProcessing を省いた表は、同じ指定でも描く
  for (const extra of [selectWithoutOptions, { rows: arrayOwner }]) {
    const plain = await placeTable();
    await assign({
      element: plain,
      spec: { ...appSpec(), ...extra, rowProcessing: undefined },
    });
    expect(plain.querySelector(".mdmark-notice")).toBeNull();
    expect(plain.querySelector("table")).not.toBeNull();
  }
});

// アプリが行を処理する表へ代入した state.page が全ページ数を超えたら、最後のページに合わせて状態を 1 回送信する（正常系（アプリが行を処理する表で、全ページ数を超えるページを戻す））
test("test_normal_when_app_page_restored_beyond_last", async () => {
  // 準備
  const first = await placePagedTable();
  const second = await placePagedTable();
  const firstStates = recordStates(first);
  const secondStates = recordStates(second);
  const notices: Element[] = [];
  const observer = new MutationObserver((records) => {
    for (const node of records.flatMap((record) => [...record.addedNodes])) {
      if (node instanceof Element) {
        notices.push(...node.querySelectorAll(".mdmark-notice"));
      }
    }
  });
  for (const element of [first, second]) {
    observer.observe(element, { childList: true, subtree: true });
  }
  // 実行
  await assign({
    element: first,
    spec: { ...appSpec(), state: { page: 9 }, rows: [] },
  });
  await assign({
    element: second,
    spec: { ...appSpec(), state: { page: 3 }, rows: appRows("R5") },
  });
  // 検証
  expect(pagerText(first).page).toBe("3 / 3");
  expect(firstStates.map((state) => state.page)).toEqual([3]);
  expect(pagedKeys(second)).toEqual(["R5"]);
  expect(pagerText(second).page).toBe("3 / 3");
  expect(secondStates).toEqual([]);
  expect(notices).toEqual([]);
  // 実行・検証: 1 つ目の表へ 3 ページ目の行を代入し直す
  await assign({ element: first, spec: { rows: appRows("R5") } });
  expect(pagedKeys(first)).toEqual(["R5"]);
  expect(pagerText(first)).toEqual({ range: "5 件中 5〜5 件", page: "3 / 3" });
  expect(firstStates).toHaveLength(1);
  observer.disconnect();
});

// 印刷の前に表を測り、紙の幅に収まらない表を「列名: 値」の段の並びにする（正常系（列の多い表を印刷する））
test("test_normal_when_many_columns_table_printed", async () => {
  await withPrintPage(async () => {
    // 準備
    const element = await placeTable();
    element.style.width = "";
    const numbers = Array.from({ length: 24 }, (...[, index]) => index + 1);
    await assign({
      element,
      spec: {
        columns: numbers.map((no) => ({
          key: `c${String(no)}`,
          title: `列${String(no)}`,
        })),
        rows: [1, 2, 3].map((row) => ({
          key: `R${String(row)}`,
          values: Object.fromEntries(
            numbers.map((no) => [`c${String(no)}`, `v${String(no)}`]),
          ),
        })),
      },
    });
    const table = defined(tablesIn(element)[0]);
    const widths = () =>
      [...table.querySelectorAll("th")].map((head) => head.offsetWidth);
    await vi.waitFor(() => {
      expect(table.hasAttribute("data-auto-width")).toBe(true);
    });
    const before = widths();
    // 実行
    window.dispatchEvent(new Event("beforeprint"));
    await showPaper(718);
    // 検証
    await expectFits([table]);
    expectStacked(table);
    for (const row of dataRows(table)) {
      expect([...row.cells].map(labelOf)).toEqual(
        numbers.map((no) => `"列${String(no)}"`),
      );
    }
    // 実行
    await showScreen(1280);
    window.dispatchEvent(new Event("afterprint"));
    // 検証
    await vi.waitFor(() => {
      expect(widths()).toEqual(before);
    });
  });
});

// 1 列目を広げた後に画面の幅を変えて戻しても、ほかの列の幅を変えない（正常系（見える幅を戻した後もほかの列の幅を保つ））
test("test_normal_when_resized_table_width_restored", async () => {
  await withPrintPage(async () => {
    // 準備
    const spec = {
      columns: ["a", "b", "c"].map((key) => ({ key, title: `列 ${key}` })),
      rows: [1, 2, 3].map((no) => ({
        key: `R${String(no)}`,
        values: { a: "短い", b: "値", c: String(no) },
      })),
      features: features({ resize: {} }),
    };
    /** 画面の幅に合わせて変わる要素に、列の幅を決め終えた表を描く */
    const placeResizable = async () => {
      const element: TableElement & { state?: MdmarkTableState } =
        await placeTable();
      element.style.width = "";
      await assign({ element, spec });
      const table = defined(tablesIn(element)[0]);
      await vi.waitFor(() => {
        expect(table.hasAttribute("data-auto-width")).toBe(true);
      });
      await nextFrames();
      return element;
    };
    const widthsOf = (element: Element) =>
      heads(element).map((head) => head.offsetWidth);
    const gripOf = (element: Element) =>
      find({
        type: HTMLElement,
        root: headOf({ element, key: "a" }),
        selector: ":scope > .mdmark-col-resize",
      });
    const expectWidths = ({
      element,
      expected,
      label,
    }: {
      element: Element;
      expected: number[];
      label: string;
    }): void => {
      widthsOf(element).forEach((...[width, index]) => {
        expect(
          Math.abs(width - defined(expected[index])),
          `${label} ${String(index + 1)} 列目`,
        ).toBeLessThanOrEqual(1);
      });
    };
    /** 画面の幅を狭めて戻す */
    const narrowAndRestore = async (by: number): Promise<void> => {
      await page.viewport(1280 - by, 800);
      await nextFrames();
      await page.viewport(1280, 800);
      await nextFrames();
    };
    const first = await placeResizable();
    const drawn = widthsOf(first);
    const table = defined(tablesIn(first)[0]);
    const scroller = defined(table.parentElement ?? undefined);
    // 実行: ピン止めのボタンを含む幅の合計が、見える幅を 10px 超える量だけ広げる
    dragResizeHandle({
      handle: gripOf(first),
      dx: scroller.clientWidth - table.offsetWidth + 10,
    });
    await nextFrames();
    const dragged = widthsOf(first);
    expect(dragged[0]).toBeGreaterThan(defined(drawn[0]) + 100);
    // 実行・検証: 画面の幅を狭めて戻す
    for (const by of [1, 300]) {
      await narrowAndRestore(by);
      expectWidths({
        element: first,
        expected: dragged,
        label: `${String(by)}px 狭めて戻した後`,
      });
    }
    // 実行・検証: 状態を代入した要素
    const second = await placeResizable();
    second.state = defined(first.state);
    await nextFrames();
    await narrowAndRestore(1);
    expectWidths({
      element: second,
      expected: dragged,
      label: "状態を代入した要素",
    });
    // 実行・検証: つまみをダブルクリックする
    gripOf(first).dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true, cancelable: true }),
    );
    await nextFrames();
    expectWidths({
      element: first,
      expected: drawn,
      label: "幅の指定を解除した後",
    });
  });
});

/** 多数の表を並べた画面で、代入してから全ての表の列の幅を決定するまでの時間の上限（ミリ秒） */
const MANY_TABLES_COLUMN_WIDTH_MS = 1500;
/** 多数の表を並べた画面の表の数 */
const MANY_TABLE_COUNT = 16;
/** 計算の回数を比べる、表の少ない画面の表の数 */
const FEW_TABLE_COUNT = 8;
/** 多数の表を並べた画面の、1 つの表の行の数 */
const MANY_TABLE_ROWS = 9;
/** 多数の表を並べた画面の表の幅（px） */
const MANY_TABLE_WIDTH = 1200;
/** 種類の列の値 */
const KINDS = ["数値", "文字列", "真偽値"];

/** 多数の表を並べた画面の 4 列の定義（`options` は、種類の列の絞り込みの候補を指定する） */
const manyColumns = (options?: string[]): MdmarkTableColumn[] => [
  { key: "name", title: "名前", pinned: true },
  {
    key: "kind",
    title: "種類",
    filter: { type: "select", ...(options ? { options } : {}) },
  },
  { key: "value", title: "値" },
  { key: "note", title: "説明" },
];

/** `table` 番目の表の 9 行のデータ。行のキーを保ち、`revision` ごとに値を変える */
const manyRows = ({
  table,
  revision,
}: {
  table: number;
  revision: number;
}): MdmarkTableRow[] =>
  Array.from({ length: MANY_TABLE_ROWS }, (...[, index]) => ({
    key: `R${String(index)}`,
    values: {
      name: `設定の名前 ${String(table)}-${String(index)}`,
      kind: defined(KINDS[(index + revision) % KINDS.length]),
      value: String((index + 1) * (revision + 7)),
      note: "設定の意味を説明する文字を並べる。".repeat(
        1 + ((index + revision) % 4),
      ),
    },
  }));

/** 見出しと幅 1200px の `<mdmark-table>` を交互に、指定した数だけ配置する */
const placeMany = async (count: number): Promise<PagedElement[]> => {
  await loadBuilt();
  const container = document.createElement("div");
  const elements = Array.from({ length: count }, (...[, index]) => {
    const heading = document.createElement("h2");
    heading.textContent = `表 ${String(index)}`;
    const element = checked({
      value: document.createElement("mdmark-table"),
      is: isPagedElement,
    });
    element.style.display = "block";
    element.style.width = `${String(MANY_TABLE_WIDTH)}px`;
    container.append(heading, element);
    return element;
  });
  document.body.append(container);
  placed.push(container);
  await nextFrames();
  return elements;
};

/** 配置した要素を全て取り除く */
const clearPlaced = (): void => {
  for (const element of placed.splice(0)) {
    element.remove();
  }
};

/** 全ての表の列の幅が決まるまで待つ */
const waitForWidths = (elements: Element[]): Promise<void> =>
  vi.waitFor(
    () => {
      for (const element of elements) {
        expect(element.querySelector("table[data-auto-width]")).not.toBeNull();
      }
    },
    { timeout: 30_000, interval: 5 },
  );

/** ページが実行したレイアウトの計算とスタイルの計算の回数の累計 */
const renderingCounts = async (): Promise<{
  layouts: number;
  styles: number;
}> => {
  await cdp().send("Performance.enable");
  const { metrics } = await cdp().send("Performance.getMetrics");
  const countOf = (target: string): number =>
    defined(metrics.find(({ name }) => name === target)).value;
  return {
    layouts: countOf("LayoutCount"),
    styles: countOf("RecalcStyleCount"),
  };
};

/** `run` で代入する前から、全ての表を描き終えた 2 フレーム後までに増えた計算の回数と、列の幅が決まるまでの時間（ミリ秒） */
const measureDraw = async ({
  elements,
  run,
}: {
  elements: Element[];
  run: () => void;
}): Promise<{ layouts: number; styles: number; elapsed: number }> => {
  await nextFrames();
  const before = await renderingCounts();
  const start = performance.now();
  run();
  // 描き直しでは、代入した時点で前の表が残っているため、描く処理が終わるまで待つ
  await new Promise((resolve) => setTimeout(resolve, 0));
  await waitForWidths(elements);
  const elapsed = performance.now() - start;
  await nextFrames();
  const after = await renderingCounts();
  return {
    layouts: after.layouts - before.layouts,
    styles: after.styles - before.styles,
    elapsed,
  };
};

/** 表の数を増やしても、計算の回数が表の数だけは増えないことを確認する */
const expectNotProportional = ({
  many,
  few,
  label,
}: {
  many: { layouts: number; styles: number };
  few: { layouts: number; styles: number };
  label: string;
}): void => {
  const added = MANY_TABLE_COUNT - FEW_TABLE_COUNT;
  expect(many.layouts - few.layouts, `${label}のレイアウトの計算`).toBeLessThan(
    added,
  );
  expect(many.styles - few.styles, `${label}のスタイルの計算`).toBeLessThan(
    added,
  );
};

/** 見出しのセルの幅・ピン止めのボタンの表示・見出し行を留める CSS 変数の値 */
const layoutOf = (element: Element) => {
  const table = defined(tablesIn(element)[0]);
  return {
    widths: heads(element).map((head) => head.offsetWidth),
    pins: heads(element).map(
      (head) =>
        head.querySelector<HTMLElement>("button.mdmark-pin")?.hidden ?? null,
    ),
    sticky: ["--mdmark-sticky-head-start", "--mdmark-sticky-head-max"].map(
      (name) => Number.parseFloat(table.style.getPropertyValue(name)),
    ),
  };
};

/** 2 つの描いた結果が同じことを確認する（CSS 変数は、ページの中の位置で変わる小数の誤差を除いて比べる） */
const expectSameLayout = ({
  actual,
  expected,
  label,
}: {
  actual: ReturnType<typeof layoutOf>;
  expected: ReturnType<typeof layoutOf>;
  label: string;
}): void => {
  expect(actual.widths, `${label}の幅`).toEqual(expected.widths);
  expect(actual.pins, `${label}のピン止めのボタン`).toEqual(expected.pins);
  expected.sticky.forEach((...[value, index]) => {
    expect(
      Math.abs(defined(actual.sticky[index]) - value),
      `${label}の見出し行を留める値`,
    ).toBeLessThanOrEqual(0.1);
  });
};

/** 本文のセルの文字（行ごと） */
const cellTexts = (element: Element): string[][] =>
  bodyRows(element).map((row) =>
    [...row.cells].map((cell) => cell.textContent.trim()),
  );

/** 行のデータの値（行ごと。列の定義の順） */
const rowTexts = (list: MdmarkTableRow[]): string[][] =>
  list.map((row) =>
    manyColumns().map((column) => String(row.values[column.key])),
  );

// 多数の表を並べても、計算を表の数だけ繰り返さず、1 つのみの場合と同じに描く（正常系（多数の表を並べた画面を描く））
test("test_normal_when_many_elements_rendered", async () => {
  await withPrintPage(async () => {
    // 準備
    const manyFeatures: MdmarkTableFeatures = {
      resize: {},
      columns: {},
      count: {},
    };
    /** `tables` 番目の表を並べ、初回の描画・描き直し・行の置き換えを実行し、操作ごとの回数と描いた結果を返却する */
    const drawMany = async (tables: number[]) => {
      const elements = await placeMany(tables.length);
      const states = elements.map(recordStates);
      const assignRows = (revision: number): void => {
        elements.forEach((...[element, index]) => {
          element.rows = manyRows({ table: defined(tables[index]), revision });
        });
      };
      const assignColumns = (options?: string[]): void => {
        for (const element of elements) {
          element.columns = manyColumns(options);
        }
      };
      /** 操作を計測し、描いた結果と、操作の前と同じ `table` の要素が残ったかを返却する */
      const measure = async (run: () => void) => {
        const before = elements.map((element) => tablesIn(element)[0]);
        const counts = await measureDraw({ elements, run });
        return {
          counts,
          texts: elements.map(cellTexts),
          layouts: elements.map(layoutOf),
          kept: elements.map(
            (...[element, index]) => tablesIn(element)[0] === before[index],
          ),
        };
      };
      const draw = await measure(() => {
        assignColumns();
        for (const element of elements) {
          element.features = manyFeatures;
        }
        assignRows(0);
      });
      const redraw = await measure(() => {
        assignColumns();
        assignRows(1);
      });
      const replace = await measure(() => {
        assignRows(2);
      });
      // 行の処理をアプリに変えて描き、行のみを置き換える
      for (const element of elements) {
        Object.assign(element, {
          rowProcessing: "app",
          totalRows: MANY_TABLE_ROWS,
        });
      }
      assignColumns(KINDS);
      assignRows(0);
      await settle();
      await waitForWidths(elements);
      const appReplace = await measure(() => {
        assignRows(1);
      });
      clearPlaced();
      return { draw, redraw, replace, appReplace, states: states.flat() };
    };
    const indexes = (count: number): number[] =>
      Array.from({ length: count }, (...[, index]) => index);
    // 実行
    const few = await drawMany(indexes(FEW_TABLE_COUNT));
    const many = await drawMany(indexes(MANY_TABLE_COUNT));
    // 検証: 時間
    expect(many.draw.counts.elapsed).toBeLessThanOrEqual(
      MANY_TABLES_COLUMN_WIDTH_MS,
    );
    expect(many.states).toEqual([]);
    // 検証: 回数と、代入し直した 9 行と、表を作り直したか
    const operations = [
      { label: "初回の描画", key: "draw", revision: 0, kept: false },
      { label: "描き直し", key: "redraw", revision: 1, kept: false },
      { label: "行の置き換え", key: "replace", revision: 2, kept: true },
      {
        label: "アプリが行を処理する表の行の置き換え",
        key: "appReplace",
        revision: 1,
        kept: true,
      },
    ] as const;
    for (const { label, key, revision, kept } of operations) {
      expectNotProportional({
        many: many[key].counts,
        few: few[key].counts,
        label,
      });
      expect(many[key].texts, label).toEqual(
        indexes(MANY_TABLE_COUNT).map((table) =>
          rowTexts(manyRows({ table, revision })),
        ),
      );
      expect(many[key].kept, label).toEqual(
        indexes(MANY_TABLE_COUNT).map(() => kept),
      );
    }
    // 検証: 表ごとの描いた結果は、同じ値の表を 1 つのみ持つページと同じ
    for (const table of indexes(MANY_TABLE_COUNT)) {
      const single = await drawMany([table]);
      for (const { label, key } of operations) {
        expectSameLayout({
          actual: defined(many[key].layouts[table]),
          expected: defined(single[key].layouts[0]),
          label: `${label}の ${String(table + 1)} 個目の表`,
        });
      }
    }
  });
});

/** 多数の表へ代入する、全ての項目を持つ状態 */
const manyState = (): MdmarkTableState => ({
  sort: { key: "value", direction: "desc" },
  filters: { kind: ["数値"] },
  hidden: ["note"],
  pinned: ["name", "kind"],
  widths: { name: 20 },
});

// 多数の表の状態を戻しても、計算を表の数だけ繰り返さず、1 つのみの場合と同じ状態にする（正常系（多数の表の状態をまとめて戻す））
test("test_normal_when_many_element_states_restored", async () => {
  await withPrintPage(async () => {
    // 準備
    /** 状態と、見出しのセルの幅 */
    const resultOf = (element: PagedElement) => ({
      state: element.state,
      widths: heads(element).map((head) => head.offsetWidth),
    });
    /** `tables` 番目の表を並べ、状態を代入した描画・描き直し・行の置き換えを実行する */
    const restoreMany = async (tables: number[]) => {
      const elements = await placeMany(tables.length);
      const states = elements.map(recordStates);
      const assignRows = (revision: number): void => {
        elements.forEach((...[element, index]) => {
          element.rows = manyRows({ table: defined(tables[index]), revision });
        });
      };
      const draw = await measureDraw({
        elements,
        run: () => {
          for (const element of elements) {
            element.columns = manyColumns();
            element.features = { resize: {}, columns: {}, count: {} };
            element.state = manyState();
          }
          assignRows(0);
        },
      });
      const drawn = elements.map(resultOf);
      const redraw = await measureDraw({
        elements,
        run: () => {
          for (const element of elements) {
            element.columns = manyColumns();
          }
          assignRows(1);
        },
      });
      const redrawn = elements.map(resultOf);
      const replace = await measureDraw({
        elements,
        run: () => {
          assignRows(2);
        },
      });
      const replaced = elements.map(resultOf);
      clearPlaced();
      return {
        draw,
        redraw,
        replace,
        drawn,
        redrawn,
        replaced,
        states: states.flat(),
      };
    };
    const indexes = (count: number): number[] =>
      Array.from({ length: count }, (...[, index]) => index);
    // 実行
    const few = await restoreMany(indexes(FEW_TABLE_COUNT));
    const many = await restoreMany(indexes(MANY_TABLE_COUNT));
    // 検証: 回数
    expectNotProportional({
      many: many.draw,
      few: few.draw,
      label: "状態を代入した描画",
    });
    expectNotProportional({
      many: many.redraw,
      few: few.redraw,
      label: "描き直し",
    });
    expectNotProportional({
      many: many.replace,
      few: few.replace,
      label: "行の置き換え",
    });
    expect(many.states).toEqual([]);
    // 検証: 代入した状態を戻し、同じ値の表を 1 つのみ持つページと同じ結果にする
    for (const { state } of [
      ...many.drawn,
      ...many.redrawn,
      ...many.replaced,
    ]) {
      expect(state).toMatchObject({
        sort: { key: "value", direction: "desc" },
        filters: { kind: ["数値"] },
        hidden: ["note"],
        pinned: ["name", "kind"],
      });
      // 幅は px で入れるため、em に換算した値には端数が残る
      expect(state?.widths?.["name"]).toBeCloseTo(20, 1);
    }
    for (const table of indexes(MANY_TABLE_COUNT)) {
      const single = await restoreMany([table]);
      const label = `${String(table + 1)} 個目の表`;
      expect(many.drawn[table], label).toEqual(single.drawn[0]);
      expect(many.redrawn[table], label).toEqual(single.redrawn[0]);
      expect(many.replaced[table], label).toEqual(single.replaced[0]);
    }
  });
});

/** 描く処理とその間の代入による描き直しを終えるまで待つ */
const settleDraws = async (): Promise<void> => {
  for (let turn = 0; turn < 2; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

/** 更新日の見出しを押す */
const pressUpdatedSort = (element: Element): void => {
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
};

/** 正常系の 5 行を、更新日の降順に並べたキー */
const KEYS_BY_UPDATED = ["R2", "R5", "R1", "R3", "R4"];

// まとめて描く間にほかの要素を取り除く・代入し直しても、残りの要素を描き終える（正常系（描く途中でほかの表を変える））
test("test_normal_when_other_elements_changed_while_rendering", async () => {
  // 準備
  const [a, b, c, d] = itemsOf({
    list: [
      await placeTable(),
      await placeTable(),
      await placeTable(),
      await placeTable(),
    ],
    count: 4,
  });
  const parent = defined(b.parentElement ?? undefined);
  const clicks = [a, b, c, d].map((element) => {
    const keys: string[] = [];
    element.addEventListener("mdmark-row-click", (event) => {
      keys.push(event.detail.key);
    });
    return keys;
  });
  const renderedKeys: string[] = [];
  let changed = false;
  const reassigned = [
    {
      key: "N1",
      values: {
        title: "新しい行",
        state: "完了",
        owner: "田中",
        updated: "2026-11-30",
      },
    },
  ];
  // 実行
  a.columns = columns({
    state: {
      render: ({ value }) => {
        if (!changed) {
          changed = true;
          b.remove();
          c.rows = reassigned;
        }
        return String(value);
      },
    },
  });
  b.columns = columns();
  c.columns = columns({
    owner: {
      render: ({ value, row }) => {
        renderedKeys.push(row.key);
        return String(value);
      },
    },
  });
  d.columns = columns();
  for (const element of [a, b, c, d]) {
    element.features = features();
    element.rows = rows();
  }
  await settleDraws();
  // 検証
  expect(changed).toBe(true);
  expect(shownKeys(a)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
  expect(shownKeys(d)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
  expect(shownKeys(c)).toEqual(["N1"]);
  expect([...new Set(renderedKeys)]).toEqual(["N1"]);
  expect(b.querySelector("table")).toBeNull();
  // 実行: 取り除いた要素をページへ戻し、行を押す
  parent.prepend(b);
  await settleDraws();
  cellOf({ element: b, rowKey: "R3", columnKey: "owner" }).click();
  // 検証
  expect(shownKeys(b)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
  expect(clicks).toEqual([[], ["R3"], [], []]);
});

// 一部の要素を描く処理が例外を投げても、ほかの要素を描き終え、例外を通知する（異常系（一部の表の描画が失敗する））
test.each([
  { name: "rows のみ", isRedrawn: false },
  { name: "columns と rows", isRedrawn: true },
])("test_error_when_some_elements_fail", async ({ isRedrawn }) => {
  // 準備
  const elements = itemsOf({
    list: [
      await placeTable(),
      await placeTable(),
      await placeTable(),
      await placeTable(),
    ],
    count: 4,
  });
  const [first, second, third, fourth] = elements;
  for (const element of elements) {
    element.columns = columns();
    element.rows = rows();
    element.features = features();
  }
  await settleDraws();
  for (const element of elements) {
    expect(shownKeys(element)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
  }
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent): void => {
    // ブラウザが送信する ResizeObserver の知らせは、投げた値を持たない
    if (event.error instanceof Error) {
      errors.push(event.error);
    }
    event.preventDefault();
  };
  /** 1 行目の担当を `ownerOf` の値にした 5 行 */
  const rowsWithOwner = (ownerOf: () => string): MdmarkTableRow[] =>
    rows().map((row) =>
      row.key === "R1"
        ? {
            ...row,
            values: Object.defineProperty({ ...row.values }, "owner", {
              get: ownerOf,
              enumerable: true,
            }),
          }
        : row,
    );
  const checkError = new Error("指定の確認での失敗");
  const drawError = new Error("表を描く処理での失敗");
  let reads = 0;
  window.addEventListener("error", onError);
  try {
    // 実行
    for (const element of isRedrawn ? elements : []) {
      element.columns = columns();
    }
    first.rows = rowsWithOwner(() => "田中");
    second.rows = rowsWithOwner(() => {
      throw checkError;
    });
    third.rows = rowsWithOwner(() => "田中");
    fourth.rows = rowsWithOwner(() => {
      reads += 1;
      if (reads > 1) {
        throw drawError;
      }
      return "佐藤";
    });
    await settleDraws();
  } finally {
    window.removeEventListener("error", onError);
  }
  // 検証: 失敗していない要素
  for (const element of [first, third]) {
    expect(shownKeys(element)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
    expect(
      cellOf({ element, rowKey: "R1", columnKey: "owner" }).textContent.trim(),
    ).toBe("田中");
    pressUpdatedSort(element);
    expect(shownKeys(element)).toEqual(KEYS_BY_UPDATED);
  }
  // 検証: 失敗した要素
  expect([second, fourth].map((element) => element.childElementCount)).toEqual([
    0, 0,
  ]);
  expect(errors).toHaveLength(2);
  expect(errors).toEqual(expect.arrayContaining([checkError, drawError]));
  // 実行・検証: 正しい行を代入し直す
  second.rows = rows();
  fourth.rows = rows();
  await settleDraws();
  for (const element of [second, fourth]) {
    expect(shownKeys(element)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
    pressUpdatedSort(element);
    expect(shownKeys(element)).toEqual(KEYS_BY_UPDATED);
  }
});

/** 見出しの文字・並べ替えと絞り込みとピン止めのボタン・列の幅のつまみのうち、スクロールする要素の中に見えている範囲の矩形 */
const visibleHeadParts = (
  scroller: Element,
): Array<{ name: string; rect: DOMRect }> => {
  const view = scroller.getBoundingClientRect();
  return [
    ...scroller.querySelectorAll<HTMLElement>(
      "thead :is(.mdmark-th-label, .mdmark-sort, .mdmark-filter, .mdmark-pin, .mdmark-col-resize)",
    ),
  ].flatMap((part) => {
    const rect = part.getBoundingClientRect();
    const left = Math.max(rect.left, view.left);
    const right = Math.min(rect.right, view.right);
    return right > left && rect.height > 0
      ? [
          {
            name: `${part.closest("th")?.textContent ?? ""} ${part.className}`,
            rect: new DOMRect(left, rect.top, right - left, rect.height),
          },
        ]
      : [];
  });
};

// 要素の幅からはみ出す表は、表の右に取った場所に表のメニューのボタンを配置し、横のスクロールの位置によらず見出しに重ねない（正常系（横にはみ出す表のメニューのボタンを見出しに重ねない））
test("test_normal_when_table_menu_clear_of_heads", async () => {
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(390, 800);
  try {
    // 準備
    const element = await placeTable();
    element.style.width = "100%";
    const keys = Array.from(
      { length: 8 },
      (...[, index]) => `c${String(index + 1)}`,
    );
    const wideRows = (): MdmarkTableRow[] =>
      Array.from({ length: 5 }, (...[, row]) => ({
        key: `R${String(row + 1)}`,
        values: Object.fromEntries(
          keys.map((key) => [key, `値 ${String(row + 1)}`]),
        ),
      }));
    // 実行
    await assign({
      element,
      spec: {
        columns: keys.map((...[key, index]) => ({
          key,
          title: `列 ${String(index + 1)}`,
          ...([2, 6].includes(index) ? { filter: { type: "select" } } : {}),
        })),
        rows: wideRows(),
        features: { count: {}, columns: {}, pin: {}, resize: {} },
        pageSize: 2,
      },
    });
    await nextFrames();
    const partOf = (selector: string): HTMLElement =>
      find({ type: HTMLElement, root: element, selector });
    const button = () => partOf("button.mdmark-table-menu");
    const scroller = () => partOf(".mdmark-table-scroll");
    expect(scroller().scrollWidth).toBeGreaterThan(scroller().clientWidth);
    /** 左端から右端まで 10px ずつ横にスクロールし、ボタンが動かず、見出しに重ならないことを確認する */
    const expectClear = (): void => {
      const placed = button().getBoundingClientRect();
      const pager = pagerOf(element).getBoundingClientRect();
      const end = scroller().scrollWidth - scroller().clientWidth;
      for (let left = 0; left < end + 10; left += 10) {
        scroller().scrollLeft = Math.min(left, end);
        const rect = button().getBoundingClientRect();
        expect(rect).toEqual(placed);
        expect(pagerOf(element).getBoundingClientRect()).toEqual(pager);
        for (const part of visibleHeadParts(scroller()))
          expect(
            overlaps({ a: rect, b: part.rect }),
            `${String(left)}px ${part.name}`,
          ).toBe(false);
      }
      scroller().scrollLeft = 0;
    };
    // 検証: どのスクロールの位置でも重ならない
    expectClear();
    // 検証: 表・ボタン・ページの操作が要素の中にあり、ページは横にはみ出さない
    const outer = element.getBoundingClientRect();
    for (const inner of [scroller(), button(), pagerOf(element)]) {
      const rect = inner.getBoundingClientRect();
      expect(rect.left, inner.className).toBeGreaterThanOrEqual(outer.left - 1);
      expect(rect.right, inner.className).toBeLessThanOrEqual(outer.right + 1);
      expect(rect.top, inner.className).toBeGreaterThanOrEqual(outer.top - 1);
      expect(rect.bottom, inner.className).toBeLessThanOrEqual(
        outer.bottom + 1,
      );
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      document.documentElement.clientWidth,
    );
    // 実行: 同じ列の幅になる行のデータを指定し直す
    const before = {
      button: button().getBoundingClientRect(),
      widths: heads(element).map((head) => head.offsetWidth),
    };
    await assign({ element, spec: { rows: wideRows() } });
    await nextFrames();
    // 検証
    expect(button().getBoundingClientRect()).toEqual(before.button);
    expect(heads(element).map((head) => head.offsetWidth)).toEqual(
      before.widths,
    );
    expectClear();
  } finally {
    await page.viewport(original.width, original.height);
  }
});

/** `details` の中に 7 列の表を描き、閉じていれば開いて、開いた後の 5 フレームとスクロールの後の、表の上端から見出し行・表のメニューのボタンの上端までの距離を測る */
const measureInDetails = async ({
  open,
  rowCount,
}: {
  open: boolean;
  rowCount: number;
}): Promise<Array<{ head: number; menu: number }>> => {
  window.scrollTo(0, 0);
  const element = await placeTable();
  element.style.width = "500px";
  const container = defined(element.parentElement);
  const details = document.createElement("details");
  details.open = open;
  const tall = document.createElement("div");
  tall.style.height = "2000px";
  container.prepend(details);
  details.append(document.createElement("summary"), element);
  container.append(tall);
  const keys = Array.from(
    { length: 7 },
    (...[, index]) => `c${String(index + 1)}`,
  );
  await assign({
    element,
    spec: {
      columns: keys.map((key) => ({ key, title: `列 ${key}` })),
      rows: Array.from({ length: rowCount }, (...[, row]) => ({
        key: `R${String(row + 1)}`,
        values: Object.fromEntries(keys.map((key) => [key, "値"])),
      })),
      features: { count: {}, columns: {} },
    },
  });
  /** 次の描画を終えるまで待ってから距離を測る */
  const measure = async (): Promise<{ head: number; menu: number }> => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => {
        setTimeout(resolve, 0);
      }),
    );
    const topOf = (selector: string): number =>
      find({
        type: HTMLElement,
        root: element,
        selector,
      }).getBoundingClientRect().top;
    const top = topOf(".mdmark-table-scroll");
    return {
      head: topOf("thead th") - top,
      menu: topOf("button.mdmark-table-menu") - top,
    };
  };
  // 閉じている間にレイアウトを計算させる
  for (let frame = 0; frame < 3; frame += 1) {
    await measure();
  }
  details.open = true;
  const measured: Array<{ head: number; menu: number }> = [];
  for (let frame = 0; frame < 5; frame += 1) {
    measured.push(await measure());
  }
  window.scrollBy(0, 140);
  for (let frame = 0; frame < 4; frame += 1) {
    await measure();
  }
  measured.push(await measure());
  window.scrollTo(0, 0);
  container.remove();
  return measured;
};

// 閉じた details の中に描いた表を開くと、最初の描画から、見出し行と表のメニューのボタンを、開いた details の中に描いた表と同じ位置に描く（正常系（閉じた折り畳みの中の表を開く））
test("test_normal_when_closed_table_opened", async () => {
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(1280, 800);
  try {
    for (const rowCount of [3, 42]) {
      // 準備: 開いた details の中に描いた比較用の表
      const expected = await measureInDetails({ open: true, rowCount });
      // 実行
      const actual = await measureInDetails({ open: false, rowCount });
      // 検証: 開いた後の 5 フレームと、スクロールの後
      for (const [index, distance] of actual.entries()) {
        const reference = defined(expected[index]);
        for (const part of ["head", "menu"] as const) {
          expect(
            Math.abs(distance[part] - reference[part]),
            `${String(rowCount)} 行・${String(index + 1)} 回目・${part}: ${String(distance[part])}px（比較用 ${String(reference[part])}px）`,
          ).toBeLessThanOrEqual(1);
        }
      }
    }
  } finally {
    await page.viewport(original.width, original.height);
  }
});

/** 行を押せない表にする機能 */
const unpressable = (extra: MdmarkTableFeatures = {}): MdmarkTableFeatures =>
  features({ rowpress: { enabled: false }, ...extra });

/** `tabindex="0"` の本文の行とセル */
const focusTargets = (element: Element): Element[] => [
  ...element.querySelectorAll('tbody :is(tr, td, th)[tabindex="0"]'),
];

/** `<mdmark-table>` の前か後ろに、押せるボタンを配置する */
const placeButton = ({
  element,
  place,
}: {
  element: Element;
  place: "before" | "after";
}): HTMLButtonElement => {
  const button = document.createElement("button");
  button.textContent = "表の外";
  element[place](button);
  return button;
};

// features.rowpress の enabled を false にすると、押せる見た目とフォーカスが無く、行の押下を送信しない表を描き、除くと押せる表に戻す（正常系（行を押せない表を描く））
test("test_normal_when_rows_not_pressable", async () => {
  // 準備
  const specs = [unpressable(), features({ rowpress: {} }), features()];
  const tables: Array<{ element: TableElement; clicks: string[] }> = [];
  for (const spec of specs) {
    const element = await placeTable();
    const clicks: string[] = [];
    element.addEventListener("mdmark-row-click", (event) => {
      clicks.push(event.detail.key);
    });
    // 実行
    await assign({
      element,
      spec: { columns: columns(), rows: shortRows(), features: spec },
    });
    tables.push({ element, clicks });
  }
  const first = defined(tables[0]);
  const { element } = first;
  // 検証: 行とセルは、押せる行の class・フォーカス・役割を持たない
  expect(
    element.querySelectorAll(
      "tbody :is([tabindex], [aria-readonly], .mdmark-row-pressable)",
    ),
  ).toHaveLength(0);
  expect(
    find({
      type: HTMLTableElement,
      root: element,
      selector: "table",
    }).hasAttribute("role"),
  ).toBe(false);
  // 実行・検証: ポインターを乗せて押しても、外観が変わらず、送信しない
  const cell = cellOf({ element, rowKey: "R3", columnKey: "owner" });
  const background = () => getComputedStyle(cell).backgroundColor;
  const idle = background();
  await userEvent.hover(cell);
  await nextFrames();
  expect(cell.matches(":hover")).toBe(true);
  expect(background()).toBe(idle);
  expect(getComputedStyle(cell).cursor).not.toBe("pointer");
  await userEvent.click(cell);
  expect(first.clicks).toEqual([]);
  // 実行・検証: 並べ替えとテーブル設定は使用できる
  find({
    type: HTMLButtonElement,
    root: headOf({ element, key: "updated" }),
    selector: ".mdmark-sort",
  }).click();
  expect(shownKeys(element)).toEqual(["R2", "R5", "R1", "R3", "R4"]);
  openSettings(element)({
    column: 3,
    selector: ".mdmark-table-settings-eye",
  }).click();
  expect(shownColumnKeys(element)).toEqual(["title", "state", "owner"]);
  // 検証: rowpress を {} にした表と省いた表は、行を押せる
  for (const { element: pressable, clicks } of tables.slice(1)) {
    expect(focusTargets(pressable)).toEqual([bodyRows(pressable)[0]]);
    cellOf({ element: pressable, rowKey: "R3", columnKey: "owner" }).click();
    expect(clicks).toEqual(["R3"]);
  }
  // 実行・検証: rowpress の無い値に代入し直すと、行を押せる表になる
  await assign({ element, spec: { features: features() } });
  expect(focusTargets(element)).toHaveLength(1);
  expect(focusTargets(element)[0]?.tagName).toBe("TR");
  cellOf({ element, rowKey: "R3", columnKey: "owner" }).click();
  expect(first.clicks).toEqual(["R3"]);
});

// 行を押せない表で、編集できるセルをポインターとキーボードの両方で編集し、フォーカスを編集したセルへ戻す（正常系（行を押せない表のセルを編集する））
test("test_normal_when_cell_edited_in_unpressable_rows", async () => {
  // 準備
  const element = await placeTable();
  placeButton({ element, place: "before" });
  const after = placeButton({ element, place: "after" });
  await assign({
    element,
    spec: {
      columns: columns({
        state: { editable: true },
        owner: { editable: true },
      }),
      rows: shortRows().map((row) =>
        row.key === "R3" ? { ...row, editable: false } : row,
      ),
      features: unpressable(),
    },
  });
  const edits: MdmarkTableCellEditDetail[] = [];
  const clicks = vi.fn();
  element.addEventListener("mdmark-cell-edit", (event) => {
    edits.push(event.detail);
  });
  element.addEventListener("mdmark-row-click", clicks);
  const cell = (place: { rowKey: string; columnKey: string }) =>
    cellOf({ element, ...place });
  /** フォーカスを持つセルと、本文で Tab の対象の 1 つのセルが、どちらも指定のセルであることを確認する */
  const expectFocused = (target: Element): void => {
    expect(document.activeElement).toBe(target);
    expect(focusTargets(element)).toEqual([target]);
    expect(focusTargets(element)[0]).toBe(target);
  };
  const inputIn = (target: Element): HTMLInputElement =>
    find({ type: HTMLInputElement, root: target, selector: "input" });
  // 検証: 表の役割と、編集できないセルの aria-readonly
  expect(
    find({
      type: HTMLTableElement,
      root: element,
      selector: "table",
    }).getAttribute("role"),
  ).toBe("grid");
  for (const row of ["R1", "R2", "R3", "R4", "R5"]) {
    for (const column of ["title", "state", "owner", "updated"]) {
      const editable = row !== "R3" && ["state", "owner"].includes(column);
      const target = cell({ rowKey: row, columnKey: column });
      expect(target.getAttribute("aria-readonly"), `${row} ${column}`).toBe(
        editable ? null : "true",
      );
      expect(target.hasAttribute("tabindex"), `${row} ${column}`).toBe(
        editable,
      );
    }
  }
  expect(focusTargets(element)).toHaveLength(1);
  // 実行: 1 行目の担当のセルを押し、値を変えて Enter を押す
  await userEvent.click(cell({ rowKey: "R1", columnKey: "owner" }));
  expect(document.activeElement).toBe(
    inputIn(cell({ rowKey: "R1", columnKey: "owner" })),
  );
  await userEvent.fill(
    inputIn(cell({ rowKey: "R1", columnKey: "owner" })),
    "田中",
  );
  await userEvent.keyboard("{Enter}");
  // 検証
  expect(edits).toEqual([
    { key: "R1", column: "owner", oldValue: "佐藤", value: "田中" },
  ]);
  expectFocused(cell({ rowKey: "R1", columnKey: "owner" }));
  const { outlineStyle, outlineWidth } = getComputedStyle(
    cell({ rowKey: "R1", columnKey: "owner" }),
  );
  expect({ outlineStyle, outlineWidth }).toEqual({
    outlineStyle: "solid",
    outlineWidth: "2px",
  });
  // 実行・検証: ↓ は編集できない 3 行目を越え、末尾では動かない
  for (const row of ["R2", "R4", "R5", "R5"]) {
    await userEvent.keyboard("{ArrowDown}");
    expectFocused(cell({ rowKey: row, columnKey: "owner" }));
  }
  await userEvent.keyboard("{ArrowUp}");
  // 実行・検証: F2 で編集を始め、Esc で前の値のまま戻る
  await userEvent.keyboard("{F2}");
  const input = inputIn(cell({ rowKey: "R4", columnKey: "owner" }));
  expect(document.activeElement).toBe(input);
  expect(input.getAttribute("aria-label")).toBe("担当（4 行目）を編集する");
  await userEvent.fill(input, "高橋");
  await userEvent.keyboard("{Escape}");
  expect(cell({ rowKey: "R4", columnKey: "owner" }).textContent).toBe("田中");
  expect(edits).toHaveLength(1);
  expectFocused(cell({ rowKey: "R4", columnKey: "owner" }));
  // 実行・検証: Enter でも編集を始める
  await userEvent.keyboard("{Enter}");
  expect(
    inputIn(cell({ rowKey: "R4", columnKey: "owner" })).getAttribute(
      "aria-label",
    ),
  ).toBe("担当（4 行目）を編集する");
  await userEvent.keyboard("{Escape}");
  // 実行・検証: 行と表の端へ移る
  for (const [key, row, column] of [
    ["{ArrowLeft}", "R4", "state"],
    ["{ArrowLeft}", "R4", "state"],
    ["{End}", "R4", "owner"],
    ["{Home}", "R4", "state"],
    ["{Control>}{End}{/Control}", "R5", "owner"],
    ["{Control>}{Home}{/Control}", "R1", "state"],
  ] as const) {
    await userEvent.keyboard(key);
    expectFocused(cell({ rowKey: row, columnKey: column }));
  }
  // 実行・検証: Tab を押すと、ほかの編集できるセルに止まらない
  await userEvent.tab();
  expect(document.activeElement?.closest("tbody") ?? null).toBeNull();
  // 実行・検証: 編集中にほかの要素を押すと確定し、フォーカスは押した要素に残る
  await userEvent.click(cell({ rowKey: "R2", columnKey: "owner" }));
  await userEvent.fill(
    inputIn(cell({ rowKey: "R2", columnKey: "owner" })),
    "伊藤",
  );
  await userEvent.click(after);
  expect(edits.slice(1)).toEqual([
    { key: "R2", column: "owner", oldValue: "鈴木", value: "伊藤" },
  ]);
  expect(document.activeElement).toBe(after);
  expect(clicks).not.toHaveBeenCalled();
});

// tabindex="0" のセルが絞り込み・ページの移動・列の非表示・要素の幅で隠れると、表示している最初の編集できるセルへ替える（正常系（行を押せない表でフォーカスの対象のセルが隠れる））
test("test_normal_when_focus_cell_hidden_in_unpressable_rows", async () => {
  // 準備
  const element = await placePagedTable();
  await assign({
    element,
    spec: {
      columns: columns({
        state: { editable: true },
        owner: {
          editable: true,
          hideMaxWidth: 500,
          filter: { type: "text" },
        },
      }),
      rows: shortRows(),
      features: unpressable(),
      pageSize: 3,
    },
  });
  await nextFrames();
  const cell = (place: { rowKey: string; columnKey: string }) =>
    cellOf({ element, ...place });
  const expectTarget = async (target: Element): Promise<void> => {
    await vi.waitFor(() => {
      expect(focusTargets(element)).toHaveLength(1);
      expect(focusTargets(element)[0]).toBe(target);
    });
  };
  /** 開いているドロワーの状態の候補を押す */
  const toggleState = (value: string): void => {
    find({
      type: HTMLInputElement,
      root: openedDrawer(element),
      selector: `input[type=checkbox][value="${value}"]`,
    }).click();
  };
  // 実行・検証: 1 行目の担当のセルから、1 行目が残らない値で絞り込む
  cell({ rowKey: "R1", columnKey: "state" }).focus();
  await userEvent.keyboard("{ArrowRight}");
  await expectTarget(cell({ rowKey: "R1", columnKey: "owner" }));
  openFilter({ element, key: "state" });
  toggleState("進行中");
  await expectTarget(cell({ rowKey: "R2", columnKey: "state" }));
  // 実行・検証: 絞り込みを解除し、次へを押す
  toggleState("進行中");
  closePanels();
  pagerButton({ element, action: "next" }).click();
  await expectTarget(cell({ rowKey: "R4", columnKey: "state" }));
  // 実行・検証: 担当のセルへ移し、テーブル設定で担当を隠す
  cell({ rowKey: "R4", columnKey: "state" }).focus();
  await userEvent.keyboard("{ArrowRight}");
  await expectTarget(cell({ rowKey: "R4", columnKey: "owner" }));
  const eye = openSettings(element)({
    column: 2,
    selector: ".mdmark-table-settings-eye",
  });
  eye.click();
  await expectTarget(cell({ rowKey: "R4", columnKey: "state" }));
  // 実行・検証: 隠した列へは → で移らない
  cell({ rowKey: "R4", columnKey: "state" }).focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(document.activeElement).toBe(
    cell({ rowKey: "R4", columnKey: "state" }),
  );
  // 実行・検証: 担当を戻してフォーカスを移し、要素の幅で隠す
  eye.click();
  closePanels();
  cell({ rowKey: "R4", columnKey: "state" }).focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(document.activeElement).toBe(
    cell({ rowKey: "R4", columnKey: "owner" }),
  );
  element.style.width = "400px";
  await expectTarget(cell({ rowKey: "R4", columnKey: "state" }));
  expect(document.activeElement).toBe(
    cell({ rowKey: "R4", columnKey: "state" }),
  );
  await userEvent.keyboard("{ArrowRight}");
  expect(document.activeElement).toBe(
    cell({ rowKey: "R4", columnKey: "state" }),
  );
  // 実行・検証: どの行も残らない絞り込みでは、本文に Tab の対象が無く、解除すると 1 つに戻る
  element.style.width = `${String(TABLE_WIDTH)}px`;
  await vi.waitFor(() => {
    expect(visibleColumnKeys(element)).toContain("owner");
  });
  const filter = find({
    type: HTMLInputElement,
    root: openFilter({ element, key: "owner" }),
    selector: "input:not([type=checkbox])",
  });
  await userEvent.fill(filter, "無い担当");
  await vi.waitFor(() => {
    expect(shownKeys(element)).toEqual([]);
    expect(focusTargets(element)).toHaveLength(0);
  });
  await userEvent.clear(filter);
  await vi.waitFor(() => {
    expect(focusTargets(element)).toHaveLength(1);
  });
});

/** `R1`〜`R{count}` の行（タイトルは 20 文字未満） */
const numberedRows = (count: number): MdmarkTableRow[] =>
  Array.from({ length: count }, (...[, index]) => ({
    key: `R${String(index + 1)}`,
    values: {
      title: `タスク${String(index + 1)}`,
      state: "進行中",
      owner: "佐藤",
      updated: "2026-11-20",
    },
  }));

// 行を押せない表の focusRow は、フォーカスを移さずに行のページへ移って画面に出し、続く Tab で入るセルをその行か最も近い行にする（正常系（行を押せない表の行を画面に出す））
test("test_normal_when_unpressable_row_revealed", async () => {
  // 準備
  const element = await placePagedTable();
  element.style.height = "120px";
  element.style.overflow = "auto";
  const button = placeButton({ element, place: "before" });
  const lockedRows = (...locked: string[]): MdmarkTableRow[] =>
    numberedRows(8).map((row) =>
      locked.includes(row.key) ? { ...row, editable: false } : row,
    );
  await assign({
    element,
    spec: {
      columns: columns({ owner: { editable: true } }),
      rows: lockedRows("R7", "R8"),
      features: unpressable(),
      pageSize: 4,
    },
  });
  const states = recordStates(element);
  button.focus();
  const expectInView = (key: string): void => {
    const box = element.getBoundingClientRect();
    const rect = defined(
      bodyRows(element).find((row) => row.dataset["key"] === key),
    ).getBoundingClientRect();
    expect(rect.height, key).toBeGreaterThan(0);
    expect(rect.top, key).toBeGreaterThanOrEqual(box.top - 1);
    expect(rect.bottom, key).toBeLessThanOrEqual(box.bottom + 1);
  };
  const expectTarget = (key: string): void => {
    expect(focusTargets(element)).toHaveLength(1);
    expect(focusTargets(element)[0]).toBe(
      cellOf({ element, rowKey: key, columnKey: "owner" }),
    );
  };
  const reveal = async (key: string): Promise<void> => {
    element.focusRow(key);
    await nextFrames();
  };
  // 実行・検証: 別のページの行
  await reveal("R6");
  expect(pagerText(element).page).toBe("2 / 2");
  expectInView("R6");
  expectTarget("R6");
  expect(states.map((state) => state.page)).toEqual([2]);
  expect(document.activeElement).toBe(button);
  // 実行・検証: 編集できない行は、後の行に編集できるセルが無ければ、前で最も近い行のセルにする
  await reveal("R8");
  expectInView("R8");
  expectTarget("R6");
  expect(states).toHaveLength(1);
  // 実行・検証: 無いキーは何も変えない
  const scroll = { page: window.scrollY, element: element.scrollTop };
  await reveal("X");
  expect(pagerText(element).page).toBe("2 / 2");
  expect({ page: window.scrollY, element: element.scrollTop }).toEqual(scroll);
  expectTarget("R6");
  expect(document.activeElement).toBe(button);
  // 実行・検証: 後の行に編集できるセルがあれば、そのセルにする
  await assign({ element, spec: { rows: lockedRows("R7") } });
  await reveal("R7");
  expectInView("R7");
  expectTarget("R8");
  // 実行・検証: 編集できる列を持たない表でも、行が画面に入る
  await assign({
    element,
    spec: { columns: columns(), rows: numberedRows(8) },
  });
  await reveal("R6");
  expectInView("R6");
  expect(focusTargets(element)).toHaveLength(0);
  expect(document.activeElement).toBe(button);
});

// 行を押せない表で矢印キーと focusRow で移った先を、留めた見出し行とピン止めの列に隠さない（正常系（行を押せない表で留めた行と列に隠さずにフォーカスを移す））
test("test_normal_when_unpressable_focus_clear_of_sticky", async () => {
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(1280, 800);
  try {
    // 準備: 縦に長い表
    const element = await placePagedTable();
    element.style.setProperty("--mdmark-sticky-top", "48px");
    await assign({
      element,
      spec: {
        columns: columns({ owner: { editable: true } }),
        rows: numberedRows(60),
        features: unpressable(),
      },
    });
    await nextFrames();
    /** 要素が、留めた見出し行の下端から画面の下端までの間に見えていることを確認する */
    const expectClear = async (target: Element): Promise<void> => {
      await nextFrames();
      const rect = target.getBoundingClientRect();
      const label = target.closest("tr")?.dataset["key"] ?? "";
      const head = headOf({ element, key: "owner" }).getBoundingClientRect();
      expect(rect.top, label).toBeGreaterThanOrEqual(head.bottom - 1);
      expect(rect.bottom, label).toBeLessThanOrEqual(
        document.documentElement.clientHeight + 1,
      );
    };
    const cell = (rowKey: string) =>
      cellOf({ element, rowKey, columnKey: "owner" });
    // 実行・検証: ↓ を 35 回、↑ を 30 回押す
    cell("R1").focus();
    for (const { key, rows: moved } of [
      {
        key: "{ArrowDown}",
        rows: Array.from({ length: 35 }, (...[, index]) => index + 2),
      },
      {
        key: "{ArrowUp}",
        rows: Array.from({ length: 30 }, (...[, index]) => 35 - index),
      },
    ]) {
      for (const row of moved) {
        await userEvent.keyboard(key);
        expect(document.activeElement).toBe(cell(`R${String(row)}`));
        await expectClear(cell(`R${String(row)}`));
      }
    }
    // 実行・検証: ページの末尾から focusRow で 10 行目を出す
    window.scrollTo(0, document.documentElement.scrollHeight);
    await nextFrames();
    element.focusRow("R10");
    const tenth = defined(
      bodyRows(element).find((row) => row.dataset["key"] === "R10"),
    );
    await expectClear(tenth);
    element.parentElement?.remove();
    // 準備: ピン止めの列 1 つと編集できる列 6 つの表
    const wide = await placeTable();
    const keys = ["c1", "c2", "c3", "c4", "c5", "c6", "c7"];
    await assign({
      element: wide,
      spec: {
        columns: keys.map((...[key, index]) => ({
          key,
          title: `列 ${String(index + 1)}`,
          ...(index === 0
            ? { pinned: true, width: { min: 13 } }
            : { editable: true, width: { min: 9 } }),
        })),
        rows: [
          {
            key: "R1",
            values: Object.fromEntries(keys.map((key) => [key, "値"])),
          },
        ],
        features: { rowpress: { enabled: false } },
      },
    });
    const wideCell = (columnKey: string) =>
      cellOf({ element: wide, rowKey: "R1", columnKey });
    const editable = keys.slice(1);
    for (const width of [500, 260]) {
      wide.style.width = `${String(width)}px`;
      await nextFrames();
      await vi.waitFor(() => {
        expect(wideCell("c1").classList.contains("is-pinned-col")).toBe(true);
      });
      wideCell("c2").focus();
      // 実行: 右端まで → を、左端まで ← を押す
      const moves = [
        ...editable.slice(1).map((column) => ["{ArrowRight}", column] as const),
        ...editable
          .slice(0, -1)
          .reverse()
          .map((column) => ["{ArrowLeft}", column] as const),
      ];
      for (const [key, column] of moves) {
        await userEvent.keyboard(key);
        await nextFrames();
        // 検証
        const target = wideCell(column);
        const label = `${String(width)}px・${key}・${column}`;
        expect(document.activeElement, label).toBe(target);
        const rect = target.getBoundingClientRect();
        const pinned = wideCell("c1").getBoundingClientRect();
        expect(rect.left, label).toBeGreaterThanOrEqual(pinned.right - 1);
        if (width === 500) {
          expect(rect.right, label).toBeLessThanOrEqual(
            find({
              type: HTMLElement,
              root: wide,
              selector: ".mdmark-table-scroll",
            }).getBoundingClientRect().right + 1,
          );
        } else {
          // ピン止めの列を除いた幅がセルより狭いため、左端がピン止めの列の右端に合う
          expect(rect.left, label).toBeLessThanOrEqual(pinned.right + 1);
        }
      }
    }
  } finally {
    window.scrollTo(0, 0);
    await page.viewport(original.width, original.height);
  }
});

// アプリが行を処理する、行を押せない表の行を代入し直しても、フォーカスを同じ行と列のセルに保ち、無ければ最初のセル・表のスクロールする要素の順に移す（正常系（行を押せない表の行を代入し直す））
test("test_normal_when_rows_replaced_in_unpressable_rows", async () => {
  // 準備
  const element = await placePagedTable();
  const button = placeButton({ element, place: "before" });
  const edits = vi.fn();
  element.addEventListener("mdmark-cell-edit", edits);
  await assign({
    element,
    spec: {
      ...appSpec(),
      columns: appColumns({
        state: {
          filter: { type: "select", options: APP_STATES },
          editable: true,
        },
        owner: { editable: true },
      }),
      features: unpressable({ sort: {} }),
    },
  });
  const expectFocused = ({
    rowKey,
    columnKey,
  }: {
    rowKey: string;
    columnKey: string;
  }): void => {
    const cell = cellOf({ element, rowKey, columnKey });
    expect(document.activeElement).toBe(cell);
    expect(focusTargets(element)).toHaveLength(1);
    expect(focusTargets(element)[0]).toBe(cell);
  };
  const owner = { rowKey: "R2", columnKey: "owner" };
  // 実行・検証: 同じキーの行を持つ rows
  cellOf({ element, ...owner }).focus();
  await assign({ element, spec: { rows: appRows("R3", "R2") } });
  expectFocused(owner);
  // 実行・検証: 編集中に、同じキーの行を持つ rows
  cellOf({ element, ...owner }).click();
  await userEvent.fill(
    find({
      type: HTMLInputElement,
      root: cellOf({ element, ...owner }),
      selector: "input",
    }),
    "伊藤",
  );
  await assign({ element, spec: { rows: appRows("R2", "R4") } });
  expect(element.querySelector("tbody input")).toBeNull();
  expect(edits).not.toHaveBeenCalled();
  expectFocused(owner);
  // 実行・検証: 代入の前のどの行のキーも持たない rows
  await assign({ element, spec: { rows: appRows("R5", "R1") } });
  expectFocused({ rowKey: "R5", columnKey: "owner" });
  // 実行・検証: 空の rows
  await assign({ element, spec: { rows: [], totalRows: 0 } });
  expect(document.activeElement).toBe(
    find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-table-scroll",
    }),
  );
  // 実行・検証: 表の外がフォーカスを持つ間は、フォーカスを移さない
  button.focus();
  await assign({ element, spec: { rows: appRows("R1", "R2"), totalRows: 5 } });
  expect(document.activeElement).toBe(button);
  expect(focusTargets(element)).toHaveLength(1);
});

/** 行を押せる表のフォーカスの位置の確認で、要素に適用する留める位置のずれ（px） */
const PRESSABLE_STICKY_TOP = 48;

/** 留めた見出し行の下端から、スクロールする場所の下端までの範囲 */
type ClearRange = { top: number; bottom: number };

/** 行を押せる 60 行の表と、スクロールする場所の操作 */
type PressableTable = {
  element: PagedElement;
  /** フォーカスを受ける行（行を押せない表では、行の編集できるセル） */
  rowOf: (row: number) => HTMLElement;
  inputOf: (row: number) => HTMLInputElement;
  scroller: HTMLElement;
  range: () => ClearRange;
  /** 移った行を、見出し行の下端からさらに離す距離（px）。この範囲に見えている行へ移ると、範囲の外までスクロールする */
  headGap: number;
  scrollTop: () => number;
  scrollBy: (amount: number) => Promise<void>;
};

/** 入力欄の列と編集できる列を持つ、行を押せる 60 行の表を、ページか、高さ 400px の縦にスクロールする区画の中に配置する */
const placePressableTable = async ({
  place,
  width,
}: {
  place: "page" | "scroller";
  width: number;
}): Promise<PressableTable> => {
  const element = await placePagedTable();
  const container = defined(element.parentElement);
  // スクロールの先頭で、留めた見出し行が 1 行目に重ならない高さを取る
  container.style.paddingTop = "60px";
  const area = place === "scroller" ? document.createElement("div") : undefined;
  if (area) {
    area.style.cssText =
      "position: fixed; top: 48px; left: 0; width: 1000px; height: 400px; overflow: auto";
    document.body.append(area);
    placed.push(area);
    area.append(container);
  }
  element.style.width = `${String(width)}px`;
  element.style.setProperty(
    "--mdmark-sticky-top",
    `${String(PRESSABLE_STICKY_TOP)}px`,
  );
  await assign({
    element,
    spec: {
      columns: [
        ...columns({ owner: { editable: true } }),
        {
          key: "memo",
          title: "メモ",
          render: () => {
            const input = document.createElement("input");
            input.type = "text";
            return input;
          },
        },
      ],
      rows: numberedRows(60),
      features: features(),
    },
  });
  await nextFrames();
  const rowOf = (row: number): HTMLTableRowElement =>
    defined(
      bodyRows(element).find(
        ({ dataset }) => dataset["key"] === `R${String(row)}`,
      ),
    );
  return {
    element,
    rowOf,
    inputOf: (row) =>
      find({
        type: HTMLInputElement,
        root: cellOf({
          element,
          rowKey: `R${String(row)}`,
          columnKey: "memo",
        }),
        selector: "input",
      }),
    scroller: find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-table-scroll",
    }),
    range: () => ({
      top: headOf({ element, key: "title" }).getBoundingClientRect().bottom,
      bottom:
        area?.getBoundingClientRect().bottom ??
        document.documentElement.clientHeight,
    }),
    headGap: 0,
    scrollTop: () => area?.scrollTop ?? window.scrollY,
    scrollBy: async (amount) => {
      (area ?? window).scrollBy(0, amount);
      await nextFrames();
    },
  };
};

/** 要素の全体が、留めた見出し行の下端からスクロールする場所の下端までに見えることを確認する */
const expectClearOfHead = async ({
  table,
  target,
  label,
}: {
  table: PressableTable;
  target: Element;
  label: string;
}): Promise<void> => {
  await nextFrames();
  expect(document.activeElement, label).toBe(target);
  await vi.waitFor(() => {
    const rect = target.getBoundingClientRect();
    const range = table.range();
    expect(rect.top, label).toBeGreaterThanOrEqual(range.top - 1);
    expect(rect.bottom, label).toBeLessThanOrEqual(range.bottom + 1);
  });
};

/** 矢印キーで `from` 行目から `to` 行目まで 1 行ずつ移り、移るたびに位置を確認する。全体が、見出し行の下端から `headGap` より下に見えていた行へ移る場合は、スクロールしないことも確認する */
const pressArrows = async ({
  table,
  from,
  to,
}: {
  table: PressableTable;
  from: number;
  to: number;
}): Promise<void> => {
  const step = Math.sign(to - from);
  const key = step > 0 ? "{ArrowDown}" : "{ArrowUp}";
  for (let row = from + step; row !== to + step; row += step) {
    const target = table.rowOf(row);
    const rect = target.getBoundingClientRect();
    const range = table.range();
    const wasVisible =
      rect.top >= range.top + table.headGap + 1 &&
      rect.bottom <= range.bottom - 1;
    const scrolled = table.scrollTop();
    await userEvent.keyboard(key);
    await expectClearOfHead({
      table,
      target,
      label: `${key}・${String(row)} 行目`,
    });
    if (wasVisible) {
      expect(table.scrollTop(), `${key}・${String(row)} 行目`).toBe(scrolled);
    }
  }
};

/** 10 行目の編集を始め、行を見出し行の後ろまでスクロールしてから、編集を `key` で終えて、行の位置を確認する */
const endEditBehindHead = async ({
  table,
  key,
}: {
  table: PressableTable;
  key: "{Escape}" | "{Enter}";
}): Promise<void> => {
  const row = table.rowOf(10);
  await userEvent.keyboard("{F2}");
  const input = document.activeElement;
  expect(input).toBeInstanceOf(HTMLInputElement);
  expect(
    cellOf({
      element: table.element,
      rowKey: "R10",
      columnKey: "owner",
    }).contains(input),
  ).toBe(true);
  await table.scrollBy(
    row.getBoundingClientRect().top - table.range().top + 30,
  );
  expect(row.getBoundingClientRect().top).toBeLessThan(table.range().top - 1);
  await userEvent.keyboard(key);
  await expectClearOfHead({
    table,
    target: row,
    label: `編集を終える・${key}`,
  });
};

// 行を押せる表で、↑・↓ キー・focusRow・編集の終了で移った行と、Shift + Tab キーで移った入力欄を、留めた見出し行に隠さない（正常系（行を押せる表で留めた見出し行に隠さずに移る））
test.each([
  { place: "page", width: 800 },
  { place: "scroller", width: 800 },
  { place: "page", width: 400 },
  { place: "scroller", width: 400 },
] as const)(
  "test_normal_when_pressable_focus_clear_of_sticky ($place, $width px)",
  async ({ place, width }) => {
    const original = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 800);
    try {
      // 準備
      window.scrollTo(0, 0);
      const table = await placePressableTable({ place, width });
      const overflows =
        table.scroller.scrollWidth > table.scroller.clientWidth + 30;
      expect(overflows).toBe(width === 400);
      const left = overflows ? 30 : 0;
      table.scroller.scrollLeft = left;
      table.rowOf(1).focus({ preventScroll: true });
      // 実行・検証: ↓ を 45 回、↑ を 30 回押す
      await pressArrows({ table, from: 1, to: 46 });
      await pressArrows({ table, from: 46, to: 16 });
      expect(table.scroller.scrollLeft).toBe(left);
      // 実行・検証: focusRow で 10 行目へ移る
      table.element.focusRow("R10");
      await expectClearOfHead({
        table,
        target: table.rowOf(10),
        label: "focusRow",
      });
      // 実行・検証: 編集を Esc と Enter で終える
      await endEditBehindHead({ table, key: "{Escape}" });
      await endEditBehindHead({ table, key: "{Enter}" });
      // 実行・検証: 40 行目の入力欄から、見出し行の後ろの 39 行目の入力欄へ移る
      const input = table.inputOf(40);
      input.scrollIntoView({ block: "center" });
      input.focus({ preventScroll: true });
      await nextFrames();
      await table.scrollBy(
        table.rowOf(40).getBoundingClientRect().top - table.range().top - 2,
      );
      expect(table.inputOf(39).getBoundingClientRect().top).toBeLessThan(
        table.range().top - 1,
      );
      await userEvent.tab({ shift: true });
      await expectClearOfHead({
        table,
        target: table.inputOf(39),
        label: "Shift + Tab",
      });
      // 実行・検証: 見えている入力欄をポインターで押す
      const pressed = table.inputOf(43);
      pressed.scrollIntoView({ block: "center", inline: "center" });
      await nextFrames();
      const scrolled = table.scrollTop();
      await userEvent.click(pressed);
      await nextFrames();
      expect(document.activeElement).toBe(pressed);
      expect(table.scrollTop()).toBe(scrolled);
    } finally {
      window.scrollTo(0, 0);
      await page.viewport(original.width, original.height);
    }
  },
);

/** 幅 900px に収まり 400px で折り返す文章の列と、600px 以下で隠す列を持つ 4 列 */
const resizableColumns = (): MdmarkTableColumn[] => [
  { key: "name", title: "名前", pinned: true },
  { key: "description", title: "説明" },
  { key: "note", title: "備考", hideMaxWidth: 600 },
  { key: "amount", title: "数量" },
];

/** 見出しと `<mdmark-table>` を交互に、幅 900px の要素の中に並べ、列の幅が決まるまで待つ */
const placeResizable = async (count: number) => {
  await loadBuilt();
  const container = document.createElement("div");
  container.style.width = "900px";
  const elements = Array.from({ length: count }, (...[, index]) => {
    const heading = document.createElement("h2");
    heading.textContent = `表 ${String(index + 1)}`;
    const element: TableElement = document.createElement("mdmark-table");
    element.style.display = "block";
    container.append(heading, element);
    return element;
  });
  document.body.append(container);
  placed.push(container);
  const states = elements.map((element) => recordStates(element));
  for (const element of elements) {
    element.columns = resizableColumns();
    element.features = { resize: {}, columns: {}, count: {} };
    element.rows = Array.from({ length: 10 }, (...[, row]) => ({
      key: `R${String(row + 1)}`,
      values: {
        name: `品${String(row + 1)}`,
        description:
          "これは幅が狭いと折り返す長さの文章で、表の高さを変えるために記載する。",
        note: "備考の文章をここに記載する",
        amount: row + 1,
      },
    }));
  }
  await waitForWidths(elements);
  await nextFrames();
  return {
    container,
    elements,
    /** 届いた表の状態のイベント */
    events: () => states.flat(),
    layouts: () =>
      elements.map((element) =>
        tableStateOf({
          table: defined(tablesIn(element)[0]),
          origin: element,
        }),
      ),
  };
};

/** 幅で列を隠す多数の表を描き、操作ごとに、増えたレイアウトの計算の回数と、全ての表の状態を取得する */
const measureResizable = async (count: number) => {
  const { container, elements, events, layouts } = await placeResizable(count);
  const messages: string[] = [];
  const onError = (event: ErrorEvent): void => {
    messages.push(event.message);
  };
  const setWidth = (width: number) => (): void => {
    container.style.width = `${String(width)}px`;
  };
  const operations = [
    { name: "500px に変える", hides: true, run: setWidth(500) },
    { name: "900px に戻す", hides: false, run: setWidth(900) },
    {
      name: "400px で再び表示する",
      hides: true,
      prepare: () => resizeTo({ element: container, width: 400 }),
      run: () => hideAndShow(container),
    },
    { name: "601px に変える", hides: false, run: setWidth(601) },
    { name: "600px に変える", hides: true, run: setWidth(600) },
    { name: "601px に戻す", hides: false, run: setWidth(601) },
  ];
  const results = [];
  window.addEventListener("error", onError);
  try {
    for (const { name, hides, prepare, run } of operations) {
      await prepare?.();
      const count = await countLayoutsDuring(run);
      for (const element of elements) {
        expect(visibleColumnKeys(element), name).toEqual(
          hides
            ? ["name", "description", "amount"]
            : ["name", "description", "note", "amount"],
        );
      }
      results.push({ name, count, states: layouts() });
    }
  } finally {
    window.removeEventListener("error", onError);
  }
  expect(messages).toEqual([]);
  expect(events()).toEqual([]);
  clearPlaced();
  return results;
};

// 幅で列を隠す多数の表の幅か表示が同時に変わっても、列を隠す判定と列の幅の再計算が、レイアウトの計算を要素の数に比例して増やさない（正常系（多数の表の幅を同時に変える））
test("test_normal_when_many_elements_resized", async () => {
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(1280, 800);
  try {
    // 実行
    const one = await measureResizable(1);
    const few = await measureResizable(FEW_TABLE_COUNT);
    const many = await measureResizable(MANY_TABLE_COUNT);
    // 検証
    one.forEach((...[{ name, states }, index]) => {
      const fewer = defined(few[index]);
      const more = defined(many[index]);
      // 境目の幅を変える操作は、表示のみを確認する
      if (index < 3) {
        expect(more.count - fewer.count, name).toBeLessThan(
          MANY_TABLE_COUNT - FEW_TABLE_COUNT,
        );
      }
      const [expected] = itemsOf({ list: states, count: 1 });
      expectSameStates({ actual: fewer.states, expected, label: name });
      expectSameStates({ actual: more.states, expected, label: name });
    });
  } finally {
    await page.viewport(original.width, original.height);
  }
});

// 一部の要素の再計算が例外を投げても、ほかの要素の再計算を続け、例外を通知する（異常系（一部の表の再計算が失敗する））
test("test_error_when_some_elements_resize_fails", async () => {
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(1280, 800);
  const { errors, stop } = recordErrors();
  try {
    // 準備
    const single = await placeResizable(1);
    await resizeTo({ element: single.container, width: 500 });
    const [narrow] = itemsOf({ list: single.layouts(), count: 1 });
    await resizeTo({ element: single.container, width: 400 });
    const [narrower] = itemsOf({ list: single.layouts(), count: 1 });
    clearPlaced();
    const { container, elements, layouts } = await placeResizable(4);
    const [, second, , fourth] = itemsOf({ list: elements, count: 4 });
    const failures = [
      failRecalculation({
        table: defined(tablesIn(second)[0]),
        kind: "width",
      }),
      failRecalculation({
        table: defined(tablesIn(fourth)[0]),
        kind: "sticky",
      }),
    ];
    // 実行
    await resizeTo({ element: container, width: 500 });
    // 検証
    for (const element of elements) {
      expect(bodyRows(element)).toHaveLength(10);
    }
    expect(new Set(errors)).toEqual(
      new Set(failures.map(({ error }) => error)),
    );
    for (const { restore } of failures) {
      restore();
    }
    const [first, , third] = itemsOf({ list: layouts(), count: 4 });
    expectSameStates({
      actual: [first, third],
      expected: narrow,
      label: "失敗しない表",
    });
    // 実行・検証: 差し替えを戻して、もう一度幅を変える
    await resizeTo({ element: container, width: 400 });
    expectSameStates({
      actual: layouts(),
      expected: narrower,
      label: "差し替えを戻した後",
    });
  } finally {
    stop();
    await page.viewport(original.width, original.height);
  }
});

/** 要素の高さに収める確認の要素の高さ（px） */
const FILL_HEIGHT = 400;
/** 要素の高さに収める確認の、表の中をスクロールする位置（px） */
const FILL_SCROLL = { left: 300, top: 700 };

/** 幅 800px に収まらない 12 列（先頭の列をピン止めし、状態の列で絞り込める） */
const fillColumns = (
  overrides: Parameters<typeof columns>[0] = {},
): MdmarkTableColumn[] =>
  [
    ...columns({
      state: { filter: { type: "select", options: ["進行中", "完了"] } },
      ...overrides,
    }),
    ...Array.from({ length: 8 }, (...[, index]) => ({
      key: `c${String(index + 5)}`,
      title: `列${String(index + 5)}`,
    })),
  ].map((column) => ({ width: { min: 10 }, ...column }));

/** `R1` からの連番の行（5 行ごとに 2 行の状態が `進行中`、ほかは `完了`） */
const fillRows = (count: number): MdmarkTableRow[] =>
  Array.from({ length: count }, (...[, index]) => ({
    key: `R${String(index + 1)}`,
    values: Object.fromEntries(
      fillColumns().map(({ key }) => [
        key,
        key === "state"
          ? defined(["進行中", "進行中", "完了", "完了", "完了"][index % 5])
          : `値 ${String(index + 1)}`,
      ]),
    ),
  }));

/** 要素の高さに収める確認の指定（1 ページ 50 行） */
const fillSpec = (count: number) => ({
  columns: fillColumns(),
  rows: fillRows(count),
  features: { add: {}, count: {} } satisfies MdmarkTableFeatures,
  pageSize: 50,
});

/** 配置した表の要素と、描き直しても今の部品を返却する関数 */
type FilledTable = {
  element: PagedElement;
  part: (selector: string) => HTMLElement;
  scroller: () => HTMLElement;
};

/** 高さ `height`（省くと指定しない）の要素に、`--mdmark-sticky-top: 48px` を適用した表を描く */
const placeFilled = async ({
  spec,
  height,
  width = TABLE_WIDTH,
}: {
  spec: Parameters<typeof assign>[0]["spec"];
  height?: number;
  width?: number;
}): Promise<FilledTable> => {
  const element = checked({
    value: await placeTable({ display: false }),
    is: isPagedElement,
  });
  element.style.width = `${String(width)}px`;
  if (height !== undefined) {
    element.style.height = `${String(height)}px`;
  }
  element.style.setProperty("--mdmark-sticky-top", "48px");
  await assign({ element, spec });
  await nextFrames();
  const part = (selector: string): HTMLElement =>
    find({ type: HTMLElement, root: element, selector });
  return { element, part, scroller: () => part(".mdmark-table-scroll") };
};

/** 要素の画面の中の矩形 */
const rectOf = (element: Element): DOMRect => element.getBoundingClientRect();

/** 2 つの位置の差が 1px 以内 */
const expectClose = ({
  actual,
  expected,
  label = "",
}: {
  actual: number;
  expected: number;
  label?: string;
}): void => {
  expect(Math.abs(actual - expected), label).toBeLessThanOrEqual(1);
};

/** 表の中を縦に 700px、横に 300px スクロールする */
const scrollFilled = async (table: FilledTable): Promise<void> => {
  table.scroller().scrollTo(FILL_SCROLL);
  await nextFrames();
  expect(scrollOf(table)).toEqual(FILL_SCROLL);
};

/** 表の中のスクロールの位置 */
const scrollOf = (table: FilledTable): { left: number; top: number } => {
  const { scrollLeft, scrollTop } = table.scroller();
  return { left: scrollLeft, top: scrollTop };
};

/** 行を処理する側ごとの指定（`<mdmark-table>` が処理する表と、アプリが処理する表） */
const FILL_PROCESSINGS = [
  { name: "element", processing: {} },
  { name: "app", processing: { rowProcessing: "app", totalRows: 100 } },
] as const;

/** 高さを指定した要素に収めた表で、スクロールしても見出し行・ピン止めの列・表の外の操作が留まり、行を指定し直しても位置を保つことを確認する */
const expectFilledAndScrolled = async (table: FilledTable): Promise<void> => {
  const { element, part, scroller } = table;
  // 検証: 要素の高さに収まり、表の中で縦と横にはみ出す
  const outside = [".mdmark-table-add-button", ".mdmark-table-pager"];
  for (const selector of [".mdmark-table-scroll", ...outside]) {
    expect(rectOf(part(selector)).bottom, selector).toBeLessThanOrEqual(
      rectOf(element).bottom + 1,
    );
  }
  expect(scroller().scrollHeight).toBeGreaterThan(scroller().clientHeight);
  expect(scroller().scrollWidth).toBeGreaterThan(scroller().clientWidth);
  // 実行
  const places = (): number[][] =>
    ["button.mdmark-table-menu", ...outside].map((selector) => {
      const { left, top } = rectOf(part(selector));
      return [left, top];
    });
  const before = places();
  await scrollFilled(table);
  // 検証: 見出し行とピン止めの列が留まり、表の外の操作が動かない
  expectClose({
    actual: rectOf(headOf({ element, key: "state" })).top,
    expected: rectOf(scroller()).top,
  });
  expectClose({
    actual: rectOf(cellOf({ element, rowKey: "R20", columnKey: "title" })).left,
    expected: rectOf(scroller()).left,
  });
  expect(places()).toEqual(before);
  // 実行・検証: 同じ行のみの代入と、同じ内容の列の定義と行の同時の代入
  for (const spec of [
    { rows: fillRows(50) },
    { columns: fillColumns(), rows: fillRows(50) },
  ]) {
    await assign({ element, spec });
    await nextFrames();
    expect(scrollOf(table)).toEqual(FILL_SCROLL);
  }
};

// fill を指定した表を要素の高さに収め、表の中で縦と横にスクロールさせる（正常系（要素の高さに収める））
test("test_normal_when_filled", async () => {
  for (const { processing } of FILL_PROCESSINGS) {
    // 準備・実行・検証: 50 行の表
    const table = await placeFilled({
      height: FILL_HEIGHT,
      spec: { ...fillSpec(50), ...processing, fill: true },
    });
    await expectFilledAndScrolled(table);
    // 実行・検証: fill を false にすると、中身の高さまで伸びる
    await assign({ element: table.element, spec: { fill: false } });
    await nextFrames();
    const scroller = table.scroller();
    expect(scroller.offsetHeight).toBeGreaterThan(FILL_HEIGHT);
    expect(scroller.scrollHeight).toBeLessThanOrEqual(scroller.clientHeight);
    table.element.parentElement?.remove();
  }
  // 準備・実行: 3 行の表を、高さを決めた要素と、fill も高さも持たない要素に描く
  const few = await placeFilled({
    height: FILL_HEIGHT,
    spec: { ...fillSpec(3), fill: true },
  });
  const plainFew = await placeFilled({ spec: fillSpec(3) });
  // 検証: 縦にはみ出さず、「行追加」のボタンが同じ位置に出る
  expect(few.scroller().scrollHeight).toBeLessThanOrEqual(
    few.scroller().clientHeight,
  );
  const [addTop, plainAddTop] = [few, plainFew].map(
    ({ element, part }) =>
      rectOf(part(".mdmark-table-add-button")).top - rectOf(element).top,
  );
  expectClose({ actual: defined(addTop), expected: defined(plainAddTop) });
  // 準備・実行: 高さを決めない要素に、10 行の表を fill の有無で描く
  const spec = { columns: fillColumns(), rows: fillRows(10) };
  const free = await placeFilled({ spec: { ...spec, fill: true } });
  const plain = await placeFilled({ spec });
  const spacer = document.createElement("div");
  spacer.style.height = "3000px";
  document.body.append(spacer);
  placed.push(spacer);
  // 検証: 高さが同じで、ページのスクロールで見出し行が画面の上端から 48px に留まる
  expectClose({
    actual: free.element.offsetHeight,
    expected: plain.element.offsetHeight,
  });
  try {
    for (const { element, scroller } of [free, plain]) {
      window.scrollBy(0, rectOf(scroller()).top + 60);
      await nextFrames();
      expectClose({ actual: rectOf(scroller()).top, expected: -60 });
      expectClose({
        actual: rectOf(headOf({ element, key: "state" })).top,
        expected: 48,
      });
    }
  } finally {
    window.scrollTo(0, 0);
  }
});

/** 高さ 48px の固定ヘッダーと上下の余白を持つページに、入力欄の列と編集できる列を持つ、要素の高さに収めた 50 行の表を配置する */
const placeFilledPressable = async (
  isPressable: boolean,
): Promise<PressableTable> => {
  const header = document.createElement("div");
  header.style.cssText = "position: fixed; inset: 0 0 auto; height: 48px";
  document.body.append(header);
  placed.push(header);
  const table = await placeFilled({
    height: FILL_HEIGHT,
    spec: {
      ...fillSpec(50),
      columns: [
        ...fillColumns({ owner: { editable: true } }),
        {
          key: "memo",
          title: "メモ",
          render: () => {
            const input = document.createElement("input");
            input.type = "text";
            return input;
          },
        },
      ],
      features: {
        add: {},
        count: {},
        ...(isPressable ? {} : { rowpress: { enabled: false } }),
      },
      fill: true,
    },
  });
  const { element, scroller } = table;
  defined(element.parentElement).style.padding = "300px 0 2000px";
  await nextFrames();
  const cell = ({ row, columnKey }: { row: number; columnKey: string }) =>
    cellOf({ element, rowKey: `R${String(row)}`, columnKey });
  return {
    element,
    rowOf: (row) => {
      const target = cell({ row, columnKey: "owner" });
      return isPressable ? defined(target.closest("tr")) : target;
    },
    inputOf: (row) =>
      find({
        type: HTMLInputElement,
        root: cell({ row, columnKey: "memo" }),
        selector: "input",
      }),
    scroller: scroller(),
    range: () => ({
      top: Math.max(
        rectOf(headOf({ element, key: "title" })).bottom,
        rectOf(header).bottom,
      ),
      bottom: Math.min(
        rectOf(scroller()).top + scroller().clientTop + scroller().clientHeight,
        document.documentElement.clientHeight,
      ),
    }),
    // 収めた表でも、移った行との余白に `--mdmark-sticky-top` を含める
    headGap: PRESSABLE_STICKY_TOP,
    scrollTop: () => scroller().scrollTop,
    scrollBy: async (amount) => {
      scroller().scrollBy(0, amount);
      await nextFrames();
    },
  };
};

/** 行の上端が、留めた見出し行と固定ヘッダーの下端より下にあることを確認する（フォーカスは確認しない） */
const expectRowBelowHead = async ({
  table,
  row,
}: {
  table: PressableTable;
  row: number;
}): Promise<void> => {
  await vi.waitFor(() => {
    expect(rectOf(table.rowOf(row)).top, String(row)).toBeGreaterThanOrEqual(
      table.range().top - 1,
    );
    expect(rectOf(table.rowOf(row)).bottom, String(row)).toBeLessThanOrEqual(
      table.range().bottom + 1,
    );
  });
};

// 要素の高さに収めた表で、キー・focusRow・編集の終了で移った行と入力欄を、留めた見出し行と固定ヘッダーに隠さない（正常系（要素の高さに収めた表で見出し行に隠さずに移る））
test.each([{ isPressable: true }, { isPressable: false }])(
  "test_normal_when_filled_focus_clear_of_sticky (行を押せる: $isPressable)",
  async ({ isPressable }) => {
    const original = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 800);
    try {
      // 準備
      window.scrollTo(0, 0);
      const table = await placeFilledPressable(isPressable);
      table.rowOf(50).focus();
      await nextFrames();
      // 実行・検証: 50 行目から ↑ を 30 回押す
      await pressArrows({ table, from: 50, to: 20 });
      // 実行・検証: focusRow で 10 行目へ移る（行を押せない表ではフォーカスを移さない）
      table.element.focusRow("R10");
      await nextFrames();
      await expectRowBelowHead({ table, row: 10 });
      expect(document.activeElement).toBe(table.rowOf(isPressable ? 10 : 20));
      table.rowOf(10).focus();
      await nextFrames();
      // 実行・検証: 編集を Esc と Enter で終える
      await endEditBehindHead({ table, key: "{Escape}" });
      await endEditBehindHead({ table, key: "{Enter}" });
      // 実行・検証: 40 行目の入力欄から、見出し行の後ろの 39 行目の入力欄へ移る
      const input = table.inputOf(40);
      input.scrollIntoView({ block: "center", inline: "center" });
      input.focus({ preventScroll: true });
      await nextFrames();
      await table.scrollBy(rectOf(table.rowOf(40)).top - table.range().top - 2);
      expect(rectOf(table.inputOf(39)).top).toBeLessThan(table.range().top - 1);
      await userEvent.tab({ shift: true });
      await expectClearOfHead({
        table,
        target: table.inputOf(39),
        label: "Shift + Tab",
      });
      // 実行・検証: 要素の上端が画面の上へ 100px 出るまでページをスクロールし、focusRow で 5 行目へ移る
      window.scrollBy(0, rectOf(table.element).top + 100);
      await nextFrames();
      expectClose({ actual: rectOf(table.element).top, expected: -100 });
      table.element.focusRow("R5");
      await nextFrames();
      await expectRowBelowHead({ table, row: 5 });
    } finally {
      window.scrollTo(0, 0);
      await page.viewport(original.width, original.height);
    }
  },
);

// 印刷では要素の高さの制限を解除し、描いている行を全て、後ろの内容と重ねずに出す（正常系（要素の高さに収めた表を印刷する））
test("test_normal_when_filled_table_printed", async () => {
  await withPrintPage(async () => {
    // 準備
    const table = await placeFilled({
      height: FILL_HEIGHT,
      spec: { ...fillSpec(50), fill: true },
    });
    const { element, scroller } = table;
    const after = defined(element.nextElementSibling);
    await scrollFilled(table);
    // 実行
    window.dispatchEvent(new Event("beforeprint"));
    await showPaper(718);
    // 検証
    await vi.waitFor(() => {
      expect(element.offsetHeight).toBeGreaterThan(FILL_HEIGHT);
      expect(scroller().scrollHeight).toBeLessThanOrEqual(
        scroller().clientHeight,
      );
    });
    const printed = bodyRows(element).filter((row) => rectOf(row).height > 0);
    expect(printed).toHaveLength(50);
    expect(rectOf(defined(printed.at(-1))).bottom).toBeLessThanOrEqual(
      rectOf(element).bottom + 1,
    );
    expect(rectOf(after).top).toBeGreaterThanOrEqual(rectOf(element).bottom);
    // 実行
    await showScreen(1280);
    window.dispatchEvent(new Event("afterprint"));
    // 検証
    await vi.waitFor(() => {
      expect(element.offsetHeight).toBe(FILL_HEIGHT);
      expect(scroller().scrollHeight).toBeGreaterThan(scroller().clientHeight);
    });
  });
});

/** 要素の大きさを変え、1 秒以内にページの別のボタンの押下に反応し、どの列の自動の幅も 2 回以上変わらないことを確認する */
const resizeOnce = async ({
  element,
  label,
  resize,
}: {
  element: HTMLElement;
  label: string;
  resize: () => void;
}): Promise<void> => {
  const outside = placeButton({ element, place: "before" });
  const pressed = vi.fn();
  outside.addEventListener("click", pressed);
  const widths = (): string[] =>
    heads(element).map((head) =>
      head.style.getPropertyValue("--mdmark-auto-width"),
    );
  let last = widths();
  const changes = last.map(() => 0);
  const observer = new MutationObserver(() => {
    const next = widths();
    for (const [column, value] of next.entries()) {
      changes[column] =
        (changes[column] ?? 0) + (value === last[column] ? 0 : 1);
    }
    last = next;
  });
  observer.observe(element, {
    attributes: true,
    attributeFilter: ["style"],
    subtree: true,
  });
  // 実行
  const started = performance.now();
  resize();
  await nextFrames();
  outside.click();
  const elapsed = performance.now() - started;
  await nextFrames();
  observer.disconnect();
  outside.remove();
  // 検証
  expect(pressed, label).toHaveBeenCalledTimes(1);
  expect(elapsed, label).toBeLessThan(1000);
  expect(Math.max(...changes), label).toBeLessThanOrEqual(1);
};

// スクロールバーを表示する結合テストのプロジェクト（integration-browser-scrollbar）だけで動かす
// 縦のスクロールバーが幅を占める場合も、境目の幅と高さで列の幅の計算を繰り返さず、収まる表に横のスクロールを出さない（正常系（要素の高さに収めた表を境目の幅で描く））
test.runIf(scrollbarWidth() > 0)(
  "test_normal_when_filled_table_at_boundary_widths_with_scrollbar",
  async () => {
    // 準備
    const { element, scroller, part } = await placeFilled({
      height: FILL_HEIGHT,
      width: NARROW_WIDTH,
      spec: {
        columns: [
          { key: "title", title: "タイトル" },
          { key: "state", title: "状態" },
        ],
        rows: Array.from({ length: 40 }, (...[, index]) => ({
          key: `R${String(index + 1)}`,
          values: { title: "あ".repeat(120), state: "進行中" },
        })),
        fill: true,
      },
    });
    const bar = (): number => scroller().offsetWidth - scroller().clientWidth;
    const overflows = (width: number): Promise<boolean> =>
      overflowsAt({ element, scroller: scroller(), width });
    const isCapped = async (width: number): Promise<boolean> => {
      await overflows(width);
      return headOf({ element, key: "title" }).classList.contains("is-capped");
    };
    expect(await overflows(NARROW_WIDTH)).toBe(true);
    const widest = 2200;
    const uncapped = await findBoundary({ overflows: isCapped, widest });
    const fitting = await findBoundary({ overflows, widest });
    expect(await isCapped(uncapped)).toBe(false);
    expect(await overflows(fitting)).toBe(false);
    // 実行・検証: 要素の幅を順に変える
    const widths = [
      ...Array.from({ length: 36 }, (...[, index]) => 300 + index * 20),
      ...[uncapped, fitting].flatMap((width) => [width - 1, width, width + 1]),
    ];
    for (const width of widths) {
      const label = `幅 ${String(width)}px（W1=${String(uncapped)}・W2=${String(fitting)}）`;
      await resizeOnce({
        element,
        label,
        resize: () => {
          element.style.width = `${String(width)}px`;
        },
      });
      expect(bar(), label).toBeGreaterThan(0);
      expect(scroller().scrollWidth > scroller().clientWidth, label).toBe(
        width < fitting,
      );
    }
    // 準備: スクロールバーの幅を除くと折り返しが増える最小の幅 W3 と、スクロールバーが無い場合の要素の高さ
    const tableHeight = (): number => part("table").offsetHeight;
    const wrapsMore = async (width: number): Promise<boolean> => {
      element.style.width = `${String(width)}px`;
      element.style.height = "";
      await nextFrames();
      const natural = tableHeight();
      element.style.height = `${String(FILL_HEIGHT)}px`;
      await nextFrames();
      return tableHeight() > natural;
    };
    let wrapping = fitting;
    while (!(await wrapsMore(wrapping)) && wrapping < uncapped) {
      wrapping += 1;
    }
    expect(await wrapsMore(wrapping)).toBe(true);
    element.style.height = "";
    await nextFrames();
    const natural = rectOf(element).height;
    // 実行・検証: 要素の高さを、行の高さの合計とその ±1px に変える
    for (const height of [natural + 1, natural, natural - 1, natural]) {
      const label = `幅 ${String(wrapping)}px・高さ ${String(height)}px（合計 ${String(natural)}px）`;
      await resizeOnce({
        element,
        label,
        resize: () => {
          element.style.height = `${String(height)}px`;
        },
      });
      expect(bar() > 0, label).toBe(height < natural);
      expect(scroller().scrollWidth, label).toBeLessThanOrEqual(
        scroller().clientWidth,
      );
    }
  },
);

// 行の追加の入力行が要素の高さを超える場合は、要素の中身全体を縦にスクロールさせる（正常系（要素の高さに収めた表で行の追加の入力行を開く））
test("test_normal_when_filled_add_input_opened", async () => {
  // 準備
  const { element, part, scroller } = await placeFilled({
    height: FILL_HEIGHT,
    width: 390,
    spec: {
      ...fillSpec(50),
      features: { add: { keyTitle: "行のキー" } },
      fill: true,
    },
  });
  const root = part(":scope > .mdmark");
  const after = defined(element.nextElementSibling);
  const afterTop = rectOf(after).top;
  const expectInside = (target: Element): void => {
    expect(rectOf(target).top).toBeGreaterThanOrEqual(rectOf(element).top - 1);
    expect(rectOf(target).bottom).toBeLessThanOrEqual(
      rectOf(element).bottom + 1,
    );
  };
  // 実行
  part(".mdmark-table-add-button").click();
  await nextFrames();
  // 検証: 要素の高さと後ろの段落の位置が変わらず、見出し行と本文の 1 行が見える
  expect(part(".mdmark-table-add-input").offsetHeight).toBeGreaterThan(
    FILL_HEIGHT,
  );
  expect(element.offsetHeight).toBe(FILL_HEIGHT);
  expect(rectOf(after).top).toBe(afterTop);
  expect(scroller().scrollTop).toBe(0);
  expect(rectOf(part("thead")).top).toBeGreaterThanOrEqual(
    rectOf(scroller()).top - 1,
  );
  expect(rectOf(defined(bodyRows(element)[0])).bottom).toBeLessThanOrEqual(
    rectOf(scroller()).top + scroller().clientTop + scroller().clientHeight + 1,
  );
  // 実行・検証: スクロールすると、「追加」のボタンとページの操作の全体が要素の中に入る
  part(".mdmark-table-add-submit").scrollIntoView({ block: "nearest" });
  await nextFrames();
  expectInside(part(".mdmark-table-add-submit"));
  root.scrollTop = root.scrollHeight;
  await nextFrames();
  expectInside(part(".mdmark-table-pager"));
  // 実行・検証: 入力行を閉じる
  part(".mdmark-table-add-cancel").click();
  await nextFrames();
  expect(root.scrollHeight).toBeLessThanOrEqual(root.clientHeight);
  expect(rectOf(part(".mdmark-table-pager")).bottom).toBeLessThanOrEqual(
    rectOf(element).bottom + 1,
  );
  window.scrollTo(0, 0);
});

// ページ・並べ替え・絞り込みを変えると、縦のスクロールの位置を先頭へ戻し、横の位置を保つ（正常系（要素の高さに収めた表で行を替える））
test.each(FILL_PROCESSINGS)(
  "test_normal_when_filled_rows_switched ($name)",
  async ({ name, processing }) => {
    // 準備
    const isApp = name === "app";
    const all = fillRows(100);
    const table = await placeFilled({
      height: FILL_HEIGHT,
      spec: {
        ...fillSpec(100),
        rows: isApp ? all.slice(0, 50) : all,
        ...processing,
        fill: true,
      },
    });
    const { element } = table;
    const expectTop = (label: string): void => {
      expect(scrollOf(table), label).toEqual({
        left: FILL_SCROLL.left,
        top: 0,
      });
    };
    const operations = [
      {
        label: "次へ",
        operate: () => {
          pagerButton({ element, action: "next" }).click();
        },
        next: { rows: all.slice(50), totalRows: 100 },
      },
      {
        label: "並べ替え",
        operate: () => {
          find({
            type: HTMLButtonElement,
            root: headOf({ element, key: "title" }),
            selector: ".mdmark-sort",
          }).click();
        },
        next: { rows: all.slice(0, 50), totalRows: 100 },
      },
      {
        label: "絞り込み",
        operate: () => {
          filterState({ element, value: "進行中" });
        },
        next: {
          rows: all.filter(({ values }) => values["state"] === "進行中"),
          totalRows: 40,
        },
      },
    ];
    for (const { label, operate, next } of operations) {
      await scrollFilled(table);
      // 実行
      operate();
      await nextFrames();
      // 検証
      expectTop(label);
      if (isApp) {
        await assign({ element, spec: next });
        await nextFrames();
        expectTop(`${label}・行の指定`);
      }
      expect(pagedKeys(element), label).toHaveLength(next.rows.length);
    }
    if (isApp) {
      return;
    }
    // 準備: 絞り込みを解除し、別のページの行を選ぶ
    find({
      type: HTMLButtonElement,
      root: openedDrawer(element),
      selector: ".mdmark-filter-clear",
    }).click();
    await nextFrames();
    const shown = pagedKeys(element);
    const target = defined(
      all.filter(({ key }) => !shown.includes(key)).at(-1),
    );
    // 実行
    element.focusRow(target.key);
    await nextFrames();
    // 検証: 移動先の行の全体が、見出し行に隠れずに見える
    expect(pagedKeys(element)).toContain(target.key);
    const row = rectOf(
      defined(
        bodyRows(element).find(({ dataset }) => dataset["key"] === target.key),
      ),
    );
    const scroller = table.scroller();
    expect(row.top).toBeGreaterThanOrEqual(
      rectOf(headOf({ element, key: "title" })).bottom - 1,
    );
    expect(row.bottom).toBeLessThanOrEqual(
      rectOf(scroller).top + scroller.clientTop + scroller.clientHeight + 1,
    );
  },
);

// 縦にはみ出す表の端に達した後はページを動かさず、はみ出さない表の上ではページをスクロールさせる（正常系（要素の高さに収めた表の端でスクロールを止める））
test("test_normal_when_filled_table_overscrolled_across_browsers", async () => {
  // 準備
  const fill = { height: FILL_HEIGHT };
  const many = await placeFilled({
    ...fill,
    spec: { ...fillSpec(50), fill: true },
  });
  const few = await placeFilled({
    ...fill,
    spec: { ...fillSpec(3), fill: true },
  });
  const narrow = await placeFilled({
    ...fill,
    width: 360,
    spec: {
      ...fillSpec(50),
      features: { add: { keyTitle: "ID" }, count: {} },
      fill: true,
    },
  });
  await prepareScrollPage(
    [many, few, narrow].map(({ element }) => defined(element.parentElement)),
  );
  await nextFrames();
  const setRows = async (count: number): Promise<void> => {
    await assign({ element: many.element, spec: { rows: fillRows(count) } });
    await nextFrames();
  };
  for (const { name, gesture } of scrollGestures()) {
    // 実行・検証: 50 行の表の下端と上端・3 行の表
    await expectHeldAtEnds({
      scroller: many.scroller,
      gesture,
      label: `${name}・50 行`,
    });
    await expectPageScrolled({
      target: few.scroller(),
      gesture,
      label: `${name}・3 行`,
    });
    // 準備: 入力行を開き、表を下端までスクロールする
    const { element, part, scroller } = narrow;
    const root = part(":scope > .mdmark");
    root.scrollTop = 0;
    part(".mdmark-table-add-button").click();
    await nextFrames();
    element.scrollIntoView({ block: "center", behavior: "instant" });
    scroller().scrollTop = scroller().scrollHeight;
    const before = window.scrollY;
    // 実行・検証: 表の下端に達した後は、要素の中身全体がスクロールする
    await gesture({ target: scroller(), direction: 1 });
    expect(root.scrollTop, name).toBeGreaterThan(0);
    const end = root.scrollHeight - root.clientHeight;
    for (let count = 0; count < 10 && root.scrollTop < end - 1; count += 1) {
      await gesture({ target: element, direction: 1 });
    }
    expectClose({ actual: root.scrollTop, expected: end, label: name });
    const submit = rectOf(part(".mdmark-table-add-submit"));
    expect(submit.top).toBeGreaterThanOrEqual(rectOf(element).top - 1);
    expect(submit.bottom).toBeLessThanOrEqual(rectOf(element).bottom + 1);
    // 実行・検証: 中身全体の下端に達した後も、ページは動かない
    await gesture({ target: element, direction: 1 });
    await gesture({ target: element, direction: 1 });
    expect(window.scrollY, name).toBe(before);
    // 実行・検証: 入力行を閉じる
    part(".mdmark-table-add-cancel").click();
    await nextFrames();
    await expectHeldAtEnds({
      scroller,
      gesture,
      label: `${name}・入力行を閉じた後`,
    });
    // 実行・検証: 行の数が変わると、止めるかを再判定する
    await setRows(3);
    await expectPageScrolled({
      target: many.scroller(),
      gesture,
      label: `${name}・50 行から 3 行`,
    });
    await setRows(50);
    await expectHeldAtEnds({
      scroller: many.scroller,
      gesture,
      label: `${name}・3 行から 50 行`,
    });
  }
});

/** 767px 以下の幅で隠す備考の列を持つ 5 列の定義 */
const noteColumns = (): MdmarkTableColumn[] => [
  ...columns(),
  { key: "note", title: "備考", hideMaxWidth: 767 },
];

/** 全角 120 文字の備考を持つ `R1` からの 500 行 */
const noteRows = (): MdmarkTableRow[] =>
  Array.from({ length: 500 }, (...[, index]) => ({
    key: `R${String(index + 1)}`,
    values: {
      title: `タスク ${String(index + 1)}`,
      state: "進行中",
      owner: "佐藤",
      updated: "2026-11-20",
      note: "備".repeat(120),
    },
  }));

// 狭い幅で隠れている列がある表で、描き直しの後も縦のスクロールの位置を保つ（正常系（要素の高さに収めた表で列を隠した幅のまま代入し直す））
test("test_normal_when_filled_table_assigned_with_hidden_columns", async () => {
  // 準備
  const table = await placeFilled({
    height: FILL_HEIGHT,
    width: 390,
    spec: {
      columns: noteColumns(),
      rows: noteRows(),
      features: {},
      fill: true,
    },
  });
  const { element, part, scroller } = table;
  /** 備考の列の、表示している見出しとセルの数 */
  const shownNotes = (): number =>
    [...element.querySelectorAll('[data-col="4"]')].filter(
      (cell) => cell.getClientRects().length > 0,
    ).length;
  /** 見出し行のすぐ下の行のキー */
  const firstShownKey = (): string | undefined => {
    const { bottom } = rectOf(part("thead"));
    return bodyRows(element).find((row) => rectOf(row).bottom > bottom + 1)
      ?.dataset["key"];
  };
  expect(shownNotes()).toBe(0);
  scroller().scrollTop = 1500;
  await nextFrames();
  const key = firstShownKey();
  const changes: Array<[label: string, spec: () => Record<string, unknown>]> = [
    ["rows", () => ({})],
    ["columns", () => ({ columns: noteColumns() })],
    ["state", () => ({ state: element.state })],
    ["features", () => ({ features: {} })],
  ];
  for (const [label, change] of changes) {
    for (let count = 1; count <= 3; count += 1) {
      // 実行
      await assign({ element, spec: { ...change(), rows: noteRows() } });
      await nextFrames();
      // 検証
      const name = `${label}・${String(count)} 回目`;
      expectClose({
        actual: scroller().scrollTop,
        expected: 1500,
        label: name,
      });
      expect(shownNotes(), name).toBe(0);
      expect(firstShownKey(), name).toBe(key);
    }
  }
  // 実行・検証: 幅を広げると備考の列が出る
  element.style.width = "800px";
  await vi.waitFor(() => {
    expect(shownNotes()).toBeGreaterThan(0);
  });
});

/** 先頭へ戻す確認で、表の中をスクロールする位置（px） */
const RESET_SCROLL = { left: 300, top: 900 };

/** 先頭へ戻す確認の列の定義（担当を編集でき、更新日を文字で絞り込める） */
const resetColumns = (): MdmarkTableColumn[] =>
  fillColumns({
    owner: { editable: true },
    updated: { filter: { type: "text" } },
  });

// scrollPosition.resetKey が変わった場合のみ縦の位置を先頭へ戻し、横の位置とフォーカスを保つ（正常系（先頭へ戻す判定のキーを変える））
test.each([{ isApp: false }, { isApp: true }])(
  "test_normal_when_scroll_reset_key_changed (アプリが行を処理する: $isApp)",
  async ({ isApp }) => {
    // 準備
    const rowsOf = (count: number) => ({
      rows: fillRows(count),
      ...(isApp ? { totalRows: count } : {}),
    });
    const keyOf = (resetKey: string) => ({ scrollPosition: { resetKey } });
    const spec = {
      ...fillSpec(60),
      ...rowsOf(60),
      ...keyOf("a"),
      columns: resetColumns(),
      pageSize: 100,
      ...(isApp ? { rowProcessing: "app" } : {}),
    };
    const table = await placeFilled({
      height: FILL_HEIGHT,
      spec: { ...spec, fill: true },
    });
    const { element, scroller } = table;
    const states = recordStates(element);
    const edits: unknown[] = [];
    element.addEventListener("mdmark-cell-edit", (event) => {
      edits.push(event.detail);
    });
    /** スクロールしてから代入し、代入の後の位置を確認する */
    const check = async ({
      change,
      top,
      label,
    }: {
      change: Parameters<typeof assign>[0]["spec"];
      top: number;
      label: string;
    }): Promise<void> => {
      scroller().scrollTo(RESET_SCROLL);
      await nextFrames();
      expect(scrollOf(table), `${label}（代入の前）`).toEqual(RESET_SCROLL);
      await assign({ element, spec: change });
      await nextFrames();
      expect(scrollOf(table), label).toEqual({ left: RESET_SCROLL.left, top });
    };
    // 実行・検証: resetKey が同じ間は位置を保ち、変わると縦を先頭へ戻す
    await check({ change: rowsOf(40), top: 900, label: "40 行のみ" });
    await check({
      change: { ...rowsOf(60), ...keyOf("b") },
      top: 0,
      label: "60 行と b",
    });
    await check({ change: keyOf("c"), top: 0, label: "c のみ" });
    await check({
      change: { ...rowsOf(61), ...keyOf("c") },
      top: 900,
      label: "61 行と、同じ c の別のオブジェクト",
    });
    // 実行・検証: 40 行目のフォーカスを保ち、行の位置へスクロールしない
    element.focusRow("R40");
    await check({
      change: { ...rowsOf(60), ...keyOf("d"), columns: resetColumns() },
      top: 0,
      label: "列・行と d",
    });
    expect(document.activeElement).toBe(
      bodyRows(element).find(({ dataset }) => dataset["key"] === "R40"),
    );
    await check({
      change: { scrollPosition: undefined },
      top: 0,
      label: "指定の解除",
    });
    await check({ change: keyOf(""), top: 0, label: "空の文字列" });
    expect(states).toEqual([]);
    // 準備: 絞り込みのドロワーで文字を入力する（全ての行に該当する文字）
    find({
      type: HTMLButtonElement,
      root: headOf({ element, key: "updated" }),
      selector: ".mdmark-filter",
    }).click();
    const filter = find({
      type: HTMLInputElement,
      root: openedDrawer(element),
      selector: "input",
    });
    await userEvent.fill(filter, "値");
    await nextFrames();
    states.length = 0;
    for (const { label, change } of [
      { label: "行と e", change: { ...rowsOf(60), ...keyOf("e") } },
      { label: "f のみ", change: keyOf("f") },
    ]) {
      // 実行
      await assign({ element, spec: change });
      await nextFrames();
      // 検証
      expect(openedDrawer(element).contains(filter), label).toBe(true);
      expect(filter.value, label).toBe("値");
      expect(document.activeElement, label).toBe(filter);
    }
    // 準備: 担当のセルを編集中にする
    const cell = cellOf({ element, rowKey: "R3", columnKey: "owner" });
    cell.click();
    const input = find({
      type: HTMLInputElement,
      root: cell,
      selector: "input",
    });
    input.value = "途中";
    // 実行
    await assign({ element, spec: keyOf("g") });
    await nextFrames();
    // 検証
    expect(input.isConnected).toBe(true);
    expect(input.value).toBe("途中");
    expect(document.activeElement).toBe(input);
    expect(edits).toEqual([]);
    expect(states).toEqual([]);
    // 準備: fill を省いた表を配置し、ページと表を横にスクロールする
    const plain = await placeFilled({ spec });
    await prepareScrollPage([defined(plain.element.parentElement)]);
    window.scrollTo(0, 600);
    plain.scroller().scrollLeft = 300;
    await nextFrames();
    const place = () => [window.scrollY, plain.scroller().scrollLeft];
    const before = place();
    // 実行
    await assign({ element: plain.element, spec: keyOf("b") });
    await nextFrames();
    // 検証
    expect(before).toEqual([600, 300]);
    expect(place()).toEqual(before);
  },
);

/** フォーカスの確認の画面の大きさ（px）。表と後ろのボタンの全体が入り、フォーカスを移してもブラウザがスクロールしない */
const FOCUS_VIEWPORT = { width: 1280, height: 1000 };

/** フォーカスの確認の表 */
type FocusTable = {
  /** 失敗したときに出す、表の種類 */
  label: string;
  element: PagedElement;
  isApp: boolean;
  isPressable: boolean;
};

/** 行を処理する側と、行を押せるかの 4 通り */
const FOCUS_PATTERNS = [
  { isApp: false, isPressable: true },
  { isApp: false, isPressable: false },
  { isApp: true, isPressable: true },
  { isApp: true, isPressable: false },
];

/** 操作の列に配置する要素を、行のデータから作る関数 */
type ActionRender = (args: { row: MdmarkTableRow }) => Node;

/** 文字のボタン */
const buttonOf = (text: string): HTMLButtonElement => {
  const button = document.createElement("button");
  button.textContent = text;
  return button;
};

/** 担当の列を編集でき、操作の列を持つ 5 列の定義 */
const focusColumns = ({
  isApp,
  render,
  overrides = {},
}: {
  isApp: boolean;
  render: ActionRender;
  overrides?: Parameters<typeof columns>[0];
}): MdmarkTableColumn[] => [
  ...columns({
    state: {
      filter: {
        type: "select",
        ...(isApp ? { options: ["未着手", "進行中", "完了"] } : {}),
      },
    },
    owner: { editable: true },
    ...overrides,
  }),
  { key: "action", title: "操作", render },
];

/** 行の代入の指定（アプリが行を処理する表には、行の数も指定する） */
const rowsSpec = ({
  table,
  data,
}: {
  table: { isApp: boolean };
  data: MdmarkTableRow[];
}): { rows: MdmarkTableRow[]; totalRows?: number } => ({
  rows: data,
  ...(table.isApp ? { totalRows: data.length } : {}),
});

/** 4 通りの表を、1 つのページに並べて描く（`createRender` は表ごとに呼ぶ） */
const placeFocusTables = async ({
  createRender,
  overrides,
  extraFeatures = {},
  data = rows(),
}: {
  createRender: () => ActionRender;
  overrides?: Parameters<typeof columns>[0];
  extraFeatures?: MdmarkTableFeatures;
  data?: MdmarkTableRow[];
}): Promise<(FocusTable & { redrawSpec: () => object })[]> => {
  const tables = [];
  for (const { isApp, isPressable } of FOCUS_PATTERNS) {
    const element = await placePagedTable();
    const render = createRender();
    const redrawSpec = (): object => ({
      columns: focusColumns({
        isApp,
        render,
        ...(overrides ? { overrides } : {}),
      }),
    });
    await assign({
      element,
      spec: {
        ...redrawSpec(),
        ...rowsSpec({ table: { isApp }, data }),
        ...(isApp ? { rowProcessing: "app" } : {}),
        features: isPressable
          ? features(extraFeatures)
          : unpressable(extraFeatures),
      },
    });
    tables.push({
      label: `${isApp ? "app" : "element"}・行を${isPressable ? "押せる" : "押せない"}表`,
      element,
      isApp,
      isPressable,
      redrawSpec,
    });
  }
  return tables;
};

/** 行の本文で Tab の対象になるもの（行を押せる表では行、行を押せない表では担当のセル） */
const homeOf = ({
  table,
  rowKey,
}: {
  table: FocusTable;
  rowKey: string;
}): HTMLElement => {
  const cell = cellOf({ element: table.element, rowKey, columnKey: "owner" });
  return table.isPressable ? defined(cell.closest("tr")) : cell;
};

/** 行の操作の列の要素の並び */
const actionsOf = ({
  element,
  rowKey,
}: {
  element: Element;
  rowKey: string;
}): HTMLElement[] => [
  ...cellOf({
    element,
    rowKey,
    columnKey: "action",
  }).querySelectorAll<HTMLElement>("a, button, input"),
];

/** 行の操作の列の最初の要素 */
const actionOf = ({
  table,
  rowKey,
}: {
  table: FocusTable;
  rowKey: string;
}): HTMLElement => defined(actionsOf({ element: table.element, rowKey })[0]);

/** 表のスクロールする要素 */
const scrollerOf = (element: Element): HTMLElement =>
  find({ type: HTMLElement, root: element, selector: ".mdmark-table-scroll" });

/** 要素がフォーカスを持ち、ページにあることを確認する */
const expectActive = ({
  target,
  label,
}: {
  target: Element;
  label: string;
}): void => {
  expect(target.isConnected, label).toBe(true);
  expect(document.activeElement, label).toBe(target);
};

/** 本文の行かセルが、ただ 1 つの Tab の対象であることを確認する */
const expectOnlyStop = ({
  table,
  rowKey,
}: {
  table: FocusTable;
  rowKey: string;
}): void => {
  const stops = focusTargets(table.element);
  expect(stops, table.label).toHaveLength(1);
  expect(stops[0], table.label).toBe(homeOf({ table, rowKey }));
};

/** 担当のセルの編集を始め、値を入力する */
const editOwner = async ({
  element,
  rowKey,
  value,
}: {
  element: Element;
  rowKey: string;
  value: string;
}): Promise<void> => {
  cellOf({ element, rowKey, columnKey: "owner" }).click();
  await userEvent.fill(
    find({
      type: HTMLInputElement,
      root: cellOf({ element, rowKey, columnKey: "owner" }),
      selector: "input",
    }),
    value,
  );
};

/** 担当の値を変えた行の並び */
const withOwner = ({
  data,
  key,
  value,
}: {
  data: MdmarkTableRow[];
  key: string;
  value: string;
}): MdmarkTableRow[] =>
  data.map((row) =>
    row.key === key ? { ...row, values: { ...row.values, owner: value } } : row,
  );

/** 画面の大きさを変えて実行し、終えたら戻す */
const withFocusViewport = async (run: () => Promise<void>): Promise<void> => {
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(FOCUS_VIEWPORT.width, FOCUS_VIEWPORT.height);
  try {
    await run();
  } finally {
    window.scrollTo(0, 0);
    await page.viewport(original.width, original.height);
  }
};

/** ページと表のスクロールの位置 */
const scrollPlaces = (element: Element): number[] => [
  window.scrollX,
  window.scrollY,
  scrollerOf(element).scrollLeft,
];

// 値を確定するたびに rows を代入し直しても、編集したセルか移った先の要素のフォーカスを保つ（正常系（セルの編集の確定で行を代入し直す））
test("test_normal_when_rows_assigned_on_cell_edit", async () => {
  await withFocusViewport(async () => {
    // 準備
    const tables = await placeFocusTables({
      createRender: () => () => buttonOf("確認"),
    });
    const outside = placeButton({
      element: defined(tables.at(-1)).element,
      place: "after",
    });
    for (const table of tables) {
      const { element, label } = table;
      const owner = { element, rowKey: "R2", columnKey: "owner" };
      const edits: MdmarkTableCellEditDetail[] = [];
      let data = rows();
      // 確定と Tab キーによるブラウザのスクロールを含めないよう、行を更新する処理の直前と直後の位置を比べる
      const places: { before: number[]; after: number[] }[] = [];
      element.addEventListener("mdmark-cell-edit", ({ detail }) => {
        edits.push(detail);
        data = withOwner({ data, key: detail.key, value: detail.value });
        let before: number[] = [];
        queueMicrotask(() => {
          before = scrollPlaces(element);
        });
        element.rows = data;
        queueMicrotask(() => {
          places.push({ before, after: scrollPlaces(element) });
        });
      });
      element.scrollIntoView({ block: "start" });
      await nextFrames();
      // 実行: 値を変えて Enter を押す
      await editOwner({ element, rowKey: "R2", value: "担当1" });
      await userEvent.keyboard("{Enter}");
      await settle();
      // 検証
      expectActive({ target: homeOf({ table, rowKey: "R2" }), label });
      expectOnlyStop({ table, rowKey: "R2" });
      expect(cellOf(owner).textContent, label).toBe("担当1");
      // 実行: 値を変えて Tab を押す
      await editOwner({ element, rowKey: "R2", value: "担当2" });
      await userEvent.keyboard("{Tab}");
      await settle();
      // 検証
      expectActive({ target: actionOf({ table, rowKey: "R2" }), label });
      expect(cellOf(owner).textContent, label).toBe("担当2");
      // 実行: 値を変えて、表の後ろのボタンを押す
      await editOwner({ element, rowKey: "R2", value: "担当3" });
      await userEvent.click(outside);
      await settle();
      // 検証
      expectActive({ target: outside, label });
      expectOnlyStop({ table, rowKey: "R2" });
      expect(cellOf(owner).textContent, label).toBe("担当3");
      expect(
        edits.map(({ value }) => value),
        label,
      ).toEqual(["担当1", "担当2", "担当3"]);
      expect(places, label).toHaveLength(3);
      for (const { before, after } of places) {
        expect(after, label).toEqual(before);
      }
      // 実行: 編集中に、同じ内容の rows を代入する
      element.scrollIntoView({ block: "start" });
      await nextFrames();
      await editOwner({ element, rowKey: "R3", value: "編集中" });
      const placesInEdit = scrollPlaces(element);
      await assign({ element, spec: { rows: structuredClone(data) } });
      // 検証
      expect(element.querySelector("tbody input"), label).toBeNull();
      expect(cellOf({ ...owner, rowKey: "R3" }).textContent, label).toBe(
        "佐藤",
      );
      expect(edits, label).toHaveLength(3);
      expectActive({ target: homeOf({ table, rowKey: "R3" }), label });
      expect(scrollPlaces(element), label).toEqual(placesInEdit);
    }
  });
});

/** 名前から操作の列の要素を作る。`詳細` はリンク、`!` で始まる名前は無効のボタン、`img:` は画像の代替の文字のみのボタン、`input:` は名前の無い入力欄、`keep:` は前と同じ要素、ほかはボタン（空の名前を含む） */
const createNamedRender = (): ActionRender => {
  const kept = new Map<string, HTMLElement>();
  const makers: [string, (name: string) => HTMLElement][] = [
    [
      "詳細",
      () => {
        const link = document.createElement("a");
        link.href = "#detail";
        link.textContent = "詳細";
        return link;
      },
    ],
    [
      "!",
      (name) => {
        const button = buttonOf(name);
        button.disabled = true;
        return button;
      },
    ],
    [
      "img:",
      (name) => {
        const button = buttonOf("");
        const image = document.createElement("img");
        image.alt = name;
        button.append(image);
        return button;
      },
    ],
    ["input:", () => document.createElement("input")],
    [
      "keep:",
      (name) => {
        const element = kept.get(name) ?? buttonOf(name);
        kept.set(name, element);
        return element;
      },
    ],
  ];
  const elementFor = (name: string): HTMLElement => {
    const [prefix, make] = makers.find(([start]) => name.startsWith(start)) ?? [
      "",
      buttonOf,
    ];
    return make(name.slice(prefix.length));
  };
  return ({ row }) => {
    const group = document.createElement("span");
    const names = row.values["buttons"];
    group.append(...(Array.isArray(names) ? names : []).map(elementFor));
    return group;
  };
};

/** `R2` の操作の列の要素の名前を指定した 5 行 */
const rowsWithButtons = (buttons: string[]): MdmarkTableRow[] =>
  rows().map((row) =>
    row.key === "R2" ? { ...row, values: { ...row.values, buttons } } : row,
  );

/** 代入の前の名前とフォーカスを持つ順番、代入の後の名前とフォーカスを持つ順番（`null` は行か担当のセル） */
const CONTENT_CASES: {
  before: string[];
  from: number;
  after: string[];
  to: number | null;
}[] = [
  { before: ["着手", "削除"], from: 0, after: ["削除", "着手"], to: 1 },
  { before: ["詳細", "削除"], from: 0, after: ["削除", "詳細"], to: 1 },
  { before: ["開く", "削除"], from: 0, after: ["閉じる", "削除"], to: 0 },
  { before: ["着手", "削除"], from: 0, after: ["削除"], to: null },
  { before: ["着手", "削除"], from: 0, after: ["削除", "復元"], to: null },
  { before: ["着手", "削除"], from: 0, after: ["!着手", "削除"], to: null },
  { before: ["削除", "削除"], from: 1, after: ["削除", "削除"], to: 1 },
  { before: ["img:編集", "img:削除"], from: 0, after: ["img:削除"], to: null },
  { before: ["", ""], from: 0, after: [""], to: null },
  { before: ["input:", "input:"], from: 1, after: ["input:", "input:"], to: 1 },
];

// セルの中の要素のフォーカスを対応する要素へ戻し、別の操作のボタンへ移さない（正常系（セルの中の要素のフォーカスを行の代入の後も保つ））
test("test_normal_when_cell_content_focus_kept", async () => {
  // 準備
  const tables = await placeFocusTables({ createRender: createNamedRender });
  const clicks = vi.fn();
  for (const table of tables) {
    const { element } = table;
    element.addEventListener("mdmark-row-click", clicks);
    const contents = (): HTMLElement[] => actionsOf({ element, rowKey: "R2" });
    for (const { before, from, after, to } of CONTENT_CASES) {
      const label = `${table.label}: ${before.join("・")} → ${after.join("・")}`;
      await assign({ element, spec: { rows: rowsWithButtons(before) } });
      const focused = defined(contents()[from]);
      focused.focus();
      expectActive({ target: focused, label });
      // 実行
      await assign({ element, spec: { rows: rowsWithButtons(after) } });
      // 検証
      expect(contents(), label).toHaveLength(after.length);
      expectActive({
        target:
          to === null
            ? homeOf({ table, rowKey: "R2" })
            : defined(contents()[to]),
        label,
      });
    }
    // 実行・検証: render が代入の前と同じ要素を返却する
    const kept = ["keep:着手", "削除"];
    await assign({ element, spec: { rows: rowsWithButtons(kept) } });
    const same = defined(contents()[0]);
    same.focus();
    await assign({ element, spec: { rows: rowsWithButtons(kept) } });
    expect(contents()[0], table.label).toBe(same);
    expectActive({ target: same, label: table.label });
  }
  expect(clicks).not.toHaveBeenCalled();
  clearPlaced();
  // 準備: 編集できる列を持たない、行を押せない表
  const readOnly = await placeFocusTables({
    createRender: createNamedRender,
    overrides: { owner: {} },
    data: rowsWithButtons(["着手", "削除"]),
  });
  for (const { element, label } of readOnly.filter(
    ({ isPressable }) => !isPressable,
  )) {
    defined(actionsOf({ element, rowKey: "R2" })[0]).focus();
    // 実行
    await assign({ element, spec: { rows: rowsWithButtons(["削除"]) } });
    // 検証
    expectActive({ target: scrollerOf(element), label });
  }
});

/** 行のデータの値から、名前に行の値を含む削除のボタンを作る */
const renderDelete: ActionRender = ({ row }) =>
  buttonOf(`${String(row.values["title"])}を削除`);

/** キーの行を除いた 5 行 */
const rowsWithout = (...keys: string[]): MdmarkTableRow[] =>
  rows().filter(({ key }) => !keys.includes(key));

/** キーの行の値を変えた 5 行 */
const rowsWith = ({
  keys,
  values,
}: {
  keys: string[];
  values: MdmarkTableRow["values"];
}): MdmarkTableRow[] =>
  rows().map((row) =>
    keys.includes(row.key)
      ? { ...row, values: { ...row.values, ...values } }
      : row,
  );

/** フォーカスを持つ要素の種類（操作の列のボタンと、行か担当のセル） */
const FOCUS_KINDS = [
  { kind: "ボタン", targetOf: actionOf },
  { kind: "行かセル", targetOf: homeOf },
];

// フォーカスを持つ行が表示されなくなると、次の行、無ければ前の行の同じ列の要素へフォーカスを移す（正常系（フォーカスを持つ行が表示されなくなる））
test("test_normal_when_focused_row_disappears", async () => {
  const place = () => placeFocusTables({ createRender: () => renderDelete });
  for (const { kind, targetOf } of FOCUS_KINDS) {
    /** 行の要素にフォーカスを移し、行を代入して、移った先の行を確認する */
    const expectMoved = async ({
      table,
      from,
      data,
      to,
    }: {
      table: FocusTable;
      from: string;
      data: MdmarkTableRow[];
      to: string;
    }): Promise<void> => {
      targetOf({ table, rowKey: from }).focus();
      await assign({ element: table.element, spec: rowsSpec({ table, data }) });
      expectActive({
        target: targetOf({ table, rowKey: to }),
        label: `${table.label}の${kind}: ${from} → ${to}`,
      });
    };
    for (const table of await place()) {
      const { element, label } = table;
      // 実行・検証: 途中の行、末尾の行の順に除く
      await expectMoved({
        table,
        from: "R2",
        data: rowsWithout("R2"),
        to: "R3",
      });
      await expectMoved({
        table,
        from: "R5",
        data: rowsWithout("R2", "R5"),
        to: "R4",
      });
      // 実行・検証: 空の行
      await assign({ element, spec: rowsSpec({ table, data: [] }) });
      expectActive({ target: scrollerOf(element), label });
      // 実行・検証: 続く 2 行を同時に除く
      await assign({ element, spec: rowsSpec({ table, data: rows() }) });
      await expectMoved({
        table,
        from: "R2",
        data: rowsWithout("R2", "R3"),
        to: "R4",
      });
    }
    clearPlaced();
    const byElement = async (): Promise<FocusTable[]> =>
      (await place()).filter(({ isApp }) => !isApp);
    for (const table of await byElement()) {
      // 実行・検証: 状態を絞り込み、フォーカスを持つ行を絞り込みから外す
      filterState({ element: table.element, value: "進行中" });
      closePanels();
      await expectMoved({
        table,
        from: "R2",
        data: rowsWith({ keys: ["R2"], values: { state: "完了" } }),
        to: "R3",
      });
      expect(shownKeys(table.element), table.label).toEqual(["R3"]);
    }
    clearPlaced();
    for (const table of await byElement()) {
      // 実行・検証: 更新日で並べ替え、フォーカスを持つ行の並びの位置を変える
      pressUpdatedSort(table.element);
      expect(shownKeys(table.element), table.label).toEqual(KEYS_BY_UPDATED);
      await expectMoved({
        table,
        from: "R2",
        data: rowsWith({ keys: ["R2"], values: { updated: "2026-11-01" } }),
        to: "R2",
      });
      expect(shownKeys(table.element), table.label).toEqual([
        "R5",
        "R1",
        "R3",
        "R4",
        "R2",
      ]);
    }
    clearPlaced();
    for (const table of await byElement()) {
      // 実行・検証: 1 ページ 2 行の表で、1 ページ目の末尾の行を除く
      await assign({ element: table.element, spec: { pageSize: 2 } });
      await expectMoved({
        table,
        from: "R2",
        data: rowsWithout("R2"),
        to: "R3",
      });
      expect(pagedKeys(table.element), table.label).toEqual(["R1", "R3"]);
      expect(pagerText(table.element).page, table.label).toBe("1 / 2");
    }
    clearPlaced();
  }
  // 検証: 行か担当のセルは、Tab の対象にもなる
  for (const table of await place()) {
    const { element } = table;
    for (const { from, data, to } of [
      { from: "R2", data: rowsWithout("R2"), to: "R3" },
      { from: "R5", data: rowsWithout("R2", "R5"), to: "R4" },
    ]) {
      homeOf({ table, rowKey: from }).focus();
      await assign({ element, spec: rowsSpec({ table, data }) });
      expectOnlyStop({ table, rowKey: to });
    }
  }
  clearPlaced();
  // 実行・検証: 行を押せない表で、次の行を編集できない
  for (const table of (await place()).filter(
    ({ isPressable }) => !isPressable,
  )) {
    const { element, label } = table;
    homeOf({ table, rowKey: "R2" }).focus();
    const data = rowsWithout("R2").map((row) =>
      row.key === "R3" ? { ...row, editable: false } : row,
    );
    await assign({ element, spec: rowsSpec({ table, data }) });
    expectActive({ target: homeOf({ table, rowKey: "R4" }), label });
  }
});

/** 状態の絞り込みの、開いているドロワーの選択肢 */
const stateCheckboxes = (element: Element): HTMLInputElement[] => [
  ...openedDrawer(element).querySelectorAll<HTMLInputElement>(
    "input[type=checkbox]",
  ),
];

/** 状態の絞り込みの選択肢の、値・選択・フォーカス */
const stateChoices = (element: Element) => {
  const boxes = stateCheckboxes(element);
  return {
    values: boxes.map(({ value }) => value),
    checked: boxes.filter((box) => box.checked).map(({ value }) => value),
    focused: boxes
      .filter((box) => box === document.activeElement)
      .map(({ value }) => value),
  };
};

/** 状態の選択肢にフォーカスを移して押す */
const chooseState = ({
  element,
  value,
}: {
  element: Element;
  value: string;
}): void => {
  const box = defined(
    stateCheckboxes(element).find((input) => input.value === value),
  );
  box.focus();
  box.click();
};

// rowProcessing を省いた表の行を代入し直しても、開いているドロワー・メニュー・パネル・入力行と、入力中の文字・フォーカスを保つ（正常系（表の操作の途中で行を代入し直す））
test.each([
  { name: "行を押せる表", extra: {} },
  { name: "行を押せない表", extra: { rowpress: { enabled: false } } },
])(
  "test_normal_when_rows_assigned_during_table_operation",
  async ({ extra }) => {
    // 準備: 全てのタイトルが ab を含む 5 行
    const element = await placePagedTable();
    const states = recordStates(element);
    /** 指定したキーの行の状態を変えた 5 行 */
    const dataWith = (changed: Record<string, string> = {}): MdmarkTableRow[] =>
      rows().map(({ key, values }) => ({
        key,
        values: {
          ...values,
          title: `${String(values["title"])}ab`,
          state: changed[key] ?? defined(values["state"]),
        },
      }));
    await assign({
      element,
      spec: {
        columns: columns({ title: { filter: { type: "text" } } }),
        rows: dataWith(),
        features: features({ add: { keyTitle: "行のキー" }, ...extra }),
        pageSize: 2,
      },
    });
    const table = tablesIn(element)[0];
    /** 同じ 5 行を代入し、状態を送信せずに行のみを更新したことを確認する */
    const replaceSame = async (): Promise<void> => {
      // 直前の操作の送信を終えてから数える
      await settle();
      states.length = 0;
      await assign({ element, spec: { rows: dataWith() } });
      expect(states).toEqual([]);
      expect(tablesIn(element)[0]).toBe(table);
    };
    // 実行: 更新日の見出しを押して代入する
    const sort = find({
      type: HTMLButtonElement,
      root: headOf({ element, key: "updated" }),
      selector: ".mdmark-sort",
    });
    sort.focus();
    sort.click();
    await replaceSame();
    // 検証
    expectActive({ target: sort, label: "見出し" });
    expect(headOf({ element, key: "updated" }).getAttribute("aria-sort")).toBe(
      "descending",
    );
    expect(shownKeys(element)).toEqual(KEYS_BY_UPDATED);
    // 実行: タイトルの絞り込みに 1 文字を入力して代入する
    const titleDrawer = openFilter({ element, key: "title" });
    const keyword = find({
      type: HTMLInputElement,
      root: titleDrawer,
      selector: "input[type=text]",
    });
    keyword.focus();
    await userEvent.keyboard("a");
    await replaceSame();
    // 検証
    expect(titleDrawer.hidden).toBe(false);
    expectActive({ target: keyword, label: "キーワードの入力欄" });
    expect(keyword.value).toBe("a");
    expect(keyword.selectionStart).toBe(1);
    await userEvent.keyboard("b");
    expect(keyword.value).toBe("ab");
    closePanels();
    // 実行: 進行中 を選び、R5 の状態を 保留 に変えた行を代入する
    const stateDrawer = openFilter({ element, key: "state" });
    chooseState({ element, value: "進行中" });
    await assign({ element, spec: { rows: dataWith({ R5: "保留" }) } });
    // 検証
    expect(stateDrawer.hidden).toBe(false);
    expect(stateChoices(element)).toEqual({
      values: ["未着手", "進行中", "完了", "保留"],
      checked: ["進行中"],
      focused: ["進行中"],
    });
    // 実行・検証: 選んだ値の行を全て別の値に変えると、選択が外れて次の選択肢へ移る
    await assign({
      element,
      spec: { rows: dataWith({ R2: "完了", R3: "完了", R5: "保留" }) },
    });
    expect(stateChoices(element)).toEqual({
      values: ["未着手", "完了", "保留"],
      checked: [],
      focused: ["完了"],
    });
    // 実行・検証: 末尾の選択肢が無くなると、前の選択肢へ移る
    chooseState({ element, value: "保留" });
    await assign({
      element,
      spec: { rows: dataWith({ R2: "完了", R3: "完了" }) },
    });
    expect(stateChoices(element)).toEqual({
      values: ["未着手", "完了"],
      checked: [],
      focused: ["完了"],
    });
    expect(shownKeys(element)).toHaveLength(5);
    closePanels();
    // 実行: 次へを押して代入する
    const next = pagerButton({ element, action: "next" });
    next.focus();
    next.click();
    expect(pagerText(element).page).toBe("2 / 3");
    await replaceSame();
    // 検証
    expectActive({ target: next, label: "次へ" });
    expect(pagerText(element).page).toBe("2 / 3");
    // 実行: 表のメニューを開いて代入する
    find({
      type: HTMLButtonElement,
      root: element,
      selector: "button.mdmark-table-menu",
    }).click();
    const menu = find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-table-menu-panel",
    });
    const settingsItem = find({
      type: HTMLButtonElement,
      root: menu,
      selector: '[data-action="settings"]',
    });
    settingsItem.focus();
    await replaceSame();
    // 検証
    expect(menu.hidden).toBe(false);
    expectActive({ target: settingsItem, label: "テーブル設定の項目" });
    closePanels();
    // 実行: テーブル設定のパネルで担当の列を隠して代入する
    const item = openSettings(element);
    const eye = item({ column: 2, selector: ".mdmark-table-settings-eye" });
    eye.focus();
    eye.click();
    await replaceSame();
    // 検証
    expect(
      find({
        type: HTMLElement,
        root: element,
        selector: ".mdmark-table-settings",
      }).hidden,
    ).toBe(false);
    expectActive({ target: eye, label: "担当の列の表示のボタン" });
    expect(shownColumnKeys(element)).toEqual(["title", "state", "updated"]);
    closePanels();
    // 実行: 行の追加の入力行に行のキーを入力して代入する
    find({
      type: HTMLButtonElement,
      root: element,
      selector: ".mdmark-table-add-button",
    }).click();
    const keyInput = find({
      type: HTMLInputElement,
      root: element,
      selector: ".mdmark-table-add-key",
    });
    await userEvent.fill(keyInput, "T-1");
    await replaceSame();
    // 検証
    expectActive({ target: keyInput, label: "行のキーの入力欄" });
    expect(keyInput.value).toBe("T-1");
    // 実行: 既にあるキーの誤りを出して代入する
    await userEvent.fill(keyInput, "R1");
    await userEvent.keyboard("{Enter}");
    const errorText = (): string =>
      find({
        type: Element,
        root: element,
        selector: ".mdmark-table-add-error",
      }).textContent;
    const message =
      "行のキー R1 は既にあるため追加できませんでした。別のキーを入力してください。";
    expect(errorText()).toBe(message);
    // 誤りを出すと入力行を作り直すため、作り直した入力欄が代入の後も残ることを確認する
    const invalidInput = find({
      type: HTMLInputElement,
      root: element,
      selector: ".mdmark-table-add-key",
    });
    await replaceSame();
    // 検証
    expect(errorText()).toBe(message);
    expect(invalidInput.value).toBe("R1");
    expectActive({ target: invalidInput, label: "誤りのある行のキーの入力欄" });
  },
);

// 表を描き直す代入でも本文の要素のフォーカスを戻し、閉じたドロワーなどのフォーカスは開くボタンへ移す（正常系（行とほかの指定を同時に代入し直してもフォーカスを保つ））
test("test_normal_when_rows_assigned_with_columns", async () => {
  // 準備
  const tables = await placeFocusTables({
    createRender: () => () => buttonOf("確認"),
    overrides: {
      title: { filter: { type: "text" } },
      owner: { editable: true },
    },
    extraFeatures: { add: { keyTitle: "行のキー" } },
  });
  const outside = placeButton({
    element: defined(tables.at(-1)).element,
    place: "after",
  });
  for (const table of tables) {
    const { element, label, redrawSpec } = table;
    let data = rows();
    element.addEventListener("mdmark-cell-edit", ({ detail }) => {
      data = withOwner({ data, key: detail.key, value: detail.value });
      Object.assign(element, redrawSpec(), { rows: data });
    });
    /** 同じ内容の新しい列の定義と行を代入し、表を描き直したことを確認する */
    const redraw = async (): Promise<void> => {
      const previous = tablesIn(element)[0];
      await assign({
        element,
        spec: { ...redrawSpec(), rows: structuredClone(data) },
      });
      expect(tablesIn(element)[0], label).not.toBe(previous);
    };
    const partOf = (selector: string): HTMLElement =>
      find({ type: HTMLElement, root: element, selector });
    const updatedSort = (): HTMLElement =>
      find({
        type: HTMLElement,
        root: headOf({ element, key: "updated" }),
        selector: ".mdmark-sort",
      });
    // 実行: 値を変えて Enter を押す
    await editOwner({ element, rowKey: "R2", value: "担当1" });
    await userEvent.keyboard("{Enter}");
    await settle();
    // 検証
    expect(
      cellOf({ element, rowKey: "R2", columnKey: "owner" }).textContent,
      label,
    ).toBe("担当1");
    expectActive({ target: homeOf({ table, rowKey: "R2" }), label });
    // 実行・検証: 描き直した後の、同じ役割の要素へ戻す
    for (const targetOf of [
      () => actionOf({ table, rowKey: "R2" }),
      updatedSort,
      () => partOf(".mdmark-table-add-button"),
    ]) {
      targetOf().focus();
      await redraw();
      expectActive({ target: targetOf(), label });
    }
    // 実行・検証: 表の外がフォーカスを持つ間は、フォーカスを移さない
    outside.focus();
    await redraw();
    expectActive({ target: outside, label });
    // 実行: タイトルの絞り込みを開いて入力し、代入する（見出しが画面の外へ出るとドロワーは閉じるため、画面に入れてから開く）
    element.scrollIntoView({ block: "start" });
    await nextFrames();
    openFilter({ element, key: "title" });
    await userEvent.keyboard("a");
    const { filters } = defined(element.state);
    const keys = shownKeys(element);
    expect(filters, label).toHaveProperty("title");
    await redraw();
    // 検証
    expect(
      element.querySelector(".mdmark-filter-drawer:not([hidden])"),
      label,
    ).toBeNull();
    expectActive({
      target: find({
        type: HTMLElement,
        root: headOf({ element, key: "title" }),
        selector: ".mdmark-filter",
      }),
      label,
    });
    expect(element.state?.filters, label).toEqual(filters);
    expect(shownKeys(element), label).toEqual(keys);
    // 実行: 行の追加の入力行を開いて代入する
    partOf(".mdmark-table-add-button").click();
    partOf(".mdmark-table-add-key").focus();
    await redraw();
    // 検証
    expect(element.querySelector(".mdmark-table-add-input"), label).toBeNull();
    expectActive({ target: partOf(".mdmark-table-add-button"), label });
  }
  clearPlaced();
  // 準備: rowProcessing が element の表
  const byElement = (
    await placeFocusTables({ createRender: () => () => buttonOf("確認") })
  ).filter(({ isApp }) => !isApp);
  for (const table of byElement) {
    const { element, label } = table;
    homeOf({ table, rowKey: "R2" }).focus();
    const previous = tablesIn(element)[0];
    // 実行: 更新日に文字列の配列を持つ行のみを代入する
    await assign({
      element,
      spec: {
        rows: rowsWith({
          keys: ["R1"],
          values: { updated: ["2026-11-20", "2026-11-21"] },
        }),
      },
    });
    // 検証: 列の扱いが変わるため、表を描き直す
    expect(tablesIn(element)[0], label).not.toBe(previous);
    expectActive({ target: homeOf({ table, rowKey: "R2" }), label });
  }
});

/** 届いた順の記録（`edit` はセルの編集、`row` は行の押下、`state` は表の状態の変化、`click` はボタンとリンク） */
type PressLog = string[];

/** 編集中の押下を確認する表 */
type PressTable = FocusTable & {
  log: PressLog;
  save: HTMLButtonElement;
  /** 今の行のデータ */
  data: () => MdmarkTableRow[];
  /** セルの編集の受け取りの中で呼ぶ処理を差し替える */
  setOnEdit: (run: (next: MdmarkTableRow[]) => void) => void;
  /** 行のデータを始めの内容に戻し、記録を空にする */
  reset: () => Promise<void>;
  /** 列の定義（呼ぶたびに同じ内容の新しい値を作る） */
  redrawSpec: () => object;
};

/** 4 通りの表と、それぞれの後ろの `保存` のボタンを配置し、届いたイベントを記録する */
const placePressTables = async (): Promise<PressTable[]> => {
  const logs = new Map<string, PressLog>();
  const tables = await placeFocusTables({
    data: shortRows(),
    createRender: () => {
      const log: PressLog = [];
      logs.set(String(logs.size), log);
      return ({ row }) => {
        const button = buttonOf("確認");
        const link = document.createElement("a");
        link.href = "#detail";
        link.textContent = "詳細";
        for (const target of [button, link]) {
          target.addEventListener("click", (event) => {
            event.preventDefault();
            log.push(`click ${row.key}`);
          });
        }
        const group = document.createElement("span");
        group.append(button, " ", link);
        return group;
      };
    },
  });
  return tables.map((...[table, index]) => {
    const { element } = table;
    const log = defined(logs.get(String(index)));
    const save = placeButton({ element, place: "after" });
    save.textContent = "保存";
    save.addEventListener("click", () => {
      log.push("click 保存");
    });
    let data = shortRows();
    let onEdit: (next: MdmarkTableRow[]) => void = () => {};
    element.addEventListener("mdmark-cell-edit", ({ detail }) => {
      log.push(`edit ${detail.key} ${detail.value}`);
      data = withOwner({ data, key: detail.key, value: detail.value });
      onEdit(data);
    });
    element.addEventListener("mdmark-row-click", ({ detail }) => {
      log.push(`row ${detail.key}`);
    });
    element.addEventListener("mdmark-table-state", () => {
      log.push("state");
    });
    return {
      ...table,
      log,
      save,
      data: () => data,
      setOnEdit: (run) => {
        onEdit = run;
      },
      reset: async () => {
        data = shortRows();
        await assign({ element, spec: rowsSpec({ table, data }) });
        log.length = 0;
      },
    };
  });
};

/** 値を確定する受け取りの中で代入するもの */
const PRESS_ASSIGNS = ["rows", "columns", "none"] as const;

/** 編集中に押す要素。`logged` は、セルの編集の後に届く記録 */
type PressTarget = {
  name: string;
  find: (table: PressTable) => HTMLElement;
  logged: (table: PressTable) => string[];
  /** 押した要素か、対応する要素がフォーカスを持つか */
  keepsFocus: boolean;
};

/** 行の確認のボタンか詳細のリンク */
const pressAction = ({
  rowKey,
  position,
}: {
  rowKey: string;
  position: number;
}): PressTarget => ({
  name: `${rowKey} の${position === 0 ? "ボタン" : "リンク"}`,
  find: ({ element }) => defined(actionsOf({ element, rowKey })[position]),
  logged: () => [`click ${rowKey}`],
  keepsFocus: true,
});

const PRESS_TARGETS: PressTarget[] = [
  ...["R1", "R2", "R3"].map((rowKey) => pressAction({ rowKey, position: 0 })),
  pressAction({ rowKey: "R3", position: 1 }),
  {
    name: "保存",
    find: ({ save }) => save,
    logged: () => ["click 保存"],
    keepsFocus: true,
  },
  {
    name: "R4 の担当",
    find: ({ element }) =>
      cellOf({ element, rowKey: "R4", columnKey: "owner" }),
    logged: () => [],
    keepsFocus: false,
  },
  {
    name: "R4 のタイトル",
    find: ({ element }) =>
      cellOf({ element, rowKey: "R4", columnKey: "title" }),
    logged: ({ isPressable }) => (isPressable ? ["row R4"] : []),
    keepsFocus: false,
  },
  {
    name: "更新日の見出し",
    find: ({ element }) =>
      find({
        type: HTMLButtonElement,
        root: headOf({ element, key: "updated" }),
        selector: ".mdmark-sort",
      }),
    logged: () => ["state"],
    keepsFocus: true,
  },
];

/** 担当のセルの入力欄（無ければ `null`） */
const ownerInput = ({
  element,
  rowKey,
}: {
  element: Element;
  rowKey: string;
}): HTMLInputElement | null =>
  cellOf({ element, rowKey, columnKey: "owner" }).querySelector("input");

/** 押した操作の処理と、待った後の描画を終えるまで待つ */
const settlePress = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 20));

/** `R2` の担当の編集を始め、`value` があれば入力する */
const startOwnerEdit = ({
  element,
  value,
}: {
  element: Element;
  value: string | undefined;
}): void => {
  cellOf({ element, rowKey: "R2", columnKey: "owner" }).click();
  const input = defined(ownerInput({ element, rowKey: "R2" }));
  if (value !== undefined) {
    input.value = value;
  }
};

/** `R2` の担当を編集してから 1 つの要素を押し、記録・フォーカス・セルの表示を確認する */
const checkPress = async ({
  table,
  target,
  assigned,
  value,
}: {
  table: PressTable;
  target: PressTarget;
  assigned: (typeof PRESS_ASSIGNS)[number];
  value: string | undefined;
}): Promise<void> => {
  const { element, log } = table;
  const label = `${table.label}・${target.name}・${assigned}・${value === undefined ? "変えない" : "変える"}`;
  // 準備
  table.setOnEdit((data) => {
    if (assigned !== "none") {
      Object.assign(element, {
        ...rowsSpec({ table, data }),
        ...(assigned === "columns" ? table.redrawSpec() : {}),
      });
    }
  });
  await table.reset();
  const sorted = headOf({ element, key: "updated" }).ariaSort;
  startOwnerEdit({ element, value });
  // 実行
  await pressCenter(target.find(table));
  await settlePress();
  // 検証
  expect(log, label).toEqual([
    ...(value === undefined ? [] : [`edit R2 ${value}`]),
    ...target.logged(table),
  ]);
  expect(ownerInput({ element, rowKey: "R2" }), label).toBeNull();
  expect(
    cellOf({ element, rowKey: "R2", columnKey: "owner" }).textContent,
    label,
  ).toBe(value ?? "鈴木");
  if (target.keepsFocus) {
    expectActive({ target: target.find(table), label });
  }
  if (target.name === "更新日の見出し") {
    expect(headOf({ element, key: "updated" }).ariaSort, label).not.toBe(
      sorted,
    );
  }
  if (target.name === "R4 の担当") {
    // 実行: 続けて、押したセルの値を変えて確定する
    const input = defined(ownerInput({ element, rowKey: "R4" }));
    expectActive({ target: input, label });
    expect(input.value, label).toBe("田中");
    log.length = 0;
    input.value = "続けた値";
    await userEvent.keyboard("{Enter}");
    await settlePress();
    // 検証
    expect(log, label).toEqual(["edit R4 続けた値"]);
  }
};

/** 編集中の押下の確認の上限（ms）。ハングの検知のみが役目のため、ランナーでほかのテストと並列に実行した実測の最大（90 秒）の 10 倍 */
const PRESS_TIMEOUT_MS = 900_000;

// 編集中にほかの要素を押すと、編集を送信してから、押した操作を 1 回で実行する（正常系（セルの編集中にほかの要素を押す））
test(
  "test_normal_when_element_pressed_during_cell_edit_across_browsers",
  async () => {
    await withFocusViewport(async () => {
      // 準備
      const tables = await placePressTables();
      for (const table of tables) {
        table.element.scrollIntoView({ block: "start" });
        await nextFrames();
        for (const assigned of PRESS_ASSIGNS) {
          for (const target of PRESS_TARGETS) {
            // 実行・検証
            await checkPress({ table, target, assigned, value: "変更後" });
            await checkPress({ table, target, assigned, value: undefined });
          }
        }
      }
      // 準備: 別の表のセルを押す
      const [first, second] = tables;
      const from = defined(first);
      const to = defined(second);
      for (const table of [from, to]) {
        table.setOnEdit((data) => {
          Object.assign(table.element, rowsSpec({ table, data }));
        });
        await table.reset();
      }
      from.element.scrollIntoView({ block: "start" });
      await nextFrames();
      startOwnerEdit({ element: from.element, value: "変更後" });
      // 実行
      await pressCenter(
        cellOf({ element: to.element, rowKey: "R4", columnKey: "owner" }),
      );
      await settlePress();
      // 検証
      expect(from.log).toEqual(["edit R2 変更後"]);
      expect(to.log).toEqual([]);
      expectActive({
        target: defined(ownerInput({ element: to.element, rowKey: "R4" })),
        label: "別の表",
      });
      // 準備: 押したセルの行が無くなる
      await userEvent.keyboard("{Escape}");
      await from.reset();
      from.setOnEdit((data) => {
        const rest = data.filter(({ key }) => key !== "R4");
        Object.assign(from.element, rowsSpec({ table: from, data: rest }));
      });
      startOwnerEdit({ element: from.element, value: "変更後" });
      const { errors, stop } = recordErrors();
      // 実行
      await pressCenter(
        cellOf({ element: from.element, rowKey: "R4", columnKey: "owner" }),
      );
      await settlePress();
      stop();
      // 検証
      expect(errors).toEqual([]);
      expect(from.log).toEqual(["edit R2 変更後"]);
      expect(from.element.querySelector("tbody input")).toBeNull();
      expect(shownKeys(from.element)).not.toContain("R4");
    });
  },
  PRESS_TIMEOUT_MS,
);

/** 押している間に発生して、押下を終えるイベント */
const PRESS_INTERRUPTIONS: Record<string, () => Event> = {
  blur: () => new FocusEvent("blur"),
  contextmenu: () => new MouseEvent("contextmenu", { bubbles: true }),
  keydown: () => new KeyboardEvent("keydown", { key: "a", bubbles: true }),
  mousedown: () => new MouseEvent("mousedown", { bubbles: true }),
};

/** 押している間に代入する、`R2` の担当が `代入した値` の行 */
const assignedRows = (): MdmarkTableRow[] =>
  withOwner({ data: shortRows(), key: "R2", value: "代入した値" });

/** `R2` の担当の表示 */
const ownerText = (element: Element): string =>
  cellOf({ element, rowKey: "R2", columnKey: "owner" }).textContent;

/** 編集中の値と入力欄が残り、編集を送信していないことを確認する */
const expectEditing = ({ element, log, label }: PressTable): void => {
  expect(ownerInput({ element, rowKey: "R2" })?.value, label).toBe("変更後");
  expect(log, label).toEqual([]);
};

/** `click` にならないマウスの押下を確認する */
const checkReleasedPresses = async (table: PressTable): Promise<void> => {
  const { element, log, save, label } = table;
  const edited = "edit R2 変更後";
  const start = async (): Promise<void> => {
    await table.reset();
    startOwnerEdit({ element, value: "変更後" });
  };
  // 実行・検証: 外で離す
  await start();
  await holdMouse({ target: save });
  await settlePress();
  expectEditing(table);
  await moveMouseTo(headOf({ element, key: "title" }));
  await releaseMouse();
  await settlePress();
  expect(log, label).toEqual([edited]);
  // 実行・検証: 押している間に代入する
  await start();
  await holdMouse({ target: save });
  await assign({ element, spec: rowsSpec({ table, data: assignedRows() }) });
  expectEditing(table);
  await releaseMouse();
  await settlePress();
  expect(log, label).toEqual([edited, "click 保存"]);
  expect(ownerText(element), label).toBe("代入した値");
  // 実行・検証: リンクをドラッグする
  await start();
  await holdMouse({
    target: defined(actionsOf({ element, rowKey: "R3" })[1]),
  });
  await moveMouseTo(save);
  await releaseMouse();
  await vi.waitFor(() => {
    expect(log, label).toEqual([edited]);
  });
  // 実行・検証: 副ボタン
  await start();
  await holdMouse({ target: save, button: "right" });
  expect(log, label).toEqual([edited]);
  await releaseMouse("right");
  await settlePress();
  expect(log, label).toEqual([edited]);
};

/** 離したことが届く前に終わる押下を確認する */
const checkInterruptedPresses = async (table: PressTable): Promise<void> => {
  const { element, log, save, label } = table;
  const edited = "edit R2 変更後";
  for (const [name, createEvent] of Object.entries(PRESS_INTERRUPTIONS)) {
    // 準備
    await table.reset();
    startOwnerEdit({ element, value: "変更後" });
    await holdMouse({ target: save });
    await assign({ element, spec: rowsSpec({ table, data: assignedRows() }) });
    expectEditing(table);
    // 実行
    (name === "blur" ? window : save).dispatchEvent(createEvent());
    // 検証
    expect(log, `${label}・${name}`).toEqual([edited]);
    await settlePress();
    expect(ownerText(element), `${label}・${name}`).toBe("代入した値");
    await moveMouseTo(headOf({ element, key: "title" }));
    await releaseMouse();
    await settlePress();
    expect(log, `${label}・${name}`).toEqual([edited]);
  }
  for (const isAssigned of [false, true]) {
    // 準備
    await table.reset();
    startOwnerEdit({ element, value: "変更後" });
    await holdMouse({ target: save });
    if (isAssigned) {
      await assign({
        element,
        spec: rowsSpec({ table, data: assignedRows() }),
      });
    }
    // 実行: ページから取り除く
    element.remove();
    // 検証
    expect(log, label).toEqual([edited]);
    await releaseMouse();
    save.before(element);
    await settlePress();
    expect(ownerText(element), label).toBe(
      isAssigned ? "代入した値" : "変更後",
    );
    expect(log.filter((entry) => entry === edited)).toHaveLength(1);
  }
};

/** 余白を指で動かしてスクロールしても編集を続け、続けたタップで確定することを確認する（指の動きは CDP で送信するため、Chromium のみ） */
const checkTouchScroll = async (table: PressTable): Promise<void> => {
  const { element, log, save } = table;
  await table.reset();
  save.scrollIntoView({ block: "center" });
  startOwnerEdit({ element, value: "変更後" });
  const top = window.scrollY;
  // 実行: 慣性のスクロールで `保存` が画面の外へ出ないよう、止めてから離す
  await dragFinger({
    start: { x: window.innerWidth / 2, y: window.innerHeight - 50 },
    distances: [20, 40, 60, 80, 100],
  });
  // 検証
  await vi.waitFor(() => {
    expect(window.scrollY).toBeGreaterThan(top);
  });
  // スクロールが終わるまで待つ（続くタップが、スクロールを止める操作になるため）
  await vi.waitFor(async () => {
    const before = window.scrollY;
    await nextFrames();
    expect(window.scrollY).toBe(before);
  });
  await settlePress();
  expectEditing(table);
  expect(document.activeElement).toBe(ownerInput({ element, rowKey: "R2" }));
  // 実行
  await pressCenter(save);
  await settlePress();
  // 検証
  expect(log).toEqual(["edit R2 変更後", "click 保存"]);
};

// 押下が click にならないときは、フォーカスが外れていれば 1 回だけ確定し、残っていれば編集を続ける（正常系（セルの編集中の押下が click にならない））
test(
  "test_normal_when_press_ends_without_click_across_browsers",
  async () => {
    await withFocusViewport(async () => {
      // 準備
      const tables = await placePressTables();
      const spacer = document.createElement("div");
      spacer.style.height = "3000px";
      document.body.append(spacer);
      placed.push(spacer);
      for (const table of tables) {
        table.element.scrollIntoView({ block: "start" });
        await nextFrames();
        // 実行・検証
        await checkReleasedPresses(table);
        await checkInterruptedPresses(table);
      }
      if (hasTouch() && server.browser === "chromium") {
        await checkTouchScroll(defined(tables.at(-1)));
      }
    });
  },
  PRESS_TIMEOUT_MS,
);

// 印刷の媒体に切り替えた後に測っても、画面の媒体で測ったときと同じ並びで紙の幅に収める（正常系（印刷の媒体に切り替えた後に列の多い表を印刷する））
test("test_normal_when_table_printed_after_media_switched_across_browsers", async () => {
  await withPrintPage(async () => {
    // 準備
    const element = await placeTable();
    element.style.width = "";
    const { columns: titles, rows: values } = shortValueTable(9);
    await assign({
      element,
      spec: {
        columns: titles.map((...[title, index]) => ({
          key: `c${String(index)}`,
          title,
        })),
        rows: values.map((...[cells, row]) => ({
          key: `R${String(row)}`,
          values: Object.fromEntries(
            cells.map((...[value, index]) => [`c${String(index)}`, value]),
          ),
        })),
      },
    });
    const table = defined(tablesIn(element)[0]);
    await vi.waitFor(() => {
      expect(table.hasAttribute("data-auto-width")).toBe(true);
    });
    const beforePrint = () => window.dispatchEvent(new Event("beforeprint"));
    const orders = [
      async () => {
        beforePrint();
        await showPaper(718);
      },
      async () => {
        await showPaper(718);
        beforePrint();
      },
    ];
    const widths: Array<string | undefined> = [];
    for (const print of orders) {
      // 実行
      await print();
      // 検証
      await vi.waitFor(() => {
        expectRightInside({ table, area: table.parentElement });
        expectStacked(table);
      });
      widths.push(table.dataset["printWidth"]);
      await showScreen(1280);
      window.dispatchEvent(new Event("afterprint"));
    }
    expect(widths[0]).toBeDefined();
    expect(widths[1]).toBe(widths[0]);
  });
});

/** 列の幅を変えられる 4 列の定義。ピン止めと絞り込みは指定しない */
const widthColumns = (
  overrides: Partial<Record<string, Partial<MdmarkTableColumn>>> = {},
): MdmarkTableColumn[] =>
  columns().map(({ key, title }) => ({ key, title, ...overrides[key] }));

/** タイトルの 1 列のみを持つ行のデータ */
const titleRows = (): MdmarkTableRow[] =>
  shortRows().map(({ key, values }) => ({
    key,
    values: { title: values["title"] ?? "" },
  }));

/** `width` の幅の要素に、列の幅を決め終えた表を描き、届いた表の状態を記録する */
const placeWidthTable = async ({
  width = TABLE_WIDTH,
  spec,
}: {
  width?: number;
  spec: Parameters<typeof assign>[0]["spec"];
}): Promise<{ element: StatefulTable; states: MdmarkTableState[] }> => {
  const element: StatefulTable = await placeTable();
  element.style.width = `${String(width)}px`;
  const states = recordStates(element);
  await assign({ element, spec });
  await nextFrames();
  return { element, states };
};

/** 指定を代入し、列の幅を決め終えるまで待つ */
const assignWidths = async (
  args: Parameters<typeof assign>[0],
): Promise<void> => {
  await assign(args);
  await nextFrames();
};

/** 列の見出しのセルの外側の幅（px） */
const widthOf = (args: { element: Element; key: string }): number =>
  headOf(args).getBoundingClientRect().width;

/** 列の幅のつまみ */
const gripOf = (args: { element: Element; key: string }): HTMLElement =>
  find({
    type: HTMLElement,
    root: headOf(args),
    selector: ":scope > .mdmark-col-resize",
  });

/** 列の幅のつまみを横へ `dx` だけドラッグし、変えた幅を返却する */
const dragWidth = async ({
  dx,
  ...target
}: {
  element: Element;
  key: string;
  dx: number;
}): Promise<number> => {
  dragResizeHandle({ handle: gripOf(target), dx });
  await nextFrames();
  return widthOf(target);
};

/** 2 つの幅の差が 1px 以内であることを確認する */
const expectSameWidth = ({
  actual,
  expected,
  label,
}: {
  actual: number;
  expected: number;
  label?: string;
}): void => {
  expect(Math.abs(actual - expected), label).toBeLessThanOrEqual(1);
};

/** タイトルの `pinned` を変えた `columns` を 2 回代入し直し、その度にタイトルの幅が `expected` のままであることを確認する */
const expectWidthKeptOnColumns = async ({
  element,
  columnsOf,
  expected,
  label,
}: {
  element: StatefulTable;
  columnsOf: (title: Partial<MdmarkTableColumn>) => MdmarkTableColumn[];
  expected: number;
  label: string;
}): Promise<void> => {
  for (const pinned of [true, false]) {
    await assignWidths({ element, spec: { columns: columnsOf({ pinned }) } });
    expectSameWidth({
      actual: widthOf({ element, key: "title" }),
      expected,
      label: `${label}・pinned: ${String(pinned)}`,
    });
  }
};

// 狭い幅でほかの列が隠れた表でも、保存した列の幅を、変えた時と同じ幅で描く（正常系（列を隠した幅で列の幅を戻す））
test("test_normal_when_column_width_restored_with_hidden_columns", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const hidden = { hideMaxWidth: 767 };
  const hiddenColumns = (title: Partial<MdmarkTableColumn>) =>
    widthColumns({ title, state: hidden, owner: hidden, updated: hidden });
  const tables = [
    { name: "短い文", columnsOf: hiddenColumns, rows: shortRows() },
    {
      name: "長い文",
      columnsOf: hiddenColumns,
      rows: shortRows().map((...[row, index]) =>
        index === 1
          ? { ...row, values: { ...row.values, title: "長".repeat(40) } }
          : row,
      ),
    },
    {
      name: "1 列",
      columnsOf: (title: Partial<MdmarkTableColumn>) =>
        widthColumns({ title }).slice(0, 1),
      rows: titleRows(),
    },
  ];
  for (const width of [346, 390]) {
    for (const { name, columnsOf, rows: data } of tables) {
      for (const tableFeatures of [{ resize: {}, count: {} }, { resize: {} }]) {
        const label = `${String(width)}px・${name}・${Object.keys(tableFeatures).join("+")}`;
        const spec = {
          columns: columnsOf({}),
          rows: data,
          features: tableFeatures,
        };
        const first = await placeWidthTable({ width, spec });
        expect(visibleColumnKeys(first.element), label).toEqual(["title"]);
        const before = widthOf({ element: first.element, key: "title" });
        // 実行: 広げて、最後の detail を別の要素に代入する
        const widened = await dragWidth({
          element: first.element,
          key: "title",
          dx: 120,
        });
        expect(widened, label).toBeGreaterThan(before);
        const state = defined(first.states.at(-1));
        const second = await placeWidthTable({
          width,
          spec: { ...spec, state },
        });
        // 検証
        expectSameWidth({
          actual: widthOf({ element: second.element, key: "title" }),
          expected: widened,
          label,
        });
        await expectWidthKeptOnColumns({
          element: second.element,
          columnsOf,
          expected: widened,
          label,
        });
        expect(second.element.state?.widths, label).toEqual(state.widths);
        expect(second.states, label).toEqual([]);
      }
    }
  }
});

// 幅を変えた列が隠れている間も、変えた幅を state で返却し、もう一度出した時に同じ幅で描く（正常系（隠れている列の幅を保つ））
test("test_normal_when_hidden_column_width_kept", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const cases = [
    {
      name: "狭い幅",
      owner: { hideMaxWidth: 767 },
      hiddenWidth: 390,
      hide: async (element: StatefulTable) => {
        await resizeTo({ element, width: 390 });
      },
      show: async (element: StatefulTable) => {
        await resizeTo({ element, width: TABLE_WIDTH });
      },
    },
    {
      name: "テーブル設定",
      owner: {},
      hiddenWidth: TABLE_WIDTH,
      hide: (element: StatefulTable) => pressEyes({ element, presses: [2] }),
      show: (element: StatefulTable) => pressEyes({ element, presses: [2] }),
    },
  ];
  for (const { name, owner, hiddenWidth, hide, show } of cases) {
    const spec = {
      columns: widthColumns({ owner }),
      rows: shortRows(),
      features: { resize: {}, columns: {} },
    };
    const { element, states } = await placeWidthTable({ spec });
    // 実行: 担当の列を広げてから隠す
    const widened = await dragWidth({ element, key: "owner", dx: RESIZE_DX });
    const saved = defined(defined(states.at(-1)).widths?.["owner"]);
    await hide(element);
    const state = defined(element.state);
    // 検証
    expect(visibleColumnKeys(element), name).not.toContain("owner");
    expect(state.widths?.["owner"], name).toBe(saved);
    if (name === "テーブル設定") {
      expect(states, name).toHaveLength(2);
      expect(states.at(-1)?.widths?.["owner"], name).toBe(saved);
    }
    // 実行・検証: columns を代入し直してから担当を出す
    await assignWidths({
      element,
      spec: { columns: widthColumns({ owner, title: { pinned: true } }) },
    });
    await show(element);
    expect(visibleColumnKeys(element), name).toContain("owner");
    expectSameWidth({
      actual: widthOf({ element, key: "owner" }),
      expected: widened,
      label: name,
    });
    // 実行・検証: 隠した間に読み取った state を新しい要素に代入し、担当を出す
    const { element: restored } = await placeWidthTable({
      width: hiddenWidth,
      spec: { ...spec, state },
    });
    expect(restored.querySelector(".mdmark-notice"), name).toBeNull();
    expect(visibleColumnKeys(restored), name).not.toContain("owner");
    await show(restored);
    expect(visibleColumnKeys(restored), name).toContain("owner");
    expectSameWidth({
      actual: widthOf({ element: restored, key: "owner" }),
      expected: widened,
      label: `${name}・新しい要素`,
    });
  }
});

// 利用側のページが余白を幅に含めても、つまみで変えた列のみを広げ、保存した幅を同じ幅で描く（正常系（余白を幅に含める画面で列の幅を戻す））
test("test_normal_when_column_width_restored_with_border_box", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const style = document.createElement("style");
  style.textContent = "* { box-sizing: border-box }";
  document.head.append(style);
  placed.push(style);
  const tables = [
    {
      name: "4 列",
      columnsOf: (title: Partial<MdmarkTableColumn>) => widthColumns({ title }),
      rows: shortRows(),
      others: ["state", "owner", "updated"],
    },
    {
      name: "1 列",
      columnsOf: (title: Partial<MdmarkTableColumn>) =>
        widthColumns({ title }).slice(0, 1),
      rows: titleRows(),
      others: [],
    },
  ];
  for (const { name, columnsOf, rows: data, others } of tables) {
    const spec = {
      columns: columnsOf({}),
      rows: data,
      features: { resize: {}, count: {} },
    };
    const { element, states } = await placeWidthTable({ width: 1000, spec });
    const before = widthOf({ element, key: "title" });
    const othersBefore = others.map((key) => widthOf({ element, key }));
    // 実行
    const widened = await dragWidth({ element, key: "title", dx: 120 });
    // 検証: タイトルの列のみが広がる
    expectSameWidth({ actual: widened, expected: before + 120, label: name });
    others.forEach((...[key, index]) => {
      expectSameWidth({
        actual: widthOf({ element, key }),
        expected: defined(othersBefore[index]),
        label: `${name}・${key}`,
      });
    });
    // 実行・検証: 最後の detail を別の要素に代入する
    const { element: restored } = await placeWidthTable({
      width: 1000,
      spec: { ...spec, state: defined(states.at(-1)) },
    });
    expectSameWidth({
      actual: widthOf({ element: restored, key: "title" }),
      expected: widened,
      label: name,
    });
    await expectWidthKeptOnColumns({
      element: restored,
      columnsOf,
      expected: widened,
      label: name,
    });
  }
});

// 広い画面で保存した幅を狭い画面で戻すと、上限に収めて描き、state は保存した幅のまま返却する（正常系（上限を超える列の幅を戻す））
test("test_normal_when_restored_width_exceeds_limit", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const spec = {
    columns: widthColumns(),
    rows: shortRows(),
    features: { resize: {} },
  };
  const { element: wide, states } = await placeWidthTable({ spec });
  const widened = await dragWidth({
    element: wide,
    key: "title",
    dx: 600 - widthOf({ element: wide, key: "title" }),
  });
  expectSameWidth({ actual: widened, expected: 600 });
  const state = defined(states.at(-1));
  // 実行: 狭い要素に代入する
  const { element: narrow } = await placeWidthTable({
    width: 390,
    spec: { ...spec, state },
  });
  // 検証
  const scroller = find({
    type: HTMLElement,
    root: narrow,
    selector: ".mdmark-table-scroll",
  });
  expect(widthOf({ element: narrow, key: "title" })).toBeLessThanOrEqual(
    scroller.clientWidth,
  );
  expect(narrow.state?.widths?.["title"]).toBe(state.widths?.["title"]);
  // 実行・検証: 読み取った state を広い要素に代入する
  const { element: restored } = await placeWidthTable({
    spec: { ...spec, state: defined(narrow.state) },
  });
  expectSameWidth({
    actual: widthOf({ element: restored, key: "title" }),
    expected: widened,
  });
});

/** 列の幅のつまみを持つ、正常系の列の定義と行のデータ */
const resizableSpec = () => ({
  columns: columns(),
  rows: rows(),
  features: features({ resize: {} }),
});

/** `widths` に記載した `em` を、要素の文字の大きさで px にする */
const emToPx = ({ element, em }: { element: Element; em: number }): number =>
  em * Number.parseFloat(getComputedStyle(element).fontSize);

// widths の値が 0 の列を、幅の指定が無いものとして自動の幅で描く（正常系（幅が 0 の状態を戻す））
test("test_normal_when_zero_width_state_restored", async () => {
  // 準備・実行
  const { element } = await placeWidthTable({
    spec: { ...resizableSpec(), state: { widths: { owner: 0, title: 30 } } },
  });
  const { element: plain } = await placeWidthTable({ spec: resizableSpec() });
  // 検証
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(shownColumnKeys(element)).toHaveLength(4);
  expect(shownKeys(element)).toHaveLength(5);
  expectSameWidth({
    actual: widthOf({ element, key: "owner" }),
    expected: widthOf({ element: plain, key: "owner" }),
  });
  expectSameWidth({
    actual: widthOf({ element, key: "title" }),
    expected: emToPx({ element, em: 30 }),
  });
  expect(element.state?.widths).toEqual({ title: 30 });
});

// 0 以上の有限の数でない widths の値は、表を描かずに通知ブロックを出す（異常系（読み込めない列の幅））
test("test_error_when_state_widths_invalid", async () => {
  for (const owner of [-1, Number.NaN, Number.POSITIVE_INFINITY, "10"]) {
    await expectInvalidSpec({
      element: await placeTable(),
      spec: { ...resizableSpec(), state: { widths: { owner } } },
      name: "state.widths.owner",
    });
  }
});

// 幅の指定を解除した列と resize の機能が無い表では、保存した幅を適用せず、state の widths にも含めない（正常系（戻した列の幅を解除する））
test("test_normal_when_restored_width_reset", async () => {
  // 準備
  const spec = { ...resizableSpec(), features: { resize: {} } };
  const state = { widths: { title: 30 } };
  const { element, states } = await placeWidthTable({
    spec: { ...spec, state },
  });
  const { element: plain } = await placeWidthTable({ spec });
  const automatic = widthOf({ element: plain, key: "title" });
  const restored = emToPx({ element, em: 30 });
  expect(Math.abs(automatic - restored)).toBeGreaterThan(1);
  const expectAutomatic = (label: string): void => {
    expectSameWidth({
      actual: widthOf({ element, key: "title" }),
      expected: automatic,
      label,
    });
    expect(element.state?.widths, label).toEqual({});
  };
  expectSameWidth({
    actual: widthOf({ element, key: "title" }),
    expected: restored,
  });
  // 実行・検証: つまみをダブルクリックする
  gripOf({ element, key: "title" }).dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true, cancelable: true }),
  );
  await nextFrames();
  expect(states.map(({ widths }) => widths)).toEqual([{}]);
  expectAutomatic("解除の後");
  // 実行・検証: 同じ内容の columns を代入し直す
  await assignWidths({ element, spec: { columns: columns() } });
  expectAutomatic("columns の代入の後");
  // 実行・検証: 幅を持つ state と、widths が空の state を順に代入する
  await assignWidths({ element, spec: { state } });
  expectSameWidth({
    actual: widthOf({ element, key: "title" }),
    expected: restored,
  });
  await assignWidths({ element, spec: { state: { widths: {} } } });
  expectAutomatic("widths が空の state の代入の後");
  // 実行・検証: resize の機能が無い表
  const { element: fixed } = await placeWidthTable({
    spec: {
      ...spec,
      features: { resize: { enabled: false } },
    },
  });
  const before = widthOf({ element: fixed, key: "title" });
  await assignWidths({ element: fixed, spec: { state } });
  expectSameWidth({
    actual: widthOf({ element: fixed, key: "title" }),
    expected: before,
  });
  expect(fixed.state?.widths).toEqual({});
});
