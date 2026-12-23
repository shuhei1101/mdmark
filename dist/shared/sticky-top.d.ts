import { type LayoutSteps } from "./layout-steps.logic.ts";
/** 要素に効いている `--mdmark-sticky-top` を px に換算する処理（指定が無いときは 0）。`@property` で登録していない変数は指定した文字列のまま返るため、測るための要素の高さで `calc()`・`rem`・`em`・`vh` を換算する */
export declare const stickyTopSteps: (el: HTMLElement) => LayoutSteps<number>;
/** 要素に効いている `--mdmark-sticky-top` を px に換算して返却する（指定が無いときは 0） */
export declare const readStickyTop: (el: HTMLElement) => number;
