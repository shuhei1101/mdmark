import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import { type MapFlowHandle } from "./flow-view.ts";
import type { MapArgs } from "./spec.ts";
/** `erDiagram` を構成図の入力にし、構成図と同じ配置と操作に、列の行・関連の端の付け替え・多重度・経路の選択・行が増える関連のマーカーを追加する */
export declare const attachMapEr: (range: HTMLElement, config: ResolvedConfig, options: {
    args: MapArgs;
    resolveIdLink?: ResolveIdLink;
}) => MapFlowHandle;
