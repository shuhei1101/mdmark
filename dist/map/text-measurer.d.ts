import type { MeasureText } from "./layout.ts";
/** 図の文字の 1 行の幅を、描く書体で測る関数の組 */
export type TextMeasurer = {
    /** 1 行の幅（px）。同じ文字の列は覚えて使い回す */
    measureText: MeasureText;
    /** 書体を読み取り直して覚えた幅を再計測し、変わった幅があるかを返却する */
    remeasure: () => boolean;
};
/** 範囲の書体と、指定した文字の大きさ・太さで、1 行の幅を canvas で測る関数の組を作る */
export declare const textMeasurerOf: ({ range, text: { size, weight }, }: {
    range: HTMLElement;
    text: {
        size: number;
        weight: number;
    };
}) => TextMeasurer;
