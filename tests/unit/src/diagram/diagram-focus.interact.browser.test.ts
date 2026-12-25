import { afterEach, beforeAll, expect, test } from "vitest";
import type * as DiagramFocusModule from "../../../../src/diagram/diagram-focus.interact.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { elementOf } from "../../../checked.ts";
import { REPLY_KIND_TEXT } from "../../helpers/charts.ts";
import { STRENGTH_TEXT, wrapDirective } from "../../helpers/diagrams.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { renderDoc } from "../../helpers/render.ts";
import {
  addOutsideButton,
  removeOutsideButtons,
} from "../../helpers/unpressable-table.ts";

/** 図の中のフォーカスの記録と復元を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFocus = () =>
  loadSource(
    import.meta.glob<typeof DiagramFocusModule>(
      "../../../../src/diagram/diagram-focus.interact.ts",
    ),
  );

/** 図の枠の操作を読み込む */
const loadDiagrams = () =>
  import("../../../../src/diagram/diagram.interact.ts");

/** 設定を読み込む */
const loadConfig = () => import("../../../../src/config.ts");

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

/** 図の部品を描き、図の枠の操作を付ける */
const drawDiagram = async ({
  directive,
  json,
}: {
  directive: string;
  json: string;
}): Promise<HTMLElement> => {
  const { attachDiagrams } = await loadDiagrams();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: wrapDirective({ directive, json }) }).html,
  );
  detachers.push(
    attachDiagrams({
      root,
      placement: resolveConfig({}).tooltips.diagramPlacement,
    }),
  );
  return root;
};

/** 系列の数と点の数を指定した折れ線グラフ */
const drawLines = ({
  series,
  points,
}: {
  series: number;
  points: number;
}): Promise<HTMLElement> =>
  drawDiagram({
    directive: "chart",
    json: JSON.stringify({
      title: "返信までの時間",
      scope: "10 月の第 2 週",
      updated: "2026-10-17",
      x: { label: "曜日", ticks: ["月", "火", "水"].slice(0, points) },
      y: { label: "分", min: 0, max: 60, step: 15 },
      series: Array.from({ length: series }, (...[, index]) => ({
        name: `系列 ${String(index + 1)}`,
        points: [12, 9, 14].slice(0, points).map((point) => point + index * 10),
      })),
    }),
  });

/** 系列のグラフの項目 */
const itemsIn = ({
  root,
  series,
}: {
  root: HTMLElement;
  series: number;
}): SVGElement[] => [
  ...root.querySelectorAll<SVGElement>(
    `figure g[data-series="${String(series)}"] [data-tip-owner^="item:"]`,
  ),
];

/** フォーカスを持つ項目の、系列の番号と順番 */
const focusedItem = (root: HTMLElement): [number, number] | undefined => {
  for (const series of [1, 2, 3]) {
    for (const [index, item] of itemsIn({ root, series }).entries()) {
      if (item === document.activeElement) {
        return [series, index];
      }
    }
  }
  return undefined;
};

/** 図の中の要素 */
const find = ({
  root,
  selector,
}: {
  root: HTMLElement;
  selector: string;
}): HTMLElement =>
  elementOf({ value: root.querySelector(selector), type: HTMLElement });

/** セレクターの要素へフォーカスを移す */
const focusOn = (place: { root: HTMLElement; selector: string }): void => {
  const target = find(place);
  target.focus();
  expect(document.activeElement).toBe(target);
};

const VIEWPORT = ".mdmark-diagram-viewport";
const RESIZE = ".mdmark-diagram-resize";

// グラフの項目を、系列の番号と項目の順番で記録する（正常系）
test("test_capture_diagram_focus_when_item", async () => {
  // 準備
  const { captureDiagramFocus } = await loadFocus();
  const line = await drawLines({ series: 2, points: 3 });
  const pie = await drawDiagram({ directive: "chart", json: REPLY_KIND_TEXT });
  // 実行
  const records = [line, pie].map((root) => {
    defined(itemsIn({ root, series: 2 }).at(-1)).focus();
    return captureDiagramFocus(root);
  });
  // 検証
  expect(records).toEqual([
    { kind: "item", series: 2, item: 2 },
    { kind: "item", series: 2, item: 0 },
  ]);
});

