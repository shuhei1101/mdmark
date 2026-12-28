/** 上限を超える文字を除き、末尾に `…` を付けて返却する。上限以下ならそのまま返却する */
export declare const shortenText: ({ text, max, }: {
    /** 省略する文字 */
    text: string;
    /** 残す文字の上限（`…` を含まない） */
    max: number;
}) => string;
