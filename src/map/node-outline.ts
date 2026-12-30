import type { MdmarkNodeOutline } from "../diagram/definition.ts";
import { defined, oneOf } from "../shared/narrow.logic.ts";
import type { Direction } from "./flowchart.ts";

/** Mermaid のノードの形状の短い名前 */
export const MERMAID_SHAPES = [
  "rect",
  "rounded",
  "stadium",
  "circle",
  "fr-rect",
  "cyl",
  "hex",
  "odd",
  "diam",
  "lean-r",
  "lean-l",
  "trap-b",
  "trap-t",
  "dbl-circ",
  "notch-rect",
  "lin-rect",
  "div-rect",
  "win-pane",
  "tag-rect",
  "st-rect",
  "bow-rect",
  "sl-rect",
  "curv-trap",
  "notch-pent",
  "delay",
  "tri",
  "flip-tri",
  "doc",
  "docs",
  "lin-doc",
  "tag-doc",
  "flag",
  "h-cyl",
  "lin-cyl",
  "datastore",
  "folder",
  "bucket",
  "console",
  "browser",
  "person",
  "cloud",
  "bang",
  "text",
  "brace",
  "brace-r",
  "braces",
  "sm-circ",
  "fr-circ",
  "f-circ",
  "cross-circ",
  "fork",
  "hourglass",
  "bolt",
] as const;

/** Mermaid のノードの形状 */
export type MermaidShape = (typeof MERMAID_SHAPES)[number];

/** 点（px） */
export type OutlinePoint = [number, number];

/** 描いて測った、種類の行と名前を合わせた範囲の大きさ（px） */
export type NodeContent = { w: number; h: number };

/** ノードに付ける、説明のマーカーと変更のバッジ */
export type NodeMarks = { info: boolean; badge: boolean };

/** 形状の種類と、大きさを決めたノード */
export type OutlinedNode = {
  shape: MermaidShape;
  w: number;
  h: number;
};

/** 文字が収まるノードの大きさ */
export type OutlineSize = {
  w: number;
  h: number;
  /** 左右の辺につなぐ線の、ノードの上端からの高さ（人は名前の行数によらず肩の高さ） */
  wireAt: number;
};

/** マーカーとバッジの左上の位置（ノードの左上から）と、ノードの矩形から上と右へ出る幅 */
export type MarkPlacement = {
  info: OutlinePoint | undefined;
  badge: OutlinePoint | undefined;
  overhang: { top: number; right: number };
};

/** 短い名前から、Mermaid の別名 */
const SHAPE_ALIASES: Partial<Record<MermaidShape, string>> = {
  rect: "proc process rectangle",
  rounded: "event",
  stadium: "terminal pill",
  "fr-rect": "subprocess subproc framed-rectangle subroutine",
  diam: "decision diamond question",
  hex: "hexagon prepare",
  circle: "circ",
  "dbl-circ": "double-circle",
  "lean-r": "lean-right in-out",
  "lean-l": "lean-left out-in",
  "trap-b": "priority trapezoid-bottom trapezoid",
  "trap-t": "manual trapezoid-top inv-trapezoid",
  cyl: "db database cylinder",
  "h-cyl": "das horizontal-cylinder",
  "lin-cyl": "disk lined-cylinder",
  datastore: "data-store",
  "bow-rect": "stored-data bow-tie-rectangle",
  "win-pane": "internal-storage window-pane",
  doc: "document",
  docs: "documents st-doc stacked-document",
  "lin-doc": "lined-document",
  "tag-doc": "tagged-document",
  flag: "paper-tape",
  folder: "directory",
  "notch-rect": "card notched-rectangle",
  "st-rect": "procs processes stacked-rectangle",
  "lin-rect": "lined-rectangle lined-process lin-proc shaded-process",
  "div-rect": "div-proc divided-rectangle divided-process",
  "tag-rect": "tagged-rectangle tag-proc tagged-process",
  "sl-rect": "manual-input sloped-rectangle",
  "notch-pent": "loop-limit notched-pentagon",
  "curv-trap": "curved-trapezoid display",
  delay: "half-rounded-rectangle",
  tri: "extract triangle",
  "flip-tri": "manual-file flipped-triangle",
  brace: "comment brace-l",
  "sm-circ": "start small-circle",
  "fr-circ": "stop framed-circle",
  "f-circ": "junction filled-circle",
  "cross-circ": "summary crossed-circle",
  fork: "join",
  hourglass: "collate",
  bolt: "com-link lightning-bolt",
};

const SHAPE_NAMES = new Map<string, MermaidShape>(
  MERMAID_SHAPES.flatMap((shape) =>
    [shape, ...(SHAPE_ALIASES[shape] ?? "").split(" ")]
      .filter((name) => name !== "")
      .map((name): [string, MermaidShape] => [name, shape]),
  ),
);

/** `@{ shape: … }` の名前か別名から形状。知らない名前は `undefined` */
export const mermaidShapeOf = (name: string): MermaidShape | undefined =>
  SHAPE_NAMES.get(name);

/** 名前を図に描かない形状 */
const UNNAMED_SHAPES = [
  "sm-circ",
  "fr-circ",
  "f-circ",
  "cross-circ",
  "fork",
  "hourglass",
  "bolt",
] as const satisfies readonly MermaidShape[];

