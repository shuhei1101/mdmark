import { type AxisGrid } from "./axis-grid.ts";
import { type MapData } from "./data.ts";
import { type MapIdLinks } from "./flowchart.ts";
import { type MapProblem, type ResolvedMapConfig } from "./spec.ts";
import { type MapKindName, type MapRangeSource } from "./structure.ts";
export { collectMapStructure, type MapKindName, type MapRangeSource, mapKindOf, } from "./structure.ts";
/** map の図の種類の名前か */
export declare const isMapKindName: (value: unknown) => value is MapKindName;
/** Mermaid が持つ ID と、その読み取りの項目 */
export type MermaidIds = {
    /** ノード・線・グループ・参加者などの ID */
    ids: Set<string>;
    /** 線・関連・遷移の ID */
    edgeIds: Set<string>;
    /** ノードのクラス */
    classes: Set<string>;
    /** ER 図のテーブル名 */
    tables: Set<string>;
    /** マインドマップと軸と格子の配置の図の、ID を持たない 2 つ以上の項目が使う表示する文字（と 2 つ以上の section が使う名前） */
    ambiguous: ReadonlySet<string>;
    /** commit を持たず、図に描かない Git グラフのブランチ名（同じ文字の commit があるものを除く） */
    emptyBranches: Set<string>;
    /** 軸と格子の配置の図の読み取り結果 */
    grid?: AxisGrid;
    /** Mermaid の読み取りの項目（範囲の開きのマーカーからの行） */
    problems: MapProblem[];
    /** ノードのリンク先の項目 */
    linkProblems: MapProblem[];
};
export declare const mermaidIdsOf: ({ kind, source, }: {
    kind: MapKindName;
    source: {
        mermaid: string;
        line: number | undefined;
        data: MapData;
        idLinks: MapIdLinks;
    };
}) => MermaidIds;
/** 補足の changes を描く図の種類 */
export declare const MAP_CHANGE_KINDS: readonly MapKindName[];
/** 補足と Mermaid の中身・設定まで含めて、範囲の書き方の誤りを全て集める。`range.annotationIds` を指定すると、定義の無い注記の参照も確かめる */
export declare const collectMapProblems: ({ range, config, options, }: {
    range: MapRangeSource & {
        annotationIds?: ReadonlySet<string> | undefined;
    };
    config: ResolvedMapConfig;
    options: {
        includeUnknownKeys: boolean;
        idLinks: MapIdLinks;
        /** Lucide のアイコンの名前の一覧（点検だけが指定する） */
        lucideNames?: ReadonlySet<string>;
    };
}) => MapProblem[];
/** 設定の map.kinds の icon のうち Lucide に無い名前を項目にする（Schema の検査は validateConfig） */
export declare const checkMapConfig: (map: unknown) => Array<{
    key: string;
    message: string;
}>;
/** 範囲の外の map の図の Mermaid から、図の種類の読み取りが返却する Mermaid の書き方の項目（読み取れない行・閉じの無い `subgraph` と複合フラグメント）だけを返却する。許可しないリンク先・設定の `map.kinds` に無いクラス・補足の項目は返却しない */
export declare const collectPlainMapProblems: ({ kind, mermaid, line, }: {
    kind: MapKindName;
    mermaid: string;
    line: number | undefined;
}) => MapProblem[];
