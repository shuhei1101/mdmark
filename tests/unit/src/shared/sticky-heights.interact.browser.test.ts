import { afterEach, expect, test } from "vitest";
import { runLayoutSteps } from "../../../../src/shared/layout-steps.logic.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type * as StickyHeightsModule from "../../../../src/shared/sticky-heights.interact.ts";
import { attachStickyRows } from "../../../../src/table/table-sticky.interact.ts";
import { itemsOf } from "../../../checked.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { nextFrames } from "../../helpers/long-table.ts";

/** 留めた行の高さの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadStickyHeights = () =>
  loadSource(
    import.meta.glob<typeof StickyHeightsModule>(
      "../../../../src/shared/sticky-heights.interact.ts",
    ),
  );

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
});

/** 指定した高さの行の HTML */
const rowsHtml = (heights: number[]): string =>
  heights
    .map(
      (height) =>
        `<tr style="height: ${String(height)}px"><td style="padding: 0"></td></tr>`,
    )
    .join("");

/** 見出し行・集計の行の高さを指定し、本文に `body` を入れた表の HTML（集計の行の高さを省くと `tfoot` を持たない） */
const tableHtml = ({
  head,
  foot,
  body = "本文",
}: {
  head: number[];
  foot?: number[];
  body?: string;
}): string =>
  [
    `<table><thead>${rowsHtml(head)}</thead>`,
    `<tbody><tr><td>${body}</td></tr></tbody>`,
    foot === undefined ? "" : `<tfoot>${rowsHtml(foot)}</tfoot>`,
    "</table>",
  ].join("");

/** 要素の中の全ての表 */
const tablesOf = (root: HTMLElement): HTMLTableElement[] => [
  ...root.querySelectorAll("table"),
];

/** 表に入れた見出し行と集計の行の高さ */
const heightsOf = (table: HTMLTableElement): string[] =>
  ["--mdmark-table-head-height", "--mdmark-table-foot-height"].map((name) =>
    table.style.getPropertyValue(name),
  );

/** 要素の高さを px の文字にする */
const heightPx = (element: Element | null): string =>
  `${String(defined(element).getBoundingClientRect().height)}px`;

// 外側と内側の表の高い方の高さを入れる（正常系）
test("test_sticky_height_steps_when_nested", async () => {
  // 準備
  const { stickyHeightSteps } = await loadStickyHeights();
  const root = createRootFromHtml(
    tableHtml({ head: [40], foot: [30], body: tableHtml({ head: [60] }) }),
  );
  const [outer, inner] = itemsOf({ list: tablesOf(root), count: 2 });
  // 実行
  runLayoutSteps([outer, inner].map(stickyHeightSteps));
  // 検証
  expect(heightsOf(outer)).toEqual(["40px", "30px"]);
  expect(heightsOf(inner)).toEqual(["60px", "30px"]);
});

// 全ての行の高さの合計を入れる（正常系）
test("test_sticky_height_steps_when_multi_rows", async () => {
  // 準備
  const { stickyHeightSteps } = await loadStickyHeights();
  const root = createRootFromHtml(
    tableHtml({ head: [20, 30], foot: [20, 25, 30] }),
  );
  const [table] = itemsOf({ list: tablesOf(root), count: 1 });
  // 実行
  runLayoutSteps([stickyHeightSteps(table)]);
  // 検証
  expect(heightsOf(table)).toEqual([
    heightPx(table.tHead),
    heightPx(table.tFoot),
  ]);
});

// 表示した直後の高さに合わせる（正常系）
test("test_update_sticky_heights_when_just_shown", async () => {
  // 準備
  const { updateStickyHeights } = await loadStickyHeights();
  const root = createRootFromHtml(
    tableHtml({ head: [40], body: "<span>本文</span>" }),
  );
  const [table] = itemsOf({ list: tablesOf(root), count: 1 });
  root.style.display = "none";
  detachers.push(attachStickyRows(root));
  await nextFrames();
  // 実行
  root.style.display = "";
  const before = heightsOf(table)[0];
  updateStickyHeights(defined(root.querySelector("span")));
  // 検証
  expect(before).toBe("0px");
  expect(heightsOf(table)[0]).toBe(heightPx(table.tHead));
  expect(heightsOf(table)[0]).toBe("40px");
});

// 表の外の要素では何もしない（正常系）
test("test_update_sticky_heights_when_outside", async () => {
  // 準備
  const { updateStickyHeights } = await loadStickyHeights();
  const root = createRootFromHtml(`${tableHtml({ head: [40] })}<p>段落</p>`);
  const [table] = itemsOf({ list: tablesOf(root), count: 1 });
  // 実行
  updateStickyHeights(defined(root.querySelector("p")));
  // 検証
  expect(heightsOf(table)).toEqual(["", ""]);
});

// 入れた値を取り除く（正常系）
test("test_clear_sticky_heights", async () => {
  // 準備
  const { clearStickyHeights, stickyHeightSteps } = await loadStickyHeights();
  const root = createRootFromHtml(tableHtml({ head: [40], foot: [30] }));
  const [table] = itemsOf({ list: tablesOf(root), count: 1 });
  runLayoutSteps([stickyHeightSteps(table)]);
  // 実行
  clearStickyHeights(table);
  // 検証
  expect(heightsOf(table)).toEqual(["", ""]);
});
