import { ownedElements } from "../shared/own-scope.interact.ts";

// 幅が列より広いと判定する余裕（px）。小数の丸めで揺れないよう、これを超えたときだけ広いとする
const WIDE_TOLERANCE_PX = 1;

// 列より広い間だけ付ける class
const WIDE_CLASS = "is-wide";

/** `root` の中の埋め込んだ HTML（`div.mdmark-html`）ごとに幅を確認して、列より広い間だけ class `is-wide` と `tabindex="0"` を付け、その中で横にスクロールさせる。幅が変わるたびにもう一度判定する。返却する関数で監視を解除し、付けた class と `tabindex` を削除する */
export const attachEmbeddedHtml = (root: HTMLElement): (() => void) => {
  const elements = ownedElements<HTMLElement>({
    root,
    selector: "div.mdmark-html",
  });
  /** 広さを判定して、マーカーを付けるか削除する */
  const sync = (element: HTMLElement): void => {
    const wide = element.scrollWidth > element.clientWidth + WIDE_TOLERANCE_PX;
    element.classList.toggle(WIDE_CLASS, wide);
    if (wide) {
      element.tabIndex = 0;
    } else {
      element.removeAttribute("tabindex");
    }
  };
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      sync(entry.target as HTMLElement);
    }
  });
  for (const element of elements) {
    sync(element);
    observer.observe(element);
  }
  return () => {
    observer.disconnect();
    for (const element of elements) {
      element.classList.remove(WIDE_CLASS);
      element.removeAttribute("tabindex");
    }
  };
};
