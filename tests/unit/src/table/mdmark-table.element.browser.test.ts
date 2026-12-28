import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { renderTable } from "../../../../src/table/table.part.ts";
import { elementOf } from "../../../checked.ts";
import { unchecked } from "../../../unchecked.ts";
import { recordAt } from "../../../value-at.ts";
import { addStyles } from "../../helpers/dom.ts";
import { filledRows, wideColumns } from "../../helpers/filled-table.ts";
import { countLayouts } from "../../helpers/layout-steps.ts";
import { nextFrames } from "../../helpers/long-table.ts";
import { holdMouse, pressMouse, releaseMouse } from "../../helpers/mouse.ts";
import {
  addOutsideButton,
  removeOutsideButtons,
  tabUntil,
} from "../../helpers/unpressable-table.ts";

// 描く関数の動きを変えずに、呼ばれた引数を記録する
vi.mock("../../../../src/table/table.part.ts", { spy: true });

/** 表のカスタム要素を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadElement = () =>
  import("../../../../src/table/mdmark-table.element.ts");

const elements: HTMLElement[] = [];

beforeAll(async () => {
  addStyles();
  const { defineTableElement } = await loadElement().catch(() => ({
    defineTableElement: undefined,
  }));
  defineTableElement?.(customElements);
});

afterEach(() => {
  for (const element of elements.splice(0)) {
    element.remove();
  }
  removeOutsideButtons();
  window.scrollTo(0, 0);
});

/** 4 列の列の定義 */
const columns = () => [
  { key: "title", title: "タイトル", pinned: true },
  { key: "state", title: "状態", filter: { type: "select" as const } },
  { key: "owner", title: "担当", editable: true },
  { key: "updated", title: "更新日" },
];

/** 5 行の行のデータ */
const rows = () => [
  {
    key: "R1",
    values: {
      title: "設計",
      state: "未着手",
      owner: "佐藤",
      updated: "2026-11-20",
    },
  },
  {
    key: "R2",
    values: {
      title: "列の幅",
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

/** 型 MdmarkTableElement のプロパティを持つ要素 */
type TableElement = HTMLElement & {
  columns?: unknown;
  rows?: unknown;
  features?: unknown;
};

/** ページに配置した <mdmark-table> */
const createTable = (): TableElement => {
  const element: TableElement = document.createElement("mdmark-table");
  document.body.append(element);
  elements.push(element);
  return element;
};

/** マイクロタスクを終えるまで待つ */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 本文の行 */
const bodyRows = (element: HTMLElement): HTMLTableRowElement[] => {
  return [
    ...element.querySelectorAll<HTMLTableRowElement>(
      "tbody tr:not(.mdmark-table-empty)",
    ),
  ];
};

/** 表示している本文の行のキー */
const shownKeys = (element: HTMLElement): string[] => {
  return bodyRows(element)
    .filter((row) => !row.hidden)
    .map((row) => row.dataset["key"] ?? "");
};

/** 列の見出しの並べ替えのボタン */
const sortButton = ({
  element,
  column,
}: {
  element: HTMLElement;
  column: number;
}): HTMLButtonElement => {
  const button = element
    .querySelectorAll<HTMLTableCellElement>("thead th")
    [column]?.querySelector<HTMLButtonElement>(".mdmark-sort");
  if (!button) {
    throw new Error("並べ替えのボタンがありません");
  }
  return button;
};

/** 状態の列の絞り込みで値を 1 つ選ぶ */
const filterState = ({
  element,
  value,
}: {
  element: HTMLElement;
  value: string;
}): void => {
  element.querySelector<HTMLButtonElement>(".mdmark-filter")?.click();
  const drawer = element.querySelector<HTMLElement>(
    ".mdmark-filter-drawer:not([hidden])",
  );
  const checkbox = [
    ...(drawer?.querySelectorAll<HTMLInputElement>("input[type=checkbox]") ??
      []),
  ].find((input) => input.closest("label")?.textContent.includes(value));
  checkbox?.click();
};

// 登録する前に代入したプロパティで描く（正常系）
test("test_connected_callback_when_upgraded", async () => {
  // 準備
  const { MdmarkTableElement } = await loadElement();
  const element: TableElement = document.createElement("mdmark-table-upgrade");
  element.columns = columns();
  element.rows = rows();
  document.body.append(element);
  elements.push(element);
  // 実行
  customElements.define(
    "mdmark-table-upgrade",
    class extends MdmarkTableElement {},
  );
  await flush();
  // 検証
  expect(element.querySelector("table")).not.toBeNull();
});

// 取り除くと操作を解除し、戻すと描き直す（正常系）
test("test_disconnected_callback", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = columns();
  element.rows = rows();
  await flush();
  const parent = element.parentElement;
  // 実行
  element.remove();
  // 取り除いた後は操作を解除しているので、ボタンが残っていても行は動かない
  element
    .querySelectorAll("thead th")[3]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort")
    ?.click();
  const whileRemoved = shownKeys(element);
  parent?.append(element);
  await flush();
  sortButton({ element, column: 3 }).click();
  // 検証
  expect(whileRemoved).toEqual(["R1", "R2", "R3", "R4", "R5"]);
  expect(shownKeys(element)).toEqual(["R2", "R5", "R1", "R3", "R4"]);
});

// 同じマイクロタスクの代入を 1 回にまとめる（正常系）
test("test_schedule_render", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  const records: MutationRecord[] = [];
  const watch = new MutationObserver((list) => records.push(...list));
  watch.observe(element, { childList: true });
  // 実行
  element.columns = columns();
  element.rows = rows();
  element.features = { count: {} };
  await flush();
  watch.disconnect();
  // 検証
  expect(records.filter((record) => record.addedNodes.length > 0)).toHaveLength(
    1,
  );
});

// 列の定義と行のデータから表を描く（正常系）
test("test_render_now", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  // 実行
  element.columns = columns();
  element.rows = rows();
  await flush();
  // 検証
  expect(element.children).toHaveLength(1);
  expect(element.firstElementChild?.classList.contains("mdmark")).toBe(true);
  expect(
    element.querySelector('div.mdmark-table[data-kind="data"]'),
  ).not.toBeNull();
  expect(bodyRows(element)).toHaveLength(5);
  expect(bodyRows(element).every((row) => row.dataset["key"])).toBe(true);
});

// 誤った指定は例外を投げずに通知ブロックを描く（異常系）
test("test_render_now_when_invalid", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = columns();
  // 実行
  const assign = () => {
    element.rows = "R1";
  };
  expect(assign).not.toThrow();
  await flush();
  const notice = element.querySelector(".mdmark-notice");
  const noticeHtml = notice?.innerHTML ?? "";
  element.rows = rows();
  await flush();
  // 検証
  expect(noticeHtml).toContain("この表を表示できません");
  expect(noticeHtml).toContain("<code>rows</code>");
  expect(element.querySelector("table")).not.toBeNull();
  expect(element.querySelector(".mdmark-notice")).toBeNull();
});

// 行のデータのみを代入し直すと、表を作り直さず、並べ替えと絞り込みを適用した行に置き換える（正常系）
test("test_render_now_when_rows_reassigned", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = columns();
  element.rows = rows();
  await flush();
  sortButton({ element, column: 3 }).click();
  filterState({ element, value: "進行中" });
  const reassigned = [
    ...rows(),
    {
      key: "R6",
      values: {
        title: "行を追加",
        state: "進行中",
        owner: "佐藤",
        updated: "2026-11-23",
      },
    },
  ];
  /** 今の並べ替えと、表示している行と、表を作った回数 */
  const measure = () => ({
    sort: element.querySelectorAll("thead th")[3]?.getAttribute("aria-sort"),
    keys: shownKeys(element),
    drawn: vi.mocked(renderTable).mock.calls.length,
  });
  vi.mocked(renderTable).mockClear();
  // 実行
  element.rows = reassigned;
  await flush();
  const replaced = measure();
  element.columns = columns();
  element.rows = reassigned;
  await flush();
  const redrawn = measure();
  // 検証
  const shown = { sort: "descending", keys: ["R6", "R2", "R3"] };
  expect(replaced).toEqual({ ...shown, drawn: 0 });
  expect(redrawn).toEqual({ ...shown, drawn: 1 });
});

// アプリが preventDefault すると前の値に戻す（正常系）
test("test_render_now_when_cell_edit_cancelled", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = columns();
  element.rows = rows();
  await flush();
  const events: CustomEvent[] = [];
  element.addEventListener("mdmark-cell-edit", (event) => {
    events.push(event as CustomEvent);
    event.preventDefault();
  });
  const cell = bodyRows(element)[1]?.children[2] as HTMLElement;
  // 実行
  cell.click();
  const input = cell.querySelector<HTMLInputElement>("input");
  if (input) {
    input.value = "田中";
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
  }
  // 検証
  expect(events).toHaveLength(1);
  expect(events[0]?.cancelable).toBe(true);
  expect(cell.textContent).toBe("鈴木");
});

// 列を並べ替えた後も、押したセルの列の値で編集を始めて通知する（正常系）
test("test_render_now_when_cell_edit_after_reorder", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = columns();
  element.rows = rows();
  element.features = { reorder: {} };
  await flush();
  const events: CustomEvent[] = [];
  element.addEventListener("mdmark-cell-edit", (event) => {
    events.push(event as CustomEvent);
  });
  element
    .querySelector<HTMLElement>(
      '.mdmark-table-settings-item[data-column="2"] .mdmark-table-settings-grip',
    )
    ?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowUp",
        bubbles: true,
        cancelable: true,
      }),
    );
  const cell = bodyRows(element)[1]?.children[1] as HTMLElement;
  // 実行
  cell.click();
  const input = cell.querySelector<HTMLInputElement>("input");
  const started = input?.value;
  if (input) {
    input.value = "田中";
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    );
  }
  // 検証
  expect(
    element.querySelectorAll<HTMLElement>("thead th")[1]?.dataset["columnKey"],
  ).toBe("owner");
  expect(started).toBe("鈴木");
  expect(events[0]?.detail).toEqual({
    key: "R2",
    column: "owner",
    oldValue: "鈴木",
    value: "田中",
  });
});

// 行の押下と行の追加を要素のイベントで送信する（正常系）
test("test_render_now_when_events", async () => {
  // 準備
  await loadElement();
  const wrapper = document.createElement("div");
  document.body.append(wrapper);
  elements.push(wrapper);
  const element: TableElement = document.createElement("mdmark-table");
  wrapper.append(element);
  element.columns = columns();
  element.rows = rows();
  element.features = { add: {} };
  await flush();
  const clicks = vi.fn();
  const adds = vi.fn();
  wrapper.addEventListener("mdmark-row-click", (event) => {
    clicks((event as CustomEvent).detail);
  });
  wrapper.addEventListener("mdmark-row-add", adds);
  // 実行
  elementOf({
    value: bodyRows(element)[2]?.children[0],
    type: HTMLElement,
  }).click();
  element.querySelector<HTMLButtonElement>(".mdmark-table-add-button")?.click();
  // 検証
  expect(clicks).toHaveBeenCalledTimes(1);
  expect(clicks).toHaveBeenCalledWith({ key: "R3" });
  expect(adds).toHaveBeenCalledTimes(1);
});

