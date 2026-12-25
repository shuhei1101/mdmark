import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as TableFocusInteractModule from "../../../../src/table/mdmark-table-focus.interact.ts";
import { elementOf } from "../../../checked.ts";
import { addStyles, removeRoots } from "../../helpers/dom.ts";
import {
  addOutsideButton,
  createUnpressableTable,
  removeOutsideButtons,
  type UnpressableTable,
} from "../../helpers/unpressable-table.ts";

/** フォーカスの記録と復元を読み込む（実装が無い間は各テストが個別に失敗する。ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL を組んで読み込む） */
const loadFocus = (): Promise<typeof TableFocusInteractModule> =>
  import(
    /* @vite-ignore */ new URL(
      "../../../../src/table/mdmark-table-focus.interact.ts",
      import.meta.url,
    ).href
  );

/** 表の操作を読み込む */
const loadTables = () => import("../../../../src/table/table.interact.ts");

/** 行とセルの操作を読み込む */
const loadRows = () => import("../../../../src/table/mdmark-table.interact.ts");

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

/** 文字のボタン */
const createButton = (label: string): HTMLButtonElement => {
  const button = document.createElement("button");
  button.textContent = label;
  return button;
};

type DrawOptions = {
  /** 行のキー */
  keys?: string[];
  /** 行を押せるか */
  pressable?: boolean;
  /** 編集できる列の位置 */
  editable?: number[];
  /** 編集できない行の位置 */
  lockedRows?: number[];
  /** 操作の列のボタンの文字（行のキーごと。省いた行は着手と削除） */
  labels?: Record<string, string[]>;
};

/** タイトル・担当・操作の列を持ち、操作の列にボタンが並ぶ表 */
const drawTable = ({
  keys = ["R1", "R2", "R3"],
  pressable = false,
  editable = [1],
  lockedRows = [],
  labels = {},
}: DrawOptions = {}): UnpressableTable => {
  const table = createUnpressableTable({
    count: keys.length,
    columns: ["タイトル", "担当", "操作"],
    columnKeys: ["title", "owner", "action"],
    rows: keys.map((key) => [key, "佐藤", ""]),
    rowKeys: keys,
    pressable,
    editable,
    lockedRows,
  });
  for (const [row, key] of keys.entries()) {
    table
      .cellAt({ row, column: 2 })
      .replaceChildren(...(labels[key] ?? ["着手", "削除"]).map(createButton));
  }
  return table;
};

/** 本文の行を、別に描いた表の行に置き換える */
const replaceRows = ({
  table,
  next,
}: {
  table: UnpressableTable;
  next: DrawOptions;
}): void => {
  const rows =
    next.keys?.length === 0
      ? []
      : [...drawTable(next).root.querySelectorAll("tbody tr[data-key]")];
  defined(table.root.querySelector("tbody")).replaceChildren(...rows);
};

/** 本文のセルの中のボタン */
const buttonAt = ({
  table,
  row,
  position,
}: {
  table: UnpressableTable;
  row: number;
  position: number;
}): HTMLButtonElement =>
  defined(
    table
      .cellAt({ row, column: 2 })
      .querySelectorAll<HTMLButtonElement>("button")[position],
  );

/** フォーカスを持つ要素（行は `{キー}`、セルは `{キー}-{列の位置}`、ボタンは `{キー}-{文字}`） */
const focusedName = (root: HTMLElement): string => {
  const active = document.activeElement;
  if (!active || !root.contains(active)) {
    return "表の外";
  }
  if (active.matches(".mdmark-table-scroll")) {
    return "スクロールする要素";
  }
  const key = active.closest("tr")?.dataset["key"] ?? "";
  if (active instanceof HTMLTableRowElement) {
    return key;
  }
  return active instanceof HTMLTableCellElement
    ? `${key}-${String(active.cellIndex)}`
    : `${key}-${active.textContent}`;
};

/** `tabindex="0"` の本文の行とセル */
const tabStops = (root: HTMLElement): Element[] => [
  ...root.querySelectorAll('tbody :is(tr, td, th)[tabindex="0"]'),
];

type AttachedTable = {
  root: HTMLElement;
  wrapper: HTMLElement;
  find: (selector: string) => HTMLElement;
};

