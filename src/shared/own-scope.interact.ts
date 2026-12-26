/** 中身を外側の `root` に付ける操作の対象から除外する要素を表す属性。外側の操作を付ける前に付ける（左右に並べる差分の並びと、ボードの列の末尾の要素の差し込む場所） */
export const SEPARATE_RANGE_ATTRIBUTE = "data-mdmark-separate-range";

/** 中身へ自分で操作を付ける範囲（2 つの文を比べる範囲・コードブロックの描いた結果・属性を持つ要素） */
const SEPARATE_RANGE = `.mdmark-compare, .mdmark-code-preview, [${SEPARATE_RANGE_ATTRIBUTE}]`;

/** 要素が `root` に付ける操作の対象か。`root` の中の、自分で操作を付ける範囲の中身は対象にしない */
export const ownsElement = ({
  root,
  element,
}: {
  root: Element;
  element: Element;
}): boolean => {
  const range = element.parentElement?.closest(SEPARATE_RANGE) ?? null;
  return range === null || range === root || !root.contains(range);
};

/** `root` の中の `selector` に該当する要素のうち、`root` に付ける操作の対象を文書の順に返却する */
export const ownedElements = <T extends Element>({
  root,
  selector,
}: {
  root: Element;
  selector: string;
}): T[] =>
  [...root.querySelectorAll<T>(selector)].filter((element) =>
    ownsElement({ root, element }),
  );