// 未登録なら登録し、登録済みなら何もしない（正常系）
test("test_define_table_element", async () => {
  // 準備
  const { defineTableElement, MdmarkTableElement } = await loadElement();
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
  defineTableElement(registry);
  defineTableElement(registry);
  // 検証
  expect(define).toHaveBeenCalledTimes(1);
  expect(define).toHaveBeenCalledWith("mdmark-table", MdmarkTableElement);
});

/** 状態と行の操作を持つ <mdmark-table> */
type StatefulTable = TableElement & {
  state?: unknown;
  focusRow?: (key: string) => void;
};

/** 代入する表の状態 */
const assignedState = () => ({
  sort: { key: "updated", direction: "desc" },
  filters: { state: ["進行中"] },
  pinned: ["title"],
  hidden: ["updated"],
  order: ["title", "state", "owner", "updated"],
  widths: { owner: 10 },
});

// 代入した状態で描き、操作ごとに mdmark-table-state を送信する（正常系）
test("test_render_now_when_state_assigned", async () => {
  // 準備
  await loadElement();
  const element: StatefulTable = createTable();
  const details: unknown[] = [];
  element.addEventListener("mdmark-table-state", (event) => {
    details.push((event as CustomEvent).detail);
  });
  element.columns = columns();
  element.rows = rows();
  // 実行
  element.state = assignedState();
  const readImmediately = element.state;
  await flush();
  // 検証
  expect(readImmediately).toEqual(assignedState());
  expect(details).toHaveLength(0);
  expect(shownKeys(element)).toEqual(["R2", "R3"]);
  expect(element.state).toEqual({ ...assignedState(), page: 1 });
  // 実行
  sortButton({ element, column: 0 }).click();
  // 検証
  expect(details).toHaveLength(1);
  expect(Object.keys(recordAt({ value: details[0], path: [] })).sort()).toEqual(
    ["filters", "hidden", "order", "page", "pinned", "sort", "widths"].sort(),
  );
});

/** 行のキーの入力を持つ 5 行の表（行のキーは T-1〜T-5） */
const createKeyedTable = (
  validateKey: (params: {
    key: string;
    values: Record<string, string>;
  }) => string | null,
): TableElement => {
  const element = createTable();
  element.columns = columns();
  element.rows = rows().map((...[row, index]) => ({
    ...row,
    key: `T-${String(index + 1)}`,
  }));
  element.features = { add: { keyTitle: "行のキー", validateKey } };
  return element;
};

/** 入力行を開き、行のキーを入れて「追加」を押す */
const submitKey = ({
  element,
  key,
}: {
  element: HTMLElement;
  key: string;
}): void => {
  if (!element.querySelector(".mdmark-table-add-input")) {
    element
      .querySelector<HTMLButtonElement>(".mdmark-table-add-button")
      ?.click();
  }
  const input = element.querySelector<HTMLInputElement>(
    ".mdmark-table-add-key",
  );
  if (!input) {
    throw new Error("行のキーの入力欄がありません");
  }
  input.value = key;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  element
    .querySelector<HTMLButtonElement>(
      '.mdmark-table-add-input [data-add-action="submit"]',
    )
    ?.click();
};

/** 入力行の誤りの文言（無ければ null） */
const addError = (element: HTMLElement): string | null =>
  element.querySelector(".mdmark-table-add-error")?.textContent ?? null;

// 行のキーを検査し、取り消されたら入力行を残す（正常系）
test("test_render_now_when_row_added_with_key", async () => {
  // 準備
  await loadElement();
  const element = createKeyedTable(({ key }) =>
    key.startsWith("T-") ? null : "T- で始めてください。",
  );
  await flush();
  const details: unknown[] = [];
  let first = true;
  element.addEventListener("mdmark-row-add", (event) => {
    details.push((event as CustomEvent).detail);
    if (first) {
      first = false;
      event.preventDefault();
    }
  });
  // 実行・検証: 空のキー
  submitKey({ element, key: "" });
  expect(details).toHaveLength(0);
  expect(addError(element)).toBe(
    "行のキーが空のため追加できませんでした。行のキーを入力してください。",
  );
  // 実行・検証: 既にあるキー
  submitKey({ element, key: "T-3" });
  expect(details).toHaveLength(0);
  expect(addError(element)).toBe(
    "行のキー T-3 は既にあるため追加できませんでした。別のキーを入力してください。",
  );
  // 実行・検証: 取り消される
  submitKey({ element, key: "T-6" });
  expect(details).toEqual([
    { key: "T-6", values: { title: "", state: "", owner: "", updated: "" } },
  ]);
  expect(element.querySelector(".mdmark-table-add-input")).not.toBeNull();
  // 実行・検証: 取り消されない
  element
    .querySelector<HTMLButtonElement>(
      '.mdmark-table-add-input [data-add-action="submit"]',
    )
    ?.click();
  expect(details).toHaveLength(2);
  expect(element.querySelector(".mdmark-table-add-input")).toBeNull();
});

// addInput が false の列は行の追加の入力行に欄を配置せず、値に含めない（正常系）
test("test_render_now_when_add_input_skipped", async () => {
  // 準備
  await loadElement();
  const element = createKeyedTable(() => null);
  element.columns = [
    ...columns(),
    {
      key: "actions",
      title: "操作",
      addInput: false,
      render: () => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "削除";
        return button;
      },
    },
  ];
  await flush();
  const details: unknown[] = [];
  element.addEventListener("mdmark-row-add", (event) => {
    details.push((event as CustomEvent).detail);
  });
  // 実行
  element.querySelector<HTMLButtonElement>(".mdmark-table-add-button")?.click();
  const labels = [
    ...element.querySelectorAll<HTMLInputElement>(
      ".mdmark-table-add-input input.mdmark-table-add-value",
    ),
  ].map((input) => input.closest("label")?.textContent.trim() ?? "");
  submitKey({ element, key: "T-6" });
  // 検証
  expect(labels).toEqual(["タイトル", "状態", "担当", "更新日"]);
  expect(element.querySelectorAll("thead th")).toHaveLength(5);
  expect(details).toEqual([
    { key: "T-6", values: { title: "", state: "", owner: "", updated: "" } },
  ]);
});

/** 指定した列に `hidden: true` を加えた 4 列の列の定義 */
const columnsWithHidden = (hidden: string[]) =>
  columns().map((column) => ({
    ...column,
    ...(hidden.includes(column.key) ? { hidden: true } : {}),
  }));

/** 表示している列のキー（今の並び） */
const shownColumns = (element: HTMLElement): string[] =>
  [...element.querySelectorAll<HTMLTableCellElement>("thead th")]
    .filter((head) => !head.hidden)
    .map((head) => head.dataset["columnKey"] ?? "");

/** テーブル設定の目のアイコンで、列の表示を切り替える */
const toggleColumn = ({
  element,
  title,
}: {
  element: HTMLElement;
  title: string;
}): void => {
  const eye = [
    ...element.querySelectorAll<HTMLButtonElement>(
      ".mdmark-table-settings-eye",
    ),
  ].find((button) =>
    button.getAttribute("aria-label")?.startsWith(`「${title}」`),
  );
  if (!eye) {
    throw new Error(`${title} の目のアイコンがありません`);
  }
  eye.click();
};

/** 読み取った表の状態の、隠した列とピン止めの列 */
const columnState = (
  element: StatefulTable,
): { hidden: unknown; pinned: unknown } => ({
  hidden: recordAt({ value: element.state, path: [] })["hidden"],
  pinned: recordAt({ value: element.state, path: [] })["pinned"],
});

// 代入した state の hidden を列の定義の hidden より優先する（正常系）
test("test_render_now_when_state_hidden_assigned", async () => {
  // 準備
  await loadElement();
  const element: StatefulTable = createTable();
  const details: unknown[] = [];
  element.addEventListener("mdmark-table-state", (event) => {
    details.push((event as CustomEvent).detail);
  });
  element.columns = columnsWithHidden(["owner", "updated"]);
  element.rows = rows();
  await flush();
  // 実行
  const results = [];
  for (const state of [{ hidden: ["owner"] }, {}, { hidden: [] }]) {
    element.state = state;
    await flush();
    results.push({
      shown: shownColumns(element),
      hidden: columnState(element).hidden,
    });
  }
  const eventsByAssign = details.length;
  toggleColumn({ element, title: "状態" });
  // 検証
  expect(results).toEqual([
    { shown: ["title", "state", "updated"], hidden: ["owner"] },
    { shown: ["title", "state"], hidden: ["owner", "updated"] },
    { shown: ["title", "state", "owner", "updated"], hidden: [] },
  ]);
  expect(eventsByAssign).toBe(0);
  expect(details).toHaveLength(1);
  expect(recordAt({ value: details[0], path: [] })["hidden"]).toEqual([
    "state",
  ]);
});

// 描き直しで列の表示を保ち、加わった列のみ列の定義に従う（正常系）
test("test_render_now_when_columns_added", async () => {
  // 準備
  await loadElement();
  const element: StatefulTable = createTable();
  element.columns = columnsWithHidden(["updated"]);
  element.rows = rows();
  await flush();
  toggleColumn({ element, title: "更新日" });
  toggleColumn({ element, title: "担当" });
  // 実行: 行のデータの代入し直し
  element.rows = rows();
  await flush();
  const afterRows = columnState(element).hidden;
  // 実行: 列の定義の代入し直し
  element.columns = [
    ...columnsWithHidden(["state", "updated"]),
    { key: "priority", title: "優先度", hidden: true },
    { key: "due", title: "期限", pinned: true },
  ];
  await flush();
  // 検証
  expect(afterRows).toEqual(["owner"]);
  expect(columnState(element).hidden).toEqual(["owner", "priority"]);
  expect(columnState(element).pinned).toContain("due");
  expect(shownColumns(element)).toEqual(["title", "state", "updated", "due"]);
});

/** テーブル設定の目のアイコンの数と、表示している列のキー */
const switchState = (
  element: HTMLElement,
): { eyes: number; shown: string[] } => ({
  eyes: element.querySelectorAll("button.mdmark-table-settings-eye").length,
  shown: shownColumns(element),
});

/** 4 列を全て表示し、目のアイコンを持つ表 */
const SWITCHABLE = {
  eyes: 4,
  shown: ["title", "state", "owner", "updated"],
};

/** 4 列を全て表示し、目のアイコンを持たない表 */
const NOT_SWITCHABLE = { ...SWITCHABLE, eyes: 0 };

