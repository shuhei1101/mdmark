import { expect, test } from "vitest";
import type {
  MermaidShape,
  NodeMarks,
} from "../../../../src/map/node-outline.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";

/** ノードの輪郭の計算を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadOutline = () => import("../../../../src/map/node-outline.ts");

const NO_MARKS: NodeMarks = { info: false, badge: false };
const BOTH_MARKS: NodeMarks = { info: true, badge: true };

/** 四角で描く場合の大きさ（名前の文字の範囲から求める。幅の下限は 120px） */
const baseOf = ({ w, h }: { w: number; h: number }) => ({
  w: Math.max(120, w + 41),
  h: Math.max(62, h + 44),
});

/** 文字の範囲（1 文字・1 行・2 行・5 行・種類の行だけが広い） */
const CONTENTS = [
  { w: 13, h: 18 },
  { w: 100, h: 18 },
  { w: 179, h: 36 },
  { w: 179, h: 90 },
  { w: 60, h: 33 },
];

/** 名前と別名を持つ形状の名前（正常系） */
test("test_mermaid_shape_of", async () => {
  // 準備
  const { MERMAID_SHAPES, mermaidShapeOf } = await loadOutline();
  const aliases: Record<string, string> = {
    process: "rect",
    event: "rounded",
    pill: "stadium",
    subroutine: "fr-rect",
    db: "cyl",
    "data-store": "datastore",
    directory: "folder",
    question: "diam",
    prepare: "hex",
    "in-out": "lean-r",
    "out-in": "lean-l",
    priority: "trap-b",
    "inv-trapezoid": "trap-t",
    "double-circle": "dbl-circ",
    card: "notch-rect",
    "shaded-process": "lin-rect",
    start: "sm-circ",
    stop: "fr-circ",
    join: "fork",
    collate: "hourglass",
    comment: "brace",
    "lightning-bolt": "bolt",
    document: "doc",
    das: "h-cyl",
    disk: "lin-cyl",
    display: "curv-trap",
    extract: "tri",
    junction: "f-circ",
    "loop-limit": "notch-pent",
    "manual-file": "flip-tri",
    "manual-input": "sl-rect",
    documents: "docs",
    procs: "st-rect",
    "stored-data": "bow-rect",
    summary: "cross-circ",
    "tagged-document": "tag-doc",
    "tagged-process": "tag-rect",
    "paper-tape": "flag",
    "lined-document": "lin-doc",
  };
  // 実行・検証
  expect(MERMAID_SHAPES).toHaveLength(53);
  expect(MERMAID_SHAPES.map(mermaidShapeOf)).toEqual([...MERMAID_SHAPES]);
  for (const [alias, name] of Object.entries(aliases))
    expect(mermaidShapeOf(alias), alias).toBe(name);
});

// 知らない名前（異常系）
test("test_mermaid_shape_of_when_unknown", async () => {
  // 準備
  const { mermaidShapeOf } = await loadOutline();
  // 実行・検証
  for (const name of ["", "no-such-shape", "constructor", "toString"])
    expect(mermaidShapeOf(name), name).toBeUndefined();
});

// 名前を図に描かない形状（正常系）
test("test_is_unnamed_shape", async () => {
  // 準備
  const { MERMAID_SHAPES, isUnnamedShape } = await loadOutline();
  // 実行・検証
  expect(MERMAID_SHAPES.filter(isUnnamedShape)).toEqual([
    "sm-circ",
    "fr-circ",
    "f-circ",
    "cross-circ",
    "fork",
    "hourglass",
    "bolt",
  ]);
});

/** 文字の範囲・マーカーの有無の組 */
const FITS = CONTENTS.flatMap((content) =>
  [NO_MARKS, BOTH_MARKS].map((marks) => ({ content, marks })),
);

/** 形状ごとの、余白の内側での文字の上下の位置（0 は上、1 は下。省くと中央） */
const VERTICAL: Partial<Record<MermaidShape, number>> = {
  tri: 1,
  "flip-tri": 0,
};

// 文字の範囲の四隅が輪郭の内側に収まる（正常系）
test("test_outline_size_of", async () => {
  // 準備
  const {
    MERMAID_SHAPES,
    isInsideOutline,
    isUnnamedShape,
    nodeOutlineOf,
    outlineSizeOf,
  } = await loadOutline();
  const named = MERMAID_SHAPES.filter((shape) => !isUnnamedShape(shape));
  const cases = named.flatMap((shape) =>
    FITS.map((fit) => ({ shape, ...fit })),
  );
  for (const { shape, content, marks } of cases) {
    // 実行
    const size = outlineSizeOf({
      shape,
      content,
      marks,
      direction: "LR",
      base: baseOf(content),
    });
    // 検証
    const node = { shape, w: size.w, h: size.h };
    const { padding, centered } = nodeOutlineOf({ node, marks });
    const [top, right, bottom, left] = padding;
    const room = {
      x: size.w - left - right - content.w,
      y: size.h - top - bottom - content.h,
    };
    const label = `${shape} ${JSON.stringify({ content, marks, size })}`;
    expect(Math.min(room.x, room.y), label).toBeGreaterThanOrEqual(0);
    const x = left + (centered ? room.x / 2 : 0);
    const y = top + room.y * (VERTICAL[shape] ?? 0.5);
    const corners: Array<[number, number]> = [
      [x, y],
      [x + content.w, y],
      [x, y + content.h],
      [x + content.w, y + content.h],
    ];
    // 人は、頭と肩の下に名前を配置し、輪郭で囲まない
    if (shape !== "person")
      expect(
        corners.filter((point) => !isInsideOutline({ node, point })),
        label,
      ).toEqual([]);
  }
});

