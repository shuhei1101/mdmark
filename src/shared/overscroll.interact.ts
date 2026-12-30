import type { LayoutSteps } from "./layout-steps.logic.ts";
import { watchResize } from "./resize-watch.interact.ts";

/** 端に達した後のスクロールを外側へ伝えない要素に付ける属性（CSS が `overscroll-behavior-y` を適用する） */
const OVERSCROLL_ATTRIBUTE = "data-mdmark-overscroll";

/** 縦にはみ出している最も外側の要素にのみ属性を付ける処理を、レイアウトの読み取りと書き込みの工程に区切って返却する */
const markSteps = function* (scrollers: HTMLElement[]): LayoutSteps<void> {
  yield "read";
  const overflowing = scrollers.filter(
    (scroller) => scroller.scrollHeight > scroller.clientHeight,
  );
  const outermost = overflowing.filter(
    (scroller) =>
      !overflowing.some(
        (other) => other !== scroller && other.contains(scroller),
      ),
  );
  yield "write";
  for (const scroller of scrollers) {
    if (outermost.includes(scroller)) {
      scroller.setAttribute(OVERSCROLL_ATTRIBUTE, "contain");
    } else {
      scroller.removeAttribute(OVERSCROLL_ATTRIBUTE);
    }
  }
};

/** `scrollers` のうち、縦にはみ出している最も外側の要素の端で、続けたスクロールを外側へ伝えないようにする。要素と直下の子の大きさが変わるたびに再判定し（どちらの大きさも変わらずに `scrollHeight` のみが変わる場合は、再判定しない）、解除する関数を返却する */
export const attachOverscrollContain = (
  scrollers: HTMLElement[],
): (() => void) => {
  const update = (): Array<LayoutSteps<void>> => [markSteps(scrollers)];
  const targets = new Set(
    scrollers.flatMap((scroller) => [scroller, ...scroller.children]),
  );
  const releases = [...targets].map((target) =>
    watchResize({ target, phase: "overscroll", update }),
  );
  return () => {
    for (const release of releases) {
      release();
    }
    for (const scroller of scrollers) {
      scroller.removeAttribute(OVERSCROLL_ATTRIBUTE);
    }
  };
};
