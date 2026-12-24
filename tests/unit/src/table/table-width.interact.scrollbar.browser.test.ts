import { afterEach, expect, test } from "vitest";
import { runLayoutSteps } from "../../../../src/shared/layout-steps.logic.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { attachAutoColumnWidths } from "../../../../src/table/table-width.interact.ts";
import { addStyles } from "../../helpers/dom.ts";
import {
  createFilledTable,
  filledRows,
  removeFilledTables,
  wideColumns,
} from "../../helpers/filled-table.ts";
import { countLayouts } from "../../helpers/layout-steps.ts";
import { nextFrames } from "../../helpers/long-table.ts";

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeFilledTables();
});

/** 全角 40 文字の列と全角 120 文字の列を持つ 20 行の表に、列の幅を決める処理を付ける */
const attachText = ({
  height,
  fill,
  isFixed = () => false,
}: {
  height?: number;
  fill?: boolean;
  isFixed?: () => boolean;
}) => {
  addStyles();
  const columns = wideColumns({ count: 2, min: 4 });
  const parts = createFilledTable({
    columns,
    rows: filledRows({
      count: 20,
      columns,
      text: ({ column }) => "あ".repeat(column === "c0" ? 40 : 120),
    }),
    ...(height === undefined ? {} : { height }),
    ...(fill === undefined ? {} : { fill }),
  });
  const { wrapper, table, scroller } = parts;
  const headCells = [...defined(table.tHead?.rows[0]).cells];
  const [attached] = runLayoutSteps([
    attachAutoColumnWidths({
      table,
      options: {
        wrapper,
        scroller,
        headCells,
        longColumnMin: 10,
        columnMaxRatio: 100,
        menuSpaceFixed: isFixed,
      },
    }),
  ]);
  detachers.push(defined(attached).detach);
  const widths = (): number[] => headCells.map((head) => head.offsetWidth);
  const bar = (): number => scroller.offsetWidth - scroller.clientWidth;
  return { ...parts, headCells, widths, bar };
};

// 収めた表の列の幅を、縦のスクロールバーを除いた幅に収める（正常系）
test("test_attach_auto_column_widths_when_filled", () => {
  // 実行
  const { scroller, bar } = attachText({ height: 240 });
  // 検証
  expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
  expect(bar()).toBeGreaterThanOrEqual(15);
  expect(scroller.scrollWidth).toBe(scroller.clientWidth);
});

// 要素の高さの変化でスクロールバーの有無が変わると、列の幅を決め直す（正常系）
test("test_attach_auto_column_widths_when_filled_height_changed", async () => {
  // 準備
  const plain = attachText({ fill: false });
  const filled = attachText({ height: 240 });
  await nextFrames();
  const before = filled.widths();
  // 実行・検証: 高くする
  filled.setHeight(4000);
  await nextFrames();
  expect(filled.scroller.scrollHeight).toBe(filled.scroller.clientHeight);
  expect(filled.widths()).toEqual(plain.widths());
  expect(filled.widths()).not.toEqual(before);
  // 実行・検証: 戻す
  filled.setHeight(240);
  await nextFrames();
  expect(filled.widths()).toEqual(before);
});

// スクロールバーの無い幅で行が収まる境目では、スクロールバーを出さない幅に決めて往復しない（正常系）
test("test_attach_auto_column_widths_when_filled_at_boundary", async () => {
  // 準備
  const plain = attachText({ fill: false });
  const boundary = plain.host.getBoundingClientRect().height;
  for (const from of [4000, 240]) {
    const filled = attachText({ height: from });
    await nextFrames();
    // 実行
    filled.setHeight(boundary);
    await nextFrames();
    const recorded: number[][] = [];
    for (let frame = 0; frame < 5; frame += 1) {
      recorded.push(filled.widths());
      await nextFrames(1);
    }
    // 検証
    expect(filled.scroller.scrollHeight).toBe(filled.scroller.clientHeight);
    expect(recorded).toEqual(Array.from({ length: 5 }, plain.widths));
  }
});

// つまみのドラッグ中は、行の高さが変わってもほかの列の幅を変えない（正常系）
test("test_attach_auto_column_widths_when_filled_resized", async () => {
  // 準備
  let fixed = false;
  const { headCells, table } = attachText({
    height: 240,
    isFixed: () => fixed,
  });
  await nextFrames();
  const [first, second] = headCells;
  const autoWidth = () =>
    defined(second).style.getPropertyValue("--mdmark-auto-width");
  const before = { width: autoWidth(), height: table.offsetHeight };
  // 実行
  fixed = true;
  defined(first).classList.add("is-resized");
  defined(first).style.width = "80px";
  await nextFrames();
  // 検証
  expect(table.offsetHeight).not.toBe(before.height);
  expect(autoWidth()).toBe(before.width);
});

// 多数の収めた表の高さが同時に変わっても、レイアウトの計算の回数を同じにする（正常系）
test("test_attach_auto_column_widths_when_many_filled", async () => {
  /** 指定した数の表に付け、全ての高さを変えた間に増えたレイアウトの計算の回数を返却する */
  const growMany = async (count: number): Promise<number> => {
    const tables = Array.from({ length: count }, () =>
      attachText({ height: 240 }),
    );
    await nextFrames();
    const { layouts } = await countLayouts(async () => {
      for (const { setHeight } of tables) {
        setHeight(4000);
      }
      await nextFrames();
    });
    for (const detach of detachers.splice(0)) {
      detach();
    }
    removeFilledTables();
    return layouts;
  };
  // 実行
  const two = await growMany(2);
  const six = await growMany(6);
  // 検証
  expect(six).toBe(two);
});
