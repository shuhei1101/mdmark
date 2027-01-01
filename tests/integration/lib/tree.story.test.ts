import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** ファイルツリーのストーリーを開く */
const open = (id: string): Promise<Page> => {
  return holder.openStory({ id: `parts-filetree--${id}` });
};

/** 項目の名前の `::before`（アイコン）の `mask-image` と色を、名前の文字ごとに返却する */
const iconsOf = (
  page: Page,
): Promise<Record<string, { mask: string; color: string }>> => {
  return page.locator(".mdmark-tree-name").evaluateAll((names) =>
    Object.fromEntries(
      names.map((name) => {
        const style = getComputedStyle(name, "::before");
        return [
          name.textContent.trim(),
          { mask: style.maskImage, color: style.color },
        ];
      }),
    ),
  );
};

/** 開閉のボタンの `aria-expanded` を、並んだ順に返却する */
const expandedStates = (page: Page): Promise<Array<string | null>> => {
  return page
    .locator("button.mdmark-tree-toggle")
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("aria-expanded")),
    );
};

/** 名前の文字の項目が見えているか */
const nameVisible = ({
  page,
  text,
}: {
  page: Page;
  text: string;
}): Promise<boolean> => {
  return page
    .locator(".mdmark-tree-name", { hasText: text })
    .first()
    .isVisible();
};

// フォルダとファイルに、種類ごとのアイコンを付け、全ての項目を開いて並べる。帯と開閉のボタンは持たない（正常系（Basic））
test("test_basic", async () => {
  // 準備・実行
  const page = await open("basic");
  // 検証
  const list = page.locator("div.mdmark-tree > ul.mdmark-tree-list");
  await expect(list.getAttribute("aria-label")).resolves.toBe("ファイルツリー");
  await expect(list.locator("li.mdmark-tree-folder").count()).resolves.toBe(2);
  await expect(list.locator("li.mdmark-tree-file").count()).resolves.toBe(2);
  await expect(page.locator(".mdmark-code-bar").count()).resolves.toBe(0);
  await expect(page.locator("#storybook-root button").count()).resolves.toBe(0);
  await expect(nameVisible({ page, text: "index.ts" })).resolves.toBe(true);
  const icons = await iconsOf(page);
  expect(icons["mdmark/"]?.mask).toContain("data:image/svg+xml");
  expect(icons["package.json"]?.mask).toContain("data:image/svg+xml");
  expect(icons["mdmark/"]?.mask).not.toBe(icons["package.json"]?.mask);
});

// 指定の無い開き方で、全てのフォルダを開いたアイコンで開く。上に種類 tree とコピーの帯がある（正常系（Interactive））
test("test_interactive", async () => {
  // 準備・実行
  const page = await open("interactive");
  // 検証
  await expect(
    page
      .locator(".mdmark-tree > .mdmark-code-bar .mdmark-code-lang-name")
      .innerText(),
  ).resolves.toBe("tree");
  await expect(
    page
      .locator(".mdmark-tree > .mdmark-code-bar button.mdmark-code-copy")
      .getAttribute("aria-label"),
  ).resolves.toBe("コピー");
  await expect(expandedStates(page)).resolves.toEqual(["true", "true"]);
  await expect(nameVisible({ page, text: "index.ts" })).resolves.toBe(true);
  const icons = await iconsOf(page);
  expect(icons["mdmark/"]?.mask).toBe(icons["src/"]?.mask);
});

// open=all で、全てのフォルダが開いたアイコンで開いている（正常系（OpenAll））
test("test_open_all", async () => {
  // 準備・実行
  const page = await open("open-all");
  // 検証
  await expect(expandedStates(page)).resolves.toEqual(["true", "true", "true"]);
  await expect(nameVisible({ page, text: "tree.ts" })).resolves.toBe(true);
  const icons = await iconsOf(page);
  expect(icons["app/"]?.mask).toBe(icons["parts/"]?.mask);
});

// depth が 1 で、app/ だけを開き、src/ は閉じたアイコンで中身を隠す（正常系（OpenRoot））
test("test_open_root", async () => {
  // 準備・実行
  const page = await open("open-root");
  // 検証
  await expect(expandedStates(page)).resolves.toEqual([
    "true",
    "false",
    "false",
  ]);
  await expect(nameVisible({ page, text: "src/" })).resolves.toBe(true);
  await expect(nameVisible({ page, text: "parts/" })).resolves.toBe(false);
  const icons = await iconsOf(page);
  expect(icons["app/"]?.mask).not.toBe(icons["src/"]?.mask);
});

