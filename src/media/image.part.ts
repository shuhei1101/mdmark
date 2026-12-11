import { escapeHtml } from "../shared/escape.logic.ts";
import { iconSvg } from "../shared/icons.part.ts";

/** `img` の HTML を、押すと拡大するボタンで包む。`icon` が `false` のとき（GIF）は右上のアイコンを配置しない */
export const renderImageOpener = (options: {
  /** 画像の代わりの文字 */
  alt: string;
  /** 包む `img` の HTML */
  img: string;
  /** 右上に拡大のアイコンを配置するか（既定 `true`） */
  icon?: boolean;
}): string => {
  const { alt, img, icon = true } = options;
  const iconHtml = icon
    ? `<span class="mdmark-image-open-icon" aria-hidden="true">${iconSvg("maximize-2")}</span>`
    : "";
  return `<button class="mdmark-image-open" type="button" aria-label="画像を拡大: ${escapeHtml(alt)}">${img}${iconHtml}</button>`;
};

/** 画像と動画の `figure` の大きさの属性（記載した幅の印 `data-fixed-width` と、幅・高さの上限の `style`）を、先頭に空白を付けて返却する */
export const figureSizeAttributes = (options: {
  width: string | undefined;
  fixedWidth: boolean;
  maxHeight: string | undefined;
}): string => {
  const { width, fixedWidth, maxHeight } = options;
  const declarations = [
    ...(width === undefined
      ? []
      : [`--mdmark-image-width: ${escapeHtml(width)}`]),
    ...(maxHeight === undefined
      ? []
      : [
          `--mdmark-media-max-height: ${escapeHtml(maxHeight.replace(/%$/, "dvh"))}`,
        ]),
  ];
  const fixed = fixedWidth ? " data-fixed-width" : "";
  const style =
    declarations.length === 0 ? "" : ` style="${declarations.join("; ")}"`;
  return `${fixed}${style}`;
};

/** 画像の図の `figure` の属性を返却する */
const figureAttributes = (options: {
  only: "light" | "dark" | undefined;
  id: string | undefined;
  align: "left" | "center" | "right" | undefined;
  width: string | undefined;
  fixedWidth: boolean;
  maxHeight: string | undefined;
}): string => {
  const { only, id, align, width, fixedWidth, maxHeight } = options;
  const className = `mdmark-figure mdmark-image${only ? ` mdmark-only-${only}` : ""}`;
  const idAttribute = id === undefined ? "" : ` id="${escapeHtml(id)}"`;
  const alignAttribute = align === undefined ? "" : ` data-align="${align}"`;
  const size = figureSizeAttributes({ width, fixedWidth, maxHeight });
  return `class="${className}"${idAttribute}${alignAttribute}${size}`;
};

/** 画像の図のキャプションの HTML を返却する（番号もキャプションも無ければ空） */
const renderFigcaption = (options: {
  label: string | undefined;
  caption: string | undefined;
}): string => {
  const { label, caption } = options;
  const head = label === undefined ? "" : `<b>${escapeHtml(label)}</b>`;
  const text = caption === undefined ? "" : escapeHtml(caption);
  return head === "" && text === ""
    ? ""
    : `<figcaption class="mdmark-figure-caption">${head}${text}</figcaption>`;
};

/** 画像の図の HTML を返却する */
export const renderImageFigure = (options: {
  /** 画像の URL */
  src: string;
  /** 画像の代わりの文字 */
  alt: string;
  /** キャプション（画像の title） */
  caption?: string;
  /** 幅（`300px` か `40%`） */
  width?: string;
  /** `width` を `{width=…}` で記載したか（`data-fixed-width` を付ける。既定 `false`） */
  fixedWidth?: boolean;
  /** 高さの上限（画面の高さに対する `1%`〜`100%`） */
  maxHeight?: string;
  /** 配置 */
  align?: "left" | "center" | "right";
  /** 押すと拡大するか（既定 `true`） */
  lightbox?: boolean;
  /** 出す配色 */
  only?: "light" | "dark";
  /** 図の `id`（`fig-` を含む） */
  id?: string;
  /** キャプションの頭の番号（`図 2b`） */
  label?: string;
  /** 拡大のボタンで包むか（既定 `true`。`render` は `false` にし、`mount` が包む） */
  opener?: boolean;
  /** GIF か（既定 `false`） */
  gif?: boolean;
}): string => {
  const {
    src,
    alt,
    caption,
    width,
    fixedWidth = false,
    maxHeight,
    align,
    lightbox = true,
    only,
    id,
    label,
    opener = true,
    gif = false,
  } = options;
  const attributes = figureAttributes({
    only,
    id,
    align,
    width,
    fixedWidth,
    maxHeight,
  });
  const flags = `${lightbox ? "" : " data-nolightbox"}${gif ? " data-gif" : ""}`;
  const img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${flags}>`;
  const body =
    opener && lightbox ? renderImageOpener({ alt, img, icon: !gif }) : img;
  const figcaption = renderFigcaption({ label, caption });
  return `<figure ${attributes}>${body}${figcaption}</figure>`;
};
