import type { MdmarkComment, MdmarkCommentDraft } from "./spec.ts";
/** 下書きの `prefix`・`suffix` に取る文字の上限 */
export declare const CONTEXT_CHARS = 32;
/** コメントを付けない場所: この中の選びにはボタンを出さない */
export declare const COMMENT_EXCLUDED = "input, textarea, pre, code, .mdmark-view-switch, .mdmark-view-board, .mdmark-filter-drawer, .mdmark-comment-mark, .mdmark-comment-popover, .mdmark-comment-add, .mdmark-comment-orphans";
/** 選んだ文字の始まりと終わりが同じ 1 つに入っていればコメントを付けられるブロック */
export declare const COMMENT_BLOCKS = "p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote";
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
    /** `text` の中の、箇所にしない範囲 */
    blocked: TextRange[];
};
/** `root` の中の、`TEXT_EXCLUDED` に入らない文字のセクションを順に集め、つないだ文字とセクションごとの始まりの位置を返却する */
export declare const commentText: (root: HTMLElement) => CommentText;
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
/** 本文の文字の中で、コメントごとに箇所を探し、同じ箇所のコメントをまとめ、見つからないものを分ける */
export declare const locateComments: ({ text, comments, matchIgnore, blocked, }: {
    /** 本文の文字 */
    text: string;
    /** 箇所にしない範囲（`commentText` の `blocked`）。省くと、全ての文字を箇所にできる */
    blocked?: TextRange[] | undefined;
    /** 読み込んだコメント */
    comments: MdmarkComment[];
    /** 比べる前に、空白のほかに除外する文字。省くと除外しない */
    matchIgnore?: string | undefined;
}) => {
    anchors: CommentAnchor[];
    orphans: MdmarkComment[];
};
export {};
