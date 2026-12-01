import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import { type MapFlowHandle } from "./flow-view.ts";
import type { MapArgs } from "./spec.ts";
/** `architecture-beta` を構成図の入力にし、構成図と同じ配置と操作に、アイコン・junction の点・辺の指定どおりの線を追加する */
export declare const attachMapArchitecture: (range: HTMLElement, config: ResolvedConfig, options: {
    args: MapArgs;
    resolveIdLink?: ResolveIdLink;
}) => MapFlowHandle;
