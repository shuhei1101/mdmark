import type { Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBrowserHolder } from "../story.ts";

const holder = createBrowserHolder();

beforeAll(holder.launch);
afterAll(holder.close);

/** 動画と音声のストーリーを開く */
const open = (id: string): Promise<Page> => {
  return holder.openStory({ id: `parts-media--${id}` });
};

/** 要素が持つ属性の名前と、出ているか */
const readMedia = async ({
  page,
  selector,
}: {
  page: Page;
  selector: string;
}) => {
  return page.evaluate((target) => {
    const element = document.querySelector(target) as HTMLElement;
    const figure = element.closest("figure") as HTMLElement;
    const print = figure.querySelector<HTMLElement>(".mdmark-media-print");
    const caption = figure.querySelector("figcaption");
    return {
      attributes: Object.fromEntries(
        [...element.attributes].map((attribute) => [
          attribute.name,
          attribute.value,
        ]),
      ),
      display: getComputedStyle(element).display,
      figureWidth: figure.getBoundingClientRect().width,
      printDisplay: print ? getComputedStyle(print).display : null,
      printAlt: print?.getAttribute("alt") ?? null,
      caption: caption?.textContent ?? null,
      captionDisplay: caption ? getComputedStyle(caption).display : null,
    };
  }, selector);
};

// poster と title を持つ動画は、再生バーを出し、下にキャプションを出す（正常系（Video））
test("test_video", async () => {
  // 準備・実行
  const page = await open("video");
  // 検証
  const media = await readMedia({
    page,
    selector: "figure.mdmark-media video",
  });
  expect(media.attributes).toMatchObject({
    controls: "",
    playsinline: "",
    preload: "metadata",
    "aria-label": "プレビューを開く操作",
  });
  expect(media.attributes["poster"]).toBeTruthy();
  expect(media.attributes["autoplay"]).toBeUndefined();
  expect(media.display).toBe("block");
  expect(media.caption).toBe("プレビューを開く操作");
  // 印刷用の画像は画面では出さない
  expect(media.printAlt).toBe("");
  expect(media.printDisplay).toBe("none");
});

// autoplay・loop の動画は、muted を追加し、幅 320px で出す（正常系（VideoAutoplay））
test("test_video_autoplay", async () => {
  // 準備・実行
  const page = await open("video-autoplay");
  // 検証
  const media = await readMedia({
    page,
    selector: "figure.mdmark-media video",
  });
  expect(media.attributes).toMatchObject({
    autoplay: "",
    muted: "",
    loop: "",
    controls: "",
  });
  expect(media.figureWidth).toBeCloseTo(320, 0);
  await expect(
    page
      .locator("figure.mdmark-media video")
      .evaluate((element) => (element as HTMLVideoElement).muted),
  ).resolves.toBe(true);
});

// title を持たない動画は、キャプションを出さない（正常系（VideoNoCaption））
test("test_video_no_caption", async () => {
  // 準備・実行
  const page = await open("video-no-caption");
  // 検証
  const media = await readMedia({
    page,
    selector: "figure.mdmark-media video",
  });
  expect(media.caption).toBeNull();
  expect(media.attributes["aria-label"]).toBe("操作の動画");
});

// title を持つ音声は、再生バーとキャプションを出す（正常系（Audio））
test("test_audio", async () => {
  // 準備・実行
  const page = await open("audio");
  // 検証
  const media = await readMedia({
    page,
    selector: "figure.mdmark-media audio",
  });
  expect(media.attributes).toMatchObject({
    controls: "",
    preload: "metadata",
    "aria-label": "読み上げの見本",
  });
  expect(media.attributes["playsinline"]).toBeUndefined();
  expect(media.display).toBe("block");
  expect(media.caption).toBe("読み上げの見本（3 秒）");
  expect(media.printDisplay).toBeNull();
});

