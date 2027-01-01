import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createBrowserHolder,
  inlineMarkupLines,
  pageOverflows,
  resolveColor,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 注意書きのストーリーを開き、種類の class・タイトルの文字・タイトルと面と枠の線の色を確認する */
const expectKind = async ({
  id,
  kind,
  title,
}: {
  id: string;
  kind: string;
  title: string;
}): Promise<void> => {
  const page = await holder.openStory({ id: `parts-callout--${id}` });
  const alert = page.locator(`.markdown-alert-${kind}`);
  await expect(alert.count()).resolves.toBe(1);
  const heading = alert.locator(".markdown-alert-title");
  await expect(heading.innerText()).resolves.toBe(title);
  const colors = await alert.evaluate((element) => {
    const heading = element.querySelector(".markdown-alert-title");
    return {
      border: getComputedStyle(element).borderTopColor,
      background: getComputedStyle(element).backgroundColor,
      title: heading ? getComputedStyle(heading).color : "",
    };
  });
  // タイトルは種類の色、面は種類の色を地の色に 7%、枠の線は 40% 混ぜた色
  const kindColor = `var(--mdmark-color-callout-${kind})`;
  expect(colors.title).toBe(
    await resolveColor({ page, expression: kindColor }),
  );
  expect(colors.border).toBe(
    await resolveColor({
      page,
      expression: `color-mix(in oklab, ${kindColor} 40%, var(--mdmark-color-bg))`,
    }),
  );
  expect(colors.background).toBe(
    await resolveColor({
      page,
      expression: `color-mix(in oklab, ${kindColor} 7%, var(--mdmark-color-bg))`,
    }),
  );
  expect(colors.border).not.toBe(colors.title);
  const icon = await heading.evaluate(
    (element) => getComputedStyle(element, "::before").maskImage,
  );
  expect(icon).toContain("data:image/svg+xml");
};

// 補足の注意書きは、タイトル「補足」を種類の色で出す（正常系（Note））
test("test_note", () =>
  expectKind({ id: "note", kind: "note", title: "補足" }));

// ヒントの注意書きは、タイトル「ヒント」を種類の色で出す（正常系（Tip））
test("test_tip", () => expectKind({ id: "tip", kind: "tip", title: "ヒント" }));

// 重要の注意書きは、タイトル「重要」を種類の色で出す（正常系（Important））
test("test_important", () =>
  expectKind({ id: "important", kind: "important", title: "重要" }));

// 警告の注意書きは、タイトル「警告」を種類の色で出す（正常系（Warning））
test("test_warning", () =>
  expectKind({ id: "warning", kind: "warning", title: "警告" }));

// 注意の注意書きは、タイトル「注意」を種類の色で出す（正常系（Caution））
test("test_caution", () =>
  expectKind({ id: "caution", kind: "caution", title: "注意" }));

/** 折り畳みの注意書きの中身の開閉と、中身とタイトルが見えているかを返却する */
const foldState = async (
  page: Page,
): Promise<{ open: boolean; title: boolean; body: boolean }> => ({
  open: await page
    .locator("details.mdmark-alert-details")
    .evaluate((details) => (details as HTMLDetailsElement).open),
  title: await page.locator(".markdown-alert-title").isVisible(),
  body: await page.locator(".mdmark-fold-body > p").first().isVisible(),
});

// 閉じた注意書きは、タイトルだけが出て、タイトルの末尾に開閉のマーカーがある（正常系（Collapsed））
test("test_collapsed", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-callout--collapsed" });
  // 検証
  await expect(foldState(page)).resolves.toEqual({
    open: false,
    title: true,
    body: false,
  });
  const mark = await page
    .locator(".markdown-alert-title")
    .evaluate((element) => {
      const { maskImage, visibility } = getComputedStyle(element, "::after");
      return { maskImage, visibility };
    });
  expect(mark.maskImage).toContain("data:image/svg+xml");
  expect(mark.visibility).toBe("visible");
});

// 閉じた注意書きを開くと、本文が出る（正常系（CollapsedOpened））
test("test_collapsed_opened", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-callout--collapsed-opened",
  });
  // 検証
  await expect(foldState(page)).resolves.toEqual({
    open: true,
    title: true,
    body: true,
  });
});

// 本文に複数の段落とコードブロックを持っても、枠の中に収まる（正常系（Long））
test("test_long", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-callout--long" });
  // 検証
  const alert = page.locator(".markdown-alert");
  await expect(alert.locator("p").count()).resolves.toBeGreaterThanOrEqual(3);
  await expect(alert.locator("pre").count()).resolves.toBe(1);
  const inside = await alert.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const pre = element.querySelector("pre")?.getBoundingClientRect();
    return pre ? pre.left >= box.left && pre.right <= box.right : false;
  });
  expect(inside).toBe(true);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// タイトルを持つ注意書きは、種類の名前の代わりにタイトルを出し、種類はスクリーンリーダーの文字とアイコンで示す（正常系（Titled））
