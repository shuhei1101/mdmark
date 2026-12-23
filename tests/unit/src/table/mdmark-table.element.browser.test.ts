import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { elementOf } from "../../../checked.ts";
import { unchecked } from "../../../unchecked.ts";
import { recordAt } from "../../../value-at.ts";
import { addStyles } from "../../helpers/dom.ts";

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

// 行のデータを代入し直すと並べ替えと絞り込みを保って描き直す（正常系）
test("test_render_now_when_rows_reassigned", async () => {
  // 準備
  await loadElement();
  const element = createTable();
  element.columns = columns();
  element.rows = rows();
  await flush();
  sortButton({ element, column: 3 }).click();
  filterState({ element, value: "進行中" });
  // 実行
  element.rows = [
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
  await flush();
  // 検証
  expect(
    element.querySelectorAll("thead th")[3]?.getAttribute("aria-sort"),
  ).toBe("descending");
  expect(shownKeys(element)).toEqual(["R6", "R2", "R3"]);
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