// 印刷では、再生バーを出さず、poster の画像とキャプションを出す（正常系（VideoPrint））
test("test_video_print", async () => {
  // 準備
  const page = await open("video-print");
  // 実行
  await page.emulateMedia({ media: "print" });
  // 検証
  const media = await readMedia({
    page,
    selector: "figure.mdmark-media video",
  });
  expect(media.display).toBe("none");
  expect(media.printDisplay).toBe("block");
  expect(media.captionDisplay).not.toBe("none");
  expect(media.caption).toBe("プレビューを開く操作");
  const printed = await page
    .locator(".mdmark-media-print")
    .evaluate((element) => {
      const image = element as HTMLImageElement;
      return {
        src: image.getAttribute("src"),
        poster: document.querySelector("video")?.getAttribute("poster"),
        height: image.getBoundingClientRect().height,
      };
    });
  expect(printed.src).toBe(printed.poster);
  expect(printed.height).toBeGreaterThan(0);
});

/** 再生のボタンの属性・ラベル・キャプションと、アイコンと枠線の出方 */
const readOpener = async (page: Page) => {
  return page.evaluate(() => {
    const button = document.querySelector(
      "button.mdmark-media-open",
    ) as HTMLButtonElement;
    const icon = button.querySelector("svg");
    const caption = document.querySelector(".mdmark-media-open-caption");
    const box = button.getBoundingClientRect();
    const frame = button.closest(".mdmark") ?? document.body;
    return {
      attributes: Object.fromEntries(
        [...button.attributes].map((attribute) => [
          attribute.name,
          attribute.value,
        ]),
      ),
      label:
        button.querySelector(".mdmark-media-open-label")?.textContent ?? null,
      caption: caption?.textContent ?? null,
      wrapped: button.closest(".mdmark-media-inline-figure") !== null,
      iconDisplay: icon ? getComputedStyle(icon).display : null,
      borderWidth: getComputedStyle(button).borderTopWidth,
      buttonRight: box.right,
      frameRight: frame.getBoundingClientRect().right,
      hasPlayer: document.querySelector("video, audio") !== null,
    };
  });
};

// 表のセルの中の動画は、ラベルと再生のアイコンのボタンにする（正常系（OpenButton））
test("test_open_button", async () => {
  // 準備・実行
  const page = await open("open-button");
  // 検証
  const opener = await readOpener(page);
  expect(opener.attributes).toMatchObject({
    type: "button",
    "aria-haspopup": "dialog",
    "data-media-kind": "video",
  });
  expect(opener.label).toBe("素材 1");
  expect(opener.iconDisplay).not.toBe("none");
  expect(opener.wrapped).toBe(false);
  expect(opener.hasPlayer).toBe(false);
  // Tab でフォーカスできる
  await page.keyboard.press("Tab");
  await expect(
    page.evaluate(() =>
      document.activeElement?.classList.contains("mdmark-media-open"),
    ),
  ).resolves.toBe(true);
});

// 表のセルの中の音声は、音声のアイコンのボタンにする（正常系（OpenButtonAudio））
test("test_open_button_audio", async () => {
  // 準備・実行
  const page = await open("open-button-audio");
  // 検証
  const opener = await readOpener(page);
  expect(opener.attributes["data-media-kind"]).toBe("audio");
  expect(opener.label).toBe("読み上げ");
  expect(opener.hasPlayer).toBe(false);
});

// 段落の動画は、ボタンの後ろにキャプションを置いて包む（正常系（OpenButtonCaption））
test("test_open_button_caption", async () => {
  // 準備・実行
  const page = await open("open-button-caption");
  // 検証
  const opener = await readOpener(page);
  expect(opener.wrapped).toBe(true);
  expect(opener.caption).toBe("保存までの操作");
  expect(opener.attributes["data-media-caption"]).toBe("保存までの操作");
});

// 長いラベルはボタンの中で折り返し、はみ出さない（正常系（OpenButtonLongLabel））
test("test_open_button_long_label", async () => {
  // 準備・実行
  const page = await open("open-button-long-label");
  // 検証
  const opener = await readOpener(page);
  expect(opener.buttonRight).toBeLessThanOrEqual(opener.frameRight + 1);
});

