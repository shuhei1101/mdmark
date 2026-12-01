import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 狭い幅の画面 */
const NARROW = { width: 390, height: 844 };
/** 押せる大きさの最小（px） */
const MIN_TARGET_PX = 24;

/** コメントの一覧のストーリーを開く */
function open(
  id: string,
  viewport?: { width: number; height: number },
): Promise<Page> {
  return holder.openStory(`parts-commentlist--${id}`, viewport);
}

/** 選択のバーの件数・すべて選択の状態・操作のボタンの押せるか */
function barState(page: Page): Promise<{
  count: string;
  all: { checked: boolean; indeterminate: boolean };
  actions: Array<{ label: string; disabled: boolean }>;
}> {
  return page.evaluate(() => {
    const all = document.querySelector<HTMLInputElement>(
      "input[data-select-all]",
    );
    return {
      count:
        document
          .querySelector(".mdmark-comment-list-count")
          ?.textContent?.trim() ?? "",
      all: {
        checked: all?.checked ?? false,
        indeterminate: all?.indeterminate ?? false,
      },
      actions: [
        ...document.querySelectorAll<HTMLButtonElement>(
          ".mdmark-comment-list-actions button",
        ),
      ].map((button) => ({
        label: button.textContent?.trim() ?? "",
        disabled: button.disabled,
      })),
    };
  });
}

/** 選んだコメントの ID */
function selectedIds(page: Page): Promise<string[]> {
  return page
    .locator(".mdmark-comment-list-items input[type=checkbox]:checked")
    .evaluateAll((inputs) =>
      inputs.map((input) => (input as HTMLElement).dataset.id ?? ""),
    );
}

// 2 つの文書の 3 件の一覧で開く（Default）
test("test_default", async () => {
  // 準備・実行
  const page = await open("default");
  // 検証
  const heads = await page
    .locator(".mdmark-comment-list-doc-head")
    .allInnerTexts();
  expect(heads.map((head) => head.replace(/\s+/g, " ").trim())).toEqual([
    expect.stringMatching(/導入の手順.*2 件/),
    expect.stringMatching(/設定.*1 件/),
  ]);
  await expect(barState(page)).resolves.toEqual({
    count: expect.stringContaining("0 件選択中"),
    all: { checked: false, indeterminate: false },
    actions: [
      { label: "コピー", disabled: true },
      { label: "Issue 起票", disabled: true },
    ],
  });
  await expect(
    page.locator(".mdmark-comment-body").first().innerText(),
  ).resolves.toContain("<b>3</b>");
  await expect(
    page.locator(".mdmark-comment-list-items b").count(),
  ).resolves.toBe(0);
});

// 1 件目と 3 件目を選んだ一覧で開く（Selected）
test("test_selected", async () => {
  // 準備・実行
  const page = await open("selected");
  // 検証
  const ids = await selectedIds(page);
  expect(ids).toHaveLength(2);
  await expect(barState(page)).resolves.toEqual({
    count: expect.stringContaining("2 件選択中"),
    all: { checked: false, indeterminate: true },
    actions: [
      { label: "コピー", disabled: false },
      { label: "Issue 起票", disabled: false },
    ],
  });
  const backgrounds = await page
    .locator(".mdmark-comment-list-item")
    .evaluateAll((items) =>
      items.map((item) => ({
        selected: item.classList.contains("is-selected"),
        background: getComputedStyle(item).backgroundColor,
      })),
    );
  const selected = backgrounds.filter((item) => item.selected);
  const other = backgrounds.filter((item) => !item.selected);
  expect(selected).toHaveLength(2);
  expect(selected[0]?.background).not.toBe(other[0]?.background);
});

// 2 件目を修正している一覧で開く（Editing）
test("test_editing", async () => {
  // 準備・実行
  const page = await open("editing");
  // 検証
  const editor = page.locator(".mdmark-comment-list-editor");
  await expect(editor.count()).resolves.toBe(1);
  await expect(
    editor.locator("textarea").getAttribute("aria-label"),
  ).resolves.toBe("本文を修正する");
  await expect(editor.locator("textarea").inputValue()).resolves.not.toBe("");
  await expect(
    editor
      .locator(".mdmark-comment-list-editor-actions button")
      .allInnerTexts(),
  ).resolves.toEqual(["キャンセル", "保存"]);
  await expect(
    editor.locator(".mdmark-comment-quote").innerText(),
  ).resolves.not.toBe("");
  const fontSize = await editor
    .locator("textarea")
    .evaluate((textarea) =>
      Number.parseFloat(getComputedStyle(textarea).fontSize),
    );
  expect(fontSize).toBeGreaterThanOrEqual(16);
});

// コメントが 0 件の一覧で開く（Empty）
test("test_empty", async () => {
  // 準備・実行
  const page = await open("empty");
  // 検証
  await expect(
    page.locator("#storybook-root .mdmark").innerText(),
  ).resolves.toBe("コメントはありません。");
  await expect(page.locator(".mdmark-comment-list-bar").count()).resolves.toBe(
    0,
  );
  await expect(page.locator("input[type=checkbox]").count()).resolves.toBe(0);
});

// 長い値の一覧を幅 390px で開く（LongValues）
test("test_long_values", async () => {
  // 準備・実行
  const page = await open("long-values", NARROW);
  // 検証
  await expect(pageOverflows(page)).resolves.toBe(false);
  const outside = await page.evaluate(() => {
    const root = document.querySelector(".mdmark-comment-list");
    const right = root?.getBoundingClientRect().right ?? 0;
    return [
      ...document.querySelectorAll(
        ".mdmark-comment-list-doc-head, .mdmark-comment-quote, .mdmark-comment-body",
      ),
    ].filter((text) => text.getBoundingClientRect().right > right + 1).length;
  });
  expect(outside).toBe(0);
  const { bar, buttons } = await page.evaluate(() => {
    const barBox = document
      .querySelector(".mdmark-comment-list-bar")
      ?.getBoundingClientRect();
    return {
      bar: { left: barBox?.left ?? 0, right: barBox?.right ?? 0 },
      buttons: [
        ...document.querySelectorAll(".mdmark-comment-list-actions button"),
      ].map((button) => {
        const box = button.getBoundingClientRect();
        return {
          left: box.left,
          right: box.right,
          width: box.width,
          height: box.height,
        };
      }),
    };
  });
  expect(buttons).toHaveLength(2);
  for (const button of buttons) {
    expect(button.left).toBeGreaterThanOrEqual(bar.left - 1);
    expect(button.right).toBeLessThanOrEqual(bar.right + 1);
    expect(button.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    expect(button.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
  }
});
