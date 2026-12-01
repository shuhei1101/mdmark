import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import { type MapFlowHandle } from "./flow-view.ts";
import type { MapArgs } from "./spec.ts";
/** C4 の 5 種類の図を構成図の入力にし、構成図と同じ配置と操作に、要素の説明・境界の破線の枠と種類・外部の要素の描き分けと、`C4Dynamic` の関係の再生を追加する */
export declare const attachMapC4: (range: HTMLElement, config: ResolvedConfig, options: {
    args: MapArgs;
    resolveIdLink?: ResolveIdLink;
}) => MapFlowHandle;
