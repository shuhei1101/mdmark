import { afterEach, expect, test } from "vitest";
import { runLayoutSteps } from "../../../../src/shared/layout-steps.logic.ts";
import type * as StickyTopModule from "../../../../src/shared/sticky-top.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 留める位置の換算を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadStickyTop = () =>
  loadSource(
    import.meta.glob<typeof StickyTopModule>(
      "../../../../src/shared/sticky-top.ts",
    ),
  );

const elements: HTMLElement[] = [];

/** `--mdmark-sticky-top` を適用した要素をページに配置する */
const createElement = (stickyTop?: string): HTMLElement => {
  const el = document.createElement("div");
  if (stickyTop !== undefined) {
    el.style.setProperty("--mdmark-sticky-top", stickyTop);
  }
  document.body.append(el);
  elements.push(el);
  return el;
};

afterEach(() => {
  for (const el of elements.splice(0)) {
    el.remove();
  }
  document.documentElement.style.removeProperty("font-size");
});

// px の指定をそのまま返却する（正常系）
test("test_read_sticky_top_when_px", async () => {
  // 準備
  const { readStickyTop } = await loadStickyTop();
  const el = createElement("48px");
  // 実行
  const top = readStickyTop(el);
  // 検証
  expect(top).toBe(48);
});

// calc() と rem の指定を px に換算する（正常系）
test("test_read_sticky_top_when_calc", async () => {
  // 準備
  const { readStickyTop } = await loadStickyTop();
  document.documentElement.style.fontSize = "16px";
  const calc = createElement("calc(.25rem * 24)");
  const rem = createElement("6rem");
  const childrenBefore = [calc.childElementCount, rem.childElementCount];
  // 実行
  const tops = [readStickyTop(calc), readStickyTop(rem)];
  // 検証
  expect(tops).toEqual([96, 96]);
  expect([calc.childElementCount, rem.childElementCount]).toEqual(
    childrenBefore,
  );
});

// 指定が無いときは 0 を返却する（正常系）
test("test_read_sticky_top_when_unset", async () => {
  // 準備
  const { readStickyTop } = await loadStickyTop();
  const el = createElement();
  // 実行
  const top = readStickyTop(el);
  // 検証
  expect(top).toBe(0);
});

// 複数の要素をまとめて測っても、要素ごとの値を返却する（正常系）
test("test_sticky_top_steps_when_many", async () => {
  // 準備
  const { stickyTopSteps } = await loadStickyTop();
  const px = createElement("48px");
  const em = createElement("2em");
  em.style.fontSize = "20px";
  const targets = [px, em, createElement()];
  const childrenBefore = targets.map((el) => el.childElementCount);
  // 実行
  const tops = runLayoutSteps(targets.map((el) => stickyTopSteps(el)));
  // 検証
  expect(tops).toEqual([48, 40, 0]);
  expect(targets.map((el) => el.childElementCount)).toEqual(childrenBefore);
});
