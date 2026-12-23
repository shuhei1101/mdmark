import { afterEach, expect, test, vi } from "vitest";
import { unchecked } from "../../../unchecked.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";

/** 表のカスタム要素の行とセルの操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadRows = () => import("../../../../src/table/mdmark-table.interact.ts");
/** 表の部品を読み込む */
const loadPart = () => import("../../../../src/table/table.part.ts");

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
});

/** 3 行の表（担当の列を編集できる・行追加のボタンを持つ）を描いた要素と、その中の表の囲み */
const createTable = async (): Promise<{
  root: HTMLElement;
  wrapper: HTMLElement;
}> => {
  const { renderTable } = await loadPart();
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態", "担当"],
    rows: [
      ["設計", "未着手", "佐藤"],
      ["列の幅", "進行中", "鈴木"],
      ["ピン止め", "完了", "佐藤"],
    ],
    columnKeys: ["title", "state", "owner"],
    rowKeys: ["R1", "R2", "R3"],
    pressable: true,
    editable: [2],
    addRow: true,
  });
  const root = createRootFromHtml(html);
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  return { root, wrapper };
};

/** 本文の行 */
const bodyRows = (root: HTMLElement): HTMLTableRowElement[] => {
  return [
    ...root.querySelectorAll<HTMLTableRowElement>(
      "tbody tr:not(.mdmark-table-empty)",
    ),
  ];
};

/** 本文の行の指定した列のセル */
const cellAt = ({
  root,
  row,
  column,
}: {
  root: HTMLElement;
  row: number;
  column: number;
}): HTMLElement => {
  const cell = bodyRows(root)[row]?.children[column];
  if (!(cell instanceof HTMLElement)) {
    throw new Error("セルがありません");
  }
  return cell;
};

/** 行の値（行のキーと列の位置から、編集する前の値を返却する） */
const values: Record<string, Array<string | number | null>> = {
  R1: ["設計", "未着手", "佐藤"],
  R2: ["列の幅", "進行中", "鈴木"],
  R3: ["ピン止め", "完了", "佐藤"],
};

/** 呼ばれた引数を記録する通知先 */
const createHandlers = ({ editResult }: { editResult?: boolean } = {}) => {
  return {
    onRowClick: vi.fn<(key: string) => void>(),
    onCellEdit: vi.fn(() => editResult ?? true),
    onRowAdd: vi.fn<() => void>(),
    renderCell: vi.fn(),
    valueOf: ({ key, column }: { key: string; column: number }) =>
      values[key]?.[column] ?? null,
  };
};

/** キーを押す */
const press = ({ target, key }: { target: Element; key: string }): void => {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
};

// 編集できない列のセルを押すと行のキーで通知し、ボタンでは通知しない（正常系）
test("test_attach_table_rows_when_row_clicked", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createHandlers();
  detachers.push(attachTableRows({ wrapper, handlers }));
  // 実行
  cellAt({ root, row: 1, column: 0 }).click();
  root.querySelector<HTMLButtonElement>("thead button")?.click();
  // 検証
  expect(handlers.onRowClick).toHaveBeenCalledTimes(1);
  expect(handlers.onRowClick).toHaveBeenCalledWith("R2");
  expect(bodyRows(root)[1]?.tabIndex).toBe(0);
});

// ↑↓ で行を移し、Enter で通知する（正常系）
test("test_attach_table_rows_when_keyboard", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createHandlers();
  detachers.push(attachTableRows({ wrapper, handlers }));
  bodyRows(root)[0]?.focus();
  // 実行
  press({ target: document.activeElement ?? root, key: "ArrowDown" });
  press({ target: document.activeElement ?? root, key: "ArrowDown" });
  press({ target: document.activeElement ?? root, key: "ArrowUp" });
  press({ target: document.activeElement ?? root, key: "Enter" });
  // 検証
  expect(document.activeElement).toBe(bodyRows(root)[1]);
  expect(bodyRows(root).filter((row) => row.tabIndex === 0)).toHaveLength(1);
  expect(handlers.onRowClick).toHaveBeenCalledWith("R2");
});

// tabindex=0 の行が隠れると表示している最初の行へ移す（正常系）
test("test_attach_table_rows_when_hidden_by_filter", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  detachers.push(attachTableRows({ wrapper, handlers: createHandlers() }));
  // 実行
  const first = bodyRows(root)[0];
  if (first) {
    first.hidden = true;
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
  // 検証
  expect(bodyRows(root)[1]?.tabIndex).toBe(0);
});

