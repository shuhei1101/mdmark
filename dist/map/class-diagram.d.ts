import type { Flowchart } from "./flowchart.ts";
import { type MapOverride, type MeasureText } from "./layout.ts";
import { type MapClassEnd, type MapClassNode } from "./map.part.ts";
import { type MermaidStyles } from "./mermaid-style.ts";
import type { MapProblem } from "./spec.ts";
/** クラスのメンバー */
export type ClassMember = Omit<MapClassNode["members"][number], "lines">;
/** クラス（`generic` は `~T~` の中身。`id` に含めない） */
export type ClassItem = {
    id: string;
    /** `class {ID}["{名前}"]` の名前（無ければ ID を名前にする） */
    label?: string;
    /** ロリポップ（`()--`・`--()`）の円で描くインターフェース */
    interface?: boolean;
    generic: string | undefined;
    annotation: string | undefined;
    namespace: string | undefined;
    members: ClassMember[];
};
/** 関係の端の形 */
export type ClassEndShape = NonNullable<MapClassEnd["shape"]>;
/** 関係（`id` は記載順の `r{番号}`） */
export type ClassRelation = {
    id: string;
    from: string;
    to: string;
    fromCardinality: string | undefined;
    toCardinality: string | undefined;
    fromEnd: ClassEndShape | undefined;
    toEnd: ClassEndShape | undefined;
    dashed: boolean;
    label: string | undefined;
};
/** ノート（`id` は記載順の `note_{番号}`。`of` を持たないノートは図のノート） */
export type ClassNote = {
    id: string;
    of: string | undefined;
    text: string;
};
/** parseClassDiagram の戻り値 */
export type ClassDiagram = {
    classes: ClassItem[];
    namespaces: string[];
    /** `namespace` の ID から、外の `namespace` の ID と名前 */
    namespaceInfo?: Record<string, {
        parent: string | undefined;
        title: string;
    }>;
    relations: ClassRelation[];
    notes: ClassNote[];
    /** `click`・`link` の行のクラスの ID からリンク先 */
    links: Record<string, string>;
    /** `click`・`link` の行のクラスの ID から、ソースの行（0 から） */
    linkLines: Record<string, number>;
    /** `readMermaidStyles` が読み取ったクラスの色 */
    styles: MermaidStyles;
    problems: MapProblem[];
};
/** クラス図のノードの種類（設定の map.kinds に重ねる。キーは設定と重ならない名前） */
export declare const MAP_CLASS_KINDS: {
    "mdmark-class": {
        label: string;
        shape: "rect";
    };
    "mdmark-class-annotated": {
        shape: "rect";
    };
    "mdmark-memo": {
        label: string;
        shape: "rect";
    };
    "mdmark-class-interface": {
        label: string;
        shape: "pill";
    };
};
/** `classDiagram` の Mermaid を、クラス・メンバー・関係・`namespace`・ノートと読めない行の項目に読む */
export declare const parseClassDiagram: (source: string) => ClassDiagram;
/** クラスをノード、`namespace` をグループ、関係を線、ノートを破線でつないだノードにした、左から右の構成図の入力 */
export declare const classToFlowchart: (diagram: ClassDiagram) => Flowchart;
/** 部品に指定するクラスの中身・関係の端と、クラスの幅とメンバーの行の数と開閉で決まる大きさ・左右に空ける幅・ノートの大きさの上書き */
export declare const classPartInputs: ({ diagram, view, }: {
    diagram: ClassDiagram;
    view: {
        collapsed: ReadonlySet<string>;
        widths: Record<string, number>;
        maxWidth: number;
        /** クラスの名前とノートの文の 1 行の幅を測る関数（layoutMap の measureText と同じ） */
        measureText: MeasureText;
        /** 種類のラベルの 1 行の幅を測る関数 */
        measureLabel: MeasureText;
        /** 描いて測った、クラスの ID ごとの名前の行の数（無いクラスは見積もる） */
        nameLines?: Readonly<Record<string, number>>;
    };
}) => {
    classes: MapClassNode[];
    ends: MapClassEnd[];
    overrides: Record<string, MapOverride>;
};