/** 絞り込み・ページの操作・テーブル設定・行の追加を持つ表に、操作を付ける */
const attachTable = async ({
  columnKeys = ["title", "owner", "state"],
}: {
  columnKeys?: string[];
} = {}): Promise<AttachedTable> => {
  const { attachTables } = await loadTables();
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = createUnpressableTable({
    features: ["sort", "pin", "filter", "resize", "columns"],
    columns: columnKeys,
    columnKeys,
    rows: ["R1", "R2", "R3"].map((key) => columnKeys.map(() => key)),
    rowKeys: ["R1", "R2", "R3"],
    editable: [],
    filters: columnKeys.flatMap((...[key, column]) => {
      if (key === "title") {
        return [];
      }
      return [{ column, kind: key === "owner" ? "text" : "select" } as const];
    }),
    addRow: true,
    pager: { page: 1, pageSize: 2, total: 3 },
  });
  detachers.push(attachTables({ root }));
  detachers.push(
    attachTableRows({
      wrapper,
      handlers: {
        onRowClick: vi.fn(),
        onCellEdit: () => true,
        onRowAdd: vi.fn(),
        renderCell: vi.fn(),
        valueOf: () => null,
        addInput: {
          id: "add",
          keyTitle: "行のキー",
          fields: () => [],
          onSubmit: () => ({ kind: "kept" }),
        },
      },
    }),
  );
  return {
    root,
    wrapper,
    find: (selector) =>
      elementOf({ value: wrapper.querySelector(selector), type: HTMLElement }),
  };
};

/** 列の見出しの中の要素のセレクター */
const inHead = (...[column, selector]: [string, string]): string =>
  `th[data-column-key="${column}"] ${selector}`;

/** 開いているドロワーかパネル */
const OPEN_DRAWER = ".mdmark-filter-drawer:not([hidden])";

/** ボタンを押し、開いた中の要素へフォーカスを移す */
const openAndFocus = ({
  table,
  button,
  target,
}: {
  table: AttachedTable;
  button: string;
  target: string;
}): HTMLElement => {
  table.find(button).click();
  const element = table.find(target);
  element.focus();
  expect(document.activeElement).toBe(element);
  return element;
};

// 行・編集できるセル・セルの中の要素を見分けて記録する（正常系）
test("test_capture_table_focus_when_body", async () => {
  // 準備
  const { captureTableFocus } = await loadFocus();
  const places = [];
  const orders = [];
  for (const kind of ["row", "cell", "content"] as const) {
    const table = drawTable({
      keys: ["R1", "R2", "R3", "R4", "R5"],
      pressable: kind === "row",
    });
    const edit = createButton("");
    edit.setAttribute("aria-label", "編集");
    const remove = createButton("");
    const image = document.createElement("img");
    image.alt = "削除";
    remove.append(image);
    table.cellAt({ row: 1, column: 2 }).replaceChildren(edit, remove);
    table.rowAt(3).hidden = true;
    table.rowAt(4).classList.add("is-page-hidden");
    const target = {
      row: table.rowAt(1),
      cell: table.cellAt({ row: 1, column: 1 }),
      content: remove,
    }[kind];
    target.focus();
    // 実行
    const record = captureTableFocus(table.wrapper);
    places.push(record.place);
    orders.push(record.order);
  }
  // 検証
  expect(places).toEqual([
    { kind: "row", row: "R2" },
    { kind: "cell", row: "R2", column: "owner" },
    expect.objectContaining({
      kind: "content",
      row: "R2",
      column: "action",
      content: expect.objectContaining({
        items: [
          { tag: "button", name: "編集" },
          { tag: "button", name: "削除" },
        ],
        index: 1,
      }),
    }),
  ]);
  expect(orders).toEqual(
    Array.from({ length: 3 }, () => ["R1", "R2", "R3", "R5"]),
  );
});

