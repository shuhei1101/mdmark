/** 先頭が二重引用符か単一引用符の文字から、同じ引用符で閉じるまでの中の文字と、両端の引用符を含む長さを返却する。先頭が引用符でないか、閉じる引用符が無ければ `undefined` */
export const readQuotedText = (
  text: string,
): { value: string; length: number } | undefined => {
  const quote = text[0];
  if (quote !== '"' && quote !== "'") return undefined;
  const end = text.indexOf(quote, 1);
  return end < 0 ? undefined : { value: text.slice(1, end), length: end + 1 };
};