// 編集して Enter で確定すると通知し、セルを変更後の値にする（正常系）
test("test_attach_table_rows_when_cell_edited", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createHandlers();
  detachers.push(attachTableRows({ wrapper, handlers }));
  // 実行
  cellAt({ root, row: 1, column: 2 }).click();
  const input = cellAt({
    root,
    row: 1,
    column: 2,
  }).querySelector<HTMLInputElement>("input");
  if (input) {
    input.value = "田中";
    press({ target: input, key: "Enter" });
  }
  // 検証
  expect(input).not.toBeNull();
  expect(handlers.onCellEdit).toHaveBeenCalledTimes(1);
  expect(handlers.onCellEdit).toHaveBeenCalledWith({
    key: "R2",
    column: "owner",
    oldValue: "鈴木",
    value: "田中",
  });
  expect(cellAt({ root, row: 1, column: 2 }).dataset["value"]).toBe("田中");
  expect(cellAt({ root, row: 1, column: 2 }).textContent).toBe("田中");
  expect(handlers.renderCell).toHaveBeenCalledTimes(1);
  expect(handlers.onRowClick).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(bodyRows(root)[1]);
});

// Esc と値を変えない確定は通知しない（正常系）
test("test_attach_table_rows_when_edit_cancelled", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createHandlers();
  detachers.push(attachTableRows({ wrapper, handlers }));
  const before = cellAt({ root, row: 2, column: 2 }).innerHTML;
  // 実行
  bodyRows(root)[2]?.focus();
  press({ target: bodyRows(root)[2] ?? root, key: "F2" });
  const first = cellAt({
    root,
    row: 2,
    column: 2,
  }).querySelector<HTMLInputElement>("input");
  if (first) {
    first.value = "田中";
    press({ target: first, key: "Escape" });
  }
  cellAt({ root, row: 2, column: 2 }).click();
  const second = cellAt({
    root,
    row: 2,
    column: 2,
  }).querySelector<HTMLInputElement>("input");
  if (second) {
    press({ target: second, key: "Enter" });
  }
  // 検証
  expect(first).not.toBeNull();
  expect(handlers.onCellEdit).not.toHaveBeenCalled();
  expect(cellAt({ root, row: 2, column: 2 }).innerHTML).toBe(before);
});

// 通知先が false を返却すると前の値に戻す（正常系）
test("test_attach_table_rows_when_edit_rejected", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createHandlers({ editResult: false });
  detachers.push(attachTableRows({ wrapper, handlers }));
  const before = cellAt({ root, row: 1, column: 2 }).innerHTML;
  // 実行
  cellAt({ root, row: 1, column: 2 }).click();
  const input = cellAt({
    root,
    row: 1,
    column: 2,
  }).querySelector<HTMLInputElement>("input");
  if (input) {
    input.value = "田中";
    input.blur();
    cellAt({ root, row: 0, column: 0 }).dispatchEvent(
      new FocusEvent("focusin", { bubbles: true }),
    );
  }
  // 検証
  expect(handlers.onCellEdit).toHaveBeenCalledTimes(1);
  expect(cellAt({ root, row: 1, column: 2 }).innerHTML).toBe(before);
});

// 行追加 のボタンで通知する（正常系）
test("test_attach_table_rows_when_row_added", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createHandlers();
  detachers.push(attachTableRows({ wrapper, handlers }));
  // 実行
  root.querySelector<HTMLButtonElement>(".mdmark-table-add-button")?.click();
  // 検証
  expect(handlers.onRowAdd).toHaveBeenCalledTimes(1);
});

// 解除した後は通知せず、編集中のセルを戻す（正常系）
test("test_attach_table_rows_when_detached", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createHandlers();
  const detach = attachTableRows({ wrapper, handlers });
  const before = cellAt({ root, row: 1, column: 2 }).innerHTML;
  // 実行
  cellAt({ root, row: 1, column: 2 }).click();
  detach();
  cellAt({ root, row: 0, column: 0 }).click();
  // 検証
  expect(handlers.onRowClick).not.toHaveBeenCalled();
  expect(handlers.onCellEdit).not.toHaveBeenCalled();
  expect(cellAt({ root, row: 1, column: 2 }).innerHTML).toBe(before);
});

