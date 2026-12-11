import type { Direction, Flowchart } from "./flowchart.ts";
import type { MapOverride } from "./layout.ts";
import { type MapStateLoop, type MapStateShape } from "./map.part.ts";
import { type MermaidStyles } from "./mermaid-style.ts";
import type { MapProblem } from "./spec.ts";
/** 状態の種類（開始・終了は `[*]`、分岐は `<<choice>>`、並行の分岐と合流は `<<fork>>`・`<<join>>`） */
export type StateKind = "state" | "start" | "end" | "choice" | "fork";
/** 状態（parent は入れ子の状態の ID） */
export type StateNode = {
    id: string;
    label: string;
    kind: StateKind;
    parent: string | undefined;
};
/** 入れ子の状態 */
export type StateComposite = {
    id: string;
    title: string;
    parent: string | undefined;
    direction: Direction | undefined;
};
/** 遷移（id は記載順の `t{番号}`） */
export type StateTransition = {
    id: string;
    from: string;
    to: string;
    label: string | undefined;
};
/** 注記（id は記載順の `n{番号}`） */
export type StateNote = {
    id: string;
    of: string;
    side: "left" | "right";
    text: string;
};
/** parseStateDiagram の戻り値 */
export type StateDiagram = {
    direction: Direction;
    states: StateNode[];
    composites: StateComposite[];
    transitions: StateTransition[];
    notes: StateNote[];
    /** `readMermaidStyles` が読み取った状態の色 */
    styles: MermaidStyles;
    problems: MapProblem[];
};
/** 注記のノードの種類の名前（構成図の入力のクラス） */
export declare const STATE_NOTE_CLASS = "note";
/** `stateDiagram-v2`・`stateDiagram` の Mermaid を、状態・入れ子の状態・遷移・注記と読めない行の項目に読む */
export declare const parseStateDiagram: (source: string) => StateDiagram;
/** 状態をノード、入れ子の状態をグループ、遷移を線、注記を破線でつないだノードにした構成図の入力と、同じ状態への遷移 */
export declare const stateToFlowchart: (diagram: StateDiagram) => {
    chart: Flowchart;
    loops: StateTransition[];
};
/** 部品『mapの状態遷移図』に指定する形状・同じ状態への遷移と、ノードの大きさ・上に空ける高さの上書き */
export declare const statePartInputs: ({ chart, loops, }: {
    chart: Flowchart;
    loops: StateTransition[];
}) => {
    shapes: Record<string, MapStateShape>;
    loops: MapStateLoop[];
    overrides: Record<string, MapOverride>;
};
