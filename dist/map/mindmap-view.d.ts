import type { ResolvedConfig } from "../config.ts";
import { type LayoutSteps } from "../shared/layout-steps.logic.ts";
import type { MapArgs } from "./spec.ts";
import { type MapState } from "./state.ts";
/** `attachMapMindmap` の戻り値 */
export type MapMindmapHandle = {
    /** 時計と操作を外す */
    destroy: () => void;
};
/** `mindmap` を読み取って木の配置で描き、枝の開閉・項目の選択・案内と、状態の保存・ツールチップ・拡大と縮小を付ける処理を、書き込みと読み取りの工程に区切って返却する */
export declare const attachMapMindmap: ({ range, config, options, }: {
    range: HTMLElement;
    config: ResolvedConfig;
    options: {
        args: MapArgs;
        /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
        states?: Map<string, Partial<MapState>>;
    };
}) => LayoutSteps<MapMindmapHandle>;
