/** 列の末尾の要素の差し込む場所 */
const COLUMN_FOOTER = ".mdmark-view-column-footer";

/** 要素が、`root` のビューの列の末尾の要素の中にあるか。`root` を含む外側のビューの末尾の要素は数えない */
export const isInColumnFooter = ({
  root,
  element,
}: {
  root: Element;
  element: Element;
}): boolean => {
  const slot = element.closest(COLUMN_FOOTER);
  return slot !== null && root.contains(slot);
};

/** `root` のビューの中の `selector` に該当する要素を、文書の順に返却する。アプリが列の末尾の要素の中に配置した、別のビューの要素を除く */
export const viewElements = ({
  root,
  selector,
}: {
  root: Element;
  selector: string;
}): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(selector)].filter(
    (element) => !isInColumnFooter({ root, element }),
  );
