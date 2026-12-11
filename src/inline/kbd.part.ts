import { escapeHtml } from "../shared/escape.logic.ts";

/** キーの HTML を返却する。キーごとの `kbd` を `+` でつなぐ */
export const renderKbd = ({
  keys: keysOption,
}: {
  /** キーの並び */
  keys: string[];
}): string => {
  const keys = keysOption
    .map((key) => `<kbd class="mdmark-kbd">${escapeHtml(key)}</kbd>`)
    .join('<span class="mdmark-kbd-join">+</span>');
  return `<span class="mdmark-kbd-group">${keys}</span>`;
};
