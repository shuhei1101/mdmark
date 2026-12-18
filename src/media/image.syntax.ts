import type { StateCore, Token } from "markdown-it";
import { DEFAULT_MEDIA_MAX_HEIGHT } from "../config.ts";
import type { WarningItem } from "../extensions.ts";
import { defined, isRecord, oneOf } from "../shared/narrow.logic.ts";
import { markOwn } from "../shared/own.logic.ts";
import { warningBlock } from "../shared/syntax-warning.syntax.ts";
import { envOf, featureOn, ownBlock } from "../shared/tokens.syntax.ts";
import { codes } from "../table/table.syntax.ts";
import { renderImageFigure } from "./image.part.ts";
import { renderMedia, renderMediaOpener } from "./media.part.ts";

/** 画像の `src` の拡張子で見分けた種類 */
export type MediaKind = "image" | "gif" | "video" | "audio";

/** 動画と音声の拡張子（小文字） */
export const MEDIA_EXTENSIONS: Readonly<
  Record<"video" | "audio", readonly string[]>
> = {
  video: ["mp4", "m4v", "webm", "mov", "ogv"],
  audio: ["mp3", "m4a", "aac", "ogg", "oga", "opus", "wav", "flac"],
};

/** `{…}` に記載できる属性の名前。`autoplay` から `modal` は動画・音声だけ、`thumbnail` は動画だけ */
export const IMAGE_ATTRIBUTE_NAMES = [
  "width",
  "max-height",
  "align",
  "nolightbox",
  "autoplay",
  "muted",
  "loop",
  "poster",
  "modal",
  "thumbnail",
] as const;

/** 動画・音声だけに記載できる属性 */
const MEDIA_ONLY_ATTRIBUTES = [
  "autoplay",
  "muted",
  "loop",
  "poster",
  "modal",
  "thumbnail",
];

/** `align=` に記載できる配置 */
const ALIGNS = ["left", "center", "right"] as const;

/** 幅の % の上限 */
const MAX_WIDTH_PERCENT = 100;

/** テーマごとの画像のフラグメント */
const ONLY_PATTERN = /#only-(dark|light)$/;

/** 画像の直後の `{…}` */
const ATTRIBUTE_PATTERN = /^\{([^{}]*)\}/;

/** 画像の属性 */
export type ImageAttributes = {
  /** `src` の拡張子で見分けた種類 */
  kind: MediaKind;
  /** `300px` か `40%` の構造の幅 */
  width?: string | undefined;
  /** `1`〜`100` の `{整数}%` の高さの上限。表のセルの中の画像・音声・再生のボタンには入れない */
  maxHeight?: string | undefined;
  /** 配置。文の中の画像には入れない */
  align?: (typeof ALIGNS)[number] | undefined;
  /** `nolightbox` を記載したら `false` */
  lightbox: boolean;
  /** 動画・音声だけ */
  autoplay: boolean;
  /** 動画・音声だけ。`autoplay` が `true` なら `true` */
  muted: boolean;
  /** 動画・音声だけ */
  loop: boolean;
  /** 動画だけ。記載したパス */
  poster?: string | undefined;
  /** 読み込めなかった属性 */
  items: WarningItem[];
  /** 動画・音声だけ。`modal` を記載したら `true` */
  modal: boolean;
  /** `poster` を持つ動画だけ。`thumbnail` を記載したら `true` */
  thumbnail: boolean;
  /** 再生のボタンにするか */
  opener: boolean;
};

