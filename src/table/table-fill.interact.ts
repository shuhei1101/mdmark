import type { LayoutSteps } from "../shared/layout-steps.logic.ts";

/** 要素の高さに収めた表を包む要素: `data-fill` を持つ `<mdmark-table>` の表と、`<mdmark-view>` の表形式の表（セルの中に描いた別の表は含めない） */
export const FILL_SCROLLER_SELECTOR =
  "mdmark-table[data-fill] > .mdmark > .mdmark-table > .mdmark-table-scroll, mdmark-view[data-fill] > .mdmark > .mdmark-view > .mdmark-view-table > .mdmark-table > .mdmark-table-scroll";

/** 縮めても残す高さを入れる CSS 変数 */
const FILL_MIN_VARIABLE = "--mdmark-table-fill-min";

/** 要素の高さに収めた表を包む要素か（呼ぶたびに、今の祖先から判定する） */
export const isFillScroller = (element: Element): boolean =>
  element.matches(FILL_SCROLLER_SELECTOR);

/** 要素の高さに収めた表が、包む要素の中で縦にはみ出しているか */
export const overflowsFill = (scroller: Element): boolean =>
  isFillScroller(scroller) && scroller.scrollHeight > scroller.clientHeight;

/** 要素の高さに収めた表を包む要素の、縦のスクロールバーが占める幅（px）。収めない表と、スクロールバーが幅を占めないブラウザでは 0 */
export const fillScrollbarWidth = (scroller: HTMLElement): number => {
  if (!isFillScroller(scroller)) {
    return 0;
  }
  const { borderLeftWidth, borderRightWidth } = getComputedStyle(scroller);
  return Math.max(
    0,
    scroller.offsetWidth -
      scroller.clientWidth -
      Number.parseFloat(borderLeftWidth) -
      Number.parseFloat(borderRightWidth),
  );
};

/** 見出し行と本文の最初の 1 行が見える高さを、表を包む要素の CSS 変数に入れる処理を、レイアウトの工程に区切って返却する（収めない表では何もしない） */
export const fillMinHeightSteps = function* ({
  table,
  scroller,
}: {
  table: HTMLTableElement;
  scroller: HTMLElement;
}): LayoutSteps<void> {
  yield "read";
  if (!isFillScroller(scroller)) {
    return;
  }
  const [, ...rest] = [...(table.tBodies[0]?.rows ?? [])]
    .map((row) => row.getBoundingClientRect().height)
    .filter((height) => height > 0);
  const height =
    table.getBoundingClientRect().height -
    rest.reduce((...[sum, rowHeight]) => sum + rowHeight, 0) +
    scroller.offsetHeight -
    scroller.clientHeight;
  yield "write";
  scroller.style.setProperty(
    FILL_MIN_VARIABLE,
    `${String(Math.ceil(height))}px`,
  );
};

/** 縮めても残す高さの CSS 変数を取り除く */
export const clearFillMinHeight = (scroller: HTMLElement): void => {
  scroller.style.removeProperty(FILL_MIN_VARIABLE);
};

/** 要素の高さに収めた表の縦のスクロールの位置を、アニメーションを付けずに先頭へ戻す（横は変えない。収めない表では何もしない） */
export const resetFillScroll = (scroller: HTMLElement): void => {
  if (isFillScroller(scroller)) {
    scroller.scrollTo({ top: 0, behavior: "instant" });
  }
};
