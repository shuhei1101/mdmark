import {
  COLOR_SCHEMES,
  COLOR_THEMES,
  type PageSettings,
  SIDE_TOC_MODES,
} from "../config.ts";
import { isRecord, oneOf } from "../shared/narrow.logic.ts";
import type { MarkOptions } from "./mark-options.ts";

/** `media` の指定の `width`・`max-height` を、ページの設定に入れる */
const readMediaSettings = ({
  media,
  settings,
}: {
  media: unknown;
  settings: PageSettings;
}): void => {
  if (!isRecord(media)) {
    return;
  }
  const { width, "max-height": maxHeight } = media;
  if (typeof width === "string") {
    settings.mediaWidth = width;
  }
  if (typeof maxHeight === "string") {
    settings.mediaMaxHeight = maxHeight;
  }
};

/** page のマーカーの JSON のオブジェクト（マーカーの JSON Schema に通した後のもの）を記載した順に重ね、ページの設定にする。同じキーは後に記載した値を使用する */
export const readPageSettings = (options: MarkOptions[]): PageSettings => {
  const settings: PageSettings = {};
  for (const { scheme, theme, toc, media } of options) {
    if (oneOf(COLOR_SCHEMES)(scheme)) {
      settings.scheme = scheme;
    }
    if (oneOf(COLOR_THEMES)(theme)) {
      settings.theme = theme;
    }
    const mode = isRecord(toc) ? toc["mode"] : undefined;
    if (oneOf(SIDE_TOC_MODES)(mode)) {
      settings.toc = mode;
    }
    readMediaSettings({ media, settings });
  }
  return settings;
};
