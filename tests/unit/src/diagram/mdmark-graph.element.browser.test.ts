import { afterEach, beforeAll, expect, onTestFinished, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type * as MdmarkGraphElementModule from "../../../../src/diagram/mdmark-graph.element.ts";
import { chartDefinitionOf } from "../../../definitions.ts";
import { unchecked } from "../../../unchecked.ts";
import { recordAt } from "../../../value-at.ts";
import {
  REPLY_TIME_TEXT,
  STRENGTH_TEXT,
  wrapDirective,
} from "../../helpers/diagrams.ts";
import { addStyles } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import {
  appendReading,
  pageAnchor,
  readAt,
  topOf,
} from "../../helpers/reading.ts";
import { renderDoc } from "../../helpers/render.ts";

/** グラフと操作できる部品のカスタム要素を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadElement = () =>
  loadSource(
    import.meta.glob<typeof MdmarkGraphElementModule>(
      "../../../../src/diagram/mdmark-graph.element.ts",
    ),
  );

const elements: HTMLElement[] = [];

beforeAll(async () => {
  addStyles();
  const { defineGraphElements } = await loadElement().catch(() => ({
    defineGraphElements: undefined,
  }));
  defineGraphElements?.(customElements);
});

afterEach(() => {
  for (const element of elements.splice(0)) {
    element.remove();
  }
});

/** 型 MdmarkGraphElement・MdmarkParamGraphElement のプロパティを持つ要素 */
type GraphElement = HTMLElement & { definition?: unknown };

/** ページに配置した要素 */
const createElement = (name: "mdmark-graph" | "mdmark-param-graph") => {
  const element: GraphElement = document.createElement(name);
  document.body.append(element);
  elements.push(element);
  return element;
};

/** 描き終えるまで待つ */
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

/** 見本の操作できる部品の定義のスライダーのキーを `rate` にしたもの */
const rateDefinition = (): Record<string, unknown> => {
  const definition = recordAt({ value: JSON.parse(STRENGTH_TEXT), path: [] });
  return {
    ...definition,
    knob: {
      ...recordAt({ value: definition, path: ["knob"] }),
      key: "rate",
    },
  };
};

/** 図の枠の中の SVG の要素の名前を並べる（ID の振り直しに左右されない比べ方） */
const svgShape = (root: ParentNode): string[] => {
  return [...root.querySelectorAll("figure.mdmark-diagram svg *")].map(
    (node) => node.tagName,
  );
};

// 定義から図の枠とグラフを描く（正常系）
test("test_render_now", async () => {
  // 準備
  await loadElement();
  const element = createElement("mdmark-graph");
  const expected = document.createElement("div");
  expected.innerHTML = renderDoc({
    markdown: wrapDirective({ directive: "chart", json: REPLY_TIME_TEXT }),
  }).html;
  // 実行
  element.definition = chartDefinitionOf(REPLY_TIME_TEXT);
  await flush();
  // 検証
  expect(element.firstElementChild?.classList.contains("mdmark")).toBe(true);
  expect(element.querySelectorAll("figure.mdmark-diagram")).toHaveLength(1);
  expect(svgShape(element)).toEqual(svgShape(expected));
});

// 定義を代入し直すと、図の枠の倍率を保って描き直す（正常系）
test("test_render_now_when_redrawn", async () => {
  // 準備
  await loadElement();
  const element = createElement("mdmark-graph");
  const definition = recordAt({ value: JSON.parse(REPLY_TIME_TEXT), path: [] });
  element.definition = definition;
  await flush();
  const zoomIn = () =>
    element.querySelector<HTMLButtonElement>('[data-tool="in"]')?.click();
  zoomIn();
  zoomIn();
  const zoomText = () =>
    element.querySelector('[data-tool="fit"]')?.textContent ?? "";
  const before = zoomText();
  // 実行
  element.definition = { ...definition, updated: "2026-11-25" };
  await flush();
  // 検証
  expect(before).not.toBe("100%");
  expect(zoomText()).toBe(before);
});

// 誤った定義は通知ブロックを描く（異常系）
test("test_render_now_when_invalid", async () => {
  // 準備
  await loadElement();
  const element = createElement("mdmark-graph");
  const { title: _title, ...withoutTitle } = recordAt({
    value: JSON.parse(REPLY_TIME_TEXT),
    path: [],
  });
  // 実行
  const assign = () => {
    element.definition = withoutTitle;
  };
  expect(assign).not.toThrow();
  await flush();
  // 検証
  const notice = element.querySelector(".mdmark-notice");
  expect(notice?.innerHTML).toContain("この図を表示できません");
  expect(element.querySelector("figure.mdmark-diagram svg")).toBeNull();
});

// スライダーの値の変更を送信する（正常系）
test("test_render_now_when_param_changed", async () => {
  // 準備
  await loadElement();
  const element = createElement("mdmark-param-graph");
  const changes = vi.fn();
  element.addEventListener("mdmark-param-change", (event) => {
    changes((event as CustomEvent).detail);
  });
  element.definition = rateDefinition();
  await flush();
  const assignedChanges = changes.mock.calls.length;
  const slider = element.querySelector<HTMLInputElement>('input[type="range"]');
  // 実行
  if (slider) {
    slider.value = "8";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // 検証
  expect(assignedChanges).toBe(0);
  expect(changes).toHaveBeenCalledTimes(1);
  expect(changes).toHaveBeenCalledWith({ key: "rate", value: 8 });
});

// 未登録の名前だけ登録する（正常系）
test("test_define_graph_elements", async () => {
  // 準備
  const { defineGraphElements, MdmarkParamGraphElement } = await loadElement();
  const define = vi.fn();
  const registry = unchecked<CustomElementRegistry>({
    get: vi.fn((name: string) =>
      name === "mdmark-graph" ? class extends HTMLElement {} : undefined,
    ),
    define,
  });
  // 実行
  defineGraphElements(registry);
  // 検証
  expect(define).toHaveBeenCalledTimes(1);
  expect(define).toHaveBeenCalledWith(
    "mdmark-param-graph",
    MdmarkParamGraphElement,
  );
});

/** 1 つ目の系列のグラフの項目 */
const chartItems = (element: HTMLElement): SVGElement[] => [
  ...element.querySelectorAll<SVGElement>(
    'figure g[data-series="1"] [data-tip-owner^="item:"]',
  ),
];

// 描き直しの後に、対応する項目へフォーカスを戻し、全画面のモーダルを閉じる（正常系）
test("test_render_now_when_focused", async () => {
  // 準備
  await loadElement();
  const element = createElement("mdmark-graph");
  const redraw = async () => {
    element.definition = chartDefinitionOf(REPLY_TIME_TEXT);
    await flush();
  };
  await redraw();
  const before = chartItems(element)[1];
  before?.focus();
  // 実行
  await redraw();
  // 検証
  expect(before?.isConnected).toBe(false);
  expect(document.activeElement).toBe(chartItems(element)[1]);
  // 実行: 全画面のモーダルを開いて代入する
  element.querySelector<HTMLButtonElement>('[data-tool="fullscreen"]')?.click();
  expect(document.querySelector("dialog[open]")).not.toBeNull();
  await redraw();
  // 検証
  expect(document.querySelector("dialog")).toBeNull();
  expect(document.activeElement).toBe(
    element.querySelector('[data-tool="more"]'),
  );
  // 実行: 要素の外がフォーカスを持つ
  const outside = document.createElement("button");
  document.body.append(outside);
  elements.push(outside);
  outside.focus();
  await redraw();
  // 検証
  expect(document.activeElement).toBe(outside);
});

// スライダーを動かすたびに代入しても、スライダーがフォーカスを保つ（正常系）
test("test_render_now_when_param_focused", async () => {
  // 準備
  await loadElement();
  const element = createElement("mdmark-param-graph");
  const definitionAt = (value: number) => {
    const definition = rateDefinition();
    return {
      ...definition,
      knob: { ...recordAt({ value: definition, path: ["knob"] }), value },
    };
  };
  const changes: number[] = [];
  element.addEventListener("mdmark-param-change", (event) => {
    const { value } = (event as CustomEvent<{ value: number }>).detail;
    changes.push(value);
    element.definition = definitionAt(value);
  });
  element.definition = definitionAt(5);
  await flush();
  const slider = () =>
    element.querySelector<HTMLInputElement>('input[type="range"]');
  slider()?.focus();
  // 実行
  for (let count = 0; count < 3; count += 1) {
    await userEvent.keyboard("{ArrowRight}");
    await flush();
  }
  // 検証
  expect(document.activeElement).toBe(slider());
  expect(slider()?.value).toBe("8");
  expect(changes).toEqual([6, 7, 8]);
});

// 描き直しても、要素より後ろの段落の位置を保つ（正常系）
test.each([
  { name: "mdmark-graph", display: "" },
  { name: "mdmark-graph", display: "block" },
  { name: "mdmark-param-graph", display: "" },
  { name: "mdmark-param-graph", display: "block" },
] as const)(
  "test_render_now_when_reading_below ($name $display)",
  async ({ name, display }) => {
    // 準備
    await loadElement();
    const element = createElement(name);
    element.style.display = display;
    const definition: unknown =
      name === "mdmark-graph" ? JSON.parse(REPLY_TIME_TEXT) : rateDefinition();
    element.definition = definition;
    await flush();
    const { paragraph, remove } = appendReading({ parent: document.body });
    onTestFinished(() => {
      remove();
      window.scrollTo({ top: 0, behavior: "instant" });
    });
    readAt(paragraph);
    const before = topOf(paragraph);
    for (const next of [structuredClone(definition), { unknown: true }]) {
      // 実行
      element.definition = next;
      await flush();
      // 検証
      expect(Math.abs(topOf(paragraph) - before)).toBeLessThanOrEqual(1);
      expect(pageAnchor()).toBe("");
    }
  },
);
