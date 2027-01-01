import type { MeasureText } from "./layout.ts";

/** 図の文字の 1 行の幅を、描く書体で測る関数の組 */
export type TextMeasurer = {
  /** 1 行の幅（px）。同じ文字の列は覚えて使い回す */
  measureText: MeasureText;
  /** 書体を読み取り直して覚えた幅を再計測し、変わった幅があるかを返却する */
  remeasure: () => boolean;
};

/** 範囲の書体と、指定した文字の大きさ・太さで、1 行の幅を canvas で測る関数の組を作る */
export const textMeasurerOf = ({
  range,
  text: { size, weight },
}: {
  range: HTMLElement;
  text: { size: number; weight: number };
}): TextMeasurer => {
  const context = document.createElement("canvas").getContext("2d");
  if (!context)
    throw new Error("名前の幅を測る canvas の 2D の描画を使えません");
  /** 範囲の書体を canvas の書体にする */
  const readFont = (): void => {
    context.font = `${String(weight)} ${String(size)}px ${getComputedStyle(range).fontFamily}`;
  };
  let widths = new Map<string, number>();
  readFont();
  return {
    measureText: (text) => {
      const known = widths.get(text);
      if (known !== undefined) return known;
      const width = context.measureText(text).width;
      widths.set(text, width);
      return width;
    },
    remeasure: () => {
      const before = widths;
      widths = new Map();
      readFont();
      return [...before].some(
        ([text, width]) => context.measureText(text).width !== width,
      );
    },
  };
};
