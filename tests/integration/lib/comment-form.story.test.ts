import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createBrowserHolder,
  pageOverflows,
  resolveColor,
  toRgb,
} from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** コメントの入力欄のストーリーを開く */
const open = (id: string): Promise<Page> => {
  return holder.openStory({ id: `parts-commentform--${id}` });
};

/** 入力欄の枠が `role="dialog"` で、タイトルに選んだ文字を出すことを確認する */
const expectFrame = async ({
  page,
  quote,
}: {
  page: Page;
  quote: string;
}): Promise<void> => {
  const form = page.locator(".mdmark-comment-form");
  await expect(form.getAttribute("role")).resolves.toBe("dialog");
  await expect(form.getAttribute("aria-label")).resolves.toBe("コメント追加");
  await expect(page.locator(".mdmark-comment-quote").innerText()).resolves.toBe(
    `「${quote}」へのコメント`,
  );
};

/** 通知が見えているか */
const alertVisible = (page: Page): Promise<boolean> => {
  return page.locator(".mdmark-comment-error").isVisible();
};

// 開いた直後は、本文の欄が空で通知を出さない（正常系（Idle））
test("test_idle", async () => {
  // 準備・実行
  const page = await open("idle");
  // 検証
  await expectFrame({ page, quote: "テーマの変数" });
  await expect(page.locator("textarea").inputValue()).resolves.toBe("");
  await expect(alertVisible(page)).resolves.toBe(false);
  await expect(page.locator("button.is-primary").innerText()).resolves.toBe(
    "コメントを保存",
  );
  await expect(page.locator("button.is-primary").isDisabled()).resolves.toBe(
    false,
  );
  await expect(
    page.locator("textarea").getAttribute("aria-invalid"),
  ).resolves.toBeNull();
  // 保存のボタンは、文字の色の地と線に、地の色の文字
  const save = await page.locator("button.is-primary").evaluate((button) => ({
    background: getComputedStyle(button).backgroundColor,
    border: getComputedStyle(button).borderTopColor,
    color: getComputedStyle(button).color,
  }));
  save.color = toRgb(save.color);
  const text = await resolveColor({
    page,
    expression: "var(--mdmark-color-text)",
  });
  expect(save).toEqual({
    background: text,
    border: text,
    color: await resolveColor({ page, expression: "var(--mdmark-color-bg)" }),
  });
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 本文を記載した状態では、本文の欄に記載した文字が入っている（正常系（Typed））
test("test_typed", async () => {
  // 準備・実行
  const page = await open("typed");
  // 検証
  await expectFrame({ page, quote: "テーマの変数" });
  await expect(page.locator("textarea").inputValue()).resolves.toBe(
    "変数の名前を一覧にしてほしい",
  );
  await expect(alertVisible(page)).resolves.toBe(false);
});

// 保存を待っている間は、保存のボタンを押せなくして枠を処理中にする（正常系（Saving））
test("test_saving", async () => {
  // 準備・実行
  const page = await open("saving");
  // 検証
  const save = page.locator("button.is-primary");
  await expect(save.isDisabled()).resolves.toBe(true);
  await expect(save.innerText()).resolves.toBe("保存しています…");
  await expect(
    page.locator(".mdmark-comment-form").getAttribute("aria-busy"),
  ).resolves.toBe("true");
});

// 本文が空のまま保存したときは、記載するよう通知する（異常系（Empty））
test("test_empty", async () => {
  // 準備・実行
  const page = await open("empty");
  // 検証
  await expect(alertVisible(page)).resolves.toBe(true);
  const alert = page.locator(".mdmark-comment-error");
  await expect(alert.getAttribute("role")).resolves.toBe("alert");
  await expect(alert.innerText()).resolves.toBe(
    "コメントを記載してから保存してください。",
  );
  await expect(alert.locator("svg").count()).resolves.toBe(1);
  await expect(
    page.locator("textarea").getAttribute("aria-invalid"),
  ).resolves.toBe("true");
  await expect(
    page.locator("textarea").getAttribute("aria-describedby"),
  ).resolves.toBe("story-comment-error");
});

// 保存できなかったときは、本文を残したまま、もう一度押すよう通知する（異常系（Failed））
test("test_failed", async () => {
  // 準備・実行
  const page = await open("failed");
  // 検証
  await expect(alertVisible(page)).resolves.toBe(true);
  await expect(page.locator(".mdmark-comment-error").innerText()).resolves.toBe(
    "コメントを保存できませんでした。記載したコメントは残っています。もう一度「コメントを保存」を押してください。",
  );
  await expect(page.locator("textarea").inputValue()).resolves.toBe(
    "変数の名前を一覧にしてほしい",
  );
  await expect(
    page.locator("textarea").getAttribute("aria-invalid"),
  ).resolves.toBe("true");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 長い文字を選んだときは、タイトルが折り返して横にはみ出さない（正常系（LongQuote））
test("test_long_quote", async () => {
  // 準備・実行
  const page = await open("long-quote");
  // 検証
  await expect(
    page.locator(".mdmark-comment-quote").innerText(),
  ).resolves.toContain("利用側のページが自分の JavaScript");
  // 2 行で省いた全文を title に持つ
  await expect(
    page.locator(".mdmark-comment-quote").getAttribute("title"),
  ).resolves.toContain("文書のマーカーと同じ外観で出す");
  await expect(pageOverflows(page)).resolves.toBe(false);
  await expect(
    page.locator(".mdmark-comment-quote").evaluate((quote) => {
      const style = getComputedStyle(quote);
      return style.overflowWrap !== "normal" || style.wordBreak !== "normal";
    }),
  ).resolves.toBe(true);
});

// 390px の画面でも、全ての状態の入力欄が描く先の要素の内側に収まり、横スクロールを出さない（正常系）
test("test_narrow_viewport", async () => {
  for (const id of [
    "idle",
    "typed",
    "saving",
    "empty",
    "failed",
    "long-quote",
  ]) {
    // 準備・実行
    const page = await holder.openStory({
      id: `parts-commentform--${id}`,
      viewport: {
        width: 390,
        height: 844,
      },
    });
    // 検証
    await expect(pageOverflows(page), id).resolves.toBe(false);
  }
});