// 分岐はひし形で、幅の下限を持ち、名前に合わせて広がる（正常系）
test("test_outline_size_of_when_decision", async () => {
  // 準備
  const { nodeOutlineOf, outlineSizeOf } = await loadOutline();
  const sizeOf = (content: { w: number; h: number }) =>
    outlineSizeOf({
      shape: "diam",
      content,
      marks: NO_MARKS,
      direction: "LR",
      base: baseOf(content),
    });
  // 実行
  const short = sizeOf({ w: 13, h: 18 });
  const long = sizeOf({ w: 179, h: 54 });
  // 検証
  expect(short).toEqual({ w: 120, h: 72, wireAt: 36 });
  expect(long.w).toBeGreaterThan(short.w);
  expect(long.h).toBeGreaterThan(short.h);
  const outline = nodeOutlineOf({
    node: { shape: "diam", w: 120, h: 72 },
    marks: NO_MARKS,
  });
  expect(outline.face).toBe("M60,0 L120,36 L60,72 L0,36 Z");
  expect(outline).toMatchObject({
    bordered: true,
    centered: true,
    clear: false,
    unnamed: false,
  });
});

// 名前を描かない形状の大きさは名前で変わらず、fork は図の向きと直交する（正常系）
test("test_outline_size_of_when_unnamed", async () => {
  // 準備
  const { outlineSizeOf } = await loadOutline();
  const sizeOf = ({
    shape,
    direction,
    w,
  }: {
    shape: MermaidShape;
    direction: "LR" | "TB";
    w: number;
  }) =>
    outlineSizeOf({
      shape,
      content: { w, h: 18 },
      marks: NO_MARKS,
      direction,
      base: baseOf({ w, h: 18 }),
    });
  // 実行・検証
  for (const shape of ["sm-circ", "bolt", "hourglass"] as const)
    expect(sizeOf({ shape, direction: "LR", w: 13 })).toEqual(
      sizeOf({ shape, direction: "TB", w: 179 }),
    );
  const across = sizeOf({ shape: "fork", direction: "LR", w: 100 });
  const down = sizeOf({ shape: "fork", direction: "TB", w: 100 });
  expect(across.h).toBeGreaterThan(across.w);
  expect(down.w).toBeGreaterThan(down.h);
});

// 人の線をつなぐ高さは、名前の行数によらない（正常系）
test("test_outline_size_of_when_person", async () => {
  // 準備
  const { outlineSizeOf } = await loadOutline();
  const sizeOf = (h: number) =>
    outlineSizeOf({
      shape: "person",
      content: { w: 80, h },
      marks: NO_MARKS,
      direction: "LR",
      base: baseOf({ w: 80, h }),
    });
  // 実行
  const [one, three] = [sizeOf(18), sizeOf(54)];
  // 検証
  expect(three.h - one.h).toBe(36);
  expect(three.wireAt).toBe(one.wireAt);
  expect(one.wireAt).toBeLessThan(one.h / 2);
});

// 枠線を持たない形状と、面を塗らない形状（正常系）
test("test_node_outline_of", async () => {
  // 準備
  const { MERMAID_SHAPES, nodeOutlineOf } = await loadOutline();
  const outlineOf = (shape: MermaidShape) =>
    nodeOutlineOf({ node: { shape, w: 160, h: 100 }, marks: NO_MARKS });
  // 実行・検証
  const pick = (...[key, value]: ["bordered" | "clear", boolean]) =>
    MERMAID_SHAPES.filter((shape) => outlineOf(shape)[key] === value);
  expect(pick("bordered", false)).toEqual([
    "datastore",
    "text",
    "brace",
    "brace-r",
    "braces",
  ]);
  expect(pick("clear", true)).toEqual(["text", "brace", "brace-r", "braces"]);
  expect(outlineOf("st-rect").back).toHaveLength(2);
  expect(outlineOf("dbl-circ").lines).toHaveLength(1);
  expect(outlineOf("fr-circ").solid).toHaveLength(1);
  expect(outlineOf("fork").unnamed).toBe(true);
  expect(outlineOf("fork").padding).toEqual([0, 0, 0, 0]);
  for (const shape of MERMAID_SHAPES)
    for (const d of [outlineOf(shape).face, outlineOf(shape).ring])
      expect(d, shape).not.toContain("NaN");
});

