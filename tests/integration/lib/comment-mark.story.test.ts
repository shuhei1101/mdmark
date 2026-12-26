import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { axeViolationsIn, createBrowserHolder } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** コメントのマーカーのストーリーを開く */
const open = (id: string): Promise<Page> => {
  return holder.openStory({ id: `parts-commentmark--${id}` });
};

/** マーカーの下線の種類を返却する */
const underline = (page: Page): Promise<string> => {
  return page
    .locator("mark.mdmark-comment-mark")
    .evaluate((mark) => getComputedStyle(mark).textDecorationLine);
};

// 段落の中のマーカーは、本文の文字を変えず、押せるマーカーとしてスクリーンリーダーに伝える（Default）
test("test_default", async () => {
  // 準備・実行
  const page = await open("default");
  // 検証
  const mark = page.locator("mark.mdmark-comment-mark");
  await expect(mark.innerText()).resolves.toBe("テーマの変数");
  await expect(mark.getAttribute("tabindex")).resolves.toBe("0");
  await expect(mark.getAttribute("role")).resolves.toBe("button");
  await expect(mark.getAttribute("aria-haspopup")).resolves.toBe("dialog");
  await expect(mark.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(mark.getAttribute("aria-describedby")).resolves.toBe(
    "mdmark-comment-hint",
  );
  await expect(page.locator("#storybook-root p").innerText()).resolves.toBe(
    "本文のテーマの変数を読み込む。",
  );
  await expect(underline(page)).resolves.toContain("underline");
  await expect(
    mark.evaluate((el) => getComputedStyle(el).backgroundColor),
  ).resolves.not.toBe("rgba(0, 0, 0, 0)");
});

// 吹き出しを開いているときは、aria-expanded を true にしてマーカーのまま出す（Expanded）
test("test_expanded", async () => {
  // 準備・実行
  const page = await open("expanded");
  // 検証
  const mark = page.locator("mark.mdmark-comment-mark");
  await expect(mark.getAttribute("aria-expanded")).resolves.toBe("true");
  await expect(underline(page)).resolves.toContain("underline");
});

// `focusComment` で移ったマーカーは、下線を保ったまま、地の色を強め、輪郭を出す（Focused）
test("test_focused", async () => {
  // 準備・実行
  const styleOf = (page: Page) =>
    page.locator("mark.mdmark-comment-mark").evaluate((mark) => {
      const style = getComputedStyle(mark);
      return { background: style.backgroundColor, outline: style.outlineStyle };
    });
  const page = await open("focused");
  const plain = await styleOf(await open("default"));
  // 検証
  await expect(
    page.locator("mark.mdmark-comment-mark[data-focused]").count(),
  ).resolves.toBe(1);
  const focused = await styleOf(page);
  expect(focused.outline).toBe("solid");
  expect(focused.background).not.toBe(plain.background);
  await expect(underline(page)).resolves.toContain("underline");
});

/** マーカーの文字の色と、本文・タイトルの文字の色を返却する */
const markColors = (
  page: Page,
): Promise<{ mark: string; title: string; body: string }> =>
  page.evaluate(() => {
    const colorOf = (selector: string): string => {
      const element = document.querySelector(selector);
      return element ? getComputedStyle(element).color : "";
    };
    return {
      mark: colorOf("mark.mdmark-comment-mark"),
      title: colorOf(".markdown-alert-title"),
      body: colorOf(".markdown-alert > p:not(.markdown-alert-title)"),
    };
  });

/** axe が color-contrast を検出した要素 */
const contrastViolations = (page: Page): Promise<string[]> =>
  axeViolationsIn({
    page,
    selector: "#storybook-root",
    rule: "color-contrast",
  });

// 注意書きのタイトルの中のマーカーは、種類の色の文字のまま、背景とのコントラストを保つ（OnCalloutTitle）
test("test_on_callout_title", async () => {
  // 準備・実行
  const page = await open("on-callout-title");
  // 検証
  const colors = await markColors(page);
  expect(colors.mark).toBe(colors.title);
  expect(colors.mark).not.toBe(colors.body);
  await expect(contrastViolations(page)).resolves.toEqual([]);
});

// 注意書きのタイトルの中の強調しているマーカーは、文字を本文の色にし、背景とのコントラストを保つ（FocusedOnCalloutTitle）
test("test_focused_on_callout_title", async () => {
  // 準備・実行
  const page = await open("focused-on-callout-title");
  // 検証
  const colors = await markColors(page);
  expect(colors.mark).toBe(colors.body);
  expect(colors.mark).not.toBe(colors.title);
  await expect(contrastViolations(page)).resolves.toEqual([]);
});