/** 名前を図に描かない形状か */
export const isUnnamedShape = (shape: MermaidShape): boolean =>
  oneOf(UNNAMED_SHAPES)(shape);

/** 角の丸い四角の経路 */
const box =
  (r: number) =>
  ({ w, h }: Size): string =>
    `M${n(r)},0 L${n(w - r)},0 A${n(r)},${n(r)} 0 0 1 ${n(w)},${n(r)} L${n(w)},${n(h - r)} A${n(r)},${n(r)} 0 0 1 ${n(w - r)},${n(h)} L${n(r)},${n(h)} A${n(r)},${n(r)} 0 0 1 0,${n(h - r)} L0,${n(r)} A${n(r)},${n(r)} 0 0 1 ${n(r)},0 Z`;

/** 経路に入れる数（小数点以下 2 桁まで） */
const n = (value: number): string => String(Math.round(value * 100) / 100);

type Size = { w: number; h: number };

const line = (...points: OutlinePoint[]): string =>
  `M${points.map(([x, y]) => `${n(x)},${n(y)}`).join(" L")}`;
const poly = (...points: OutlinePoint[]): string => `${line(...points)} Z`;

/** 円 */
const circle = ({ cx, cy, r }: { cx: number; cy: number; r: number }): string =>
  `M${n(cx - r)},${n(cy)} A${n(r)},${n(r)} 0 0 1 ${n(cx + r)},${n(cy)} A${n(r)},${n(r)} 0 0 1 ${n(cx - r)},${n(cy)} Z`;

/** ノードの矩形に内接する円を、`inset` だけ内側に縮めた円 */
const round =
  (inset = 0) =>
  ({ w }: Size): string =>
    circle({ cx: w / 2, cy: w / 2, r: w / 2 - inset });

/** 四角の範囲 */
const area = ({ w, h, x = 0, y = 0 }: Size & { x?: number; y?: number }) =>
  poly([x, y], [x + w, y], [x + w, y + h], [x, y + h]);

/** 四角（枠線の無い辺につなぐ線の端も、この辺に合わせる） */
const plain = ({ w, h }: Size): string => area({ w, h });

/** 下の辺を波打たせた四角 */
const wave = ({ w, h, x = 0, y = 0 }: Size & { x?: number; y?: number }) =>
  `M${n(x)},${n(y)} L${n(x + w)},${n(y)} L${n(x + w)},${n(y + h - 7)} C${n(x + w * 0.7)},${n(y + h - 17)} ${n(x + w * 0.35)},${n(y + h + 11)} ${n(x)},${n(y + h - 4)} Z`;

/** 重ねる四角と書類の、1 枚ごとのずれ */
const STACK = 5;

/** 同じ形状を、右上から左下へ 3 枚重ねる */
const stacked = (sheet: (size: Size & { x: number; y: number }) => string) => {
  const at =
    (step: number) =>
    ({ w, h }: Size): string =>
      sheet({
        w: w - STACK * 2,
        h: h - STACK * 2,
        x: STACK * step,
        y: STACK * (2 - step),
      });
  return {
    face: at(0),
    back: (size: Size): string[] => [at(2)(size), at(1)(size)],
  };
};

/** 円柱の側面と底 */
const drum = ({ w, h }: Size): string =>
  `M0,10 A${n(w / 2)},10 0 0 1 ${n(w)},10 L${n(w)},${n(h - 10)} A${n(w / 2)},10 0 0 1 0,${n(h - 10)} Z`;

/** 円柱の上の面の、手前の弧 */
const rim = ({ w, y, ry = 10 }: { w: number; y: number; ry?: number }) =>
  `M0,${n(y)} A${n(w / 2)},${n(ry)} 0 0 0 ${n(w)},${n(y)}`;

const braceLeft = ({ h }: Size): string =>
  `M9,0 Q4,0 4,6 L4,${n(h / 2 - 5)} Q4,${n(h / 2)} 0,${n(h / 2)} Q4,${n(h / 2)} 4,${n(h / 2 + 5)} L4,${n(h - 6)} Q4,${n(h)} 9,${n(h)}`;
const braceRight = ({ w, h }: Size): string =>
  `M${n(w - 9)},0 Q${n(w - 4)},0 ${n(w - 4)},6 L${n(w - 4)},${n(h / 2 - 5)} Q${n(w - 4)},${n(h / 2)} ${n(w)},${n(h / 2)} Q${n(w - 4)},${n(h / 2)} ${n(w - 4)},${n(h / 2 + 5)} L${n(w - 4)},${n(h - 6)} Q${n(w - 4)},${n(h)} ${n(w - 9)},${n(h)}`;

/** 楕円に沿って並ぶ点を、外（`outward`）か内へ膨らむ弧でつなぐ */
const scallop =
  ({
    count,
    outward,
    inset,
  }: {
    count: number;
    outward: boolean;
    inset: number;
  }) =>
  ({ w, h }: Size): string => {
    const points = Array.from({ length: count }, (...[, i]): OutlinePoint => {
      const angle = (2 * Math.PI * i) / count - Math.PI / 2 - Math.PI / count;
      return [
        w / 2 + (w / 2 - inset) * Math.cos(angle),
        h / 2 + (h / 2 - inset) * Math.sin(angle),
      ];
    });
    const [first = [0, 0]] = points;
    const arcs = [...points.slice(1), first].map((...[[x, y], i]) => {
      const [px, py] = defined(points[i]);
      const r = n(Math.hypot(x - px, y - py) * 0.58);
      return `A${r},${r} 0 0 ${outward ? "1" : "0"} ${n(x)},${n(y)}`;
    });
    return `M${n(first[0])},${n(first[1])} ${arcs.join(" ")} Z`;
  };

