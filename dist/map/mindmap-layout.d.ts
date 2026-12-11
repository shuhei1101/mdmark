import type { Mindmap, MindmapItem } from "./mindmap.ts";
import type { MapMindmapArrange } from "./spec.ts";
/** マインドマップの配置の寸法（px） */
export declare const MINDMAP_LAYOUT: {
    readonly gapX: 72;
    readonly gapY: 16;
    readonly margin: 32;
    readonly itemWidth: 120;
    readonly itemHeight: 40;
};
/** 1 レイヤー目の枝に記載順で割り当てる色の名前 */
export declare const MINDMAP_BRANCH_COLORS: readonly ["blue", "green", "orange", "purple", "red", "yellow"];
/** 項目の側（根か、根の左右のどちらか） */
export type MindmapSide = "root" | "left" | "right";
/** 項目 1 つの位置と描き方 */
export type MindmapPlacement = {
    stateKey: string;
    x: number;
    y: number;
    width: number;
    height: number;
    side: MindmapSide;
    color: string | undefined;
    /** 開閉のボタンを付けるか（根は付けない） */
    hasChildren: boolean;
    /** 子孫の項目の数 */
    descendants: number;
};
/** 親から子への曲線 1 本 */
export type MindmapCurve = {
    from: string;
    to: string;
    d: string;
    color: string | undefined;
};
/** `layoutMindmap` の戻り値 */
export type MindmapLayout = {
    items: MindmapPlacement[];
    curves: MindmapCurve[];
    width: number;
    height: number;
};
/** 項目の大きさ */
type Size = {
    width: number;
    height: number;
};
/** 項目が属する根からの 1 レイヤー目の枝の記載順で、枝の色の名前を返却する */
export declare const mindmapBranchColor: ({ mindmap, item, }: {
    mindmap: Mindmap;
    item: MindmapItem;
}) => string | undefined;
/** `tidy` は根を左端に配置して子を右へ、`radial` は根を中央に配置して根の子を左右に振り分け、深いレイヤーほど外へ並べる */
export declare const layoutMindmap: ({ mindmap, arrange, collapsed, sizes, }: {
    mindmap: Mindmap;
    arrange: MapMindmapArrange;
    collapsed: ReadonlySet<string>;
    sizes: ReadonlyMap<string, Size>;
}) => MindmapLayout;
export {};
