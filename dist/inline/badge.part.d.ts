import type { ColorName } from "../shared/colors.logic.ts";
/** バッジの HTML を返却する。色を指定したときは `data-color` を付ける */
export declare const renderBadge: ({ color: colorOption, label, }: {
    /** 札の文言 */
    label: string;
    /** 色の名前 */
    color?: ColorName;
}) => string;
