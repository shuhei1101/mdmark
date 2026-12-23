import { cdp } from "vitest/browser";
import {
  type LayoutSteps,
  runLayoutSteps,
} from "../../../src/shared/layout-steps.logic.ts";
import { defined } from "../../../src/shared/narrow.logic.ts";

/** 工程に区切った処理を最後まで進め、処理の戻り値を返却する */
export const runSteps = <T>(steps: LayoutSteps<T>): T => {
  const results = runLayoutSteps([steps]);
  if (results.length !== 1) {
    throw new Error("処理が終わっていない");
  }
  return results[0] as T;
};

/** ページが実行したレイアウトの計算の回数の累計 */
const layoutCount = async (): Promise<number> => {
  await cdp().send("Performance.enable");
  const { metrics } = await cdp().send("Performance.getMetrics");
  return defined(metrics.find(({ name }) => name === "LayoutCount")).value;
};

/** 描画が落ち着いた後に `run` を実行し、`run` の戻り値と、`run` の間に増えたレイアウトの計算の回数を返却する */
export const countLayouts = async <T>(
  run: () => T,
): Promise<{ result: T; layouts: number }> => {
  for (let frame = 0; frame < 2; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  const before = await layoutCount();
  const result = run();
  return { result, layouts: (await layoutCount()) - before };
};