// 返却した要素を配置し、data-value に値を持たせる（正常系）
test("test_apply_cell_renderers", async () => {
  // 準備
  const { applyCellRenderers } = await loadRows();
  const { root, wrapper } = await createTable();
  const render = vi.fn(({ value }: { value: string | number | null }) => {
    const badge = document.createElement("span");
    badge.className = "app-badge";
    badge.textContent = String(value);
    return badge;
  });
  const spec = {
    columns: [
      { key: "title", title: "タイトル" },
      { key: "state", title: "状態", render },
      { key: "owner", title: "担当" },
    ],
    rows: Object.entries(values).map(([key, row]) => ({
      key,
      values: {
        title: row[0] ?? null,
        state: row[1] ?? null,
        owner: row[2] ?? null,
      },
    })),
  };
  // 実行
  applyCellRenderers({ wrapper, spec });
  // 検証
  expect(
    cellAt({ root, row: 0, column: 1 }).querySelector("span.app-badge")
      ?.textContent,
  ).toBe("未着手");
  expect(cellAt({ root, row: 0, column: 1 }).dataset["value"]).toBe("未着手");
  expect(render).toHaveBeenCalledWith({ value: "未着手", row: spec.rows[0] });
});

// 例外を投げると値を文字で出す（異常系）
test("test_apply_cell_renderers_when_render_throws", async () => {
  // 準備
  const { applyCellRenderers } = await loadRows();
  const { root, wrapper } = await createTable();
  const failure = new Error("描けません");
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  const spec = {
    columns: [
      { key: "title", title: "タイトル" },
      {
        key: "state",
        title: "状態",
        render: () => {
          throw failure;
        },
      },
      { key: "owner", title: "担当" },
    ],
    rows: [
      { key: "R1", values: { title: "設計", state: "未着手", owner: "佐藤" } },
    ],
  };
  // 実行
  applyCellRenderers({ wrapper, spec });
  // 検証
  expect(cellAt({ root, row: 0, column: 1 }).textContent).toBe("未着手");
  expect(errorSpy).toHaveBeenCalledTimes(1);
  expect(errorSpy.mock.calls[0]).toContain(failure);
  errorSpy.mockRestore();
});

/** 行のキーの入力行を開く通知先（`onSubmit` は呼ばれるたびに `results` を順に返却する） */
const createAddHandlers = (
  results: Array<{ kind: "error" | "kept" | "added"; message?: string }>,
) => {
  const onSubmit = vi.fn<
    (input: {
      key: string;
      values: Record<string, string>;
    }) => (typeof results)[number]
  >(() => results.shift() ?? { kind: "added" });
  return {
    ...createHandlers(),
    addInput: {
      id: "t-add",
      keyTitle: "行のキー",
      fields: [
        { key: "title", title: "タイトル" },
        { key: "state", title: "状態" },
        { key: "owner", title: "担当" },
      ],
      onSubmit,
    },
  };
};

/** 入力行の中の要素 */
const addInputPart = <T extends Element>({
  root,
  selector,
  type,
}: {
  root: HTMLElement;
  selector: string;
  /** 参照する要素の種類（`instanceof` で確認する） */
  type: abstract new () => T;
}): T => {
  const element = root.querySelector(`.mdmark-table-add-input ${selector}`);
  if (!(element instanceof type)) {
    throw new Error(`入力行の ${selector} がありません`);
  }
  return element;
};