/** 文字の余白（上・右・下・左） */
type Padding = [number, number, number, number];

/** 大きさを決めるときに引く値（`tw`・`th` は文字の範囲、`w`・`h` は四角で描く場合の大きさ） */
type Fit = Size & { tw: number; th: number; direction: Direction };

/** 形状 1 つの描き方 */
type ShapeDrawing = {
  /** 面と枠線の経路 */
  face: (size: Size) => string;
  /** 面の後ろに重ねる面 */
  back?: (size: Size) => string[];
  /** 面の中の線 */
  lines?: (size: Size) => string[];
  /** 枠線の色で塗る部分 */
  solid?: (size: Size) => string[];
  /** 線の端と選択の線を合わせる範囲（省くと面と後ろの面） */
  bounds?: (size: Size) => string;
  /** 面に枠線を描かないか */
  bare?: boolean;
  /** 色を指定しない場合に、面を塗らないか */
  clear?: boolean;
  /** 文字の余白（大きさで変わる形状は関数） */
  pad?: Padding | ((size: Size) => Padding);
  centered?: boolean;
  /** 文字が収まる大きさ（省くと、四角の大きさと余白から決める） */
  size?: (fit: Fit) => Size;
  /** 左右の辺につなぐ線の高さ（省くと中央） */
  wireAt?: number;
  /** 外側のマーカーとバッジを並べ始める位置（省くと、輪郭の右上） */
  beside?: (size: Size) => OutlinePoint;
};

/** 余白の指定が無い形状の、文字の余白（四角のノードと同じ） */
const DEFAULT_PADDING: Padding = [6, 10, 6, 10];

/** 四角のノードの高さのうち、文字の外の高さ */
const TEXT_ROOM = 44;

/** ノードの枠線の幅の和（余白の内側の大きさから除く） */
const FRAME = 3;

/** 半円の端の内側に、上下に余白を持つ文字の角が収まる左右の余白 */
const capInset = ({ h }: Size): number => {
  const r = h / 2;
  const half = Math.max(0, r - TEXT_ROOM / 2);
  return Math.ceil(r - Math.sqrt(r * r - half * half)) + 2;
};

/** 円の直径 */
const diameter = ({ tw, th }: Fit): number =>
  Math.max(62, Math.ceil(Math.hypot(tw, th)) + 14);

/** 三角の大きさ。文字の範囲の角が、斜めの辺の内側に入る高さにする */
const triangle = ({ tw, th }: Fit): Size => {
  const w = Math.ceil(tw * 1.6 + 56);
  return { w, h: Math.ceil((th + 12) / (1 - (tw + 14) / w)) };
};

/** 高さの下限を、文字の高さに `room` を加えた値にする */
const taller =
  (room: number) =>
  ({ w, h, th }: Fit): Size => ({ w, h: Math.max(h, th + room) });

/** 人の頭と肩の幅と高さ */
const PERSON = { w: 44, h: 46, head: 11 } as const;

const DOCUMENT = stacked(wave);
const PROCESS = stacked(area);

