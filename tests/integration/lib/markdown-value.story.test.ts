import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** Markdown の値のストーリーを開く */
const open = (id: string): Promise<Page> =>
  holder.openStory({ id: `parts-markdownvalue--${id}` });

/** 項目の前に出る記号 */
const markersOf = (page: Page): Promise<string[]> =>
  page.locator(".mdmark-value-item").evaluateAll((items) =>
    items.map((item) => {
      const { content } = getComputedStyle(item, "::before");
      return content.startsWith("attr(")
        ? (item.getAttribute("data-marker") ?? "")
        : content.replaceAll('"', "");
    }),
  );

// 段落・強調・行内のコード・箇条書き・リンクを描き、段落とリストの間を 0.4em 空ける（正常系（Default））
test("test_default", async () => {
  // 準備・実行
  const page = await open("default");
  // 検証
  const value = page.locator(".mdmark-value");
  await expect(value.locator("strong").innerText()).resolves.toBe("記録");
  await expect(value.locator("code").allInnerTexts()).resolves.toEqual([
    "workspace.yaml",
    "threads/",
  ]);
  await expect(value.locator("a").getAttribute("href")).resolves.toBe(
    "https://example.com/workspace",
  );
  await expect(markersOf(page)).resolves.toEqual(["•", "•"]);
  const gaps = await value.evaluate((element) => {
    const size = Number.parseFloat(getComputedStyle(element).fontSize);
    const boxes = [...element.children].map((child) =>
      child.getBoundingClientRect(),
    );
    return boxes
      .slice(1)
      .map((...[box, index]) => (box.top - (boxes[index]?.bottom ?? 0)) / size);
  });
  expect(gaps).toHaveLength(2);
  for (const gap of gaps) {
    expect(gap).toBeCloseTo(0.4, 1);
  }
});

// 記載した番号から始まる番号付きリストを描き、幅を超えるコードの行をコードブロックの中でスクロールさせる（正常系（Blocks））
test("test_blocks", async () => {
  // 準備・実行
  const page = await open("blocks");
  // 検証
  await expect(markersOf(page)).resolves.toEqual(["3.", "4."]);
  await expect(page.locator('[role="blockquote"]').innerText()).resolves.toBe(
    "名前は後から変更できない。",
  );
  const code = page.locator(".mdmark-value-code");
  await expect(code.getAttribute("tabindex")).resolves.toBe("0");
  await code.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => code.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 入れ子の箇条書きを 1 階層ごとに字下げし、2 階層目の記号を白丸にする（正常系（Nested））
test("test_nested", async () => {
  // 準備・実行
  const page = await open("nested");
  // 検証
  await expect(markersOf(page)).resolves.toEqual(["•", "•", "◦"]);
  const lefts = await page
    .locator(".mdmark-value-item")
    .evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect().left),
    );
  expect(lefts[1]).toBe(lefts[0]);
  expect(lefts[2]).toBeGreaterThan(lefts[1] ?? 0);
});

// 段落の中の改行の後ろを次の行に出す（正常系（Breaks））
test("test_breaks", async () => {
  // 準備・実行
  const page = await open("breaks");
  // 検証
  await expect(page.locator(".mdmark-value").innerText()).resolves.toBe(
    "変数の名前を一覧にしてほしい。\nダークの値も同じ表に並べてください。",
  );
  await expect(page.locator(".mdmark-value-block").count()).resolves.toBe(1);
});

// 範囲外の記法と HTML を文字のまま出し、画像を読み込まない（正常系（Literal））
test("test_literal", async () => {
  // 準備・実行
  const page = await open("literal");
  // 検証
  const value = page.locator(".mdmark-value");
  const text = await value.innerText();
  for (const literal of [
    "ここは <b>太字</b> にしたい &amp;",
    "# 見出し",
    "| 項目 | 値 |",
    "![図](a.png)",
  ]) {
    expect(text).toContain(literal);
  }
  await expect(value.locator("b, h1, table, img").count()).resolves.toBe(0);
});

// リンクを文字のみにし、フォーカスを受ける要素を出さない（正常系（NotInteractive））
test("test_not_interactive", async () => {
  // 準備・実行
  const page = await open("not-interactive");
  // 検証
  const value = page.locator(".mdmark-value");
  await expect(value.innerText()).resolves.toBe("JSON の値。例");
  await expect(value.locator("strong").innerText()).resolves.toBe("JSON");
  await expect(value.locator("a, [tabindex]").count()).resolves.toBe(0);
});

// 空白の無い長い URL と行内のコードを折り返し、横にはみ出さない（正常系（Long））
test("test_long", async () => {
  // 準備・実行
  const page = await open("long");
  // 検証
  const lines = await page
    .locator(".mdmark-value :is(a, code)")
    .evaluateAll((elements) =>
      elements.map((element) => element.getClientRects().length),
    );
  expect(lines).toHaveLength(2);
  for (const count of lines) {
    expect(count).toBeGreaterThan(1);
  }
  await expect(pageOverflows(page)).resolves.toBe(false);
});
