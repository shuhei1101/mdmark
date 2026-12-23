import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import { type MapFlowHandle } from "./flow-view.ts";
import type { MapArgs } from "./spec.ts";
import type { MapState } from "./state.ts";
/** `erDiagram` を構成図の入力にし、構成図と同じ配置と操作に、列の行・関連の端の付け替え・多重度・経路の選択・行が増える関連のマーカーを追加する */
export declare const attachMapEr: ({ range, config, options, }: {
    range: HTMLElement;
    config: ResolvedConfig;
    options: {
        args: MapArgs;
        resolveIdLink?: ResolveIdLink | undefined;
        /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
        states?: Map<string, Partial<MapState>>;
    };
}) => LayoutSteps<MapFlowHandle>;