// thumbnail の動画は、poster の画像に再生のアイコンを重ねる（正常系（OpenThumbnail））
test("test_open_thumbnail", async () => {
  // 準備・実行
  const page = await open("open-thumbnail");
  // 検証
  const thumb = await page
    .locator("button.mdmark-media-thumb")
    .evaluate((button) => {
      const image = button.querySelector("img") as HTMLImageElement;
      return {
        label: button.getAttribute("aria-label"),
        alt: image.getAttribute("alt"),
        height: image.getBoundingClientRect().height,
        icon: button.querySelector(".mdmark-media-thumb-icon svg") !== null,
        text: button.querySelector(".mdmark-media-open-label"),
      };
    });
  expect(thumb.label).toBe("素材 2");
  expect(thumb.alt).toBe("");
  expect(thumb.height).toBeGreaterThan(0);
  expect(thumb.icon).toBe(true);
  expect(thumb.text).toBeNull();
});

// 印刷では、枠線と再生のアイコンを出さず、ラベルとキャプションを出す（正常系（OpenButtonPrint））
test("test_open_button_print", async () => {
  // 準備
  const page = await open("open-button-print");
  // 実行
  await page.emulateMedia({ media: "print" });
  // 検証
  const opener = await readOpener(page);
  expect(opener.iconDisplay).toBe("none");
  expect(opener.borderWidth).toBe("0px");
  expect(opener.label).toBe("操作の様子");
  expect(opener.caption).toBe("保存までの操作");
});

/** リサイズハンドルと L 字の線の出方 */
const readHandle = async (page: Page) => {
  return page.evaluate(() => {
    const handle = document.querySelector(
      "button.mdmark-media-resize",
    ) as HTMLButtonElement;
    const box = handle.getBoundingClientRect();
    const video = document.querySelector(
      "figure.mdmark-media video",
    ) as HTMLElement;
    const videoBox = video.getBoundingClientRect();
    return {
      label: handle.getAttribute("aria-label"),
      width: box.width,
      height: box.height,
      right: box.right,
      bottom: box.bottom,
      videoRight: videoBox.right,
      videoBottom: videoBox.bottom,
      handleDisplay: getComputedStyle(handle).display,
      line: getComputedStyle(handle, "::before").opacity,
      focused: document.activeElement === handle,
    };
  });
};

/** リサイズハンドルの出方（ハンドルを付け終えるまで待つ） */
const readResize = async (page: Page) => {
  await page.waitForSelector("button.mdmark-media-resize", {
    state: "attached",
  });
  return readHandle(page);
};

// 動画の右下の角の下に 24×24 の押せる範囲があり、再生バーに重ならず、L 字の線は出さない（正常系（VideoResizable））
test("test_video_resizable", async () => {
  // 準備・実行
  const page = await open("video-resizable");
  // 検証
  const resize = await readResize(page);
  expect(resize.label).toBe("「素材の確認」の大きさを変える");
  expect(resize.width).toBeGreaterThanOrEqual(24);
  expect(resize.height).toBeGreaterThanOrEqual(24);
  expect(Math.abs(resize.right - resize.videoRight)).toBeLessThanOrEqual(1);
  // 押せる範囲は動画の下に出し、再生バーと重ねない
  expect(resize.bottom - resize.height).toBeGreaterThanOrEqual(
    resize.videoBottom - 1,
  );
  expect(resize.line).toBe("0");
  // 押してもメニューを開かない
  await expect(
    page.locator("button.mdmark-media-resize").getAttribute("aria-haspopup"),
  ).resolves.toBeNull();
  await expect(
    page.locator("button.mdmark-media-resize").getAttribute("popovertarget"),
  ).resolves.toBeNull();
});

