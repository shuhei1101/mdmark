import { type LayoutSteps } from "./layout-steps.logic.ts";
/** 再計算の種類の並び。1 回の描画の更新で、この順に進める。`width`（列の幅）・`hide`（狭い幅で隠す列）・`layout`（表のメニューのボタンの位置・ピン止め）・`sticky`（見出し行と集計の行の固定）・`overscroll`（端に達した後のスクロールを外側へ伝えない要素の判定） */
export declare const RESIZE_PHASES: readonly ["width", "hide", "layout", "sticky", "overscroll"];
/** 再計算の種類 */
export type ResizePhase = (typeof RESIZE_PHASES)[number];
/** 大きさが変わった要素の通知を受け取り、進める処理の並びを返却する関数。1 つの処理の例外は、ほかの処理を止めない */
export type ResizeUpdate = (entry: ResizeObserverEntry) => Array<LayoutSteps<unknown>>;
/** 要素の大きさが変わった場合に、同じ種類のほかの要素の再計算とまとめて `update` の処理を進める。最初の通知は、その種類でまだ監視していない要素に付けた場合のみ届く。監視を止める関数を返却する */
export declare const watchResize: ({ target, phase, update, }: {
    target: Element;
    phase: ResizePhase;
    update: ResizeUpdate;
}) => (() => void);