// 図の枠とスライダーの要素を、描き直した後に探せるセレクターで記録する（正常系）
test("test_capture_diagram_focus_when_control", async () => {
  // 準備
  const { captureDiagramFocus } = await loadFocus();
  const root = await drawDiagram({ directive: "param", json: STRENGTH_TEXT });
  /** 記録したセレクターが指す、図の中の要素 */
  const captured = (): Element | null | undefined => {
    const record = captureDiagramFocus(root);
    return record?.kind === "control"
      ? root.querySelector(record.selector)
      : undefined;
  };
  const selectors = [
    'input[type="range"]',
    ".mdmark-param-copy",
    RESIZE,
    '[data-tool="fit"]',
    VIEWPORT,
  ];
  // 実行・検証
  for (const selector of selectors) {
    focusOn({ root, selector });
    expect(captured()).toBe(find({ root, selector }));
  }
  // 実行・検証: 全画面のモーダルの閉じるボタン
  const fullscreen = find({ root, selector: '[data-tool="fullscreen"]' });
  fullscreen.click();
  find({ root, selector: 'dialog [data-tool="more"]' }).click();
  focusOn({ root, selector: 'dialog [data-tool="close"]' });
  expect(captured()).toBe(fullscreen);
  // 実行・検証: 要素の外
  elementOf({
    value: root.querySelector("dialog"),
    type: HTMLDialogElement,
  }).close();
  addOutsideButton({ root, place: "after" }).focus();
  expect(captureDiagramFocus(root)).toBeUndefined();
});

// 同じ項目、系列の最後の項目、後の系列、前の系列、表示する枠の順に戻す（正常系）
test("test_restore_diagram_focus_when_item", async () => {
  // 準備
  const { captureDiagramFocus, restoreDiagramFocus } = await loadFocus();
  const before = await drawLines({ series: 3, points: 3 });
  defined(itemsIn({ root: before, series: 2 })[2]).focus();
  const record = defined(captureDiagramFocus(before));
  /** 描き直した図で、指定した系列の項目を取り除く */
  const withoutItems = async (...removed: number[]): Promise<HTMLElement> => {
    const root = await drawLines({ series: 3, points: 3 });
    for (const series of removed) {
      for (const item of itemsIn({ root, series })) {
        item.remove();
      }
    }
    return root;
  };
  const cases = [
    { root: await drawLines({ series: 3, points: 3 }), expected: [2, 2] },
    { root: await drawLines({ series: 3, points: 2 }), expected: [2, 1] },
    { root: await withoutItems(2), expected: [3, 2] },
    { root: await drawLines({ series: 1, points: 3 }), expected: [1, 2] },
  ];
  for (const { root, expected } of cases) {
    // 実行
    restoreDiagramFocus({ root, record });
    // 検証
    expect(focusedItem(root)).toEqual(expected);
  }
  // 実行
  const empty = await withoutItems(1, 2, 3);
  restoreDiagramFocus({ root: empty, record });
  // 検証
  expect(document.activeElement).toBe(
    find({ root: empty, selector: VIEWPORT }),
  );
});

// 同じ役割の要素へ戻し、隠れたボタンはパネルを開くボタンへ移す（正常系）
test("test_restore_diagram_focus_when_control", async () => {
  // 準備
  const { captureDiagramFocus, restoreDiagramFocus } = await loadFocus();
  const more = '[data-tool="more"]';
  const cases = [
    { selector: RESIZE, expected: RESIZE },
    { selector: '[data-tool="fit"]', expected: '[data-tool="fit"]' },
    { selector: '[data-tool="in"]', expected: more },
    { selector: '[data-tool="fullscreen"]', expected: more },
  ];
  for (const { selector, expected } of cases) {
    const before = await drawLines({ series: 1, points: 3 });
    if (expected === more) {
      find({ root: before, selector: more }).click();
    }
    focusOn({ root: before, selector });
    const record = defined(captureDiagramFocus(before));
    before.remove();
    const root = await drawLines({ series: 1, points: 3 });
    // 実行
    restoreDiagramFocus({ root, record });
    // 検証
    expect(document.activeElement).toBe(find({ root, selector: expected }));
  }
  // 準備: リサイズハンドルを持たない図
  const root = await drawLines({ series: 1, points: 3 });
  focusOn({ root, selector: RESIZE });
  const record = defined(captureDiagramFocus(root));
  find({ root, selector: RESIZE }).remove();
  // 実行
  restoreDiagramFocus({ root, record });
  // 検証
  expect(document.activeElement).toBe(find({ root, selector: VIEWPORT }));
});