/** プロパティを指定して描いた 5 行の表 */
const renderedTable = async (
  properties: Partial<StatefulTable>,
): Promise<StatefulTable> => {
  const element: StatefulTable = createTable();
  Object.assign(element, { columns: columns(), rows: rows(), ...properties });
  await flush();
  return element;
};

// 隠した列があることにより付けたテーブル設定を、全ての列を表示した後の描き直しで保つ（正常系）
test("test_render_now_when_columns_feature_kept", async () => {
  // 準備
  await loadElement();
  const byState = await renderedTable({ state: { hidden: ["updated"] } });
  const byColumn = await renderedTable({
    columns: columnsWithHidden(["updated"]),
  });
  toggleColumn({ element: byState, title: "更新日" });
  toggleColumn({ element: byColumn, title: "更新日" });
  // 実行
  const results = [];
  for (const properties of [
    { columns: columns() },
    { columns: columns() },
    { features: { count: {} } },
    { state: { hidden: [] } },
    { state: { sort: { key: "title", direction: "asc" } } },
  ]) {
    Object.assign(byState, properties);
    await flush();
    results.push(switchState(byState));
  }
  byState.remove();
  document.body.append(byState);
  await flush();
  results.push(switchState(byState));
  byColumn.columns = columns();
  await flush();
  results.push(switchState(byColumn));
  // 検証
  expect(results).toEqual(Array.from({ length: 7 }, () => SWITCHABLE));
  // 実行: もう一度列を隠す
  toggleColumn({ element: byState, title: "担当" });
  // 検証
  expect(shownColumns(byState)).toEqual(["title", "state", "updated"]);
});

// 列を隠していない表と、前の表が無い表には、テーブル設定を付けない（正常系）
test("test_render_now_when_columns_feature_not_added", async () => {
  // 準備
  await loadElement();
  const empty = await renderedTable({ state: { hidden: [] } });
  const firstColumn = await renderedTable({ state: { hidden: ["title"] } });
  const byFeature = await renderedTable({ features: { columns: {} } });
  const invalid = await renderedTable({ state: { hidden: ["updated"] } });
  const rendered = [empty, firstColumn].map(switchState);
  // 実行
  empty.columns = columns();
  firstColumn.columns = columns();
  toggleColumn({ element: byFeature, title: "担当" });
  toggleColumn({ element: byFeature, title: "担当" });
  byFeature.features = {};
  toggleColumn({ element: invalid, title: "更新日" });
  invalid.rows = [...rows(), ...rows()];
  await flush();
  const notice = invalid.querySelector(".mdmark-notice");
  invalid.rows = rows();
  await flush();
  // 検証
  expect(rendered).toEqual([NOT_SWITCHABLE, NOT_SWITCHABLE]);
  expect(notice).not.toBeNull();
  expect([empty, firstColumn, byFeature, invalid].map(switchState)).toEqual(
    Array.from({ length: 4 }, () => NOT_SWITCHABLE),
  );
});

// features.columns の enabled が false でも、state で隠した表はテーブル設定を保つ（正常系）
test("test_render_now_when_columns_feature_disabled", async () => {
  // 準備
  await loadElement();
  const features = { columns: { enabled: false } };
  const byState = await renderedTable({
    features,
    state: { hidden: ["updated"] },
  });
  const eyesBefore = switchState(byState).eyes;
  toggleColumn({ element: byState, title: "更新日" });
  // 実行
  byState.columns = columns();
  await flush();
  const byColumn = await renderedTable({
    features,
    columns: columnsWithHidden(["updated"]),
  });
  // 検証
  expect(eyesBefore).toBe(4);
  expect(switchState(byState)).toEqual(SWITCHABLE);
  expect(switchState(byColumn)).toEqual(NOT_SWITCHABLE);
});

// 利用者が隠した列を、描き直す直前の表で数える（正常系）
test("test_render_now_when_columns_feature_kept_after_user_hide", async () => {
  // 準備
  await loadElement();
  const element = await renderedTable({ features: { columns: {} } });
  toggleColumn({ element, title: "担当" });
  // 実行
  element.features = {};
  element.state = { hidden: [] };
  await flush();
  // 検証
  expect(switchState(element)).toEqual(SWITCHABLE);
});

// 表を描いた後の誤った columns は、例外を投げずに通知ブロックにする（異常系）
test("test_render_now_when_columns_invalid_after_render", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = columns();
  element.rows = rows();
  await flush();
  const { errors, stop } = recordErrors();
  // 実行
  const notices: string[] = [];
  for (const invalid of ["title", [...columns(), null]]) {
    element.columns = invalid;
    await flush();
    notices.push(element.querySelector(".mdmark-notice")?.innerHTML ?? "");
    element.columns = columns();
    await flush();
  }
  stop();
  // 検証
  expect(notices).toHaveLength(2);
  for (const notice of notices) {
    expect(notice).toContain("この表を表示できません");
  }
  expect(errors).toEqual([]);
  expect(element.querySelector("table")).not.toBeNull();
  expect(element.querySelector(".mdmark-notice")).toBeNull();
});

// 入力行の欄は、開いた時点で隠していない列になる（正常系）
test("test_render_now_when_add_input_follows_hidden", async () => {
  // 準備
  await loadElement();
  const element = createKeyedTable(() => null);
  element.columns = columnsWithHidden(["updated"]).map((column) =>
    column.key === "state" ? { ...column, hideMaxWidth: 2000 } : column,
  );
  await flush();
  toggleColumn({ element, title: "更新日" });
  toggleColumn({ element, title: "担当" });
  // 実行
  element.querySelector<HTMLButtonElement>(".mdmark-table-add-button")?.click();
  // 検証
  const labels = [
    ...element.querySelectorAll<HTMLInputElement>(
      ".mdmark-table-add-input input.mdmark-table-add-value",
    ),
  ].map((input) => input.closest("label")?.textContent.trim() ?? "");
  expect(labels).toEqual(["タイトル", "状態", "更新日"]);
});

// validateKey の例外では確定せず console.error に出す（異常系）
test("test_render_now_when_validate_key_throws", async () => {
  // 準備
  await loadElement();
  const error = new Error("検査の失敗");
  const element = createKeyedTable(() => {
    throw error;
  });
  await flush();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const added = vi.fn();
  element.addEventListener("mdmark-row-add", added);
  // 実行
  submitKey({ element, key: "T-6" });
  // 検証
  expect(added).not.toHaveBeenCalled();
  expect(element.querySelector(".mdmark-table-add-input")).not.toBeNull();
  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(error);
  consoleError.mockRestore();
});

// 行のキーで行へフォーカスを移し、無いキーでは何もしない（正常系）
test("test_focus_row", async () => {
  // 準備
  await loadElement();
  const element: StatefulTable = createTable();
  element.columns = columns();
  element.rows = rows().map((...[row, index]) => ({
    ...row,
    key: `T-${String(index + 1)}`,
  }));
  await flush();
  // 実行
  element.focusRow?.("T-4");
  const focused = document.activeElement;
  element.focusRow?.("X");
  // 検証
  expect(focused).toBe(element.querySelector('tr[data-key="T-4"]'));
  expect(document.activeElement).toBe(focused);
});

/** セルの文字の `offset` 文字目の前を座標つきで押す */
const clickBefore = ({
  cell,
  offset,
}: {
  cell: HTMLElement;
  offset: number;
}): void => {
  const node = [...cell.childNodes].find(
    (child) => child.nodeType === Node.TEXT_NODE,
  );
  if (!node) {
    throw new Error("文字がありません");
  }
  const range = document.createRange();
  range.setStart(node, offset);
  range.setEnd(node, offset + 1);
  const rect = range.getBoundingClientRect();
  cell.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      clientX: rect.left + 1,
      clientY: rect.top + rect.height / 2,
    }),
  );
};

// 列の editCaret を要素の editCaret より優先する（正常系）
test("test_render_now_when_edit_caret", async () => {
  // 準備
  await loadElement();
  const element: TableElement & { editCaret?: unknown } = createTable();
  element.editCaret = "select";
  element.columns = columns().map((column) =>
    column.key === "owner"
      ? { ...column, editCaret: "pointer" }
      : column.key === "updated"
        ? { ...column, editable: true }
        : column,
  );
  element.rows = rows().map((row) =>
    row.key === "R2"
      ? { ...row, values: { ...row.values, owner: "鈴木太郎" } }
      : row,
  );
  await flush();
  const cellOf = ({ key, column }: { key: string; column: number }) => {
    const row = bodyRows(element).find((tr) => tr.dataset["key"] === key);
    const cell = row?.children[column];
    if (!(cell instanceof HTMLElement)) {
      throw new Error("セルがありません");
    }
    return cell;
  };
  // 実行
  clickBefore({ cell: cellOf({ key: "R2", column: 2 }), offset: 2 });
  const owner = cellOf({ key: "R2", column: 2 }).querySelector("input");
  const ownerSelection = [owner?.selectionStart, owner?.selectionEnd];
  owner?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  clickBefore({ cell: cellOf({ key: "R2", column: 3 }), offset: 2 });
  const updated = cellOf({ key: "R2", column: 3 }).querySelector("input");
  // 検証
  expect(ownerSelection).toEqual([2, 2]);
  expect([updated?.selectionStart, updated?.selectionEnd]).toEqual([
    0,
    "2026-11-22".length,
  ]);
});

// features.add の文言を行のキーの誤りに出す（正常系）
test("test_render_now_when_key_messages_given", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = columns();
  element.rows = rows();
  element.features = {
    add: {
      keyTitle: "ID",
      emptyKeyMessage: "ID を入力してください",
      duplicateKeyMessage: "{key} はすでにあります",
    },
  };
  await flush();
  const details: unknown[] = [];
  element.addEventListener("mdmark-row-add", (event) => {
    details.push((event as CustomEvent).detail);
  });
  // 実行
  submitKey({ element, key: "" });
  const empty = addError(element);
  submitKey({ element, key: "R1" });
  const duplicated = addError(element);
  // 検証
  expect([empty, duplicated]).toEqual([
    "ID を入力してください",
    "R1 はすでにあります",
  ]);
  expect(details).toHaveLength(0);
});

/** 1 ページの行数を持つ要素 */
type PagedTable = StatefulTable & { pageSize?: unknown };

/** ページの操作の `{今} / {全}` の文字 */
const pagerPage = (element: HTMLElement): string =>
  (
    element.querySelector('.mdmark-table-pager-page [aria-hidden="true"]')
      ?.textContent ?? ""
  ).trim();

/** mdmark-table-state の detail を記録する */
const recordStates = (element: HTMLElement): Array<{ page?: unknown }> => {
  const details: Array<{ page?: unknown }> = [];
  element.addEventListener("mdmark-table-state", (event) => {
    details.push((event as CustomEvent<{ page?: unknown }>).detail);
  });
  return details;
};

