import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

// 右側の目次が出る広い幅の画面
const WIDE = { width: 1280, height: 800 };

/** 右側の目次の中の要素の computed style の値を返却する */
const styleOf = ({
  page,
  selector,
  property,
}: {
  page: Page;
  selector: string;
  property: string;
}): Promise<string> => {
  return page
    .locator(selector)
    .first()
    .evaluate(
      (...[element, name]) => getComputedStyle(element).getPropertyValue(name),
      property,
    );
};

/** `aria-current` を持つ項目の `data-heading-id` を返却する */
const currentIds = (page: Page): Promise<(string | null)[]> => {
  return page
    .locator('.mdmark-side-toc a[aria-current="location"]')
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute("data-heading-id")),
    );
};

/** 目次の頭の子の class を並びの順に返却する */
const headChildren = (page: Page): Promise<string[]> => {
  return page
    .locator(".mdmark-side-toc-head")
    .evaluate((head) => [...head.children].map((child) => child.className));
};

/** パネルの左端が画面の中にあるか */
const panelInViewport = (page: Page): Promise<boolean> => {
  return page.locator(".mdmark-side-toc-panel").evaluate((panel) => {
    const rect = panel.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= window.innerWidth;
  });
};

// 右端に見出しの数の線だけを出し、目次は隠す（正常系（HoverRail））
test("test_hover_rail", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--hover-rail",
    viewport: WIDE,
  });
  // 検証
  await expect(page.locator(".mdmark-side-toc-bar").count()).resolves.toBe(4);
  await expect(
    page.locator(".mdmark-side-toc-rail").getAttribute("aria-hidden"),
  ).resolves.toBe("true");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-rail", property: "display" }),
  ).resolves.toBe("flex");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-panel", property: "opacity" }),
  ).resolves.toBe("0");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-toggle", property: "display" }),
  ).resolves.toBe("none");
  // 階層が深い線ほど短い
  const widths = await page
    .locator(".mdmark-side-toc-bar")
    .evaluateAll((bars) =>
      bars.map((bar) => bar.getBoundingClientRect().width),
    );
  expect(widths[0]).toBeGreaterThan(defined(widths[1]) satisfies number);
  expect(widths[1]).toBeGreaterThan(defined(widths[3]) satisfies number);
});

