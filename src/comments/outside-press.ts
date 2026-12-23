/** 外側の押下を受け取る対象（開いている入力欄か吹き出しの、押下した時点の状態） */
export type OutsidePressTarget = {
  /** `pointerdown` で内側として扱う要素か（吹き出しは、開いたマーカーを含む） */
  contains: (node: Node) => boolean;
  /** 確認が不要なら `clean`、記載した内容があれば `dirty`、保存・修正・削除を待つ間は `busy` */
  state: "clean" | "dirty" | "busy";
  /** 入力欄か吹き出しの要素（`click` は、この中だけを内側として扱う） */
  element: HTMLElement;
};

/** コメントのマーカーと余白のマーカー */
const MARKER_SELECTOR = "mark.mdmark-comment-mark, .mdmark-comment-marker";

/** 押した先の処理を実行させない */
const cancelPress = (event: Event): void => {
  event.preventDefault();
  event.stopPropagation();
};

/** 開いている入力欄か吹き出しの外側の押下を受け取り、状態に応じて閉じる・確認する・何もしないを選ぶ。受け取りを解除する関数を返却する */
export const attachOutsidePress = ({
  current,
  close,
  confirmLeave,
}: {
  /** 開いている対象（無ければ `undefined`） */
  current: () => OutsidePressTarget | undefined;
  /** フォーカスを戻さずに閉じる */
  close: () => void;
  /** 破棄してよいかを確認する。破棄しないなら、本文の欄へフォーカスを移して偽を返却する */
  confirmLeave: () => boolean;
}): (() => void) => {
  // 外側で始まった押下か。`click` の対象は、押し始めと離した場所の共通の祖先になることがあるため、押し始めで記録する
  let pressedOutside = false;
  const forget = (): void => {
    pressedOutside = false;
  };
  const onPointerDown = (event: PointerEvent): void => {
    const target = current();
    pressedOutside =
      target !== undefined &&
      event.target instanceof Node &&
      !target.contains(event.target);
    if (pressedOutside && target?.state === "clean") close();
  };
  /** 状態と押した先から、押した先の処理を続けてよいかを決め、離れるなら閉じる */
  const leaves = ({
    target,
    pressed,
  }: {
    target: OutsidePressTarget;
    pressed: Element;
  }): boolean => {
    const onMarker = pressed.closest(MARKER_SELECTOR) !== null;
    if (target.state === "busy") return !onMarker;
    if (target.state === "clean" || !(pressedOutside || onMarker)) return true;
    if (!confirmLeave()) return false;
    close();
    return true;
  };
  const onClick = (event: MouseEvent): void => {
    const target = current();
    if (
      target &&
      event.target instanceof Element &&
      !target.element.contains(event.target) &&
      !leaves({ target, pressed: event.target })
    )
      cancelPress(event);
    forget();
  };
  const options = { capture: true };
  document.addEventListener("pointerdown", onPointerDown, options);
  document.addEventListener("pointercancel", forget, options);
  document.addEventListener("click", onClick, options);
  return () => {
    document.removeEventListener("pointerdown", onPointerDown, options);
    document.removeEventListener("pointercancel", forget, options);
    document.removeEventListener("click", onClick, options);
  };
};