// 行のデータと 1 ページの行数を指定し直すと、今のページを保つ・合わせる・1 に戻し、変わったときだけ mdmark-table-state を送信する（正常系）
test("test_render_now_when_paged", async () => {
  // 準備
  await loadElement();
  const element: PagedTable = createTable();
  const details = recordStates(element);
  element.columns = columns();
  element.rows = rows();
  element.pageSize = 2;
  element.state = { page: 3 };
  await flush();
  const drawn = pagerPage(element);
  const sixth = {
    key: "R6",
    values: { title: "追加", state: "未着手", owner: "佐藤", updated: null },
  };
  // 実行
  element.rows = [...rows(), sixth];
  await flush();
  // 検証
  expect(drawn).toBe("3 / 3");
  expect(pagerPage(element)).toBe("3 / 3");
  expect(details).toHaveLength(0);
  // 実行
  element.rows = rows().slice(0, 4);
  await flush();
  // 検証
  expect(pagerPage(element)).toBe("2 / 2");
  expect(details.map((detail) => detail.page)).toEqual([2]);
  // 実行
  element.pageSize = 3;
  await flush();
  // 検証
  expect(pagerPage(element)).toBe("1 / 2");
  expect(details.map((detail) => detail.page)).toEqual([2, 1]);
});

// 誤った pageSize は例外を投げずに通知ブロックを描き、null で区切りを解除する（異常系）
test("test_render_now_when_page_size_invalid", async () => {
  // 準備
  await loadElement();
  const element: PagedTable = createTable();
  element.columns = columns();
  element.rows = rows();
  // 実行
  const assign = () => {
    element.pageSize = 0;
  };
  expect(assign).not.toThrow();
  await flush();
  const noticeHtml = element.querySelector(".mdmark-notice")?.innerHTML ?? "";
  element.pageSize = null;
  await flush();
  // 検証
  expect(noticeHtml).toContain("<code>pageSize</code>");
  expect(
    bodyRows(element).filter(
      (row) => !row.hidden && !row.classList.contains("is-page-hidden"),
    ),
  ).toHaveLength(5);
  expect(element.querySelector(".mdmark-table-pager")).toBeNull();
});

// 別のページの行はそのページへ移って mdmark-table-state を 1 回送信する（正常系）
test("test_focus_row_when_other_page", async () => {
  // 準備
  await loadElement();
  const element: PagedTable = createTable();
  const details = recordStates(element);
  element.columns = columns();
  element.rows = rows().map((...[row, index]) => ({
    ...row,
    key: `T-${String(index + 1)}`,
  }));
  element.pageSize = 2;
  await flush();
  // 実行
  element.focusRow?.("T-5");
  // 検証
  expect(document.activeElement).toBe(
    element.querySelector('tr[data-key="T-5"]'),
  );
  expect(details.map((detail) => detail.page)).toEqual([3]);
});

/** アプリが行を処理する要素 */
type AppTable = PagedTable & { rowProcessing?: unknown; totalRows?: unknown };

/** アプリが行を処理する表の 4 列の定義 */
const appColumns = () => [
  { key: "title", title: "タイトル", filter: { type: "text" as const } },
  {
    key: "state",
    title: "状態",
    filter: { options: ["未着手", "進行中", "完了"] },
  },
  { key: "owner", title: "担当", editable: true },
  { key: "updated", title: "更新日" },
];

/** キーを付けた 1 行のデータ */
const appRow = ({ key, owner = "佐藤" }: { key: string; owner?: string }) => ({
  key,
  values: { title: key, state: "進行中", owner, updated: "2026-11-20" },
});

/** 1 ページ 2 行の、アプリが行を処理する要素を配置して描く */
const createAppTable = async ({
  total = 5,
  features,
  state,
}: {
  total?: number;
  features?: unknown;
  state?: unknown;
} = {}): Promise<AppTable> => {
  await loadElement();
  const element: AppTable = createTable();
  element.rowProcessing = "app";
  element.pageSize = 2;
  element.totalRows = total;
  element.columns = appColumns();
  element.rows = [appRow({ key: "R1" }), appRow({ key: "R2" })];
  element.features = features;
  element.state = state;
  await flush();
  return element;
};

/** 要素の中身を丸ごと置き換えた回数を記録する */
const countRedraws = (element: HTMLElement): (() => number) => {
  const watch = new MutationObserver((list) => records.push(...list));
  const records: MutationRecord[] = [];
  watch.observe(element, { childList: true });
  return () => {
    records.push(...watch.takeRecords());
    return records.filter((record) => record.addedNodes.length > 0).length;
  };
};

/** ページの操作の範囲の文字 */
const pagerRange = (element: HTMLElement): string =>
  (
    element.querySelector(".mdmark-table-pager-range")?.textContent ?? ""
  ).trim();

// アプリが行を処理する表は、rows と totalRows の代入で表を作り直さず、状態を送信しない（正常系）
test("test_render_now_when_app_rows_replaced", async () => {
  // 準備
  const element = await createAppTable();
  const details = recordStates(element);
  element.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const table = element.querySelector("table");
  const drawer = element.querySelector(".mdmark-filter-drawer:not([hidden])");
  const redraws = countRedraws(element);
  // 実行
  element.rows = [appRow({ key: "R3" }), appRow({ key: "R4" })];
  element.totalRows = 3;
  await flush();
  // 検証
  expect(drawer).not.toBeNull();
  expect(redraws()).toBe(0);
  expect(element.querySelector("table")).toBe(table);
  expect(element.querySelector(".mdmark-filter-drawer:not([hidden])")).toBe(
    drawer,
  );
  expect(shownKeys(element)).toEqual(["R3", "R4"]);
  expect(pagerRange(element)).toBe("3 件中 1〜2 件");
  expect(details).toHaveLength(0);
  // 実行
  element.columns = appColumns();
  await flush();
  // 検証
  expect(redraws()).toBe(1);
});

// アプリが行を処理する表の誤った totalRows は例外を投げずに通知ブロックを描き、正しい値で表を描く（異常系）
test("test_render_now_when_app_total_invalid", async () => {
  // 準備
  const element = await createAppTable();
  // 実行
  expect(() => {
    element.totalRows = -1;
  }).not.toThrow();
  await flush();
  const notice = element.querySelector(".mdmark-notice")?.innerHTML ?? "";
  element.totalRows = 5;
  await flush();
  // 検証
  expect(notice).toContain("<code>totalRows</code>");
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(shownKeys(element)).toEqual(["R1", "R2"]);
});

// 編集中に行を入れ替えると編集を通知せずに取り消し、入れ替えた行で編集と行の追加を検査する（正常系）
test("test_render_now_when_app_rows_replaced_while_editing", async () => {
  // 準備
  const element = await createAppTable({
    features: { add: { keyTitle: "行のキー" } },
  });
  const edits: unknown[] = [];
  const added: unknown[] = [];
  element.addEventListener("mdmark-cell-edit", (event) => {
    edits.push((event as CustomEvent).detail);
  });
  element.addEventListener("mdmark-row-add", (event) => {
    added.push((event as CustomEvent<{ key: string }>).detail.key);
  });
  /** 先頭の行の担当のセルの編集を始め、入力欄を返却する */
  const startEdit = (): HTMLInputElement => {
    const cell = bodyRows(element)[0]?.cells[2];
    cell?.click();
    return elementOf({
      value: cell?.querySelector("input") ?? null,
      type: HTMLInputElement,
    });
  };
  startEdit().value = "佐藤さ";
  // 実行
  element.rows = [
    appRow({ key: "R7", owner: "田中" }),
    appRow({ key: "R8", owner: "鈴木" }),
  ];
  await flush();
  // 検証
  expect(edits).toHaveLength(0);
  expect(document.activeElement).toBe(bodyRows(element)[0]);
  expect(startEdit().value).toBe("田中");
  // 実行・検証: 今の行のキーは重なりの誤りになり、前の行のキーは追加できる
  submitKey({ element, key: "R7" });
  expect(addError(element)).toContain("R7");
  expect(added).toEqual([]);
  submitKey({ element, key: "R1" });
  expect(added).toEqual(["R1"]);
});

// 行を押せない指定の表は、行の押下を送信せず、代入し直すと行を押せる表に戻る（正常系）
test("test_render_now_when_rowpress_disabled", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  const clicks: unknown[] = [];
  element.addEventListener("mdmark-row-click", (event) => {
    clicks.push((event as CustomEvent).detail);
  });
  element.columns = columns();
  element.rows = rows();
  element.features = { rowpress: { enabled: false } };
  await flush();
  // 実行
  bodyRows(element)[0]?.cells[0]?.click();
  const idle = clicks.length;
  const role = element.querySelector("table")?.getAttribute("role");
  const pressable = element.querySelectorAll(".mdmark-row-pressable").length;
  element.features = {};
  await flush();
  bodyRows(element)[0]?.cells[0]?.click();
  // 検証
  expect([idle, role, pressable]).toEqual([0, "grid", 0]);
  expect(clicks).toEqual([{ key: "R1" }]);
});

// 状態を戻して描いた行を押せない表は、最初の編集できるセルか、描き直す前と同じキーのセルを tabindex=0 にする（正常系）
test("test_render_now_when_unpressable_state_restored", async () => {
  // 準備
  await loadElement();
  const draw = async (state?: unknown) => {
    const element: StatefulTable = createTable();
    element.columns = columns().map((column) =>
      ["state", "owner"].includes(column.key)
        ? { ...column, editable: true }
        : column,
    );
    element.rows = rows();
    element.features = { rowpress: { enabled: false }, reorder: {} };
    if (state !== undefined) {
      element.state = state;
    }
    await flush();
    return element;
  };
  /** `tabindex="0"` のセルと、表示の順で最初の編集できるセル */
  const focusCells = (element: HTMLElement) => ({
    current: [...element.querySelectorAll('tbody td[tabindex="0"]')],
    first: [...element.querySelectorAll("tbody .mdmark-cell-editable")].slice(
      0,
      1,
    ),
  });
  // 実行
  const sorted = await draw({ sort: { key: "state", direction: "asc" } });
  const ordered = await draw({
    order: ["title", "owner", "state", "updated"],
  });
  const redrawn = await draw();
  // 1 回目で降順、2 回目で昇順になる
  for (const direction of ["descending", "ascending"]) {
    sortButton({ element: redrawn, column: 1 }).click();
    expect(
      redrawn
        .querySelector('th[data-column-key="state"]')
        ?.getAttribute("aria-sort"),
    ).toBe(direction);
  }
  await flush();
  redrawn.features = { rowpress: { enabled: false }, count: {} };
  await flush();
  // 検証
  expect(bodyRows(sorted)[0]?.dataset["key"]).not.toBe("R1");
  expect(bodyRows(redrawn)[0]?.dataset["key"]).not.toBe("R1");
  expect(
    ordered.querySelector("tbody .mdmark-cell-editable")?.textContent,
  ).toBe(rows()[0]?.values.owner);
  for (const element of [sorted, ordered]) {
    const { current, first } = focusCells(element);
    expect(current).toHaveLength(1);
    expect(current[0]).toBe(first[0]);
  }
  expect(focusCells(redrawn).current).toEqual([
    redrawn.querySelector('tr[data-key="R1"] .mdmark-cell-editable'),
  ]);
});

