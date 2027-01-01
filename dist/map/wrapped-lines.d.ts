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
export declare const wrappedTextAttributes: ({ key, text, lines, }: {
    key: string;
    text: string;
    lines: number;
}) => string;
/** 文字の描いた行の数。文字の要素は枠に合わせて伸びることがあるため、文字の範囲の高さを、図の倍率（`box` の描いた高さと元の高さの比）と行の高さで割って数える */
export declare const drawnLinesOf: ({ box, text, }: {
    box: HTMLElement;
    text: HTMLElement;
}) => number;
/** 図の中の測る文字のうち、`known` に無いキーの描いた行の数。表示していない文字は含まない */
export declare const measureWrappedLines: ({ stage, known, }: {
    stage: HTMLElement;
    /** 測り終えたキーから行の数 */
    known: Readonly<Record<string, number>>;
}) => WrappedLines[];
