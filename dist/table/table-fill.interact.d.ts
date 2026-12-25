import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
/** 要素の高さに収めた表を包む要素: `data-fill` を持つ `<mdmark-table>` の表と、`<mdmark-view>` の表形式の表（セルの中に描いた別の表は含めない） */
export declare const FILL_SCROLLER_SELECTOR = "mdmark-table[data-fill] > .mdmark > .mdmark-table > .mdmark-table-scroll, mdmark-view[data-fill] > .mdmark > .mdmark-view > .mdmark-view-table > .mdmark-table > .mdmark-table-scroll";
/** 要素の高さに収めた表を包む要素か（呼ぶたびに、今の祖先から判定する） */
export declare const isFillScroller: (element: Element) => boolean;
/** 要素の高さに収めた表が、包む要素の中で縦にはみ出しているか */
export declare const overflowsFill: (scroller: Element) => boolean;
/** 要素の高さに収めた表を包む要素の、縦のスクロールバーが占める幅（px）。収めない表と、スクロールバーが幅を占めないブラウザでは 0 */
export declare const fillScrollbarWidth: (scroller: HTMLElement) => number;
/** 見出し行と本文の最初の 1 行が見える高さを、表を包む要素の CSS 変数に入れる処理を、レイアウトの工程に区切って返却する（収めない表では何もしない） */
export declare const fillMinHeightSteps: ({ table, scroller, }: {
    table: HTMLTableElement;
    scroller: HTMLElement;
}) => LayoutSteps<void>;
/** 縮めても残す高さの CSS 変数を取り除く */
export declare const clearFillMinHeight: (scroller: HTMLElement) => void;
/** 要素の高さに収めた表の縦のスクロールの位置を、アニメーションを付けずに先頭へ戻す（横は変えない。収めない表では何もしない） */
export declare const resetFillScroll: (scroller: HTMLElement) => void;
