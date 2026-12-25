/** テストの画面の座標を、テストを実行するページの座標にする（テストの画面は、縮小した iframe の中にある） */
export const toPagePoint = (point: {
  x: number;
  y: number;
}): { x: number; y: number } => {
  let { x, y } = point;
  let view: Window = window;
  while (view.frameElement) {
    const rect = view.frameElement.getBoundingClientRect();
    const scale = rect.width / view.innerWidth;
    x = rect.left + x * scale;
    y = rect.top + y * scale;
    view = view.parent;
  }
  return { x, y };
};

/** 要素の中央の座標 */
export const centerOf = (target: Element): { x: number; y: number } => {
  const rect = target.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};