/** 形状ごとの描き方 */
const DRAWINGS: Record<MermaidShape, ShapeDrawing> = {
  rect: { face: box(8) },
  rounded: { face: box(18), pad: [6, 14, 6, 14] },
  stadium: {
    face: (size) => box(Math.min(size.w, size.h) / 2)(size),
    pad: (size) => {
      const side = Math.max(16, capInset(size));
      return [6, side, 6, side];
    },
  },
  circle: {
    face: round(),
    size: (fit) => ({ w: diameter(fit), h: diameter(fit) }),
    centered: true,
  },
  "fr-rect": {
    face: plain,
    lines: ({ w, h }) => [line([8, 0], [8, h]), line([w - 8, 0], [w - 8, h])],
    pad: [6, 16, 6, 16],
  },
  cyl: {
    face: drum,
    lines: ({ w }) => [rim({ w, y: 10 })],
    pad: [22, 10, 8, 10],
    size: taller(34),
  },
  hex: {
    face: ({ w, h }) =>
      poly([16, 0], [w - 16, 0], [w, h / 2], [w - 16, h], [16, h], [0, h / 2]),
    pad: [6, 20, 6, 20],
    centered: true,
  },
  odd: {
    face: ({ w, h }) => poly([0, 0], [w, 0], [w, h], [0, h], [14, h / 2]),
    pad: [6, 10, 6, 24],
  },
  // 名前の四隅が斜めの辺の内側に収まる大きさにする。幅の下限は、四角のノードと同じ
  diam: {
    face: ({ w, h }) => poly([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]),
    size: ({ tw, th }) => {
      const h = Math.max(72, th * 2 + 28);
      return {
        w: Math.max(120, Math.ceil((tw + 12) / (1 - (th + 6) / h))),
        h,
      };
    },
    centered: true,
  },
  "lean-r": {
    face: ({ w, h }) => poly([14, 0], [w, 0], [w - 14, h], [0, h]),
    pad: [6, 20, 6, 20],
  },
  "lean-l": {
    face: ({ w, h }) => poly([0, 0], [w - 14, 0], [w, h], [14, h]),
    pad: [6, 20, 6, 20],
  },
  "trap-b": {
    face: ({ w, h }) => poly([14, 0], [w - 14, 0], [w, h], [0, h]),
    pad: [6, 20, 6, 20],
  },
  "trap-t": {
    face: ({ w, h }) => poly([0, 0], [w, 0], [w - 14, h], [14, h]),
    pad: [6, 20, 6, 20],
  },
  "dbl-circ": {
    face: round(),
    lines: (size) => [round(5)(size)],
    size: (fit) => ({ w: diameter(fit) + 10, h: diameter(fit) + 10 }),
    centered: true,
  },
  "notch-rect": {
    face: ({ w, h }) => poly([12, 0], [w, 0], [w, h], [0, h], [0, 12]),
    pad: [6, 10, 6, 14],
  },
  "lin-rect": {
    face: plain,
    lines: ({ h }) => [line([8, 0], [8, h])],
    pad: [6, 10, 6, 18],
  },
  "div-rect": {
    face: plain,
    lines: ({ w }) => [line([0, 11], [w, 11])],
    pad: [16, 10, 6, 10],
  },
  "win-pane": {
    face: plain,
    lines: ({ w, h }) => [line([9, 0], [9, h]), line([0, 11], [w, 11])],
    pad: [16, 10, 6, 18],
  },
  "tag-rect": {
    face: plain,
    lines: ({ w, h }) => [line([w - 14, h], [w, h - 14])],
    pad: [6, 14, 6, 10],
  },
  "st-rect": {
    ...PROCESS,
    pad: [15, 18, 5, 10],
    size: ({ w, h }) => ({ w: w + STACK * 2, h: h + STACK * 2 }),
  },
  "bow-rect": {
    face: ({ w, h }) =>
      `M9,0 L${n(w)},0 Q${n(w - 14)},${n(h / 2)} ${n(w)},${n(h)} L9,${n(h)} Q-6,${n(h / 2)} 9,0 Z`,
    pad: [6, 18, 6, 14],
  },
  "sl-rect": {
    face: ({ w, h }) => poly([0, 16], [w, 0], [w, h], [0, h]),
    pad: [16, 10, 6, 10],
  },
  "curv-trap": {
    face: ({ w, h }) =>
      `M14,0 L${n(w - 18)},0 A18,${n(h / 2)} 0 0 1 ${n(w - 18)},${n(h)} L14,${n(h)} L0,${n(h / 2)} Z`,
    pad: [6, 18, 6, 20],
  },
  "notch-pent": {
    face: ({ w, h }) =>
      poly([14, 0], [w - 14, 0], [w, 12], [w, h], [0, h], [0, 12]),
    pad: [10, 10, 6, 10],
  },
  delay: {
    face: ({ w, h }) =>
      `M0,0 L${n(w - h / 2)},0 A${n(h / 2)},${n(h / 2)} 0 0 1 ${n(w - h / 2)},${n(h)} L0,${n(h)} Z`,
    pad: [6, 20, 6, 10],
    size: ({ w, h, tw }) => ({ w: Math.max(w, tw + 32), h }),
  },
  tri: {
    face: ({ w, h }) => poly([w / 2, 0], [w, h], [0, h]),
    size: triangle,
    pad: [0, 0, 7, 0],
    centered: true,
  },
  "flip-tri": {
    face: ({ w, h }) => poly([0, 0], [w, 0], [w / 2, h]),
    size: triangle,
    pad: [7, 0, 0, 0],
    centered: true,
  },
  doc: { face: wave, pad: [6, 10, 14, 10], size: taller(28) },
  docs: {
    ...DOCUMENT,
    pad: [15, 18, 13, 10],
    size: ({ w, h, th }) => ({
      w: w + STACK * 2,
      h: Math.max(h + STACK * 2, th + 36),
    }),
  },
  "lin-doc": {
    face: wave,
    lines: ({ h }) => [line([8, 0], [8, h - 2.5])],
    pad: [6, 10, 14, 18],
    size: taller(28),
  },
  "tag-doc": {
    face: wave,
    lines: ({ w, h }) => [line([w - 17, h - 10], [w, h - 21])],
    pad: [6, 12, 16, 10],
    size: taller(30),
  },
  flag: {
    face: ({ w, h }) =>
      `M0,5 C${n(w * 0.3)},19 ${n(w * 0.65)},-9 ${n(w)},7 L${n(w)},${n(h - 5)} C${n(w * 0.7)},${n(h - 19)} ${n(w * 0.35)},${n(h + 9)} 0,${n(h - 7)} Z`,
    pad: [12, 10, 12, 10],
    size: taller(32),
  },
  "h-cyl": {
    face: ({ w, h }) =>
      `M9,0 L${n(w - 9)},0 A9,${n(h / 2)} 0 0 1 ${n(w - 9)},${n(h)} L9,${n(h)} A9,${n(h / 2)} 0 0 1 9,0 Z`,
    lines: ({ w, h }) => [
      `M${n(w - 9)},0 A9,${n(h / 2)} 0 0 0 ${n(w - 9)},${n(h)}`,
    ],
    pad: [6, 24, 6, 14],
  },
  "lin-cyl": {
    face: drum,
    lines: ({ w }) => [rim({ w, y: 10 }), rim({ w, y: 17 })],
    pad: [29, 10, 8, 10],
    size: taller(41),
  },
  datastore: {
    face: plain,
    lines: ({ w, h }) => [line([0, 0], [w, 0]), line([0, h], [w, h])],
    bare: true,
  },
  folder: {
    face: ({ w, h }) =>
      poly([0, 0], [w * 0.38, 0], [w * 0.38 + 8, 9], [w, 9], [w, h], [0, h]),
    pad: [13, 10, 5, 10],
  },
  bucket: {
    face: ({ w, h }) =>
      `M0,9 A${n(w / 2)},9 0 0 1 ${n(w)},9 L${n(w - 14)},${n(h - 7)} A${n(w / 2 - 14)},7 0 0 1 14,${n(h - 7)} Z`,
    lines: ({ w }) => [rim({ w, y: 9, ry: 9 })],
    pad: [20, 20, 8, 20],
    size: taller(34),
    centered: true,
  },
  console: {
    face: box(8),
    lines: () => [line([9, 8], [14, 12], [9, 16]), line([17, 17], [24, 17])],
    pad: [20, 10, 6, 10],
    size: taller(29),
  },
  browser: {
    face: box(8),
    lines: ({ w }) => [
      line([0, 15], [w, 15]),
      ...[10, 17, 24].map((cx) => circle({ cx, cy: 7.5, r: 1.5 })),
      `M35,4 L${n(w - 13)},4 A3,3 0 0 1 ${n(w - 10)},7 L${n(w - 10)},8 A3,3 0 0 1 ${n(w - 13)},11 L35,11 A3,3 0 0 1 32,8 L32,7 A3,3 0 0 1 35,4 Z`,
    ],
    pad: [19, 10, 5, 10],
    size: taller(28),
  },
  // 頭と肩を固定の大きさで描き、名前を下に配置する。線の端と選択の線は、名前の範囲も含めて合わせる
  person: {
    face: ({ w }) => {
      const [x, y] = [w / 2, PERSON.h];
      const half = PERSON.w / 2;
      return `${circle({ cx: x, cy: PERSON.head, r: PERSON.head })} M${n(x - half)},${n(y)} L${n(x - half)},${n(y - 4)} A16,16 0 0 1 ${n(x - 6)},${n(y - 20)} L${n(x + 6)},${n(y - 20)} A16,16 0 0 1 ${n(x + half)},${n(y - 4)} L${n(x + half)},${n(y)} Z`;
    },
    bounds: ({ w, h }) =>
      `${area({ w: PERSON.w, h: PERSON.h + 1, x: (w - PERSON.w) / 2 })} ${area({ w, h: h - PERSON.h, y: PERSON.h })}`,
    pad: [50, 4, 2, 4],
    wireAt: 35,
    beside: ({ w }) => [w / 2 + PERSON.head, 20],
    size: ({ tw, th }) => ({ w: Math.max(52, tw + 12), h: th + 56 }),
    centered: true,
  },
  cloud: {
    face: scallop({ count: 9, outward: true, inset: 6 }),
    pad: [6, 16, 6, 16],
    size: ({ tw, th }) => ({
      w: Math.max(136, Math.ceil(tw * 1.25) + 48),
      h: Math.max(80, Math.ceil(th * 1.3) + 48),
    }),
    centered: true,
  },
  bang: {
    face: scallop({ count: 14, outward: false, inset: 0 }),
    pad: [6, 22, 6, 22],
    size: ({ tw, th }) => ({
      w: Math.max(150, Math.ceil(tw * 1.35) + 56),
      h: Math.max(86, Math.ceil(th * 1.4) + 56),
    }),
    centered: true,
  },
  text: { face: plain, bare: true, clear: true },
  brace: {
    face: plain,
    bare: true,
    clear: true,
    lines: (size) => [braceLeft(size)],
    pad: [6, 10, 6, 16],
  },
  "brace-r": {
    face: plain,
    bare: true,
    clear: true,
    lines: (size) => [braceRight(size)],
    pad: [6, 16, 6, 10],
  },
  braces: {
    face: plain,
    bare: true,
    clear: true,
    lines: (size) => [braceLeft(size), braceRight(size)],
    pad: [6, 16, 6, 16],
  },
  "sm-circ": { face: round(), size: () => ({ w: 18, h: 18 }) },
  "fr-circ": {
    face: round(),
    solid: (size) => [round(5)(size)],
    size: () => ({ w: 20, h: 20 }),
  },
  "f-circ": {
    face: round(),
    solid: (size) => [round()(size)],
    size: () => ({ w: 14, h: 14 }),
  },
  "cross-circ": {
    face: round(),
    lines: ({ w }) => {
      // 円周の上の、斜め 45 度の点
      const [near, far] = [w * 0.146, w * 0.854];
      return [line([near, near], [far, far]), line([far, near], [near, far])];
    },
    size: () => ({ w: 36, h: 36 }),
  },
  fork: {
    face: plain,
    solid: (size) => [plain(size)],
    size: ({ direction }) =>
      direction === "TB" ? { w: 70, h: 8 } : { w: 8, h: 62 },
  },
  hourglass: {
    face: ({ w, h }) => poly([0, 0], [w, 0], [0, h], [w, h]),
    size: () => ({ w: 32, h: 36 }),
  },
  bolt: {
    face: ({ w, h }) =>
      poly(
        [w, 0],
        [0, h * 0.55],
        [w * 0.55, h * 0.55],
        [0, h],
        [w, h * 0.42],
        [w * 0.45, h * 0.42],
      ),
    size: () => ({ w: 30, h: 52 }),
  },
};

