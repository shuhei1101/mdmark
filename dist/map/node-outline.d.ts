import type { MdmarkNodeOutline } from "../diagram/definition.ts";
import type { Direction } from "./flowchart.ts";
/** Mermaid のノードの形状の短い名前 */
export declare const MERMAID_SHAPES: readonly ["rect", "rounded", "stadium", "circle", "fr-rect", "cyl", "hex", "odd", "diam", "lean-r", "lean-l", "trap-b", "trap-t", "dbl-circ", "notch-rect", "lin-rect", "div-rect", "win-pane", "tag-rect", "st-rect", "bow-rect", "sl-rect", "curv-trap", "notch-pent", "delay", "tri", "flip-tri", "doc", "docs", "lin-doc", "tag-doc", "flag", "h-cyl", "lin-cyl", "datastore", "folder", "bucket", "console", "browser", "person", "cloud", "bang", "text", "brace", "brace-r", "braces", "sm-circ", "fr-circ", "f-circ", "cross-circ", "fork", "hourglass", "bolt"];
/** Mermaid のノードの形状 */
export type MermaidShape = (typeof MERMAID_SHAPES)[number];
/** 点（px） */
export type OutlinePoint = [number, number];
/** 描いて測った、種類の行と名前を合わせた範囲の大きさ（px） */
export type NodeContent = {
    w: number;
    h: number;
};
/** ノードに付ける、説明のマーカーと変更のバッジ */
export type NodeMarks = {
    info: boolean;
    badge: boolean;
};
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
    overhang: {
        top: number;
        right: number;
    };
};
/** `@{ shape: … }` の名前か別名から形状。知らない名前は `undefined` */
export declare const mermaidShapeOf: (name: string) => MermaidShape | undefined;
/** 名前を図に描かない形状か */
export declare const isUnnamedShape: (shape: MermaidShape) => boolean;
type Size = {
    w: number;
    h: number;
};
/** 文字の範囲の四隅が輪郭の内側に収まり、輪郭の内側に配置するマーカーとも重ならない大きさ */
export declare const outlineSizeOf: ({ shape, content, marks, direction, base, }: {
    shape: MermaidShape;
    content: NodeContent;
    marks: NodeMarks;
    direction: Direction;
    /** 四角で描く場合の大きさ（幅の下限と、幅の指定を適用した後） */
    base: {
        w: number;
        h: number;
    };
}) => OutlineSize;
/** ノードを描く輪郭と、文字の余白・マーカーとバッジの位置 */
export declare const nodeOutlineOf: ({ node, marks, }: {
    node: OutlinedNode;
    marks: NodeMarks;
}) => MdmarkNodeOutline;
/** マーカーとバッジの位置。右上のマーカーが輪郭の内側に収まらない形状では、輪郭の右上の外側（人は頭の右）に並べる */
export declare const placeNodeMarks: ({ node, marks, }: {
    node: OutlinedNode;
    marks: NodeMarks;
}) => MarkPlacement;
/** 輪郭の外側に配置する、バッジとマーカーの矩形（ノードの左上から） */
export declare const markRectsOf: (args: {
    node: OutlinedNode;
    marks: NodeMarks;
}) => Array<Size & {
    x: number;
    y: number;
}>;
/** 点が、輪郭の範囲（後ろに重ねた面を含む）の内側か */
export declare const isInsideOutline: ({ node, point: [x, y], }: {
    node: OutlinedNode;
    /** ノードの左上からの座標 */
    point: OutlinePoint;
}) => boolean;
/** 線の端のノードと、その左上の位置 */
type PlacedOutline = OutlinedNode & {
    x: number;
    y: number;
};
/** ノードの矩形の辺に付いた線の端を、線の向きのまま輪郭に接する位置へ動かした経路。形状の内側に入る折れ点は省く */
export declare const attachToOutlines: ({ points, from, to, }: {
    points: OutlinePoint[];
    /** 線の両端のノードと、その左上の位置。グループにつなぐ端は `undefined` */
    from: PlacedOutline | undefined;
    to: PlacedOutline | undefined;
}) => OutlinePoint[];
export {};
