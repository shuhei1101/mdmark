import type { Sequence, SequenceNote } from "./sequence.ts";
/** 参加者の名前・ノート・ブロックのタイトル・区切りの、2 行目からの 1 行の高さ */
export declare const SEQUENCE_TEXT_LINE = 18;
/** シーケンス図の表示する 1 行 */
export type SequenceRow = {
    kind: "message";
    message: number;
} | {
    kind: "collapsed";
    fragment: number;
    count: number;
} | {
    kind: "fragment";
    fragment: number;
} | {
    kind: "section";
    fragment: number;
    section: number;
} | {
    kind: "note";
    note: number;
} | {
    kind: "gap";
};
/** シーケンス図の見せ方 */
export type SequenceView = {
    order: string[];
    collapsed: number[];
    entered: number | undefined;
};
/** 並び順・閉じたブロック・中だけを描くブロックから、表示する参加者と行を返す */
export declare const sequenceRows: ({ sequence, view, }: {
    sequence: Sequence;
    view: SequenceView;
}) => {
    participants: string[];
    rows: SequenceRow[];
    headRows: number;
};
/** 表示する行の上下の位置。文字が全て 1 行の図は、`firstY` から `rowH` ずつの位置になる */
export declare const sequenceRowTops: ({ sequence, rows, firstY, rowH, noteWidthOf, }: {
    sequence: Sequence;
    rows: SequenceRow[];
    /** 最初の行の位置 */
    firstY: number;
    /** 1 行の間隔 */
    rowH: number;
    /** ノートの文字の幅 */
    noteWidthOf: (note: SequenceNote) => number;
}) => number[];
