import type { ColorName } from "../shared/colors.logic.ts";
/** 本文の文字の色の HTML を返却する */
export declare const renderTextColor: ({ color, text, }: {
    /** 色の名前 */
    color: ColorName;
    /** 中身の HTML（`SLOT_MARKER` を指定できる） */
    text: string;
}) => string;