/** 説明のマーカーの押せる範囲と、変更のバッジ（全角 2 文字）の大きさ */
const MARK_SIZES = {
  info: { w: 24, h: 24 },
  badge: { w: 36, h: 18 },
} as const;

/** 内側の右上に配置するマーカーの、アイコンが占める範囲（右と上の辺からの距離） */
const INNER_MARK = { near: 7, far: 23 } as const;

/** 内側に配置するマーカーと文字を重ねない、右の余白（四角のノードの右の余白と同じ） */
const INNER_MARK_PADDING = 28;

/** 線の端と選択の線を合わせる範囲の経路 */
const boundsOf = (node: OutlinedNode): string => {
  const drawing = DRAWINGS[node.shape];
  return (
    drawing.bounds?.(node) ??
    [...(drawing.back?.(node) ?? []), drawing.face(node)].join(" ")
  );
};

/** マーカーを、輪郭の内側の右上に配置できるか */
const fitsInnerMark = (node: OutlinedNode): boolean => {
  if (DRAWINGS[node.shape].beside !== undefined) return false;
  const { near, far } = INNER_MARK;
  return [
    [node.w - far, near],
    [node.w - near, near],
    [node.w - far, far],
    [node.w - near, far],
  ].every(([x = 0, y = 0]) => isInsideOutline({ node, point: [x, y] }));
};

