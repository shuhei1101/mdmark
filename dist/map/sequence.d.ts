import type { MapProblem } from "./spec.ts";
/** メッセージの矢印の記法 */
export type SequenceArrowName = "->" | "-->" | "->>" | "-->>" | "-x" | "--x" | "-)" | "--)" | "<<->>" | "<<-->>";
/** 矢印の見た目: 実線か点線と、矢じり（無し・塗り・×・非同期の開いた矢じり）と、両向きか */
export type SequenceArrowStyle = {
    dotted: boolean;
    head: "none" | "filled" | "cross" | "async";
    both: boolean;
};
/** 矢印の記法ごとの見た目。長い記法から順に照らす */
export declare const SEQ_ARROW_STYLES: Record<SequenceArrowName, SequenceArrowStyle>;
export type SequenceParticipant = {
    id: string;
    label: string;
    actor: boolean;
    /** `@{ "type": … }` の参加者の種類（`boundary`・`control`・`entity`・`database`・`collections`・`queue`） */
    type?: string;
};
export type SequenceMessage = {
    from: string;
    to: string;
    text: string;
    arrow: SequenceArrowName;
    /** 受け手を活性化する（+）・送り手の活性化を終える（-） */
    activation: "+" | "-" | undefined;
    /** 矢印の端の `()`（中央の参加者へのメッセージ）が付いた側 */
    central?: "from" | "to" | "both";
};
/** 複合フラグメントと rect。sections は else・and・option で分けた区間 */
export type SequenceFragment = {
    kind: "loop" | "alt" | "opt" | "par" | "critical" | "break" | "rect";
    label: string;
    depth: number;
    /** 区間ごとの、始まりのメッセージの番号（0 から）とラベル */
    sections: Array<{
        start: number;
        label: string;
    }>;
    start: number;
    /** 終わりのメッセージの番号（含まない） */
    end: number;
};
/** 注記。after はその前にあるメッセージの数 */
export type SequenceNote = {
    after: number;
    placement: "left" | "right" | "over";
    of: string[];
    text: string;
};
/** 活性化の区間（メッセージの番号。end を含む） */
export type SequenceActivation = {
    id: string;
    start: number;
    end: number;
    depth: number;
};
/** 参加者のまとまり（box 〜 end） */
export type SequenceBox = {
    label: string;
    color: string | undefined;
    members: string[];
};
/** parseSequence の戻り値 */
export type Sequence = {
    participants: SequenceParticipant[];
    messages: SequenceMessage[];
    fragments: SequenceFragment[];
    notes: SequenceNote[];
    activations: SequenceActivation[];
    boxes: SequenceBox[];
    autonumber: boolean;
    problems: MapProblem[];
};
/** `sequenceDiagram` の Mermaid を、参加者・メッセージ・ブロック・注記・活性化と読めない行の項目に読む */
export declare const parseSequence: (source: string) => Sequence;