// 本文の外の要素を、描き直した後に探せるセレクターと列のキーで記録する（正常系）
test("test_capture_table_focus_when_control", async () => {
  // 準備
  const { captureTableFocus } = await loadFocus();
  const table = await attachTable();
  const next = '.mdmark-table-pager-button[data-action="next"]';
  const steps: Array<{ button?: string; target: string }> = [
    { target: inHead("owner", ".mdmark-sort") },
    {
      button: inHead("owner", ".mdmark-filter"),
      target: `${OPEN_DRAWER} input`,
    },
    { target: next },
    {
      button: "button.mdmark-table-menu",
      target: ".mdmark-table-menu-panel button",
    },
    {
      // 開いている表のメニューの項目を押して、テーブル設定を開く
      button: '.mdmark-table-menu-item[data-action="settings"]',
      target: ".mdmark-table-settings button:not(:disabled)",
    },
    {
      button: ".mdmark-table-add-button",
      target: ".mdmark-table-add-input input",
    },
  ];
  // 実行
  const places = steps.map(({ button, target }) => {
    if (button === undefined) {
      table.find(target).focus();
    } else {
      openAndFocus({ table, button, target });
    }
    return captureTableFocus(table.wrapper).place;
  });
  // 検証
  expect(places).toEqual([
    expect.objectContaining({
      kind: "control",
      selector: ".mdmark-sort",
      column: "owner",
    }),
    expect.objectContaining({
      kind: "control",
      selector: ".mdmark-filter",
      column: "owner",
    }),
    expect.objectContaining({ kind: "control", selector: next }),
    expect.objectContaining({
      kind: "control",
      selector: "button.mdmark-table-menu",
    }),
    expect.objectContaining({
      kind: "control",
      selector: "button.mdmark-table-menu",
    }),
    expect.objectContaining({
      kind: "control",
      selector: ".mdmark-table-add-button",
    }),
  ]);
});

// 表の外のフォーカスでは場所を記録せず、Tab の対象を記録する（正常系）
test("test_capture_table_focus_when_outside", async () => {
  // 準備
  const { captureTableFocus } = await loadFocus();
  const { root, wrapper, cellAt } = drawTable();
  for (const row of [0, 1, 2]) {
    cellAt({ row, column: 1 }).tabIndex = row === 1 ? 0 : -1;
  }
  addOutsideButton({ root, place: "after" }).focus();
  // 実行
  const { place, stop } = captureTableFocus(wrapper);
  // 検証
  expect(place).toBeUndefined();
  expect(stop).toEqual({ row: "R2", column: "owner" });
});

// 同じ行、次の行、前の行、先頭の行の順に、行か同じ列のセルへ戻す（正常系）
test("test_restore_table_focus_when_row_or_cell", async () => {
  // 準備
  const { captureTableFocus, restoreTableFocus } = await loadFocus();
  const keys = ["R1", "R2", "R3", "R4", "R5"];
  /** `R2` の行かセルから、本文を `next` の行に置き換えて戻す */
  const restoreWith = ({
    pressable,
    next,
  }: {
    pressable: boolean;
    next: DrawOptions;
  }) => {
    const table = drawTable({ keys, pressable });
    const target = pressable
      ? table.rowAt(1)
      : table.cellAt({ row: 1, column: 1 });
    target.focus();
    const record = captureTableFocus(table.wrapper);
    replaceRows({ table, next: { ...next, pressable } });
    restoreTableFocus({ wrapper: table.wrapper, record });
    return {
      name: focusedName(table.root),
      isOnlyStop:
        tabStops(table.root).length === 1 &&
        tabStops(table.root)[0] === document.activeElement,
    };
  };
  const cases = [keys, ["R1", "R3", "R4", "R5"], ["R1"], ["X1", "X2"], []].map(
    (next) => ({ keys: next }),
  );
  // 実行
  const rows = cases.map((next) => restoreWith({ pressable: true, next }));
  const cells = [
    ...cases,
    { keys: ["R1", "R3", "R4", "R5"], lockedRows: [1] },
  ].map((next) => restoreWith({ pressable: false, next }));
  // 検証
  expect(rows).toEqual([
    { name: "R2", isOnlyStop: true },
    { name: "R3", isOnlyStop: true },
    { name: "R1", isOnlyStop: true },
    { name: "X1", isOnlyStop: true },
    { name: "スクロールする要素", isOnlyStop: false },
  ]);
  expect(cells).toEqual([
    { name: "R2-1", isOnlyStop: true },
    { name: "R3-1", isOnlyStop: true },
    { name: "R1-1", isOnlyStop: true },
    { name: "X1-1", isOnlyStop: true },
    { name: "スクロールする要素", isOnlyStop: false },
    { name: "R4-1", isOnlyStop: true },
  ]);
});

