/** 表の中の行内のコードを、この記号の後ろで折り返す */
export declare const CODE_WRAP_SEPARATORS = "/._-:?&=,";
/** 文字列を、最大の文字数ごとに区切りの記号の後ろか最大の文字数で区切った部分の並びにする。つなぐと `text` に戻る */
export declare const codeWrapParts: ({ start, max, text, }: {
    /** 行内のコードの文字列 */
    text: string;
    /** 区切りの記号を探し始める文字数（1 ≦ `start` ≦ `max`） */
    start: number;
    /** 1 つの部分の最大の文字数 */
    max: number;
}) => string[];