// 動画にポインターを乗せると、角のすぐ下に L 字の線を出す（正常系（VideoResizableHover））
test("test_video_resizable_hover", async () => {
  // 準備
  const page = await open("video-resizable-hover");
  await page.waitForSelector("button.mdmark-media-resize", {
    state: "attached",
  });
  // 実行
  await page.hover("figure.mdmark-media video");
  // 検証
  await expect.poll(async () => (await readResize(page)).line).not.toBe("0");
});

// ハンドルにフォーカスすると、L 字の線とフォーカスの枠線を出す（正常系（VideoResizableFocus））
test("test_video_resizable_focus", async () => {
  // 準備・実行
  const page = await open("video-resizable-focus");
  // 検証
  await expect.poll(async () => (await readResize(page)).focused).toBe(true);
  // L 字の線は opacity の transition で出るため、出るまで待つ
  await expect.poll(async () => (await readResize(page)).line).not.toBe("0");
  const outline = await page
    .locator("button.mdmark-media-resize")
    .evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(outline).not.toBe("none");
});

// 幅 160px（下限）の動画では、ハンドルが画面の中に収まる（正常系（VideoResizableNarrow））
test("test_video_resizable_narrow", async () => {
  // 準備・実行
  const page = await open("video-resizable-narrow");
  // 検証
  await expect.poll(async () => (await readResize(page)).focused).toBe(true);
  const resize = await readResize(page);
  expect(resize.right).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  expect(Math.abs(resize.right - resize.videoRight)).toBeLessThanOrEqual(1);
});

// 印刷では、ハンドルとメニューを出さず、poster の画像とキャプションを出す（正常系（VideoResizablePrint））
test("test_video_resizable_print", async () => {
  // 準備
  const page = await open("video-resizable-print");
  await page.waitForSelector("button.mdmark-media-resize", {
    state: "attached",
  });
  // 実行
  await page.emulateMedia({ media: "print" });
  // 検証
  const resize = await readResize(page);
  expect(resize.handleDisplay).toBe("none");
  const media = await readMedia({
    page,
    selector: "figure.mdmark-media video",
  });
  expect(media.printDisplay).toBe("block");
  expect(media.caption).toBe("素材の確認");
});

/** 動画の描いた大きさと画面の高さ（メタデータを読み込むまで待つ） */
const readVideoSize = async (page: Page) => {
  await page.waitForFunction(
    () =>
      (document.querySelector("figure.mdmark-media video") as HTMLVideoElement)
        .readyState >= 1,
  );
  return page.evaluate(() => {
    const video = document.querySelector(
      "figure.mdmark-media video",
    ) as HTMLVideoElement;
    const box = video.getBoundingClientRect();
    return {
      width: box.width,
      height: box.height,
      naturalWidth: video.videoWidth,
      naturalHeight: video.videoHeight,
      viewportHeight: window.innerHeight,
    };
  });
};

// 縦の動画は高さが画面の高さの 80% に収まり、幅は縦横の比で縮み、ハンドルが縮んだ動画の角に付く（正常系（VideoPortrait））
test("test_video_portrait", async () => {
  // 準備・実行
  const page = await open("video-portrait");
  // 検証
  const size = await readVideoSize(page);
  expect(Math.abs(size.height - size.viewportHeight * 0.8)).toBeLessThanOrEqual(
    1,
  );
  expect(
    Math.abs(size.width / size.height - size.naturalWidth / size.naturalHeight),
  ).toBeLessThanOrEqual(0.02);
  const resize = await readResize(page);
  expect(Math.abs(resize.right - resize.videoRight)).toBeLessThanOrEqual(1);
});

// 元の大きさが小さい動画は、引き延ばさずに元の大きさで出す（正常系（VideoSmall））
test("test_video_small", async () => {
  // 準備・実行
  const page = await open("video-small");
  // 検証（枠線の 1px ずつを除く）
  const size = await readVideoSize(page);
  expect(Math.abs(size.width - 2 - size.naturalWidth)).toBeLessThanOrEqual(1);
  expect(Math.abs(size.height - 2 - size.naturalHeight)).toBeLessThanOrEqual(1);
});
