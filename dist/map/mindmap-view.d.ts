import type { ResolvedConfig } from "../config.ts";
import type { MapArgs } from "./spec.ts";
/** `attachMapMindmap` の戻り値 */
export type MapMindmapHandle = {
    /** 時計と操作を外す */
    destroy: () => void;
};
/** `mindmap` を読み取って木の配置で描き、枝の開閉・中へ入る・項目の選択・案内と、状態の保存・ツールチップ・拡大と縮小を付ける */
export declare const attachMapMindmap: (range: HTMLElement, config: ResolvedConfig, args: MapArgs) => MapMindmapHandle;
