import { cdp } from "vitest/browser";
import {
  type LayoutSteps,
  runLayoutSteps,
} from "../../../src/shared/layout-steps.logic.ts";
import { defined } from "../../../src/shared/narrow.logic.ts";

/** 工程に区切った処理を最後まで進め、処理の戻り値を返却する */
export const runSteps = <T>(steps: LayoutSteps<T>): T => {
  for (const result of runLayoutSteps([steps])) return result;
  throw new Error("処理が終わっていない");
};

/** ページが実行したレイアウトの計算とスタイルの計算の回数の累計 */
const renderingCounts = async (): Promise<{
  layouts: number;
  styles: number;
}> => {
  await cdp().send("Performance.enable");
  const { metrics } = await cdp().send("Performance.getMetrics");
  const countOf = (target: string): number =>
    defined(metrics.find(({ name }) => name === target)).value;
  return {
    layouts: countOf("LayoutCount"),
    styles: countOf("RecalcStyleCount"),
  };
};

/** 描画が落ち着いた後に `run` を実行し、`run` の戻り値と、`run` の間に増えたレイアウトの計算とスタイルの計算の回数を返却する */
export const countLayouts = async <T>(
  run: () => T | Promise<T>,
): Promise<{ result: T; layouts: number; styles: number }> => {
  for (let frame = 0; frame < 2; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  const before = await renderingCounts();
  const result = await run();
  // 残っている計算を次のフレームに任せず、ここで終える
  document.body.getBoundingClientRect();
  const after = await renderingCounts();
  return {
    result,
    layouts: after.layouts - before.layouts,
    styles: after.styles - before.styles,
  };
};
