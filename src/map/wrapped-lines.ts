import { escapeHtml } from "../shared/escape.logic.ts";

/** 測った文字の、配置に使用した行の数と描いた行の数 */
export type WrappedLines = {
  /** 文字のキー（`data-wrap-key`） */
  key: string;
  /** 配置に使用した行の数（`data-wrap-lines`） */
  used: number;
  /** 描いた行の数（1 以上） */
  drawn: number;
};

/** 描いた行の数を測る文字の要素に付ける属性（先頭に空白を持つ）。改行の文字を持つ文字は測らないため空 */
export const wrappedTextAttributes = ({
  key,
  text,
  lines,
}: {
  key: string;
  text: string;
  lines: number;
}): string =>
  text.includes("\n")
    ? ""
    : ` data-wrap-key="${escapeHtml(key)}" data-wrap-lines="${String(lines)}"`;

/** 文字の描いた行の数。文字の要素は枠に合わせて伸びることがあるため、文字の範囲の高さを、図の倍率（`box` の描いた高さと元の高さの比）と行の高さで割って数える */
export const drawnLinesOf = ({
  box,
  text,
}: {
  box: HTMLElement;
  text: HTMLElement;
}): number => {
  if (box.offsetHeight === 0) return 0;
  const lineHeight = Number.parseFloat(getComputedStyle(text).lineHeight);
  const scale = box.getBoundingClientRect().height / box.offsetHeight;
  const range = document.createRange();
  range.selectNodeContents(text);
  const height = range.getBoundingClientRect().height / scale;
  return lineHeight > 0 ? Math.round(height / lineHeight) : 0;
};

/** 図の中の測る文字のうち、`known` に無いキーの描いた行の数。表示していない文字は含まない */
export const measureWrappedLines = ({
  stage,
  known,
}: {
  stage: HTMLElement;
  /** 測り終えたキーから行の数 */
  known: Readonly<Record<string, number>>;
}): WrappedLines[] =>
  [...stage.querySelectorAll<HTMLElement>("[data-wrap-key]")].flatMap(
    (text) => {
      const key = text.dataset["wrapKey"] ?? "";
      if (Object.hasOwn(known, key)) return [];
      const drawn = drawnLinesOf({ box: stage, text });
      return drawn === 0
        ? []
        : [{ key, used: Number(text.dataset["wrapLines"]), drawn }];
    },
  );
