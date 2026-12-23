/** 印刷で折り返す単語の文字数。この文字数より長い半角の単語を持つ列を、印刷で折り返す列にする */
export const PRINT_WORD_CHARS = 32;

/** 印刷で「列名: 値」の並びを縦 1 列にする紙の幅（40rem）を超える幅の条件 */
const WIDE_PAPER = "print and (min-width: 40.01rem)";

/** 空白で区切った、`PRINT_WORD_CHARS` 文字より長い半角の英数字・記号の連なり */
const LONG_WORD = new RegExp(`[\\x21-\\x7e]{${String(PRINT_WORD_CHARS + 1)},}`);

/** 文字列が、空白で区切った `PRINT_WORD_CHARS` 文字より長い半角の英数字・記号の連なりを持つかを返却する */
export const hasLongWord = (text: string): boolean => LONG_WORD.test(text);

/** 必要な幅が `width` の表の、「列名: 値」を段に並べる規則。`table` は規則の起点のセレクタ */
const stackRulesOf = (table: string): string => {
  // 隠している行には `display` を適用しない。階層の表の畳んだ行は、印刷で開くため除かない
  const row = "tr:not([hidden]:not(.mdmark-tree-row), .is-page-hidden)";
  // 結合で隠したセルは出し、隠した列のセルは出さない
  const cell =
    ":is(th, td):is(:not([hidden], .is-narrow-hidden), .is-print-merged)";
  const empty = `${table}:not(:has(> tbody > tr:not(.mdmark-table-empty)))`;
  return `
${table} { display: block; break-inside: auto; }
${table} > :is(tbody, tfoot) { display: block; }
${table} > thead { display: none; }
${table} > :is(tbody, tfoot) > ${row} {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10em, 1fr));
  gap: 0.4em 1em;
  padding: 0.6em 0.75em;
  border-block-end: 1px solid var(--mdmark-color-border);
  break-inside: avoid;
}
${table} > :is(tbody, tfoot) > tr > ${cell} {
  display: block;
  min-width: 0;
  padding: 0.15em 0;
  border: 0;
  background: none;
  box-shadow: none;
  text-align: start;
  white-space: normal;
  overflow-wrap: anywhere;
}
${table} > :is(tbody, tfoot) > tr > :is(th, td) :not(pre, pre *) {
  white-space: normal;
  overflow-wrap: anywhere;
}
${table} > :is(tbody, tfoot) > tr > [data-label]::before {
  display: block;
  color: var(--mdmark-color-muted);
  content: attr(data-label);
  font-size: 0.85em;
  font-weight: 600;
}
${table} > tbody > tr > .is-print-long,
${table} > tbody > :is(.mdmark-row-detail, .mdmark-table-empty) > td {
  grid-column: 1 / -1;
}
${table} > tfoot > ${row} {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.4em 1.5em;
}
${table} > tfoot > tr > td::after,
${table} > tfoot > tr > td:first-child::before {
  content: none;
}
${table} > tfoot > tr > ${cell}:not(:has(.mdmark-total-name, .mdmark-total-value, .mdmark-total-unreadable)) {
  display: none;
}
${empty} > thead { display: block; }
${empty} > tbody { display: none; }
${empty} > thead > tr { display: none; }
${empty} > thead > tr:last-child { display: flex; flex-wrap: wrap; gap: 0.25em 1em; }
${empty} > thead > tr > th:not([hidden], .is-narrow-hidden) {
  display: block;
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
  white-space: normal;
  overflow-wrap: anywhere;
}`;
};

/** 必要な幅（px）ごとに、表を包む要素がその幅より狭いときのみ「列名: 値」の並びにする CSS の文字列を返却する。`adoptedStyleSheets` に加える CSS はビルドの展開を通らないため、入れ子で記載しない */
export const printStackRules = (widths: number[]): string => {
  if (widths.length === 0) {
    return "";
  }
  const containers = [...new Set(widths)].map((width) => {
    const table = `.mdmark .mdmark-table table[data-print-width="${String(width)}"]`;
    return `@container mdmark-print-table (width < ${String(width)}px) {${stackRulesOf(table)}
}`;
  });
  return `@layer mdmark { @media ${WIDE_PAPER} {
${containers.join("\n")}
} }`;
};
