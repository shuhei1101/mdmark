import { defined } from "../../../../../../src/shared/narrow.logic.ts";
/** 元の行番号と、スクロールする要素の先頭からの位置 */
export type Anchor = {
  /** 元の行番号（0 始まり） */
  line: number;
  /** スクロールする要素の先頭からの位置（px） */
  top: number;
  /** 閉じたセクションの見出しのとき `true`。この行より後で次のマーカーの行より前の行は、この見出しの位置に配置する */
  collapsed?: boolean;
};

/** 閉じたセクションの中身 */
const CLOSED_BODY = ".mdmark-section-body[hidden]";

/** 差分のブロック（見出しを包む `div`） */
const DIFF_BLOCK = ".mdmark-diff-block";

/** 見出しのセクションの中身が閉じているか。見出しが差分のブロックに包まれているときは、そのブロックの次の兄弟を確認する */
const isClosedHeading = (element: HTMLElement): boolean => {
  if (!element.classList.contains("mdmark-heading")) {
    return false;
  }
  const wrapper = element.parentElement?.matches(DIFF_BLOCK)
    ? element.parentElement
    : null;
  return (wrapper ?? element).nextElementSibling?.matches(CLOSED_BODY) ?? false;
};

/** スクロールする要素の上端の `getBoundingClientRect().top`。画面がスクロールするときは 0 */
const scrollerTop = (scroller: Element): number =>
  scroller === document.scrollingElement ||
  scroller === document.documentElement
    ? 0
    : scroller.getBoundingClientRect().top;

/** 描いた文書の `data-source-line` を持つ要素を、位置の順に `Anchor` にして返却する。同じ行は最初の要素だけ、見えていない要素（高さ 0）・閉じたセクションの中の要素と、行や位置が戻る要素は除き、閉じたセクションの見出しには `collapsed` を付ける */
export const collectAnchors = ({
  root,
  scroller,
  scale = 1,
}: {
  /** 描いた文書の要素 */
  root: HTMLElement;
  /** スクロールする要素 */
  scroller: Element;
  /** `getBoundingClientRect` の値を `scrollTop` の単位に換算する倍率（既定 1） */
  scale?: number;
}): Anchor[] => {
  // 画面がスクロールするときは、文書の先頭からの位置は `getBoundingClientRect().top` に `scrollTop` を加算した値
  const origin = scrollerTop(scroller);
  const anchors: Anchor[] = [];
  // 閉じたセクションの中の要素も高さを持って返却されるため、中身の祖先で除く
  const elements = [
    ...root.querySelectorAll<HTMLElement>("[data-source-line]"),
  ].filter((element) => element.closest(CLOSED_BODY) === null);
  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    const line = Number(element.dataset["sourceLine"]);
    const top = (rect.top - origin) * scale + scroller.scrollTop;
    const last = anchors.at(-1);
    if (
      rect.height === 0 ||
      !Number.isInteger(line) ||
      (last !== undefined && (line <= last.line || top <= last.top))
    ) {
      continue;
    }
    anchors.push(
      isClosedHeading(element) ? { line, top, collapsed: true } : { line, top },
    );
  }
  return anchors;
};

/** `matches` を満たす最後のマーカーの位置。無ければ `-1` */
const lastIndexOf = ({
  anchors,
  matches,
}: {
  anchors: Anchor[];
  matches: (anchor: Anchor) => boolean;
}): number => {
  for (let index = anchors.length - 1; index >= 0; index -= 1) {
    if (matches(defined(anchors[index]))) {
      return index;
    }
  }
  return -1;
};

/** 行以下の最後のマーカーと次のマーカーの間を、行の割合で内分した位置を返却する。行以下の最後のマーカーが閉じたセクションの見出しのときは、そのマーカーの位置。マーカーが無いか最初のマーカーより前は 0、最後のマーカーより後は最後のマーカーの位置 */
export const topForLine = ({
  anchors,
  line,
}: {
  anchors: Anchor[];
  line: number;
}): number => {
  const first = anchors[0];
  if (first === undefined || line < first.line) {
    return 0;
  }
  const index = lastIndexOf({
    anchors,
    matches: (anchor) => anchor.line <= line,
  });
  const before = defined(anchors[index]);
  const after = anchors[index + 1];
  if (after === undefined || before.collapsed === true) {
    return before.top;
  }
  const ratio = (line - before.line) / (after.line - before.line);
  return before.top + ratio * (after.top - before.top);
};

/** 位置の前後のマーカーの間で内分した行番号を、切り捨てずに返却する。マーカーが無いか最初のマーカーより前は 0、最後のマーカーより後は最後のマーカーの行 */
export const fractionalLineForTop = ({
  anchors,
  top,
}: {
  anchors: Anchor[];
  top: number;
}): number => {
  const first = anchors[0];
  if (first === undefined || top < first.top) {
    return 0;
  }
  const index = lastIndexOf({
    anchors,
    matches: (anchor) => anchor.top <= top,
  });
  const before = defined(anchors[index]);
  const after = anchors[index + 1];
  if (after === undefined) {
    return before.line;
  }
  const ratio = (top - before.top) / (after.top - before.top);
  return before.line + ratio * (after.line - before.line);
};

/** 位置の前後のマーカーの間で内分した行番号を、整数に切り捨てて返却する。マーカーが無いか最初のマーカーより前は 0、最後のマーカーより後は最後のマーカーの行 */
export const lineForTop = ({
  anchors,
  top,
}: {
  anchors: Anchor[];
  top: number;
}): number => {
  return Math.floor(fractionalLineForTop({ anchors, top }));
};

/** 狭い幅で右側の目次を文書の上端の帯にしているとき、帯の下端からスクロールする要素の上端までの高さを返却する。帯が無い（右側の目次が無い・広い幅の右の列）ときは 0 */
export const topInset = ({
  root,
  scroller,
  scale = 1,
}: {
  /** 描いた文書の要素 */
  root: HTMLElement;
  /** スクロールする要素 */
  scroller: Element;
  /** `getBoundingClientRect` の値を `scrollTop` の単位に換算する倍率（既定 1） */
  scale?: number;
}): number => {
  const aside = root.querySelector<HTMLElement>(".mdmark-side-toc");
  const content = root.querySelector<HTMLElement>(".mdmark-content");
  // 広い幅の右の列は本文の列より狭く、狭い幅の帯は本文の列と同じ幅を取る
  if (
    aside === null ||
    content === null ||
    aside.getBoundingClientRect().width < content.getBoundingClientRect().width
  ) {
    return 0;
  }
  // 画面がスクロールするときは、画面の上端を基準にする
  const origin = scrollerTop(scroller);
  return Math.max(0, (aside.getBoundingClientRect().bottom - origin) * scale);
};
