import { type StepMenuItem } from "../shared/step-menu.interact.ts";
/** 移動のボタンを重ねる要素と、ボタンで開くメニューの項目 */
export type MoveTarget = {
    /** ボタンを内側の角に重ねる要素 */
    element: Element;
    /** 表示名。ボタンの名前とメニューの名前に使用する */
    name: string;
    /** メニューの項目 */
    items: StepMenuItem[];
    /** 再描画で要素が置き換わったときに、同じ要素を探し直すセレクタ */
    selector?: string;
};
/** map の図で、動かさずに押した要素の内側の右上（図のパネルと重なるときは左上）に移動のボタンを重ね、押すと向きのメニューを開く */
export declare const attachMoveButton: (options: {
    /** 図の表示する枠。ボタンをこの中に配置する */
    viewport: HTMLElement;
    /** 図の右上のパネル */
    panel: () => Element | null;
    /** 動かさずに押した要素から動かす要素を求める。ボタンを出さない要素は `undefined` */
    pointedOf: (target: Element) => MoveTarget | undefined;
}) => {
    refresh: () => void;
    hide: () => void;
    detach: () => void;
};
