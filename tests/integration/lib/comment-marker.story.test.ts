import type { Locator, Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 余白のマーカーのストーリーを開く */
const open = (id: string): Promise<Page> => {
  return holder.openStory({ id: `parts-commentmarginmarker--${id}` });
};

/** ストーリーの余白のマーカー */
const marker = (page: Page): Locator => {
  return page.locator("button.mdmark-comment-marker");
};

/** マーカーの線の種類を返却する */
const borderStyle = (page: Page): Promise<string> => {
  return marker(page).evaluate((el) => getComputedStyle(el).borderTopStyle);
};

// 箇所が 1 つの行は、数を出さず、選んだ文字をスクリーンリーダー向けの名前に入れたボタンにする（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await open("default");
  // 検証
  const button = marker(page);
  await expect(button.getAttribute("type")).resolves.toBe("button");
  await expect(button.getAttribute("aria-label")).resolves.toBe(
    "コメント 「テーマの変数」",
  );
  await expect(button.getAttribute("title")).resolves.toBe(
    "コメント 「テーマの変数」",
  );
  await expect(button.locator("span").count()).resolves.toBe(0);
  await expect(button.locator("svg").getAttribute("aria-hidden")).resolves.toBe(
    "true",
  );
  await expect(button.getAttribute("data-current")).resolves.toBeNull();
  await expect(button.getAttribute("data-closed")).resolves.toBeNull();
  await expect(borderStyle(page)).resolves.toBe("solid");
});

// 同じ行の 2 か所は、箇所が 1 つの行と同じ外観で数を出さず、スクリーンリーダー向けの名前とツールチップに件数を入れる（正常系（Merged））
test("test_merged", async () => {
  // 準備
  const sizeOf = (page: Page) =>
    marker(page).evaluate((el) => {
      const { width, height } = el.getBoundingClientRect();
      return { width, height };
    });
  const single = await sizeOf(await open("default"));
  // 実行
  const page = await open("merged");
  // 検証
  const button = marker(page);
  await expect(button.innerText()).resolves.toBe("");
  await expect(button.locator("span").count()).resolves.toBe(0);
  await expect(button.locator("svg").count()).resolves.toBe(1);
  await expect(sizeOf(page)).resolves.toEqual(single);
  await expect(button.getAttribute("title")).resolves.toBe(
    "コメント 2 件、「担当者」",
  );
  await expect(button.getAttribute("aria-label")).resolves.toBe(
    "コメント 2 件、「担当者」",
  );
});

// 吹き出しを開いている箇所は data-current を持ち、地と文字の色を反転する（正常系（Current））
test("test_current", async () => {
  // 準備
  const defaultColors = await marker(await open("default")).evaluate((el) => {
    const style = getComputedStyle(el);
    return { bg: style.backgroundColor, color: style.color };
  });
  // 実行
  const page = await open("current");
  // 検証
  const button = marker(page);
  await expect(button.getAttribute("data-current")).resolves.not.toBeNull();
  const colors = await button.evaluate((el) => {
    const style = getComputedStyle(el);
    return { bg: style.backgroundColor, color: style.color };
  });
  expect(colors.bg).not.toBe(defaultColors.bg);
  expect(colors.color).not.toBe(defaultColors.color);
});

// 閉じた中の箇所は、data-closed に種類を入れ、線を破線にし、スクリーンリーダー向けの名前に閉じた中であることを入れる（正常系）
test.each([
  {
    name: "test_closed_section",
    id: "closed-section",
    kind: "section",
    quote: "閉じた箇所",
    label: "閉じたセクションの中",
  },
  {
    name: "test_closed_tab",
    id: "closed-tab",
    kind: "tab",
    quote: "タブの箇所",
    label: "選ばれていないタブの中",
  },
  {
    name: "test_closed_row",
    id: "closed-row",
    kind: "row",
    quote: "行の箇所",
    label: "閉じた行の詳細の中",
  },
])("$name", async ({ id, kind, quote, label }) => {
  // 準備・実行
  const page = await open(id);
  // 検証
  const button = marker(page);
  await expect(button.getAttribute("data-closed")).resolves.toBe(kind);
  await expect(button.getAttribute("aria-label")).resolves.toBe(
    `コメント 「${quote}」（${label}）`,
  );
  await expect(borderStyle(page)).resolves.toBe("dashed");
});

// 狭い幅では、余白の列を幅 0 にし、マーカーの右端を本文の列の右端にそろえて、下の文字を隠す不透明な背景で本文に重ねる（正常系（Overlaid））
test("test_overlaid", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-commentmarginmarker--overlaid",
    viewport: {
      width: 390,
      height: 844,
    },
  });
  // 検証
  const root = page.locator('.mdmark[data-comment-margin="overlay"]');
  const rectOf = (selector: string) =>
    root.locator(selector).evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { right: rect.right, top: rect.top, bottom: rect.bottom };
    });
  const margin = await root
    .locator(".mdmark-comment-margin")
    .evaluate((el) => el.getBoundingClientRect().width);
  const content = await rectOf(".mdmark-content");
  const paragraph = await rectOf(".mdmark-content p");
  const button = await rectOf("button.mdmark-comment-marker");
  expect(margin).toBe(0);
  expect(Math.abs(button.right - content.right)).toBeLessThanOrEqual(1);
  expect(button.top).toBeLessThan(paragraph.bottom);
  expect(button.bottom).toBeGreaterThan(paragraph.top);
  // 不透明な背景（アルファの指定を持たない色）
  await expect(
    marker(page).evaluate((el) => getComputedStyle(el).backgroundColor),
  ).resolves.not.toMatch(/rgba|\/|transparent/);
  await expect(pageOverflows(page)).resolves.toBe(false);
});