/** 入力欄に文字を入れる */
const typeInto = ({
  input,
  value,
}: {
  input: HTMLInputElement;
  value: string;
}): void => {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

/** 行追加のボタン */
const addButton = (root: HTMLElement): HTMLButtonElement => {
  const button = root.querySelector<HTMLButtonElement>(
    ".mdmark-table-add-button",
  );
  if (!button) {
    throw new Error("行追加のボタンがありません");
  }
  return button;
};

// addInput を持つと行追加で入力行を開き、確定の結果で誤り・残す・閉じるを切り替える（正常系）
test("test_attach_table_rows_when_add_input", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createAddHandlers([
    { kind: "error", message: "誤り" },
    { kind: "kept" },
    { kind: "added" },
  ]);
  detachers.push(attachTableRows({ wrapper, handlers }));
  // 実行: 開く
  addButton(root).click();
  // 検証
  const key = addInputPart({
    type: HTMLInputElement,
    root,
    selector: ".mdmark-table-add-key",
  });
  expect(document.activeElement).toBe(key);
  expect(handlers.onRowAdd).not.toHaveBeenCalled();
  // 実行: 1 回目（誤り）
  typeInto({ input: key, value: "R4" });
  typeInto({
    input: addInputPart({
      type: HTMLInputElement,
      root,
      selector: 'input[data-field="0"]',
    }),
    value: "追加",
  });
  addInputPart({
    type: HTMLButtonElement,
    root,
    selector: '[data-add-action="submit"]',
  }).click();
  // 検証
  expect(handlers.addInput.onSubmit).toHaveBeenCalledWith({
    key: "R4",
    values: { title: "追加", state: "", owner: "" },
  });
  expect(
    addInputPart({
      type: HTMLInputElement,
      root,
      selector: ".mdmark-table-add-key",
    }).getAttribute("aria-invalid"),
  ).toBe("true");
  expect(
    addInputPart({ type: Element, root, selector: ".mdmark-table-add-error" })
      .textContent,
  ).toBe("誤り");
  // 実行: 2 回目（残す）
  addInputPart({
    type: HTMLButtonElement,
    root,
    selector: '[data-add-action="submit"]',
  }).click();
  // 検証
  expect(root.querySelector(".mdmark-table-add-error")).toBeNull();
  expect(
    addInputPart({
      type: HTMLInputElement,
      root,
      selector: ".mdmark-table-add-key",
    }).value,
  ).toBe("R4");
  // 実行: 3 回目（閉じる）
  addInputPart({
    type: HTMLButtonElement,
    root,
    selector: '[data-add-action="submit"]',
  }).click();
  // 検証
  expect(root.querySelector(".mdmark-table-add-input")).toBeNull();
  expect(root.querySelector(".mdmark-table-add-button")).not.toBeNull();
});

// キャンセルと Esc は送信せずに閉じ、行追加のボタンへフォーカスを戻す（正常系）
test("test_attach_table_rows_when_add_input_cancelled", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createAddHandlers([]);
  detachers.push(attachTableRows({ wrapper, handlers }));
  // 実行: キャンセル
  addButton(root).click();
  addInputPart({
    type: HTMLButtonElement,
    root,
    selector: '[data-add-action="cancel"]',
  }).click();
  // 検証
  expect(root.querySelector(".mdmark-table-add-input")).toBeNull();
  expect(document.activeElement).toBe(addButton(root));
  // 実行: Esc
  addButton(root).click();
  press({
    target: addInputPart({
      type: Element,
      root,
      selector: ".mdmark-table-add-key",
    }),
    key: "Escape",
  });
  // 検証
  expect(root.querySelector(".mdmark-table-add-input")).toBeNull();
  expect(document.activeElement).toBe(addButton(root));
  expect(handlers.addInput.onSubmit).not.toHaveBeenCalled();
});

/** 2 行目を編集できない行にした 3 行の表 */
const createLockedTable = async (): Promise<{
  root: HTMLElement;
  wrapper: HTMLElement;
}> => {
  const { renderTable } = await loadPart();
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態", "担当"],
    rows: [
      ["設計", "未着手", "佐藤"],
      ["列の幅", "進行中", "鈴木"],
      ["ピン止め", "完了", "佐藤"],
    ],
    columnKeys: ["title", "state", "owner"],
    rowKeys: ["R1", "R2", "R3"],
    pressable: true,
    editable: [2],
    lockedRows: [1],
  } satisfies Parameters<typeof renderTable>[0]);
  const root = createRootFromHtml(html);
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  return { root, wrapper };
};

// 編集できない行の編集できる列のセルは行の押下になる（正常系）
test("test_attach_table_rows_when_row_locked", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createLockedTable();
  const handlers = createHandlers();
  detachers.push(attachTableRows({ wrapper, handlers }));
  // 実行
  cellAt({ root, row: 1, column: 2 }).click();
  const row = bodyRows(root)[1];
  row?.focus();
  press({ target: row ?? root, key: "F2" });
  // 検証
  expect(handlers.onRowClick).toHaveBeenCalledTimes(1);
  expect(handlers.onRowClick).toHaveBeenCalledWith("R2");
  expect(root.querySelector("td input")).toBeNull();
});

