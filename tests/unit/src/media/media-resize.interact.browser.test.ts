import { afterEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";
import { memoryStorage } from "../../helpers/storage.ts";

/** 動画のリサイズハンドルの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadResize = () =>
  import("../../../../src/media/media-resize.interact.ts");

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  vi.restoreAllMocks();
});

/** 幅を保つキー */
const KEY = "mdmark-media-width:/a.html#0:clip.mp4";

/** 本文の幅 */
const MAX_WIDTH = 800;

/** 動画の図の HTML（幅は `--mdmark-image-width`、無ければ本文の幅） */
const figureHtml = (options: { label: string; src: string; style?: string }) =>
  `<figure class="mdmark-figure mdmark-media" style="margin: 0;${options.style === undefined ? "" : ` ${options.style}`}"><video src="${options.src}" controls preload="metadata" aria-label="${options.label}" style="display: block; width: var(--mdmark-image-width, 100%)"></video></figure>`;

/** 動画の縦横の大きさを 1100×720 にする */
function setVideoSize(video: HTMLVideoElement): void {
  Object.defineProperty(video, "videoWidth", { value: 1100 });
  Object.defineProperty(video, "videoHeight", { value: 720 });
}

/** 幅 800px の本文に動画の図とリサイズハンドルを配置し、操作を付ける */
async function setUp(
  storage: Storage | null,
  figureStyle?: string,
): Promise<{
  figure: HTMLElement;
  handle: HTMLButtonElement;
  restored: number | null;
}> {
  const { attachMediaResize } = await loadResize();
  const root = createRootFromHtml(
    `${figureHtml({ label: "素材の確認", src: "clip.mp4", ...(figureStyle === undefined ? {} : { style: figureStyle }) })}<button type="button" class="mdmark-media-resize">ハンドル</button>`,
  );
  root.style.width = `${MAX_WIDTH}px`;
  const figure = root.querySelector<HTMLElement>("figure");
  const video = root.querySelector<HTMLVideoElement>("video");
  const handle = root.querySelector<HTMLButtonElement>(".mdmark-media-resize");
  if (!figure || !video || !handle) {
    throw new Error("動画の図・ハンドルが無い");
  }
  setVideoSize(video);
  const result = attachMediaResize({
    figure,
    video,
    handle,
    key: KEY,
    storage,
    maxWidth: () => MAX_WIDTH,
  });
  detachers.push(result.detach);
  return { figure, handle, restored: result.restored };
}

/** ハンドルを `dx`・`dy` px だけドラッグする */
function drag(handle: HTMLElement, dx: number, dy = 0): void {
  const point = { bubbles: true, pointerId: 1, button: 0 };
  handle.dispatchEvent(
    new PointerEvent("pointerdown", { ...point, clientX: 100, clientY: 100 }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointermove", {
      ...point,
      clientX: 100 + dx,
      clientY: 100 + dy,
    }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointerup", {
      ...point,
      clientX: 100 + dx,
      clientY: 100 + dy,
    }),
  );
}

/** 図の `--mdmark-image-width` の値 */
const widthOf = (figure: HTMLElement): string =>
  figure.style.getPropertyValue("--mdmark-image-width");

// 再生バーを持つ動画だけにハンドルを配置し、削除で元に戻す（正常系）
test("test_attach_media_resizes", async () => {
  // 準備
  const { attachMediaResizes } = await loadResize();
  const root = createRootFromHtml(
    [
      figureHtml({ label: "素材の確認", src: "clip.mp4" }),
      figureHtml({ label: "", src: "clips/demo.mp4?v=1" }),
      '<figure class="mdmark-figure mdmark-media"><audio src="voice.mp3" controls aria-label="読み上げ"></audio></figure>',
      '<p><button class="mdmark-media-open" type="button" aria-haspopup="dialog" data-media-kind="video" data-media-src="save.mp4"><span class="mdmark-media-open-label">保存</span></button></p>',
    ].join(""),
  );
  // 実行
  const detach = attachMediaResizes({ root, storage: null });
  // 検証
  const handles = root.querySelectorAll<HTMLButtonElement>(
    "button.mdmark-media-resize",
  );
  expect(handles).toHaveLength(2);
  expect(root.querySelectorAll("div.mdmark-media-frame")).toHaveLength(2);
  for (const handle of handles) {
    expect(handle.hasAttribute("aria-haspopup")).toBe(false);
    expect(handle.hasAttribute("popovertarget")).toBe(false);
  }
  expect(document.querySelector("[popover]")).toBeNull();
  expect(handles[0]?.getAttribute("aria-label")).toBe(
    "「素材の確認」の大きさを変える",
  );
  expect(handles[1]?.getAttribute("aria-label")).toBe(
    "「demo.mp4」の大きさを変える",
  );
  expect(
    root.querySelector("figure:has(audio) .mdmark-media-resize"),
  ).toBeNull();
  // 実行
  detach();
  // 検証
  expect(root.querySelectorAll(".mdmark-media-frame")).toHaveLength(0);
  expect(root.querySelectorAll(".mdmark-media-resize")).toHaveLength(0);
  expect(root.querySelectorAll("figure > video")).toHaveLength(2);
});

// ドラッグと上下キーで縦横の比を保って幅を変えて保つ（正常系）
test("test_attach_media_resize", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const storage = memoryStorage();
  const { figure, handle } = await setUp(storage);
  // 実行: 200px 左へドラッグする
  drag(handle, -200);
  // 検証
  expect(widthOf(figure)).toBe("600px");
  expect(figure.hasAttribute("data-media-resized")).toBe(true);
  // 実行: ↓ を押す
  handle.focus();
  await userEvent.keyboard("{ArrowDown}");
  // 検証: 600 + 32 × 1100 ÷ 720 を丸めた値
  expect(widthOf(figure)).toBe("649px");
  expect(storage.getItem(KEY)).toBe("649");
});

