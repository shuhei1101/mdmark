/** 要素が `root` に付ける操作の対象か。`root` の中の比べる範囲の中身は、その範囲が操作を付けるため対象にしない */
export declare const ownsElement: ({ root, element, }: {
    root: Element;
    element: Element;
}) => boolean;
/** `root` の中の `selector` に該当する要素のうち、`root` に付ける操作の対象を文書の順に返却する */
export declare const ownedElements: <T extends Element>({ root, selector, }: {
    root: Element;
    selector: string;
}) => T[];