/** 高さ 120px で縦にスクロールする場所に描いた 30 行の表 */
const createLongTable = async (): Promise<{
  root: HTMLElement;
  wrapper: HTMLElement;
}> => {
  const { renderTable } = await loadPart();
  const keys = Array.from(
    { length: 30 },
    (...[, index]) => `T-${String(index + 1)}`,
  );
  const html = renderTable({
    kind: "data",
    features: ["sort"],
    columns: ["キー"],
    rows: keys.map((key) => [key]),
    columnKeys: ["key"],
    rowKeys: keys,
    pressable: true,
  });
  const root = createRootFromHtml(html);
  root.style.height = "120px";
  root.style.overflow = "auto";
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  return { root, wrapper };
};

/** 行の矩形が描く先の矩形の中にあるか */
const isInside = ({
  row,
  root,
}: {
  row: Element;
  root: HTMLElement;
}): boolean => {
  const rowRect = row.getBoundingClientRect();
  const rootRect = root.getBoundingClientRect();
  return (
    rowRect.top >= rootRect.top - 1 && rowRect.bottom <= rootRect.bottom + 1
  );
};

// 画面に入っていない行へフォーカスを移し、↑↓ の起点にする（正常系）
test("test_focus_row_by_key", async () => {
  // 準備
  const { attachTableRows, focusRowByKey } = await loadRows();
  const { root, wrapper } = await createLongTable();
  detachers.push(attachTableRows({ wrapper, handlers: createHandlers() }));
  // 実行
  const moved = focusRowByKey({ wrapper, key: "T-25" });
  // 検証
  const target = root.querySelector('tr[data-key="T-25"]');
  expect(moved).toBe(true);
  expect(document.activeElement).toBe(target);
  expect(target?.getAttribute("tabindex")).toBe("0");
  expect(target && isInside({ row: target, root })).toBe(true);
  // 実行
  press({ target: document.activeElement ?? root, key: "ArrowDown" });
  // 検証
  expect(document.activeElement).toBe(
    root.querySelector('tr[data-key="T-26"]'),
  );
});

// 無いキーと絞り込みで隠れた行では何もしない（異常系）
test("test_focus_row_by_key_when_missing", async () => {
  // 準備
  const { attachTableRows, focusRowByKey } = await loadRows();
  const { root, wrapper } = await createLongTable();
  detachers.push(attachTableRows({ wrapper, handlers: createHandlers() }));
  const hidden = root.querySelector<HTMLTableRowElement>('tr[data-key="T-2"]');
  if (hidden) {
    hidden.hidden = true;
  }
  const before = document.activeElement;
  const tabIndexes = bodyRows(root).map((row) => row.tabIndex);
  // 実行
  const results = [
    focusRowByKey({ wrapper, key: "X" }),
    focusRowByKey({ wrapper, key: "T-2" }),
  ];
  // 検証
  expect(results).toEqual([false, false]);
  expect(document.activeElement).toBe(before);
  expect(bodyRows(root).map((row) => row.tabIndex)).toEqual(tabIndexes);
});

/** 担当が `鈴木太郎` の行を持つ表（担当と状態の列を編集できる）を描いた要素と、その中の表の囲み */
const createCaretTable = async (): Promise<{
  root: HTMLElement;
  wrapper: HTMLElement;
}> => {
  const { renderTable } = await loadPart();
  const html = renderTable({
    kind: "data",
    features: ["sort"],
    columns: ["タイトル", "担当", "状態"],
    rows: [
      ["設計", "佐藤", "未着手"],
      ["列の幅", "鈴木太郎", "進行中"],
    ],
    columnKeys: ["title", "owner", "state"],
    rowKeys: ["R1", "R2"],
    pressable: true,
    editable: [1, 2],
  });
  const root = createRootFromHtml(html);
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  for (const cell of root.querySelectorAll<HTMLElement>("td")) {
    cell.style.width = "240px";
  }
  return { root, wrapper };
};

/** createCaretTable の行の値 */
const caretValues: Record<string, string[]> = {
  R1: ["設計", "佐藤", "未着手"],
  R2: ["列の幅", "鈴木太郎", "進行中"],
};

/** セルの文字の `offset` 文字目の前の座標 */
const pointBefore = ({
  cell,
  offset,
}: {
  cell: HTMLElement;
  offset: number;
}): { x: number; y: number } => {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  let rest = offset;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (rest <= length) {
      const range = document.createRange();
      range.setStart(node, rest);
      range.setEnd(node, Math.min(rest + 1, length));
      const rect = range.getBoundingClientRect();
      return { x: rect.left + 1, y: rect.top + rect.height / 2 };
    }
    rest -= length;
  }
  throw new Error("文字がありません");
};

