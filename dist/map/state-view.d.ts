import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import { type MapFlowHandle } from "./flow-view.ts";
import type { MapArgs } from "./spec.ts";
import type { MapState } from "./state.ts";
/** `stateDiagram-v2`・`stateDiagram` を構成図の入力にし、構成図と同じ配置と操作に、開始・終了・分岐の形状・同じ状態への遷移・注記・遷移の再生を追加する */
export declare const attachMapState: ({ range, config, options, }: {
    range: HTMLElement;
    config: ResolvedConfig;
    options: {
        args: MapArgs;
        resolveIdLink?: ResolveIdLink | undefined;
        /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
        states?: Map<string, Partial<MapState>>;
    };
}) => LayoutSteps<MapFlowHandle>;
