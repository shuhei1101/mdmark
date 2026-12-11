import type { ColorName } from "../shared/colors.logic.ts";

/** 本文の文字の色の HTML を返却する */
export const renderTextColor = (options: {
  /** 色の名前 */
  color: ColorName;
  /** 中身の HTML（`SLOT_MARKER` を指定できる） */
  text: string;
}): string => {
  return `<span class="mdmark-color" data-color="${options.color}">${options.text}</span>`;
};