// 動かさずに押しても Enter・Space でも大きさを変えず、メニューを開かない（正常系）
test("test_attach_media_resize_when_click_without_drag", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const { figure, handle } = await setUp(memoryStorage());
  // 実行: 3px だけ動かして離し、Enter・Space を押す
  drag(handle, 3);
  handle.click();
  handle.focus();
  await userEvent.keyboard("{Enter}");
  await userEvent.keyboard(" ");
  // 検証
  expect(widthOf(figure)).toBe("");
  expect(figure.hasAttribute("data-media-resized")).toBe(false);
  expect(document.querySelector("[popover]")).toBeNull();
});

// ダブルクリックで開いた直後の大きさに戻し、キーを削除する（正常系）
test("test_attach_media_resize_when_reset", async () => {
  // 準備
  const storage = memoryStorage({ [KEY]: "300" });
  const { figure, handle } = await setUp(storage, "--mdmark-image-width: 50%");
  expect(widthOf(figure)).toBe("300px");
  // 実行
  handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  // 検証
  expect(widthOf(figure)).toBe("50%");
  expect(figure.hasAttribute("data-media-resized")).toBe(false);
  expect(storage.getItem(KEY)).toBeNull();
});

// 保った幅で開き、読み込めない値は使用しない（正常系）
test("test_attach_media_resize_when_restored", async () => {
  // 実行: 保った幅が 420
  const kept = await setUp(memoryStorage({ [KEY]: "420" }));
  // 検証
  expect(kept.restored).toBe(420);
  expect(widthOf(kept.figure)).toBe("420px");
  expect(kept.figure.hasAttribute("data-media-resized")).toBe(true);
  // 準備: 前の図を片付ける
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  // 実行: 保った値が読み込めない
  const unreadable = await setUp(memoryStorage({ [KEY]: "abc" }));
  // 検証
  expect(unreadable.restored).toBeNull();
  expect(widthOf(unreadable.figure)).toBe("");
  expect(unreadable.figure.hasAttribute("data-media-resized")).toBe(false);
});

// 本文の幅が 0 の間は保った幅の適用を待ち、幅が付いてから適用する（正常系）
test("test_attach_media_resize_when_restored_before_layout", async () => {
  // 準備
  const { attachMediaResize } = await loadResize();
  /** 幅 0 の親に動画の図とハンドルを配置し、`maxWidth` が親の幅を返却する操作を付ける */
  const attachHidden = () => {
    const root = createRootFromHtml(
      `${figureHtml({ label: "素材の確認", src: "clip.mp4" })}<button type="button" class="mdmark-media-resize">ハンドル</button>`,
    );
    root.style.width = "0px";
    const figure = root.querySelector<HTMLElement>("figure");
    const video = root.querySelector<HTMLVideoElement>("video");
    const handle = root.querySelector<HTMLButtonElement>(
      ".mdmark-media-resize",
    );
    if (!figure || !video || !handle) {
      throw new Error("動画の図・ハンドルが無い");
    }
    setVideoSize(video);
    let maxWidth = 0;
    const result = attachMediaResize({
      figure,
      video,
      handle,
      key: KEY,
      storage: memoryStorage({ [KEY]: "420" }),
      maxWidth: () => maxWidth,
    });
    /** 親の幅を 800px にし、`maxWidth` を 800 にする */
    const layout = () => {
      maxWidth = MAX_WIDTH;
      root.style.width = `${MAX_WIDTH}px`;
    };
    return { figure, layout, detach: result.detach };
  };
  // 実行: 幅 0 の間に付ける
  const waiting = attachHidden();
  detachers.push(waiting.detach);
  // 検証
  expect(widthOf(waiting.figure)).not.toBe("0px");
  expect(waiting.figure.hasAttribute("data-media-resized")).toBe(false);
  // 実行: 親の幅を付ける
  waiting.layout();
  // 検証
  await expect.poll(() => widthOf(waiting.figure)).toBe("420px");
  expect(waiting.figure.hasAttribute("data-media-resized")).toBe(true);
  // 実行: 付けてすぐ detach し、その後に親の幅を付ける
  const detached = attachHidden();
  detached.detach();
  detached.layout();
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)),
  );
  // 検証
  expect(widthOf(detached.figure)).toBe("");
  expect(detached.figure.hasAttribute("data-media-resized")).toBe(false);
});

// 下限と本文の幅に収める（正常系）
test("test_clamp_media_width", async () => {
  // 準備
  const { clampMediaWidth } = await loadResize();
  // 実行・検証
  expect(clampMediaWidth({ width: 100, maxWidth: 800 })).toBe(160);
  expect(clampMediaWidth({ width: 900.4, maxWidth: 800 })).toBe(800);
  expect(clampMediaWidth({ width: 412.6, maxWidth: 800 })).toBe(413);
  expect(clampMediaWidth({ width: 200, maxWidth: 120 })).toBe(120);
});

// ページ・順・src でキーを作る（正常系）
test("test_media_width_key", async () => {
  // 準備
  const { mediaWidthKey } = await loadResize();
  // 実行
  const key = mediaWidthKey({
    pathname: "/docs/a.html",
    index: 1,
    src: "clip.mp4",
  });
  // 検証
  expect(key).toBe("mdmark-media-width:/docs/a.html#1:clip.mp4");
});