// 対応する要素へ戻し、無ければその行の行かセルへ移す（正常系）
test("test_restore_table_focus_when_content", async () => {
  // 準備
  const { captureTableFocus, restoreTableFocus } = await loadFocus();
  const nexts: DrawOptions[] = [
    { labels: { R2: ["削除", "着手"] } },
    { labels: { R2: ["削除"] } },
    { keys: ["R1", "R3"] },
  ];
  const kinds: DrawOptions[] = [
    { pressable: true },
    { pressable: false },
    { pressable: false, editable: [] },
  ];
  // 実行
  const results = kinds.map((kind) =>
    nexts.map((next) => {
      const table = drawTable(kind);
      buttonAt({ table, row: 1, position: 0 }).focus();
      const record = captureTableFocus(table.wrapper);
      replaceRows({ table, next: { ...next, ...kind } });
      restoreTableFocus({ wrapper: table.wrapper, record });
      return focusedName(table.root);
    }),
  );
  // 検証
  expect(results).toEqual([
    ["R2-着手", "R2", "R3-着手"],
    ["R2-着手", "R2-1", "R3-着手"],
    ["R2-着手", "スクロールする要素", "R3-着手"],
  ]);
});

// 代入の前と同じ要素がセルの中にあれば、名前によらずその要素へ戻す（正常系）
test("test_restore_table_focus_when_same_element", async () => {
  // 準備
  const { captureTableFocus, restoreTableFocus } = await loadFocus();
  const table = drawTable();
  const button = buttonAt({ table, row: 1, position: 0 });
  button.focus();
  const record = captureTableFocus(table.wrapper);
  replaceRows({ table, next: {} });
  button.textContent = "完了";
  table.cellAt({ row: 1, column: 2 }).replaceChildren(button);
  // 実行
  restoreTableFocus({ wrapper: table.wrapper, record });
  // 検証
  expect(document.activeElement).toBe(button);
});

// 本文の外の要素は、残っていれば変えず、描き直されていれば同じ役割の要素へ戻す（正常系）
test("test_restore_table_focus_when_control", async () => {
  // 準備
  const { captureTableFocus, restoreTableFocus } = await loadFocus();
  /** 見出しの並べ替えのボタンか、絞り込みのドロワーの入力欄へフォーカスを移す */
  const focusControl = {
    sort: (table: AttachedTable) => {
      table.find(inHead("owner", ".mdmark-sort")).focus();
    },
    drawer: (table: AttachedTable) => {
      openAndFocus({
        table,
        button: inHead("owner", ".mdmark-filter"),
        target: `${OPEN_DRAWER} input`,
      });
    },
  };
  for (const [control, selector] of [
    ["sort", ".mdmark-sort"],
    ["drawer", ".mdmark-filter"],
  ] as const) {
    const before = await attachTable();
    const redrawn = await attachTable();
    const narrowed = await attachTable({ columnKeys: ["title", "state"] });
    focusControl[control](before);
    const target = document.activeElement;
    const record = captureTableFocus(before.wrapper);
    // 実行・検証: 作り直されていない
    restoreTableFocus({ wrapper: before.wrapper, record });
    expect(document.activeElement).toBe(target);
    // 実行・検証: 描き直した表
    before.root.remove();
    restoreTableFocus({ wrapper: redrawn.wrapper, record });
    expect(document.activeElement).toBe(
      redrawn.find(inHead("owner", selector)),
    );
    // 実行・検証: 列が無くなった表
    elementOf({ value: document.activeElement, type: HTMLElement }).blur();
    restoreTableFocus({ wrapper: narrowed.wrapper, record });
    expect(focusedName(narrowed.root)).toBe("スクロールする要素");
  }
});

