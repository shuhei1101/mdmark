/** 要素の左右の余白と罫線の幅の合計（px。ページに無い要素などで数にならない値は 0 として数える） */
export const insetOf = (element: HTMLElement): number => {
  const style = getComputedStyle(element);
  return [
    style.paddingLeft,
    style.paddingRight,
    style.borderLeftWidth,
    style.borderRightWidth,
  ].reduce((...[sum, value]) => sum + (Number.parseFloat(value) || 0), 0);
};
