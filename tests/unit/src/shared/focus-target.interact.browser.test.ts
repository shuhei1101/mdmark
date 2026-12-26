import { afterEach, beforeAll, expect, test } from "vitest";
import type * as FocusTargetInteractModule from "../../../../src/shared/focus-target.interact.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { elementOf } from "../../../checked.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** フォーカスの取得と移動を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFocus = () =>
  loadSource(
    import.meta.glob<typeof FocusTargetInteractModule>(
      "../../../../src/shared/focus-target.interact.ts",
    ),
  );

beforeAll(() => {
  addStyles();
});

afterEach(() => {
  removeRoots();
  window.scrollTo(0, 0);
});

/** 範囲の中のボタン（文書の順） */
const buttonsIn = (root: HTMLElement): HTMLButtonElement[] => [
  ...root.querySelectorAll("button"),
];

// 範囲の中の HTML と SVG の要素のみを返却する（正常系）
test("test_focused_element_in", async () => {
  // 準備
  const { focusedElementIn } = await loadFocus();
  const root = createRootFromHtml(
    '<button type="button">中</button><svg width="20" height="20"><circle tabindex="0" cx="10" cy="10" r="5"></circle></svg>',
  );
  const outside = createRootFromHtml('<button type="button">外</button>');
  const button = defined(buttonsIn(root)[0]);
  const circle = elementOf({
    value: root.querySelector("circle"),
    type: SVGElement,
  });
  // 実行
  const results = [button, circle, defined(buttonsIn(outside)[0])].map(
    (target) => {
      target.focus();
      expect(document.activeElement).toBe(target);
      return focusedElementIn(root);
    },
  );
  // 検証
  expect(results).toEqual([button, circle, undefined]);
});

// フォーカスを持つ要素を取り除いた後のみ true にする（正常系）
test("test_is_focus_lost", async () => {
  // 準備
  const { isFocusLost } = await loadFocus();
  const root = createRootFromHtml('<button type="button">中</button>');
  const button = defined(buttonsIn(root)[0]);
  button.focus();
  // 実行
  const before = isFocusLost();
  button.remove();
  const after = isFocusLost();
  // 検証
  expect([before, after]).toEqual([false, true]);
});

// フォーカスできる要素のみを、名前の決まりの順で記録する（正常系）
test("test_capture_content", async () => {
  // 準備
  const { captureContent } = await loadFocus();
  const area = createRootFromHtml(
    '<button type="button" aria-label="編集">鉛筆</button><button type="button" disabled>移動</button><button type="button"><img alt="削除"></button><a href="#top" title="開く"></a>',
  );
  const element = defined(buttonsIn(area)[2]);
  // 実行
  const content = captureContent({ area, element });
  // 検証
  expect(content).toEqual({
    element,
    items: [
      { tag: "button", name: "編集" },
      { tag: "button", name: "削除" },
      { tag: "a", name: "開く" },
    ],
    index: 1,
  });
});

// 同じ要素、対応する要素の順に返却し、無ければ undefined にする（正常系）
test("test_content_in", async () => {
  // 準備
  const { captureContent, contentIn } = await loadFocus();
  /** 文字のボタンを並べた範囲 */
  const drawArea = (...labels: string[]): HTMLElement =>
    createRootFromHtml(
      labels.map((label) => `<button type="button">${label}</button>`).join(""),
    );
  const before = drawArea("着手", "削除");
  const element = defined(buttonsIn(before)[0]);
  const content = captureContent({ area: before, element });
  const swapped = drawArea("削除", "着手");
  const removed = drawArea("削除");
  const moved = drawArea("削除");
  element.textContent = "完了";
  moved.append(element);
  // 実行
  const results = [moved, swapped, removed, undefined].map((area) =>
    contentIn({ area, content }),
  );
  // 検証
  expect(results).toEqual([
    element,
    buttonsIn(swapped)[1],
    undefined,
    undefined,
  ]);
});

// 受けない候補を飛ばし、スクロールせずに最初の候補へ移す（正常系）
test("test_focus_first", async () => {
  // 準備
  const { focusFirst } = await loadFocus();
  const root = createRootFromHtml(
    '<button type="button" style="display: none">隠れた</button><button type="button" disabled>無効</button><button type="button">画面の中</button><div style="height: 5000px"></div><button type="button">画面の外</button>',
  );
  const [hidden, disabled, inside, outside] = buttonsIn(root);
  const scrollY = window.scrollY;
  // 実行
  const moved = focusFirst([undefined, hidden, disabled, outside, inside]);
  // 検証
  expect(moved).toBe(outside);
  expect(document.activeElement).toBe(outside);
  expect(window.scrollY).toBe(scrollY);
  // 実行
  const none = focusFirst([undefined, hidden, disabled]);
  // 検証
  expect(none).toBeUndefined();
});

// Tab キーで移れる要素のみを返却する（正常系）
test("test_contents_of", async () => {
  // 準備
  const { contentsOf } = await loadFocus();
  const root = createRootFromHtml(
    '<a href="#x">リンク</a><button type="button" disabled>無効</button><span tabindex="-1">外</span><span tabindex="0">中</span>文字',
  );
  // 実行
  const contents = contentsOf(root);
  // 検証
  expect(contents.map((element) => element.textContent)).toEqual([
    "リンク",
    "中",
  ]);
});
