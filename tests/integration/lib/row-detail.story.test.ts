import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createBrowserHolder,
  inlineMarkupLines,
  pageOverflows,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// 閉じた行の詳細は、開閉のボタンだけが見える（正常系（Closed））
test("test_closed", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-rowdetail--closed" });
  // 検証
  const button = page.locator("button.mdmark-row-toggle");
  await expect(button.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(button.getAttribute("aria-label")).resolves.toBe(
    "「table」の詳細",
  );
  const detail = page.locator("tr.mdmark-row-detail");
  await expect(detail.getAttribute("hidden")).resolves.not.toBeNull();
  await expect(detail.isVisible()).resolves.toBe(false);
});

// 開いた行の詳細は、行の下に詳細が表の幅いっぱいに出る（正常系（Open））
test("test_open", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-rowdetail--open" });
  // 検証
  await expect(
    page.locator("button.mdmark-row-toggle").getAttribute("aria-expanded"),
  ).resolves.toBe("true");
  const detail = page.locator("tr.mdmark-row-detail");
  await expect(detail.isVisible()).resolves.toBe(true);
  await expect(detail.locator("td").getAttribute("colspan")).resolves.toBe("3");
  const layout = await page.evaluate(() => {
    const row = document
      .querySelector("#storybook-root tbody tr:not(.mdmark-row-detail)")
      ?.getBoundingClientRect();
    const detail = document
      .querySelector("#storybook-root tr.mdmark-row-detail")
      ?.getBoundingClientRect();
    if (!row || !detail) {
      return { below: false, sameWidth: false };
    }
    return {
      below: detail.top >= row.bottom - 1,
      sameWidth: Math.abs(detail.width - row.width) < 2,
    };
  });
  expect(layout.below).toBe(true);
  expect(layout.sameWidth).toBe(true);
});

// 装飾とコメントのマーカーを持つ先頭のセルを、装飾の無いセルと同じ行の数で折り返す（正常系（InlineMarkup））
test("test_inline_markup", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-rowdetail--inline-markup" });
  // 検証
  const lines = await inlineMarkupLines(
    page.locator("tbody td .mdmark-label-text").first(),
  );
  expect(lines.marked).toBe(lines.plain);
  expect(lines.tallest).toBeLessThanOrEqual(lines.lineHeight + 1);
  await expect(pageOverflows(page)).resolves.toBe(false);
});