/** セルの右端の余白の座標 */
const pointRightBlank = (cell: HTMLElement): { x: number; y: number } => {
  const rect = cell.getBoundingClientRect();
  return { x: rect.right - 4, y: rect.top + rect.height / 2 };
};

/** 座標を持つ押下を送る */
const clickAt = ({
  target,
  point,
}: {
  target: Element;
  point: { x: number; y: number };
}): void => {
  target.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      clientX: point.x,
      clientY: point.y,
    }),
  );
};

/** 値 `鈴木太郎` の入力欄をページに配置する */
const createInput = (): HTMLInputElement => {
  const root = createRootFromHtml('<input type="text" value="鈴木太郎">');
  const input = root.querySelector("input");
  if (!input) {
    throw new Error("入力欄がありません");
  }
  input.focus();
  return input;
};

// pointer の列は押した位置、F2 は末尾、select の列は全てを選ぶ（正常系）
test("test_attach_table_rows_when_edit_caret_pointer", async () => {
  // 準備
  const { attachTableRows } = await loadRows();
  const { root, wrapper } = await createCaretTable();
  const handlers = {
    ...createHandlers(),
    valueOf: ({ key, column }: { key: string; column: number }) =>
      caretValues[key]?.[column] ?? null,
    editCaretOf: (column: number) => (column === 1 ? "pointer" : "select"),
  };
  detachers.push(
    attachTableRows({
      wrapper,
      handlers: handlers satisfies Parameters<
        typeof attachTableRows
      >[0]["handlers"],
    }),
  );
  const selection = (input: HTMLInputElement | null | undefined) => [
    input?.selectionStart,
    input?.selectionEnd,
  ];
  const inputOf = (column: number) =>
    cellAt({ root, row: 1, column }).querySelector<HTMLInputElement>("input");
  // 実行
  const owner = cellAt({ root, row: 1, column: 1 });
  clickAt({ target: owner, point: pointBefore({ cell: owner, offset: 2 }) });
  const clicked = selection(inputOf(1));
  press({ target: inputOf(1) ?? root, key: "Escape" });
  press({ target: bodyRows(root)[1] ?? root, key: "F2" });
  const byKey = selection(inputOf(1));
  press({ target: inputOf(1) ?? root, key: "Escape" });
  const state = cellAt({ root, row: 1, column: 2 });
  clickAt({ target: state, point: pointBefore({ cell: state, offset: 1 }) });
  const selected = selection(inputOf(2));
  // 検証
  expect(clicked).toEqual([2, 2]);
  expect(byKey).toEqual([4, 4]);
  expect(selected).toEqual([0, "進行中".length]);
});

// 指定ごとに全て選ぶ・位置に配置する・末尾に配置する（正常系）
test("test_place_caret", async () => {
  // 準備
  const { placeCaret } = unchecked<{
    placeCaret: (options: {
      input: HTMLInputElement;
      mode: "select" | "pointer";
      offset?: number;
    }) => void;
  }>(await loadRows());
  const cases: Array<{ mode: "select" | "pointer"; offset?: number }> = [
    { mode: "select" },
    { mode: "pointer", offset: 2 },
    { mode: "pointer" },
    { mode: "pointer", offset: 9 },
  ];
  // 実行
  const results = cases.map((options) => {
    const input = createInput();
    placeCaret({ input, ...options });
    return [input.selectionStart, input.selectionEnd];
  });
  // 検証
  expect(results).toEqual([
    [0, 4],
    [2, 2],
    [4, 4],
    [4, 4],
  ]);
});

// 文字の間を押した位置はその番号、右の余白は undefined（正常系）
test("test_caret_offset_at", async () => {
  // 準備
  const { caretOffsetAt } = unchecked<{
    caretOffsetAt: (options: {
      cell: HTMLTableCellElement;
      x: number;
      y: number;
    }) => number | undefined;
  }>(await loadRows());
  const { root } = await createCaretTable();
  const cell = cellAt({ root, row: 1, column: 1 }) as HTMLTableCellElement;
  // 実行
  const between = caretOffsetAt({ cell, ...pointBefore({ cell, offset: 2 }) });
  const blank = caretOffsetAt({ cell, ...pointRightBlank(cell) });
  // 検証
  expect(between).toBe(2);
  expect(blank).toBeUndefined();
});

