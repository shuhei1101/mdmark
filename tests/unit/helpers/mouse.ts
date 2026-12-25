import { cdp } from "vitest/browser";
import { centerOf, toPagePoint } from "../../page-point.ts";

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
