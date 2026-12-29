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
/** 参加者の名前の行の数（箱の文字の幅で自動で折り返した行を含む） */
export declare const participantLineCount: ({ label, drawn, }: {
    label: string;
    /** 描いて測った行の数（測っていない名前は `undefined`） */
    drawn: number | undefined;
}) => number;
/** 並び順・閉じたブロック・中だけを描くブロックから、表示する参加者と行を返す */
export declare const sequenceRows: ({ sequence, view, participantLines, }: {
    sequence: Sequence;
    view: SequenceView;
    /** 参加者の ID ごとの、描いて測った名前の行の数 */
    participantLines?: Readonly<Record<string, number>>;
}) => {
    participants: string[];
    rows: SequenceRow[];
    headRows: number;
};
/** ノートの行の数（ノートの文字の幅で自動で折り返した行を含む） */
export declare const noteLineCount: ({ note, width, drawn, }: {
    note: SequenceNote;
    width: number;
    /** 描いて測った行の数（測っていないノートは `undefined`） */
    drawn: number | undefined;
}) => number;
/** 表示する行の上下の位置。文字が全て 1 行の図は、`firstY` から `rowH` ずつの位置になる */
export declare const sequenceRowTops: ({ sequence, rows, firstY, rowH, noteLinesOf, }: {
    sequence: Sequence;
    rows: SequenceRow[];
    /** 最初の行の位置 */
    firstY: number;
    /** 1 行の間隔 */
    rowH: number;
    /** ノートの番号ごとの行の数 */
    noteLinesOf: (note: number) => number;
}) => number[];
