import type { ResolvedConfig } from "../config.ts";
import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import type { MapArgs } from "./spec.ts";
import { type MapState } from "./state.ts";
/** `attachMapAxisGrid` の戻り値 */
export type MapAxisGridHandle = {
    /** 時計と操作を外す */
    destroy: () => void;
};
/** `gantt`・`timeline`・`gitGraph`・`journey`・`block-beta` を読み取って軸と格子の配置で描き、開閉・中へ入る・選択・案内と再生と、状態の保存・ツールチップ・拡大と縮小を付ける処理を、書き込みと読み取りの工程に区切って返却する */
export declare const attachMapAxisGrid: ({ range, config, options, }: {
    range: HTMLElement;
    config: ResolvedConfig;
    options: {
        args: MapArgs;
        today?: () => string;
        /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
        states?: Map<string, Partial<MapState>>;
    };
}) => LayoutSteps<MapAxisGridHandle>;
