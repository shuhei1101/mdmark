import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder, pageOverflows } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 画像の図のストーリーを開き、図と中の要素の位置を返却する */
const open = async (id: string) => {
  const page = await holder.openStory({ id: `parts-imagefigure--${id}` });
  const layout = await page.evaluate(() => {
    const root = document.querySelector(".mdmark") as HTMLElement;
    const figure = root.querySelector("figure.mdmark-image") as HTMLElement;
    const image = figure.querySelector("img") as HTMLImageElement;
    const caption = figure.querySelector("figcaption");
    const paragraph = root.querySelector("p");
    const box = (element: Element | null) => {
      const rect = element?.getBoundingClientRect();
      return rect
        ? {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          }
        : null;
    };
    // 段落の最初の行のノード（回り込みは最初の行で確認する）
    const firstLine = paragraph
      ? (() => {
          const range = document.createRange();
          range.selectNodeContents(paragraph);
          const rect = range.getClientRects()[0];
          return rect
            ? { left: rect.left, right: rect.right, top: rect.top }
            : null;
        })()
      : null;
    return {
      root: box(root),
      // 本文の幅（描く先の要素の内側の幅）
      contentWidth:
        root.clientWidth -
        Number.parseFloat(getComputedStyle(root).paddingLeft) -
        Number.parseFloat(getComputedStyle(root).paddingRight),
      contentLeft:
        (box(root)?.left ?? 0) +
        Number.parseFloat(getComputedStyle(root).paddingLeft),
      contentRight:
        (box(root)?.right ?? 0) -
        Number.parseFloat(getComputedStyle(root).paddingRight),
      figure: box(figure),
      image: box(image),
      caption: box(caption),
      firstLine,
      float: getComputedStyle(figure).float,
      display: getComputedStyle(figure).display,
      captionLineHeight: caption
        ? Number.parseFloat(getComputedStyle(caption).lineHeight)
        : 0,
    };
  });
  return { page, layout };
};

// title をキャプションにして画像の下に出し、画像を拡大のボタンで包んで右上に拡大のアイコンを配置する（正常系（Caption））
test("test_caption", async () => {
  // 準備・実行
  const { page, layout } = await open("caption");
  const { image, caption } = layout;
  if (!image || !caption) {
    throw new Error("画像かキャプションが無い");
  }
  // 検証
  await expect(
    page.locator("figure.mdmark-image figcaption").innerText(),
  ).resolves.toBe("プレビューを開いた画面");
  const button = page.locator("button.mdmark-image-open");
  await expect(button.getAttribute("aria-label")).resolves.toBe(
    "画像を拡大: プレビューを開いた画面",
  );
  await expect(button.locator("img").getAttribute("alt")).resolves.toBe(
    "プレビューを開いた画面",
  );
  const icon = button.locator(".mdmark-image-open-icon");
  await expect(icon.getAttribute("aria-hidden")).resolves.toBe("true");
  expect(caption.top).toBeGreaterThanOrEqual(image.bottom - 1);
  // ポインターを乗せると、右上にアイコンが出る
  await button.hover();
  const iconBox = await icon.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      right: rect.right,
      top: rect.top,
      opacity: getComputedStyle(element).opacity,
    };
  });
  expect(iconBox.opacity).toBe("1");
  expect(iconBox.right).toBeLessThanOrEqual(image.right);
  expect(iconBox.right).toBeGreaterThan(image.right - 16);
  expect(iconBox.top).toBeLessThan(image.top + 16);
});

// title を持たない画像は、キャプションを出さない（正常系（NoCaption））
test("test_no_caption", async () => {
  // 準備・実行
  const { page } = await open("no-caption");
  // 検証
  await expect(
    page.locator("figure.mdmark-image figcaption").count(),
  ).resolves.toBe(0);
  await expect(
    page.locator("button.mdmark-image-open img").count(),
  ).resolves.toBe(1);
});

// width=240 の画像は、幅 240px で出す（正常系（WidthPx））
test("test_width_px", async () => {
  // 準備・実行
  const { layout } = await open("width-px");
  // 検証
  expect(layout.figure?.width).toBeCloseTo(240, 0);
  expect(layout.image?.width).toBeCloseTo(240, 0);
});

// width=50% の画像は、本文の幅の 50% で出す（正常系（WidthPercent））
test("test_width_percent", async () => {
  // 準備・実行
  const { layout } = await open("width-percent");
  // 検証
  expect(layout.figure?.width).toBeCloseTo(layout.contentWidth / 2, 0);
});

// align=left の画像は左に配置し、右を本文が回り込む（正常系（AlignLeft））
test("test_align_left", async () => {
  // 準備・実行
  const { layout } = await open("align-left");
  // 検証
  expect(["left", "inline-start"]).toContain(layout.float);
  expect(layout.figure?.left).toBeCloseTo(layout.contentLeft, 0);
  expect(layout.firstLine?.left ?? 0).toBeGreaterThanOrEqual(
    layout.figure?.right ?? 0,
  );
  expect(layout.firstLine?.top ?? 0).toBeLessThan(layout.figure?.bottom ?? 0);
});

// align=right の画像は右に配置し、左を本文が回り込む（正常系（AlignRight））
test("test_align_right", async () => {
  // 準備・実行
  const { layout } = await open("align-right");
  // 検証
  expect(["right", "inline-end"]).toContain(layout.float);
  expect(layout.figure?.right).toBeCloseTo(layout.contentRight, 0);
  expect(layout.firstLine?.right ?? 0).toBeLessThanOrEqual(
    layout.figure?.left ?? 0,
  );
  expect(layout.firstLine?.top ?? 0).toBeLessThan(layout.figure?.bottom ?? 0);
});

