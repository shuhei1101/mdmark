import { expect, test } from "vitest";
import { MINDMAP } from "../../helpers/map.ts";

/** マインドマップの配置を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLayout = () => import("../../../../src/map/mindmap-layout.ts");
const loadMindmap = () => import("../../../../src/map/mindmap.ts");

/** 全ての項目の大きさを 100 × 40 にしてモックのマインドマップを配置する */
const layoutMock = async ({
  arrange,
  collapsed,
}: {
  arrange?: "tidy" | "radial";
  collapsed?: string[];
}) => {
  const { layoutMindmap } = await loadLayout();
  const { parseMindmap } = await loadMindmap();
  const mindmap = parseMindmap(MINDMAP);
  const sizes = new Map(
    mindmap.items.map((item) => [item.stateKey, { width: 100, height: 40 }]),
  );
  const layout = layoutMindmap({
    mindmap,
    arrange: arrange ?? "tidy",
    collapsed: new Set(collapsed ?? []),
    sizes,
  });
  /** 表示する文字の項目の配置（同じ文字は最初の項目。描いていなければ undefined） */
  const find = (label: string) => {
    const item = mindmap.items.find((entry) => entry.label === label);
    return layout.items.find((entry) => entry.stateKey === item?.stateKey);
  };
  /** 表示する文字の項目の配置（描いていなければ失敗する） */
  const placed = (label: string) => {
    const found = find(label);
    if (found === undefined) throw new Error(`${label} を描いていません`);
    return found;
  };
  /** 項目の親の stateKey（根は undefined） */
  const parentOf = (stateKey: string) => {
    const order = mindmap.items.find(
      (item) => item.stateKey === stateKey,
    )?.parent;
    return mindmap.items.find((item) => item.order === order)?.stateKey;
  };
  return { mindmap, layout, find, placed, parentOf };
};

/** 曲線の始点と終点 */
const endsOf = (d: string) => {
  const numbers = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
  return {
    start: [numbers[0], numbers[1]],
    end: [numbers.at(-2), numbers.at(-1)],
  };
};

/** 項目の縦の中央 */
const middle = (item: { y: number; height: number }) =>
  item.y + item.height / 2;

/** 2 つの矩形が重なるか */
const overlaps = ({
  a,
  b,
}: {
  a: { x: number; y: number; width: number; height: number };
  b: { x: number; y: number; width: number; height: number };
}) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

// 根を左端に配置し、子を右へ並べる（正常系）
test("test_layout_mindmap", async () => {
  // 準備
  const { MINDMAP_LAYOUT } = await loadLayout();
  // 実行
  const { layout, placed, parentOf } = await layoutMock({ arrange: "tidy" });
  // 検証
  expect(layout.items).toHaveLength(14);
  expect(layout.curves).toHaveLength(13);
  const root = placed("企画の論点");
  expect(root.side).toBe("root");
  expect(root.x).toBeCloseTo(MINDMAP_LAYOUT.margin);
  const others = layout.items.filter((item) => item !== root);
  expect(others.every((item) => item.side === "right")).toBe(true);
  const rightOfParent = others.filter((item) => {
    const parent = layout.items.find(
      (entry) => entry.stateKey === parentOf(item.stateKey),
    );
    return parent !== undefined && item.x > parent.x;
  });
  expect(rightOfParent).toHaveLength(others.length);
  const children = ["目的", "体制", "予算", "スケジュール"].map((label) =>
    placed(label),
  );
  const tops = children.map((item) => item.y);
  expect(tops).toEqual([...tops].sort((...[a, b]) => a - b));
  expect(new Set(tops).size).toBe(tops.length);
  expect(middle(placed("目的"))).toBeCloseTo(
    (middle(placed("利用者を増やす")) +
      middle(placed("継続して使ってもらう"))) /
      2,
  );
  expect(children.map((item) => item.color)).toEqual([
    "blue",
    "green",
    "orange",
    "purple",
  ]);
  const overlapping = layout.items.flatMap((...[first, index]) =>
    layout.items
      .slice(index + 1)
      .filter((second) => overlaps({ a: first, b: second }))
      .map((second) => `${first.stateKey}・${second.stateKey}`),
  );
  expect(overlapping).toEqual([]);
});

