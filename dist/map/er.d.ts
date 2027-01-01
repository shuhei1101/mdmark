import type { MapGroup } from "./data.ts";
import { type Direction, type Flowchart } from "./flowchart.ts";
import { type MapOverride, type MeasureText } from "./layout.ts";
import { type MapErRelation } from "./map.part.ts";
import { type MermaidStyles } from "./mermaid-style.ts";
import type { MapProblem } from "./spec.ts";
/** 関連の片端の多重度 */
export type ErCardinality = "1" | "0..1" | "1..n" | "0..n";
/** テーブルの列 */
export type ErColumn = {
    type: string;
    name: string;
    /** `PK`・`FK`・`UK` の並び */
    keys: string[];
    comment: string | undefined;
};
/** テーブル */
export type ErTable = {
    name: string;
    /** 別名のテーブル（`{ID}["{名前}"]`）の名前 */
    label?: string;
    columns: ErColumn[];
};
/** `subgraph` のグループ */
export type ErGroup = {
    id: string;
    title: string;
    parent: string | undefined;
    direction: Direction | undefined;
    /** 中で宣言したテーブルの名前 */
    tables: string[];
};
/** 関連（id は記載順の `r{番号}`） */
export type ErRelation = {
    id: string;
    from: string;
    to: string;
    fromCardinality: ErCardinality;
    toCardinality: ErCardinality;
    dashed: boolean;
    label: string | undefined;
};
/** parseErDiagram の戻り値 */
export type ErDiagram = {
    tables: ErTable[];
    relations: ErRelation[];
    /** `subgraph` のグループ */
    groups: ErGroup[];
    /** `direction` の向き */
    direction?: Direction;
    /** `readMermaidStyles` が読み取ったテーブルとグループの色 */
    styles: MermaidStyles;
    problems: MapProblem[];
};
/** 2 つのテーブルの経路を 1 の側から多の側へたどる関連 */
export type ErFanout = {
    relation: string;
    from: string;
    to: string;
};
/** 関連の線のデータの印の向き。多い側が線の元なら forward、先なら backward、両端が同じ側なら forward */
export declare const erPacketDirection: (relation: Pick<ErRelation, "fromCardinality" | "toCardinality">) => "forward" | "backward";
/** `erDiagram` の Mermaid を、テーブル・列・関連と読めない行の項目に読む */
export declare const parseErDiagram: (source: string) => ErDiagram;
/** テーブルが相手のテーブルとの関連の端をつなぐ列（参照のコメントの FK → 名前が相手で始まる FK → PK） */
export declare const erColumnFor: ({ table, other, }: {
    table: ErTable;
    other: string;
}) => ErColumn | undefined;
/** 2 つのテーブルをつなぐ最短の経路に乗る全ての関連と、1 の側から多の側へたどる関連 */
export declare const erFanouts: ({ relations, a, b, }: {
    relations: ErRelation[];
    a: string;
    b: string;
}) => {
    tables: string[];
    relations: string[];
    fanouts: ErFanout[];
} | undefined;
/** テーブルをノード、補足の分類をグループ、関連を線にした構成図の入力（向きは LR、分類の中は TB） */
export declare const erToFlowchart: ({ er, groups, }: {
    er: ErDiagram;
    groups: Record<string, MapGroup>;
}) => Flowchart;
/** 部品『mapのER図』の関連。端をつなぐ列は erColumnFor で選ぶ */
export declare const erPartRelations: (er: ErDiagram) => MapErRelation[];
/** テーブルの列の名前ごとの説明（補足の `{テーブル}.{列}` の説明、無ければ列のコメント） */
export declare const erColumnNotes: ({ table, notes, }: {
    table: ErTable;
    notes: Record<string, {
        text?: string | undefined;
    }>;
}) => Record<string, string>;
/** テーブルのノードの幅・大きさ（列を閉じたテーブルはテーブル名の行だけ）の上書きと、テーブル名ごとの名前の行の高さと行の数 */
export declare const erOverrides: ({ er, collapsed, measureText, nameLines: drawnLines, }: {
    er: ErDiagram;
    collapsed: ReadonlySet<string>;
    /** 名前の 1 行の幅を測る関数（layoutMap の measureText と同じ） */
    measureText: MeasureText;
    /** 描いて測った、テーブル名ごとの名前の行の数（無いテーブルは見積もる） */
    nameLines?: Readonly<Record<string, number>>;
}) => {
    overrides: Record<string, MapOverride>;
    heads: Record<string, number>;
    nameLines: Record<string, number>;
};
