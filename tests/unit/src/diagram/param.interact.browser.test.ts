import { afterEach, beforeAll, expect, test, vi } from "vitest";
import type { MdmarkParamDefinition } from "../../../../src/diagram/definition.ts";
import { paramDefinitionOf } from "../../../definitions.ts";
import { valueAt } from "../../../value-at.ts";
import { STRENGTH_TEXT, wrapDirective } from "../../helpers/diagrams.ts";
import { addStyles, createRoot, removeRoots } from "../../helpers/dom.ts";
import {
  drawnParam,
  paramMarkdown,
  paramsOf,
  paramText,
  setParam,
} from "../../helpers/params.ts";

/** 操作できる部品の操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadParams = () => import("../../../../src/diagram/param.interact.ts");

const detachers: Array<() => void> = [];

beforeAll(() => {
  addStyles();
});

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  vi.restoreAllMocks();
});

/** 見本の操作できる部品を描いた要素と、その定義 */
const createParamRoot = (): {
  root: HTMLElement;
  definitions: MdmarkParamDefinition[];
} => {
  const { root } = createRoot(
    wrapDirective({ directive: "param", json: STRENGTH_TEXT }),
  );
  return {
    root,
    definitions: [paramDefinitionOf(STRENGTH_TEXT)],
  };
};

/** スライダーを値にして `input` を送信する */
const setSlider = ({
  root,
  value,
}: {
  root: HTMLElement;
  value: number;
}): void => {
  const slider = root.querySelector<HTMLInputElement>('input[type="range"]');
  if (!slider) {
    throw new Error("スライダーが無い");
  }
  slider.value = String(value);
  slider.dispatchEvent(new Event("input", { bubbles: true }));
};

/** 今の値を写すボタンを押す */
const copy = async (root: HTMLElement): Promise<void> => {
  const copyButton = [...root.querySelectorAll("button")].find(
    (candidate) =>
      candidate.getAttribute("aria-label")?.includes("コピーする") ||
      candidate.textContent.includes("コピーする"),
  );
  if (!copyButton) {
    throw new Error("今の値を写すボタンが無い");
  }
  copyButton.click();
  await Promise.resolve();
};

// 値を変えて写す（正常系）
test("test_attach_params", async () => {
  // 準備
  const { attachParams } = await loadParams();
  const { root, definitions } = createParamRoot();
  const written: string[] = [];
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation((text) => {
    written.push(text);
    return Promise.resolve();
  });
  detachers.push(attachParams({ root, definitions }));
  // 実行
  setSlider({ root, value: 8 });
  await copy(root);
  // 検証
  await vi.waitFor(() => {
    expect(root.textContent).toContain("クリップボードにコピーしました");
  });
  expect(root.querySelector("output")?.textContent).toBe("8");
  expect(
    valueAt({
      value: JSON.parse(written[0] ?? "{}"),
      path: ["strength", "value"],
    }),
  ).toBe(8);
});

// 拒まれたら、選んで写せる JSON を出す（異常系）
test("test_attach_params_when_clipboard_denied", async () => {
  // 準備
  const { attachParams } = await loadParams();
  const { root, definitions } = createParamRoot();
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
    new DOMException("denied", "NotAllowedError"),
  );
  detachers.push(attachParams({ root, definitions }));
  setSlider({ root, value: 8 });
  // 実行
  await copy(root);
  // 検証
  await vi.waitFor(() => {
    const fallback = root.querySelector<HTMLElement>("pre");
    expect(fallback).not.toBeNull();
    expect(fallback?.hidden).toBe(false);
  });
  const text = root.querySelector("pre")?.textContent ?? "";
  expect(
    valueAt({ value: JSON.parse(text), path: ["strength", "value"] }),
  ).toBe(8);
});

// data-param-index の順の定義を参照する（正常系）
test("test_attach_params_when_indexed", async () => {
  // 準備: 番号を付けてから、2 つの部品の順を入れ替える
  const { attachParams, tagParams } = await loadParams();
  const targets = [
    { title: "A", base: 10 },
    { title: "B", base: 40 },
  ];
  const { root } = createRoot(targets.map(paramMarkdown).join("\n"));
  tagParams({ root });
  const [first, second] = paramsOf(root);
  if (first === undefined || second === undefined) {
    throw new Error("操作できる部品が 2 つ無い");
  }
  first.before(second);
  detachers.push(
    attachParams({
      root,
      definitions: targets.map((target) =>
        paramDefinitionOf(paramText(target)),
      ),
    }),
  );
  // 実行
  for (const param of paramsOf(root)) {
    setParam({ param, value: 8 });
  }
  // 検証
  expect(drawnParam(first)).toEqual({ value: 8, base: 10 });
  expect(drawnParam(second)).toEqual({ value: 8, base: 40 });
});

/** 操作できる部品の代わりの空の要素を持つ HTML を、`template` の中身にする */
const paramFragment = (html: string): DocumentFragment => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content;
};

/** 部品の代わりの空の要素の、定義の番号を並びの順に返却する */
const paramIndexes = (root: ParentNode): (string | undefined)[] =>
  paramsOf(root).map((param) => param.dataset["paramIndex"]);

// 並びの順に offset を加算した番号を付け、付いている番号を変えない（正常系）
test("test_tag_params", async () => {
  // 準備
  const { tagParams } = await loadParams();
  const root = paramFragment(
    '<div class="mdmark-param"></div><div class="mdmark-param" data-param-index="9"></div><div class="mdmark-param"></div>',
  );
  // 実行
  tagParams({ root, offset: 2 });
  // 検証
  expect(paramIndexes(root)).toEqual(["2", "9", "4"]);
});

// element を指定すると、その中の部品のみに root の中の順で番号を付ける（正常系）
test("test_tag_params_when_element", async () => {
  // 準備
  const { tagParams } = await loadParams();
  const root = paramFragment(
    '<div class="mdmark-param"></div><section><div class="mdmark-param"></div></section>',
  );
  const element = root.querySelector("section");
  if (element === null) {
    throw new Error("番号を付ける範囲が無い");
  }
  // 実行
  tagParams({ root, element });
  // 検証
  expect(paramIndexes(root)).toEqual([undefined, "1"]);
});