// 行を押せない表の行を代入し直すと、同じ行と列のセルへフォーカスを戻す（正常系）
test("test_render_now_when_app_rows_replaced_with_cell_focus", async () => {
  // 準備
  const element = await createAppTable({
    features: { rowpress: { enabled: false } },
  });
  const button = addOutsideButton({ root: element, place: "before" });
  const spacer = document.createElement("div");
  spacer.style.height = "3000px";
  element.append(spacer);
  const edits: unknown[] = [];
  element.addEventListener("mdmark-cell-edit", (event) => {
    edits.push((event as CustomEvent).detail);
  });
  const ownerOf = (index: number) => bodyRows(element)[index]?.cells[2];
  button.focus();
  await tabUntil(defined(ownerOf(0)));
  await userEvent.keyboard("{ArrowDown}");
  const moved = document.activeElement === ownerOf(1);
  window.scrollTo(0, 1200);
  const before = window.scrollY;
  // 実行
  element.rows = [appRow({ key: "R3" }), appRow({ key: "R2" })];
  await flush();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  // 検証
  expect(moved).toBe(true);
  expect(before).toBeGreaterThan(600);
  expect(document.activeElement).toBe(ownerOf(1));
  expect(bodyRows(element)[1]?.dataset["key"]).toBe("R2");
  expect(window.scrollY).toBe(before);
  // 実行: 編集中の R2 を除き、前の並びで次の R4 を 2 行目に残す
  element.pageSize = 3;
  element.rows = ["R3", "R2", "R4"].map((key) => appRow({ key }));
  await flush();
  ownerOf(1)?.click();
  const editing = ownerOf(1)?.querySelector("input");
  element.rows = [appRow({ key: "R3" }), appRow({ key: "R4" })];
  await flush();
  // 検証
  expect(editing).toBeInstanceOf(HTMLInputElement);
  expect(document.activeElement).toBe(ownerOf(1));
  expect(element.querySelectorAll("tbody tr[tabindex]")).toHaveLength(0);
  expect(edits).toEqual([]);
});

// 取り外して戻した要素は、部分更新せずに描き直して操作を付ける（正常系）
test("test_render_now_when_app_reconnected", async () => {
  // 準備
  const element = await createAppTable();
  const details = recordStates(element);
  element.remove();
  element.rows = [appRow({ key: "R5" })];
  await flush();
  const redraws = countRedraws(element);
  // 実行
  document.body.append(element);
  await flush();
  sortButton({ element, column: 3 }).click();
  // 検証
  expect(redraws()).toBe(1);
  expect(shownKeys(element)).toEqual(["R5"]);
  expect(details).toHaveLength(1);
});

// アプリが行を処理する表でページを最後のページに合わせた通知が 1 回のみ届く（正常系）
test("test_render_now_when_app_page_clamped_once", async () => {
  // 準備
  const element = await createAppTable({ total: 10, state: { page: 5 } });
  const details = recordStates(element);
  const drawn = pagerPage(element);
  // 実行
  element.columns = appColumns();
  element.totalRows = 5;
  await flush();
  // 検証
  expect(drawn).toBe("5 / 5");
  expect(details.splice(0).map((detail) => detail.page)).toEqual([3]);
  // 実行
  element.state = { page: 9 };
  await flush();
  // 検証
  expect(details.splice(0).map((detail) => detail.page)).toEqual([3]);
  // 実行
  element.state = { page: 2 };
  await flush();
  // 検証
  expect(details).toHaveLength(0);
  expect(pagerPage(element)).toBe("2 / 3");
});

// 列を並べ替えた後に行を入れ替えても、render の結果をその列のセルに描く（正常系）
test("test_render_now_when_app_rows_replaced_after_reorder", async () => {
  // 準備
  const element = await createAppTable({ features: { reorder: {} } });
  element.columns = appColumns().map((column) =>
    column.key === "owner"
      ? {
          ...column,
          render: ({ value }: { value: unknown }) => `担当:${String(value)}`,
        }
      : column,
  );
  element.state = { order: ["title", "owner", "state", "updated"] };
  await flush();
  const redraws = countRedraws(element);
  // 実行
  element.rows = [appRow({ key: "R3", owner: "田中" })];
  await flush();
  // 検証
  expect(redraws()).toBe(0);
  expect(
    [...(bodyRows(element)[0]?.cells ?? [])].map((cell) => cell.textContent),
  ).toEqual(["R3", "担当:田中", "進行中", "2026-11-20"]);
});

// 表を印刷の前に測り、要素を外した後は測らない（正常系）
test("test_render_now_when_printed", async () => {
  // 準備
  const element = createTable();
  const keys = Array.from(
    { length: 24 },
    (...[, index]) => `c${String(index)}`,
  );
  element.columns = keys.map((key) => ({ key, title: key }));
  element.rows = [
    { key: "R1", values: Object.fromEntries(keys.map((key) => [key, "v"])) },
  ];
  await flush();
  const table = element.querySelector(".mdmark-table-scroll > table");
  const count = document.adoptedStyleSheets.length;
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  const printing = table?.hasAttribute("data-print-width");
  window.dispatchEvent(new Event("afterprint"));
  const printed = table?.hasAttribute("data-print-width");
  element.remove();
  await flush();
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(printing).toBe(true);
  expect(printed).toBe(false);
  expect(document.adoptedStyleSheets).toHaveLength(count);
});

/** 予約した描画と、その間に予約された描画を、フレームを挟まずに待つ */
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 4; turn += 1) {
    await new Promise<void>((resolve) => {
      queueMicrotask(resolve);
    });
  }
};

/** 描いた要素を、指定した数だけ配置する */
const createDrawn = async (count: number): Promise<StatefulTable[]> => {
  await loadElement();
  const tables = Array.from({ length: count }, (): StatefulTable => {
    const element = createTable();
    element.columns = columns();
    element.rows = rows();
    return element;
  });
  await flush();
  return tables;
};

/** 先頭の列のセルを描く最初の 1 回だけ `run` を呼ぶ 4 列の定義 */
const columnsWithFirstRender = (run: () => void) => {
  let called = false;
  return columns().map((...[column, index]) =>
    index === 0
      ? {
          ...column,
          render: ({ value }: { value: unknown }) => {
            if (!called) {
              called = true;
              run();
            }
            return String(value);
          },
        }
      : column,
  );
};

/** 条件に合う見出しのセルの `offsetWidth` の読み取りで例外を投げ、元に戻す関数を返却する */
const failHeadWidth = ({
  when,
  error,
}: {
  when: (head: HTMLElement) => boolean;
  error: Error;
}): (() => void) => {
  const original = defined(
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth"),
  );
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    ...original,
    get(this: HTMLElement): number {
      if (this.tagName === "TH" && when(this)) {
        throw error;
      }
      return Number(original.get?.call(this));
    },
  });
  return () => {
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", original);
  };
};

/** `window` の `error` イベントの値を記録し、記録と受け取りを取り除く関数を返却する */
const recordErrors = (): { errors: unknown[]; stop: () => void } => {
  const errors: unknown[] = [];
  const onError = (event: ErrorEvent): void => {
    errors.push(event.error);
    event.preventDefault();
  };
  window.addEventListener("error", onError);
  return {
    errors,
    stop: () => {
      window.removeEventListener("error", onError);
    },
  };
};

/** 並べ替えの向き（列ごと） */
const sortStates = (element: HTMLElement): Array<string | null> =>
  [...element.querySelectorAll("thead th")].map((head) =>
    head.getAttribute("aria-sort"),
  );

// 描いている途中で取り除かれた要素は、操作を残さない（正常系）
test("test_render_now_when_removed_while_rendering", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  await flush();
  const listeners = new Map<unknown, unknown>();
  const added = vi.spyOn(window, "addEventListener");
  const removed = vi.spyOn(window, "removeEventListener");
  // 実行
  element.columns = columnsWithFirstRender(() => {
    element.remove();
  });
  element.rows = rows();
  await settle();
  for (const [type, listener] of added.mock.calls) {
    listeners.set(listener, type);
  }
  for (const [, listener] of removed.mock.calls) {
    listeners.delete(listener);
  }
  const attachedCount = added.mock.calls.length;
  added.mockRestore();
  removed.mockRestore();
  element
    .querySelectorAll("thead th")[3]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort")
    ?.click();
  // 検証
  expect(shownKeys(element)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
  expect(attachedCount).toBeGreaterThan(0);
  expect([...listeners.values()]).toEqual([]);
  // 実行・検証: ページへ戻すと操作を付けて描き直す
  document.body.append(element);
  await flush();
  sortButton({ element, column: 3 }).click();
  expect(shownKeys(element)).toEqual(["R2", "R5", "R1", "R3", "R4"]);
});

// 描いている途中で代入された状態を、次の描画で適用する（正常系）
test("test_render_now_when_state_assigned_while_rendering", async () => {
  // 準備
  await loadElement();
  const element: StatefulTable = createTable();
  // 実行
  element.columns = columnsWithFirstRender(() => {
    element.state = { sort: { key: "updated", direction: "desc" } };
  });
  element.rows = rows();
  await flush();
  // 検証
  expect(sortStates(element)[3]).toBe("descending");
  expect(shownKeys(element)).toEqual(["R2", "R5", "R1", "R3", "R4"]);
});

// 表の操作を解除して中を空にし、代入し直すと描く（正常系）
test("test_discard", async () => {
  // 準備
  const [element] = await createDrawn(1);
  const table: StatefulTable & { discard?: () => void } = defined(element);
  // 実行
  table.discard?.();
  const children = table.childElementCount;
  table.rows = rows();
  await flush();
  sortButton({ element: table, column: 3 }).click();
  // 検証
  expect(children).toBe(0);
  expect(shownKeys(table)).toEqual(["R2", "R5", "R1", "R3", "R4"]);
});

// 適用する前に失敗した state を次の描画で適用し、途中で代入された state を優先する（正常系）
test("test_discard_when_state_assigned", async () => {
  // 準備
  await loadElement();
  const { errors, stop } = recordErrors();
  const failed: StatefulTable = createTable();
  const reassigned: StatefulTable = createTable();
  const error = new Error("値の読み取りの失敗");
  let reads = 0;
  // 実行: 指定の確認の後の読み取りで失敗させ、行だけを代入し直す
  failed.columns = columns();
  failed.state = { sort: { key: "updated", direction: "desc" } };
  failed.rows = rows().map((...[row, index]) =>
    index === 0
      ? {
          key: row.key,
          get values() {
            reads += 1;
            if (reads > 1) {
              throw error;
            }
            return row.values;
          },
        }
      : row,
  );
  await settle();
  const childrenAfterFailure = failed.childElementCount;
  failed.rows = rows();
  await settle();
  // 実行: 描く途中で別の状態を代入した後に、列の幅の計測で失敗させる
  let failing = true;
  const restore = failHeadWidth({
    when: (head) => {
      const hit = failing && reassigned.contains(head);
      failing &&= !hit;
      return hit;
    },
    error,
  });
  reassigned.columns = columnsWithFirstRender(() => {
    reassigned.state = { sort: { key: "title", direction: "asc" } };
  });
  reassigned.state = { sort: { key: "updated", direction: "desc" } };
  reassigned.rows = rows();
  await settle();
  restore();
  stop();
  // 検証
  expect(childrenAfterFailure).toBe(0);
  expect(errors).toEqual([error, error]);
  expect(sortStates(failed)[3]).toBe("descending");
  expect(failing).toBe(false);
  expect(sortStates(reassigned)[0]).toBe("ascending");
  expect(sortStates(reassigned)[3]).not.toBe("descending");
});