/** 文字の余白。内側に配置するマーカーを持つ場合は、右の余白を広げる */
const paddingOf = ({
  node,
  marks,
}: {
  node: OutlinedNode;
  marks: NodeMarks;
}): Padding => {
  // 名前を描かない形状は、余白で箱が輪郭より広がると、押せる範囲の中心が輪郭からずれる
  if (isUnnamedShape(node.shape)) return [0, 0, 0, 0];
  const drawing = DRAWINGS[node.shape];
  const [top, right, bottom, left] =
    typeof drawing.pad === "function"
      ? drawing.pad(node)
      : (drawing.pad ?? (drawing.centered ? [0, 0, 0, 0] : DEFAULT_PADDING));
  if (!marks.info || drawing.centered || !fitsInnerMark(node))
    return [top, right, bottom, left];
  return [top, Math.max(right, INNER_MARK_PADDING), bottom, left];
};

/** 文字の範囲の四隅が輪郭の内側に収まり、輪郭の内側に配置するマーカーとも重ならない大きさ */
export const outlineSizeOf = ({
  shape,
  content,
  marks,
  direction,
  base,
}: {
  shape: MermaidShape;
  content: NodeContent;
  marks: NodeMarks;
  direction: Direction;
  /** 四角で描く場合の大きさ（幅の下限と、幅の指定を適用した後） */
  base: { w: number; h: number };
}): OutlineSize => {
  const drawing = DRAWINGS[shape];
  const fitted =
    drawing.size?.({ ...base, tw: content.w, th: content.h, direction }) ??
    base;
  const placed = ({ w, h }: Size): OutlineSize => ({
    w,
    h,
    wireAt: drawing.wireAt ?? h / 2,
  });
  if (isUnnamedShape(shape)) return placed(fitted);
  const [top, right, bottom, left] = paddingOf({
    node: { shape, ...fitted },
    marks,
  });
  return placed({
    w: Math.max(fitted.w, Math.ceil(content.w) + left + right + FRAME),
    h: Math.max(fitted.h, Math.ceil(content.h) + top + bottom + FRAME),
  });
};

/** ノードを描く輪郭と、文字の余白・マーカーとバッジの位置 */
export const nodeOutlineOf = ({
  node,
  marks,
}: {
  node: OutlinedNode;
  marks: NodeMarks;
}): MdmarkNodeOutline => {
  const drawing = DRAWINGS[node.shape];
  const { info, badge } = placeNodeMarks({ node, marks });
  return {
    face: drawing.face(node),
    back: drawing.back?.(node) ?? [],
    lines: drawing.lines?.(node) ?? [],
    solid: drawing.solid?.(node) ?? [],
    ring: boundsOf(node),
    bordered: drawing.bare !== true,
    clear: drawing.clear === true,
    padding: paddingOf({ node, marks }),
    centered: drawing.centered === true,
    unnamed: isUnnamedShape(node.shape),
    ...(info === undefined ? {} : { infoAt: info }),
    ...(badge === undefined ? {} : { badgeAt: badge }),
  };
};

