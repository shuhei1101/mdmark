import type { Sequence } from "./sequence.ts";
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
