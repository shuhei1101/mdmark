import { afterEach, expect, test } from "vitest";
import type * as TableFillModule from "../../../../src/table/table-fill.interact.ts";
import { addStyles } from "../../helpers/dom.ts";
import {
  createFilledTable,
  filledRows,
  removeFilledTables,
  wideColumns,
} from "../../helpers/filled-table.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 要素の高さに収めた表の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFill = () =>
  loadSource(
    import.meta.glob<typeof TableFillModule>(
      "../../../../src/table/table-fill.interact.ts",
    ),
  );

/** 指定した行の数の 2 列の表を包む要素 */
const scrollerOf = ({
  rows,
  ...options
}: {
  rows: number;
  height?: number;
  fill?: boolean;
}): HTMLElement => {
  const columns = wideColumns({ count: 2 });
  return createFilledTable({
    columns,
    rows: filledRows({ count: rows, columns }),
    ...options,
  }).scroller;
};

afterEach(removeFilledTables);

// 縦のスクロールバーがある場合のみ、その幅を返却する（正常系）
test("test_fill_scrollbar_width", async () => {
  // 準備
  addStyles();
  const { fillScrollbarWidth } = await loadFill();
  // 実行
  const widths = [20, 2].map((rows) =>
    fillScrollbarWidth(scrollerOf({ rows, height: 240 })),
  );
  // 検証
  expect(widths).toEqual([15, 0]);
});

// 収めない表は 0 にする（正常系）
test("test_fill_scrollbar_width_when_not_filled", async () => {
  // 準備
  addStyles();
  const { fillScrollbarWidth } = await loadFill();
  const scroller = scrollerOf({ rows: 20, fill: false });
  scroller.style.height = "100px";
  // 実行
  const width = fillScrollbarWidth(scroller);
  // 検証
  expect(scroller.offsetWidth - scroller.clientWidth).toBeGreaterThanOrEqual(
    15,
  );
  expect(width).toBe(0);
});