/** 外側のマーカーとバッジを並べ始める点。中心から右上の角へ向かう線が、輪郭と交わる点にする */
const markStartOf = (node: OutlinedNode): OutlinePoint => {
  const beside = DRAWINGS[node.shape].beside?.(node);
  if (beside !== undefined) return beside;
  const hit = firstHit({
    d: boundsOf(node),
    from: [node.w, 0],
    to: [node.w / 2, node.h / 2],
  });
  return hit ?? [node.w, 0];
};

/** マーカーとバッジの位置。右上のマーカーが輪郭の内側に収まらない形状では、輪郭の右上の外側（人は頭の右）に並べる */
export const placeNodeMarks = ({
  node,
  marks,
}: {
  node: OutlinedNode;
  marks: NodeMarks;
}): MarkPlacement => {
  const hasInfo = marks.info && !isUnnamedShape(node.shape);
  if ((!hasInfo && !marks.badge) || fitsInnerMark(node))
    return {
      info: undefined,
      badge: undefined,
      overhang: { top: 0, right: 0 },
    };
  const [x, y] = markStartOf(node);
  const badge: OutlinePoint | undefined = marks.badge
    ? [x + 3, y - MARK_SIZES.badge.h - 1]
    : undefined;
  // アイコンの周りの余白の分を、輪郭かバッジに近づける
  const infoLeft =
    badge === undefined ? x - 1 : badge[0] + MARK_SIZES.badge.w - 2;
  const info: OutlinePoint | undefined = hasInfo
    ? [infoLeft, y - MARK_SIZES.info.h + 2]
    : undefined;
  const rects = rectsOf({ info, badge });
  return {
    info,
    badge,
    overhang: {
      top: Math.max(0, ...rects.map((rect) => -rect.y)),
      right: Math.max(0, ...rects.map((rect) => rect.x + rect.w - node.w)),
    },
  };
};

/** 位置を持つバッジとマーカーの矩形（ノードの左上から） */
const rectsOf = ({
  info,
  badge,
}: Pick<MarkPlacement, "info" | "badge">): Array<
  Size & { x: number; y: number }
> => [
  ...(badge === undefined
    ? []
    : [{ x: badge[0], y: badge[1], ...MARK_SIZES.badge }]),
  ...(info === undefined
    ? []
    : [{ x: info[0], y: info[1], ...MARK_SIZES.info }]),
];

/** 輪郭の外側に配置する、バッジとマーカーの矩形（ノードの左上から） */
export const markRectsOf = (args: {
  node: OutlinedNode;
  marks: NodeMarks;
}): Array<Size & { x: number; y: number }> => rectsOf(placeNodeMarks(args));

/** 弧と曲線を折れ線にするときの、分ける数 */
const CURVE_STEPS = 24;

/** SVG の楕円の弧を、折れ線の点にする（始点を含めない） */
const arcPoints = ({
  from: [x1, y1],
  arc,
}: {
  from: OutlinePoint;
  /** 命令 `A` の 7 つの値（傾きは使用しない） */
  arc: number[];
}): OutlinePoint[] => {
  const [rxArg, ryArg] = [defined(arc[0]), defined(arc[1])];
  const [large, sweep] = [arc[3], arc[4]];
  const [x2, y2] = [defined(arc[5]), defined(arc[6])];
  if (rxArg === 0 || ryArg === 0) return [[x2, y2]];
  const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2];
  // 半径が 2 点の間に足りない場合は、届く大きさに広げる（SVG の規則）
  const scale = Math.max(1, Math.sqrt((dx / rxArg) ** 2 + (dy / ryArg) ** 2));
  const [rx, ry] = [rxArg * scale, ryArg * scale];
  const square = (dx / rx) ** 2 + (dy / ry) ** 2;
  const factor =
    (large === sweep ? -1 : 1) *
    Math.sqrt(Math.max(0, square === 0 ? 0 : (1 - square) / square));
  const [cx, cy] = [(factor * rx * dy) / ry, (-factor * ry * dx) / rx];
  const start = Math.atan2((dy - cy) / ry, (dx - cx) / rx);
  const end = Math.atan2((-dy - cy) / ry, (-dx - cx) / rx);
  let turn = end - start;
  if (sweep === 1 && turn < 0) turn += Math.PI * 2;
  if (sweep === 0 && turn > 0) turn -= Math.PI * 2;
  return Array.from({ length: CURVE_STEPS }, (...[, index]): OutlinePoint => {
    if (index === CURVE_STEPS - 1) return [x2, y2];
    const angle = start + (turn * (index + 1)) / CURVE_STEPS;
    return [
      cx + rx * Math.cos(angle) + (x1 + x2) / 2,
      cy + ry * Math.sin(angle) + (y1 + y2) / 2,
    ];
  });
};

/** ベジエ曲線（制御点を含む点の並び）を、折れ線の点にする（始点を含めない） */
const bezierPoints = (controls: OutlinePoint[]): OutlinePoint[] =>
  Array.from({ length: CURVE_STEPS }, (...[, index]) => {
    const t = (index + 1) / CURVE_STEPS;
    let points = controls;
    while (points.length > 1)
      points = points.slice(1).map((...[[x, y], at]): OutlinePoint => {
        const [px, py] = defined(points[at]);
        return [px + (x - px) * t, py + (y - py) * t];
      });
    return defined(points[0]);
  });

