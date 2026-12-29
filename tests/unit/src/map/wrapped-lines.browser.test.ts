import { afterEach, expect, test, vi } from "vitest";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";

/** 長い文字の行の数の計測を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadWrappedLines = () => import("../../../../src/map/wrapped-lines.ts");

afterEach(() => {
  vi.restoreAllMocks();
  removeRoots();
});

/** 幅 60px・行の高さ 18px・10px の等幅の文字の要素（1 行に 6 文字まで入る全角 6 文字 = 60px） */
const TEXT_STYLE =
  "width:60px;font:10px/18px monospace;overflow-wrap:anywhere;word-break:break-all";

// 属性と、改行を持つ文字（正常系）
test("test_wrapped_text_attributes", async () => {
  // 準備
  const { wrappedTextAttributes } = await loadWrappedLines();
  // 実行・検証
  expect(
    wrappedTextAttributes({ key: 'a"b', text: "長い文字", lines: 2 }),
  ).toBe(' data-wrap-key="a&quot;b" data-wrap-lines="2"');
  expect(
    wrappedTextAttributes({ key: "a", text: "一つ\n二つ", lines: 2 }),
  ).toBe("");
});

// 折り返した行数と倍率（正常系）
test("test_drawn_lines_of", async () => {
  // 準備
  const { drawnLinesOf } = await loadWrappedLines();
  const drawnAt = (transform: string): number => {
    const root = createRootFromHtml(
      `<div class="outer" style="transform:${transform};transform-origin:0 0"><div class="box"><p style="${TEXT_STYLE}">${"字".repeat(15)}</p></div></div>`,
    );
    return drawnLinesOf({
      box: root.querySelector<HTMLElement>(".box") as HTMLElement,
      text: root.querySelector<HTMLElement>("p") as HTMLElement,
    });
  };
  // 実行・検証
  expect(drawnAt("none")).toBe(3);
  expect(drawnAt("scale(2)")).toBe(3);
});

// 表示していない要素（正常系）
test("test_drawn_lines_of_when_hidden", async () => {
  // 準備
  const { drawnLinesOf } = await loadWrappedLines();
  const root = createRootFromHtml(
    `<div class="box" style="display:none"><p style="${TEXT_STYLE}">字</p></div>`,
  );
  // 実行・検証
  expect(
    drawnLinesOf({
      box: root.querySelector<HTMLElement>(".box") as HTMLElement,
      text: root.querySelector<HTMLElement>("p") as HTMLElement,
    }),
  ).toBe(0);
});

/** 2 行に折り返す文字と 1 行に収まる文字を持つ図の中身 */
const stageOf = (): HTMLElement =>
  createRootFromHtml(
    `<div class="stage"><p style="${TEXT_STYLE}" data-wrap-key="long" data-wrap-lines="1">${"字".repeat(10)}</p><p style="${TEXT_STYLE}" data-wrap-key="short" data-wrap-lines="3">字</p></div>`,
  ).querySelector<HTMLElement>(".stage") as HTMLElement;

// 配置に使用した行数と描いた行数（正常系）
test("test_measure_wrapped_lines", async () => {
  // 準備
  const { measureWrappedLines } = await loadWrappedLines();
  // 実行
  const measured = measureWrappedLines({ stage: stageOf(), known: {} });
  // 検証
  expect(measured).toEqual([
    { key: "long", used: 1, drawn: 2 },
    { key: "short", used: 3, drawn: 1 },
  ]);
});

// 測り終えた文字を飛ばす（正常系）
test("test_measure_wrapped_lines_when_known", async () => {
  // 準備
  const { measureWrappedLines } = await loadWrappedLines();
  const stage = stageOf();
  const measure = vi.spyOn(Range.prototype, "getBoundingClientRect");
  // 実行
  const measured = measureWrappedLines({
    stage,
    known: { long: 2, short: 1 },
  });
  // 検証
  expect(measured).toEqual([]);
  expect(measure).not.toHaveBeenCalled();
});
