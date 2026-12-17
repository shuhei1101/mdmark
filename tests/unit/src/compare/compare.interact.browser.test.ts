import { afterEach, expect, test, vi } from "vitest";
import type * as CompareInteractModule from "../../../../src/compare/compare.interact.ts";
import { resolveConfig } from "../../../../src/config.ts";
import { renderDocument } from "../../../../src/render/index.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 2 つの文を比べる範囲の操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadInteract = () =>
  loadSource(
    import.meta.glob<typeof CompareInteractModule>(
      "../../../../src/compare/compare.interact.ts",
    ),
  );

const detachers: Array<() => void> = [];

/** `mode` の見せ方で、2 項目めを書き換えた箇条書きを比べる文書 */
const compareMarkdown = (mode: string): string =>
  [
    `<!-- compare: {"mode": "${mode}"} -->`,
    "",
    "### 変更前",
    "",
    "- 読み込みは 1 回",
    "- 書き込みは 2 回",
    "",
    "### 変更後",
    "",
    "- 読み込みは 1 回",
    "- 書き込みは 1 回",
    "",
    "<!-- /compare -->",
    "",
  ].join("\n");

/** 文書を元の行番号を残して描き、`width` の幅の描く先に配置する */
const createCompareRoot = ({
  mode,
  width,
}: {
  mode: string;
  width: number;
}): HTMLElement => {
  addStyles();
  const config = resolveConfig({ config: { features: {} } });
  const { html } = renderDocument({ markdown: compareMarkdown(mode), config });
  const root = createRootFromHtml(html);
  root.style.width = `${String(width)}px`;
  return root;
};

/** 範囲に操作を付ける（描き直した中身には何も付けない） */
const attach = async (root: HTMLElement): Promise<void> => {
  const { attachCompare } = await loadInteract();
  detachers.push(attachCompare({ root, options: { attach: () => () => {} } }));
};

/** 文言の見せ方のボタン */
const modeButton = ({
  root,
  label,
}: {
  root: HTMLElement;
  label: string;
}): HTMLButtonElement => {
  const button = [
    ...root.querySelectorAll<HTMLButtonElement>(
      ".mdmark-compare-bar button[aria-pressed]",
    ),
  ].find((candidate) => candidate.textContent === label);
  if (button === undefined) {
    throw new Error(`見せ方のボタンが無い: ${label}`);
  }
  return button;
};

/** インラインの中身（削除と追加のブロック）がある */
const hasInline = (root: HTMLElement): boolean => {
  const body = root.querySelector(".mdmark-compare-body");
  return (
    body?.querySelector('[data-kind="del"]') !== null &&
    body?.querySelector('[data-kind="add"]') !== null &&
    root.querySelector(".mdmark-diff-pair") === null
  );
};

/** 要素が見えている（表示の領域を持つ） */
const isVisible = (element: Element | null | undefined): boolean => {
  return element instanceof HTMLElement && element.getClientRects().length > 0;
};

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  vi.restoreAllMocks();
});

