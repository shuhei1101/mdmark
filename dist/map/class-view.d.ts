import type { ResolvedConfig } from "../config.ts";
import type { ResolveIdLink } from "../render/sanitize.ts";
import { type MapFlowHandle } from "./flow-view.ts";
import type { MapArgs } from "./spec.ts";
/** `classDiagram` を構成図の入力にし、構成図と同じ配置と操作に、メンバーの区画・注釈・関係の端の形と多重度・メンバーの開閉を追加する */
export declare const attachMapClass: (range: HTMLElement, config: ResolvedConfig, options: {
    args: MapArgs;
    resolveIdLink?: ResolveIdLink;
}) => MapFlowHandle;
