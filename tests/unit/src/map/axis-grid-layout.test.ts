import { expect, test } from "vitest";
import {
  BLOCK,
  GANTT,
  GIT_GRAPH,
  JOURNEY,
  TIMELINE,
} from "../../helpers/map.ts";

/** 軸と格子の配置を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLayout = () => import("../../../../src/map/axis-grid-layout.ts");
const loadAxisGrid = () => import("../../../../src/map/axis-grid.ts");

/** 見つかった値を返し、無ければテストを失敗させる */
const present = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error("配置が見つかりません");
  return value;
};

/** 読み取って配置する */
const layOut = async ({
  kind,
  source,
  entered,
  collapsed,
  selected,
}: {
  kind: "gantt" | "timeline" | "gitGraph" | "journey" | "block";
  source: string;
  entered?: string;
  collapsed?: string[];
  selected?: { kind: "item" | "branch" | "actor"; key: string };
}) => {
  const { parseAxisGrid } = await loadAxisGrid();
  const { layoutAxisGrid } = await loadLayout();
  const grid = parseAxisGrid({ kind, source });
  const layout = layoutAxisGrid({
    grid,
    entered,
    collapsed: new Set(collapsed ?? []),
    today: "2026-11-12",
    selected,
  });
  const keyOf = (label: string) =>
    grid.items.find((item) => item.label === label || item.id === label)
      ?.stateKey;
  const placed = (label: string) =>
    layout.items.find(
      (item) => item.stateKey === keyOf(label) || item.stateKey === label,
    );
  return { grid, layout, placed };
};

// 日付の軸（正常系）
test("test_layout_axis_grid_when_gantt", async () => {
  // 準備・実行
  const { layout, placed } = await layOut({ kind: "gantt", source: GANTT });
  const off = await layOut({
    kind: "gantt",
    source: GANTT.replace(
      "excludes weekends",
      "excludes weekends\n  todayMarker off",
    ),
  });
  // 検証
  const req = placed("要件を決める");
  const des = placed("設計する");
  expect(des?.x).toBe((req?.x ?? 0) + (req?.width ?? 0));
  expect(layout.ticks[0]?.value).toBe("2026-11-02");
  const tick = layout.ticks.find((item) => item.value === "2026-11-12");
  expect(layout.today).toBe(tick?.x);
  expect(off.layout.today).toBeUndefined();
});

// 閉じた section と中へ入った section（正常系）
test("test_layout_axis_grid_when_gantt_collapsed_entered", async () => {
  // 準備
  const whole = await layOut({ kind: "gantt", source: GANTT });
  // 実行
  const closed = await layOut({
    kind: "gantt",
    source: GANTT,
    collapsed: ["開発"],
  });
  const entered = await layOut({
    kind: "gantt",
    source: GANTT,
    entered: "s3",
  });
  // 検証
  const dev = closed.layout.items.find((item) => item.stateKey === "開発");
  expect(dev).toMatchObject({ shape: "collapsed", count: 2 });
  expect(closed.layout.ticks).toEqual(whole.layout.ticks);
  expect(entered.layout.items).toHaveLength(2);
  expect(entered.layout.ticks[0]?.value).toBe("2026-11-09");
  expect(entered.layout.ticks.at(-1)?.value).toBe("2026-11-17");
});

// 記載順の軸と閉じた section（正常系）
test("test_layout_axis_grid_when_timeline", async () => {
  // 準備
  const { AXIS_GRID_LAYOUT } = await loadLayout();
  // 実行
  const open = await layOut({ kind: "timeline", source: TIMELINE });
  const closed = await layOut({
    kind: "timeline",
    source: TIMELINE,
    collapsed: ["記法を作る"],
  });
  // 検証
  const xs = [
    "2026-04",
    "2026-05",
    "2026-06",
    "2026-08",
    "2026-10",
    "2026-11",
  ].map((label) => open.placed(label)?.x ?? Number.NaN);
  for (let index = 1; index < xs.length; index += 1) {
    expect((xs[index] ?? 0) - (xs[index - 1] ?? 0)).toBe(AXIS_GRID_LAYOUT.step);
  }
  const first = closed.placed("2026-04")?.x ?? 0;
  expect(closed.placed("2026-08")?.x).toBe(first + AXIS_GRID_LAYOUT.step * 2);
});

// ブランチの線（正常系）
test("test_layout_axis_grid_when_git_graph", async () => {
  // 準備・実行
  const { grid, layout, placed } = await layOut({
    kind: "gitGraph",
    source: GIT_GRAPH,
  });
  // 検証
  const lanes = layout.lanes.filter((lane) => lane.kind === "branch");
  expect(lanes.map((lane) => lane.key)).toEqual(["main", "develop", "feat"]);
  const xs = grid.items.map(
    (item) =>
      layout.items.find((placedItem) => placedItem.stateKey === item.stateKey)
        ?.x ?? Number.NaN,
  );
  for (let index = 1; index < xs.length; index += 1) {
    expect(xs[index]).toBeGreaterThan(xs[index - 1] ?? 0);
  }
  const axis = placed("axis");
  const feat = lanes.find((lane) => lane.key === "feat");
  expect((axis?.y ?? 0) + (axis?.height ?? 0) / 2).toBe(feat?.y);
});