// ポインターを乗せると目次が画面の中に出て、今いるセクションの項目と線がハイライトされる（正常系（HoverShown））
test("test_hover_shown", async () => {
  // 準備
  const page = await holder.openStory({
    id: "parts-sidetoc--hover-shown",
    viewport: WIDE,
  });
  // 実行: ポインターを乗せると開いた目次が右端の線を覆うため、乗せた後に線が最も手前にあるかは確認しない
  await page.locator(".mdmark-side-toc-rail").hover({ force: true });
  // 検証
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-panel", property: "opacity" }),
  ).resolves.toBe("1");
  await expect(panelInViewport(page)).resolves.toBe(true);
  await expect(currentIds(page)).resolves.toEqual(["使用方法"]);
  await expect(
    page.locator(".mdmark-side-toc-bar[data-current]").count(),
  ).resolves.toBe(1);
  // 目次の頭: タイトルを配置せず、まとめて開閉するボタンの並び → Markdown のボタンの並び → ピン止めの順。ピン止めは押す前のアイコンを出す
  await expect(headChildren(page)).resolves.toEqual([
    "mdmark-side-toc-actions",
    "mdmark-side-toc-markdown",
    "mdmark-side-toc-pin",
  ]);
  await expect(page.locator(".mdmark-side-toc-title").count()).resolves.toBe(0);
  await expect(
    styleOf({
      page,
      selector: ".mdmark-side-toc-pin-off",
      property: "display",
    }),
  ).resolves.not.toBe("none");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-pin-on", property: "display" }),
  ).resolves.toBe("none");
  await expect(
    page
      .locator('.mdmark-side-toc a[aria-current="location"]')
      .evaluate((link) => getComputedStyle(link).backgroundColor),
  ).resolves.toBe("rgb(230, 243, 241)");
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// ピン止めすると、線を隠し、目次を同じ位置に出し続け、本文の列を目次の左へ空ける（正常系（HoverPinned））
test("test_hover_pinned", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--hover-pinned",
    viewport: WIDE,
  });
  // 検証
  await expect(
    page.locator(".mdmark-side-toc-pin").getAttribute("aria-pressed"),
  ).resolves.toBe("true");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-panel", property: "opacity" }),
  ).resolves.toBe("1");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-panel", property: "position" }),
  ).resolves.toBe("fixed");
  // 本文の列の右端が目次の枠の左端より左にある
  const edges = await page.evaluate(() => ({
    content:
      document.querySelector(".mdmark-content")?.getBoundingClientRect()
        .right ?? 0,
    panel:
      document.querySelector(".mdmark-side-toc-panel")?.getBoundingClientRect()
        .left ?? 0,
  }));
  expect(edges.content).toBeLessThan(edges.panel);
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-rail", property: "display" }),
  ).resolves.toBe("none");
  await expect(currentIds(page)).resolves.toEqual(["使用方法"]);
  await expect(panelInViewport(page)).resolves.toBe(true);
  // ピン止めした後: 押した後のアイコン（実線の右の列）と選択中の背景
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-pin-on", property: "display" }),
  ).resolves.not.toBe("none");
  await expect(
    styleOf({
      page,
      selector: ".mdmark-side-toc-pin-off",
      property: "display",
    }),
  ).resolves.toBe("none");
  await expect(
    styleOf({
      page,
      selector: ".mdmark-side-toc-pin",
      property: "background-color",
    }),
  ).resolves.toBe("rgb(230, 243, 241)");
});

// fixed でサイドバーを閉じると、目次を出すボタンだけを出す（正常系（FixedClosed））
test("test_fixed_closed", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--fixed-closed",
    viewport: WIDE,
  });
  // 検証
  const toggle = page.locator(".mdmark-side-toc-toggle");
  await expect(toggle.getAttribute("aria-expanded")).resolves.toBe("false");
  await expect(toggle.getAttribute("aria-label")).resolves.toBe("目次を表示");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-toggle", property: "display" }),
  ).resolves.not.toBe("none");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-panel", property: "display" }),
  ).resolves.toBe("none");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-rail", property: "display" }),
  ).resolves.toBe("none");
});

// fixed でサイドバーを開くと、今いるセクションの項目をハイライトする（正常系（FixedOpen））
test("test_fixed_open", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--fixed-open",
    viewport: WIDE,
  });
  // 検証
  await expect(
    page.locator(".mdmark-side-toc-toggle").getAttribute("aria-expanded"),
  ).resolves.toBe("true");
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-panel", property: "display" }),
  ).resolves.toBe("flex");
  await expect(currentIds(page)).resolves.toEqual(["前提"]);
  await expect(
    styleOf({ page, selector: ".mdmark-side-toc-pin", property: "display" }),
  ).resolves.toBe("none");
  await expect(
    page.locator('.mdmark-side-toc nav[aria-label="右側の目次"]').count(),
  ).resolves.toBe(1);
  await expect(panelInViewport(page)).resolves.toBe(true);
});

// sections がオフなら、すべて展開・すべて折りたたむのボタンが無い（正常系（WithoutSections））
test("test_without_sections", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--without-sections",
    viewport: WIDE,
  });
  // 検証
  await expect(page.locator("[data-fold-all]").count()).resolves.toBe(0);
  await expect(headChildren(page)).resolves.toEqual([
    "mdmark-side-toc-markdown",
    "mdmark-side-toc-pin",
  ]);
  await expect(page.locator(".mdmark-side-toc-list a").count()).resolves.toBe(
    4,
  );
});

