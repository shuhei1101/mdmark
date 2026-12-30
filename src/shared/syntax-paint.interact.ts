// 色分けは `dist/index.js`、コメントの操作は `dist/comments.js` に分かれ、互いに参照できないため、祖先へ伝わる内部のイベントで通知する
/** コードの中身を置き換える直前に発火するイベントの名前 */
export const SYNTAX_PAINT_START = "mdmark-syntax-paint-start";

/** コードの中身を置き換えた直後に発火するイベントの名前 */
export const SYNTAX_PAINT_END = "mdmark-syntax-paint-end";

/** 置き換えの処理の前後に、`root` から祖先へ伝わるイベントを発火する。処理が失敗しても終了のイベントを発火する */
export const paintSyntax = ({
  root,
  paint,
}: {
  /** 色分けする文書の要素 */
  root: HTMLElement;
  /** コードの中身を置き換える処理 */
  paint: () => void;
}): void => {
  root.dispatchEvent(new CustomEvent(SYNTAX_PAINT_START, { bubbles: true }));
  try {
    paint();
  } finally {
    root.dispatchEvent(new CustomEvent(SYNTAX_PAINT_END, { bubbles: true }));
  }
};
