import { findScrollContainer } from "./scroller.interact.ts";

/** 表示位置の補正を終えるまでの記録 */
type ReadingKeep = {
  /** 最初の描き直しの前の、スクロールする場所の `style` の `overflow-anchor` */
  anchor: { value: string; priority: string };
  /** 最初の描き直しの前のスクロールの位置 */
  top: number;
  /** 描き直した要素ごとの、最初の描き直しの前の下端の位置（スクロールする場所の中身の先頭からの px） */
  bottoms: Map<HTMLElement, number>;
  /** 描き直しの間にブラウザが詰めたスクロールの位置の和（px） */
  lost: number;
  /** 補正を予約した `requestAnimationFrame` の ID */
  frame: number | undefined;
};

/** スクロールする場所から、補正を終えていない記録 */
const keeps = new Map<HTMLElement, ReadingKeep>();

/** 要素の今の下端の、スクロールする場所の中身の先頭からの位置 */
const bottomOf = ({
  target,
  element,
}: {
  target: HTMLElement;
  element: HTMLElement;
}): number => {
  const edge =
    target === document.scrollingElement || target === document.documentElement
      ? 0
      : target.getBoundingClientRect().top;
  return element.getBoundingClientRect().bottom - edge + target.scrollTop;
};

/** 記録した要素のうち、`isAbove` を満たす最も下の要素の下端が、記録した時から動いた分（該当する要素が無ければ 0） */
const movedBy = ({
  target,
  keep,
  isAbove,
}: {
  target: HTMLElement;
  keep: ReadingKeep;
  isAbove: (bottom: { before: number; now: number }) => boolean;
}): number => {
  const [lowest] = [...keep.bottoms]
    .map(([element, before]) => ({
      before,
      now: bottomOf({ target, element }),
    }))
    .filter(isAbove)
    .sort((...[a, b]) => b.now - a.now);
  return lowest === undefined ? 0 : lowest.now - lowest.before;
};

/** スクロールする場所の記録を参照する。無ければ、今の位置を記録し、ブラウザが表示位置を保つ機能を止める */
const keepOf = (target: HTMLElement): ReadingKeep => {
  const found = keeps.get(target);
  if (found) return found;
  const keep: ReadingKeep = {
    anchor: {
      value: target.style.getPropertyValue("overflow-anchor"),
      priority: target.style.getPropertyPriority("overflow-anchor"),
    },
    top: target.scrollTop,
    bottoms: new Map(),
    lost: 0,
    frame: undefined,
  };
  keeps.set(target, keep);
  target.style.setProperty("overflow-anchor", "none");
  return keep;
};

/** 上端より上にある要素の下端が動いた分と、詰められた分をスクロールの位置に加え、`overflow-anchor` を元の値へ戻す */
const settle = ({
  target,
  keep,
}: {
  target: HTMLElement;
  keep: ReadingKeep;
}): void => {
  keeps.delete(target);
  for (const element of keep.bottoms.keys())
    if (!element.isConnected) keep.bottoms.delete(element);
  const shift =
    keep.lost +
    movedBy({ target, keep, isAbove: ({ before }) => before <= keep.top });
  if (shift !== 0)
    target.scrollTo({ top: target.scrollTop + shift, behavior: "instant" });
  const { value, priority } = keep.anchor;
  if (value === "") target.style.removeProperty("overflow-anchor");
  else target.style.setProperty("overflow-anchor", value, priority);
};

/** `redraw` を呼び、その間にブラウザが詰めたスクロールの位置を `keep` に加える */
const countLost = <T>({
  target,
  keep,
  redraw,
}: {
  target: HTMLElement;
  keep: ReadingKeep;
  redraw: () => T;
}): T => {
  const before = target.scrollTop;
  try {
    return redraw();
  } finally {
    keep.lost += before - target.scrollTop;
  }
};

/** `redraw` を呼び、要素の下端が動いた分をスクロールの位置に加えて、読んでいる箇所の画面上の位置を保つ。`timing` が `sync` なら直後、`frame` なら次の画面の更新の直前に補正する */
export const keepReadingPosition = ({
  element,
  timing,
  redraw,
}: {
  element: HTMLElement;
  timing: "sync" | "frame";
  redraw: () => void;
}): void => {
  const { target } = findScrollContainer(element);
  const keep = keepOf(target);
  if (!keep.bottoms.has(element)) {
    const now = bottomOf({ target, element });
    // 後から加わる要素も、最初の描き直しの前の位置を基準にする
    const moved = movedBy({
      target,
      keep,
      isAbove: (other) => other.now <= now,
    });
    keep.bottoms.set(element, now - moved);
  }
  try {
    countLost({ target, keep, redraw });
  } finally {
    if (keep.frame === undefined && timing === "frame")
      keep.frame = requestAnimationFrame(() => {
        settle({ target, keep });
      });
    else if (keep.frame === undefined) settle({ target, keep });
  }
};

/** `keepReadingPosition` の後の、補正を待つ間に続けて描く処理を呼び、その間に詰められたスクロールの位置も補正に含める。待つ補正が無ければ、そのまま呼ぶ */
export const continueReadingPosition = <T>({
  element,
  redraw,
}: {
  element: HTMLElement;
  redraw: () => T;
}): T => {
  if (keeps.size === 0) return redraw();
  const { target } = findScrollContainer(element);
  const keep = keeps.get(target);
  return keep ? countLost({ target, keep, redraw }) : redraw();
};

/** 片付ける要素を、補正を待つ記録から取り除く。`overflow-anchor` は、予約した補正が元の値へ戻す */
export const dropReadingPosition = (element: HTMLElement): void => {
  for (const keep of keeps.values()) keep.bottoms.delete(element);
};