// マーカーの mode の見せ方でボタンを付ける（正常系）
test("test_attach_compare", async () => {
  // 準備
  const root = createCompareRoot({ mode: "side-by-side", width: 1280 });
  // 実行
  await attach(root);
  // 検証
  expect(
    modeButton({ root, label: "横並び" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(root.querySelector(".mdmark-diff-pair")).not.toBeNull();
});

// ボタンで見せ方を切り替え、フォーカスを保つ（正常系）
test("test_attach_compare_when_switched", async () => {
  // 準備
  const root = createCompareRoot({ mode: "tabs", width: 1280 });
  await attach(root);
  // 実行
  modeButton({ root, label: "インライン" }).click();
  // 検証
  const button = modeButton({ root, label: "インライン" });
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(document.activeElement).toBe(button);
  expect(hasInline(root)).toBe(true);
});

// 矢印のキーはフォーカスだけを移す（正常系）
test("test_attach_compare_when_arrow_key", async () => {
  // 準備
  const root = createCompareRoot({ mode: "tabs", width: 1280 });
  await attach(root);
  modeButton({ root, label: "タブ" }).focus();
  // 実行
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
  );
  // 検証
  expect(document.activeElement).toBe(modeButton({ root, label: "横並び" }));
  expect(modeButton({ root, label: "タブ" }).getAttribute("aria-pressed")).toBe(
    "true",
  );
});

// 狭い幅では横並びをインラインで出し、幅を戻すと横並びに戻す（正常系）
test("test_attach_compare_when_narrow", async () => {
  // 準備
  const root = createCompareRoot({ mode: "side-by-side", width: 1280 });
  await attach(root);
  // 実行
  root.style.width = "390px";
  await vi.waitFor(() => {
    expect(hasInline(root)).toBe(true);
  });
  const narrow = root
    .querySelector(".mdmark-compare")
    ?.hasAttribute("data-narrow");
  root.style.width = "1280px";
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector(".mdmark-diff-pair")).not.toBeNull();
  });
  expect(
    modeButton({ root, label: "横並び" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(narrow).toBe(true);
  expect(
    root.querySelector(".mdmark-compare")?.hasAttribute("data-narrow"),
  ).toBe(false);
  expect(isVisible(modeButton({ root, label: "横並び" }))).toBe(true);
});

// タブの見せ方は狭い幅にしても描き直さず、data-narrow で横並びのボタンを隠す（正常系）
test("test_attach_compare_when_narrow_tabs", async () => {
  // 準備
  const root = createCompareRoot({ mode: "tabs", width: 1280 });
  await attach(root);
  const before = root.querySelector(".mdmark-compare");
  // 実行
  root.style.width = "390px";
  // 検証
  await vi.waitFor(() => {
    expect(
      root.querySelector(".mdmark-compare")?.hasAttribute("data-narrow"),
    ).toBe(true);
  });
  expect(root.querySelector(".mdmark-compare")).toBe(before);
  expect(isVisible(modeButton({ root, label: "横並び" }))).toBe(false);
  expect(modeButton({ root, label: "タブ" }).getAttribute("aria-pressed")).toBe(
    "true",
  );
});

// 狭い幅の横並びを印刷の前後で切り替える（正常系）
test("test_attach_compare_when_print_narrow", async () => {
  // 準備
  const root = createCompareRoot({ mode: "side-by-side", width: 390 });
  await attach(root);
  await vi.waitFor(() => {
    expect(hasInline(root)).toBe(true);
  });
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  const printing = root.querySelector(".mdmark-diff-pair");
  window.dispatchEvent(new Event("afterprint"));
  // 検証
  expect(printing).not.toBeNull();
  expect(hasInline(root)).toBe(true);
});

// 削除する関数で render の構造に戻す（正常系）
test("test_attach_compare_when_detached", async () => {
  // 準備
  const root = createCompareRoot({ mode: "tabs", width: 1280 });
  const { attachCompare } = await loadInteract();
  const detach = attachCompare({ root, options: { attach: () => () => {} } });
  // 実行
  detach();
  // 検証
  expect(root.querySelector(".mdmark-compare-bar")).toBeNull();
  const texts = [...root.querySelectorAll(".mdmark-compare-text")];
  expect(texts).toHaveLength(2);
  expect(texts.every((text) => isVisible(text))).toBe(true);
});

// タブの並びをバーへ移して切り替えを保つ（正常系）
test("test_attach_compare_when_tabs", async () => {
  // 準備
  const root = createCompareRoot({ mode: "tabs", width: 1280 });
  await attach(root);
  const bar = root.querySelector(".mdmark-compare-bar");
  const tabs = [...(bar?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
  // 実行
  tabs[1]?.click();
  // 検証
  const tablist = bar?.querySelector('[role="tablist"]');
  const group = bar?.querySelector('[role="group"]');
  expect(tablist).not.toBeNull();
  expect(
    tablist && group
      ? tablist.compareDocumentPosition(group) &
          Node.DOCUMENT_POSITION_FOLLOWING
      : 0,
  ).not.toBe(0);
  expect(root.querySelector('.mdmark-tabs [role="tablist"]')).toBeNull();
  expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
  const panels = [...root.querySelectorAll('[role="tabpanel"]')];
  expect(panels.map((panel) => isVisible(panel))).toEqual([false, true]);
  expect(panels[1]?.textContent).toContain("書き込みは 1 回");
});

// タブの見せ方を印刷の前後で切り替える（正常系）
test("test_attach_compare_when_print_tabs", async () => {
  // 準備
  const root = createCompareRoot({ mode: "tabs", width: 1280 });
  await attach(root);
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  const printing = {
    bar: root.querySelector(".mdmark-compare-bar"),
    tablist: root.querySelector('[role="tablist"]'),
    names: root.querySelectorAll(".mdmark-compare-name").length,
  };
  window.dispatchEvent(new Event("afterprint"));
  // 検証
  expect(printing).toEqual({ bar: null, tablist: null, names: 2 });
  expect(
    root.querySelector('.mdmark-compare-bar [role="tablist"]'),
  ).not.toBeNull();
});
