import type { MapProblem } from "./spec.ts";
/** マインドマップの項目の形状 */
export type MindmapShape = "square" | "rounded" | "circle" | "bang" | "cloud" | "hexagon" | "plain";
/** マインドマップの項目 1 つ。親子は記載の順の番号で持つ */
export type MindmapItem = {
    /** 記載の順の番号（根が 0） */
    order: number;
    /** 形状の記号の前に記載した文字 */
    id: string | undefined;
    /** 表示する文字（改行のタグは改行の文字） */
    label: string;
    shape: MindmapShape;
    /** 親の `order`（根は無い） */
    parent: number | undefined;
    /** 子の `order`（記載の順） */
    children: number[];
    /** 補足とマーカーの引数の `focus` が指すキー（ID、無ければ記載したままの表示する文字） */
    key: string;
    /** 状態の保存と描画が項目を区別するキー */
    stateKey: string;
};
/** `parseMindmap` の戻り値 */
export type Mindmap = {
    root: MindmapItem | undefined;
    /** 記載の順（根が先頭） */
    items: MindmapItem[];
    /** ID を持たない 2 つ以上の項目が使う表示する文字 */
    ambiguous: ReadonlySet<string>;
    problems: MapProblem[];
};
/** `mindmap` の Mermaid を、字下げで親子を決めた項目の木と、読めない行の項目に読む */
export declare const parseMindmap: (source: string) => Mindmap;
/** 補足とマーカーの引数の `focus` のキーが指す項目 */
export declare const mindmapItemOf: ({ mindmap, key, }: {
    mindmap: Mindmap;
    key: string;
}) => {
    kind: "found";
    item: MindmapItem;
} | {
    kind: "ambiguous";
} | {
    kind: "missing";
};
