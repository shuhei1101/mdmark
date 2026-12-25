import { type DiagramFocusRecord } from "../diagram/diagram-focus.interact.ts";
import type { LocateMapItem } from "./flow-view.ts";
/** map の図の中でフォーカスを持つ要素の場所 */
export type MapFocusPlace = 
/** ノードかグループの中の要素（要素の種類のセレクターと、同じ種類の中の順番） */
{
    kind: "node" | "group";
    id: string;
    part: string;
    index: number;
} | {
    kind: "wire";
    id: string;
}
/** 図の枠・図のパネル・全画面のモーダルの中 */
 | {
    kind: "diagram";
    record: DiagramFocusRecord;
}
/** 案内の帯・一覧・Raw の表示など */
 | {
    kind: "other";
    part: string;
};
/** 描き直しの前に記録する、描いた順の並びとフォーカスの場所 */
export type MapFocusRecord = {
    /** `place` と同じ種類（ノード・グループ・線）の ID の、描いた順の並び。それ以外の種類では空の配列 */
    order: string[];
    /** フォーカスの場所 */
    place: MapFocusPlace;
};
/** フォーカスを持つ要素が属するノード・線・グループか、図の枠の要素の場所を記録する（描いた図の操作を解除する前に呼ぶ） */
export declare const captureMapFocus: (root: HTMLElement) => MapFocusRecord | undefined;
/** 同じもの、次、前、先頭の順に、フォーカスを受ける最初の要素へ移し、無ければ図を表示する枠へ移す */
export declare const restoreMapFocus: ({ root, record, locate, }: {
    root: HTMLElement;
    record: MapFocusRecord;
    /** 構成図の上に描く種類の図の、ノードとグループの場所を返却する関数 */
    locate?: LocateMapItem | undefined;
}) => void;
