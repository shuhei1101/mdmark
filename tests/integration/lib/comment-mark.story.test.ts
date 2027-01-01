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

// 段落の中のマーカーは、本文の文字を変えず、押せるマーカーとしてスクリーンリーダーに伝える（正常系（Default））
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

// 吹き出しを開いているときは、aria-expanded を true にしてマーカーのまま出す（正常系（Expanded））
test("test_expanded", async () => {
  // 準備・実行
  const page = await open("expanded");
  // 検証
  const mark = page.locator("mark.mdmark-comment-mark");
  await expect(mark.getAttribute("aria-expanded")).resolves.toBe("true");
  await expect(underline(page)).resolves.toContain("underline");
});

// `focusComment` で移ったマーカーは、下線を保ったまま、地の色を強め、線で囲む（正常系（Focused））
test("test_focused", async () => {
  // 準備・実行
  const styleOf = (page: Page) =>
    page.locator("mark.mdmark-comment-mark").evaluate((mark) => {
      const style = getComputedStyle(mark);
      return {
        background: style.backgroundColor,
        border: style.borderTopStyle,
      };
    });
  const page = await open("focused");
  const plain = await styleOf(await open("default"));
  // 検証
  await expect(
    page.locator("mark.mdmark-comment-mark[data-focused]").count(),
  ).resolves.toBe(1);
  const focused = await styleOf(page);
  expect(focused.border).toBe("solid");
  expect(plain.border).toBe("none");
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

// 注意書きのタイトルの中のマーカーは、種類の色の文字のまま、背景とのコントラストを保つ（正常系（OnCalloutTitle））
test("test_on_callout_title", async () => {
  // 準備・実行
  const page = await open("on-callout-title");
  // 検証
  const colors = await markColors(page);
  expect(colors.mark).toBe(colors.title);
  expect(colors.mark).not.toBe(colors.body);
  await expect(contrastViolations(page)).resolves.toEqual([]);
});

// 注意書きのタイトルの中の強調しているマーカーは、文字を本文の色にし、背景とのコントラストを保つ（正常系（FocusedOnCalloutTitle））
test("test_focused_on_callout_title", async () => {
  // 準備・実行
  const page = await open("focused-on-callout-title");
  // 検証
  const colors = await markColors(page);
  expect(colors.mark).toBe(colors.body);
  expect(colors.mark).not.toBe(colors.title);
  await expect(contrastViolations(page)).resolves.toEqual([]);
});

/** マーカーごとの、下線・背景・線・位置 */
const markStyles = (page: Page) =>
  page.locator("mark.mdmark-comment-mark").evaluateAll((marks) =>
    marks.map((mark) => {
      const style = getComputedStyle(mark);
      const { top, bottom, left, right } = mark.getBoundingClientRect();
      return {
        line: style.textDecorationStyle,
        thickness: style.textDecorationThickness,
        background: style.backgroundColor,
        color: style.color,
        borders: [
          style.borderTopWidth,
          style.borderRightWidth,
          style.borderBottomWidth,
          style.borderLeftWidth,
        ].join(" "),
        rect: { top, bottom, left, right },
      };
    }),
  );

// 2 件以上のコメントが重なる文字は、背景と文字の色を変えずに、下線を二重にする（正常系（Overlap））
test("test_overlap", async () => {
  // 準備・実行
  const [plain] = await markStyles(await open("default"));
  const [overlap] = await markStyles(await open("overlap"));
  // 検証
  expect(plain?.line).toBe("solid");
  expect(overlap?.line).toBe("double");
  expect(overlap?.background).toBe(plain?.background);
  expect(overlap?.color).toBe(plain?.color);
});

// 強調している、重なる文字のマーカーは、線で囲み、1px の二重の下線を保つ（正常系（FocusedOverlap））
test("test_focused_overlap", async () => {
  // 準備・実行
  const page = await open("focused-overlap");
  const [focused] = await markStyles(page);
  // 検証
  expect(focused?.line).toBe("double");
  expect(focused?.thickness).toBe("1px");
  expect(focused?.borders).toBe("2px 2px 2px 2px");
  // 実行・検証: ポインターを乗せても太さを変えない
  await page.locator("mark.mdmark-comment-mark").hover();
  const [hovered] = await markStyles(page);
  expect(hovered?.thickness).toBe("1px");
});

// 組み合わせが同じ 2 つ目からのマーカーは、外観が最初のマーカーと同じで、操作の属性を持たない（正常系（Secondary））
test("test_secondary", async () => {
  // 準備・実行
  const page = await open("secondary");
  const [plain] = await markStyles(await open("default"));
  const [secondary] = await markStyles(page);
  // 検証
  expect(secondary).toEqual(plain);
  const names = await page
    .locator("mark.mdmark-comment-mark")
    .evaluate((mark) => mark.getAttributeNames());
  expect(names).toEqual(["class"]);
});

// 吹き出しを開いた、連続する 2 つのマーカーは、1 つの線で囲む（正常系（ExpandedJoined））
test("test_expanded_joined", async () => {
  // 準備・実行
  const [first, second] = await markStyles(await open("expanded-joined"));
  // 検証
  expect(first?.borders).toBe("2px 0px 2px 2px");
  expect(second?.borders).toBe("2px 2px 2px 0px");
  const boxes = [first, second].map((mark) => mark?.rect);
  const joined = boxes[0]?.right ?? Number.NaN;
  expect(boxes[1]?.left).toBeCloseTo(joined, 0);
  for (const side of ["top", "bottom"] as const) {
    const [one = Number.NaN, other] = boxes.map((box) => box?.[side]);
    expect(other, side).toBeCloseTo(one, 0);
  }
});

/** コードの枠の高さと、最後の文字の右下の位置 */
const codeLayout = (page: Page) =>
  page.evaluate(() => {
    const code = document.querySelector("#storybook-root pre code");
    const range = document.createRange();
    range.selectNodeContents(code ?? document.body);
    const rects = [...range.getClientRects()];
    return {
      height: code?.closest("pre")?.getBoundingClientRect().height,
      right: Math.max(...rects.map((rect) => rect.right)),
    };
  });

// 色分けしたコードの強調は、行ごとに 1 つの線で囲み、文字の位置と行の高さを変えない（正常系（FocusedInCode））
test("test_focused_in_code", async () => {
  // 準備・実行
  const page = await open("focused-in-code");
  const styles = await markStyles(page);
  // 検証: 行ごとに、最初のマーカーだけが左の線、最後のマーカーだけが右の線を持つ
  const tops = [...new Set(styles.map(({ rect }) => Math.round(rect.top)))];
  expect(tops).toHaveLength(2);
  for (const top of tops) {
    const marks = styles.filter(({ rect }) => Math.round(rect.top) === top);
    expect(marks.length).toBeGreaterThan(1);
    expect(marks[0]?.borders).toBe("2px 0px 2px 2px");
    expect(marks.at(-1)?.borders).toBe("2px 2px 2px 0px");
    for (const mark of marks.slice(1, -1)) {
      expect(mark.borders).toBe("2px 0px 2px 0px");
    }
  }
  await expect(
    page.locator("mark.mdmark-comment-mark[tabindex]").count(),
  ).resolves.toBe(1);
  await expect(contrastViolations(page)).resolves.toEqual([]);
  // 実行: マーカーを中の文字に戻す
  const marked = await codeLayout(page);
  await page.evaluate(() => {
    for (const mark of document.querySelectorAll("mark.mdmark-comment-mark")) {
      mark.replaceWith(...mark.childNodes);
    }
  });
  const plain = await codeLayout(page);
  // 検証: 右端の線の 2px を除いて、文字の位置と高さが変わらない
  expect(marked.height).toBeCloseTo(plain.height ?? 0, 0);
  expect(Math.abs(marked.right - plain.right)).toBeLessThanOrEqual(2);
});
