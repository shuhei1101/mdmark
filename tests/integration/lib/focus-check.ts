import { expect, onTestFinished, vi } from "vitest";

/** フォーカスを受ける要素 */
type Focusable = HTMLElement | SVGElement;

/** ページをスクロールできるようにする余白の高さ（px） */
const SPACER_HEIGHT = 4000;
/** 代入の前にスクロールする位置（px）。フォーカスを持つ要素が画面の外に出る */
const SCROLL_TOP = 1500;

/** 値が無ければ、無いものの名前で例外を投げる */
const existing = <T>({
  value,
  label,
}: {
  value: T | null | undefined;
  label: string;
}): T => {
  if (value === null || value === undefined) {
    throw new Error(`要素が無い: ${label}`);
  }
  return value;
};

/** `root` の中の、セレクターの最初の要素を参照する関数を作る */
export const selectIn =
  (root: ParentNode) =>
  (selector: string): (() => Focusable) =>
  () =>
    existing({
      value: root.querySelector<Focusable>(selector),
      label: selector,
    });

/** 要素の後ろに、ボタンと、ページをスクロールできる余白を配置し、ボタンを返却する。要素の高さの変化に合わせてブラウザが位置を調整しないよう、ページのスクロールアンカーをテストの終わりまで無効にする */
export const placeAfter = (element: Element): HTMLButtonElement => {
  const button = document.createElement("button");
  button.textContent = "要素の後ろ";
  const spacer = document.createElement("div");
  spacer.style.height = `${String(SPACER_HEIGHT)}px`;
  element.after(button, spacer);
  const { style } = document.documentElement;
  style.setProperty("overflow-anchor", "none");
  onTestFinished(() => {
    style.removeProperty("overflow-anchor");
  });
  return button;
};

/** 代入の前後のフォーカスの確認 */
export type FocusCase = {
  /** 失敗したときに出す名前 */
  label: string;
  /** 代入の前にフォーカスを移す要素（省くと、今フォーカスを持つ要素のまま代入する） */
  from?: () => Focusable;
  /** 代入する */
  assign: () => void;
  /** 代入の後にフォーカスを持つ要素 */
  to: () => Element;
  /** 描き直しで置き換わる要素（置き換わるまで待つ） */
  replaced: () => Element;
  /** 横のスクロールの位置を保つ要素。代入の前に右端までスクロールする */
  scroller?: () => Element | null;
  /** 代入の前後で変わらない縦の位置（省くと、ページのスクロールの位置）。要素の高さの変化に合わせてスクロールの位置を補正する部品では、要素の後ろの要素の画面上の位置にする。`null` なら確認しない */
  vertical?: (() => number) | null;
};

/** 要素へフォーカスを移して画面の外へスクロールし（`scroller` は右端まで）、代入して描き直した後に、対応する要素がフォーカスを持ち、スクロールの位置が変わらないことを確認する */
export const expectFocusAfter = async ({
  label,
  from,
  assign,
  to,
  replaced,
  scroller = () => null,
  vertical = () => window.scrollY,
}: FocusCase): Promise<void> => {
  if (from) {
    const target = from();
    target.focus();
    expect(document.activeElement, `${label}（代入の前）`).toBe(target);
  }
  window.scrollTo(0, SCROLL_TOP);
  const area = scroller();
  if (area) {
    area.scrollLeft = area.scrollWidth;
    expect(area.scrollLeft, `${label}（右端）`).toBeGreaterThan(0);
  }
  const places = () => ({
    x: window.scrollX,
    y: vertical?.() ?? 0,
    scroller: scroller()?.scrollLeft ?? 0,
  });
  const placesBefore = places();
  const before = replaced();
  // 実行
  assign();
  await vi.waitFor(() => {
    expect(before.isConnected, `${label}（描き直し）`).toBe(false);
    // 検証
    expect(document.activeElement, label).toBe(to());
  });
  expect(document.activeElement?.isConnected, label).toBe(true);
  const placesAfter = places();
  expect(placesAfter, `${label}（スクロール）`).toMatchObject({
    x: placesBefore.x,
    scroller: placesBefore.scroller,
  });
  expect(
    Math.abs(placesAfter.y - placesBefore.y),
    `${label}（縦の位置）`,
  ).toBeLessThanOrEqual(1);
  window.scrollTo(0, 0);
};
