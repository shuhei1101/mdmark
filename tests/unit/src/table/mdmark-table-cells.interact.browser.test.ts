import { afterEach, beforeAll, expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as TableCellsInteractModule from "../../../../src/table/mdmark-table-cells.interact.ts";
import { addStyles, removeRoots } from "../../helpers/dom.ts";
import {
  addOutsideButton,
  createUnpressableTable,
  focusableCells,
  removeOutsideButtons,
  type UnpressableTable,
} from "../../helpers/unpressable-table.ts";

/** 編集できるセルのフォーカスの処理を読み込む（実装が無い間は各テストが個別に失敗する。ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL を組んで読み込む） */
const loadCells = (): Promise<typeof TableCellsInteractModule> =>
  import(
    /* @vite-ignore */ new URL(
      "../../../../src/table/mdmark-table-cells.interact.ts",
      import.meta.url,
    ).href
  );

/** 見出し行を留める処理を読み込む */
const loadSticky = () =>
  import("../../../../src/table/table-sticky.interact.ts");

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
  window.scrollTo(0, 0);
});

/** 次の描画の更新を 2 回待つ */
const nextFrames = async (): Promise<void> => {
  for (let frame = 0; frame < 2; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** 見出し行の下端 */
const headBottom = (root: HTMLElement): number =>
  defined(root.querySelector("thead th")).getBoundingClientRect().bottom;

/** 画面より縦に長い 60 行の表を描き、見出し行を留める */
const createLongTable = async (): Promise<UnpressableTable> => {
  const { attachStickyRows } = await loadSticky();
  const table = createUnpressableTable({ count: 60 });
  detachers.push(attachStickyRows(table.root));
  await nextFrames();
  return table;
};

/** 要素の上端が画面の上端に来るまでスクロールする */
const scrollToTop = async (target: Element): Promise<void> => {
  window.scrollBy(0, target.getBoundingClientRect().top);
  await nextFrames();
};

/** 先頭の列を留め、指定した幅に収まらない 7 列の表 */
const createWideTable = (
  width: number,
): UnpressableTable & { scroller: HTMLElement } => {
  const names = Array.from(
    { length: 7 },
    (...[, index]) => `列${String(index + 1)}`,
  );
  const table = createUnpressableTable({
    count: 1,
    columns: names,
    columnKeys: names,
    rows: [names],
    rowKeys: ["R1"],
    editable: [0, 1, 2, 3, 4, 5, 6],
    features: ["sort", "pin"],
    pinned: [0],
    overflow: true,
  });
  table.root.style.width = `${String(width)}px`;
  for (const cell of table.root.querySelectorAll<HTMLElement>("th, td")) {
    cell.style.minWidth = "150px";
    cell.style.boxSizing = "border-box";
  }
  // 留める位置は、表の操作を付ける処理が測って入れる
  for (const cell of table.root.querySelectorAll<HTMLElement>(
    ".is-pinned-col",
  )) {
    cell.style.left = "0px";
  }
  const scroller = defined(
    table.root.querySelector<HTMLElement>(".mdmark-table-scroll"),
  );
  return { ...table, scroller };
};

/** 状態の列のセルを隠す方法（幅で隠れた列と、隠した列） */
const columnHiders: Array<(cell: HTMLElement) => void> = [
  (cell) => {
    cell.classList.add("is-narrow-hidden");
  },
  (cell) => {
    cell.hidden = true;
  },
];

// 隠れた行と列のセル、編集できない行のセルを除く（正常系）
test("test_focusable_cells_of", async () => {
  // 準備
  const { focusableCellsOf } = await loadCells();
  const tables = columnHiders.map((hide) => {
    const table = createUnpressableTable({
      count: 5,
      editable: [1, 2],
      lockedRows: [3],
    });
    table.rowAt(1).hidden = true;
    table.rowAt(2).classList.add("is-page-hidden");
    for (const row of [0, 1, 2, 3, 4]) {
      hide(table.cellAt({ row, column: 1 }));
    }
    return table;
  });
  // 実行
  const results = tables.map(({ wrapper }) => focusableCellsOf(wrapper));
  // 検証
  expect(results).toEqual(
    tables.map(({ cellAt }) => [
      cellAt({ row: 0, column: 2 }),
      cellAt({ row: 4, column: 2 }),
    ]),
  );
});

// 行を押せる表では空にする（正常系）
test("test_focusable_cells_of_when_pressable", async () => {
  // 準備
  const { focusableCellsOf } = await loadCells();
  const { wrapper } = createUnpressableTable({ pressable: true });
  // 実行・検証
  expect(focusableCellsOf(wrapper)).toEqual([]);
});

// 指定したセルのみを tabindex=0 にする（正常系）
test("test_set_focus_cell", async () => {
  // 準備
  const { setFocusCell } = await loadCells();
  const { wrapper, rowAt, cellAt } = createUnpressableTable();
  rowAt(1).hidden = true;
  const active = document.activeElement;
  // 実行
  setFocusCell({ wrapper, target: cellAt({ row: 2, column: 2 }) });
  // 検証
  expect(
    [0, 1, 2].map((row) => cellAt({ row, column: 2 }).getAttribute("tabindex")),
  ).toEqual(["-1", "-1", "0"]);
  expect(cellAt({ row: 2, column: 0 }).hasAttribute("tabindex")).toBe(false);
  expect(document.activeElement).toBe(active);
});

// 隠れたセルから、表示している最初の編集できるセルへ替える（正常系）
test("test_keep_focus_cell_when_hidden", async () => {
  // 準備
  const { keepFocusCell } = await loadCells();
  const outer = createUnpressableTable();
  const button = addOutsideButton({ root: outer.root, place: "after" });
  button.focus();
  const inner = createUnpressableTable();
  // 実行
  outer.rowAt(0).hidden = true;
  keepFocusCell(outer.wrapper);
  const outerActive = document.activeElement;
  inner.cellAt({ row: 0, column: 2 }).focus();
  inner.rowAt(0).hidden = true;
  keepFocusCell(inner.wrapper);
  // 検証
  expect(focusableCells(outer.root)).toEqual(["R2-2"]);
  expect(outerActive).toBe(button);
  expect(focusableCells(inner.root)).toEqual(["R2-2"]);
  expect(document.activeElement).toBe(inner.cellAt({ row: 1, column: 2 }));
});

// 表示している編集できるセルが無ければ、表のスクロールする要素へフォーカスを移す（正常系）
test("test_keep_focus_cell_when_none", async () => {
  // 準備
  const { keepFocusCell } = await loadCells();
  const { root, wrapper, cellAt } = createUnpressableTable();
  cellAt({ row: 0, column: 2 }).focus();
  // 実行
  for (const row of [0, 1, 2]) {
    cellAt({ row, column: 2 }).classList.add("is-narrow-hidden");
  }
  keepFocusCell(wrapper);
  // 検証
  expect(document.activeElement).toBe(
    root.querySelector(".mdmark-table-scroll"),
  );
});

// 表示しているセルは替えない（正常系）
test("test_keep_focus_cell_when_shown", async () => {
  // 準備
  const { keepFocusCell, setFocusCell } = await loadCells();
  const { root, wrapper, rowAt, cellAt } = createUnpressableTable();
  setFocusCell({ wrapper, target: cellAt({ row: 2, column: 2 }) });
  // 実行
  rowAt(0).hidden = true;
  keepFocusCell(wrapper);
  // 検証
  expect(focusableCells(root)).toEqual(["R3-2"]);
});

/** 1・3 列目を編集でき、2 行目を編集できない 4 行の表で、キーの移動先を `{行のキー}-{列の位置}` で返却する関数を作る */
const createKeyTable = async () => {
  const { cellAfterKey } = await loadCells();
  const { wrapper, cellAt } = createUnpressableTable({
    count: 4,
    editable: [0, 2],
    lockedRows: [1],
  });
  return ({
    from,
    ...init
  }: KeyboardEventInit & { from: { row: number; column: number } }) => {
    const target = cellAfterKey({
      wrapper,
      cell: cellAt(from),
      event: new KeyboardEvent("keydown", init),
    });
    return target === undefined
      ? undefined
      : `${target.closest("tr")?.dataset["key"] ?? ""}-${String(target.cellIndex)}`;
  };
};

// 編集できないセルを越えて、キーの向きで最も近いセルを選ぶ（正常系）
test("test_cell_after_key", async () => {
  // 準備
  const move = await createKeyTable();
  const first = { row: 0, column: 0 };
  const last = { row: 3, column: 2 };
  // 実行
  const fromFirst = [
    move({ from: first, key: "ArrowDown" }),
    move({ from: first, key: "ArrowRight" }),
    move({ from: first, key: "End" }),
    move({ from: first, key: "End", ctrlKey: true }),
  ];
  const fromLast = [
    move({ from: last, key: "ArrowUp" }),
    move({ from: last, key: "ArrowLeft" }),
    move({ from: last, key: "Home" }),
    move({ from: last, key: "Home", ctrlKey: true }),
  ];
  // 検証
  expect(fromFirst).toEqual(["R3-0", "R1-2", "R1-2", "R4-2"]);
  expect(fromLast).toEqual(["R3-2", "R4-0", "R4-0", "R1-0"]);
});

// 端では今のセルを返却する（正常系）
test("test_cell_after_key_when_edge", async () => {
  // 準備
  const move = await createKeyTable();
  const first = { row: 0, column: 0 };
  const last = { row: 3, column: 2 };
  // 実行
  const results = [
    move({ from: first, key: "ArrowUp" }),
    move({ from: first, key: "ArrowLeft" }),
    move({ from: last, key: "ArrowDown" }),
    move({ from: last, key: "ArrowRight" }),
  ];
  // 検証
  expect(results).toEqual(["R1-0", "R1-0", "R4-2", "R4-2"]);
});

// 移動のキーでなければ undefined にする（正常系）
test("test_cell_after_key_when_other_key", async () => {
  // 準備
  const move = await createKeyTable();
  const from = { row: 0, column: 0 };
  // 実行
  const results = [
    move({ from, key: "a" }),
    move({ from, key: "Tab" }),
    move({ from, key: "ArrowLeft", altKey: true }),
    move({ from, key: "ArrowDown", shiftKey: true }),
    move({ from, key: "ArrowDown", ctrlKey: true }),
  ];
  // 検証
  expect(results).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

// 留めた見出し行に隠れない位置までスクロールする（正常系）
test("test_reveal_cell_when_head_stuck", async () => {
  // 準備
  const { revealCell } = await loadCells();
  const { root, wrapper, rowAt, cellAt } = await createLongTable();
  root.style.setProperty("--mdmark-sticky-top", "40px");
  window.dispatchEvent(new Event("resize"));
  await scrollToTop(rowAt(29));
  const cell = cellAt({ row: 24, column: 2 });
  // 実行
  revealCell({ wrapper, cell });
  await nextFrames();
  // 検証
  expect(headBottom(root)).toBeGreaterThan(40);
  expect(
    Math.abs(cell.getBoundingClientRect().top - headBottom(root)),
  ).toBeLessThanOrEqual(1);
});

// ピン止めの列に隠れない位置まで横にスクロールする（正常系）
test("test_reveal_cell_when_pinned", async () => {
  // 準備
  const { revealCell } = await loadCells();
  const { wrapper, cellAt, scroller } = createWideTable(500);
  scroller.scrollLeft = scroller.scrollWidth;
  // 実行
  const hidden = [6, 5, 4, 3, 2, 1].map((column) => {
    const cell = cellAt({ row: 0, column });
    revealCell({ wrapper, cell });
    return (
      cellAt({ row: 0, column: 0 }).getBoundingClientRect().right -
      cell.getBoundingClientRect().left
    );
  });
  scroller.scrollLeft = 100;
  revealCell({ wrapper, cell: cellAt({ row: 0, column: 0 }) });
  // 検証
  expect(Math.max(...hidden)).toBeLessThanOrEqual(1);
  expect(scroller.scrollLeft).toBe(100);
});

// 留めた列を除いた範囲がセルより狭ければ、左端を合わせる（正常系）
test("test_reveal_cell_when_narrow", async () => {
  // 準備
  const { revealCell } = await loadCells();
  const { wrapper, cellAt } = createWideTable(260);
  const cell = cellAt({ row: 0, column: 3 });
  // 実行
  revealCell({ wrapper, cell });
  // 検証
  expect(
    Math.abs(
      cellAt({ row: 0, column: 0 }).getBoundingClientRect().right -
        cell.getBoundingClientRect().left,
    ),
  ).toBeLessThanOrEqual(1);
});

// 全体が見えているセルではスクロールしない（正常系）
test("test_reveal_cell_when_visible", async () => {
  // 準備
  const { revealCell } = await loadCells();
  const { root, wrapper, cellAt } = createUnpressableTable();
  const scroller = defined(root.querySelector(".mdmark-table-scroll"));
  const before = [window.scrollY, scroller.scrollLeft];
  // 実行
  revealCell({ wrapper, cell: cellAt({ row: 1, column: 2 }) });
  // 検証
  expect([window.scrollY, scroller.scrollLeft]).toEqual(before);
});

// tabindex とフォーカスを移し、セルを画面に出す（正常系）
test("test_focus_table_cell", async () => {
  // 準備
  const { focusTableCell } = await loadCells();
  const { root, wrapper, cellAt } = await createLongTable();
  const cell = cellAt({ row: 50, column: 2 });
  const before = cell.getBoundingClientRect().top;
  // 実行
  focusTableCell({ wrapper, cell });
  // 検証
  const rect = cell.getBoundingClientRect();
  expect(before).toBeGreaterThan(window.innerHeight);
  expect(document.activeElement).toBe(cell);
  expect(focusableCells(root)).toEqual(["R51-2"]);
  expect(rect.top).toBeGreaterThanOrEqual(0);
  expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight + 1);
});

// フォーカスを移さずに行を画面に出し、その行のセルを tabindex=0 にする（正常系）
test("test_show_table_row", async () => {
  // 準備
  const { showTableRow } = await loadCells();
  const { root, wrapper, rowAt } = await createLongTable();
  const button = addOutsideButton({ root, place: "after" });
  button.focus();
  window.scrollTo(0, document.documentElement.scrollHeight);
  await nextFrames();
  // 実行
  showTableRow({ wrapper, row: rowAt(4) });
  await nextFrames();
  // 検証
  const rect = rowAt(4).getBoundingClientRect();
  expect(rect.top).toBeGreaterThanOrEqual(headBottom(root) - 1);
  expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight + 1);
  expect(focusableCells(root)).toEqual(["R5-2"]);
  expect(document.activeElement).toBe(button);
});

// 編集できない行では、後・前の順に最も近い行のセルを選ぶ（正常系）
test("test_show_table_row_when_locked", async () => {
  // 準備
  const { showTableRow } = await loadCells();
  const some = createUnpressableTable({ count: 5, lockedRows: [1, 3, 4] });
  const none = createUnpressableTable({
    count: 5,
    lockedRows: [0, 1, 2, 3, 4],
  });
  // 実行
  const results = [1, 4].map((row) => {
    showTableRow({ wrapper: some.wrapper, row: some.rowAt(row) });
    return focusableCells(some.root);
  });
  showTableRow({ wrapper: none.wrapper, row: none.rowAt(1) });
  // 検証
  expect(results).toEqual([["R3-2"], ["R3-2"]]);
  expect(focusableCells(none.root)).toEqual([]);
});

// 同じ行と列のセル、最初のセル、スクロールする要素の順にフォーカスを戻す（正常系）
test("test_capture_cell_focus", async () => {
  // 準備
  const { captureCellFocus } = await loadCells();
  /** `R2` の担当のセルから、本文を `indexes` の行に置き換えて戻す */
  const restoreWith = (indexes: number[]) => {
    const { root, wrapper, cellAt } = createUnpressableTable({
      editable: [1, 2],
    });
    const next = createUnpressableTable({ editable: [1, 2] });
    cellAt({ row: 1, column: 2 }).focus();
    const restore = captureCellFocus(wrapper);
    defined(root.querySelector("tbody")).replaceChildren(
      ...indexes.map((index) => next.rowAt(index).cloneNode(true)),
    );
    restore?.();
    return { root, cells: focusableCells(root) };
  };
  // 実行・検証: 同じ行と列のセル
  const same = restoreWith([0, 1]);
  expect(same.cells).toEqual(["R2-2"]);
  expect(document.activeElement).toBe(
    same.root.querySelector('tr[data-key="R2"]')?.children[2],
  );
  // 実行・検証: 最初のセル
  const first = restoreWith([0, 2]);
  expect(first.cells).toEqual(["R1-1"]);
  expect(document.activeElement).toBe(
    first.root.querySelector('tr[data-key="R1"]')?.children[1],
  );
  // 実行・検証: スクロールする要素
  const empty = restoreWith([]);
  expect(document.activeElement).toBe(
    empty.root.querySelector(".mdmark-table-scroll"),
  );
});

// 本文の外のフォーカスと、行を押せる表では undefined にする（正常系）
test("test_capture_cell_focus_when_outside", async () => {
  // 準備
  const { captureCellFocus } = await loadCells();
  const unpressable = createUnpressableTable();
  const pressable = createUnpressableTable({ pressable: true });
  // 実行
  defined(
    unpressable.root.querySelector<HTMLElement>("thead .mdmark-sort"),
  ).focus();
  const outside = captureCellFocus(unpressable.wrapper);
  pressable.rowAt(0).focus();
  const row = captureCellFocus(pressable.wrapper);
  // 検証
  expect(document.activeElement).toBe(pressable.rowAt(0));
  expect([outside, row]).toEqual([undefined, undefined]);
});
