import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** コメントの吹き出しのストーリーを開く */
const open = (id: string): Promise<Page> => {
  return holder.openStory({ id: `parts-commentbubble--${id}` });
};

/** 吹き出しの枠が `role="dialog"` で、閉じるボタンを持つことを確認する */
const expectFrame = async (page: Page): Promise<void> => {
  const bubble = page.locator(".mdmark-comment-bubble");
  await expect(bubble.getAttribute("role")).resolves.toBe("dialog");
  await expect(bubble.getAttribute("aria-label")).resolves.toBe("コメント");
  await expect(bubble.getAttribute("tabindex")).resolves.toBe("-1");
  await expect(page.locator(".mdmark-comment-quote").innerText()).resolves.toBe(
    "「テーマの変数」へのコメント",
  );
  const close = page.locator("button.mdmark-comment-close");
  await expect(close.getAttribute("aria-label")).resolves.toBe("閉じる");
  await expect(close.locator("svg").count()).resolves.toBe(1);
};

/** 本文の並びを返却する */
const bodies = (page: Page): Promise<string[]> => {
  return page.locator(".mdmark-comment-list li").allInnerTexts();
};

// コメントが 1 つのときは、本文を 1 件だけ並べる（Single）
test("test_single", async () => {
  // 準備・実行
  const page = await open("single");
  // 検証
  await expectFrame(page);
  await expect(bodies(page)).resolves.toEqual(["変数の名前を一覧にしてほしい"]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 同じ箇所に複数のコメントがあるときは、保存した順に並べ、改行はそのまま折り返す（Multiple）
test("test_multiple", async () => {
  // 準備・実行
  const page = await open("multiple");
  // 検証
  await expectFrame(page);
  const texts = await bodies(page);
  expect(texts).toHaveLength(2);
  expect(texts[0]).toBe("変数の名前を一覧にしてほしい");
  expect(texts[1]).toContain("2 行目の続き");
  await expect(
    page
      .locator(".mdmark-comment-body")
      .nth(1)
      .evaluate((body) => getComputedStyle(body).whiteSpace),
  ).resolves.toMatch(/pre-wrap|pre-line/);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// HTML に見える本文は、文字のまま出す（EscapedBody）
test("test_escaped_body", async () => {
  // 準備・実行
  const page = await open("escaped-body");
  // 検証
  await expectFrame(page);
  await expect(bodies(page)).resolves.toEqual(["ここは <b>太字</b> にしたい"]);
  await expect(page.locator(".mdmark-comment-list b").count()).resolves.toBe(0);
});

// 390px の画面でも、全ての状態の吹き出しが描く先の要素の内側に収まり、横スクロールを出さない
test("test_narrow_viewport", async () => {
  for (const id of [
    "single",
    "multiple",
    "escaped-body",
    "editable",
    "remove-only",
    "editing",
    "updating",
    "update-empty",
    "update-failed",
    "remove-confirm",
    "removing",
    "remove-failed",
  ]) {
    // 準備・実行
    const page = await holder.openStory({
      id: `parts-commentbubble--${id}`,
      viewport: {
        width: 390,
        height: 844,
      },
    });
    // 検証
    await expect(pageOverflows(page), id).resolves.toBe(false);
  }
});

// Markdown の本文を描き、「編集」「削除」のボタンに重ねない（MarkdownBody）
test("test_markdown_body", async () => {
  // 準備・実行
  const page = await open("markdown-body");
  // 検証
  await expectFrame(page);
  const [first, second] = [0, 1].map((index) =>
    page.locator(".mdmark-comment-body").nth(index),
  );
  await expect(first?.locator("strong").innerText()).resolves.toBe(
    "変数の名前",
  );
  await expect(
    first?.locator('[role="list"] [role="list"]').innerText(),
  ).resolves.toBe("既定は 4px");
  await expect(first?.locator("a").getAttribute("href")).resolves.toBe(
    "https://example.com/theme",
  );
  await expect(
    second
      ?.locator(".mdmark-value-item")
      .evaluateAll((items) =>
        items.map((item) => item.getAttribute("data-marker")),
      ),
  ).resolves.toEqual(["1.", "2."]);
  await expect(
    second?.locator('[role="blockquote"], .mdmark-value-code').count(),
  ).resolves.toBe(2);
  const overlaps = await page
    .locator(".mdmark-comment-list li")
    .evaluateAll((items) =>
      items.map((item) => {
        const body = item
          .querySelector(".mdmark-comment-body")
          ?.getBoundingClientRect();
        return [...item.querySelectorAll("[data-action]")].some((button) => {
          const box = button.getBoundingClientRect();
          return body === undefined || box.left < body.right;
        });
      }),
    );
  expect(overlaps).toEqual([false, false]);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 編集の入力欄に、記号を含む入力した文字のままの本文を入れる（MarkdownEditing）
test("test_markdown_editing", async () => {
  // 準備・実行
  const page = await open("markdown-editing");
  // 検証
  await expect(
    page.locator(".mdmark-comment-bubble textarea").inputValue(),
  ).resolves.toBe(
    "**変数の名前**を一覧にしてほしい。\n\n- 色は `--mdmark-color-text`",
  );
});
