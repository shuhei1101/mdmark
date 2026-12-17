import type { StateCore, Token } from "markdown-it";
import { renderFigure } from "../figure/figure.part.ts";
import type { Mark } from "../render/marks.ts";
import { defined, isRecord } from "../shared/narrow.logic.ts";
import { SLOT_MARKER, splitSlots } from "../shared/own.logic.ts";
import {
  type SyntaxWarning,
  unclosedWarning,
  warningBlock,
} from "../shared/syntax-warning.syntax.ts";
import {
  featureOn,
  findClose,
  markOf,
  ownBlock,
} from "../shared/tokens.syntax.ts";
import { markDefaults } from "../syntax-definitions.ts";
import { renderGallery } from "./gallery.part.ts";
import {
  IMAGE_ATTRIBUTE_NAMES,
  imageAttributesOf,
  imageFigureHtml,
} from "./image.syntax.ts";

/** `columns` に記載できる列の数の範囲と、省いたときの数 */
export const GALLERY_COLS = {
  min: 1,
  max: 6,
  default: markDefaults("gallery").columns,
} as const;

/** 番号を付けたギャラリーの画像に、範囲の中の順に付ける文字 */
export const SUBFIGURE_LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** `numberFigures` が開きのマーカーに配置する図の番号 */
type GalleryFigure = { id?: string | undefined; number: number };

/** ギャラリーのマーカーの設定の `columns`（マーカーの JSON Schema が列の数の範囲に照らしてある）を列の数にし、省けば既定にする */
export const readGalleryOptions = (mark: Mark): { cols: number } => {
  const { columns } = mark.options;
  return {
    cols: typeof columns === "number" ? columns : GALLERY_COLS.default,
  };
};

/** 範囲の中の画像のトークンを、現れた順に集める（リンクの中の画像を含む） */
const imagesIn = (tokens: Token[]): Token[] => {
  return tokens.flatMap((token) =>
    (token.children ?? []).filter((child) => child.type === "image"),
  );
};

/** ギャラリーの範囲の前に配置する警告を作る */
const galleryWarnings = ({
  mark,
  options,
}: {
  mark: Mark;
  options: { count: number; closed: boolean };
}): SyntaxWarning[] => {
  const warnings: SyntaxWarning[] = [];
  const max = SUBFIGURE_LETTERS.length;
  const messages: string[] = [];
  if (options.count === 0) {
    messages.push(
      "の範囲に画像がありません。範囲の中に画像を記載してください。",
    );
  } else if (options.count > max) {
    messages.push(
      `の範囲の画像が ${String(options.count)} 枚あります。画像は ${String(max)} 枚までにしてください。${String(max + 1)} 枚目からはサブ図の番号を付けずに描いています。`,
    );
  }
  if (messages.length) {
    warnings.push({ mark: mark.raw, message: messages.join("") });
  }
  if (!options.closed) {
    warnings.push(unclosedWarning(mark));
  }
  return warnings;
};

/** 範囲の中の画像に記載した `max-height` を適用せず、範囲の前に並べる警告にする（無ければ `undefined`） */
const maxHeightWarning = ({
  mark,
  images,
}: {
  mark: Mark;
  images: Token[];
}): SyntaxWarning | undefined => {
  const items = images.flatMap((image) => {
    const maxHeight = imageAttributesOf(image)?.maxHeight;
    return maxHeight === undefined
      ? []
      : [
          {
            label: `max-height=${maxHeight}`,
            message: "ギャラリーの画像には記載できない属性です。",
          },
        ];
  });
  if (items.length === 0) {
    return undefined;
  }
  const names = IMAGE_ATTRIBUTE_NAMES.filter((name) => name !== "max-height")
    .map((name) => `\`${name}\``)
    .join("・");
  return {
    mark: mark.raw,
    message: `の範囲の画像に、適用しない属性があります。ギャラリーの画像に記載できる属性は ${names} です。`,
    items,
  };
};

