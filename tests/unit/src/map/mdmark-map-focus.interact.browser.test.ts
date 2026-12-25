import { afterEach, beforeAll, expect, test } from "vitest";
import type * as MapFocusModule from "../../../../src/map/mdmark-map-focus.interact.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { elementOf } from "../../../checked.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { mapRange } from "../../helpers/map.ts";
import { renderDoc } from "../../helpers/render.ts";

/** map の図のフォーカスの記録と復元を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFocus = () =>
  loadSource(
    import.meta.glob<typeof MapFocusModule>(
      "../../../../src/map/mdmark-map-focus.interact.ts",
    ),
  );

/** map の部品のモジュールを読み込む */
const loadMap = () => import("../../../../src/map/index.ts");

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
  removeRoots();
  sessionStorage.clear();
  history.replaceState(null, "", location.pathname);
});

/** 構成図を描いて操作を付ける（`notes` は説明を持つノードの ID） */
const drawMap = async ({
  lines,
  notes = [],
  data = {},
}: {
  lines: string[];
  notes?: string[];
  data?: Record<string, unknown>;
}): Promise<HTMLElement> => {
  const { attachMap } = await loadMap();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({
      markdown: mapRange({
        mermaid: `flowchart LR\n${lines.map((line) => `  ${line}\n`).join("")}`,
        data: JSON.stringify({
          version: 1,
          notes: Object.fromEntries(
            notes.map((id) => [id, { text: `${id} の説明` }]),
          ),
          ...data,
        }),
      }),
    }).html,
  );
  detachers.push(attachMap({ root, config: resolveConfig({}) }));
  return root;
};

/** 図の中の要素 */
const find = ({
  root,
  selector,
}: {
  root: HTMLElement;
  selector: string;
}): HTMLElement | SVGElement => {
  const element = root.querySelector(selector);
  return element instanceof SVGElement
    ? element
    : elementOf({ value: element, type: HTMLElement });
};

/** セレクターの要素へフォーカスを移す */
const focusOn = (place: { root: HTMLElement; selector: string }): void => {
  const target = find(place);
  target.focus();
  expect(document.activeElement).toBe(target);
};

/** ノードの説明のボタン */
const infoOf = (id: string): string =>
  `[data-node="${id}"] button.mdmark-diagram-info`;
/** ノードを覆う押せる要素 */
const hitOf = (id: string): string =>
  `[data-node="${id}"] .mdmark-diagram-node-hit`;
/** 線のフォーカスを受ける要素 */
const wireOf = (id: string): string =>
  `.map-wire-hit[data-wire="${id}"] [tabindex]`;
/** グループの開閉のボタン */
const toggleOf = (id: string): string =>
  `.map-group[data-group="${id}"] .map-disclosure`;

const VIEWPORT = ".mdmark-diagram-viewport";

/** 線 3 本とグループ 2 つの構成図の行 */
const GROUPED = [
  "subgraph g1 [前]",
  "a",
  "end",
  "subgraph g2 [後]",
  "c",
  "end",
  "a --> b",
  "a --> b",
  "b --> c",
];

// ノード・線・グループ・図の枠・それ以外を見分けて記録する（正常系）
test("test_capture_map_focus", async () => {
  // 準備
  const { captureMapFocus } = await loadFocus();
  const root = await drawMap({
    lines: GROUPED,
    notes: ["b"],
    data: {
      walkthroughs: [{ title: "始め", text: "a から始める", nodes: ["a"] }],
    },
  });
  /** 描いた要素の ID の、文書の順の並び */
  const order = ({
    selector,
    name,
  }: {
    selector: string;
    name: "node" | "wire" | "group";
  }) =>
    [...root.querySelectorAll<HTMLElement | SVGElement>(selector)].map(
      (element) => element.dataset[name],
    );
  // 実行
  const records = [
    infoOf("b"),
    wireOf("a->b#2"),
    toggleOf("g1"),
    '[data-tool="fit"]',
    '[data-band="step"][data-dir="1"]',
  ].map((selector) => {
    focusOn({ root, selector });
    return captureMapFocus(root);
  });
  // 検証
  expect(records.map((record) => record?.place.kind)).toEqual([
    "node",
    "wire",
    "group",
    "diagram",
    "other",
  ]);
  expect(records.slice(0, 3).map((record) => record?.place)).toMatchObject([
    { id: "b" },
    { id: "a->b#2" },
    { id: "g1" },
  ]);
  expect(records.map((record) => record?.order)).toEqual([
    order({ selector: ".mdmark-diagram-node[data-node]", name: "node" }),
    order({ selector: ".map-wire-hit[data-wire]", name: "wire" }),
    order({ selector: ".map-group[data-group]", name: "group" }),
    [],
    [],
  ]);
});

