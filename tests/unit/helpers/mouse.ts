import { cdp } from "vitest/browser";

/** テストの画面の座標を、テストを実行するページの座標にする（テストの画面は、縮小した iframe の中にある） */
const toPagePoint = (point: {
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
const centerOf = (target: Element): { x: number; y: number } => {
  const rect = target.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

/** 本物のマウスの左ボタンを、要素の中央で押したままにする */
export const holdMouse = async (target: Element): Promise<void> => {
  await cdp().send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    ...toPagePoint(centerOf(target)),
    button: "left",
    clickCount: 1,
  });
};

/** 押している本物のマウスの左ボタンを、要素の中央で離す */
export const releaseMouse = async (target: Element): Promise<void> => {
  await cdp().send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    ...toPagePoint(centerOf(target)),
    button: "left",
    clickCount: 1,
  });
};

/** 本物のマウスの左ボタンを、要素の中央で押して離す */
export const pressMouse = async (target: Element): Promise<void> => {
  await holdMouse(target);
  await releaseMouse(target);
};
