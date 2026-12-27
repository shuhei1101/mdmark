import type {} from "@vitest/browser-playwright";
import type { BrowserCommand } from "vitest/node";

/** テストを実行するページの座標 */
type PagePoint = { x: number; y: number };

/** マウスのボタン */
export type MouseButton = "left" | "right";

/** 途中の `mousemove` の数（1 回の移動では、ブラウザがドラッグを始めないことがある） */
const MOVE_STEPS = 8;

/** 本物のマウスを動かす */
const mouseMoveTo: BrowserCommand<[point: PagePoint]> = async (
  ...[{ page }, { x, y }]
) => {
  await page.mouse.move(x, y, { steps: MOVE_STEPS });
};

/** 本物のマウスのボタンを押したままにする */
const mousePress: BrowserCommand<[button: MouseButton]> = async (
  ...[{ page }, button]
) => {
  await page.mouse.down({ button });
};

/** 押している本物のマウスのボタンを離す */
const mouseRelease: BrowserCommand<[button: MouseButton]> = async (
  ...[{ page }, button]
) => {
  await page.mouse.up({ button });
};

/** 指でタップする（タッチの点があるコンテキストでのみ使用する） */
const tapAt: BrowserCommand<[point: PagePoint]> = async (
  ...[{ page }, { x, y }]
) => {
  await page.touchscreen.tap(x, y);
};

/** 本物のマウスのホイールを、今の位置で縦に動かす */
const mouseWheel: BrowserCommand<[deltaY: number]> = async (
  ...[{ page }, deltaY]
) => {
  await page.mouse.wheel(0, deltaY);
};

/** テストの画面から呼ぶ、本物のポインターの操作（Chromium と WebKit で同じ操作を送信する） */
export const pointerCommands = {
  mouseMoveTo,
  mousePress,
  mouseRelease,
  tapAt,
  mouseWheel,
};

declare module "vitest/browser" {
  interface BrowserCommands {
    mouseMoveTo: (point: PagePoint) => Promise<void>;
    mousePress: (button: MouseButton) => Promise<void>;
    mouseRelease: (button: MouseButton) => Promise<void>;
    tapAt: (point: PagePoint) => Promise<void>;
    mouseWheel: (deltaY: number) => Promise<void>;
  }
}
