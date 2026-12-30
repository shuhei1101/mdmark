// `dist/map.js` と用語のツールチップが使用するため、markdown-it と sanitize-html を import しない
// `markdown-value.part.ts` は両方を import するため、`src/map/` と `src/comments/index.ts` からは import しない
/** 値のコードブロックを、キーボードで横にスクロールできるようにする属性 */
export const VALUE_CODE_ATTRIBUTES =
  ' tabindex="0" role="group" aria-label="コード"';

/** リンクかコードブロックの開始タグを見分ける正規表現 */
const FOCUS_TARGET_PATTERN = /<a[\s>]|class="mdmark-value-code"/;

/** 値の HTML が、フォーカスを受ける要素（リンクかコードブロック）を持つか */
export const hasValueFocusTarget = (html: string): boolean => {
  return FOCUS_TARGET_PATTERN.test(html);
};

/** 値の HTML から、リンクを中の文字と装飾に置き換え、コードブロックのフォーカスの属性を取り除く */
export const withoutValueFocus = (html: string): string => {
  return html
    .replace(/<a(?:\s[^>]*)?>|<\/a>/g, "")
    .replaceAll(VALUE_CODE_ATTRIBUTES, "");
};