test("test_titled", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-callout--titled" });
  // 検証
  const heading = page.locator(".markdown-alert-tip .markdown-alert-title");
  // 種類の名前はスクリーンリーダーにだけ残し、見える文字はタイトル
  await expect(
    heading.locator(".mdmark-visually-hidden").textContent(),
  ).resolves.toBe("ヒント: ");
  await expect(heading.textContent()).resolves.toBe(
    "ヒント: 設定を先に確認する",
  );
  await expect(
    heading
      .locator(".mdmark-visually-hidden")
      .evaluate((element) => element.getBoundingClientRect().width),
  ).resolves.toBeLessThanOrEqual(1);
  const icon = await heading.evaluate(
    (element) => getComputedStyle(element, "::before").maskImage,
  );
  expect(icon).toContain("data:image/svg+xml");
});

// タイトルを持つ閉じた注意書きは、閉じた状態でタイトルだけを出す（正常系（TitledCollapsed））
test("test_titled_collapsed", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-callout--titled-collapsed",
  });
  // 検証
  await expect(foldState(page)).resolves.toEqual({
    open: false,
    title: true,
    body: false,
  });
  const title = page.locator(".markdown-alert-warning > .markdown-alert-title");
  await expect(title.textContent()).resolves.toBe("警告: 古いバージョンの設定");
  await expect(
    title.locator(".mdmark-visually-hidden").textContent(),
  ).resolves.toBe("警告: ");
  await expect(
    page.locator("summary").getAttribute("aria-label"),
  ).resolves.toBe("警告: 古いバージョンの設定");
});

// `+` の折り畳みは開いた状態で描き、タイトルを押すと閉じる（正常系（OpenPlus））
test("test_open_plus", async () => {
  // 準備
  const page = await holder.openStory({ id: "parts-callout--open-plus" });
  // 検証: 開いた状態
  await expect(foldState(page)).resolves.toEqual({
    open: true,
    title: true,
    body: true,
  });
  // 実行: タイトルの文字の中央を押す
  const box = await page
    .locator(".markdown-alert-title .mdmark-label-text")
    .boundingBox();
  if (!box) {
    throw new Error("タイトルの位置が無い");
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  // 検証: 閉じる
  await expect(foldState(page)).resolves.toEqual({
    open: false,
    title: true,
    body: false,
  });
});

// 入れ子の注意書きは、外側の本文の中に同じ外観の枠で収まる（正常系（Nested））
test("test_nested", async () => {
  // 準備・実行
  const page = await holder.openStory({ id: "parts-callout--nested" });
  // 検証
  const outer = page.locator(".mdmark > .markdown-alert-warning");
  const inner = outer.locator(":scope > .markdown-alert-note");
  await expect(inner.count()).resolves.toBe(1);
  const boxes = await outer.evaluate((element) => {
    const nested = element.querySelector(".markdown-alert-note");
    const box = element.getBoundingClientRect();
    const innerBox = nested?.getBoundingClientRect();
    return {
      inside: innerBox
        ? innerBox.left >= box.left && innerBox.right <= box.right
        : false,
      outerLeft: getComputedStyle(element).borderLeftStyle,
      innerLeft: nested ? getComputedStyle(nested).borderLeftStyle : "",
    };
  });
  expect(boxes.inside).toBe(true);
  expect(boxes.innerLeft).toBe(boxes.outerLeft);
  await expect(
    inner.locator(".markdown-alert-title").innerText(),
  ).resolves.toBe("補足");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 装飾とコメントのマーカーを持つ長いタイトルを、装飾の無いタイトルと同じ行の数で折り返す（正常系（TitleInlineMarkup））
test("test_title_inline_markup", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-callout--title-inline-markup",
  });
  // 検証
  const lines = await inlineMarkupLines(
    page.locator(".markdown-alert-title > .mdmark-label-text").first(),
  );
  expect(lines.marked).toBe(lines.plain);
  expect(lines.tallest).toBeLessThanOrEqual(lines.lineHeight + 1);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 閉じた注意書きでも同じ行の数で折り返し、開閉のマーカーをタイトルの末尾に残す（正常系（CollapsedTitleInlineMarkup））
test("test_collapsed_title_inline_markup", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-callout--collapsed-title-inline-markup",
  });
  // 検証
  const mark = await page
    .locator(".markdown-alert-title")
    .evaluate((element) => {
      const text = element.querySelector(".mdmark-label-text");
      return {
        image: getComputedStyle(element, "::after").maskImage,
        gap:
          element.getBoundingClientRect().right -
          (text?.getBoundingClientRect().right ?? 0),
      };
    });
  expect(mark.image).toContain("data:image/svg+xml");
  expect(mark.gap).toBeGreaterThan(8);
  await expect(
    page.locator(".mdmark-label-text :is(a, mark)").count(),
  ).resolves.toBe(2);
  await expect(page.locator("summary > *").count()).resolves.toBe(0);
  const lines = await inlineMarkupLines(
    page.locator(".markdown-alert-title > .mdmark-label-text").first(),
  );
  expect(lines.marked).toBe(lines.plain);
  expect(lines.tallest).toBeLessThanOrEqual(lines.lineHeight + 1);
  await expect(pageOverflows(page)).resolves.toBe(false);
});
