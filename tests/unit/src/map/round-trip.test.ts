import { expect, test } from "vitest";
import type { FlowEdge } from "../../../../src/map/flowchart.ts";

/** 往復の線のまとめ方を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadRoundTrip = () => import("../../../../src/map/round-trip.ts");

/** `a->b` の線。`#` の後ろは同じ両端の 2 本目からの番号 */
const edge = (...[id, extra = {}]: [string, Partial<FlowEdge>?]): FlowEdge => {
  const [from = "", to = ""] = id.replace(/#\d+$/, "").split("->");
  return { id, from, to, arrow: "-->", both: false, label: id, ...extra };
};

const lookOf = () => "same";
const NONE = new Set<string>();
/** 1 文字 10px とみなす */
const measure = (text: string) => Array.from(text).length * 10;

// 両方の向きが揃う組のみを、同じ向きの線を含めて記載した順にまとめる（正常系）
test("test_group_round_trips", async () => {
  // 準備
  const { groupRoundTrips } = await loadRoundTrip();
  const edges = [
    edge("b->a"),
    edge("a->c"),
    edge("a->b"),
    edge("a->b#2"),
    edge("a->c#2"),
  ];
  // 実行
  const groups = groupRoundTrips({ edges, lookOf, apart: NONE });
  // 検証
  expect(groups.map((group) => group.map((item) => item.id))).toEqual([
    ["b->a", "a->b", "a->b#2"],
  ]);
});

// 両方の向きを持つ線（正常系）
test("test_group_round_trips_when_both", async () => {
  // 準備
  const { groupRoundTrips } = await loadRoundTrip();
  const idsOf = (edges: FlowEdge[]) =>
    groupRoundTrips({ edges, lookOf, apart: NONE }).map((group) =>
      group.map((item) => item.id),
    );
  // 実行・検証
  expect(idsOf([edge("a->b", { both: true })])).toEqual([]);
  expect(idsOf([edge("a->b", { both: true }), edge("a->b#2")])).toEqual([
    ["a->b", "a->b#2"],
  ]);
  const circles = { ends: { from: "circle", to: "circle" } } as const;
  const [group = []] = groupRoundTrips({
    edges: [edge("a->b", circles), edge("a->b#2", circles)],
    lookOf,
    apart: NONE,
  });
  expect(group.map((item) => item.both)).toEqual([true, true]);
});

// まとめない線（正常系）
test("test_group_round_trips_when_apart", async () => {
  // 準備
  const { groupRoundTrips } = await loadRoundTrip();
  const edges = [edge("a->b"), edge("b->a"), edge("a->a"), edge("a->a#2")];
  // 実行・検証
  expect(groupRoundTrips({ edges, lookOf, apart: new Set(["a->b"]) })).toEqual(
    [],
  );
  expect(
    groupRoundTrips({ edges, lookOf: (item) => item.id, apart: NONE }),
  ).toEqual([]);
  expect(
    groupRoundTrips({ edges, lookOf: () => undefined, apart: NONE }),
  ).toEqual([]);
});

// 閉じたグループへの線の組（正常系）
test("test_pair_closed_wires", async () => {
  // 準備
  const { pairClosedWires } = await loadRoundTrip();
  const wire = (...[id, look = "x"]: [string, string?]) => {
    const [from = "", to = ""] = id.split("->");
    return { id, from, to, look };
  };
  // 実行・検証
  expect(
    pairClosedWires([wire("g->a"), wire("g->b"), wire("a->g"), wire("c->g")]),
  ).toEqual([["g->a", "a->g"]]);
  expect(pairClosedWires([wire("g->a"), wire("a->g", "y")])).toEqual([]);
  expect(
    pairClosedWires([
      { ...wire("g->a"), look: undefined },
      { ...wire("a->g"), look: undefined },
    ]),
  ).toEqual([]);
});

// 線の向き（正常系）
test("test_wire_direction_of", async () => {
  // 準備
  const { wireDirectionOf } = await loadRoundTrip();
  const at = (...[x, y]: [number, number]) => ({ x, y, w: 100, h: 40 });
  // 実行・検証
  const directions = [
    [at(0, 0), at(300, 20), false],
    [at(300, 20), at(0, 0), false],
    [at(0, 0), at(20, 300), false],
    [at(20, 300), at(0, 0), false],
    [at(0, 0), at(300, 0), true],
    [at(0, 300), at(0, 0), true],
  ] as const;
  expect(
    directions.map(([from, to, both]) => wireDirectionOf({ from, to, both })),
  ).toEqual(["right", "left", "down", "up", "horizontal", "vertical"]);
});

// ラベルの行（正常系）
test("test_label_rows_of", async () => {
  // 準備
  const { labelRowsOf } = await loadRoundTrip();
  const members = [
    { ...edge("a->b"), label: "送信する\n内容" },
    { ...edge("b->a"), label: undefined },
    { ...edge("b->a#2"), label: "返却する" },
  ];
  // 実行
  const { labelRows, truncated } = labelRowsOf({
    members,
    directionOf: (member) => (member.from === "a" ? "right" : "left"),
    measure,
    maxWidth: 260,
  });
  // 検証
  expect(labelRows).toEqual([
    { text: "送信する 内容", direction: "right" },
    { text: "返却する", direction: "left" },
  ]);
  expect(truncated).toBe(false);
});

// 幅の上限を超える行のみを省略する（正常系）
test("test_label_rows_of_when_long", async () => {
  // 準備
  const { labelRowsOf, labelRowsSizeOf } = await loadRoundTrip();
  // 実行
  const { labelRows, truncated } = labelRowsOf({
    members: [
      { ...edge("a->b"), label: "あ".repeat(40) },
      { ...edge("b->a"), label: "短い" },
    ],
    directionOf: () => "right",
    measure,
    maxWidth: 260,
  });
  // 検証
  expect(labelRows[0]?.text).toMatch(/^あ+…$/);
  expect(labelRows[1]?.text).toBe("短い");
  expect(truncated).toBe(true);
  const size = labelRowsSizeOf({ rows: labelRows, measure });
  expect(size.w).toBeLessThanOrEqual(260);
  expect(size.w).toBeGreaterThan(240);
});

// 5 行以上（正常系）
test("test_label_rows_of_when_many", async () => {
  // 準備
  const { labelRowsOf } = await loadRoundTrip();
  const rowsOf = (count: number) =>
    labelRowsOf({
      members: Array.from({ length: count }, (...[, index]) =>
        edge(`${index % 2 === 0 ? "a->b" : "b->a"}#${String(index + 1)}`),
      ),
      directionOf: () => "right",
      measure,
      maxWidth: 260,
    });
  // 実行・検証
  expect(rowsOf(4).labelRows).toHaveLength(4);
  expect(rowsOf(4).truncated).toBe(false);
  expect(rowsOf(6).labelRows.map((row) => row.text)).toEqual([
    "a->b#1",
    "b->a#2",
    "a->b#3",
    "ほか 3 件",
  ]);
  expect(rowsOf(6).labelRows[3]?.direction).toBeUndefined();
  expect(rowsOf(6).truncated).toBe(true);
});

// ラベルの札の大きさ（正常系）
test("test_label_rows_size_of", async () => {
  // 準備
  const { labelRowsSizeOf } = await loadRoundTrip();
  // 実行
  const one = labelRowsSizeOf({
    rows: [{ text: "あいう", direction: "right" }],
    measure,
  });
  const two = labelRowsSizeOf({
    rows: [
      { text: "あいう", direction: "right" },
      { text: "あ", direction: "left" },
    ],
    measure,
  });
  const none = labelRowsSizeOf({ rows: [{ text: "あいう" }], measure });
  // 検証
  expect(one.h).toBe(20);
  expect(two).toEqual({ w: one.w, h: 36.5 });
  expect(none.w).toBeLessThan(one.w);
});

// 元の線の ID から、描いた線と向き（正常系）
test("test_drawn_wire_of", async () => {
  // 準備
  const { drawnWireOf } = await loadRoundTrip();
  const wires = [
    { id: "a->c", from: "a" },
    {
      id: "a->b",
      from: "a",
      roundTrip: {
        members: [edge("a->b"), edge("b->a"), edge("b->a#2", { both: true })],
        labelRows: [],
        truncated: false,
      },
    },
  ];
  // 実行・検証
  const results = ["a->c", "a->b", "b->a", "b->a#2", "x->y"].map((edgeId) =>
    drawnWireOf({ wires, edgeId }),
  );
  expect(results).toEqual([
    { wire: "a->c", direction: "forward" },
    { wire: "a->b", direction: "forward" },
    { wire: "a->b", direction: "backward" },
    { wire: "a->b", direction: "both" },
    undefined,
  ]);
});
