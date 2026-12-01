import type { ResolvedConfig } from "../config.ts";
import type { MapArgs } from "./spec.ts";
/** `attachMapAxisGrid` の戻り値 */
export type MapAxisGridHandle = {
    /** 時計と操作を外す */
    destroy: () => void;
};
/** `gantt`・`timeline`・`gitGraph`・`journey`・`block-beta` を読み取って軸と格子の配置で描き、開閉・中へ入る・選択・案内と再生と、状態の保存・ツールチップ・拡大と縮小を付ける */
export declare const attachMapAxisGrid: (range: HTMLElement, config: ResolvedConfig, options: {
    args: MapArgs;
    today?: () => string;
}) => MapAxisGridHandle;
