import { ownedElements } from "../shared/own-scope.interact.ts";

// 縦横の比を入れる図（`{width=…}` を記載した画像と動画。表のセルとギャラリーの中を除く）
const RATIO_FIGURE_SELECTOR = "figure[data-fixed-width]";
// 図に入れる縦横の比（幅 ÷ 高さ）の CSS 変数
const RATIO_PROPERTY = "--mdmark-media-ratio";

/** 幅と高さから縦横の比を図に入れる（どちらかが 0 なら入れない） */
const applyRatio = ({
  figure,
  size,
}: {
  figure: HTMLElement;
  size: { width: number; height: number };
}): void => {
  if (size.width > 0 && size.height > 0) {
    figure.style.setProperty(RATIO_PROPERTY, String(size.width / size.height));
  }
};

/** 図の中の比を測る要素（画像か再生バーを持つ動画）。表のセルとギャラリーの中の図は対象にしない */
const mediaOf = (
  figure: HTMLElement,
): HTMLImageElement | HTMLVideoElement | undefined => {
  if (figure.closest("td, th, .mdmark-gallery")) {
    return undefined;
  }
  return (
    figure.querySelector<HTMLVideoElement>("video") ??
    figure.querySelector<HTMLImageElement>("img") ??
    undefined
  );
};

/** `root` の中の `data-fixed-width` の図の画像と動画の縦横の比を、読み込み次第 `--mdmark-media-ratio` に入れる。受け取りと入れた比を削除する関数を返却する */
export const attachMediaRatios = ({
  root,
}: {
  /** 描いた文書の根 */
  root: HTMLElement;
}): (() => void) => {
  const controller = new AbortController();
  const { signal } = controller;
  const figures: HTMLElement[] = [];
  for (const figure of ownedElements<HTMLElement>({
    root,
    selector: RATIO_FIGURE_SELECTOR,
  })) {
    const media = mediaOf(figure);
    if (!media) {
      continue;
    }
    figures.push(figure);
    if (media instanceof HTMLVideoElement) {
      const apply = (): void => {
        applyRatio({
          figure,
          size: {
            width: media.videoWidth,
            height: media.videoHeight,
          },
        });
      };
      if (media.readyState >= 1) {
        apply();
      } else {
        media.addEventListener("loadedmetadata", apply, { signal, once: true });
      }
      continue;
    }
    const apply = (): void => {
      applyRatio({
        figure,
        size: {
          width: media.naturalWidth,
          height: media.naturalHeight,
        },
      });
    };
    if (media.complete && media.naturalWidth > 0) {
      apply();
    } else {
      media.addEventListener("load", apply, { signal, once: true });
    }
  }
  return () => {
    controller.abort();
    for (const figure of figures) {
      figure.style.removeProperty(RATIO_PROPERTY);
    }
  };
};
