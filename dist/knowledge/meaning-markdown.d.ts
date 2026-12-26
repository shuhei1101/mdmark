import type { Token } from "markdown-it";
/** 用語集の表の意味のセルから、強調・行内のコード・リンク・`<br>` を保った Markdown を作る。保つ記法が無いセルと、描いた文字が `meaning` と違うセルでは `undefined` */
export declare const meaningMarkdownOf: ({ inline, meaning, }: {
    /** 意味のセルの行内のトークン */
    inline: Token;
    /** 同じセルの文字のみの意味 */
    meaning: string;
}) => string | undefined;
