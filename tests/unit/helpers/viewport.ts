import { onTestFinished } from "vitest";
import { page } from "vitest/browser";

/** 横に並べた 2 列が収まる画面の大きさ */
const WIDE_VIEWPORT = { width: 1280, height: 800 };

/** テストが終わるまで、画面を横に並べた 2 列が収まる大きさにする */
export const widenViewport = async (): Promise<void> => {
  const { innerWidth, innerHeight } = window;
  onTestFinished(() => page.viewport(innerWidth, innerHeight));
  await page.viewport(WIDE_VIEWPORT.width, WIDE_VIEWPORT.height);
};
