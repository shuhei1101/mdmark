import { afterEach, expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as TableFillModule from "../../../../src/table/table-fill.interact.ts";
import { itemsOf } from "../../../checked.ts";
import { addStyles } from "../../helpers/dom.ts";
import {
  createFilledTable,
  filledRows,
  removeFilledTables,
  wideColumns,
} from "../../helpers/filled-table.ts";
import { runSteps } from "../../helpers/layout-steps.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 要素の高さに収めた表の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFill = () =>
  loadSource(
    import.meta.glob<typeof TableFillModule>(
      "../../../../src/table/table-fill.interact.ts",
    ),
  );

/** 縮めても残す高さの CSS 変数の値 */
const fillMin = (scroller: HTMLElement): string =>
  scroller.style.getPropertyValue("--mdmark-table-fill-min");

/** 指定した行の数の 2 列の表 */
const sizedTable = ({
  rows,
  ...options
}: {
  rows: number;
  height?: number;
  fill?: boolean;
  count?: number;
}) => {
  const columns = wideColumns({ count: options.count ?? 2 });
  return createFilledTable({
    columns,
    rows: filledRows({ count: rows, columns }),
    ...options,
  });
};

const views: HTMLElement[] = [];

afterEach(() => {
  removeFilledTables();
  for (const view of views.splice(0)) {
    view.remove();
  }
});

// `data-fill` を持つ要素の表を包む要素のみを真にする（正常系）
test("test_is_fill_scroller", async () => {
  // 準備
  const { isFillScroller } = await loadFill();
  const filled = sizedTable({ rows: 2, height: 240 });
  const plain = sizedTable({ rows: 2, fill: false });
  const view = document.createElement("mdmark-view");
  view.setAttribute("data-fill", "");
  view.innerHTML =
    '<div class="mdmark"><div class="mdmark-view"><div class="mdmark-view-table"><div class="mdmark-table"><div class="mdmark-table-scroll"></div></div></div></div></div>';
  document.body.append(view);
  views.push(view);
  const cell = defined(filled.table.querySelector("tbody td"));
  cell.innerHTML =
    '<div class="mdmark"><div class="mdmark-table"><div class="mdmark-table-scroll"></div></div></div>';
  const [, nested] = itemsOf({
    list: filled.host.querySelectorAll(".mdmark-table-scroll"),
    count: 2,
  });
  // 実行
  const results = [
    filled.scroller,
    defined(view.querySelector(".mdmark-table-scroll")),
    plain.scroller,
    nested,
  ].map(isFillScroller);
  // 検証
  expect(results).toEqual([true, true, false, false]);
});

// 収めた表が縦にはみ出す場合のみ真にする（正常系）
test("test_overflows_fill", async () => {
  // 準備
  addStyles();
  const { overflowsFill } = await loadFill();
  const many = sizedTable({ rows: 20, height: 240 });
  const few = sizedTable({ rows: 2, height: 240 });
  // 実行
  const results = [many, few].map(({ scroller }) => overflowsFill(scroller));
  // 検証
  expect(results).toEqual([true, false]);
});

// 収めない表は、縦にはみ出していても偽にする（正常系）
test("test_overflows_fill_when_not_filled", async () => {
  // 準備
  addStyles();
  const { overflowsFill } = await loadFill();
  const { scroller } = sizedTable({ rows: 20, fill: false });
  scroller.style.height = "100px";
  // 実行
  const result = overflowsFill(scroller);
  // 検証
  expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
  expect(result).toBe(false);
});

// 見出し行と本文の最初の 1 行が見える高さを入れる（正常系）
test("test_fill_min_height_steps", async () => {
  // 準備
  addStyles();
  const { fillMinHeightSteps } = await loadFill();
  const { table, scroller, setHeight } = sizedTable({
    rows: 20,
    height: 240,
    count: 12,
  });
  const [first, second, ...others] = defined(table.tBodies[0]).rows;
  defined(first).hidden = true;
  defined(second).style.height = "60px";
  for (const row of others) {
    row.style.height = "30px";
  }
  // 実行
  runSteps(fillMinHeightSteps({ table, scroller }));
  setHeight(40);
  // 検証
  expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);
  const visibleBottom =
    scroller.getBoundingClientRect().top +
    scroller.clientTop +
    scroller.clientHeight;
  expect(
    Math.abs(defined(second).getBoundingClientRect().bottom - visibleBottom),
  ).toBeLessThanOrEqual(1);
});

// 本文が 1 行の表では、縦のスクロールを出さない高さを入れる（正常系）
test("test_fill_min_height_steps_when_single_row", async () => {
  // 準備
  addStyles();
  const { fillMinHeightSteps } = await loadFill();
  const { table, scroller } = sizedTable({ rows: 1, height: 40 });
  const before = scroller.scrollHeight - scroller.clientHeight;
  // 実行
  runSteps(fillMinHeightSteps({ table, scroller }));
  // 検証
  expect(before).toBeGreaterThan(0);
  expect(scroller.scrollHeight).toBeLessThanOrEqual(scroller.clientHeight);
});

// 収めない表には入れない（正常系）
test("test_fill_min_height_steps_when_not_filled", async () => {
  // 準備
  const { fillMinHeightSteps } = await loadFill();
  const { table, scroller } = sizedTable({ rows: 2, fill: false });
  // 実行
  runSteps(fillMinHeightSteps({ table, scroller }));
  // 検証
  expect(fillMin(scroller)).toBe("");
});

// 入れた値を取り除く（正常系）
test("test_clear_fill_min_height", async () => {
  // 準備
  const { clearFillMinHeight, fillMinHeightSteps } = await loadFill();
  const { host, table, scroller } = sizedTable({ rows: 2, height: 240 });
  runSteps(fillMinHeightSteps({ table, scroller }));
  const before = fillMin(scroller);
  host.removeAttribute("data-fill");
  // 実行
  clearFillMinHeight(scroller);
  // 検証
  expect(before).not.toBe("");
  expect(fillMin(scroller)).toBe("");
});

// 収めた表の縦の位置のみを先頭へ戻す（正常系）
test("test_reset_fill_scroll", async () => {
  // 準備
  addStyles();
  const { resetFillScroll } = await loadFill();
  const { scroller } = sizedTable({ rows: 20, height: 240, count: 12 });
  scroller.scrollTo(100, 200);
  scroller.style.scrollBehavior = "smooth";
  const before = [scroller.scrollTop, scroller.scrollLeft];
  // 実行
  resetFillScroll(scroller);
  // 検証
  expect(before).toEqual([200, 100]);
  expect([scroller.scrollTop, scroller.scrollLeft]).toEqual([0, 100]);
});

// 収めない表の位置を変えない（正常系）
test("test_reset_fill_scroll_when_not_filled", async () => {
  // 準備
  addStyles();
  const { resetFillScroll } = await loadFill();
  const { scroller } = sizedTable({ rows: 20, fill: false });
  scroller.style.height = "100px";
  scroller.scrollTop = 50;
  // 実行
  resetFillScroll(scroller);
  // 検証
  expect(scroller.scrollTop).toBe(50);
});
