import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createBrowserHolder,
  inlineMarkupLines,
  pageOverflows,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 折り畳みのタイトルの文字を返却する */
const titleText = (page: Page): Promise<string> =>
  page.locator(".mdmark-fold-title").innerText();

/** 折り畳みの中身の段落が見えているか */
const bodyVisible = (page: Page): Promise<boolean> =>
  page.locator(".mdmark-fold-body > p").isVisible();

// 閉じた状態は、タイトルだけを出して中身を隠す（正常系（Closed））
test("test_closed", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-detailsrange--closed" });
  // 検証
  await expect(
    page
      .locator("details.mdmark-collapsible")
      .evaluate((element) => (element as HTMLDetailsElement).open),
  ).resolves.toBe(false);
  await expect(titleText(page)).resolves.toBe("補足の手順");
  await expect(bodyVisible(page)).resolves.toBe(false);
  // 実行
  await page.locator("summary").click();
  // 検証
  await expect(bodyVisible(page)).resolves.toBe(true);
});

// open を指定した状態は、中身を出す（正常系（Open））
test("test_open", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-detailsrange--open" });
  // 検証
  await expect(titleText(page)).resolves.toBe("実行の例");
  await expect(bodyVisible(page)).resolves.toBe(true);
});

/** 装飾を持つ長いタイトルの全ての行が枠の中に見え、装飾の無いタイトルと同じ行の数で折り返すことを確かめる */
const expectTitleWrapped = async (page: Page): Promise<void> => {
  const title = page.locator(".mdmark-fold-title");
  const label = title.locator(".mdmark-label-text");
  await expect(label.locator("a, mark").count()).resolves.toBe(3);
  await expect(page.locator("summary > *").count()).resolves.toBe(0);
  const inside = await title.evaluate((element) => {
    const outer = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    return [...range.getClientRects()].every(
      (box) => box.top >= outer.top && box.bottom <= outer.bottom,
    );
  });
  expect(inside).toBe(true);
  await expect(pageOverflows(page)).resolves.toBe(false);
  const lines = await inlineMarkupLines(label);
  expect(lines.marked).toBeGreaterThan(1);
  expect(lines.marked).toBe(lines.plain);
};

// 装飾・リンク・脚注の参照・コメントのマーカーを持つ長いタイトルを、閉じた状態で折り返す（正常系（TitleInlineMarkup））
test("test_title_inline_markup", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-detailsrange--title-inline-markup",
  });
  // 検証
  await expect(bodyVisible(page)).resolves.toBe(false);
  await expectTitleWrapped(page);
});

// 同じタイトルの開いた状態は、タイトルの下に中身を並べる（正常系（TitleInlineMarkupOpen））
test("test_title_inline_markup_open", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-detailsrange--title-inline-markup-open",
  });
  // 検証
  await expect(bodyVisible(page)).resolves.toBe(true);
  const title = await page.locator(".mdmark-label-text").boundingBox();
  const body = await page.locator(".mdmark-fold-body > p").boundingBox();
  if (!title || !body) {
    throw new Error("タイトルか中身の位置が無い");
  }
  expect(body.y).toBeGreaterThanOrEqual(title.y + title.height);
  await expectTitleWrapped(page);
});
