import { expect, test } from "vitest";
import type {
  FlowchartRules,
  MapOverride,
  MapView,
} from "../../../../src/map/layout.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { FLOW } from "../../helpers/map.ts";

/** 自動配置を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLayout = () => import("../../../../src/map/layout.ts");
const loadFlowchart = () => import("../../../../src/map/flowchart.ts");

type Rect = { x: number; y: number; w: number; h: number };

/** 辺が接するだけは重ならない扱いで、2 つの矩形が重なるか */
const overlaps = ({ a, b }: { a: Rect; b: Rect }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 点が矩形の内側（辺を除く）にあるか */
const strictlyInside = ({ x, y, r }: { x: number; y: number; r: Rect }) =>
  x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

/** 線分が矩形の内側を通るか（縦横の線分だけを扱う。線分の中点を細かく確かめる） */
const segmentCrosses = ({
  a,
  b,
  r,
}: {
  a: [number, number];
  b: [number, number];
  r: Rect;
}) => {
  for (let step = 0; step <= 20; step += 1) {
    const x = a[0] + ((b[0] - a[0]) * step) / 20;
    const y = a[1] + ((b[1] - a[1]) * step) / 20;
    if (strictlyInside({ x, y, r })) return true;
  }
  return false;
};

/** 構成図を読んで配置する */
const laid = async ({
  view = {},
  overrides = {},
  setup: { nodeFit = "height", source = FLOW, measureText } = {},
}: {
  view?: Partial<MapView>;
  overrides?: Record<string, MapOverride>;
  setup?: {
    nodeFit?: "height" | "width";
    source?: string;
    measureText?: (text: string) => number;
  };
}) => {
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { parseFlowchart } = await loadFlowchart();
  return layoutMap({
    chart: parseFlowchart(source),
    view: { collapsed: [], ...view },
    options: {
      overrides,
      nodeFit,
      measureText: measureText ?? estimateTextWidth,
    },
  });
};

// 重なりと横切りが無い（正常系）
test("test_layout_map", async () => {
  // 準備・実行
  const layout = await laid({});
  // 検証
  const items = [...layout.nodes, ...layout.groups];
  for (const [i, a] of items.entries()) {
    for (const b of items.slice(i + 1)) {
      const nested = a.ancestors.includes(b.id) || b.ancestors.includes(a.id);
      if (!nested) expect(overlaps({ a, b }), `${a.id} と ${b.id}`).toBe(false);
    }
  }
  for (const wire of layout.wires) {
    const ends = new Set([wire.from, wire.to]);
    const allowed = new Set([
      ...ends,
      ...layout.nodes
        .filter((node) => ends.has(node.id))
        .flatMap((node) => node.ancestors),
      ...layout.groups
        .filter((group) => ends.has(group.id))
        .flatMap((group) => [group.id, ...group.ancestors]),
    ]);
    for (const rect of items.filter((item) => !allowed.has(item.id))) {
      for (const [k, point] of wire.points.slice(1).entries()) {
        const previous: [number, number] = defined(wire.points[k]);
        expect(
          segmentCrosses({ a: previous, b: point, r: rect }),
          `${wire.id} が ${rect.id} を横切る`,
        ).toBe(false);
      }
    }
  }
});

// 中へ入る（正常系）
test("test_layout_map_when_entered", async () => {
  // 準備・実行
  const layout = await laid({ view: { entered: "read" } });
  // 検証
  const read = defined(layout.groups.find((group) => group.id === "read"));
  for (const node of layout.nodes) {
    if (node.ancestors.includes("read")) {
      expect(node.faded).toBe(false);
      expect(node.x >= read.x && node.x + node.w <= read.x + read.w).toBe(true);
    } else {
      expect(node.faded, node.id).toBe(true);
    }
  }
});

// 閉じる（正常系）
test("test_layout_map_when_collapsed", async () => {
  // 準備・実行
  const layout = await laid({ view: { collapsed: ["store"] } });
  // 検証
  expect(layout.groups.find((group) => group.id === "store")?.collapsed).toBe(
    true,
  );
  expect(
    layout.nodes.some((node) => node.id === "index" || node.id === "doc"),
  ).toBe(false);
  const toStore = layout.wires.filter(
    (wire) => wire.from === "store" || wire.to === "store",
  );
  const pairs = toStore.map((wire) => `${wire.from}-${wire.to}`);
  expect(new Set(pairs).size).toBe(pairs.length);
  expect(toStore.every((wire) => (wire.merged?.length ?? 0) >= 1)).toBe(true);
});

// 上書き（正常系）
test("test_layout_map_when_overrides", async () => {
  // 準備・実行
  const layout = await laid({
    view: {},
    overrides: {
      mermaid: { align: "marker" },
      data: { order: -1 },
      frame: { pos: { x: 0, y: 0 } },
    },
  });
  // 検証
  const byId = new Map(layout.nodes.map((node) => [node.id, node]));
  const lib = defined(layout.groups.find((group) => group.id === "lib"));
  expect(byId.get("frame")?.x).toBe(lib.x + 24);
  expect(byId.get("frame")?.y).toBe(lib.y + 60);
  const marker = defined(byId.get("marker"));
  const mermaid = defined(byId.get("mermaid"));
  // 同じ段のノードは段の中で中心を揃えるので、どちらかの軸の中心が一致する
  const centerX = (rect: Rect) => rect.x + rect.w / 2;
  const centerY = (rect: Rect) => rect.y + rect.h / 2;
  expect(
    centerX(mermaid) === centerX(marker) ||
      centerY(mermaid) === centerY(marker),
  ).toBe(true);
});

// 測った大きさ（正常系）
test("test_layout_map_when_measured_size", async () => {
  // 準備・実行
  const layout = await laid({
    view: {},
    overrides: { mount: { size: { w: 300, h: 90 } } },
  });
  // 検証
  expect(layout.nodes.find((node) => node.id === "mount")).toMatchObject({
    w: 300,
    h: 90,
  });
});

// node_fit が width（正常系）
test("test_layout_map_when_node_fit_width", async () => {
  // 準備
  const long = "あ".repeat(30);
  // 実行
  const layout = await laid({
    view: {},
    overrides: {},
    setup: { nodeFit: "width", source: `flowchart LR\n  A["${long}"] --> B\n` },
  });
  // 検証
  const node = defined(layout.nodes.find((item) => item.id === "A"));
  expect(node.w).toBeGreaterThan(220);
  expect(node.w).toBeLessThanOrEqual(360);
});

// 矩形を避ける（正常系）
test("test_route_wires", async () => {
  // 準備・実行
  const layout = await laid({
    view: {},
    overrides: { B: { align: "A" }, C: { align: "A" } },
    setup: {
      nodeFit: "height",
      source: "flowchart LR\n  A --> B --> C\n  A --> C\n",
    },
  });
  // 検証
  const b = defined(layout.nodes.find((node) => node.id === "B"));
  const wire = layout.wires.find(
    (item) => item.from === "A" && item.to === "C",
  );
  for (const [k, point] of (wire?.points ?? []).slice(1).entries()) {
    expect(
      segmentCrosses({
        a: defined(wire?.points[k]),
        b: point,
        r: b,
      }),
    ).toBe(false);
  }
});

// 祖先の枠の出入り（正常系）
test("test_route_wires_when_nested", async () => {
  // 準備・実行
  const layout = await laid({
    view: {},
    overrides: {},
    setup: {
      nodeFit: "height",
      source:
        "flowchart LR\n  subgraph g [g]\n    A\n  end\n  subgraph h [h]\n    B\n  end\n  A --> B\n",
    },
  });
  // 検証
  const wire = layout.wires[0];
  for (const id of ["g", "h"]) {
    const group = defined(layout.groups.find((item) => item.id === id));
    let crossings = 0;
    for (const [k, point] of (wire?.points ?? []).slice(1).entries()) {
      const previous: [number, number] = defined(wire?.points[k]);
      const a = strictlyInside({ x: previous[0], y: previous[1], r: group });
      const b = strictlyInside({ x: point[0], y: point[1], r: group });
      if (a !== b) crossings += 1;
    }
    expect(crossings, id).toBe(1);
  }
});

// 寄せる（正常系）
test("test_layout_map_when_justify", async () => {
  // 準備
  const source =
    "flowchart TB\n  subgraph g [g]\n    A --> B\n    A --> C\n    A --> D\n  end\n";
  // 実行
  const start = await laid({
    view: {},
    overrides: { A: { justify: "start" } },
    setup: { nodeFit: "height", source },
  });
  const end = await laid({
    view: {},
    overrides: { A: { justify: "end" } },
    setup: { nodeFit: "height", source },
  });
  // 検証（グループの中身の左右の端はグループの内側の余白 24px の内側）
  const left = defined(start.groups.find((item) => item.id === "g"));
  const a1 = defined(start.nodes.find((item) => item.id === "A"));
  expect(a1.x).toBe(left.x + 24);
  const right = defined(end.groups.find((item) => item.id === "g"));
  const a2 = defined(end.nodes.find((item) => item.id === "A"));
  expect(a2.x + a2.w).toBe(right.x + right.w - 24);
});

// 端の辺（正常系）
test("test_route_wires_when_ends", async () => {
  // 準備・実行
  const layout = await laid({
    view: {},
    overrides: { "A->B": { ends: { from: "bottom", to: "top" } } },
    setup: { nodeFit: "height", source: "flowchart LR\n  A --> B\n" },
  });
  // 検証
  const a = defined(layout.nodes.find((node) => node.id === "A"));
  const b = defined(layout.nodes.find((node) => node.id === "B"));
  const points = layout.wires[0]?.points ?? [];
  const first: [number, number] = defined(points[0]);
  const second: [number, number] = defined(points[1]);
  const beforeLast = defined(points.at(-2));
  const last = defined(points.at(-1));
  expect(first).toEqual([a.x + a.w / 2, a.y + a.h]);
  expect(last).toEqual([b.x + b.w / 2, b.y]);
  expect(second[0]).toBe(first[0]);
  expect(beforeLast[0]).toBe(last[0]);
});

// 経由点（正常系）
test("test_route_wires_when_via", async () => {
  // 準備・実行（図の全体の中身の左上は図の外の余白 24px の内側）
  const layout = await laid({
    view: {},
    overrides: { "A->B": { via: [{ x: 240, y: 300 }] } },
    setup: { nodeFit: "height", source: "flowchart LR\n  A --> B\n" },
  });
  // 検証
  const points = layout.wires[0]?.points ?? [];
  expect(points).toContainEqual([264, 324]);
  for (const node of layout.nodes) {
    for (const [k, point] of points.slice(1).entries()) {
      const previous: [number, number] = defined(points[k]);
      const ends = node.id === "A" || node.id === "B";
      if (!ends)
        expect(segmentCrosses({ a: previous, b: point, r: node })).toBe(false);
    }
  }
});

// 右の余白を加えた幅で 1 行に収まる名前（正常系）
test("test_layout_map_when_name_fits_with_right_padding", async () => {
  // 準備
  const { leafHeight } = await loadLayout();
  // 実行
  const layout = await laid({
    view: {},
    overrides: {},
    setup: { source: "flowchart LR\n  A[データベース層]\n" },
  });
  // 検証
  const node = layout.nodes.find((item) => item.id === "A");
  expect(node?.w).toBe(132);
  expect(node?.h).toBe(leafHeight(1));
  expect(node?.lines).toHaveLength(1);
});

// 右の余白を除いた幅で折り返す名前（正常系）
test("test_layout_map_when_name_wraps_with_right_padding", async () => {
  // 準備
  const { leafHeight } = await loadLayout();
  const name = "あ".repeat(14);
  // 実行
  const layout = await laid({
    view: {},
    overrides: {},
    setup: { nodeFit: "height", source: `flowchart LR\n  A[${name}]\n` },
  });
  // 検証
  const node = layout.nodes.find((item) => item.id === "A");
  expect(node?.w).toBe(220);
  expect(node?.lines).toHaveLength(2);
  expect(node?.h).toBe(leafHeight(2));
});

// 幅を指定したノードの折り返し（正常系）
test("test_layout_map_when_width_with_right_padding", async () => {
  // 準備
  const { leafHeight } = await loadLayout();
  const name = "あ".repeat(13);
  // 実行
  const layout = await laid({
    view: {},
    overrides: { A: { width: 200 } },
    setup: { source: `flowchart LR\n  A[${name}]\n` },
  });
  // 検証
  const node = layout.nodes.find((item) => item.id === "A");
  expect(node?.w).toBe(200);
  expect(node?.lines).toHaveLength(2);
  expect(node?.h).toBe(leafHeight(2));
});

// 行の数の高さ（正常系）
test("test_leaf_height", async () => {
  // 準備
  const { leafHeight } = await loadLayout();
  // 実行
  const heights = [leafHeight(1), leafHeight(2)];
  // 検証
  expect(heights).toEqual([62, 80]);
});

/** 1 文字を決まった幅と測る関数 */
const perChar = (width: number) => (text: string) =>
  Array.from(text).length * width;

// 測った名前の幅で大きさを決める（正常系）
test("test_layout_map_when_measured_text_width", async () => {
  // 準備
  const { leafHeight } = await loadLayout();
  // 実行
  const layout = await laid({
    view: {},
    overrides: {},
    setup: {
      source: "flowchart LR\n  A[Markdown]\n",
      measureText: perChar(12),
    },
  });
  // 検証
  const node = layout.nodes.find((item) => item.id === "A");
  expect(node?.w).toBe(137);
  expect(node?.lines).toHaveLength(1);
  expect(node?.h).toBe(leafHeight(1));
});

// 測った幅で折り返す（正常系）
test("test_layout_map_when_measured_text_wraps", async () => {
  // 準備
  const { leafHeight } = await loadLayout();
  const name = "a".repeat(20);
  // 実行
  const layout = await laid({
    view: {},
    overrides: {},
    setup: {
      nodeFit: "height",
      source: `flowchart LR\n  A[${name}]\n`,
      measureText: perChar(12),
    },
  });
  // 検証
  const node = layout.nodes.find((item) => item.id === "A");
  expect(node?.w).toBe(220);
  expect(node?.lines).toEqual(["a".repeat(14), "a".repeat(6)]);
  expect(node?.h).toBe(leafHeight(2));
});

// pill の左の余白（正常系）
test("test_layout_map_when_pill_padding", async () => {
  // 準備・実行
  const layout = await laid({
    view: {},
    overrides: { A: { padLeft: 16 } },
    setup: { source: "flowchart LR\n  A[利用側のページ]\n" },
  });
  // 検証
  const node = layout.nodes.find((item) => item.id === "A");
  expect(node?.w).toBe(138);
  expect(node?.lines).toHaveLength(1);
});

// 測った幅で折り返す（正常系）
test("test_split_lines_when_measure", async () => {
  // 準備
  const { splitLines } = await loadLayout();
  // 実行
  const lines = splitLines({ text: "abcdef", width: 30, measure: perChar(10) });
  // 検証
  expect(lines).toEqual(["abc", "def"]);
});

// 全角と半角の見積もり（正常系）
test("test_estimate_text_width", async () => {
  // 準備
  const { estimateTextWidth } = await loadLayout();
  // 実行
  const width = estimateTextWidth("文書の Markdown");
  // 検証
  expect(width).toBeCloseTo(109.2, 5);
});

// 閉じたグループのノードの数（正常系）
test("test_layout_map_when_collapsed_count", async () => {
  // 準備・実行
  const layout = await laid({ view: { collapsed: ["read", "lib"] } });
  // 検証
  const lib = layout.groups.find((group) => group.id === "lib");
  expect(lib?.collapsed).toBe(true);
  expect(lib?.count).toBe(7);
  for (const group of layout.groups.filter((item) => !item.collapsed))
    expect(group.count).toBeUndefined();
});

// ノードの上に空ける高さ（正常系）
test("test_layout_map_when_above", async () => {
  // 準備
  const plain = await laid({});
  // 実行
  const layout = await laid({ view: {}, overrides: { mount: { above: 40 } } });
  // 検証
  const before = defined(plain.nodes.find((node) => node.id === "mount"));
  const node = defined(layout.nodes.find((item) => item.id === "mount"));
  expect(node.h).toBe(before.h);
  for (const other of layout.nodes) {
    if (other.id === "mount") continue;
    expect(
      overlaps({ a: { ...node, y: node.y - 40, h: node.h + 40 }, b: other }),
    ).toBe(false);
  }
});

// 段を決める処理で使わない線（正常系）
test("test_layout_map_when_rankless", async () => {
  // 準備
  const source = "flowchart LR\n  a[a]\n  b[b]\n  a --- b\n";
  // 実行
  const layout = await laid({
    view: {},
    overrides: {
      "a->b": { rankless: true },
      a: { order: 0 },
      b: { align: "a", order: 1 },
    },
    setup: { nodeFit: "height", source },
  });
  // 検証
  const a = defined(layout.nodes.find((node) => node.id === "a"));
  const b = defined(layout.nodes.find((node) => node.id === "b"));
  // 左から右の図の同じ段は、縦に並ぶ（x が同じで、b が a の後）
  expect(b.x + b.w / 2).toBeCloseTo(a.x + a.w / 2, 0);
  expect(b.y).toBeGreaterThan(a.y);
  const wire = layout.wires.find((item) => item.id === "a->b");
  expect(wire?.points.length ?? 0).toBeGreaterThanOrEqual(2);
});

// 閉じたグループの高さ（正常系）
test("test_layout_map_when_collapsed_height", async () => {
  // 準備・実行（測った大きさの高さ 30px は、2 つの行が収まる高さに満たない）
  const layout = await laid({
    view: { collapsed: ["store"] },
    overrides: { store: { size: { w: 120, h: 30 } } },
  });
  // 検証（タイトルの行 36px + 数の行 17px + 余白 上下 6px + 二重の枠線 6px）
  const store = layout.groups.find((group) => group.id === "store");
  expect(store?.collapsed).toBe(true);
  expect(store?.h ?? 0).toBeGreaterThanOrEqual(65);
});

// 間を広げる（正常系）
test("test_layout_map_when_spread", async () => {
  // 準備
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { parseFlowchart } = await loadFlowchart();
  const chart = parseFlowchart("flowchart LR\n  A --> B\n  A --> C\n");
  const place = (spread?: number) =>
    layoutMap({
      chart,
      view: { collapsed: [] },
      options: {
        overrides: {},
        nodeFit: "height",
        spread,
        measureText: estimateTextWidth,
      },
    });
  // 実行
  const plain = place();
  const spread = place(16);
  // 検証（左から右の図の同じ段は縦に、隣の段は横に並ぶ）
  const nodeOf = ({ layout, id }: { layout: typeof plain; id: string }) =>
    defined(layout.nodes.find((node) => node.id === id));
  const gaps = (layout: typeof plain) => {
    const a = nodeOf({ layout, id: "A" });
    const b = nodeOf({ layout, id: "B" });
    const c = nodeOf({ layout, id: "C" });
    const [upper, lower] = b.y < c.y ? [b, c] : [c, b];
    return {
      item: lower.y - (upper.y + upper.h),
      rank: b.x - (a.x + a.w),
    };
  };
  expect(gaps(spread).item).toBe(gaps(plain).item + 16);
  expect(gaps(spread).rank).toBe(gaps(plain).rank + 16);
});

type Point = [number, number];

/** 2 本の線の、同じ向きで同じ直線の上に重なる区間の長さの合計 */
const collinearOverlap = ({ a, b }: { a: Point[]; b: Point[] }): number => {
  let total = 0;
  for (const [i, p] of a.slice(1).entries()) {
    const p0: Point = defined(a[i]);
    for (const [j, q] of b.slice(1).entries()) {
      const q0: Point = defined(b[j]);
      // 縦の区間どうしは x、横の区間どうしは y が同じときに重なる範囲を測る
      const axis =
        p0[0] === p[0] && q0[0] === q[0] && p0[0] === q0[0]
          ? 1
          : p0[1] === p[1] && q0[1] === q[1] && p0[1] === q0[1]
            ? 0
            : undefined;
      if (axis === undefined) continue;
      const low = Math.max(
        Math.min(p0[axis], p[axis]),
        Math.min(q0[axis], q[axis]),
      );
      const high = Math.min(
        Math.max(p0[axis], p[axis]),
        Math.max(q0[axis], q[axis]),
      );
      total += Math.max(0, high - low);
    }
  }
  return total;
};

/** 全ての 2 本の組の、同じ向きで同じ直線の上に重なる区間の長さの合計 */
const totalOverlap = (wires: Array<{ points: Point[] }>): number =>
  wires
    .flatMap((...[a, i]) =>
      wires
        .slice(i + 1)
        .map((b) => collinearOverlap({ a: a.points, b: b.points })),
    )
    .reduce((...[sum, value]) => sum + value, 0);

// 先に引いた線の区間を避ける（正常系）
test("test_route_wires_when_used", async () => {
  // 準備
  const { MAP_LAYOUT } = await loadLayout();
  const source =
    "flowchart LR\n  subgraph A [A]\n    a1\n    a2\n    a3\n  end\n  subgraph B [B]\n    b1\n    b2\n    b3\n  end\n  a1 --> b3\n  a2 --> b1\n  a3 --> b2\n";
  const options = { nodeFit: "height" as const, source };
  const weights: Record<string, number> = MAP_LAYOUT;
  const saved = weights["usedCost"];
  // 実行
  // 実行
  weights["usedCost"] = 0;
  const free = await laid({ view: {}, overrides: {}, setup: options });
  if (saved === undefined) delete weights["usedCost"];
  else weights["usedCost"] = saved;
  const used = await laid({ view: {}, overrides: {}, setup: options });
  // 検証
  expect(totalOverlap(used.wires)).toBeLessThan(totalOverlap(free.wires));
});

type TestWire = { id: string; from: string; to: string; points: Point[] };

/** 並べる処理に渡す配置（ノードと線だけを持つ） */
const layoutOf = ({
  nodes,
  wires,
}: {
  nodes: Array<Rect & { id: string }>;
  wires: TestWire[];
}) => ({
  width: 1000,
  height: 1000,
  nodes: nodes.map((node) => ({
    ...node,
    lines: [node.id],
    faded: false,
    ancestors: [],
  })),
  groups: [],
  wires: wires.map((wire) => ({
    ...wire,
    label: undefined,
    merged: undefined,
  })),
});

/** 左右の 2 つのノード L・R の間を縦に通る n 本の線（上のノード S{i} から下のノード T{i} へ） */
const corridorLayout = ({
  n,
  lineX,
  rightX,
}: {
  n: number;
  lineX: number;
  rightX: number;
}) => {
  const nodes: Array<Rect & { id: string }> = [
    { id: "L", x: 0, y: 0, w: 100, h: 300 },
    { id: "R", x: rightX, y: 0, w: 100, h: 300 },
  ];
  const wires: TestWire[] = [];
  for (let i = 1; i <= n; i += 1) {
    // 上下の横の区間は線ごとに y を変え、縦の区間だけを x = lineX に重ねる
    const top = -10 - 8 * i;
    const bottom = 310 + 8 * i;
    const sx = -200 + 40 * i;
    const tx = rightX + 140 + 40 * i;
    nodes.push(
      { id: `S${String(i)}`, x: sx - 10, y: -100, w: 20, h: 40 },
      { id: `T${String(i)}`, x: tx - 10, y: 360, w: 20, h: 40 },
    );
    wires.push({
      id: `S${String(i)}->T${String(i)}`,
      from: `S${String(i)}`,
      to: `T${String(i)}`,
      points: [
        [sx, -60],
        [sx, top],
        [lineX, top],
        [lineX, bottom],
        [tx, bottom],
        [tx, 360],
      ],
    });
  }
  return layoutOf({ nodes, wires });
};

/** 線ごとの、L・R の間（y が 0〜300）にかかる縦の区間の x 座標（小さい順） */
const corridorXs = (wires: Array<{ points: Point[] }>): number[] =>
  wires
    .map((wire) => {
      const k = wire.points.findIndex((...[p, index]) => {
        const previous = wire.points[index - 1];
        return (
          previous !== undefined &&
          previous[0] === p[0] &&
          Math.min(previous[1], p[1]) < 300 &&
          Math.max(previous[1], p[1]) > 0
        );
      });
      return (defined(wire.points[k]) satisfies Point)[0];
    })
    .sort((...[a, b]) => a - b);

/** 線が縦横の折れ線か */
const orthogonal = (points: Point[]): boolean =>
  points.slice(1).every((...[p, index]) => {
    const previous: Point = defined(points[index]);
    return previous[0] === p[0] || previous[1] === p[1];
  });

// 同じ区間の 3 本を並べる（正常系）
test("test_separate_wires", async () => {
  // 準備（L の右の辺から 40px の線。通り道は clearance を含めて 112〜168px）
  const { separateWires } = await loadLayout();
  const layout = corridorLayout({ n: 3, lineX: 140, rightX: 180 });
  // 実行
  const result = separateWires(layout);
  // 検証
  expect(corridorXs(result.wires)).toEqual([124, 140, 156]);
  expect(totalOverlap(result.wires)).toBe(0);
  for (const wire of result.wires) expect(orthogonal(wire.points)).toBe(true);
  expect(result.crowded).toBe(0);
});

// 辺から 12px の格子の線を通る束（正常系）
test("test_separate_wires_when_grid_line", async () => {
  // 準備（L の右の辺から 12px の線。通り道は 112〜168px で、中ほどは 140px）
  const { separateWires } = await loadLayout();
  const layout = corridorLayout({ n: 3, lineX: 112, rightX: 180 });
  const left = defined(layout.nodes.find((node) => node.id === "L"));
  const right = defined(layout.nodes.find((node) => node.id === "R"));
  // 実行
  const result = separateWires(layout);
  // 検証
  expect(corridorXs(result.wires)).toEqual([124, 140, 156]);
  for (const wire of result.wires) {
    for (const [k, point] of wire.points.slice(1).entries()) {
      const previous: Point = defined(wire.points[k]);
      expect(segmentCrosses({ a: previous, b: point, r: left })).toBe(false);
      expect(segmentCrosses({ a: previous, b: point, r: right })).toBe(false);
    }
  }
  expect(result.crowded).toBe(0);
});

// 通り道の幅が足りない（正常系）
test("test_separate_wires_when_crowded", async () => {
  // 準備（通り道は 112〜128px の 16px で、束の幅 32px に 16px 足りない）
  const { separateWires } = await loadLayout();
  const narrow = corridorLayout({ n: 3, lineX: 112, rightX: 140 });
  // spread: 16 で配置し直すと、R が 16px 右へ動く
  const widened = corridorLayout({ n: 3, lineX: 112, rightX: 156 });
  // 実行
  const crowded = separateWires(narrow).crowded;
  const after = separateWires(widened).crowded;
  // 検証
  expect(crowded).toBe(16);
  expect(after).toBe(0);
});

// 同じ点から出る線の端（正常系）
test("test_separate_wires_when_shared_end", async () => {
  // 準備（N の下の辺の中央から出て、最初の区間だけが重なる 2 本）
  const { separateWires } = await loadLayout();
  const wires: TestWire[] = [
    {
      id: "N->P",
      from: "N",
      to: "P",
      points: [
        [50, 40],
        [50, 100],
        [200, 100],
      ],
    },
    {
      id: "N->Q",
      from: "N",
      to: "Q",
      points: [
        [50, 40],
        [50, 100],
        [-100, 100],
      ],
    },
  ];
  const layout = layoutOf({
    nodes: [
      { id: "N", x: 0, y: 0, w: 100, h: 40 },
      { id: "P", x: 200, y: 80, w: 60, h: 40 },
      { id: "Q", x: -160, y: 80, w: 60, h: 40 },
    ],
    wires,
  });
  // 実行
  const result = separateWires(layout);
  // 検証
  expect(result.wires.map((wire) => wire.points)).toEqual(
    wires.map((wire) => wire.points),
  );
});

// 端点を含む区間は端点を動かさずに並べる（正常系）
test("test_separate_wires_when_end_segment", async () => {
  // 準備（A の下の辺から下へ出る線と、B の上の辺から上へ出る線が、x = 50 の縦の区間で重なる）
  const { separateWires } = await loadLayout();
  const wires: TestWire[] = [
    {
      id: "A->C",
      from: "A",
      to: "C",
      points: [
        [50, 40],
        [50, 250],
        [300, 250],
      ],
    },
    {
      id: "B->D",
      from: "B",
      to: "D",
      points: [
        [50, 300],
        [50, 100],
        [300, 100],
      ],
    },
  ];
  const layout = layoutOf({
    nodes: [
      { id: "A", x: 0, y: 0, w: 100, h: 40 },
      { id: "B", x: 0, y: 300, w: 100, h: 40 },
      { id: "C", x: 300, y: 230, w: 60, h: 40 },
      { id: "D", x: 300, y: 80, w: 60, h: 40 },
    ],
    wires,
  });
  // 実行
  const result = separateWires(layout);
  // 検証
  for (const [k, wire] of result.wires.entries()) {
    const original: TestWire = defined(wires[k]);
    expect(wire.points[0]).toEqual(original.points[0]);
    expect(wire.points.at(-1)).toEqual(original.points.at(-1));
    expect(orthogonal(wire.points)).toBe(true);
  }
  expect(totalOverlap(result.wires)).toBe(0);
  expect(result.crowded).toBe(0);
});

// 長さが clearance 以下の端の区間（正常系）
test("test_separate_wires_when_short_end", async () => {
  // 準備（A の下の辺から 12px 進んで右へ折れる線と、B の上の辺から上へ出る線が、x = 50 の縦の区間で重なる）
  const { separateWires } = await loadLayout();
  const wires: TestWire[] = [
    {
      id: "A->C",
      from: "A",
      to: "C",
      points: [
        [50, 40],
        [50, 52],
        [300, 52],
      ],
    },
    {
      id: "B->D",
      from: "B",
      to: "D",
      points: [
        [50, 300],
        [50, 47],
        [300, 47],
      ],
    },
  ];
  const layout = layoutOf({
    nodes: [
      { id: "A", x: 0, y: 0, w: 100, h: 40 },
      { id: "B", x: 0, y: 300, w: 100, h: 40 },
      { id: "C", x: 300, y: 40, w: 60, h: 24 },
      { id: "D", x: 380, y: 35, w: 60, h: 24 },
    ],
    wires,
  });
  // 実行
  const result = separateWires(layout);
  // 検証
  for (const [k, wire] of result.wires.entries()) {
    const original: TestWire = defined(wires[k]);
    expect(wire.points[0]).toEqual(original.points[0]);
    expect(wire.points.at(-1)).toEqual(original.points.at(-1));
    for (const [i, point] of wire.points.slice(1).entries()) {
      const previous: Point = defined(wire.points[i]);
      expect(point, `${wire.id} の長さ 0 の区間`).not.toEqual(previous);
      const next = wire.points[i + 2];
      if (next === undefined) continue;
      // 同じ直線の上で向きを戻さない
      const axis = previous[0] === point[0] && point[0] === next[0] ? 1 : 0;
      const sameLine =
        axis === 1 || (previous[1] === point[1] && point[1] === next[1]);
      if (sameLine)
        expect(
          Math.sign(point[axis] - previous[axis]),
          `${wire.id} の折り返し`,
        ).toBe(Math.sign(next[axis] - point[axis]));
    }
  }
  expect(totalOverlap(result.wires)).toBe(0);
});

/** 上の n 本の線の点の並び（向こう側の点の x を左から順に持ち、最後の点が N の辺の上の (endX, endY) にある） */
const endingWires = ({
  farXs,
  bendY,
  endX,
  endY,
}: {
  farXs: number[];
  endX: number;
  endY: number;
  bendY: number;
}): TestWire[] =>
  farXs.map((...[farX, index]) => ({
    id: `S${String(index)}->N`,
    from: `S${String(index)}`,
    to: "N",
    points: [
      [farX, -40],
      [farX, bendY],
      [endX, bendY],
      [endX, endY],
    ],
  }));

// 同じ点に入る 3 本（正常系）
test("test_spread_wire_ends", async () => {
  // 準備（幅 120px の N の上の辺の中ほど (60, 100) に入る 3 本。向こう側の点は左から -100・0・200）
  const { spreadWireEnds } = await loadLayout();
  const wires = endingWires({
    farXs: [200, -100, 0],
    endX: 60,
    endY: 100,
    bendY: 60,
  });
  const layout = layoutOf({
    nodes: [{ id: "N", x: 0, y: 100, w: 120, h: 40 }],
    wires,
  });
  // 実行
  const result = spreadWireEnds(layout);
  // 検証
  const endOf = (id: string) =>
    (result.find((wire) => wire.id === id)?.points.at(-1) ?? [Number.NaN])[0];
  expect(endOf("S1->N")).toBe(44);
  expect(endOf("S2->N")).toBe(60);
  expect(endOf("S0->N")).toBe(76);
  for (const wire of result) {
    const end = defined(wire.points.at(-1));
    const next = defined(wire.points.at(-2));
    expect(end[1]).toBe(100);
    expect(next[0]).toBe(end[0]);
    expect(orthogonal(wire.points)).toBe(true);
  }
});

// 辺に収まらない 4 本（正常系）
test("test_spread_wire_ends_when_short_side", async () => {
  // 準備（幅 48px の N の下の辺の中ほど (24, 40) から出る 4 本。16px 間隔では 64px 要る）
  const { spreadWireEnds } = await loadLayout();
  const wires: TestWire[] = [-100, -50, 100, 150].map((...[farX, index]) => ({
    id: `N->T${String(index)}`,
    from: "N",
    to: `T${String(index)}`,
    points: [
      [24, 40],
      [24, 80],
      [farX, 80],
      [farX, 200],
    ],
  }));
  const layout = layoutOf({
    nodes: [{ id: "N", x: 0, y: 0, w: 48, h: 40 }],
    wires,
  });
  // 実行
  const result = spreadWireEnds(layout);
  // 検証
  const starts = result.map(
    (wire) => (defined(wire.points[0]) satisfies Point)[0],
  );
  expect(starts).toEqual([6, 18, 30, 42]);
  for (const wire of result) {
    const start: Point = defined(wire.points[0]);
    expect(start[0]).toBeGreaterThanOrEqual(0);
    expect(start[0]).toBeLessThanOrEqual(48);
    expect((defined(wire.points[1]) satisfies Point)[0]).toBe(start[0]);
    expect(orthogonal(wire.points)).toBe(true);
  }
});

// 1 本だけの端（正常系）
test("test_spread_wire_ends_when_single", async () => {
  // 準備（N の上の辺の中ほどに入る 1 本だけの線）
  const { spreadWireEnds } = await loadLayout();
  const wires = endingWires({ farXs: [-100], endX: 60, endY: 100, bendY: 60 });
  const layout = layoutOf({
    nodes: [{ id: "N", x: 0, y: 100, w: 120, h: 40 }],
    wires,
  });
  // 実行
  const result = spreadWireEnds(layout);
  // 検証
  expect(result.map((wire) => wire.points)).toEqual(
    wires.map((wire) => wire.points),
  );
});

type Side = "top" | "right" | "bottom" | "left";

/** 線の端の点がノードのどの辺にあるか */
const sideAt = ({
  rect,
  point: [x, y],
}: {
  rect: Rect;
  point: [number, number];
}): Side | undefined => {
  if (y === rect.y) return "top";
  if (y === rect.y + rect.h) return "bottom";
  if (x === rect.x) return "left";
  if (x === rect.x + rect.w) return "right";
  return undefined;
};

/** 相手のノードに向いた辺（中心を結ぶ向きのうち縦と横で差が大きい方。`horizontal` は左右だけで、横の差が無いときは右） */
const facingSide = ({
  self,
  other,
  horizontal = false,
}: {
  self: Rect;
  other: Rect;
  horizontal?: boolean;
}): Side => {
  const dx = other.x + other.w / 2 - (self.x + self.w / 2);
  const dy = other.y + other.h / 2 - (self.y + self.h / 2);
  if (horizontal) return dx < 0 ? "left" : "right";
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? "left" : "right";
  return dy < 0 ? "top" : "bottom";
};

/** 線の通り道の矩形からの離れ（MAP_LAYOUT.clearance） */
const CLEARANCE = 12;

/** 辺の中央から外へ離れの分だけ出た、出入り口の点 */
const portOf = ({
  rect,
  side,
}: {
  rect: Rect;
  side: Side;
}): [number, number] => {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  if (side === "top") return [cx, rect.y - CLEARANCE];
  if (side === "bottom") return [cx, rect.y + rect.h + CLEARANCE];
  if (side === "left") return [rect.x - CLEARANCE, cy];
  return [rect.x + rect.w + CLEARANCE, cy];
};

type Laid = Awaited<ReturnType<typeof laid>>;

/** 線の両端とその祖先の ID */
const allowedOf = ({
  layout,
  wire,
}: {
  layout: Laid;
  wire: { from: string; to: string };
}) => {
  const ends = new Set([wire.from, wire.to]);
  return new Set([
    ...ends,
    ...layout.nodes
      .filter((node) => ends.has(node.id))
      .flatMap((node) => node.ancestors),
  ]);
};

/** 両端とその祖先以外の矩形 */
const obstaclesOf = ({
  layout,
  wire,
}: {
  layout: Laid;
  wire: { from: string; to: string };
}) => {
  const allowed = allowedOf({ layout, wire });
  return [...layout.nodes, ...layout.groups].filter(
    (item) => !allowed.has(item.id),
  );
};

/** 向いた辺につながる（向いた辺の出入り口が両端とその祖先以外の矩形の内側にあるときは問わない） */
const expectFacingEnds = ({
  layout,
  label,
}: {
  layout: Laid;
  label: string;
}) => {
  for (const wire of layout.wires) {
    const from = defined(layout.nodes.find((node) => node.id === wire.from));
    const to = defined(layout.nodes.find((node) => node.id === wire.to));
    const obstacles = obstaclesOf({ layout, wire });
    const ends: Array<[Rect, Rect, [number, number]]> = [
      [from, to, defined(wire.points[0]) satisfies [number, number]],
      [to, from, defined(wire.points.at(-1))],
    ];
    for (const [self, other, point] of ends) {
      const side = facingSide({ self, other });
      const [px, py] = portOf({ rect: self, side });
      const blocked = obstacles.some((rect) =>
        strictlyInside({ x: px, y: py, r: rect }),
      );
      if (!blocked) {
        expect(
          sideAt({ rect: self, point }),
          `${label} ${wire.from}→${wire.to}`,
        ).toBe(side);
      }
    }
  }
};

/** どの線の区間も両端とその祖先以外の矩形の内側を通らない */
const expectNoCrossing = ({
  layout,
  label,
}: {
  layout: Laid;
  label: string;
}) => {
  for (const wire of layout.wires) {
    const obstacles = obstaclesOf({ layout, wire });
    for (const [k, point] of wire.points.slice(1).entries()) {
      const previous: [number, number] = defined(wire.points[k]);
      for (const rect of obstacles) {
        expect(
          segmentCrosses({ a: previous, b: point, r: rect }),
          `${label} ${wire.from}→${wire.to} が ${rect.id} を横切る`,
        ).toBe(false);
      }
    }
  }
};

// 向いた辺につなぐ（正常系）
test("test_route_wires_when_facing_side", async () => {
  // 準備・実行（ラベルが 1 文字のノードは幅の下限 120）
  const layout = await laid({
    view: {},
    overrides: {},
    setup: {
      nodeFit: "height",
      source: "flowchart TB\n  A --> B\n  A --> C\n",
    },
  });
  // 検証
  const a = defined(layout.nodes.find((node) => node.id === "A"));
  for (const id of ["B", "C"]) {
    const target = defined(layout.nodes.find((node) => node.id === id));
    const wire = layout.wires.find((item) => item.to === id);
    const points = wire?.points ?? [];
    expect(
      sideAt({ rect: a, point: defined(points[0]) satisfies [number, number] }),
      id,
    ).toBe("bottom");
    expect(sideAt({ rect: target, point: defined(points.at(-1)) }), id).toBe(
      "top",
    );
  }
});

// 向いた辺の出入り口が通れない（正常系）
test("test_route_wires_when_facing_side_blocked", async () => {
  // 準備・実行（B の上に空けた場所が、B の上の辺の出入り口をふさぐ）
  const layout = await laid({
    view: {},
    overrides: { B: { above: 40 } },
    setup: { nodeFit: "height", source: "flowchart TB\n  A --> B\n" },
  });
  // 検証
  const b = defined(layout.nodes.find((node) => node.id === "B"));
  const wire = layout.wires[0];
  const points = wire?.points ?? [];
  expect(["left", "right"]).toContain(
    sideAt({ rect: b, point: defined(points.at(-1)) }),
  );
  const reserved = { x: b.x, y: b.y - 40, w: b.w, h: 40 };
  for (const [k, point] of points.slice(1).entries()) {
    expect(
      segmentCrosses({
        a: defined(points[k]) satisfies [number, number],
        b: point,
        r: reserved,
      }),
    ).toBe(false);
  }
});

// 左右の辺だけにつなぐ（正常系）
test("test_route_wires_when_sides_horizontal", async () => {
  // 準備
  const sides = { sides: "horizontal" as const };
  // 実行
  const stacked = await laid({
    view: {},
    overrides: { A: sides, B: sides },
    setup: { nodeFit: "height", source: "flowchart TB\n  A --> B\n" },
  });
  const diagonal = await laid({
    view: {},
    overrides: { A: sides, B: sides, C: sides },
    setup: {
      nodeFit: "height",
      source: "flowchart TB\n  A --> B\n  A --> C\n",
    },
  });
  // 検証（上下に並ぶ 2 つは両端とも右の辺）
  const a = defined(stacked.nodes.find((node) => node.id === "A"));
  const b = defined(stacked.nodes.find((node) => node.id === "B"));
  const points = stacked.wires[0]?.points ?? [];
  expect(
    sideAt({ rect: a, point: defined(points[0]) satisfies [number, number] }),
  ).toBe("right");
  expect(sideAt({ rect: b, point: defined(points.at(-1)) })).toBe("right");
  // 検証（斜めに並ぶ 2 つは左右のうち相手の中心に近い方の辺）
  for (const wire of diagonal.wires) {
    const from = defined(diagonal.nodes.find((node) => node.id === wire.from));
    const to = defined(diagonal.nodes.find((node) => node.id === wire.to));
    expect(
      sideAt({
        rect: from,
        point: defined(wire.points[0]) satisfies [number, number],
      }),
      wire.to,
    ).toBe(facingSide({ self: from, other: to, horizontal: true }));
    expect(
      sideAt({ rect: to, point: defined(wire.points.at(-1)) }),
      wire.to,
    ).toBe(facingSide({ self: to, other: from, horizontal: true }));
  }
});

// 配置のパターンごとに向いた辺につなぎ、ノードを横切らない（正常系）
test("test_route_wires_when_placement_patterns", async () => {
  // 準備
  const patterns: Record<string, string> = {
    縦: "flowchart TB\n  A --> B --> C\n",
    横: "flowchart LR\n  A --> B --> C\n",
    斜め: "flowchart TB\n  A --> B\n  A --> C\n  B --> D\n  C --> D\n",
    グループをまたぐ:
      "flowchart LR\n  subgraph g [g]\n    A --> B\n  end\n  subgraph h [h]\n    C --> D\n  end\n  A --> D\n  B --> C\n  D --> A\n",
    集まる:
      "flowchart TB\n  A --> H\n  B --> H\n  C --> H\n  D --> H\n  E --> H\n",
  };
  for (const [label, source] of Object.entries(patterns)) {
    // 実行
    const layout = await laid({
      view: {},
      overrides: {},
      setup: { nodeFit: "height", source },
    });
    // 検証
    expectFacingEnds({ layout, label });
    expectNoCrossing({ layout, label });
  }
});

/** 縦横の折れ線が点を通るか（区間の端を含む） */
const passesPoint = ({
  points,
  arg1: [px, py],
}: {
  points: Array<[number, number]>;
  arg1: [number, number];
}): boolean =>
  points.slice(1).some((...[point, k]) => {
    const previous: [number, number] = defined(points[k]);
    const between = ({ v, a, b }: { v: number; a: number; b: number }) =>
      v >= Math.min(a, b) && v <= Math.max(a, b);
    if (previous[0] === point[0])
      return px === point[0] && between({ v: py, a: previous[1], b: point[1] });
    return py === point[1] && between({ v: px, a: previous[0], b: point[0] });
  });

// 両端以外のノードの出入り口の点を通らない（正常系）
test("test_route_wires_when_foreign_port", async () => {
  // 準備・実行（M から B への最短の経路の 1 つが、D の左の辺の出入り口の点を通る配置）
  const layout = await laid({
    view: {},
    overrides: {
      M: { pos: { x: 0, y: 100 } },
      D: { pos: { x: 168, y: 100 } },
      B: { pos: { x: 400, y: 0 } },
    },
    setup: { nodeFit: "height", source: "flowchart LR\n  M --> B\n  D\n" },
  });
  // 検証
  const d = defined(layout.nodes.find((node) => node.id === "D"));
  const ports = (["top", "right", "bottom", "left"] as const).map((side) =>
    portOf({ rect: d, side }),
  );
  const points = layout.wires.find((wire) => wire.id === "M->B")?.points ?? [];
  for (const port of ports) {
    expect(
      passesPoint({ points, arg1: port }),
      `D の出入り口の点 (${String(port)})`,
    ).toBe(false);
  }
});

// 長さを指定した線と見えない線で段を決める（正常系）
test("test_layout_map_when_length_and_invisible", async () => {
  // 準備
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { parseFlowchart } = await loadFlowchart();
  const chart = parseFlowchart(
    ["flowchart TB", "  A --> B", "  A ----> C", "  B ~~~ D"].join("\n"),
  );
  // 実行
  const layout = layoutMap({
    chart,
    view: { collapsed: [], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  const top = (id: string) =>
    layout.nodes.find((node) => node.id === id)?.y ?? Number.NaN;
  // 検証
  const step = top("B") - top("A");
  expect(top("C") - top("B")).toBeGreaterThanOrEqual(step);
  expect(top("D")).toBeGreaterThan(top("B"));
  expect(layout.wires.map((wire) => wire.id)).not.toContain("B->D");
});

// subgraph を指す線をグループの枠につなぐ（正常系）
test("test_layout_map_when_wire_to_group", async () => {
  // 準備
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { parseFlowchart } = await loadFlowchart();
  const chart = parseFlowchart(
    ["flowchart LR", "  subgraph g", "    B --> C", "  end", "  A --> g"].join(
      "\n",
    ),
  );
  // 実行
  const layout = layoutMap({
    chart,
    view: { collapsed: [], entered: undefined },
    options: {
      overrides: {},
      nodeFit: "height",
      measureText: estimateTextWidth,
    },
  });
  // 検証
  const wire = layout.wires.find((item) => item.id === "A->g");
  const group = layout.groups.find((item) => item.id === "g");
  if (!wire || !group) throw new Error("線かグループが無い");
  const [x, y] = wire.points.at(-1) ?? [Number.NaN, Number.NaN];
  expect(x).toBe(group.x);
  expect(y).toBeGreaterThanOrEqual(group.y);
  expect(y).toBeLessThanOrEqual(group.y + group.h);
});

/** タイトルを指定したグループの中に、上下に並ぶ 2 つのノードを持つ図 */
const titled = (title: string): string =>
  `flowchart TB\n  subgraph g["${title}"]\n    a[A] --> b[B]\n  end\n`;

// 改行を持つグループのタイトル（正常系）
test("test_layout_map_when_group_title_lines", async () => {
  // 準備・実行
  const measured = async (title: string) => {
    const { groups, nodes } = await laid({ setup: { source: titled(title) } });
    const group = defined(groups[0]);
    return {
      title: group.titleHeight,
      group: group.h,
      node: defined(nodes[0]).y,
    };
  };
  const one = await measured("受付");
  const two = await measured("受付<br>窓口");
  const long = await measured("受付の窓口を担当する部署の長い名前");
  // 検証
  expect(one.title).toBe(36);
  expect(two.title).toBe(48);
  expect(two.node - one.node).toBe(12);
  expect(two.group - one.group).toBe(12);
  expect(long.title).toBeGreaterThan(36);
  expect((long.title - 12) % 18).toBe(0);
  expect(long.node - one.node).toBe(long.title - 36);
});

// 種類の文字を付けて折り返すタイトル（正常系）
test("test_layout_map_when_title_suffix", async () => {
  // 準備・実行
  const layout = await laid({
    setup: { source: titled("受付<br>注文の窓口") },
    overrides: { g: { titleSuffix: "［System］" } },
  });
  // 検証
  expect(layout.groups[0]?.titleHeight).toBe(66);
});

// 3 行の線のラベル（正常系）
test("test_layout_map_when_wire_label_lines", async () => {
  // 準備・実行
  const layouts = await Promise.all(
    ["一", "一<br>二", "一<br>二<br>三"].map((label) =>
      laid({ setup: { source: `flowchart TB\n  a[A] -->|${label}| b[B]\n` } }),
    ),
  );
  // 検証
  const gaps = layouts.map(({ nodes }) => {
    const [a, b] = [defined(nodes[0]), defined(nodes[1])];
    return b.y - (a.y + a.h);
  });
  expect(gaps).toEqual([64, 64, 77]);
});

// 改行を持つタイトルのグループの中の線の経由点（正常系）
test("test_layout_map_when_via_in_multiline_group", async () => {
  // 準備・実行: 経由点は 2 つのノードの間の、左の端の近く
  const layout = await laid({
    setup: { source: titled("受付<br>窓口") },
    overrides: { "a->b": { via: [{ x: 20, y: 94 }] } },
  });
  // 検証
  const group = defined(layout.groups[0]);
  expect(layout.wires[0]?.points).toContainEqual([
    group.x + 24 + 20,
    group.y + 24 + 48 + 94,
  ]);
});

// 改行を持つタイトルの閉じたグループと、外に薄く残すグループ（正常系）
test("test_layout_map_when_collapsed_title_line_breaks", async () => {
  // 準備
  const { estimateTextWidth, LABEL_METRICS } = await loadLayout();
  const source =
    'flowchart LR\n  subgraph g["注文を受け付ける<br>サブシステム"]\n    a[A]\n  end\n  subgraph h[窓口]\n    b[B]\n  end\n  a --> b\n';
  // 実行
  const setup = { source, nodeFit: "width" as const };
  const closed = await laid({ setup, view: { collapsed: ["g"] } });
  const outside = await laid({ setup, view: { entered: "h" } });
  // 検証
  const { padX, padRight, border } = LABEL_METRICS;
  const width = Math.ceil(
    estimateTextWidth("注文を受け付ける サブシステム") +
      padX +
      padRight +
      border * 2,
  );
  for (const layout of [closed, outside])
    expect(layout.groups.find((group) => group.id === "g")?.w).toBe(width);
});

// 描いて測った行の数の上書き（正常系）
test("test_layout_map_when_title_lines_measured", async () => {
  // 準備・実行
  const setup = { source: titled("受付<br>窓口") };
  const estimated = await laid({ setup });
  const measured = await laid({ setup, overrides: { g: { titleLines: 3 } } });
  // 検証
  expect(measured.groups[0]?.titleHeight).toBe(66);
  expect(defined(measured.nodes[0]).y - defined(estimated.nodes[0]).y).toBe(18);
});

// 測る前の見積もり（正常系）
test("test_wrapped_line_count", async () => {
  // 準備
  const { wrappedLineCount } = await loadLayout();
  const count = (text: string) =>
    wrappedLineCount({ text, width: 50, measure: perChar(10) });
  // 実行・検証
  expect(count("短い")).toBe(1);
  expect(count("字".repeat(15))).toBe(3);
  expect(count("一つ\n二つ")).toBe(2);
  expect(count("一つ\n幅を超える行")).toBe(3);
});

// 描いて測った行の数（正常系）
test("test_wrapped_line_count_when_drawn", async () => {
  // 準備
  const { wrappedLineCount } = await loadLayout();
  const count = (text: string) =>
    wrappedLineCount({ text, width: 50, measure: perChar(10), drawn: 4 });
  // 実行・検証
  expect(count("字".repeat(15))).toBe(4);
  expect(count("一つ\n二つ")).toBe(2);
});

/** 幅 168px のグループのタイトルの行の高さ */
const titleHeightOf = async ({
  title,
  aside = 0,
  lines,
}: {
  title: string;
  aside?: number;
  lines?: number;
}): Promise<number> => {
  const { groupTitleHeight, estimateTextWidth } = await loadLayout();
  return groupTitleHeight({
    title,
    width: 168,
    aside,
    lines,
    measure: estimateTextWidth,
  });
};

// 行の数ごとの高さ（正常系）
test("test_group_title_height", async () => {
  // 準備
  const titles = [
    "受付の窓口の担当",
    "受付の窓口を担当する部署の長い名前の一覧",
    "注文を受け付ける\nサブシステム",
    "一\n二\n三",
  ];
  // 実行
  const heights = await Promise.all(
    titles.map((title) => titleHeightOf({ title })),
  );
  // 検証
  expect(heights).toEqual([36, 66, 48, 66]);
});

// アイコンと説明のマーカーを持つグループ（正常系）
test("test_group_title_height_when_aside", async () => {
  // 準備・実行
  const height = await titleHeightOf({
    title: "注文を受け付ける\n窓口",
    aside: 42,
  });
  // 検証
  expect(height).toBe(66);
});

// 描いて測った行の数（正常系）
test("test_group_title_height_when_measured", async () => {
  // 準備・実行
  const height = await titleHeightOf({ title: "受付\n窓口", lines: 3 });
  // 検証
  expect(height).toBe(66);
});

// グループを動かす範囲に重なる長さのタイトルを 2 行にする（正常系）
test("test_group_title_height_when_drag_inset_short", async () => {
  // 準備・実行（幅 168px から 72px を引いた 96px と等しい幅と、126px に収まり 96px を超える幅）
  const heights = await Promise.all(
    ["受付の窓口の担当", "受付の窓口を担当する"].map((title) =>
      titleHeightOf({ title }),
    ),
  );
  // 検証
  expect(heights).toEqual([36, 48]);
});

// 1 行と 3 行の線のラベルの高さ（正常系）
test("test_wire_label_height", async () => {
  // 準備
  const { wireLabelHeight } = await loadLayout();
  // 実行・検証
  expect(wireLabelHeight("一")).toBe(20);
  expect(wireLabelHeight("一\n二\n三")).toBe(53);
});

/** 配置の中の 2 つの要素の、横の間 */
const horizontalGap = ({
  layout,
  from,
  to,
}: {
  layout: {
    nodes: Array<Rect & { id: string }>;
    groups: Array<Rect & { id: string }>;
  };
  from: string;
  to: string;
}): number => {
  const items = [...layout.nodes, ...layout.groups];
  const left = defined(items.find((item) => item.id === from));
  const right = defined(items.find((item) => item.id === to));
  return right.x - (left.x + left.w);
};

/** 日本語の `count` 文字のラベル */
const longLabel = (count: number): string => "線".repeat(count);

// 左右に並べる図の段の間を、ラベルの幅に合わせて広げる（正常系）
test("test_layout_map_when_label_gap", async () => {
  // 準備（幅がそろうよう、名前の文字数を同じにする）
  const { estimateTextWidth, layoutMap } = await loadLayout();
  const { parseFlowchart } = await loadFlowchart();
  const chart = parseFlowchart(
    [
      "flowchart LR",
      `  a -->|${longLabel(20)}| b`,
      "  b -->|二字| c",
      `  a -->|${longLabel(30)}| d`,
    ].join("\n"),
  );
  const laidWith = (options: { labelGap?: boolean }) =>
    layoutMap({
      chart,
      view: { collapsed: [] },
      options: {
        overrides: {},
        nodeFit: "height",
        measureText: estimateTextWidth,
        ...options,
      },
    });
  // 実行
  const wide = laidWith({});
  const narrow = laidWith({ labelGap: false });
  // 検証
  expect(horizontalGap({ layout: wide, from: "a", to: "b" })).toBe(260 + 24);
  expect(horizontalGap({ layout: wide, from: "b", to: "c" })).toBe(64);
  expect(horizontalGap({ layout: narrow, from: "a", to: "b" })).toBe(64);
  expect(horizontalGap({ layout: narrow, from: "b", to: "c" })).toBe(64);
});

// グループをまたぐ線のラベルは、両端を含むグループどうしの間を広げる（正常系）
test("test_layout_map_when_label_gap_in_groups", async () => {
  // 準備
  const { wireLabelWidth } = await loadLayout();
  const label = longLabel(15);
  const lines = [
    "flowchart LR",
    "  subgraph g1",
    "    a",
    "  end",
    "  subgraph g2",
    "    b",
    "  end",
  ];
  // 実行
  const crossing = await laid({
    setup: { source: [...lines, `  a -->|${label}| b`].join("\n") },
  });
  const distant = await laid({
    setup: {
      source: [
        "flowchart LR",
        "  a --> b",
        "  b --> c",
        `  a -->|${label}| c`,
      ].join("\n"),
    },
  });
  // 検証
  expect(horizontalGap({ layout: crossing, from: "g1", to: "g2" })).toBe(
    wireLabelWidth(label) + 24,
  );
  expect(horizontalGap({ layout: distant, from: "a", to: "b" })).toBe(64);
  expect(horizontalGap({ layout: distant, from: "b", to: "c" })).toBe(64);
});

// 上下に並べる図の段の間は、ラベルの幅で変えない（正常系）
test("test_layout_map_when_label_gap_vertical", async () => {
  // 準備・実行
  const layout = await laid({
    setup: { source: `flowchart TB\n  a -->|${longLabel(20)}| b\n` },
  });
  // 検証
  const a = defined(layout.nodes.find((node) => node.id === "a"));
  const b = defined(layout.nodes.find((node) => node.id === "b"));
  expect(b.y - (a.y + a.h)).toBe(64);
});

// 線のラベルの幅は、最も広い行の幅にする（正常系）
test("test_wire_label_width", async () => {
  // 準備
  const { wireLabelWidth } = await loadLayout();
  // 実行・検証
  expect(wireLabelWidth(longLabel(20))).toBe(254);
  expect(wireLabelWidth(`${longLabel(3)}\n${longLabel(5)}`)).toBe(74);
  // 文字の幅の見積もりが小数になるラベルも、整数の幅にする
  for (const label of ["mermaid", "HTML", "layout の上書き"])
    expect(Number.isInteger(wireLabelWidth(label)), label).toBe(true);
});

/** 線が循環し、中のグループの要素より始点を先に記載した図 */
const CYCLIC = (direction: "LR" | "TD") => `flowchart ${direction}
  s[開始] --> a[受付]
  subgraph g[処理]
    b[確認]
    c[修正]
  end
  a --> b
  b --> c
  c --> a
  b --> e[完了]`;

// 循環する図でも、最初に記載した始点を先頭に配置する（正常系）
test.each(["LR", "TD"] as const)(
  "test_layout_map_when_ranked_in_written_order（%s）",
  async (direction) => {
    // 準備・実行
    const layout = await laid({ setup: { source: CYCLIC(direction) } });
    // 検証
    const axis = direction === "LR" ? "x" : "y";
    const at = (id: string) =>
      defined([...layout.nodes, ...layout.groups].find((r) => r.id === id))[
        axis
      ];
    expect(at("s")).toBeLessThan(at("a"));
    expect(at("a")).toBeLessThan(at("g"));
    expect(Math.min(...layout.nodes.map((node) => node[axis]))).toBe(at("s"));
  },
);

type Stretch = [[number, number], [number, number]];

/** 横の区間と縦の区間が、端を除いて交わるか */
const isCrossed = ({
  across,
  down,
}: {
  across: Stretch;
  down: Stretch;
}): boolean => {
  const isBetween = ({ value, ends }: { value: number; ends: number[] }) =>
    value > Math.min(...ends) && value < Math.max(...ends);
  const [[left, y], [right, lastY]] = across;
  const [[x, top], [lastX, bottom]] = down;
  return (
    y === lastY &&
    x === lastX &&
    isBetween({ value: x, ends: [left, right] }) &&
    isBetween({ value: y, ends: [top, bottom] })
  );
};

/** 線どうしが直角に交わる数 */
const crossingsOf = (wires: Array<{ points: Array<[number, number]> }>) => {
  const sides = wires.flatMap(({ points }) =>
    points.slice(1).map((...[to, k]): Stretch => [defined(points[k]), to]),
  );
  return sides.reduce(
    (...[sum, across]) =>
      sum + sides.filter((down) => isCrossed({ across, down })).length,
    0,
  );
};

// 循環する図では、交差の少ない経路を選ぶ（正常系）
test("test_route_wires_when_cyclic", async () => {
  // 準備・実行
  const layout = await laid({ setup: { source: FLOW } });
  // 検証: 交差の重みを持たない計算では、後処理の前に 4 か所で交差する
  expect(crossingsOf(layout.wires)).toBeLessThan(4);
});

/** 構成図の決まりを指定して配置する */
const laidWithRules = async ({
  source,
  view = {},
  overrides = {},
  rules = {},
}: {
  source: string;
  view?: Partial<MapView>;
  overrides?: Record<string, MapOverride>;
  rules?: Partial<FlowchartRules>;
}) => {
  const { layoutMap, estimateTextWidth } = await loadLayout();
  const { parseFlowchart } = await loadFlowchart();
  return layoutMap({
    chart: parseFlowchart(source),
    view: { collapsed: [], ...view },
    options: {
      overrides,
      nodeFit: "height",
      measureText: estimateTextWidth,
      flowchart: {
        contents: {},
        marks: {},
        lookOf: ({ arrow, ends }) =>
          arrow === "---" && ends === undefined ? undefined : arrow,
        apart: new Set(),
        ...rules,
      },
    },
  });
};

// 形状の大きさで配置し、四角の大きさは変えない（正常系）
test("test_layout_map_when_shapes", async () => {
  // 準備
  const source = `flowchart LR
  a[四角の名前] --> b{在庫はあるか}
  b --> c@{ shape: sm-circ, label: "受付の終了の時点" }`;
  // 実行
  const plain = await laid({ setup: { source } });
  const layout = await laidWithRules({ source });
  // 検証
  const of = (...[from, id]: [typeof layout, string]) =>
    defined(from.nodes.find((node) => node.id === id));
  expect(of(plain, "b").outline).toBeUndefined();
  expect(of(layout, "a").outline?.shape).toBe("rect");
  expect({ w: of(layout, "a").w, h: of(layout, "a").h }).toEqual({
    w: of(plain, "a").w,
    h: of(plain, "a").h,
  });
  expect(of(layout, "b").outline?.shape).toBe("diam");
  expect(of(layout, "b").h).toBeGreaterThan(of(plain, "b").h);
  expect({ w: of(layout, "c").w, h: of(layout, "c").h }).toEqual({
    w: 18,
    h: 18,
  });
});

// 描いて測った文字の範囲に合わせて、形状を広げる（正常系）
test("test_layout_map_when_shape_measured", async () => {
  // 準備
  const source = "flowchart LR\n  a{分岐} --> b[次]";
  // 実行
  const estimated = await laidWithRules({ source });
  const measured = await laidWithRules({
    source,
    rules: { contents: { a: { w: 170, h: 53 } } },
  });
  // 検証
  const widthOf = (layout: typeof estimated) =>
    defined(layout.nodes.find((node) => node.id === "a")).w;
  expect(widthOf(measured)).toBeGreaterThan(widthOf(estimated));
});

// 輪郭の外側のマーカーとバッジを、間隔・グループの大きさ・図の幅に含め、線を通さない（正常系）
test("test_layout_map_when_marks_outside", async () => {
  // 準備
  const { markRectsOf } = await import("../../../../src/map/node-outline.ts");
  const source = `flowchart TD
  subgraph g[工程]
    a{承認}
    b{検査}
  end
  c[前] --> a
  c --> b
  a --> d[次]
  b --> d`;
  const marks = { info: true, badge: true };
  // 実行
  const layout = await laidWithRules({
    source,
    rules: { marks: { a: marks, b: marks } },
  });
  // 検証
  const group = defined(layout.groups.find((item) => item.id === "g"));
  const rects = layout.nodes
    .filter((node) => node.id === "a" || node.id === "b")
    .flatMap((node) =>
      markRectsOf({ node: { ...node, shape: "diam" }, marks }).map((rect) => ({
        ...rect,
        x: node.x + rect.x,
        y: node.y + rect.y,
        owner: node.id,
      })),
    );
  expect(rects).toHaveLength(4);
  for (const rect of rects) {
    expect(rect.x + rect.w).toBeLessThanOrEqual(group.x + group.w);
    expect(rect.y).toBeGreaterThanOrEqual(group.y + group.titleHeight);
    for (const node of layout.nodes.filter((item) => item.id !== rect.owner))
      expect(overlaps({ a: rect, b: node })).toBe(false);
    for (const wire of layout.wires)
      for (const [k, b] of wire.points.slice(1).entries())
        expect(
          segmentCrosses({ a: defined(wire.points[k]), b, r: rect }),
          wire.id,
        ).toBe(false);
  }
});

// 人につなぐ線は、名前の行数によらず肩の高さで、ほかのノードとまっすぐつながる（正常系）
test("test_layout_map_when_person", async () => {
  // 準備・実行
  const layout = await laidWithRules({
    source: `flowchart LR
  a@{ shape: person, label: "配送と請求の両方を受け持つ担当者の一覧" } --> b[次]`,
  });
  // 検証
  const person = defined(layout.nodes.find((node) => node.id === "a"));
  const { points } = defined(layout.wires[0]);
  expect(points).toHaveLength(2);
  expect(points[0]?.[1]).toBe(person.y + defined(person.outline).wireAt);
  expect(points[0]?.[1]).toBeLessThan(person.y + person.h / 2);
});

// 往復の線を、始めの線の位置と ID で 1 本にまとめる（正常系）
test("test_layout_map_when_round_trip", async () => {
  // 準備
  const source = `flowchart LR
  a -->|送る| b
  b -->|返す| a
  b --> c`;
  // 実行
  const plain = await laid({ setup: { source } });
  const layout = await laidWithRules({ source });
  // 検証
  expect(plain.wires.map((wire) => wire.id)).toEqual(["a->b", "b->a", "b->c"]);
  expect(layout.wires.map((wire) => wire.id)).toEqual(["a->b", "b->c"]);
  const [merged, single] = layout.wires;
  expect(merged).toMatchObject({ both: true, label: undefined });
  expect(merged?.merged).toBeUndefined();
  expect(merged?.roundTrip?.members.map((item) => item.id)).toEqual([
    "a->b",
    "b->a",
  ]);
  expect(merged?.roundTrip?.labelRows).toEqual([
    { text: "送る", direction: "right" },
    { text: "返す", direction: "left" },
  ]);
  expect(single?.roundTrip).toBeUndefined();
});

// 端の記号を持つ往復の線は、両端に記号を持つ（正常系）
test("test_layout_map_when_round_trip_ends", async () => {
  // 準備・実行
  const layout = await laidWithRules({
    source: "flowchart TD\n  a --o b\n  b --o a",
  });
  // 検証
  expect(layout.wires).toHaveLength(1);
  expect(layout.wires[0]?.ends).toEqual({ from: "circle", to: "circle" });
});

// まとめない線（正常系）
test("test_layout_map_when_round_trip_apart", async () => {
  // 準備
  const source = "flowchart LR\n  a --> b\n  b --> a\n  c --> d\n  d -.-> c";
  // 実行
  const layout = await laidWithRules({
    source,
    rules: { apart: new Set(["b->a"]) },
  });
  // 検証
  expect(layout.wires.map((wire) => wire.id)).toEqual([
    "a->b",
    "b->a",
    "c->d",
    "d->c",
  ]);
});

// 閉じたグループへの線は、向きごとにまとめた後で往復を 1 本にする（正常系）
test("test_layout_map_when_round_trip_collapsed", async () => {
  // 準備
  const source = `flowchart LR
  subgraph g[処理]
    b
    c
  end
  a -->|1| b
  c -->|2| a
  a -->|3| c
  d -->|4| b
  a -->|5| g
  g -->|6| a`;
  // 実行
  const layout = await laidWithRules({ source, view: { collapsed: ["g"] } });
  // 検証: グループの ID へ直接記載した線は、ラベルを持つ往復の線のまま
  const wireOf = (id: string) => layout.wires.find((wire) => wire.id === id);
  const closed = layout.wires.filter((wire) => wire.merged !== undefined);
  expect(closed.map((wire) => wire.merged?.map((item) => item.label))).toEqual([
    ["1", "2", "3"],
    ["4"],
  ]);
  expect(closed.map((wire) => wire.both)).toEqual([true, false]);
  expect(closed.every((wire) => wire.label === undefined)).toBe(true);
  const direct = layout.wires.filter((wire) => wire.roundTrip !== undefined);
  expect(
    direct.map((wire) => wire.roundTrip?.labelRows.map((row) => row.text)),
  ).toEqual([["5", "6"]]);
  expect(wireOf("d->g")).toBeDefined();
});

// 複数行のラベルが、上から下の図の段の間と、左から右の図の高さに収まる（正常系）
test("test_layout_map_when_round_trip_label_rows", async () => {
  // 準備
  const { labelRowsSizeOf } = await import("../../../../src/map/round-trip.ts");
  const { estimateTextWidth } = await loadLayout();
  const lines = Array.from({ length: 4 }, (...[, index]) =>
    index % 2 === 0
      ? `  a -->|依頼 ${String(index)}| b`
      : `  b -->|返却 ${String(index)}| a`,
  );
  for (const direction of ["LR", "TD"]) {
    // 実行
    const layout = await laidWithRules({
      source: [`flowchart ${direction}`, ...lines].join("\n"),
    });
    // 検証
    const rows = defined(layout.wires[0]?.roundTrip).labelRows;
    const { w, h } = labelRowsSizeOf({
      rows,
      measure: (text) => (estimateTextWidth(text) * 11) / 13,
    });
    const rectOf = (id: string): Rect =>
      defined(layout.nodes.find((node) => node.id === id));
    const [a, b] = [rectOf("a"), rectOf("b")];
    expect(rows).toHaveLength(4);
    if (direction === "TD") expect(b.y - (a.y + a.h)).toBeGreaterThanOrEqual(h);
    else {
      expect(b.x - (a.x + a.w)).toBeGreaterThanOrEqual(w);
      expect(a.y + a.h / 2 - h / 2).toBeGreaterThanOrEqual(0);
      expect(layout.height).toBeGreaterThanOrEqual(h);
    }
  }
});

// 構成図の決まりを指定しない図は、四角のまま往復の線をまとめない（正常系）
test("test_layout_map_when_no_rules", async () => {
  // 準備・実行
  const layout = await laid({
    setup: { source: "flowchart LR\n  a{x} --> b\n  b --> a" },
  });
  // 検証
  expect(layout.wires).toHaveLength(2);
  expect(layout.nodes.every((node) => node.outline === undefined)).toBe(true);
});