// マーカーとバッジ: 右上が輪郭の内側にある形状は位置を持たず、ほかは輪郭の右上の外側に、バッジ・マーカーの順に並ぶ（正常系）
test("test_place_node_marks", async () => {
  // 準備
  const { isInsideOutline, markRectsOf, placeNodeMarks } = await loadOutline();
  const nodeOf = (shape: MermaidShape) => ({ shape, w: 140, h: 100 });
  // 実行・検証
  for (const shape of ["rect", "rounded", "fr-rect", "doc"] as const)
    expect(
      placeNodeMarks({ node: nodeOf(shape), marks: BOTH_MARKS }),
      shape,
    ).toEqual({
      info: undefined,
      badge: undefined,
      overhang: { top: 0, right: 0 },
    });
  for (const shape of ["diam", "circle", "tri", "person"] as const) {
    const node = nodeOf(shape);
    const placed = placeNodeMarks({ node, marks: BOTH_MARKS });
    const info = defined(placed.info);
    const badge = defined(placed.badge);
    expect(badge[0], shape).toBeLessThan(info[0]);
    const rects = markRectsOf({ node, marks: BOTH_MARKS });
    expect(rects, shape).toHaveLength(2);
    for (const rect of rects) {
      // 左下の角（輪郭に最も近い角）が輪郭の外側にある。人は頭の右にある
      if (shape === "person") {
        expect(rect.x).toBeGreaterThan(node.w / 2 + 11);
        expect(rect.y + rect.h).toBeLessThan(46);
        continue;
      }
      expect(
        isInsideOutline({ node, point: [rect.x, rect.y + rect.h] }),
        shape,
      ).toBe(false);
      expect(rect.y, shape).toBeGreaterThanOrEqual(-placed.overhang.top);
      expect(rect.x + rect.w, shape).toBeLessThanOrEqual(
        node.w + placed.overhang.right,
      );
    }
  }
});

// マーカーとバッジを持たないノードと、マーカーを付けない形状（正常系）
test("test_place_node_marks_when_absent", async () => {
  // 準備
  const { placeNodeMarks } = await loadOutline();
  const none = { top: 0, right: 0 };
  // 実行・検証
  expect(
    placeNodeMarks({
      node: { shape: "diam", w: 120, h: 72 },
      marks: NO_MARKS,
    }),
  ).toEqual({ info: undefined, badge: undefined, overhang: none });
  const small = placeNodeMarks({
    node: { shape: "sm-circ", w: 18, h: 18 },
    marks: BOTH_MARKS,
  });
  expect(small.info).toBeUndefined();
  expect(small.badge).toBeDefined();
});

// 線の端を輪郭に接する位置へ動かす（正常系）
test("test_attach_to_outlines", async () => {
  // 準備
  const { attachToOutlines } = await loadOutline();
  const from = { shape: "diam" as const, x: 0, y: 0, w: 120, h: 80 };
  const to = { shape: "lean-r" as const, x: 200, y: 0, w: 120, h: 80 };
  // 実行
  const middle = attachToOutlines({
    points: [
      [120, 40],
      [200, 40],
    ],
    from,
    to,
  });
  const shifted = attachToOutlines({
    points: [
      [120, 60],
      [200, 60],
    ],
    from,
    to,
  });
  // 検証: ひし形の右の頂点と、平行四辺形の斜めの辺の中ほど
  expect(middle[0]).toEqual([120, 40]);
  expect(middle[1]?.[0]).toBeCloseTo(207, 5);
  // 検証: 中央から 20px 下では、斜めの辺まで延ばす
  expect(shifted[0]?.[0]).toBeCloseTo(90, 5);
  expect(shifted[0]?.[1]).toBe(60);
  expect(shifted[1]?.[0]).toBeCloseTo(203.5, 5);
});

// 輪郭の内側に入る折れ点を省き、輪郭を持たない端は動かさない（正常系）
test("test_attach_to_outlines_when_covered_bend", async () => {
  // 準備
  const { attachToOutlines } = await loadOutline();
  const node = { shape: "st-rect" as const, x: 0, y: 0, w: 140, h: 80 };
  // 実行
  const bent = attachToOutlines({
    points: [
      [60, 40],
      [120, 40],
      [120, 200],
    ],
    from: node,
    to: undefined,
  });
  const group = attachToOutlines({
    points: [
      [10, 10],
      [50, 10],
    ],
    from: undefined,
    to: undefined,
  });
  // 検証
  expect(bent).toHaveLength(2);
  expect(bent[0]?.[0]).toBe(120);
  expect(bent[0]?.[1]).toBeCloseTo(80, 5);
  expect(bent[1]).toEqual([120, 200]);
  expect(group).toEqual([
    [10, 10],
    [50, 10],
  ]);
});