// 同じマイクロタスクの予約を 1 回にまとめる（正常系）
test("test_reserve_render_when_reserved_together", async () => {
  // 準備
  await loadElement();
  const tables = Array.from({ length: 3 }, createTable);
  await flush();
  const queue = vi.spyOn(globalThis, "queueMicrotask");
  // 実行
  for (const element of tables) {
    element.columns = columns();
    element.rows = rows();
  }
  const queued = queue.mock.calls.length;
  queue.mockRestore();
  await flush();
  // 検証
  expect(queued).toBe(1);
  expect(tables.map((element) => bodyRows(element).length)).toEqual([5, 5, 5]);
});

// 描く間に予約された要素は、次のマイクロタスクで描く（正常系）
test("test_reserve_render_when_reserved_while_rendering", async () => {
  // 準備
  const [drawn] = await createDrawn(1);
  const other = defined(drawn);
  const element = createTable();
  await flush();
  const shown: string[][] = [];
  // 実行
  element.columns = columnsWithFirstRender(() => {
    other.rows = rows().slice(0, 2);
  });
  element.rows = rows();
  queueMicrotask(() => {
    shown.push(shownKeys(other));
    queueMicrotask(() => {
      shown.push(shownKeys(other));
    });
  });
  await flush();
  // 検証
  expect(shown).toEqual([
    ["R1", "R2", "R3", "R4", "R5"],
    ["R1", "R2"],
  ]);
});

// 要素の数によらず、レイアウトの計算の回数を同じにする（正常系）
test("test_render_reserved_when_many_elements", async () => {
  // 準備
  await loadElement();
  /** 列の幅とピン止めの状態を持つ要素を並べて描き、行を置き換え、描き直して、それぞれの回数を返却する */
  const drawMany = async (count: number) => {
    const tables = Array.from(
      { length: count },
      (): StatefulTable => createTable(),
    );
    await flush();
    const first = await countLayouts(async () => {
      for (const element of tables) {
        element.columns = columns();
        element.rows = rows().slice(0, 3);
        element.state = { pinned: ["title"], widths: { owner: 10 } };
      }
      await settle();
    });
    const replaced = await countLayouts(async () => {
      for (const element of tables) {
        element.rows = rows().slice(1, 4);
      }
      await settle();
    });
    const redrawn = await countLayouts(async () => {
      for (const element of tables) {
        element.columns = columns();
      }
      await settle();
    });
    const keys = tables.map(shownKeys);
    for (const element of tables) {
      element.remove();
    }
    return {
      layouts: [first.layouts, replaced.layouts, redrawn.layouts],
      keys,
    };
  };
  // 実行
  const two = await drawMany(2);
  const six = await drawMany(6);
  // 検証
  expect(six.layouts).toEqual(two.layouts);
  expect(six.keys).toEqual(Array.from({ length: 6 }, () => ["R2", "R3", "R4"]));
});

// 工程の途中で例外が起きた要素だけを片付け、ほかの要素を描き終える（異常系）
test("test_render_reserved_when_failed_between_steps", async () => {
  // 準備
  const tables = await createDrawn(3);
  const failing = defined(tables[1]);
  const error = new Error("計測の失敗");
  const { errors, stop } = recordErrors();
  const restore = failHeadWidth({
    when: (head) => failing.contains(head),
    error,
  });
  // 実行
  for (const element of tables) {
    element.columns = columns();
    element.rows = rows().slice(0, 2);
  }
  await settle();
  restore();
  stop();
  // 検証
  expect(tables.map(shownKeys)).toEqual([["R1", "R2"], [], ["R1", "R2"]]);
  expect(failing.childElementCount).toBe(0);
  expect(errors).toEqual([error]);
});

// 描き始める前に代入し直された要素は、新しい値で 1 回だけ描く（正常系）
test("test_render_reserved_when_assigned_while_rendering", async () => {
  // 準備
  await loadElement();
  const first = createTable();
  const second = createTable();
  await flush();
  vi.mocked(renderTable).mockClear();
  // 実行
  first.columns = columnsWithFirstRender(() => {
    second.rows = rows().slice(3);
  });
  first.rows = rows();
  second.columns = columns();
  second.rows = rows().slice(0, 1);
  await flush();
  // 検証
  expect(
    vi.mocked(renderTable).mock.calls.map(([options]) => options.rowKeys),
  ).toEqual([
    ["R1", "R2", "R3", "R4", "R5"],
    ["R4", "R5"],
  ]);
  expect(shownKeys(second)).toEqual(["R4", "R5"]);
});

/** 縦と横にはみ出す表の列の定義 */
const filledColumns = () =>
  wideColumns({ count: 12 }).map((...[column, index]) =>
    index === 0 ? { ...column, filter: { type: "text" as const } } : column,
  );

/** 高さ 240px の要素に `fill` を指定して、`count` 行の表を描く */
const createFilled = async ({
  count,
  pageSize,
}: {
  count: number;
  pageSize?: number;
}) => {
  const element: TableElement & {
    fill?: unknown;
    pageSize?: unknown;
    state?: unknown;
  } = createTable();
  element.style.width = "600px";
  element.style.height = "240px";
  const columns = filledColumns();
  const assignRows = async (next: number): Promise<void> => {
    element.rows = filledRows({ count: next, columns });
    await flush();
  };
  element.columns = columns;
  element.fill = true;
  element.pageSize = pageSize;
  await assignRows(count);
  const scroller = () =>
    elementOf({
      value: element.querySelector(".mdmark-table-scroll"),
      type: HTMLElement,
    });
  const scrolled = () => [scroller().scrollTop, scroller().scrollLeft];
  return { element, assignRows, scroller, scrolled };
};

// fill で要素に data-fill を付け、表を要素の高さに収める（正常系）
test("test_render_now_when_fill", async () => {
  // 実行
  const { element, scroller } = await createFilled({ count: 20 });
  const measure = () => ({
    marked: element.hasAttribute("data-fill"),
    over:
      scroller().getBoundingClientRect().bottom -
      element.getBoundingClientRect().bottom,
    hidden: scroller().scrollHeight - scroller().clientHeight,
  });
  const filled = measure();
  element.fill = false;
  await flush();
  const released = measure();
  // 検証
  expect(filled.marked).toBe(true);
  expect(filled.over).toBeLessThanOrEqual(0.5);
  expect(filled.hidden).toBeGreaterThan(0);
  expect(released.marked).toBe(false);
  expect(released.hidden).toBe(0);
});

// fill の描き直しで、縦と横のスクロールの位置を保つ（正常系）
test("test_render_now_when_fill_redrawn", async () => {
  // 準備
  const { element, assignRows, scroller, scrolled } = await createFilled({
    count: 20,
  });
  scroller().scrollTo(50, 100);
  // 実行
  element.columns = filledColumns();
  await assignRows(20);
  const same = scrolled();
  element.columns = filledColumns();
  await assignRows(8);
  // 検証
  const end = scroller().scrollHeight - scroller().clientHeight;
  expect(same).toEqual([100, 50]);
  expect(end).toBeGreaterThan(0);
  expect(scrolled()[0]).toBe(Math.min(100, end));
});

// 描き直しで並べ替え・絞り込み・ページが変わる場合は、縦の位置のみを先頭にする（正常系）
test("test_render_now_when_fill_state_changed", async () => {
  const cases: Array<{ change: Record<string, unknown>; top: number }> = [
    {
      change: { state: { sort: { key: "c1", direction: "asc" } } },
      top: 0,
    },
    { change: { state: { filters: { c0: "c0-" } } }, top: 0 },
    { change: { state: { page: 2 } }, top: 0 },
    { change: { pageSize: 30 }, top: 0 },
    { change: { state: { page: 1 } }, top: 100 },
  ];
  for (const { change, top } of cases) {
    // 準備
    const { element, scroller, scrolled } = await createFilled({
      count: 40,
      pageSize: 20,
    });
    scroller().scrollTo(50, 100);
    // 実行
    Object.assign(element, change);
    await flush();
    // 検証
    expect([change, scrolled()]).toEqual([change, [top, 50]]);
  }
});

// 真偽値でない fill は通知ブロックにし、data-fill を取り除く（異常系）
test("test_render_now_when_fill_invalid", async () => {
  // 準備
  const { element } = await createFilled({ count: 2 });
  const marked = element.hasAttribute("data-fill");
  // 実行
  const assign = () => {
    element.fill = "yes";
  };
  // 検証
  expect(assign).not.toThrow();
  await flush();
  expect(marked).toBe(true);
  expect(element.querySelector(".mdmark-notice")?.innerHTML).toContain(
    "<code>fill</code>",
  );
  expect(element.hasAttribute("data-fill")).toBe(false);
});

/** 767px 以下で隠す、折り返す長い文字の列を持つ列の定義 */
const narrowColumns = () => [
  { key: "title", title: "タイトル" },
  { key: "state", title: "状態" },
  { key: "note", title: "備考", hideMaxWidth: 767 },
];

/** `narrowColumns` の 100 行の行のデータ */
const narrowRows = () =>
  Array.from({ length: 100 }, (...[, index]) => ({
    key: `R${String(index)}`,
    values: {
      title: `作業 ${String(index)}`,
      state: "進行中",
      note: "狭い幅で折り返す長い備考の文字。".repeat(8),
    },
  }));

// 狭い幅で列が隠れている表の描き直しで、縦の位置を保つ（正常系）
test("test_render_now_when_fill_redrawn_with_hidden_columns", async () => {
  await loadElement();
  const changes: Array<Record<string, unknown>> = [
    {},
    { columns: narrowColumns() },
    { state: {} },
    { features: {} },
  ];
  for (const padding of ["0", "0 20px"]) {
    for (const change of changes) {
      // 準備
      const element: TableElement & { fill?: unknown } = createTable();
      element.style.cssText = `width: 390px; height: 240px; padding: ${padding}`;
      element.columns = narrowColumns();
      element.rows = narrowRows();
      element.fill = true;
      await flush();
      await nextFrames();
      const scroller = () =>
        elementOf({
          value: element.querySelector(".mdmark-table-scroll"),
          type: HTMLElement,
        });
      scroller().scrollTop = 1500;
      const before = scroller().scrollTop;
      // 実行
      Object.assign(element, change, { rows: narrowRows() });
      await flush();
      const drawn = scroller().scrollTop;
      await nextFrames();
      // 検証
      expect(element.querySelector(".is-narrow-hidden")).not.toBeNull();
      expect(before).toBe(1500);
      expect(Math.abs(drawn - 1500)).toBeLessThanOrEqual(1);
      expect(Math.abs(scroller().scrollTop - 1500)).toBeLessThanOrEqual(1);
    }
  }
});

