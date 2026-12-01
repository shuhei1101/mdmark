import type { Flowchart } from "./flowchart.ts";
import type { MapOverride } from "./layout.ts";
import { type MapArchEdge } from "./map.part.ts";
import type { MapKind, MapProblem } from "./spec.ts";
/** architecture-beta のアイコンの名前 */
export type ArchIcon = "cloud" | "database" | "disk" | "internet" | "server";
/** group */
export type ArchGroup = {
    id: string;
    icon: ArchIcon | undefined;
    title: string;
    parent: string | undefined;
};
/** service と junction */
export type ArchService = {
    id: string;
    icon: ArchIcon | undefined;
    label: string;
    parent: string | undefined;
    junction: boolean;
};
/** 線（`id` は記載順の `r{番号}`）。`head` は矢じりを付ける端 */
export type ArchEdge = MapArchEdge & {
    head: "none" | "end" | "start" | "both";
};
/** parseArchitecture の戻り値 */
export type ArchitectureDiagram = {
    groups: ArchGroup[];
    services: ArchService[];
    edges: ArchEdge[];
    /** `align row|column {ID} …` で同じ段か同じ列にそろえる ID */
    aligns: Array<{
        axis: "row" | "column";
        ids: string[];
    }>;
    problems: MapProblem[];
};
/** アイコンの名前ごとの Lucide のアイコンの名前 */
export declare const ARCH_LUCIDE_ICONS: {
    readonly cloud: "cloud";
    readonly database: "database";
    readonly disk: "hard-drive";
    readonly internet: "globe";
    readonly server: "server";
};
/** アーキテクチャ図のノードの種類（設定の map.kinds に重ねる。キーは設定と重ならない名前） */
export declare const MAP_ARCH_KINDS: Record<string, MapKind>;
/** `architecture-beta` の Mermaid を、group・service・junction・線と読めない行の項目に読む */
export declare const parseArchitecture: (source: string) => ArchitectureDiagram;
/** service と junction をノード、group をグループ、線を構成図の線にした左から右の構成図の入力と、段と並びの上書き */
export declare const architectureToFlowchart: (diagram: ArchitectureDiagram) => {
    chart: Flowchart;
    overrides: Record<string, MapOverride>;
};