// align=center の画像は中央に配置し、回り込まない（正常系（AlignCenter））
test("test_align_center", async () => {
  // 準備・実行
  const { layout } = await open("align-center");
  // 検証
  expect(layout.float).toBe("none");
  const leftGap = (layout.figure?.left ?? 0) - layout.contentLeft;
  const rightGap = layout.contentRight - (layout.figure?.right ?? 0);
  expect(leftGap).toBeGreaterThan(0);
  expect(Math.abs(leftGap - rightGap)).toBeLessThanOrEqual(1);
});

// nolightbox の画像は拡大のボタンで包まず、アイコンを出さない（正常系（NoLightbox））
test("test_no_lightbox", async () => {
  // 準備・実行
  const { page } = await open("no-lightbox");
  // 検証
  await expect(page.locator("button.mdmark-image-open").count()).resolves.toBe(
    0,
  );
  await expect(page.locator(".mdmark-image-open-icon").count()).resolves.toBe(
    0,
  );
  await expect(
    page.locator("figure.mdmark-image > img").getAttribute("data-nolightbox"),
  ).resolves.toBe("");
});

// #only-light の画像は、明るい配色で出す（正常系（OnlyLight））
test("test_only_light", async () => {
  // 準備・実行
  const { page, layout } = await open("only-light");
  // 検証
  await expect(
    page.locator("figure.mdmark-image").getAttribute("class"),
  ).resolves.toContain("mdmark-only-light");
  expect(layout.display).not.toBe("none");
  expect(layout.image?.height ?? 0).toBeGreaterThan(0);
});

// #only-dark の画像は、暗い配色で出す（正常系（OnlyDark））
test("test_only_dark", async () => {
  // 準備・実行
  const { page, layout } = await open("only-dark");
  // 検証
  await expect(
    page.locator("figure.mdmark-image").getAttribute("class"),
  ).resolves.toContain("mdmark-only-dark");
  expect(layout.display).not.toBe("none");
  expect(layout.image?.height ?? 0).toBeGreaterThan(0);
});

// ギャラリーの中の画像は、キャプションの頭にサブ図の番号を出す（正常系（SubFigure））
test("test_sub_figure", async () => {
  // 準備・実行
  const { page } = await open("sub-figure");
  // 検証
  const figure = page.locator("figure.mdmark-image");
  await expect(figure.getAttribute("id")).resolves.toBe("fig-schemes-b");
  await expect(figure.locator("figcaption b").innerText()).resolves.toBe(
    "図 2b",
  );
  await expect(figure.locator("figcaption").innerText()).resolves.toBe(
    "図 2b暗い配色",
  );
});

// 長いキャプションは、画像の幅の中で折り返す（正常系（LongCaption））
test("test_long_caption", async () => {
  // 準備・実行
  const { page, layout } = await open("long-caption");
  // 検証
  expect(layout.caption?.width ?? 0).toBeLessThanOrEqual(
    (layout.figure?.width ?? 0) + 1,
  );
  expect(layout.caption?.height ?? 0).toBeGreaterThan(
    layout.captionLineHeight * 1.5,
  );
  await expect(pageOverflows(page)).resolves.toBe(false);
});

/** 画像を読み込み終えるまで待ち、画像と拡大のアイコンの位置・元の大きさ・画面の高さを返却する */
const readTallImage = async (id: string) => {
  const { page } = await open(id);
  await page.waitForFunction(() => {
    const image = document.querySelector<HTMLImageElement>(
      "figure.mdmark-image img",
    );
    return image?.complete === true && image.naturalWidth > 0;
  });
  return page.evaluate(() => {
    const image = document.querySelector(
      "figure.mdmark-image img",
    ) as HTMLImageElement;
    const box = image.getBoundingClientRect();
    const icon = document
      .querySelector(".mdmark-image-open-icon")
      ?.getBoundingClientRect();
    return {
      // 枠線を除いた内寸
      width: image.clientWidth,
      height: image.clientHeight,
      outerHeight: box.height,
      right: box.right,
      top: box.top,
      iconRight: icon?.right ?? 0,
      iconTop: icon?.top ?? 0,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      viewportHeight: window.innerHeight,
    };
  });
};

// 縦長の画像は高さが画面の高さの 80% に収まり、幅は縦横の比で縮み、拡大のアイコンが縮んだ画像の右上に付く（正常系（TallImage））
test("test_tall_image", async () => {
  // 準備・実行
  const size = await readTallImage("tall-image");
  // 検証
  expect(
    Math.abs(size.outerHeight - size.viewportHeight * 0.8),
  ).toBeLessThanOrEqual(1);
  expect(
    Math.abs(size.width / size.height - size.naturalWidth / size.naturalHeight),
  ).toBeLessThanOrEqual(0.02);
  expect(size.iconRight).toBeLessThanOrEqual(size.right);
  expect(size.iconTop).toBeGreaterThanOrEqual(size.top);
});

// {max-height=40%} の画像は高さが画面の高さの 40% に収まる（正常系（MaxHeightAttr））
test("test_max_height_attr", async () => {
  // 準備・実行
  const size = await readTallImage("max-height-attr");
  // 検証
  expect(
    Math.abs(size.outerHeight - size.viewportHeight * 0.4),
  ).toBeLessThanOrEqual(1);
});