/** `src` からクエリとフラグメントを除いた拡張子で、画像の種類を見分ける */
export const mediaKindOf = (src: string): MediaKind => {
  const path = src.split(/[?#]/)[0] ?? "";
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const extension = dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
  if (MEDIA_EXTENSIONS.video.includes(extension)) {
    return "video";
  }
  if (MEDIA_EXTENSIONS.audio.includes(extension)) {
    return "audio";
  }
  return extension === "gif" ? "gif" : "image";
};

/** `width=` の値を `300px` か `40%` の構造にする。読み込めなければ `undefined` */
const readWidth = (value: string): string | undefined => {
  const pixels = /^(\d+)(?:px)?$/.exec(value);
  if (pixels && Number(pixels[1]) >= 1) {
    return `${String(Number(pixels[1]))}px`;
  }
  const percent = /^(\d+)%$/.exec(value);
  const amount = Number(percent?.[1]);
  if (percent && amount >= 1 && amount <= MAX_WIDTH_PERCENT) {
    return `${String(amount)}%`;
  }
  return undefined;
};

/** 属性 1 つ（記載した文字・名前・`=` の後ろの値と、画像の種類・文の中の画像か） */
type AttributePart = {
  part: string;
  name: string;
  value: string | undefined;
  kind: MediaKind;
  inline: boolean;
  /** 再生のボタンにする動画・音声か（`width`・`align`・`max-height` を読み込めない） */
  opener: boolean;
  /** 表のセルの中の画像か（`max-height` を読み込めない） */
  cell: boolean;
};

/** 読み込めない属性 */
type Unreadable = WarningItem;

/** 使用できない属性 */
const unusable = (attribute: AttributePart): Unreadable => ({
  label: attribute.part,
  message: "使用できない属性です。",
});

/** 再生のボタンにした動画・音声に記載できない属性 */
const openerOnly = (attribute: AttributePart): Unreadable => ({
  label: attribute.part,
  message: "再生のボタンにした動画・音声には記載できない属性です。",
});

/** `width=` を幅にする */
const readWidthAttribute = ({
  attributes,
  attribute,
}: {
  attributes: ImageAttributes;
  attribute: AttributePart;
}): Unreadable | undefined => {
  if (attribute.value === undefined) {
    return unusable(attribute);
  }
  if (attribute.opener) {
    return openerOnly(attribute);
  }
  const width = readWidth(attribute.value);
  if (width === undefined) {
    return {
      label: attribute.part,
      message: `幅は \`300\`・\`300px\` の px か、\`1%\`〜\`${String(MAX_WIDTH_PERCENT)}%\` で記載してください。`,
    };
  }
  attributes.width = width;
  return undefined;
};

/** `max-height=` を高さの上限にする（音声・表のセルの中の画像・再生のボタンには記載できない） */
const readMaxHeightAttribute = ({
  attributes,
  attribute,
}: {
  attributes: ImageAttributes;
  attribute: AttributePart;
}): Unreadable | undefined => {
  if (attribute.value === undefined) {
    return unusable(attribute);
  }
  if (attribute.opener) {
    return openerOnly(attribute);
  }
  if (attribute.kind === "audio") {
    return { label: attribute.part, message: "音声には記載できない属性です。" };
  }
  if (attribute.cell) {
    return {
      label: attribute.part,
      message: "表のセルの中の画像には記載できない属性です。",
    };
  }
  const percent = /^(\d+)%$/.exec(attribute.value);
  const amount = Number(percent?.[1]);
  if (!percent || amount < 1 || amount > MAX_WIDTH_PERCENT) {
    return {
      label: attribute.part,
      message: `高さの上限は画面の高さに対する \`1%\`〜\`${String(MAX_WIDTH_PERCENT)}%\` で記載してください。`,
    };
  }
  attributes.maxHeight = `${String(amount)}%`;
  return undefined;
};

/** `align=` を配置にする（文の中の画像には記載できない） */
const readAlignAttribute = ({
  attributes,
  attribute,
}: {
  attributes: ImageAttributes;
  attribute: AttributePart;
}): Unreadable | undefined => {
  const { name, value, inline, part } = attribute;
  if (attribute.opener) {
    return openerOnly(attribute);
  }
  if (inline) {
    return {
      label: name,
      message:
        "文の中の画像には記載できない属性です。画像だけの段落にしてください。",
    };
  }
  if (!oneOf(ALIGNS)(value)) {
    return {
      label: part,
      message: `配置は ${codes(ALIGNS)} で記載してください。`,
    };
  }
  attributes.align = value;
  return undefined;
};

/** 値を持たない属性（`autoplay`・`muted`・`loop`）を当てる */
const readFlagAttribute = ({
  attributes,
  attribute,
}: {
  attributes: ImageAttributes;
  attribute: AttributePart;
}): Unreadable | undefined => {
  const { part } = attribute;
  if (part !== "autoplay" && part !== "muted" && part !== "loop") {
    return unusable(attribute);
  }
  attributes[part] = true;
  return undefined;
};

/** 属性の名前ごとの読み方。読み込めなければ読み込めない属性を返却する */
const ATTRIBUTE_READERS: Readonly<
  Record<
    string,
    (args: {
      attributes: ImageAttributes;
      attribute: AttributePart;
    }) => Unreadable | undefined
  >
> = {
  width: readWidthAttribute,
  "max-height": readMaxHeightAttribute,
  align: readAlignAttribute,
  nolightbox: ({ attributes, attribute }) => {
    if (attribute.part !== "nolightbox") {
      return unusable(attribute);
    }
    attributes.lightbox = false;
    return undefined;
  },
  autoplay: readFlagAttribute,
  muted: readFlagAttribute,
  loop: readFlagAttribute,
  modal: ({ attributes, attribute }) => {
    if (attribute.part !== "modal") {
      return unusable(attribute);
    }
    attributes.modal = true;
    return undefined;
  },
  thumbnail: ({ attributes, attribute }) => {
    if (attribute.part === "thumbnail" && attribute.kind === "video") {
      attributes.thumbnail = true;
      return undefined;
    }
    return {
      label: attribute.part,
      message: "`poster` を記載した動画にだけ記載できる属性です。",
    };
  },
  poster: ({ attributes, attribute }) => {
    if (attribute.kind === "video" && attribute.value) {
      attributes.poster = attribute.value;
      return undefined;
    }
    return {
      label: attribute.part,
      message: "動画にだけ、`poster=パス` の構造で記載できる属性です。",
    };
  },
};

/** 属性 1 つを読み込む。読み込めなければ読み込めない属性を返却する */
const readAttribute = ({
  attributes,
  attribute,
}: {
  attributes: ImageAttributes;
  attribute: AttributePart;
}): Unreadable | undefined => {
  const { kind, name, part } = attribute;
  const media = kind === "video" || kind === "audio";
  if (MEDIA_ONLY_ATTRIBUTES.includes(name) && !media) {
    return { label: part, message: "動画と音声にだけ記載できる属性です。" };
  }
  const read = Object.hasOwn(ATTRIBUTE_READERS, name)
    ? ATTRIBUTE_READERS[name]
    : undefined;
  return read ? read({ attributes, attribute }) : unusable(attribute);
};

/** 記載した属性の並びで、再生のボタンにするか（引数 `opener` か、読み込める `modal`・`thumbnail` を持つ） */
const opensOf = ({
  parts,
  media,
}: {
  parts: string[];
  media: { kind: MediaKind; opener: boolean };
}): boolean => {
  const { kind, opener } = media;
  if (kind !== "video" && kind !== "audio") {
    return false;
  }
  const poster = parts.some((part) => /^poster=.+/.test(part));
  return (
    opener ||
    parts.includes("modal") ||
    (kind === "video" && poster && parts.includes("thumbnail"))
  );
};

/** `{` と `}` の中の文字を空白で区切って画像の属性を読み込む。読み込めない属性は当てずに `items` に入れる */
export const readImageAttributes = ({
  text,
  kind,
  position,
}: {
  text: string;
  kind: MediaKind;
  position: { inline: boolean; opener?: boolean; cell?: boolean };
}): ImageAttributes => {
  const { inline, opener = false, cell = false } = position;
  const attributes: ImageAttributes = {
    kind,
    lightbox: true,
    autoplay: false,
    muted: false,
    loop: false,
    items: [],
    modal: false,
    thumbnail: false,
    opener: false,
  };
  const parts = text.split(/\s+/).filter((item) => item !== "");
  attributes.opener = opensOf({ parts, media: { kind, opener } });
  for (const part of parts) {
    const equals = part.indexOf("=");
    const unreadable = readAttribute({
      attributes,
      attribute: {
        part,
        name: equals < 0 ? part : part.slice(0, equals),
        value: equals < 0 ? undefined : part.slice(equals + 1),
        kind,
        inline,
        opener: attributes.opener,
        cell,
      },
    });
    if (unreadable) {
      attributes.items.push(unreadable);
    }
  }
  // poster が無い動画の thumbnail は、読み込んだ後に読み込めない属性にする
  if (attributes.thumbnail && attributes.poster === undefined) {
    attributes.thumbnail = false;
    attributes.items.push({
      label: "thumbnail",
      message: "`poster` を記載した動画にだけ記載できる属性です。",
    });
  }
  // 音の出る自動再生はブラウザが止めるため、ミュートにして始める
  if (attributes.autoplay) {
    attributes.muted = true;
  }
  return attributes;
};

/** `readImages` が `meta.mdmarkImage` に配置した属性か */
const isImageAttributes = (value: unknown): value is ImageAttributes =>
  isRecord(value) &&
  typeof value["kind"] === "string" &&
  typeof value["lightbox"] === "boolean";

/** 画像のトークンの属性。`readImages` が `meta.mdmarkImage` に配置する */
export const imageAttributesOf = (
  token: Token,
): ImageAttributes | undefined => {
  const attributes = token.meta?.["mdmarkImage"];
  return isImageAttributes(attributes) ? attributes : undefined;
};

/** 段落の行内の子のうち、前後の空白の `text` を除いて画像 1 つだけなら、その画像を返却する */
export const soleImageOf = (inline: Token | undefined): Token | undefined => {
  const rest = (inline?.children ?? []).filter(
    (child) => !(child.type === "text" && child.content.trim() === ""),
  );
  const [only] = rest;
  return rest.length === 1 && only?.type === "image" ? only : undefined;
};

/** 動画と音声を、`media` がオンのときだけ見分ける */
const kindOf = ({
  state,
  src,
}: {
  state: StateCore;
  src: string;
}): MediaKind => {
  const kind = mediaKindOf(src);
  const media = kind === "video" || kind === "audio";
  return media && !featureOn({ state, name: "media" }) ? "image" : kind;
};

/** 記載の警告の本文に並べる、記載できる属性の一覧 */
const ATTRIBUTE_LIST = codes(IMAGE_ATTRIBUTE_NAMES);

/** 画像の直後の文字の頭の `{…}` を削除し、`{` と `}` の中の文字を返却する（無ければ空） */
const takeAttributeText = (next: Token | undefined): string => {
  if (next?.type !== "text") {
    return "";
  }
  const found = ATTRIBUTE_PATTERN.exec(next.content);
  if (!found) {
    return "";
  }
  next.content = next.content.slice(found[0].length);
  return found[1] ?? "";
};

/** 段落の画像 1 つの種類と、`images` がオンなら直後の `{…}` の属性を読み込んで `meta.mdmarkImage` に配置し、`{…}` を削除する。読み込めない属性を返却する */
const readImage = ({
  state,
  image,
}: {
  state: StateCore;
  image: {
    children: Token[];
    position: number;
    sole: Token | undefined;
    images: boolean;
    cell: boolean;
  };
}): WarningItem[] => {
  const { children, position, sole, images, cell } = image;
  const child: Token = defined(children[position]);
  const kind = kindOf({ state, src: String(child.attrGet("src") ?? "") });
  const inline =
    child !== sole && !isSoleWithAttributes({ children, position });
  const text = images ? takeAttributeText(children[position + 1]) : "";
  const media = kind === "video" || kind === "audio";
  const attributes = readImageAttributes({
    text,
    kind,
    position: {
      inline,
      opener: cell && media,
      cell: cell && !media,
    },
  });
  child.meta = { ...(child.meta ?? {}), mdmarkImage: attributes };
  markImageToken({
    state,
    image: {
      child,
      kind,
      width: inline ? attributes.width : undefined,
    },
  });
  return attributes.items;
};

/** GIF の印と、文の中の画像の幅を画像のトークンに付ける */
const markImageToken = ({
  state,
  image,
}: {
  state: StateCore;
  image: { child: Token; kind: string; width: string | undefined };
}): void => {
  const { child, kind, width } = image;
  if (kind === "gif") {
    child.attrSet("data-gif", "");
  }
  if (width !== undefined) {
    child.attrSet("style", `--mdmark-image-width: ${width}`);
    child.attrSet("data-mdmark-own", envOf(state).nonce);
  }
};

/** 画像ごとに種類と、`images` がオンなら直後の `{…}` の属性を読み込んで `meta.mdmarkImage` に配置し、`{…}` を削除する。読み込めない属性は段落の前に 1 つの警告を配置する */
export const readImages = (state: StateCore): void => {
  const images = featureOn({ state, name: "images" });
  const warnings: Array<{ index: number; items: WarningItem[] }> = [];
  let cell = false;
  for (const [index, token] of state.tokens.entries()) {
    cell = cellStateOf({ token, current: cell });
    const children = token.children;
    if (token.type !== "inline" || !children) {
      continue;
    }
    const sole = soleImageOf(token);
    const items = children.flatMap((...[child, position]) =>
      child.type === "image"
        ? readImage({
            state,
            image: { children, position, sole, images, cell },
          })
        : [],
    );
    // 属性を削除して空になった文字は、画像だけの段落を見分けられるよう取り除く
    token.children = children.filter(
      (child) => !(child.type === "text" && child.content === ""),
    );
    if (items.length) {
      warnings.push({ index, items });
    }
  }
  for (const { index, items } of warnings.reverse()) {
    state.tokens.splice(
      blockStartOf({ tokens: state.tokens, index }),
      0,
      warningBlock({
        state,
        warning: {
          message: `画像の読み込めない属性を当てずに描いています。記載できる属性は ${ATTRIBUTE_LIST} です。`,
          items,
        },
      }),
    );
  }
};

/** トークンを順に見たときに、表のセル（`th`・`td`）の中にいるか */
const cellStateOf = ({
  token,
  current,
}: {
  token: Token;
  current: boolean;
}): boolean => {
  if (token.type === "th_open" || token.type === "td_open") {
    return true;
  }
  if (token.type === "th_close" || token.type === "td_close") {
    return false;
  }
  return current;
};

/** `position` の画像が、直後の `{…}` を除けば段落の唯一の中身か */
const isSoleWithAttributes = ({
  children,
  position,
}: {
  children: Token[];
  position: number;
}): boolean => {
  return children.every((...[child, at]) => {
    if (at === position) {
      return true;
    }
    if (child.type !== "text") {
      return false;
    }
    const content =
      at === position + 1
        ? child.content.replace(ATTRIBUTE_PATTERN, "")
        : child.content;
    return content.trim() === "";
  });
};

/** `index` のトークンを含む、入れ子の深さ 0 のブロックの開きの位置を返却する */
export const blockStartOf = ({
  tokens,
  index,
}: {
  tokens: Token[];
  index: number;
}): number => {
  let at = index;
  while (at > 0 && (tokens[at]?.level ?? 0) > 0) {
    at -= 1;
  }
  return at;
};

/** 画像のトークンの代わりの文字 */
export const altOf = (image: Token): string => {
  const children = image.children ?? [];
  return children.length
    ? children.map((child) => child.content).join("")
    : image.content;
};

/** テーマごとの画像のフラグメントから出す配色を返却する */
export const onlyOf = (src: string): "dark" | "light" | undefined => {
  const only = ONLY_PATTERN.exec(src)?.[1];
  return only === "dark" || only === "light" ? only : undefined;
};

/** 画像の title をキャプションにする（無ければ指定しない） */
const captionOf = (image: Token): { caption?: string } => {
  const title = String(image.attrGet("title") ?? "");
  return title ? { caption: title } : {};
};

/** 画像の図に渡す、属性の幅・配置・押すと拡大するか */
const figureAttributesOf = (
  attributes: ImageAttributes | undefined,
): {
  width?: string;
  align?: "left" | "center" | "right";
  lightbox: boolean;
} => ({
  ...(attributes?.width === undefined ? {} : { width: attributes.width }),
  ...(attributes?.align === undefined ? {} : { align: attributes.align }),
  lightbox: attributes?.lightbox ?? true,
});

/** 本文の動画と画像に渡す、記載した幅の印と高さの上限（属性、無ければページの設定、無ければ設定の `media.max-height`） */
const bodySizeOf = ({
  state,
  attributes,
}: {
  state: StateCore;
  attributes: ImageAttributes | undefined;
}): { fixedWidth?: boolean; maxHeight?: string } => {
  const env = envOf(state);
  const maxHeight =
    attributes?.maxHeight ?? env.page?.mediaMaxHeight ?? env.mediaMaxHeight;
  return {
    ...(attributes?.width === undefined ? {} : { fixedWidth: true }),
    ...(maxHeight === undefined || maxHeight === DEFAULT_MEDIA_MAX_HEIGHT
      ? {}
      : { maxHeight }),
  };
};

/** 画像のトークンから部品『画像の図』の HTML を作る（`opener: false`）。本文の画像は `state` を指定して高さの上限と記載した幅の印を付ける（ギャラリーの画像には指定しない） */
export const imageFigureHtml = ({
  image,
  extra = {},
  state,
}: {
  image: Token;
  extra?: { id?: string; label?: string };
  state?: StateCore;
}): string => {
  const src = String(image.attrGet("src") ?? "");
  const attributes = imageAttributesOf(image);
  const only = onlyOf(src);
  return renderImageFigure({
    src,
    alt: altOf(image),
    ...captionOf(image),
    ...figureAttributesOf(attributes),
    ...(state === undefined ? {} : bodySizeOf({ state, attributes })),
    ...(only === undefined ? {} : { only }),
    ...extra,
    opener: false,
    gif: attributes?.kind === "gif",
  });
};

/** 動画と音声に渡す、属性の幅・再生前の画像・再生のしかた */
const mediaAttributesOf = (
  attributes: ImageAttributes | undefined,
): {
  width?: string;
  poster?: string;
  autoplay: boolean;
  muted: boolean;
  loop: boolean;
} => ({
  ...(attributes?.width === undefined ? {} : { width: attributes.width }),
  ...(attributes?.poster === undefined ? {} : { poster: attributes.poster }),
  ...playbackOf(attributes),
});

/** 動画と音声の再生のしかた（属性が無ければどれも `false`） */
const playbackOf = (
  attributes: ImageAttributes | undefined,
): { autoplay: boolean; muted: boolean; loop: boolean } => ({
  autoplay: attributes?.autoplay ?? false,
  muted: attributes?.muted ?? false,
  loop: attributes?.loop ?? false,
});

/** 動画か音声の画像のトークンから部品『動画と音声』の HTML を作る。`width` の属性の無い動画は、ページの設定か設定の動画の既定の幅にする */
const mediaHtml = ({
  state,
  image,
  kind,
}: {
  state: StateCore;
  image: Token;
  kind: "video" | "audio";
}): string => {
  const own = imageAttributesOf(image);
  const attributes = mediaAttributesOf(own);
  const env = envOf(state);
  const defaultWidth =
    kind === "video" && attributes.width === undefined
      ? (env.page?.mediaWidth ?? env.mediaWidth)
      : undefined;
  return renderMedia({
    kind,
    src: String(image.attrGet("src") ?? ""),
    alt: altOf(image),
    ...captionOf(image),
    ...attributes,
    ...(defaultWidth === undefined || defaultWidth === "100%"
      ? {}
      : { width: defaultWidth }),
    ...(kind === "video" ? bodySizeOf({ state, attributes: own }) : {}),
  });
};

/** 再生のボタンにする動画か音声の画像のトークンから、部品『動画と音声』の再生のボタンの HTML を作る */
const mediaOpenerHtml = ({
  image,
  options,
}: {
  image: Token;
  options: { kind: "video" | "audio"; inline: boolean };
}): string => {
  const attributes = imageAttributesOf(image);
  const thumbnail =
    attributes?.thumbnail === true && attributes.poster !== undefined;
  return renderMediaOpener({
    kind: options.kind,
    src: String(image.attrGet("src") ?? ""),
    alt: altOf(image),
    ...captionOf(image),
    ...(attributes?.poster === undefined ? {} : { poster: attributes.poster }),
    ...playbackOf(attributes),
    opener: thumbnail ? "thumbnail" : "button",
    inline: options.inline,
  });
};

/** 再生のボタンにする動画・音声か */
const opensModal = (image: Token): boolean => {
  return imageAttributesOf(image)?.opener === true;
};

/** 画像の種類が動画か音声なら、その種類を返却する */
const mediaKindOfToken = (image: Token): "video" | "audio" | undefined => {
  const kind = imageAttributesOf(image)?.kind;
  return kind === "video" || kind === "audio" ? kind : undefined;
};

/** 図にするかを決める機能のオン・オフ */
type FigureFeatures = { images: boolean; media: boolean };

/** 画像 1 つだけの段落を、動画・音声か画像の図にする（図にしなければ `undefined`） */
const soleFigure = ({
  state,
  paragraph,
}: {
  state: StateCore;
  paragraph: { token: Token; inline: Token; features: FigureFeatures };
}): Token | undefined => {
  const { token, inline, features } = paragraph;
  const sole = soleImageOf(inline);
  if (!sole) {
    return undefined;
  }
  const soleMedia = mediaKindOfToken(sole);
  if (soleMedia) {
    if (!features.media) {
      return undefined;
    }
    const html = opensModal(sole)
      ? mediaOpenerHtml({
          image: sole,
          options: { kind: soleMedia, inline: false },
        })
      : mediaHtml({ state, image: sole, kind: soleMedia });
    return ownBlock({ state, html, source: token });
  }
  return features.images
    ? ownBlock({
        state,
        html: imageFigureHtml({ image: sole, extra: {}, state }),
        source: token,
      })
    : undefined;
};

/** 文の中の動画と音声は段落から除外し、段落の後ろに配置する図を返却する。テーマごとの画像には配色の class を付ける */
const splitInlineMedia = ({
  state,
  paragraph,
}: {
  state: StateCore;
  paragraph: { token: Token; inline: Token; features: FigureFeatures };
}): Token[] => {
  const { token, inline, features } = paragraph;
  const after: Token[] = [];
  let linkDepth = 0;
  const children: Token[] = [];
  for (const child of inline.children ?? []) {
    linkDepth +=
      child.type === "link_open" ? 1 : child.type === "link_close" ? -1 : 0;
    const kind = child.type === "image" ? mediaKindOfToken(child) : undefined;
    if (kind && features.media && linkDepth === 0) {
      if (opensModal(child)) {
        children.push(openerInline({ state, image: child, kind }));
      } else {
        after.push(
          ownBlock({
            state,
            html: mediaHtml({ state, image: child, kind }),
            source: token,
          }),
        );
      }
      continue;
    }
    markOnlyImage({ state, image: { child, images: features.images } });
    children.push(child);
  }
  inline.children = children;
  return after;
};

/** 画像のトークンを、記載した場所の再生のボタンの `html_inline` にする */
const openerInline = ({
  state,
  image,
  kind,
}: {
  state: StateCore;
  image: Token;
  kind: "video" | "audio";
}): Token => {
  const token = new state.Token("html_inline", "", 0);
  token.content = markOwn({
    html: mediaOpenerHtml({ image, options: { kind, inline: true } }),
    nonce: envOf(state).nonce,
  });
  return token;
};

/** `media` がオンで、表のセルの中の `inline` なら、その中の動画・音声を再生のボタンにする */
const buildCellOpenersIn = ({
  state,
  options,
}: {
  state: StateCore;
  options: { token: Token; cell: boolean; media: boolean };
}): void => {
  const { token, cell, media } = options;
  if (cell && media && token.type === "inline") {
    buildCellOpeners({ state, inline: token });
  }
};

/** 表のセルの中の動画・音声を、記載した場所の再生のボタンにする */
const buildCellOpeners = ({
  state,
  inline,
}: {
  state: StateCore;
  inline: Token;
}): void => {
  let linkDepth = 0;
  inline.children = (inline.children ?? []).map((child) => {
    linkDepth +=
      child.type === "link_open" ? 1 : child.type === "link_close" ? -1 : 0;
    const kind = child.type === "image" ? mediaKindOfToken(child) : undefined;
    return kind && linkDepth === 0 && opensModal(child)
      ? openerInline({ state, image: child, kind })
      : child;
  });
};

/** テーマごとの画像に、出す配色の class を付ける */
const markOnlyImage = ({
  state,
  image,
}: {
  state: StateCore;
  image: { child: Token; images: boolean };
}): void => {
  const { child, images } = image;
  if (child.type !== "image" || !images) {
    return;
  }
  const only = onlyOf(String(child.attrGet("src") ?? ""));
  if (only) {
    child.attrJoin("class", `mdmark-only-${only}`);
    child.attrSet("data-mdmark-own", envOf(state).nonce);
  }
};

/** `images` がオンなら画像 1 つだけの段落を画像の図にし、`media` がオンなら動画と音声を再生バー付きの図にする（文の中のものは段落の後ろに配置する） */
export const buildImageFigures = (state: StateCore): void => {
  const features = {
    images: featureOn({ state, name: "images" }),
    media: featureOn({ state, name: "media" }),
  };
  if (!features.images && !features.media) {
    return;
  }
  const tokens = state.tokens;
  const out: Token[] = [];
  let cell = false;
  for (let index = 0; index < tokens.length; index++) {
    const token: Token = defined(tokens[index]);
    cell = cellStateOf({ token, current: cell });
    const inline = tokens[index + 1];
    const close = tokens[index + 2];
    buildCellOpenersIn({
      state,
      options: { token, cell, media: features.media },
    });
    if (token.type !== "paragraph_open" || inline?.type !== "inline") {
      out.push(token);
      continue;
    }
    const paragraph = { token, inline, features };
    const figure = soleFigure({ state, paragraph });
    if (figure) {
      out.push(figure);
    } else {
      const after = splitInlineMedia({ state, paragraph });
      out.push(token, inline, ...(close ? [close] : []), ...after);
    }
    index += 2;
  }
  state.tokens = out;
};
