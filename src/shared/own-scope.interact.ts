/** 描き直した中身へ自分で操作を付ける範囲（2 つの文を比べる範囲） */
const SEPARATE_RANGE = ".mdmark-compare";

/** 要素が `root` に付ける操作の対象か。`root` の中の比べる範囲の中身は、その範囲が操作を付けるため対象にしない */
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
