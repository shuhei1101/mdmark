import type { ColorName } from "../shared/colors.logic.ts";

/** 蛍光ペンの HTML を返却する。色を指定したときは `data-color` を付ける */
export const renderHighlight = ({
  color: colorOption,
  html,
}: {
  /** 中身の HTML */
  html: string;
  /** 色の名前 */
  color?: ColorName | undefined;
}): string => {
  const color = colorOption === undefined ? "" : ` data-color="${colorOption}"`;
  return `<mark class="mdmark-highlight"${color}>${html}</mark>`;
};
