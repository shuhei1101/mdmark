import { afterEach, expect, test } from "vitest";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";

/** 縦横の比を付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadRatio = () => import("../../../../src/media/media-ratio.interact.ts");

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
});

/** 幅 `width`・高さ `height` の SVG の画像の URL */
const svgUrl = ({ width, height }: { width: number; height: number }): string =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}"></svg>`)}`;

/** 図の `--mdmark-media-ratio` の値 */
const ratioOf = (figure: Element | null | undefined): string =>
  figure instanceof HTMLElement
    ? figure.style.getPropertyValue("--mdmark-media-ratio")
    : "";

/** 画像を読み込み終えるまで待つ */
const loaded = (image: HTMLImageElement): Promise<void> =>
  image.complete && image.naturalWidth > 0
    ? Promise.resolve()
    : new Promise((resolve) => {
        image.addEventListener(
          "load",
          () => {
            resolve();
          },
          { once: true },
        );
      });

// 読み込んだ画像と動画の縦横の比を図に入れる（正常系）
test("test_attach_media_ratios", async () => {
  // 準備
  const { attachMediaRatios } = await loadRatio();
  const root = createRootFromHtml(
    [
      `<figure class="mdmark-figure mdmark-image" data-fixed-width style="--mdmark-image-width: 400px"><img src="${svgUrl({ width: 200, height: 120 })}" alt="a"></figure>`,
      '<figure class="mdmark-figure mdmark-media" data-fixed-width style="--mdmark-image-width: 100%"><video src="portrait.mp4" controls aria-label="b"></video></figure>',
      `<figure class="mdmark-figure mdmark-image"><img src="${svgUrl({ width: 200, height: 120 })}" alt="c"></figure>`,
    ].join(""),
  );
  await Promise.all([...root.querySelectorAll("img")].map(loaded));
  const video = root.querySelector("video") as HTMLVideoElement;
  Object.defineProperty(video, "readyState", { value: 0 });
  Object.defineProperty(video, "videoWidth", { value: 720 });
  Object.defineProperty(video, "videoHeight", { value: 1280 });
  // 実行
  detachers.push(attachMediaRatios({ root }));
  video.dispatchEvent(new Event("loadedmetadata"));
  // 検証
  const figures = root.querySelectorAll("figure");
  expect(Number(ratioOf(figures[0]))).toBeCloseTo(200 / 120);
  expect(ratioOf(figures[1])).toBe("0.5625");
  expect(ratioOf(figures[2])).toBe("");
});

// 削除で比と受け取りを戻す（正常系）
test("test_attach_media_ratios_when_detached", async () => {
  // 準備
  const { attachMediaRatios } = await loadRatio();
  const pending = createRootFromHtml(
    '<figure class="mdmark-figure mdmark-image" data-fixed-width style="--mdmark-image-width: 400px"><img alt="a"></figure>',
  );
  const image = pending.querySelector("img") as HTMLImageElement;
  const done = createRootFromHtml(
    `<figure class="mdmark-figure mdmark-image" data-fixed-width style="--mdmark-image-width: 400px"><img src="${svgUrl({ width: 200, height: 120 })}" alt="b"></figure>`,
  );
  await loaded(done.querySelector("img") as HTMLImageElement);
  // 実行: 読み込む前に削除してから読み込ませる
  attachMediaRatios({ root: pending })();
  image.src = svgUrl({ width: 300, height: 100 });
  await loaded(image);
  // 実行: 読み込み済みの画像の図で削除する
  attachMediaRatios({ root: done })();
  // 検証
  expect(ratioOf(pending.querySelector("figure"))).toBe("");
  expect(ratioOf(done.querySelector("figure"))).toBe("");
});