// 同じノード、次、前の順に、同じ種類の要素かノードへ戻す（正常系）
test("test_restore_map_focus_when_node", async () => {
  // 準備
  const { captureMapFocus, restoreMapFocus } = await loadFocus();
  const lines = ["a --> b", "b --> c"];
  const before = await drawMap({ lines, notes: ["b"] });
  focusOn({ root: before, selector: infoOf("b") });
  const record = defined(captureMapFocus(before));
  const empty = await drawMap({ lines });
  for (const node of empty.querySelectorAll("[data-node]")) {
    node.remove();
  }
  const cases = [
    { root: await drawMap({ lines, notes: ["b"] }), expected: infoOf("b") },
    { root: await drawMap({ lines }), expected: hitOf("b") },
    {
      root: await drawMap({ lines: ["a --> c"], notes: ["c"] }),
      expected: infoOf("c"),
    },
    { root: await drawMap({ lines: ["a"] }), expected: hitOf("a") },
    { root: empty, expected: VIEWPORT },
  ];
  for (const { root, expected } of cases) {
    // 実行
    restoreMapFocus({ root, record });
    // 検証
    expect(document.activeElement).toBe(find({ root, selector: expected }));
  }
});

// 閉じたグループの中のノードは閉じたグループへ、入ったグループの外のノードは表示する枠へ移す（正常系）
test("test_restore_map_focus_when_hidden_node", async () => {
  // 準備
  const { captureMapFocus, restoreMapFocus } = await loadFocus();
  const lines = ["subgraph g1 [後]", "c", "end", "a --> c"];
  const before = await drawMap({ lines });
  focusOn({ root: before, selector: hitOf("c") });
  const record = defined(captureMapFocus(before));
  const closed = await drawMap({
    lines,
    data: { layout: { g1: { collapsed: true } } },
  });
  // 実行
  restoreMapFocus({
    root: closed,
    record,
    locate: () => ({ kind: "inside", group: "g1" }),
  });
  // 検証
  expect(document.activeElement).toBe(
    find({
      root: closed,
      selector: '.map-closed-group[data-group="g1"] .map-group-title',
    }),
  );
  // 準備
  const other = await drawMap({ lines: ["a --> b"] });
  // 実行
  restoreMapFocus({
    root: other,
    record,
    locate: () => ({ kind: "outside" }),
  });
  // 検証
  expect(document.activeElement).toBe(
    find({ root: other, selector: VIEWPORT }),
  );
});

// 線とグループを、同じもの、次、前の順に戻す（正常系）
test("test_restore_map_focus_when_wire_or_group", async () => {
  // 準備
  const { captureMapFocus, restoreMapFocus } = await loadFocus();
  const before = await drawMap({ lines: GROUPED });
  const records = [wireOf("b->c"), toggleOf("g1")].map((selector) => {
    focusOn({ root: before, selector });
    return defined(captureMapFocus(before));
  });
  const same = await drawMap({ lines: GROUPED });
  const removed = await drawMap({
    lines: ["subgraph g2 [後]", "c", "end", "a --> b", "a --> b"],
  });
  const plain = await drawMap({ lines: ["a"] });
  const cases = [
    { root: same, expected: [wireOf("b->c"), toggleOf("g1")] },
    { root: removed, expected: [wireOf("a->b#2"), toggleOf("g2")] },
    { root: plain, expected: [VIEWPORT, VIEWPORT] },
  ];
  for (const { root, expected } of cases) {
    // 実行
    const focused = records.map((record) => {
      restoreMapFocus({ root, record });
      return document.activeElement;
    });
    // 検証
    expect(focused).toEqual(
      expected.map((selector) => find({ root, selector })),
    );
  }
});
