/** コードの中身を置き換える直前に発火するイベントの名前 */
export declare const SYNTAX_PAINT_START = "mdmark-syntax-paint-start";
/** コードの中身を置き換えた直後に発火するイベントの名前 */
export declare const SYNTAX_PAINT_END = "mdmark-syntax-paint-end";
/** 置き換えの処理の前後に、`root` から祖先へ伝わるイベントを発火する。処理が失敗しても終了のイベントを発火する */
export declare const paintSyntax: ({ root, paint, }: {
    /** 色分けする文書の要素 */
    root: HTMLElement;
    /** コードの中身を置き換える処理 */
    paint: () => void;
}) => void;
