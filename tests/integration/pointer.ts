import { inject } from "vitest";
import { commands } from "vitest/browser";
import { centerOf, toPagePoint } from "../page-point.ts";
import type { MouseButton } from "./pointer-commands.ts";

/** 指でタップするプロジェクトか（WebKit は、タッチの点があるコンテキストでも `navigator.maxTouchPoints` を 0 にするため、プロジェクトの設定で決める） */
export const hasTouch = (): boolean => inject("hasTouch") === true;

/** 本物のマウスを、要素の中央へ動かす */
export const moveMouseTo = async (target: Element): Promise<void> => {
  await commands.mouseMoveTo(toPagePoint(centerOf(target)));
};

/** 本物のマウスのボタンを、要素の中央で押したままにする */
export const holdMouse = async ({
  target,
  button = "left",
}: {
  target: Element;
  button?: MouseButton;
}): Promise<void> => {
  await moveMouseTo(target);
  await commands.mousePress(button);
};

/** 押している本物のマウスのボタンを、今の位置で離す */
export const releaseMouse = async (
  button: MouseButton = "left",
): Promise<void> => {
  await commands.mouseRelease(button);
};

/** 要素の中央を、タップのプロジェクトではタップし、ほかではマウスで押して離す */
export const pressCenter = async (target: Element): Promise<void> => {
  if (hasTouch()) {
    await commands.tapAt(toPagePoint(centerOf(target)));
    return;
  }
  await holdMouse({ target });
  await releaseMouse();
};

declare module "vitest" {
  interface ProvidedContext {
    /** 指でタップするか */
    hasTouch?: boolean;
  }
}