// 根を中央に配置し、枝を左右に振り分ける（正常系）
test("test_layout_mindmap_when_radial", async () => {
  // 準備・実行
  const { layout, placed } = await layoutMock({ arrange: "radial" });
  // 検証
  expect(layout.items).toHaveLength(14);
  expect(layout.curves).toHaveLength(13);
  const root = placed("企画の論点");
  expect(root.side).toBe("root");
  expect(placed("目的").side).toBe("right");
  expect(placed("体制").side).toBe("left");
  const right = layout.items.filter((item) => item.side === "right");
  const left = layout.items.filter((item) => item.side === "left");
  expect(right.every((item) => item.x > root.x)).toBe(true);
  expect(left.every((item) => item.x < root.x)).toBe(true);
  expect(placed("利用者を増やす").y).toBeLessThan(
    placed("継続して使ってもらう").y,
  );
});

// 閉じた枝（正常系）
test("test_layout_mindmap_when_collapsed", async () => {
  // 準備
  const opened = await layoutMock({ arrange: "tidy" });
  // 実行
  const { layout, find, placed } = await layoutMock({
    arrange: "tidy",
    collapsed: ["体制"],
  });
  // 検証
  expect(layout.items).toHaveLength(11);
  expect(find("人手が足りない")).toBeUndefined();
  expect(placed("体制")).toMatchObject({ descendants: 3, hasChildren: true });
  expect(placed("予算").y).toBeLessThan(opened.placed("予算").y);
});

// 曲線の始点と終点（正常系）
test("test_layout_mindmap_when_curves", async () => {
  // 準備・実行
  const tidy = await layoutMock({ arrange: "tidy" });
  const radial = await layoutMock({ arrange: "radial" });
  // 検証
  const curveOf = ({
    layout,
    from,
    to,
  }: {
    layout: { curves: Array<{ from: string; to: string; d: string }> };
    from: string;
    to: string;
  }) =>
    endsOf(
      String(
        layout.curves.find((curve) => curve.from === from && curve.to === to)
          ?.d,
      ),
    );
  const root = tidy.placed("企画の論点");
  const purpose = tidy.placed("目的");
  const grow = tidy.placed("利用者を増やす");
  const first = curveOf({
    layout: tidy.layout,
    from: root.stateKey,
    to: purpose.stateKey,
  });
  expect(first.start[0]).toBeCloseTo(root.x + root.width);
  expect(first.start[1]).toBeCloseTo(middle(root));
  const second = curveOf({
    layout: tidy.layout,
    from: purpose.stateKey,
    to: grow.stateKey,
  });
  expect(second.start[0]).toBeCloseTo(purpose.x + purpose.width);
  expect(second.start[1]).toBeCloseTo(middle(purpose));
  expect(second.end[0]).toBeCloseTo(grow.x);
  expect(second.end[1]).toBeCloseTo(middle(grow));
  const team = radial.placed("体制");
  const issue = radial.layout.items.find(
    (item) =>
      radial.parentOf(item.stateKey) === team.stateKey && item.side === "left",
  );
  expect(issue).toBeDefined();
  if (issue === undefined) return;
  const third = curveOf({
    layout: radial.layout,
    from: team.stateKey,
    to: issue.stateKey,
  });
  expect(third.start[0]).toBeCloseTo(team.x);
  expect(third.start[1]).toBeCloseTo(middle(team));
  expect(third.end[0]).toBeCloseTo(issue.x + issue.width);
  expect(third.end[1]).toBeCloseTo(middle(issue));
});

// 枝ごとの色（正常系）
test("test_mindmap_branch_color", async () => {
  // 準備
  const { mindmapBranchColor } = await loadLayout();
  const { parseMindmap } = await loadMindmap();
  const mindmap = parseMindmap(MINDMAP);
  const seven = parseMindmap(
    `mindmap\n  root\n${["A", "B", "C", "D", "E", "F", "G"].map((label) => `    ${label}`).join("\n")}\n`,
  );
  const byLabel = (label: string) =>
    mindmap.items.find((item) => item.label === label);
  // 実行
  const colors = [mindmap.root, byLabel("目的"), byLabel("人手が足りない")].map(
    (item) => (item ? mindmapBranchColor({ mindmap, item }) : "none"),
  );
  const seventh = seven.items.find((item) => item.label === "G");
  // 検証
  expect(colors).toEqual([undefined, "blue", "green"]);
  expect(
    seventh ? mindmapBranchColor({ mindmap: seven, item: seventh }) : "none",
  ).toBe("blue");
});