// 点数の高さと人の線（正常系）
test("test_layout_axis_grid_when_journey", async () => {
  // 準備・実行
  const selected = await layOut({
    kind: "journey",
    source: JOURNEY,
    selected: { kind: "actor", key: "AI" },
  });
  const closed = await layOut({
    kind: "journey",
    source: JOURNEY,
    collapsed: ["点検する"],
  });
  // 検証
  const ys = selected.layout.items.map((item) => item.y);
  expect(selected.placed("文書を開く")?.y).toBe(Math.min(...ys));
  expect(selected.placed("ずれを直す")?.y).toBe(Math.max(...ys));
  const actorLane = selected.layout.lanes.find(
    (lane) => lane.kind === "actor" && lane.key === "AI",
  );
  expect(actorLane?.members).toHaveLength(3);
  const check = closed.layout.items.find(
    (item) => item.stateKey === "点検する",
  );
  expect(check?.y).toBe(closed.placed("記法を調べる")?.y);
});

// 格子と閉じた入れ子（正常系）
test("test_layout_axis_grid_when_block", async () => {
  // 準備
  const { AXIS_GRID_LAYOUT } = await loadLayout();
  // 実行
  const open = await layOut({ kind: "block", source: BLOCK });
  const closed = await layOut({
    kind: "block",
    source: BLOCK,
    collapsed: ["core"],
  });
  // 検証
  const page = present(open.placed("page"));
  const cdn = present(open.placed("cdn"));
  expect(page.width).toBeGreaterThan(cdn.width * 2);
  expect(open.placed("mdmark")?.x).toBe(page.x);
  const openCore = present(
    open.layout.frames.find((frame) => frame.key === "core"),
  );
  expect(openCore.x).toBe(cdn.x);
  expect(
    closed.layout.items.find((item) => item.stateKey === "core"),
  ).toMatchObject({ width: openCore.width, height: AXIS_GRID_LAYOUT.row });
  expect(closed.placed("doc")?.x).toBe(open.placed("doc")?.x);
});

// 改行を持つ期間と出来事（正常系）
test("test_layout_axis_grid_when_timeline_line_breaks", async () => {
  // 準備・実行
  const { placed } = await layOut({
    kind: "timeline",
    source: "timeline\n  期間の一<br>期間の二 : 一<br>二<br>三 : 出来事\n",
  });
  // 検証
  expect(present(placed("期間の一\n期間の二")).height).toBe(42);
  const first = present(placed("一\n二\n三"));
  expect(first.height).toBe(65);
  expect(present(placed("出来事")).y).toBeGreaterThan(first.y + first.height);
});

// 改行を持つ commit の ID（正常系）
test("test_layout_axis_grid_when_git_graph_line_breaks", async () => {
  // 準備・実行
  const { layout } = await layOut({
    kind: "gitGraph",
    source:
      'gitGraph\n  commit id: "印の一<br>印の二"\n  branch dev\n  commit id: "map"\n',
  });
  // 検証
  const [main, dev] = layout.lanes;
  expect(present(dev).y - present(main).y).toBe(79);
});

// 改行を持つタスク名（正常系）
test("test_layout_axis_grid_when_journey_line_breaks", async () => {
  // 準備・実行
  const source = (name: string) =>
    `journey\n  ${name}: 3: 作成者\n  図を書く: 4: 作成者\n`;
  const two = await layOut({
    kind: "journey",
    source: source("記法を<br>調べる"),
  });
  const one = await layOut({ kind: "journey", source: source("記法を調べる") });
  // 検証
  expect(two.layout.height - one.layout.height).toBe(16);
  const positions = ({ layout }: typeof one) =>
    layout.items.map(({ x, y, width, height }) => ({ x, y, width, height }));
  expect(positions(two)).toEqual(positions(one));
});

// 改行を持つブロックと線のラベル（正常系）
test("test_layout_axis_grid_when_block_line_breaks", async () => {
  // 準備・実行
  const { placed } = await layOut({
    kind: "block",
    source:
      'block-beta\n  columns 1\n  a["箱の一<br>箱の二"]\n  b["保存先"]\n  a -- "線の一<br>線の二" --> b\n',
  });
  // 検証
  const a = present(placed("a"));
  expect(a.height).toBe(42);
  expect(present(placed("b")).y - (a.y + a.height)).toBe(52);
});

// 改行を持つブロックと同じ行のブロック（正常系）
test("test_layout_axis_grid_when_block_row_line_breaks", async () => {
  // 準備・実行
  const { placed } = await layOut({
    kind: "block",
    source:
      'block-beta\n  columns 2\n  a["箱の一<br>箱の二"] b["隣の箱"]\n  c["下の箱"] d["下の隣"]\n  b --> c\n',
  });
  // 検証
  const [a, b, c, d] = ["a", "b", "c", "d"].map((key) => present(placed(key)));
  expect([a?.height, b?.height]).toEqual([42, 42]);
  expect([c?.height, d?.height]).toEqual([32, 32]);
});
