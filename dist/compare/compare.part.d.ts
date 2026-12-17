import type { CompareRow } from "./rows.ts";
/** 2 つの文を比べる範囲の見せ方 */
export type CompareMode = "tabs" | "side-by-side" | "inline";
/** 見せ方の値の並び（ボタンの並びの順） */
export declare const COMPARE_MODES: readonly ["tabs", "side-by-side", "inline"];
/** 部品設計『2つの文を比べる』の HTML を返却する。`shown` が無ければ 2 つの文を名前つきで順に出し、`shown` があれば見せ方のバーとその見せ方の中身を出す。`narrow` なら `data-narrow` を付ける。`collapse` が `closed`・`open` なら折り畳みに入れる */
export declare const renderCompare: ({ names, texts, sources, mode, shown, selected, rows, idPrefix, collapse, title, narrow, }: {
    /** 文ごとの名前の行内の HTML（エスケープ済み） */
    names: string[];
    /** 文ごとの中身の HTML */
    texts: string[];
    /** 文ごとの中身の Markdown と開始の行（0 から） */
    sources?: Array<{
        markdown: string;
        line: number;
    }>;
    /** マーカーの見せ方（既定 `tabs`） */
    mode?: CompareMode;
    /** 出している見せ方。省くと見せ方のバーを持たない */
    shown?: CompareMode;
    /** タブの見せ方で選んだ文の位置（省くとタブ名の並びを作らない） */
    selected?: number;
    /** 2 つの文の向かい合う組（`shown` が `side-by-side`・`inline` のとき） */
    rows?: CompareRow[];
    /** 中身の `id` の頭 */
    idPrefix?: string;
    /** 折り畳みに入れるかと既定の開閉（既定 `none`） */
    collapse?: "none" | "closed" | "open" | undefined;
    /** 折り畳みの見出し（既定は `比較（{名前を・で並べたもの}）`） */
    title?: string;
    /** 描く先の幅が狭いか（真なら横並びのボタンを出さず、タブの見せ方の切り替えをタブ名の並びの上の行へ移す） */
    narrow?: boolean;
}) => string;
