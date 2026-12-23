/** 印刷で折り返す単語の文字数。この文字数より長い半角の単語を持つ列を、印刷で折り返す列にする */
export declare const PRINT_WORD_CHARS = 32;
/** 文字列が、空白で区切った `PRINT_WORD_CHARS` 文字より長い半角の英数字・記号の連なりを持つかを返却する */
export declare const hasLongWord: (text: string) => boolean;
/** 必要な幅（px）ごとに、表を包む要素がその幅より狭いときのみ「列名: 値」の並びにする CSS の文字列を返却する。`adoptedStyleSheets` に加える CSS はビルドの展開を通らないため、入れ子で記載しない */
export declare const printStackRules: (widths: number[]) => string;