// resetKey が変わった場合のみ、縦の位置を先頭へ戻す（正常系）
test("test_render_now_when_reset_key_changed", async () => {
  const next = { scrollPosition: { resetKey: "b" } };
  const cases: Array<{
    name: string;
    change: () => Record<string, unknown>;
    top: number;
    count?: number;
    app?: boolean;
  }> = [
    {
      name: "同じキー",
      change: () => ({ scrollPosition: { resetKey: "a" } }),
      top: 100,
    },
    { name: "別のキー", change: () => next, top: 0 },
    {
      name: "別のキーと列",
      change: () => ({ ...next, columns: filledColumns() }),
      top: 0,
    },
    {
      name: "別のキーと絞り込んだ行",
      change: () => ({ ...next, totalRows: 12 }),
      top: 0,
      count: 12,
      app: true,
    },
    {
      name: "指定の解除",
      change: () => ({ scrollPosition: undefined }),
      top: 0,
    },
    {
      name: "空文字列",
      change: () => ({ scrollPosition: { resetKey: "" } }),
      top: 0,
    },
  ];
  for (const { name, change, top, count = 20, app = false } of cases) {
    // 準備
    const { element, assignRows, scroller, scrolled } = await createFilled({
      count: 20,
    });
    Object.assign(element, {
      scrollPosition: { resetKey: "a" },
      ...(app ? { rowProcessing: "app", totalRows: 20 } : {}),
    });
    await flush();
    scroller().scrollTo(50, 100);
    // 実行
    Object.assign(element, change());
    await assignRows(count);
    // 検証
    expect([name, scrolled()]).toEqual([name, [top, 50]]);
  }
});

/** 1 列目を編集できる、縦と横にはみ出す表の列の定義 */
const editableFilledColumns = () =>
  filledColumns().map((...[column, index]) =>
    index < 2 ? { ...column, editable: true } : column,
  );

/** 本文のセルの編集を始め、入力欄を返却する */
const editCell = ({
  element,
  row,
  column,
}: {
  element: HTMLElement;
  row: number;
  column: number;
}): HTMLInputElement => {
  const cell = defined(bodyRows(element)[row]?.cells[column]);
  cell.click();
  return elementOf({
    value: cell.querySelector("input"),
    type: HTMLInputElement,
  });
};

// scrollPosition のみの代入では、行を置き換えず、編集中のセルを保つ（正常系）
test("test_render_now_when_reset_key_only", async () => {
  const preparations: Array<{
    name: string;
    prepare: (table: Awaited<ReturnType<typeof createFilled>>) => Promise<void>;
  }> = [
    { name: "最初に描いた後", prepare: () => Promise.resolve() },
    {
      name: "行のみを代入し直した後",
      prepare: ({ assignRows }) => assignRows(20),
    },
    {
      name: "長文の列になる値で編集を確定した後",
      prepare: async ({ element }) => {
        const input = editCell({ element, row: 0, column: 1 });
        input.value = "長文の列として扱う長さの、折り返す文字に変更する";
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
        await flush();
      },
    },
  ];
  for (const fill of [true, false]) {
    for (const { name, prepare } of preparations) {
      // 準備
      const table = await createFilled({ count: 20 });
      const { element, scroller } = table;
      Object.assign(element, { fill, columns: editableFilledColumns() });
      await flush();
      await prepare(table);
      const input = editCell({ element, row: 2, column: 0 });
      input.value = "途中";
      scroller().scrollTop = 100;
      const before = bodyRows(element);
      // 実行
      Object.assign(element, { scrollPosition: { resetKey: "b" } });
      await flush();
      // 検証
      expect([name, scroller().scrollTop]).toEqual([name, 0]);
      expect(bodyRows(element)).toEqual(before);
      expect(bodyRows(element)[2]).toBe(before[2]);
      expect(input.isConnected).toBe(true);
      expect(input.value).toBe("途中");
      expect(document.activeElement).toBe(input);
    }
  }
});

/** セルの中に配置する、別の表を包む要素（`fill` の表が自身で付けた属性を持つ） */
const nestedScroller = (): HTMLElement => {
  const scroller = document.createElement("div");
  scroller.className = "nested mdmark-table-scroll";
  scroller.dataset["mdmarkOverscroll"] = "contain";
  return scroller;
};

// fill の表は、縦にはみ出す要素にのみ、外側へ伝えない属性を付ける（正常系）
test("test_render_now_when_overscroll_contained", async () => {
  // 準備
  const { element, assignRows } = await createFilled({ count: 20 });
  const contained = async () => {
    await nextFrames();
    return [...element.querySelectorAll("[data-mdmark-overscroll]")].map(
      ({ className }) => className,
    );
  };
  // 実行
  const many = await contained();
  await assignRows(1);
  const few = await contained();
  element.columns = filledColumns().map((...[column, index]) =>
    index === 0 ? { ...column, render: () => nestedScroller() } : column,
  );
  await assignRows(20);
  const nested = await contained();
  element.columns = filledColumns();
  element.fill = false;
  await assignRows(20);
  const released = await contained();
  // 検証
  expect(nested.filter((name) => name.startsWith("nested"))).toHaveLength(20);
  expect(nested.filter((name) => name === "mdmark-table-scroll")).toHaveLength(
    1,
  );
  expect(many).toEqual(["mdmark-table-scroll"]);
  expect(few).toEqual([]);
  expect(released).toEqual([]);
});

// 誤った scrollPosition は通知ブロックにし、正しい指定で描き直す（異常系）
test("test_render_now_when_scroll_position_invalid", async () => {
  // 準備
  const { element } = await createFilled({ count: 2 });
  const assign = (resetKey: unknown) => () => {
    Object.assign(element, { scrollPosition: { resetKey } });
  };
  // 実行・検証
  expect(assign(1)).not.toThrow();
  await flush();
  expect(element.querySelector(".mdmark-notice")?.innerHTML).toContain(
    "<code>scrollPosition.resetKey</code>",
  );
  expect(assign("a")).not.toThrow();
  await flush();
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(bodyRows(element)).toHaveLength(2);
});

/** 担当の列を編集でき、操作の列に着手と削除のボタンを描く列の定義 */
const actionColumns = () => [
  { key: "title", title: "タイトル" },
  { key: "owner", title: "担当", editable: true },
  {
    key: "action",
    title: "操作",
    render: () => {
      const actions = document.createElement("span");
      actions.append(
        ...["着手", "削除"].map((label) => {
          const button = document.createElement("button");
          button.textContent = label;
          return button;
        }),
      );
      return actions;
    },
  },
];

/** タイトルと担当の値を持つ 3 行の行のデータ（`owner` は `R2` の担当） */
const actionRows = (owner = "佐藤") =>
  ["R1", "R2", "R3"].map((key) => ({
    key,
    values: {
      title: key,
      owner: key === "R2" ? owner : "佐藤",
      action: null,
    },
  }));

/** 操作の列を持つ表を描く */
const createActionTable = async ({
  processing,
  pressable,
}: {
  processing: "element" | "app";
  pressable: boolean;
}) => {
  await loadElement();
  const element: AppTable = createTable();
  element.rowProcessing = processing;
  element.totalRows = 3;
  element.columns = actionColumns();
  element.rows = actionRows();
  element.features = pressable ? {} : { rowpress: { enabled: false } };
  await flush();
  return element;
};

/** `R2` の行・担当のセル・着手のボタン */
const secondRowOf = (element: HTMLElement) => {
  const row = defined(bodyRows(element)[1]);
  return {
    row,
    cell: defined(row.cells[1]),
    button: elementOf({
      value: row.querySelector("button"),
      type: HTMLButtonElement,
    }),
  };
};

// 行の値により列の操作の構成が変わる場合は、rows のみの代入でも表を描き直す（正常系）
test("test_render_now_when_rows_change_column_tools", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = [
    { key: "title", title: "タイトル" },
    { key: "owner", title: "担当", filter: {} },
  ];
  const ownerRows = (owner: string | string[]) => [
    { key: "R1", values: { title: "設計", owner } },
  ];
  element.rows = ownerRows("佐藤");
  await flush();
  // 実行
  const drawn = [];
  for (const owner of [
    ["佐藤", "鈴木"],
    ["田中", "鈴木"],
  ]) {
    vi.mocked(renderTable).mockClear();
    element.rows = ownerRows(owner);
    await flush();
    drawn.push(vi.mocked(renderTable).mock.calls.length);
  }
  // 検証
  expect(drawn).toEqual([1, 0]);
  expect(
    element.querySelector('.mdmark-filter-drawer [data-match="all"]')
      ?.textContent,
  ).toContain("全てを含む");
});

// rowProcessing と行を押せるかの 4 通りで、rows の代入の後も同じ行と列の要素がフォーカスを持つ（正常系）
test.each([
  { processing: "element", pressable: true },
  { processing: "element", pressable: false },
  { processing: "app", pressable: true },
  { processing: "app", pressable: false },
] as const)(
  "test_render_now_when_focus_kept_on_rows ($processing, pressable: $pressable)",
  async ({ processing, pressable }) => {
    // 準備
    const element = await createActionTable({ processing, pressable });
    const events = vi.fn();
    element.addEventListener("mdmark-row-click", events);
    element.addEventListener("mdmark-cell-edit", events);
    for (const kind of ["button", pressable ? "row" : "cell"] as const) {
      const before = secondRowOf(element)[kind];
      before.focus();
      expect(document.activeElement).toBe(before);
      // 実行
      element.rows = actionRows("鈴木");
      await flush();
      // 検証
      expect(before.isConnected).toBe(false);
      expect(document.activeElement).toBe(secondRowOf(element)[kind]);
    }
    expect(events).not.toHaveBeenCalled();
  },
);

