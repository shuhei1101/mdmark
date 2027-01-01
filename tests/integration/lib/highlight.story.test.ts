import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { contrastRatio, createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 蛍光ペンの文字と面の色 */
const readMark = async (page: Page) => {
  return page.locator("mark.mdmark-highlight").evaluate((mark) => ({
    color: getComputedStyle(mark).color,
    background: getComputedStyle(mark).backgroundColor,
    paragraph: getComputedStyle(mark.parentElement as Element).color,
    rects: mark.getClientRects().length,
  }));
};

// 色を指定しない蛍光ペンは、本文の文字の色のまま黄色の面を敷く（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-highlight--default" });
  // 検証
  const mark = await readMark(page);
  expect(mark.color).toBe(mark.paragraph);
  expect(
    contrastRatio({ first: mark.color, second: mark.background }),
  ).toBeGreaterThanOrEqual(4.5);
});

// 色の名前の面にする（正常系（Colored））
test("test_colored", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-highlight--colored" });
  const defaultPage = await holder.openStory({
    id: "parts-highlight--default",
  });
  // 検証
  const colored = await readMark(page);
  const plain = await readMark(defaultPage);
  expect(colored.background).not.toBe(plain.background);
  expect(
    contrastRatio({ first: colored.color, second: colored.background }),
  ).toBeGreaterThanOrEqual(4.5);
});

// 行をまたぐ長い中身は、行ごとに面を敷く（正常系（Long））
test("test_long", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-highlight--long" });
  // 検証
  const mark = await readMark(page);
  expect(mark.rects).toBeGreaterThan(1);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 暗い配色でも、文字と面のコントラストを保つ（正常系（Dark））
test("test_dark", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-highlight--dark" });
  // 検証
  const mark = await readMark(page);
  expect(
    contrastRatio({ first: mark.color, second: mark.background }),
  ).toBeGreaterThanOrEqual(4.5);
});
