import type * as PlaywrightModule from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createBrowserHolder,
  inlineMarkupLines,
  pageOverflows,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 見出しの開閉のボタンの `::after`（開閉のマーカー）の変形を返却する */
const markTransform = (page: PlaywrightModule.Page): Promise<string> => {
  return page
    .locator(".mdmark-section-toggle")
    .evaluate((element) => getComputedStyle(element, "::after").transform);
};

// 開いたセクションは、開いた向きのマーカーを持ち、見出しを指すとアンカーが出る（正常系（Open））
test("test_open", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-section--open" });
  // 検証
  const toggle = page.locator(".mdmark-section-toggle");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("true");
  await expect(page.locator(".mdmark-section-body").isVisible()).resolves.toBe(
    true,
  );
  await expect(markTransform(page)).resolves.toBe("none");
  const anchor = page.locator(".mdmark-anchor");
  await expect(
    anchor.evaluate((el) => getComputedStyle(el).opacity),
  ).resolves.toBe("0");
  await page.locator(".mdmark-heading").hover();
  await expect(
    anchor.evaluate((el) => getComputedStyle(el).opacity),
  ).resolves.toBe("1");
});

// 閉じたセクションは、中身が隠れ、開閉のマーカーが閉じた向きになる（正常系（Closed））
test("test_closed", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-section--closed" });
  // 検証
  const toggle = page.locator(".mdmark-section-toggle");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(
    page.locator(".mdmark-section-body").getAttribute("hidden"),
  ).resolves.toBe("until-found");
  await expect(
    page.locator(".mdmark-section-body").getAttribute("data-section"),
  ).resolves.toBe("closed");
  await expect(markTransform(page)).resolves.not.toBe("none");
});

// h4 のセクションは、h4 の見出しを持つ（正常系（Level4））
test("test_level_4", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-section--level-4" });
  // 検証
  await expect(page.locator("h4.mdmark-heading").count()).resolves.toBe(1);
});

// h1 のセクションは、h2 のセクションと同じ開閉のボタンとアンカーを持つ（正常系（Level1））
test("test_level_1", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-section--level-1" });
  // 検証
  await expect(page.locator("h1.mdmark-heading").count()).resolves.toBe(1);
  await expect(
    page.locator("h1 .mdmark-section-toggle").getAttribute("aria-expanded"),
  ).resolves.toBe("true");
  await expect(page.locator("h1 .mdmark-anchor").count()).resolves.toBe(1);
  await expect(markTransform(page)).resolves.toBe("none");
});

// 見出しが長く折り返しても、開閉のマーカーとアンカーが見出しの文字に重ならない（正常系（LongTitle））
test("test_long_title", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-section--long-title" });
  // 検証
  const overlap = await page.locator(".mdmark-heading").evaluate((heading) => {
    const text = heading.querySelector(".mdmark-label-text");
    const anchor = heading.querySelector(".mdmark-anchor");
    if (!text || !anchor) {
      return true;
    }
    const range = document.createRange();
    range.selectNodeContents(text);
    const anchorBox = anchor.getBoundingClientRect();
    return [...range.getClientRects()].some(
      (box) =>
        box.left < anchorBox.right &&
        box.right > anchorBox.left &&
        box.top < anchorBox.bottom &&
        box.bottom > anchorBox.top,
    );
  });
  expect(overlap).toBe(false);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// render が出した状態は、開閉のボタンが無く、閉じたセクションの中身も読み込める（正常系（Unmounted））
test("test_unmounted", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-section--unmounted" });
  // 検証
  await expect(page.locator("#storybook-root button").count()).resolves.toBe(0);
  const body = page.locator(".mdmark-section-body");
  await expect(body.getAttribute("data-section")).resolves.toBe("closed");
  await expect(body.getAttribute("hidden")).resolves.toBeNull();
  await expect(body.isVisible()).resolves.toBe(true);
});

// 見出しに ID を付けないセクションは、見出しを指してもアンカーが出ず、開閉のボタンが中身の id を指す（正常系（WithoutHeadingId））
test("test_without_heading_id", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-section--without-heading-id",
  });
  // 検証
  const heading = page.locator("h2.mdmark-heading");
  await expect(heading.getAttribute("id")).resolves.toBeNull();
  await heading.hover();
  await expect(page.locator(".mdmark-anchor").count()).resolves.toBe(0);
  const toggle = page.locator(".mdmark-section-toggle");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("true");
  const body = page.locator(".mdmark-section-body");
  await expect(toggle.getAttribute("aria-controls")).resolves.toBe(
    await body.getAttribute("id"),
  );
  await expect(body.getAttribute("data-section-key")).resolves.toBe(
    "section-概要",
  );
  await expect(body.isVisible()).resolves.toBe(true);
  await expect(markTransform(page)).resolves.toBe("none");
});

// 装飾とコメントのマーカーを持つ長い見出しを、装飾の無い見出しと同じ行の数で折り返す（正常系（InlineMarkup））
test("test_inline_markup", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-section--inline-markup" });
  // 検証
  await expect(
    page.locator(".mdmark-heading :is(.mdmark-label-text a, mark)").count(),
  ).resolves.toBe(2);
  await expect(
    page.locator(".mdmark-section-toggle > *").count(),
  ).resolves.toBe(0);
  const lines = await inlineMarkupLines(
    page.locator(".mdmark-heading .mdmark-label-text").first(),
  );
  expect(lines.marked).toBe(lines.plain);
  expect(lines.tallest).toBeLessThanOrEqual(lines.lineHeight + 1);
  await expect(pageOverflows(page)).resolves.toBe(false);
});
