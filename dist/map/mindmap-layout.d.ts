import type { Mindmap, MindmapItem } from "./mindmap.ts";
/** マインドマップの配置の寸法（px）。持ち手の幅は 28px のボタン 2 つと間 4px に余白を加えた幅 */
export declare const MINDMAP_LAYOUT: {
    readonly gapX: 72;
    readonly gapY: 16;
    readonly margin: 32;
    readonly gripWidth: 64;
    readonly itemWidth: 120;
    readonly itemHeight: 40;
};
/** 1 レイヤー目の枝に記載順で割り当てる色の名前 */
export declare const MINDMAP_BRANCH_COLORS: readonly ["blue", "green", "orange", "purple", "red", "yellow"];
/** 項目の側（今の図の根か、根の左右のどちらか） */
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
    /** 持ち手を付けるか（今の図の根は付けない） */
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
/** 項目が属する全体の図の根からの 1 レイヤー目の枝の記載順で、枝の色の名前を返却する */
export declare const mindmapBranchColor: (options: {
    mindmap: Mindmap;
    item: MindmapItem;
}) => string | undefined;
/** 今の図の根を中央に配置し、根の子を左右に振り分けて、深いレイヤーほど外へ並べる */
export declare const layoutMindmap: (options: {
    mindmap: Mindmap;
    top: string | undefined;
    collapsed: ReadonlySet<string>;
    sizes: ReadonlyMap<string, Size>;
}) => MindmapLayout;
export {};
