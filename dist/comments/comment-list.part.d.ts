/** `renderCommentList` の `comments` の要素 */
export type CommentListEntry = {
    /** コメントの ID */
    id: string;
    /** 文書の ID。同じ値のコメントを 1 つのまとまりにする（無いコメントは文書に紐付かないまとまりに並べる） */
    docId?: string | undefined;
    /** まとまりの見出しに出す文書のタイトル */
    docTitle?: string | undefined;
    /** 選んだ文字（無いコメントは引用を出さない） */
    quote?: string | undefined;
    /** コメントの本文 */
    body: string;
    /** ISO 8601 の作成日時（`time` の `datetime`） */
    createdAt: string;
    /** 利用者の言語の書式にした作成日時（`time` の中の文字） */
    createdAtText: string;
    /** コメントを付けた箇所の場所（無いコメントは場所を出さない） */
    location?: string | undefined;
};
/** 部品設計『コメントの一覧』の HTML を返却する。ブラウザと Node で同じ出力になる */
export declare const renderCommentList: ({ comments, actions, editing, emptyText, removed: removedProp, selected: selectedProp, leadSlots, bodySlots, footerSlots, unanchoredTitle, quoteLines, id: idProp, }: {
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
    /** 文書に紐付かないまとまりの見出し */
    unanchoredTitle?: string | undefined;
    /** 元に戻す行で描くコメントの `id` */
    removed?: string[] | undefined;
    /** 行の頭のスロットを配置するか */
    leadSlots?: boolean | undefined;
    /** 本文のスロットを配置するか */
    bodySlots?: boolean | undefined;
    /** 本文の下のスロットを配置するか */
    footerSlots?: boolean | undefined;
    /** 一覧の中の選んだ文字を切る行数 */
    quoteLines?: number | undefined;
}) => string;