/** 番号を指定されていれば、図表の番号の部品の前と後ろの HTML を返却する。指定が無ければ両方とも空 */
/** ギャラリーのトークンの `meta` が持つ図の番号（`figure` のマーカーで囲んでいなければ `undefined`） */
const galleryFigureOf = (meta: unknown): GalleryFigure | undefined => {
  const figure = isRecord(meta) ? meta["figure"] : undefined;
  if (!isRecord(figure) || typeof figure["number"] !== "number") {
    return undefined;
  }
  const { id, number } = figure;
  return typeof id === "string" ? { id, number } : { number };
};

const figureSlots = (figure: GalleryFigure | undefined): [string, string] => {
  if (!figure) {
    return ["", ""];
  }
  const [head = "", tail = ""] = splitSlots(
    renderFigure({
      kind: "image",
      ...(figure.id === undefined ? {} : { id: figure.id }),
      number: figure.number,
      body: SLOT_MARKER,
    }),
  );
  return [head, tail];
};

/** 範囲の中で `position` 番目の画像のサブ図の番号と ID。番号を指定されていないか、文字が足りなければ付けない */
const subfigureOf = ({
  figure,
  position,
}: {
  figure: GalleryFigure | undefined;
  position: number;
}): { id?: string; label?: string } => {
  const letter = figure ? SUBFIGURE_LETTERS[position] : undefined;
  if (!figure || !letter) {
    return {};
  }
  return {
    ...(figure.id === undefined ? {} : { id: `fig-${figure.id}-${letter}` }),
    label: `図 ${String(figure.number)}${letter}`,
  };
};

/** ギャラリーの範囲 1 つを、警告と、画像の図を格子に並べたトークンにする */
const galleryTokens = ({
  state,
  range,
}: {
  state: StateCore;
  range: { token: Token; mark: Mark; images: Token[]; closed: boolean };
}): Token[] => {
  const { token, mark, images, closed } = range;
  const maxHeight = maxHeightWarning({ mark, images });
  const out = [
    ...galleryWarnings({ mark, options: { count: images.length, closed } }),
    ...(maxHeight === undefined ? [] : [maxHeight]),
  ].map((warning) => warningBlock({ state, warning, source: token }));
  const { cols } = readGalleryOptions(mark);
  const figure = galleryFigureOf(token.meta);
  const [figureHead, figureTail] = figureSlots(figure);
  const [galleryHead = "", galleryTail = ""] = splitSlots(
    renderGallery({ cols, body: SLOT_MARKER }),
  );
  out.push(
    ownBlock({ state, html: `${figureHead}${galleryHead}`, source: token }),
  );
  for (const [position, image] of images.entries()) {
    out.push(
      ownBlock({
        state,
        html: imageFigureHtml({
          image,
          extra: subfigureOf({ figure, position }),
        }),
      }),
    );
  }
  out.push(ownBlock({ state, html: `${galleryTail}${figureTail}` }));
  return out;
};

/** `gallery` がオンなら、ギャラリーのマーカーの範囲の画像を画像の図にして格子に並べ、画像以外のトークンを除く。番号を指定されていれば図表の番号で囲み、サブ図の番号を付ける */
export const buildGallery = (state: StateCore): void => {
  if (!featureOn({ state, name: "gallery" })) {
    return;
  }
  const tokens = state.tokens;
  const out: Token[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token: Token = defined(tokens[index]);
    const mark = markOf(token);
    if (mark?.name !== "gallery" || mark.closing) {
      out.push(token);
      continue;
    }
    const close = findClose({ tokens, openIndex: index, name: "gallery" });
    const end = close < 0 ? tokens.length : close;
    out.push(
      ...galleryTokens({
        state,
        range: {
          token,
          mark,
          images: imagesIn(tokens.slice(index + 1, end)),
          closed: close >= 0,
        },
      }),
    );
    index = end;
  }
  state.tokens = out;
};
