import { type MapLayout, type PlacedGroup, type PlacedNode, type PlacedWire, type Rect } from "./layout.ts";
import type { MapState } from "./state.ts";
/** この値より動かずに離したら押した扱いにする（px） */
export declare const DRAG_THRESHOLD_PX = 4;
/** Alt + 矢印キー 1 回で動かす量（px） */
export declare const KEY_MOVE_PX = 8;
/** Alt + Shift + 矢印キー 1 回で動かす量（px） */
export declare const KEY_MOVE_PX_LARGE = 32;
type Item = (PlacedNode | PlacedGroup) & {
    ancestors: string[];
};
/** 親の中身の左上（最上位は図の余白の内側） */
export declare const originOf: (parent: Rect | undefined) => {
    x: number;
    y: number;
};
/** 全てのノードとグループの今の位置を、親の中身の左上からの座標で固定する */
export declare const freezePositions: (layout: MapLayout, positions: MapState["positions"]) => MapState["positions"];
/** ノードかグループを (dx, dy) だけ動かした位置を返す。近づけすぎる位置へは動かさず、動かせる所まで戻す */
export declare const moveItem: (layout: MapLayout, item: Item, delta: {
    dx: number;
    dy: number;
}) => {
    x: number;
    y: number;
};
/** グループの大きさを (dw, dh) だけ変えた大きさ。中身を囲む大きさより小さくせず、ほかとの間が minGap より狭くなる手前まで */
export declare const resizeGroup: (layout: MapLayout, group: PlacedGroup, delta: {
    dw: number;
    dh: number;
}) => {
    w: number;
    h: number;
};
/** 動かした線の区間のずらしを線の点に当て、端のつなぐ辺を決め直す。点の数が変わった線のずらしは捨てる */
export declare const applyWireShifts: (layout: MapLayout, state: Pick<MapState, "wireShifts">) => {
    wires: PlacedWire[];
    attachments: MapState["attachments"];
    wireShifts: MapState["wireShifts"];
};
/** 押した場所（ノード・グループのタイトルの行と縁・グループの角・線の区間）からドラッグを始める。角ではグループの大きさを変える。4px 動くまでは押した扱い。`pointercancel` で動かした分を戻す */
export declare const startDrag: (options: {
    event: PointerEvent;
    layout: MapLayout;
    state: MapState;
    onMove: (state: MapState) => void;
    onClick: () => void;
    /** 図の中身の座標とポインターの座標の比 */
    scale?: number;
    /** ポインターの位置を図の中身の座標にする（線の区間を data-segment で指さないときに使う） */
    pointOf?: (event: PointerEvent) => [number, number];
}) => void;
/** フォーカスしたノード・グループを (dx, dy) だけ、線は真ん中の区間を区間と直角の向きへ動かした状態を返す。動かせないときは undefined */
export declare const moveByKey: (options: {
    layout: MapLayout;
    state: MapState;
    /** 動かすノード・グループ・線。線の `segment` は動かす区間の番号（省くと真ん中の区間） */
    target: {
        node?: string;
        group?: string;
        wire?: string;
        segment?: number;
    };
    dx: number;
    dy: number;
}) => MapState | undefined;
/** 動かす向き */
export type MoveDirection = "up" | "down" | "left" | "right";
/** ノード・グループ・線の区間をキーの刻みで動かしたときに位置が変わる向き。線の区間は区間と直角の向きだけになる */
export declare const movableDirections: (options: {
    layout: MapLayout;
    state: MapState;
    target: {
        node?: string;
        group?: string;
        wire?: string;
        segment?: number;
    };
}) => Set<MoveDirection>;
/** 線の区間のうち、点に一番近い区間の番号 */
export declare const nearestSegment: (wire: PlacedWire, point: [number, number] | undefined) => number | undefined;
/** フォーカスしたグループの角で、グループの幅と高さを (dw, dh) だけ変えた状態を返す。変えられないときは undefined */
export declare const resizeByKey: (options: {
    layout: MapLayout;
    state: MapState;
    group: string;
    dw: number;
    dh: number;
}) => MapState | undefined;
export {};