// 見出しが長いと、項目が折り返し、画面から溢れない（正常系（LongHeading））
test("test_long_heading", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--long-heading",
    viewport: WIDE,
  });
  // 検証
  const heights = await page
    .locator(".mdmark-side-toc-list a")
    .evaluateAll((links) =>
      links.map((link) => link.getBoundingClientRect().height),
    );
  const lineHeight = await page
    .locator(".mdmark-side-toc-list a")
    .first()
    .evaluate((link) => Number.parseFloat(getComputedStyle(link).lineHeight));
  for (const height of heights) {
    expect(height).toBeGreaterThan(lineHeight * 2);
  }
  await expect(pageOverflows(page)).resolves.toBe(false);
  await expect(panelInViewport(page)).resolves.toBe(true);
});

/** 変更のマーカーを持つ項目の `data-heading-id` を返却する */
const changedIds = (page: Page): Promise<(string | null)[]> => {
  return page
    .locator(".mdmark-side-toc-list a[data-changed]")
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute("data-heading-id")),
    );
};

// 変わったセクションの項目に変更のマーカー、線に橙を出し、今いるセクションの線は今いるセクションの色を優先する（正常系（HoverChanged））
test("test_hover_changed", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--hover-changed",
    viewport: WIDE,
  });
  // 検証
  await expect(changedIds(page)).resolves.toEqual(["doc", "steps", "added"]);
  await expect(
    page
      .locator('.mdmark-side-toc-list a[data-heading-id="steps"]')
      .getAttribute("aria-label"),
  ).resolves.toBe("手順（変更）");
  const warning = await styleOf({
    page,
    selector: ".mdmark-side-toc-changed",
    property: "background-color",
  });
  const bars = await page
    .locator(".mdmark-side-toc-bar")
    .evaluateAll((items) =>
      items.map((bar) => getComputedStyle(bar).backgroundColor),
    );
  const link = await styleOf({
    page,
    selector: ".mdmark-side-toc-bar[data-current]",
    property: "background-color",
  });
  // 線の並び: 文書（変更）・前提・手順（変更・今いる）・準備・追加した節（変更）
  expect(bars[0]).toBe(warning);
  expect(bars[1]).not.toBe(warning);
  expect(bars[2]).toBe(link);
  expect(bars[2]).not.toBe(warning);
  expect(bars[4]).toBe(warning);
});

// fixed のサイドバーの変わったセクションの項目の右端に変更のマーカーを出す（正常系（FixedChanged））
test("test_fixed_changed", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--fixed-changed",
    viewport: WIDE,
  });
  // 検証
  await expect(changedIds(page)).resolves.toEqual(["doc", "steps", "added"]);
  const rightGap = await page
    .locator('.mdmark-side-toc-list a[data-heading-id="steps"]')
    .evaluate((link) => {
      const marker = link.querySelector(".mdmark-side-toc-changed");
      const right: number = marker?.getBoundingClientRect().right ?? 0;
      const style = getComputedStyle(link);
      return (
        link.getBoundingClientRect().right -
        Number.parseFloat(style.paddingRight) -
        right
      );
    });
  expect(Math.abs(rightGap)).toBeLessThan(1);
  await expect(
    page
      .locator('.mdmark-side-toc-list a[data-heading-id="premise"]')
      .getAttribute("aria-label"),
  ).resolves.toBeNull();
});

// 長い見出しが折り返しても、変更のマーカーが文字と重ならず、画面から溢れない（正常系（LongHeadingChanged））
test("test_long_heading_changed", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--long-heading-changed",
    viewport: WIDE,
  });
  // 検証
  const overlap = await page
    .locator('.mdmark-side-toc-list a[data-heading-id="long"]')
    .evaluate((link) => {
      const marker = link.querySelector(".mdmark-side-toc-changed");
      const range = document.createRange();
      range.selectNodeContents(link.firstChild as Node);
      const text = range.getBoundingClientRect();
      const box = marker?.getBoundingClientRect();
      return box === undefined ? true : box.left < text.right;
    });
  expect(overlap).toBe(false);
  await expect(pageOverflows(page)).resolves.toBe(false);
  await expect(panelInViewport(page)).resolves.toBe(true);
});