// 記録した要素が作り直されていても、表の中の要素が既にフォーカスを持てば移さない（正常系）
test("test_restore_table_focus_when_control_replaced", async () => {
  // 準備
  const { captureTableFocus, restoreTableFocus } = await loadFocus();
  const candidate = `${OPEN_DRAWER} input[type="checkbox"]`;
  const button = inHead("state", ".mdmark-filter");
  /** 候補で記録し、候補の要素を作り直した表 */
  const replaceCandidates = async () => {
    const table = await attachTable();
    openAndFocus({ table, button, target: candidate });
    const record = captureTableFocus(table.wrapper);
    const list = table.find(`${OPEN_DRAWER} .mdmark-filter-options`);
    list.replaceChildren(
      ...[...list.children].map((item) => item.cloneNode(true)),
    );
    return { table, record };
  };
  // 実行・検証: 作り直した候補へ既に移っている
  const moved = await replaceCandidates();
  const target = moved.table.find(candidate);
  target.focus();
  restoreTableFocus({ wrapper: moved.table.wrapper, record: moved.record });
  expect(document.activeElement).toBe(target);
  // 実行・検証: どこへも移っていない
  const lost = await replaceCandidates();
  expect(document.activeElement).toBe(document.body);
  restoreTableFocus({ wrapper: lost.table.wrapper, record: lost.record });
  expect(document.activeElement).toBe(lost.table.find(button));
});

// 表の外のフォーカスは移さず、Tab の対象を同じキーのセルに保つ（正常系）
test("test_restore_table_focus_when_no_place", async () => {
  // 準備
  const { captureTableFocus, restoreTableFocus } = await loadFocus();
  // 実行
  const results = [
    ["R1", "R2", "R3"],
    ["R1", "R3"],
  ].map((keys) => {
    const table = drawTable();
    for (const row of [0, 1, 2]) {
      table.cellAt({ row, column: 1 }).tabIndex = row === 1 ? 0 : -1;
    }
    const button = addOutsideButton({ root: table.root, place: "after" });
    button.focus();
    const record = captureTableFocus(table.wrapper);
    replaceRows({ table, next: { keys } });
    restoreTableFocus({ wrapper: table.wrapper, record });
    return {
      isKept: document.activeElement === button,
      stops: tabStops(table.root).map(
        (cell) => cell.closest("tr")?.dataset["key"],
      ),
    };
  });
  // 検証
  expect(results).toEqual([
    { isKept: true, stops: ["R2"] },
    { isKept: true, stops: ["R1"] },
  ]);
});

// 行の数によらず、要素を探す回数を同じにする（正常系）
test("test_restore_table_focus_when_many_rows", async () => {
  // 準備
  const { captureTableFocus, restoreTableFocus } = await loadFocus();
  /** 最後の行の担当のセルで記録し、`next` の行に置き換えてから戻すまでに、要素を探した回数 */
  const countQueries = ({
    count,
    next,
  }: {
    count: number;
    next: (keys: string[]) => DrawOptions;
  }) => {
    const keys = Array.from(
      { length: count },
      (...[, index]) => `R${String(index + 1)}`,
    );
    const table = drawTable({ keys });
    table.cellAt({ row: count - 1, column: 1 }).focus();
    const queries = vi.spyOn(Element.prototype, "querySelectorAll");
    const record = captureTableFocus(table.wrapper);
    const captured = queries.mock.calls.length;
    replaceRows({ table, next: next(keys) });
    queries.mockClear();
    restoreTableFocus({ wrapper: table.wrapper, record });
    const restored = queries.mock.calls.length;
    queries.mockRestore();
    const name = focusedName(table.root);
    table.root.remove();
    return { queries: [captured, restored], name };
  };
  const cases: Array<(keys: string[]) => DrawOptions> = [
    // 同じ行が残る
    (keys) => ({ keys }),
    // 最後の行が無くなり、先頭の行だけを編集できる
    (keys) => ({
      keys: keys.slice(0, -1),
      lockedRows: keys.slice(2).map((...[, index]) => index + 1),
    }),
  ];
  // 実行
  const few = cases.map((next) => countQueries({ count: 10, next }));
  const many = cases.map((next) => countQueries({ count: 500, next }));
  // 検証
  expect(many.map(({ queries }) => queries)).toEqual(
    few.map(({ queries }) => queries),
  );
  expect(many.map(({ name }) => name)).toEqual(["R500-1", "R1-1"]);
});
