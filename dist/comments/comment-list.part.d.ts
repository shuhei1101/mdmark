/** `renderCommentList` の `comments` の要素 */
export type CommentListEntry = {
    /** コメントの ID */
    id: string;
    /** 文書の ID。同じ値のコメントを 1 つのまとまりにする */
    docId: string;
    /** まとまりの見出しに出す文書のタイトル */
    docTitle: string;
    /** 選んだ文字 */
    quote: string;
    /** コメントの本文 */
    body: string;
    /** ISO 8601 の作成日時（`time` の `datetime`） */
    createdAt: string;
    /** 利用者の言語の書式にした作成日時（`time` の中の文字） */
    createdAtText: string;
};
/** 部品設計『コメントの一覧』の HTML を返却する。ブラウザと Node で同じ出力になる */
export declare const renderCommentList: (props: {
    comments: CommentListEntry[];
    selected?: string[];
    actions?: Array<{
        key: string;
        label: string;
    }>;
    editing?: {
        id: string;
        value: string;
    };
    emptyText?: string;
    id: string;
}) => string;