// open=2 で、app/ と src/ が開き、parts/ が閉じている（正常系（OpenLevels））
test("test_open_levels", async () => {
  // 準備・実行
  const page = await open("open-levels");
  // 検証
  await expect(expandedStates(page)).resolves.toEqual([
    "true",
    "true",
    "false",
  ]);
  await expect(nameVisible({ page, text: "parts/" })).resolves.toBe(true);
  await expect(nameVisible({ page, text: "tree.ts" })).resolves.toBe(false);
});

// 注釈が全ての行で同じ位置の列に一致し、名前から注釈まで点線でつながり、# を出さない。注釈の中のコード・太字・バッジを描く（正常系（Notes））
test("test_notes", async () => {
  // 準備・実行
  const page = await open("notes");
  await page.waitForFunction(() =>
    document
      .querySelector<HTMLElement>(".mdmark-tree")
      ?.style.getPropertyValue("--mdmark-tree-note-start"),
  );
  // 検証
  const lefts = await page
    .locator(".mdmark-tree-note")
    .evaluateAll((notes) =>
      notes.map((note) => Math.round(note.getBoundingClientRect().left)),
    );
  expect(lefts).toHaveLength(3);
  expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThanOrEqual(1);
  const dotted = await page
    .locator(".mdmark-tree-row:has(.mdmark-tree-note) > :first-child")
    .first()
    .evaluate((head) => getComputedStyle(head, "::after").borderBottomStyle);
  expect(dotted).toBe("dotted");
  await expect(page.locator(".mdmark-tree").innerText()).resolves.not.toContain(
    "#",
  );
  await expect(
    page.locator(".mdmark-tree-note code").innerText(),
  ).resolves.toBe("mount");
  await expect(
    page.locator(".mdmark-tree-note strong").innerText(),
  ).resolves.toBe("必読");
  await expect(
    page.locator(".mdmark-tree-note .mdmark-badge").innerText(),
  ).resolves.toBe("新規");
});

// 拡張子ごとのアイコンを、種類ごとの構造と色で出し、知らない拡張子を汎用のアイコンで出す（正常系（FileIcons））
test("test_file_icons", async () => {
  // 準備・実行
  const page = await open("file-icons");
  // 検証
  const icons = await iconsOf(page);
  const files = [
    "README.md",
    "index.ts",
    "package.json",
    "photo.PNG",
    "data.csv",
    "dist.zip",
    "Dockerfile",
    "font.woff2",
  ];
  const masks = new Set(files.map((name) => icons[name]?.mask));
  const colors = new Set(files.map((name) => icons[name]?.color));
  expect(masks.size).toBe(files.length);
  expect(colors.size).toBe(files.length);
  const kinds = await page
    .locator("li.mdmark-tree-file")
    .evaluateAll((items) =>
      items.map((item) => item.getAttribute("data-file-icon")),
    );
  expect(kinds).toEqual([
    "file-text",
    "file-code",
    "file-json",
    "file-image",
    "file-spreadsheet",
    "file-archive",
    "file-terminal",
    "file",
  ]);
});

// 名前が ... の項目を、省略のアイコンとスクリーンリーダーの文で出す（正常系（More））
test("test_more", async () => {
  // 準備・実行
  const page = await open("more");
  // 検証
  const more = page.locator("li.mdmark-tree-more");
  await expect(more.count()).resolves.toBe(1);
  await expect(
    more.locator(".mdmark-visually-hidden").textContent(),
  ).resolves.toBe("ほかにもあります");
  const icons = await iconsOf(page);
  const mask = await more
    .locator(".mdmark-tree-name")
    .evaluate((name) => getComputedStyle(name, "::before").maskImage);
  expect(mask).toContain("data:image/svg+xml");
  expect(mask).not.toBe(icons["index.ts"]?.mask);
});

// 5 階層の深い入れ子を全て開き、階層ごとに字下げして並べる（正常系（Deep））
test("test_deep", async () => {
  // 準備・実行
  const page = await open("deep");
  // 検証
  await expect(
    page.locator("ul.mdmark-tree-list ul ul ul ul").count(),
  ).resolves.toBe(1);
  const lefts = await page
    .locator(".mdmark-tree-name")
    .evaluateAll((names) =>
      names.map((name) => name.getBoundingClientRect().left),
    );
  for (let i = 1; i < lefts.length; i++) {
    expect(defined(lefts[i]) satisfies number).toBeGreaterThan(
      defined(lefts[i - 1]) satisfies number,
    );
  }
});