/** 数の並びを点の並びにする */
const pairsOf = (values: number[]): OutlinePoint[] =>
  Array.from(
    { length: Math.floor(values.length / 2) },
    (...[, index]): OutlinePoint => [
      defined(values[index * 2]),
      defined(values[index * 2 + 1]),
    ],
  );

/** 経路の命令ごとの、`from` から続く折れ線の点（`Z` は点を足さない） */
const COMMAND_POINTS: Record<
  string,
  (args: { from: OutlinePoint; values: number[] }) => OutlinePoint[]
> = {
  L: ({ values }) => pairsOf(values),
  A: ({ from, values }) => arcPoints({ from, arc: values }),
  C: ({ from, values }) => bezierPoints([from, ...pairsOf(values)]),
  Q: ({ from, values }) => bezierPoints([from, ...pairsOf(values)]),
};

/** 経路（`M`・`L`・`A`・`C`・`Q`・`Z` の絶対座標）を、閉じた多角形の点の並びにする */
const polygonsOf = (d: string): OutlinePoint[][] => {
  const polygons: OutlinePoint[][] = [];
  for (const [, command = "", body = ""] of d.matchAll(
    /([MLACQZ])([^MLACQZ]*)/g,
  )) {
    const values = (body.match(/-?[\d.]+/g) ?? []).map(Number);
    if (command === "M") polygons.push(pairsOf(values));
    else {
      const points = defined(polygons.at(-1));
      const from = defined(points.at(-1));
      points.push(...(COMMAND_POINTS[command]?.({ from, values }) ?? []));
    }
  }
  return polygons;
};

/** 多角形の辺 */
const sidesOf = (
  polygon: OutlinePoint[],
): Array<[OutlinePoint, OutlinePoint]> =>
  polygon.map((...[point, index]) => [
    point,
    defined(polygon[(index + 1) % polygon.length]),
  ]);

/** 点が、輪郭の範囲（後ろに重ねた面を含む）の内側か */
export const isInsideOutline = ({
  node,
  point: [x, y],
}: {
  node: OutlinedNode;
  /** ノードの左上からの座標 */
  point: OutlinePoint;
}): boolean =>
  polygonsOf(boundsOf(node)).some((polygon) => {
    let inside = false;
    for (const [[ax, ay], [bx, by]] of sidesOf(polygon))
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
        inside = !inside;
    return inside;
  });

/** `from` から `to` へ進んで、最初に経路の辺と交わる点（交わらなければ `undefined`） */
const firstHit = ({
  d,
  from: [x, y],
  to,
}: {
  d: string;
  from: OutlinePoint;
  to: OutlinePoint;
}): OutlinePoint | undefined => {
  const [dx, dy] = [to[0] - x, to[1] - y];
  let first: number | undefined;
  for (const [[ax, ay], [bx, by]] of polygonsOf(d).flatMap(sidesOf)) {
    const [ex, ey] = [bx - ax, by - ay];
    const cross = dx * ey - dy * ex;
    if (cross === 0) continue;
    const t = ((ax - x) * ey - (ay - y) * ex) / cross;
    const u = ((ax - x) * dy - (ay - y) * dx) / cross;
    if (t >= 0 && u >= 0 && u <= 1 && (first === undefined || t < first))
      first = t;
  }
  return first === undefined ? undefined : [x + dx * first, y + dy * first];
};

/** 線の端のノードと、その左上の位置 */
type PlacedOutline = OutlinedNode & { x: number; y: number };

/** 始点を、線の向きのまま輪郭に接する位置へ動かす。形状の内側に入る折れ点は省く */
const attachHead = ({
  points,
  node,
}: {
  points: OutlinePoint[];
  node: PlacedOutline | undefined;
}): OutlinePoint[] => {
  // 四角は、矩形の辺がそのまま輪郭になる
  if (node === undefined || node.shape === "rect") return points;
  const local = ([x, y]: OutlinePoint): OutlinePoint => [
    x - node.x,
    y - node.y,
  ];
  let rest = points;
  while (
    rest.length > 2 &&
    isInsideOutline({ node, point: local(defined(rest[1])) })
  )
    rest = rest.slice(1);
  const [end, next] = rest;
  if (end === undefined || next === undefined) return points;
  const [ex, ey] = local(end);
  const [nx, ny] = local(next);
  const length = Math.hypot(ex - nx, ey - ny);
  if (length === 0) return points;
  // ノードの矩形を通り抜ける長さまで延ばして探す
  const reach = (length + node.w + node.h) / length;
  const hit = firstHit({
    d: boundsOf(node),
    from: [nx, ny],
    to: [nx + (ex - nx) * reach, ny + (ey - ny) * reach],
  });
  return hit === undefined
    ? points
    : [[hit[0] + node.x, hit[1] + node.y], ...rest.slice(1)];
};

/** ノードの矩形の辺に付いた線の端を、線の向きのまま輪郭に接する位置へ動かした経路。形状の内側に入る折れ点は省く */
export const attachToOutlines = ({
  points,
  from,
  to,
}: {
  points: OutlinePoint[];
  /** 線の両端のノードと、その左上の位置。グループにつなぐ端は `undefined` */
  from: PlacedOutline | undefined;
  to: PlacedOutline | undefined;
}): OutlinePoint[] =>
  [
    ...attachHead({
      points: [...attachHead({ points, node: from })].reverse(),
      node: to,
    }),
  ].reverse();
