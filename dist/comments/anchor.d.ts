import type { MdmarkComment, MdmarkCommentDraft } from "./spec.ts";
/** 下書きの `prefix`・`suffix` に取る文字の上限 */
export declare const CONTEXT_CHARS = 32;
/** 選んだ最初と最後の文字がそれぞれ入っていればコメントを付けられるブロック */
export declare const COMMENT_BLOCKS = "p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, pre";
/** 本文の文字に数えない要素。この中の文字には、コメントを付けられない */
export declare const TEXT_EXCLUDED = "input, textarea, .mdmark-view-switch, .mdmark-view-board, .mdmark-filter-drawer, .mdmark-comment-popover, .mdmark-comment-add, .mdmark-comment-orphans, button, [role='status'], [role='alert'], [aria-live], output, dialog, .mdmark-code-bar, figure.mdmark-diagram, .mdmark-param, svg, [data-mdmark-slot], .mdmark-map, [data-mdmark-mermaid], details.map-collapse > summary, .mdmark-syntax-warning, [data-mdmark-icon-fallback], .mdmark-term-tip, .mdmark-fn-tip, .mdmark-tree-tip, .mdmark-visually-hidden, .mdmark-side-toc, pre.mdmark-raw, [data-mdmark-markdown] > pre, [data-mdmark-raw] > .mdmark-code-preview, .mdmark-table-count, .mdmark-table-pager, .mdmark-table-menu, .mdmark-table-menu-panel, .mdmark-table-settings, .mdmark-table-total, .mdmark-table-empty, .mdmark-copy-panel, .mdmark-diff";
/** 以前の規則で本文の文字に数えない要素。コードの文字を持たないコメントを探すのに使用する。値を変えると、保存済みのコメントが箇所を失う */
export declare const LEGACY_TEXT_EXCLUDED = "input, textarea, pre, code, .mdmark-view-switch, .mdmark-view-board, .mdmark-filter-drawer, .mdmark-comment-popover, .mdmark-comment-add, .mdmark-comment-orphans";
/** 本文の文字の中の範囲 */
type TextRange = {
    start: number;
    end: number;
};
/** 本文の文字と、文字のセクションごとの始まりの位置 */
export type CommentText = {
    /** 文字のセクションをつないだ本文の文字 */
    text: string;
    /** 文字のセクションと、`text` の中の始まりの位置 */
    nodes: Array<{
        node: Text;
        start: number;
    }>;
    /** `text` の中の、コメントの始まりと終わりにしない範囲 */
    blocked: TextRange[];
};
/** `root` の中の、`excluded` に入らない文字のセクションを順に集め、つないだ文字とセクションごとの始まりの位置を返却する */
export declare const commentText: ({ root, excluded, }: {
    /** 範囲の要素 */
    root: HTMLElement;
    /** 文字を数えない要素のセレクタ（既定 `TEXT_EXCLUDED`） */
    excluded?: string;
}) => CommentText;
/** 範囲の始まりと終わりを、本文の文字の位置で返却する */
export declare const spanOf: ({ collected, range, }: {
    /** 本文の文字 */
    collected: CommentText;
    /** 範囲 */
    range: Range;
}) => TextRange;
/** 本文の文字の中の位置から、今の文字のセクションの範囲を作る。位置が本文の文字の外なら `undefined` */
export declare const rangeOf: ({ collected, span, }: {
    /** 本文の文字 */
    collected: CommentText;
    /** 本文の文字の中の位置 */
    span: TextRange;
}) => Range | undefined;
/** 選んだ範囲の、空白を除いた最初と最後の文字のセクションを、どちらもコメントを付けられる場合のみ返却する */
export declare const selectedEnds: ({ root, range, }: {
    /** 範囲の要素 */
    root: HTMLElement;
    /** 選んだ範囲 */
    range: Range;
}) => {
    first: Text;
    last: Text;
} | undefined;
/** 範囲の文字と、範囲の前後の本文の文字から、コメントの下書きを作る */
export declare const draftFromRange: ({ root, range, body, }: {
    /** 範囲の要素 */
    root: HTMLElement;
    /** 選んだ範囲 */
    range: Range;
    /** コメントの本文 */
    body: string;
}) => MdmarkCommentDraft;
/** 本文の文字に付ける箇所と、そこに付くコメント */
export type CommentAnchor = {
    /** `text` の中の始まりの位置 */
    start: number;
    /** `text` の中の終わりの位置 */
    end: number;
    /** この箇所に付くコメント（保存の順） */
    comments: MdmarkComment[];
};
/** 空白と `ignore` の文字を除いた文字と、除いた文字のコード単位ごとの除く前の位置を返却する */
export declare const stripForMatch: ({ ignore, text: textOption, }: {
    /** 除く前の文字 */
    text: string;
    /** 空白のほかに除外する文字 */
    ignore: string;
}) => {
    text: string;
    positions: number[];
};
/** 本文の文字と以前の規則の文字の中で、コメントごとに箇所を探し、同じ箇所のコメントをまとめ、見つからないものを分ける */
export declare const locateComments: ({ current, legacy, comments, matchIgnore, }: {
    /** 本文の文字 */
    current: CommentText;
    /** 以前の規則の文字（`commentText` に `LEGACY_TEXT_EXCLUDED` を指定した結果） */
    legacy: CommentText;
    /** 読み込んだコメント */
    comments: MdmarkComment[];
    /** 比べる前に、空白のほかに除外する文字。省くと除外しない */
    matchIgnore?: string | undefined;
}) => {
    anchors: CommentAnchor[];
    orphans: MdmarkComment[];
};
export {};