/** 1 ページ 2 行で区切る 5 行（行のキーは T-1〜T-5）の表に、表の操作と行とセルの操作を付けた要素と、その中の表の囲み */
const createPagedTable = async (
  onStateChange?: () => void,
): Promise<{ root: HTMLElement; wrapper: HTMLElement }> => {
  const { renderPlainTable, renderTable } = await loadPart();
  const { attachTables } = await import(
    "../../../../src/table/table.interact.ts"
  );
  const { attachTableRows } = await loadRows();
  const keys = ["T-1", "T-2", "T-3", "T-4", "T-5"];
  const options = unchecked<Parameters<typeof renderTable>[0]>({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態"],
    rows: keys.map((key) => [key, "未着手"]),
    columnKeys: ["title", "state"],
    rowKeys: keys,
    pressable: true,
    pager: { page: 1, pageSize: 2, total: 5 },
  });
  const root = createRootFromHtml(
    renderTable({ ...options, body: renderPlainTable(options) }),
  );
  detachers.push(attachTables({ root, options: { onStateChange } }));
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表の囲みがありません");
  }
  detachers.push(attachTableRows({ wrapper, handlers: createHandlers() }));
  return { root, wrapper };
};

/** ページの操作の `{今} / {全}` の文字 */
const pagerPage = (root: HTMLElement): string =>
  (
    root.querySelector('.mdmark-table-pager-page [aria-hidden="true"]')
      ?.textContent ?? ""
  ).trim();

// ↑↓ を今のページの行の中で動かし、ページを移ると移ったページの最初の行を tabindex="0" にする（正常系）
test("test_attach_table_rows_when_paged", async () => {
  // 準備
  const { root } = await createPagedTable();
  const row = (key: string) =>
    root.querySelector<HTMLTableRowElement>(`tr[data-key="${key}"]`);
  row("T-1")?.focus();
  // 実行
  press({ target: document.activeElement ?? root, key: "ArrowDown" });
  press({ target: document.activeElement ?? root, key: "ArrowDown" });
  // 検証
  expect(document.activeElement).toBe(row("T-2"));
  // 実行
  root
    .querySelector<HTMLButtonElement>(
      '.mdmark-table-pager button[data-action="next"]',
    )
    ?.click();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  // 検証
  expect(row("T-3")?.tabIndex).toBe(0);
  expect(
    bodyRows(root)
      .filter((candidate) => candidate !== row("T-3"))
      .map((candidate) => candidate.tabIndex),
  ).toEqual([-1, -1, -1, -1]);
});

// 別のページの行はその行のページへ移ってからフォーカスを移す（正常系）
test("test_focus_row_by_key_when_other_page", async () => {
  // 準備
  const { focusRowByKey } = await loadRows();
  const onStateChange = vi.fn();
  const { root, wrapper } = await createPagedTable(onStateChange);
  // 実行
  const moved = focusRowByKey({ wrapper, key: "T-5" });
  // 検証
  const target = root.querySelector('tr[data-key="T-5"]');
  expect(moved).toBe(true);
  expect(pagerPage(root)).toBe("3 / 3");
  expect(document.activeElement).toBe(target);
  expect(target?.getAttribute("tabindex")).toBe("0");
  expect(onStateChange).toHaveBeenCalledTimes(1);
});

// 編集中のセルを通知せずに戻し、入力欄を削除しても確定しない（正常系）
test("test_cancel_table_edit", async () => {
  // 準備
  const { attachTableRows, cancelTableEdit } = await loadRows();
  const { root, wrapper } = await createTable();
  const handlers = createHandlers();
  detachers.push(attachTableRows({ wrapper, handlers }));
  const idle = cancelTableEdit({ wrapper });
  const cell = cellAt({ root, row: 0, column: 2 });
  const before = cell.innerHTML;
  cell.click();
  const input = cell.querySelector("input");
  if (!input) {
    throw new Error("入力欄がありません");
  }
  input.value = "佐藤さ";
  // 実行
  const cancelled = cancelTableEdit({ wrapper });
  const focused = document.activeElement;
  const [row] = bodyRows(root);
  row?.remove();
  // 検証
  expect(idle).toBe(false);
  expect(cancelled).toBe(true);
  expect(cell.innerHTML).toBe(before);
  expect(cell.classList.contains("mdmark-cell-editing")).toBe(false);
  expect(focused).toBe(row);
  expect(handlers.onCellEdit).not.toHaveBeenCalled();
});
