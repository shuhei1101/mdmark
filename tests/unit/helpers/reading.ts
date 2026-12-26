/** 画面の次の更新が終わるまで待つ */
export const nextPaint = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });

/** 読んでいる箇所の段落と、スクロールできるだけの余白を、`parent` の最後に配置する */
export const appendReading = ({
  parent,
  room = 3000,
}: {
  parent: HTMLElement;
  /** 段落の後ろの余白の高さ（px） */
  room?: number;
}): { paragraph: HTMLElement; remove: () => void } => {
  const paragraph = document.createElement("p");
  paragraph.textContent = "読んでいる段落";
  const space = document.createElement("div");
  space.style.height = `${String(room)}px`;
  parent.append(paragraph, space);
  return {
    paragraph,
    remove: () => {
      paragraph.remove();
      space.remove();
    },
  };
};

/** 要素の上端の、画面の上端からの位置 */
export const topOf = (element: Element): number =>
  element.getBoundingClientRect().top;

/** 要素の上端が画面の上端の 10px 下に来るまで、画面全体をスクロールする */
export const readAt = (element: Element): void => {
  window.scrollBy({ top: topOf(element) - 10, behavior: "instant" });
};

/** 画面全体をスクロールする要素の `style` の `overflow-anchor` */
export const pageAnchor = (): string =>
  document.documentElement.style.getPropertyValue("overflow-anchor");
