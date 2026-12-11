import { pairSideBySide } from "../diff/blocks.ts";
import { type DiffEngine } from "../diff/compute.ts";
/** 向かい合う 1 組のブロック。`before`・`after` は 1 つ目・2 つ目の文のブロックの HTML */
export type CompareRow = {
    kind: "same" | "change" | "add" | "del";
    /** 比べた単位 */
    unit: "block" | "line" | "row";
    before?: string;
    after?: string;
    /** `unit` が `line`・`row` の `change` で、2 つの文の行を 1 つにまとめた HTML */
    merged?: string;
};
/** 2 つのリストの項目の文字を 1 項目 1 行にして比べ、書き換えの対を `change`、残りを `same`・`add`・`del` の組にする */
export declare const pairListItems: ({ before, after, segmenter, engine, }: {
    before: HTMLElement;
    after: HTMLElement;
    segmenter: Intl.Segmenter | undefined;
    engine: DiffEngine;
}) => CompareRow[];
/** 2 つのコードブロックの行を比べ、`unit` が `line` の `change` の組にする */
export declare const pairCodeLines: ({ before, after, engine, }: {
    before: HTMLElement;
    after: HTMLElement;
    engine: DiffEngine;
}) => CompareRow;
/** 2 つの表の行を比べ、`unit` が `row` の `change` の組にする */
export declare const pairTableRows: ({ before, after, engine, }: {
    before: HTMLElement;
    after: HTMLElement;
    engine: DiffEngine;
}) => CompareRow;
/** 2 つの文を `pairSideBySide` でブロックの組にし、`change` の組をリストは項目、コードブロックは行、表は行の単位に分け直す */
export declare const pairCompareRows: (options: Parameters<typeof pairSideBySide>[0]) => CompareRow[];
