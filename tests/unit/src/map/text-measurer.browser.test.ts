import { afterEach, expect, test, vi } from "vitest";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";

/** 幅の計測を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMeasurer = () => import("../../../../src/map/text-measurer.ts");

afterEach(() => {
  removeRoots();
  vi.restoreAllMocks();
});

/** 書体を指定した範囲 */
const rangeOf = (font: string): HTMLElement => {
  const root = createRootFromHtml("<div></div>");
  root.style.fontFamily = font;
  return root;
};

/** 描いた 1 行の幅 */
const drawnWidth = ({
  range,
  text,
  style,
}: {
  range: HTMLElement;
  text: string;
  style: string;
}): number => {
  const element = document.createElement("span");
  element.style.cssText = `position:absolute;white-space:pre;letter-spacing:0;${style}`;
  element.textContent = text;
  range.append(element);
  const { width } = element.getBoundingClientRect();
  element.remove();
  return width;
};

// 範囲の書体で測る（正常系）
test("test_text_measurer_of", async () => {
  // 準備
  const { textMeasurerOf } = await loadMeasurer();
  const range = rangeOf("monospace");
  // 実行
  const { measureText } = textMeasurerOf({
    range,
    text: { size: 12, weight: 700 },
  });
  // 検証
  for (const text of ["iiii", "WWWW", "申込書類"])
    expect(measureText(text)).toBeCloseTo(
      drawnWidth({ range, text, style: "font-size:12px;font-weight:700" }),
      0,
    );
});

// 書体が変わったかを返却する（正常系）
test("test_text_measurer_of_when_font_changes", async () => {
  // 準備
  const { textMeasurerOf } = await loadMeasurer();
  const range = rangeOf("monospace");
  const { measureText, remeasure } = textMeasurerOf({
    range,
    text: { size: 12, weight: 400 },
  });
  const before = measureText("iiii");
  // 実行・検証
  expect(remeasure()).toBe(false);
  expect(measureText("iiii")).toBe(before);
  range.style.fontFamily = "sans-serif";
  expect(remeasure()).toBe(true);
  expect(measureText("iiii")).toBeLessThan(before);
});

// canvas を使用できない（異常系）
test("test_text_measurer_of_when_canvas_missing", async () => {
  // 準備
  const { textMeasurerOf } = await loadMeasurer();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  // 実行・検証
  expect(() =>
    textMeasurerOf({
      range: rangeOf("monospace"),
      text: { size: 12, weight: 400 },
    }),
  ).toThrow("canvas の 2D の描画を使えません");
});