/** Markdown のボタンの `aria-label` を並びの順に返却する */
const markdownButtonLabels = (page: Page): Promise<(string | null)[]> => {
  return page
    .locator(".mdmark-markdown-button")
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("aria-label")),
    );
};

/** コピーのボタンのアイコンの svg の中身 */
const copyIcon = (page: Page): Promise<string> => {
  return page
    .locator('.mdmark-markdown-button[data-markdown="copy"] svg')
    .evaluate((svg) => svg.innerHTML);
};

// 頭にすべて展開・すべて折りたたむ・Markdown でコピー・Markdown でエクスポートを並べ、線で囲んだ正方形のボタンにする（正常系（MarkdownButtons））
test("test_markdown_buttons", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--markdown-buttons",
    viewport: WIDE,
  });
  // 検証
  await expect(headChildren(page)).resolves.toEqual([
    "mdmark-side-toc-actions",
    "mdmark-side-toc-markdown",
    "mdmark-side-toc-pin",
  ]);
  await expect(markdownButtonLabels(page)).resolves.toEqual([
    "Markdown でコピー",
    "Markdown でエクスポート",
  ]);
  const box = await page
    .locator('.mdmark-markdown-button[data-markdown="copy"]')
    .boundingBox();
  expect(box?.width).toBe(box?.height);
  await expect(
    styleOf({
      page,
      selector: ".mdmark-markdown-button",
      property: "border-top-style",
    }),
  ).resolves.toBe("solid");
  await expect(
    styleOf({
      page,
      selector: '.mdmark-side-toc-markdown [role="status"]',
      property: "position",
    }),
  ).resolves.toBe("absolute");
  await expect(page.locator(".mdmark-copy-panel").count()).resolves.toBe(0);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// コピーした後はアイコンだけを変え、見える通知を出さない（正常系（MarkdownCopied））
test("test_markdown_copied", async () => {
  // 準備
  const idle = await holder.openStory({
    id: "parts-sidetoc--markdown-buttons",
    viewport: WIDE,
  });
  const idleIcon = await copyIcon(idle);
  // 実行
  const page = await holder.openStory({
    id: "parts-sidetoc--markdown-copied",
    viewport: WIDE,
  });
  // 検証
  await expect(copyIcon(page)).resolves.not.toBe(idleIcon);
  await expect(page.locator(".mdmark-copy-panel").count()).resolves.toBe(0);
  await expect(markdownButtonLabels(page)).resolves.toEqual([
    "Markdown でコピー",
    "Markdown でエクスポート",
  ]);
});

// コピーできなかった後は、頭の下に理由と Markdown のパネルを出す（異常系（MarkdownCopyFailed））
test("test_markdown_copy_failed", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--markdown-copy-failed",
    viewport: WIDE,
  });
  // 検証
  await expect(
    page
      .locator(".mdmark-side-toc-head")
      .evaluate((head) => head.nextElementSibling?.className),
  ).resolves.toBe("mdmark-copy-panel");
  await expect(
    page.locator(".mdmark-copy-panel-title").textContent(),
  ).resolves.toContain("クリップボードへのアクセスが許可されていません");
  await expect(
    page.locator(".mdmark-copy-panel textarea").inputValue(),
  ).resolves.toBe("# 問い合わせ窓口の見直し");
  await expect(panelInViewport(page)).resolves.toBe(true);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// markdown-buttons がオフなら、頭に Markdown のボタンが無い（正常系（WithoutMarkdownButtons））
test("test_without_markdown_buttons", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-sidetoc--without-markdown-buttons",
    viewport: WIDE,
  });
  // 検証
  await expect(headChildren(page)).resolves.toEqual([
    "mdmark-side-toc-actions",
    "mdmark-side-toc-pin",
  ]);
  await expect(page.locator("[data-markdown]").count()).resolves.toBe(0);
});
