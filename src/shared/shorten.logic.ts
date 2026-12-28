/** 上限を超える文字を除き、末尾に `…` を付けて返却する。上限以下ならそのまま返却する */
export const shortenText = ({
  text,
  max,
}: {
  /** 省略する文字 */
  text: string;
  /** 残す文字の上限（`…` を含まない） */
  max: number;
}): string => {
  // 絵文字の途中で切らないよう、コードポイントの単位で数える
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : text;
};
