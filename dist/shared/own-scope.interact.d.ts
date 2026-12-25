/** 中身へ自分で操作を付ける範囲を表す属性。操作を付ける側が、操作を付ける前に、その `root` にする要素へ付ける */
export declare const SEPARATE_RANGE_ATTRIBUTE = "data-mdmark-separate-range";
/** 要素が `root` に付ける操作の対象か。`root` の中の、自分で操作を付ける範囲の中身は対象にしない */
export declare const ownsElement: ({ root, element, }: {
    root: Element;
    element: Element;
}) => boolean;
/** `root` の中の `selector` に該当する要素のうち、`root` に付ける操作の対象を文書の順に返却する */
export declare const ownedElements: <T extends Element>({ root, selector, }: {
    root: Element;
    selector: string;
}) => T[];
