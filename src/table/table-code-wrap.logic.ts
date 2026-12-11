/** 表の中の行内のコードを、この記号の後ろで折り返す */
export const CODE_WRAP_SEPARATORS = "/._-:?&=,";

/** 文字列を、最大の文字数ごとに区切りの記号の後ろか最大の文字数で区切った部分の並びにする。つなぐと `text` に戻る */
export const codeWrapParts = (options: {
  /** 行内のコードの文字列 */
  text: string;
  /** 区切りの記号を探し始める文字数（1 ≦ `start` ≦ `max`） */
  start: number;
  /** 1 つの部分の最大の文字数 */
  max: number;
}): string[] => {
  const { start, max } = options;
  const chars = [...options.text];
  const parts: string[] = [];
  let head = 0;
  while (chars.length - head > max) {
    let end = head + max;
    for (let i = head + max - 1; i >= head + start - 1; i -= 1) {
      if (CODE_WRAP_SEPARATORS.includes(chars[i] ?? "")) {
        end = i + 1;
        break;
      }
    }
    parts.push(chars.slice(head, end).join(""));
    head = end;
  }
  parts.push(chars.slice(head).join(""));
  return parts;
};
