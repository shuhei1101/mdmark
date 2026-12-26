/** 値のコードブロックを、キーボードで横にスクロールできるようにする属性 */
export declare const VALUE_CODE_ATTRIBUTES = " tabindex=\"0\" role=\"group\" aria-label=\"\u30B3\u30FC\u30C9\"";
/** 値の HTML が、フォーカスを受ける要素（リンクかコードブロック）を持つか */
export declare const hasValueFocusTarget: (html: string) => boolean;
/** 値の HTML から、リンクを中の文字と装飾に置き換え、コードブロックのフォーカスの属性を取り除く */
export declare const withoutValueFocus: (html: string) => string;