// 名前と注釈が長く幅を超えても、折り返さずにツリーの中で横にスクロールし、ページは横にスクロールしない（正常系（LongName））
test("test_long_name", async () => {
  // 準備・実行
  const page = await open("long-name");
  // 検証
  const scrolls = await page
    .locator("ul.mdmark-tree-list")
    .evaluate((list) => ({
      overflow: getComputedStyle(list).overflowX,
      wide: list.scrollWidth > list.clientWidth,
    }));
  expect(scrolls).toEqual({ overflow: "auto", wide: true });
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// コピーした。ボタンが check のアイコンと「コピーしました」になる（正常系（Copied））
test("test_copied", async () => {
  // 準備・実行
  const page = await open("copied");
  // 検証
  const button = page.locator("button.mdmark-code-copy");
  await expect(button.getAttribute("data-state")).resolves.toBe("copied");
  await expect(button.innerText()).resolves.toBe("");
  await expect(button.getAttribute("aria-label")).resolves.toBe(
    "コピーしました",
  );
  await expect(button.locator("svg").count()).resolves.toBe(1);
});

// クリップボードにコピーできなかった。ツリーの下に元の罫線のテキストを入れたパネルを出す（異常系（CopyFailed））
test("test_copy_failed", async () => {
  // 準備・実行
  const page = await open("copy-failed");
  // 検証
  const panel = page.locator("div.mdmark-tree > .mdmark-copy-panel");
  await expect(panel.isVisible()).resolves.toBe(true);
  await expect(panel.innerText()).resolves.toContain(
    "ツリーのテキストを選択しています。",
  );
  await expect(panel.locator("textarea").inputValue()).resolves.toBe(
    "src/\n└── index.ts",
  );
  const order = await page.evaluate(() => {
    const list = document.querySelector(".mdmark-tree-list");
    return list?.nextElementSibling?.className;
  });
  expect(order).toBe("mdmark-copy-panel");
});

// wrap の長い名前を名前の列の中で折り返し、注釈を名前の下の行に名前の頭から出し、横スクロールを出さない（正常系（Wrap））
test("test_wrap", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-filetree--wrap",
    viewport: {
      width: 390,
      height: 844,
    },
  });
  // 検証
  const result = await page.locator("ul.mdmark-tree-list").evaluate((list) => {
    const rectsOf = (element: Element | null) => {
      const text = element
        ? document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()
        : null;
      if (!text) {
        return [];
      }
      const range = document.createRange();
      range.selectNodeContents(text);
      return [...range.getClientRects()].map((rect) => rect.left);
    };
    const name = rectsOf(
      list.querySelector(".mdmark-tree-file .mdmark-tree-name"),
    );
    const note = rectsOf(
      list.querySelector(".mdmark-tree-file .mdmark-tree-note"),
    );
    return { fits: list.scrollWidth <= list.clientWidth, name, note };
  });
  expect(result.fits).toBe(true);
  expect(result.name.length).toBeGreaterThanOrEqual(2);
  expect(result.name[1]).toBeCloseTo(result.name[0] ?? 0, 0);
  expect(result.note[0]).toBeCloseTo(result.name[0] ?? 0, 0);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** ツリーの帯の高さ・余白・背景と、コピーのボタンの帯の右端からの位置 */
const treeBarLayout = (page: Page) => {
  return page.locator(".mdmark-tree > .mdmark-code-bar").evaluate((bar) => {
    const rect = bar.getBoundingClientRect();
    const copy = bar
      .querySelector(".mdmark-code-copy")
      ?.getBoundingClientRect();
    const style = getComputedStyle(bar);
    return {
      height: rect.height,
      padding: `${style.paddingTop} ${style.paddingRight} ${style.paddingBottom} ${style.paddingLeft}`,
      background: style.backgroundColor,
      copyRight: copy ? Math.round(rect.right - copy.right) : undefined,
    };
  });
};

/** コードブロックの帯の高さ・余白・背景と、コピーのボタンの帯の右端からの位置 */
const codeBarLayout = async (): Promise<
  Awaited<ReturnType<typeof treeBarLayout>>
> => {
  const page = await holder.openStory({
    id: "parts-codeblock--language-label",
  });
  return page.locator(".mdmark-code > .mdmark-code-bar").evaluate((bar) => {
    const rect = bar.getBoundingClientRect();
    const copy = bar
      .querySelector(".mdmark-code-copy")
      ?.getBoundingClientRect();
    const style = getComputedStyle(bar);
    return {
      height: rect.height,
      padding: `${style.paddingTop} ${style.paddingRight} ${style.paddingBottom} ${style.paddingLeft}`,
      background: style.backgroundColor,
      copyRight: copy ? Math.round(rect.right - copy.right) : undefined,
    };
  });
};

// 言語 text のコードブロックの罫線から描いた。帯の左端のラベルが text で、帯の高さ・余白・背景・コピーボタンの位置がコードブロックの帯と同じ（正常系（PlainLanguage））
test("test_plain_language", async () => {
  // 準備・実行
  const code = await codeBarLayout();
  const page = await open("plain-language");
  // 検証
  await expect(
    page.locator("div.mdmark-tree").getAttribute("data-tree-language"),
  ).resolves.toBe("text");
  await expect(
    page
      .locator(".mdmark-tree > .mdmark-code-bar .mdmark-code-lang-name")
      .innerText(),
  ).resolves.toBe("text");
  await expect(
    page
      .locator(".mdmark-tree > .mdmark-code-bar button.mdmark-code-copy")
      .getAttribute("aria-label"),
  ).resolves.toBe("コピー");
  const tree = await treeBarLayout(page);
  expect(tree.height).toBeCloseTo(code.height, 0);
  expect(tree.padding).toBe(code.padding);
  expect(tree.background).toBe(code.background);
  expect(tree.copyRight).toBe(code.copyRight);
  await expect(pageOverflows(page)).resolves.toBe(false);
});

// 言語の無いコードブロックの ASCII の罫線から描いた。帯にラベルが無く、右端にコピーボタンだけを持つ（正常系（PlainNoLanguage））
test("test_plain_no_language", async () => {
  // 準備・実行
  const page = await open("plain-no-language");
  // 検証
  await expect(
    page.locator("div.mdmark-tree").getAttribute("data-tree-language"),
  ).resolves.toBe("");
  await expect(
    page.locator(".mdmark-tree > .mdmark-code-bar .mdmark-code-lang").count(),
  ).resolves.toBe(0);
  await expect(
    page
      .locator(".mdmark-tree > .mdmark-code-bar button.mdmark-code-copy")
      .getAttribute("aria-label"),
  ).resolves.toBe("コピー");
  const names = await page.locator(".mdmark-tree-name").allInnerTexts();
  expect(names.map((name) => name.trim())).toEqual([
    "src/",
    "index.ts",
    "parts/",
  ]);
  const layout = await treeBarLayout(page);
  expect(layout.copyRight).toBeLessThan(16);
});

// wrap を持ち注釈を持つフォルダが続くツリーは、狭い幅でもフォルダの名前を 1 文字ずつに折らず、注釈を名前と重ねない（正常系（WrapNotes））
test("test_wrap_notes", async () => {
  // 準備・実行
  const page = await holder.openStory({
    id: "parts-filetree--wrap-notes",
    viewport: {
      width: 390,
      height: 844,
    },
  });
  // 検証
  const rows = await page
    .locator(".mdmark-tree-row:has(.mdmark-tree-note)")
    .evaluateAll((items) =>
      items.map((row) => {
        const name = row.querySelector(".mdmark-tree-name") as Element;
        const note = row.querySelector(".mdmark-tree-note") as Element;
        const range = document.createRange();
        range.selectNodeContents(name);
        return {
          text: name.textContent.trim(),
          // 名前の文字が並ぶ行の数（1 文字ずつに折れると文字数ぶんの行になる）
          lines: range.getClientRects().length,
          nameBottom: name.getBoundingClientRect().bottom,
          noteTop: note.getBoundingClientRect().top,
        };
      }),
    );
  const folders = rows.filter((row) => row.text.endsWith("/"));
  expect(folders.map((row) => row.text)).toEqual(["docs/", "使い方/"]);
  for (const row of folders) {
    expect(row.lines).toBe(1);
    expect(row.noteTop).toBeGreaterThanOrEqual(row.nameBottom - 0.5);
  }
  await expect(pageOverflows(page)).resolves.toBe(false);
});
