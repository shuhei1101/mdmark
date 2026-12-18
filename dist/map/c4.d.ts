import type { Flowchart } from "./flowchart.ts";
import type { MapOverride } from "./layout.ts";
import type { MapKind, MapProblem } from "./spec.ts";
/** 境界の種類 */
export type C4BoundaryKind = "enterprise" | "system" | "container" | "boundary" | "deployment";
/** 図の種類（Mermaid の 1 行目） */
export type C4DiagramKind = "C4Context" | "C4Container" | "C4Component" | "C4Dynamic" | "C4Deployment";
/** 要素の種類 */
export type C4ElementKind = "person" | "system" | "system_db" | "system_queue" | "container" | "container_db" | "container_queue" | "component" | "component_db" | "component_queue";
/** 境界と配置先のノード */
export type C4Boundary = {
    id: string;
    label: string;
    kind: C4BoundaryKind;
    /** 配置先のノードの種類の引数 */
    technology?: string | undefined;
    parent: string | undefined;
    /** `Node_L` は left、`Node_R` は right */
    side?: "left" | "right" | undefined;
};
/** 要素 */
export type C4Element = {
    id: string;
    label: string;
    description: string | undefined;
    /** コンテナ・コンポーネントの技術の引数 */
    technology?: string | undefined;
    kind: C4ElementKind;
    external: boolean;
    parent: string | undefined;
};
/** 関係の向きの指定 */
export type C4Direction = "up" | "down" | "left" | "right" | "back";
/** 関係（`id` は記載順の `r{番号}`） */
export type C4Relation = {
    id: string;
    from: string;
    to: string;
    label: string | undefined;
    technology: string | undefined;
    both: boolean;
    direction: C4Direction | undefined;
    /** `C4Dynamic` の記載順の番号（1 から） */
    index?: number | undefined;
};
/** parseC4 の戻り値 */
export type C4Diagram = {
    kind: C4DiagramKind;
    title: string | undefined;
    boundaries: C4Boundary[];
    elements: C4Element[];
    relations: C4Relation[];
    problems: MapProblem[];
};
/** 要素の寸法（px）。高さは名前の行に説明の行の数を足して見積もる（描いた後に測り直す） */
export declare const MAP_C4: {
    readonly width: 220;
    readonly head: 60;
    readonly descriptionLine: 17;
    /** 説明の 1 行に入る文字の数の見積もり */
    readonly descriptionChars: 16;
    readonly foot: 8;
};
/** C4 図のノードの種類（設定の map.kinds に重ねる。キーは設定と重ならない名前） */
export declare const MAP_C4_KINDS: Readonly<Record<string, MapKind>>;
/** C4 の 5 種類の図の Mermaid を、種類・タイトル・境界と配置先のノード・要素・関係と読めない行の項目に読む */
export declare const parseC4: (source: string) => C4Diagram;
/** 要素をノード、境界をグループ、関係を線にした上から下の構成図の入力と、段と並びの上書き */
export declare const c4ToFlowchart: (diagram: C4Diagram) => {
    chart: Flowchart;
    overrides: Record<string, MapOverride>;
    reversed: string[];
    /** 技術の引数を持つ要素ごとの種類（種類の行を `[Container: {技術}]` にする） */
    kinds: Record<string, MapKind>;
};