// 描き直しの後に、同じ行・見出し・閉じたドロワーを開くボタンへフォーカスを戻す（正常系）
test("test_render_now_when_focus_kept_on_redraw", async () => {
  // 準備
  const element = await createActionTable({
    processing: "element",
    pressable: true,
  });
  /** 担当の列を文字で絞り込む列の定義 */
  const filteredColumns = () =>
    actionColumns().map((column) =>
      column.key === "owner"
        ? { ...column, filter: { type: "text" as const } }
        : column,
    );
  element.columns = filteredColumns();
  await flush();
  const inHead = (selector: string) =>
    elementOf({
      value: element.querySelector(`th[data-column-key="owner"] ${selector}`),
      type: HTMLElement,
    });
  const outside = addOutsideButton({ root: element, place: "after" });
  const cases = [
    {
      focus: () => {
        secondRowOf(element).button.focus();
      },
      expected: () => secondRowOf(element).button,
    },
    {
      focus: () => {
        inHead(".mdmark-sort").focus();
      },
      expected: () => inHead(".mdmark-sort"),
    },
    {
      // 開くと、ドロワーの最初の入力欄へフォーカスが移る
      focus: () => {
        inHead(".mdmark-filter").click();
      },
      expected: () => inHead(".mdmark-filter"),
    },
    {
      focus: () => {
        outside.focus();
      },
      expected: () => outside,
    },
  ];
  for (const { focus, expected } of cases) {
    focus();
    const before = document.activeElement;
    // 実行
    element.columns = filteredColumns();
    element.rows = actionRows();
    await flush();
    // 検証
    expect(before).not.toBe(document.body);
    expect(document.activeElement).toBe(expected());
  }
});

// Tab で編集を確定した受け取りの中で行を代入しても、移る先の要素がフォーカスを持つ（正常系）
test.each([
  { redraws: false, pressable: true },
  { redraws: false, pressable: false },
  { redraws: true, pressable: true },
  { redraws: true, pressable: false },
])(
  "test_render_now_when_rows_assigned_on_tab (redraws: $redraws, pressable: $pressable)",
  async ({ redraws, pressable }) => {
    // 準備
    const element = await createActionTable({
      processing: "element",
      pressable,
    });
    const edits: unknown[] = [];
    element.addEventListener("mdmark-cell-edit", (event) => {
      const { value } = (event as CustomEvent<{ value: string }>).detail;
      edits.push(value);
      if (redraws) {
        element.columns = actionColumns();
      }
      element.rows = actionRows(value);
    });
    const { cell, row } = secondRowOf(element);
    cell.click();
    elementOf({
      value: cell.querySelector("input"),
      type: HTMLInputElement,
    }).value = "田中";
    // 実行
    await userEvent.keyboard("{Tab}");
    await flush();
    // 検証
    const after = secondRowOf(element);
    expect(row.isConnected).toBe(false);
    expect(document.activeElement).toBe(after.button);
    expect(after.cell.textContent).toBe("田中");
    expect(edits).toEqual(["田中"]);
  },
);

// rows の代入で絞り込みの候補が変わっても、フォーカスを絞り込みのボタンへ移さない（正常系）
test("test_render_now_when_rows_change_candidates", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = columns();
  element.rows = rows();
  await flush();
  element.querySelector<HTMLButtonElement>(".mdmark-filter")?.click();
  const drawer = elementOf({
    value: element.querySelector(".mdmark-filter-drawer:not([hidden])"),
    type: HTMLElement,
  });
  const candidate = drawer.querySelector<HTMLInputElement>(
    'input[value="進行中"]',
  );
  candidate?.focus();
  /** 状態を指定した行のデータ */
  const rowsOfStates = (states: string[]) =>
    states.map((...[state, index]) => ({
      key: `S${String(index)}`,
      values: { title: "設計", state, owner: "佐藤", updated: "2026-11-20" },
    }));
  // 実行
  const results = [];
  for (const states of [
    ["未着手", "進行中", "完了", "保留"],
    ["未着手", "完了", "保留"],
    [],
  ]) {
    element.rows = rowsOfStates(states);
    await flush();
    const active = document.activeElement;
    results.push({
      focused:
        active instanceof HTMLInputElement
          ? active.value
          : active === drawer
            ? "ドロワー"
            : "ほか",
      isOpen: !drawer.hidden && drawer.isConnected,
    });
  }
  // 検証
  expect(candidate).not.toBeNull();
  expect(results).toEqual([
    { focused: "進行中", isOpen: true },
    { focused: "完了", isOpen: true },
    { focused: "ドロワー", isOpen: true },
  ]);
});

/** `<mdmark-table>` の本文の行の担当のセル */
const ownerCell = ({
  element,
  row,
}: {
  element: HTMLElement;
  row: number;
}): HTMLTableCellElement => defined(bodyRows(element)[row]?.cells[2]);

/** 担当のセルの入力欄の値（入力欄が無ければ `undefined`） */
const editorValues = (element: HTMLElement): Array<string | undefined> =>
  bodyRows(element).map((row) => row.cells[2]?.querySelector("input")?.value);

/** 描いた回数を数える（表を作り直した回数と、本文の行を置き換えた回数の合計） */
const countDraws = (element: HTMLElement) => {
  const records: MutationRecord[] = [];
  const watch = new MutationObserver((list) => records.push(...list));
  watch.observe(element, { childList: true, subtree: true });
  return {
    take: (): number => {
      records.push(...watch.takeRecords());
      const draws = records
        .splice(0)
        .filter(
          (record) =>
            record.addedNodes.length > 0 &&
            (record.target === element ||
              record.target instanceof HTMLTableSectionElement),
        );
      return draws.length;
    },
    stop: () => {
      watch.disconnect();
    },
  };
};

// 押した操作の処理が終わるまで、全ての表の描画を待つ（正常系）
test("test_reserve_render_when_cell_press_pending", async () => {
  // 準備
  await loadElement();
  const first = createTable();
  const second = createTable();
  for (const element of [first, second]) {
    element.columns = columns();
    element.rows = rows();
  }
  await flush();
  const button = addOutsideButton({ root: second, place: "after" });
  const counters = [countDraws(first), countDraws(second)];
  const takeDraws = () => counters.map((counter) => counter.take());
  /** 担当の値を全て `owner` にした行 */
  const rowsOf = (owner: string) =>
    rows().map((row) => ({ ...row, values: { ...row.values, owner } }));
  const draws: number[][] = [];
  first.addEventListener("mdmark-cell-edit", () => {
    first.rows = rowsOf("編集");
  });
  button.addEventListener("click", () => {
    first.rows = rowsOf("押下");
    second.rows = rowsOf("押下");
    queueMicrotask(() => {
      draws.push(takeDraws());
    });
  });
  const cell = ownerCell({ element: first, row: 0 });
  cell.click();
  defined(cell.querySelector("input")).value = "田中";
  takeDraws();
  // 実行
  await holdMouse(button);
  draws.push(takeDraws());
  await releaseMouse(button);
  // 押した操作の後のタスクが終わるまで待つ
  await new Promise((resolve) => setTimeout(resolve, 20));
  // 検証: click の処理が終わるまで描かず、次のタスクで 1 回ずつ描く
  draws.push(takeDraws());
  expect(draws).toEqual([
    [0, 0],
    [0, 0],
    [1, 1],
  ]);
  for (const element of [first, second]) {
    expect(ownerCell({ element, row: 0 }).textContent).toBe("押下");
  }
  // 実行・検証: その後の代入は、次のマイクロタスクで描く
  second.rows = rowsOf("最後");
  await Promise.resolve();
  expect(ownerCell({ element: second, row: 0 }).textContent).toBe("最後");
  for (const counter of counters) {
    counter.stop();
  }
});

// 確定を待つ間に代入した行に、確定した編集の値を重ねない（正常系）
test("test_render_reserved_when_rows_assigned_during_press", async () => {
  // 準備
  await loadElement();
  /** 担当の編集中にボタンを押したまま `assign` を呼び、離した後の担当の表示と、続けて描き直した後の表示 */
  const pressWith = async (assign: (element: TableElement) => void) => {
    const element = createTable();
    element.columns = columns();
    element.rows = rows();
    await flush();
    const button = addOutsideButton({ root: element, place: "after" });
    const edits: string[] = [];
    element.addEventListener("mdmark-cell-edit", ({ detail }) => {
      edits.push(detail.value);
    });
    const cell = ownerCell({ element, row: 0 });
    cell.click();
    defined(cell.querySelector("input")).value = "田中";
    // 実行
    await holdMouse(button);
    assign(element);
    await releaseMouse(button);
    // 押した操作の後のタスクが終わるまで待つ
    await new Promise((resolve) => setTimeout(resolve, 20));
    const shown = ownerCell({ element, row: 0 }).textContent;
    element.columns = columns();
    await flush();
    const redrawn = ownerCell({ element, row: 0 }).textContent;
    element.remove();
    button.remove();
    return { edits, shown, redrawn };
  };
  const assignedRows = () =>
    rows().map((row) => ({ ...row, values: { ...row.values, owner: "代入" } }));
  const results = [
    await pressWith((element) => {
      element.rows = assignedRows();
    }),
    await pressWith((element) => {
      element.columns = columns();
      element.rows = assignedRows();
    }),
    await pressWith((element) => {
      element.columns = columns();
    }),
  ];
  // 検証: rows を代入しなければ、確定した値を保つ
  expect(results).toEqual([
    { edits: ["田中"], shown: "代入", redrawn: "代入" },
    { edits: ["田中"], shown: "代入", redrawn: "代入" },
    { edits: ["田中"], shown: "田中", redrawn: "田中" },
  ]);
});

// 待った後の描画では、押して始めた編集を続ける（正常系）
test("test_render_reserved_when_edit_resumed", async () => {
  // 準備
  await loadElement();
  /** `R1` の担当を編集してから `R2` の担当を押し、編集のイベントで `assign` を呼んだ後の、入力欄の値と編集のイベントの数 */
  const pressNextCell = async (assign: (element: TableElement) => void) => {
    const element = createTable();
    element.columns = columns();
    element.rows = rows();
    await flush();
    let edits = 0;
    element.addEventListener("mdmark-cell-edit", () => {
      edits += 1;
      assign(element);
    });
    const cell = ownerCell({ element, row: 0 });
    cell.click();
    defined(cell.querySelector("input")).value = "田中";
    // 実行
    await pressMouse(ownerCell({ element, row: 1 }));
    // 押した操作の後のタスクが終わるまで待つ
    await new Promise((resolve) => setTimeout(resolve, 20));
    const values = editorValues(element);
    const isFocused =
      document.activeElement === element.querySelector("tbody input");
    element.remove();
    return { edits, values, isFocused };
  };
  const nextRows = () =>
    rows().map((row) => ({
      ...row,
      values: { ...row.values, owner: `${row.key} の担当` },
    }));
  const rowsOnly = await pressNextCell((element) => {
    element.rows = nextRows();
  });
  const redrawn = await pressNextCell((element) => {
    element.columns = columns();
    element.rows = nextRows();
  });
  const removed = await pressNextCell((element) => {
    element.rows = nextRows().filter(({ key }) => key !== "R2");
  });
  // 検証
  const resumed = {
    edits: 1,
    values: [undefined, "R2 の担当", undefined, undefined, undefined],
    isFocused: true,
  };
  expect(rowsOnly).toEqual(resumed);
  expect(redrawn).toEqual(resumed);
  expect(removed.edits).toBe(1);
  expect(removed.values).toEqual([undefined, undefined, undefined, undefined]);
});
