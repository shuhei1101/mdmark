import { type FocusItem, matchingItemIndex } from "./focus-target.logic.ts";

/** フォーカスを受ける要素（グラフの項目と map の線は SVG の要素が受ける） */
export type FocusableElement = HTMLElement | SVGElement;

/** 利用側が描いた範囲の中で、フォーカスを持つ要素の場所 */
export type FocusContent = {
  /** フォーカスを持つ要素 */
  element: HTMLElement;
  /** 範囲の中のフォーカスできる要素の並び */
  items: FocusItem[];
  /** `items` のうち `element` の位置 */
  index: number;
};

/** フォーカスできる要素の候補 */
const FOCUSABLE =
  "a[href], button, input, select, textarea, summary, [contenteditable], [tabindex]";

/** 範囲の中でフォーカスを持つ要素（範囲の外の要素か、範囲そのものがフォーカスを持つ場合は `undefined`） */
export const focusedElementIn = (
  root: Element,
): FocusableElement | undefined => {
  const active = document.activeElement;
  return (active instanceof HTMLElement || active instanceof SVGElement) &&
    active !== root &&
    root.contains(active)
    ? active
    : undefined;
};

/** どの要素もフォーカスを持たないか（フォーカスを持つ要素をページから取り除いた後を含む） */
export const isFocusLost = (): boolean =>
  document.activeElement === null || document.activeElement === document.body;

/** 要素の中の文字と画像の代替の文字 */
const innerTextOf = (node: Node): string => {
  if (node instanceof HTMLImageElement) {
    return node.alt;
  }
  return node instanceof Text
    ? node.data
    : [...node.childNodes].map(innerTextOf).join("");
};

/** 要素の読み上げ用の名前（無ければ空の文字） */
const nameOf = (element: HTMLElement): string => {
  const labels = (element.getAttribute("aria-labelledby") ?? "")
    .split(/\s+/)
    .flatMap((id) => document.getElementById(id) ?? []);
  return (
    [
      labels.map(innerTextOf).join(" "),
      element.getAttribute("aria-label") ?? "",
      innerTextOf(element),
      element.title,
    ]
      .map((name) => name.trim())
      .find((name) => name !== "") ?? ""
  );
};

/** Tab キーで移れる要素か（編集できる要素の `tabIndex` は、属性が無ければ負になるブラウザがある） */
const isTabbable = (element: HTMLElement): boolean =>
  !element.matches(":disabled") &&
  (element.tabIndex >= 0 ||
    (element.isContentEditable && !element.hasAttribute("tabindex")));

/** 範囲の中の、Tab キーで移れる要素を文書の順に返却する */
export const contentsOf = (area: HTMLElement): HTMLElement[] =>
  [...area.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isTabbable);

/** 要素のタグ名と名前 */
const itemOf = (element: HTMLElement): FocusItem => ({
  tag: element.localName,
  name: nameOf(element),
});

/** 範囲の中のフォーカスできる要素の並びと、フォーカスを持つ要素の位置を記録する */
export const captureContent = ({
  area,
  element,
}: {
  area: HTMLElement;
  element: HTMLElement;
}): FocusContent => {
  const contents = contentsOf(area);
  return {
    element,
    items: contents.map(itemOf),
    index: contents.indexOf(element),
  };
};

/** 記録した要素が範囲の中にあればその要素を、無ければ対応する要素を返却する */
export const contentIn = ({
  area,
  content,
}: {
  area: HTMLElement | undefined;
  content: FocusContent;
}): HTMLElement | undefined => {
  if (!area) {
    return undefined;
  }
  const { element, items, index } = content;
  if (area.contains(element)) {
    return element;
  }
  const contents = contentsOf(area);
  const matched = matchingItemIndex({
    before: items,
    index,
    after: contents.map(itemOf),
  });
  return matched === undefined ? undefined : contents[matched];
};

/** 候補の順に、スクロールせずにフォーカスを移し、フォーカスを持った最初の要素を返却する（隠れた要素と無効の要素は受けない） */
export const focusFirst = (
  targets: Iterable<FocusableElement | null | undefined>,
): FocusableElement | undefined => {
  for (const target of targets) {
    // WebKit は、挿入した直後の入力欄へレイアウトの計算の前にフォーカスを移すと、`preventScroll` でも次の描画でスクロールする
    target?.getBoundingClientRect();
    target?.focus({ preventScroll: true });
    if (target && document.activeElement === target) {
      return target;
    }
  }
  return undefined;
};
