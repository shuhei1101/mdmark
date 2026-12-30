import type { MdmarkNodeOutline } from "../diagram/definition.ts";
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
  /** 図の向き（`fork` の縦横を決める） */
  direction: Direction;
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

/** `@{ shape: … }` の名前か別名から形状。知らない名前は `undefined` */
export type MermaidShapeOf = (name: string) => MermaidShape | undefined;

/** 名前を図に描かない形状か */
export type IsUnnamedShape = (shape: MermaidShape) => boolean;

/** 文字の範囲の四隅が輪郭の内側に収まり、輪郭の内側に配置するマーカーとも重ならない大きさ */
export type OutlineSizeOf = (args: {
  shape: MermaidShape;
  content: NodeContent;
  marks: NodeMarks;
  direction: Direction;
  /** 四角で描く場合の大きさ（幅の下限と、幅の指定を適用した後） */
  base: { w: number; h: number };
}) => OutlineSize;

/** ノードを描く輪郭と、文字の余白・マーカーとバッジの位置 */
export type NodeOutlineOf = (args: {
  node: OutlinedNode;
  marks: NodeMarks;
}) => MdmarkNodeOutline;

/** マーカーとバッジの位置。右上のマーカーが輪郭の内側に収まらない形状では、輪郭の右上の外側（人は頭の右）に並べる */
export type PlaceNodeMarks = (args: {
  node: OutlinedNode;
  marks: NodeMarks;
}) => MarkPlacement;

/** ノードの矩形の辺に付いた線の端を、線の向きのまま輪郭に接する位置へ動かした経路。形状の内側に入る折れ点は省く */
export type AttachToOutlines = (args: {
  points: OutlinePoint[];
  /** 線の両端のノードと、その左上の位置。グループにつなぐ端は `undefined` */
  from: (OutlinedNode & { x: number; y: number }) | undefined;
  to: (OutlinedNode & { x: number; y: number }) | undefined;
}) => OutlinePoint[];

const notImplemented = (): never => {
  throw new Error("未実装");
};

export const mermaidShapeOf: MermaidShapeOf = notImplemented;
export const isUnnamedShape: IsUnnamedShape = notImplemented;
export const outlineSizeOf: OutlineSizeOf = notImplemented;
export const nodeOutlineOf: NodeOutlineOf = notImplemented;
export const placeNodeMarks: PlaceNodeMarks = notImplemented;
export const attachToOutlines: AttachToOutlines = notImplemented;
