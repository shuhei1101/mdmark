import { expect } from "vitest";

/** 要素の中の文字を描いた範囲の矩形 */
export const textRectOf = (element: Element): DOMRect => {
  const range = document.createRange();
  range.selectNodeContents(element);
  return range.getBoundingClientRect();
};

/** 2 つの矩形が 0.5px より大きく重なるか */
export const rectsOverlap = ({ a, b }: { a: DOMRect; b: DOMRect }): boolean =>
  a.left < b.right - 0.5 &&
  b.left < a.right - 0.5 &&
  a.top < b.bottom - 0.5 &&
  b.top < a.bottom - 0.5;

/** 文字の矩形が `box` の中にあることを確認する */
export const expectTextInside = ({
  text,
  box,
}: {
  text: Element;
  box: Element;
}): void => {
  const inner = textRectOf(text);
  const outer = box.getBoundingClientRect();
  expect(inner.height).toBeGreaterThan(0);
  expect(inner.top).toBeGreaterThanOrEqual(outer.top - 0.5);
  expect(inner.bottom).toBeLessThanOrEqual(outer.bottom + 0.5);
  expect(inner.left).toBeGreaterThanOrEqual(outer.left - 0.5);
  expect(inner.right).toBeLessThanOrEqual(outer.right + 0.5);
};

/** 計測用の属性を持つ全ての文字の、描いた行の数が配置に使用した行の数と一致することを確認する */
export const expectLinesPlaced = (root: ParentNode): void => {
  const texts = [...root.querySelectorAll<HTMLElement>("[data-wrap-key]")];
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) {
    const lineHeight = Number.parseFloat(getComputedStyle(text).lineHeight);
    expect(Math.round(textRectOf(text).height / lineHeight)).toBe(
      Number(text.dataset["wrapLines"]),
    );
  }
};

/** 次の描画が終わるまで待つ */
export const settleFrames = async (): Promise<void> => {
  for (let frame = 0; frame < 3; frame += 1)
    await new Promise((resolve) => requestAnimationFrame(resolve));
};
