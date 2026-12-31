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
export declare const originOf: (parent: (Rect & {
    titleHeight: number;
}) | undefined) => {
    x: number;
    y: number;
};
/** 全てのノードとグループの今の位置を、親の中身の左上からの座標で固定する */
export declare const freezePositions: ({ layout, positions, }: {
    layout: MapLayout;
    positions: MapState["positions"];
}) => MapState["positions"];
/** ノードかグループを (dx, dy) だけ動かした位置を返す。近づけすぎる位置へは動かさず、動かせる所まで戻す */
export declare const moveItem: ({ layout, item, delta, }: {
    layout: MapLayout;
    item: Item;
    delta: {
        dx: number;
        dy: number;
    };
}) => {
    x: number;
    y: number;
};
/** グループの大きさを (dw, dh) だけ変えた大きさ。中身を囲む大きさより小さくせず、ほかとの間が minGap より狭くなる手前まで */
export declare const resizeGroup: ({ layout, group, delta, }: {
    layout: MapLayout;
    group: PlacedGroup;
    delta: {
        dw: number;
        dh: number;
    };
}) => {
    w: number;
    h: number;
};
/** 動かした線の区間のずらしを、自動配置の経路の `layout` の線へ動かした順に適用する。適用できないずらしを持つ線は、その線のずらしを全て使用せず、戻り値の `wireShifts` に含めない */
export declare const applyWireShifts: ({ layout, state, }: {
    layout: MapLayout;
    state: Pick<MapState, "wireShifts">;
}) => {
    wires: PlacedWire[];
    wireShifts: MapState["wireShifts"];
};
/** 押した場所（ノード・グループのタイトルの行と縁・グループの角・線の区間）からドラッグを始める。角ではグループの大きさを変える。4px 動くまでは押した扱い。`pointercancel` で動かした分を戻す */
export declare const startDrag: ({ event, layout, onMove, onClick, state: stateOption, scale: scaleOption, pointOf, }: {
    event: PointerEvent;
    /** 線の区間のずらしを適用する前の配置 */
    layout: MapLayout;
    state: MapState;
    onMove: (state: MapState) => void;
    onClick: () => void;
    /** 図の中身の座標とポインターの座標の比 */
    scale?: number;
    /** ポインターの位置を図の中身の座標にする（線の区間を data-segment で指さないときに使う） */
    pointOf?: (event: PointerEvent) => [number, number];
}) => void;
/** フォーカスしたノード・グループを (dx, dy) だけ、線は、その向きに動かせる真ん中に最も近い区間を動かした状態を返す。動かせないときは undefined */
export declare const moveByKey: ({ layout, target, dx, dy, state: stateOption, }: {
    /** 線の区間のずらしを適用する前の配置 */
    layout: MapLayout;
    state: MapState;
    /** 動かすノード・グループ・線（線は、向きに動かせる真ん中に最も近い区間を動かす） */
    target: {
        node?: string;
        group?: string;
        wire?: string;
    };
    dx: number;
    dy: number;
}) => MapState | undefined;
/** 線の区間のうち、点に一番近い区間の番号 */
export declare const nearestSegment: ({ wire, point, }: {
    wire: PlacedWire;
    point: [number, number] | undefined;
}) => number | undefined;
/** フォーカスしたグループの角で、グループの幅と高さを (dw, dh) だけ変えた状態を返す。変えられないときは undefined */
export declare const resizeByKey: ({ layout, state, dw, dh, group: groupOption, }: {
    layout: MapLayout;
    state: MapState;
    group: string;
    dw: number;
    dh: number;
}) => MapState | undefined;
export {};
