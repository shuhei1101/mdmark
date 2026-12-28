import type { MdmarkSelectionAction } from "./spec.ts";
/** 入力欄に出す通知し。`empty` は本文が空のまま保存したとき、`failed` は保存できなかったとき。`updateFailed`・`removeFailed` は吹き出しで修正・削除できなかったとき、`removeConfirm` は削除の確認の文 */
export declare const COMMENT_MESSAGES: {
    empty: string;
    failed: string;
    updateFailed: string;
    removeFailed: string;
    removeConfirm: string;
};
/** コメントのマーカーを指すスクリーンリーダーの説明の `id` */
export declare const COMMENT_HINT_ID = "mdmark-comment-hint";
/** 余白のマーカーのスクリーンリーダー向けの名前に添える、閉じた中の種類ごとの文言 */
export declare const CLOSED_LABELS: {
    readonly section: "閉じたセクションの中";
    readonly tab: "選ばれていないタブの中";
    readonly row: "閉じた行の詳細の中";
};
/** 箇所を包む、いちばん外側の閉じた要素の種類 */
export type CommentClosedKind = keyof typeof CLOSED_LABELS;
/** 入力欄の状態 */
export type CommentFormState = "idle" | "saving" | "empty" | "failed";
/** 削除の確認の状態 */
export type CommentRemoveState = "idle" | "removing" | "failed";
/** 入力した文字のままの本文から HTML を返却する関数。`dist/comments.js` は Markdown の処理を持たないため、呼ぶ側が指定する */
export type DrawCommentBody = (body: string) => string;
/** 「コメント」のボタンの HTML を返却する */
export declare const renderCommentButton: () => string;
/** コメントを記載して保存する入力欄の HTML を返却する */
export declare const renderCommentForm: ({ quote, body, state, id, }: {
    /** 選んだ文字 */
    quote: string;
    /** 本文の欄に入っている文字 */
    body?: string | undefined;
    /** 入力欄の状態（既定 `idle`） */
    state?: CommentFormState | undefined;
    /** 入力欄の要素の `id` の頭 */
    id: string;
}) => string;
/** コメントが付いた本文の文字を包むマーカーの HTML を返却する */
export declare const renderCommentMark: ({ text, expanded, focused, overlap, interactive, joinStart, joinEnd, }: {
    /** 包む本文の文字 */
    text: string;
    /** 吹き出しを開いているか（既定 `false`） */
    expanded?: boolean;
    /** `focusComment` で移ったマーカーか（既定 `false`） */
    focused?: boolean;
    /** 2 件以上のコメントを持つか（既定 `false`） */
    overlap?: boolean;
    /** 持つコメントの組み合わせが同じマーカーのうち、本文で最初のものか（既定 `true`）。偽なら Tab で止めない */
    interactive?: boolean;
    /** 直前のマーカーと線をつなぐか（既定 `false`） */
    joinStart?: boolean;
    /** 直後のマーカーと線をつなぐか（既定 `false`） */
    joinEnd?: boolean;
}) => string;
/** 吹き出しのコメント 1 件の `li` の HTML を、本文の表示・入力欄・削除の確認のどれかで返却する */
export declare const renderCommentItem: ({ body, drawBody, id, canEdit, canRemove, edit, confirm, }: {
    /** コメントの本文 */
    body: string;
    /** 本文を描く関数 */
    drawBody: DrawCommentBody;
    /** コメントの `id` */
    id?: string | undefined;
    /** 「編集」を配置するか */
    canEdit?: boolean | undefined;
    /** 「削除」を配置するか */
    canRemove?: boolean | undefined;
    /** 入力欄にするときの本文の欄の文字・状態・通知を指す `id` */
    edit?: {
        draft: string;
        state: CommentFormState;
        fieldId: string;
    } | undefined;
    /** 削除の確認を出すときの状態 */
    confirm?: {
        state: CommentRemoveState;
    } | undefined;
}) => string;
/** 吹き出しのタイトル。まとまりが 1 つなら選んだ文字、2 つ以上なら件数を出す（エスケープしない） */
export declare const commentBubbleTitle: (groups: Array<{
    quote: string;
    count: number;
}>) => string;
/** 吹き出しの、同じ範囲のコメントのまとまりの HTML を返却する */
export declare const renderCommentGroup: ({ quote, items, id, labelled, }: {
    /** 選んだ文字 */
    quote: string;
    /** `li` の HTML */
    items: string;
    /** 先頭の文字の `id` */
    id: string;
    /** 先頭の文字を出すか（まとまりが 2 つ以上か） */
    labelled: boolean;
}) => string;
/** マーカーの下に開く、その箇所に付いたコメントの本文を並べた吹き出しの HTML を返却する */
export declare const renderCommentBubble: ({ quote, bodies, drawBody, ids, groups, canEdit, canRemove, editIndex, draft, editState, confirmIndex, removeState, id, }: {
    /** 選んだ文字（まとまりが 2 つ以上なら最初のまとまりのもの） */
    quote: string;
    /** 付いたコメントの本文（まとまりの順、まとまりの中は保存した順） */
    bodies: string[];
    /** 本文を描く関数 */
    drawBody: DrawCommentBody;
    /** コメントの `id`（`bodies` と同じ順） */
    ids?: string[];
    /** 同じ範囲のコメントのまとまり。`bodies` を先頭から `count` 件ずつ区切る。省くと 1 つにまとめる */
    groups?: Array<{
        quote: string;
        count: number;
    }> | undefined;
    /** 「編集」を配置するか */
    canEdit?: boolean;
    /** 「削除」を配置するか */
    canRemove?: boolean;
    /** 入力欄にするコメントの位置 */
    editIndex?: number | undefined;
    /** 入力欄の本文の欄の文字（既定はそのコメントの本文） */
    draft?: string | undefined;
    /** 入力欄の状態（既定 `idle`） */
    editState?: CommentFormState | undefined;
    /** 削除の確認を出すコメントの位置 */
    confirmIndex?: number | undefined;
    /** 削除の確認の状態（既定 `idle`） */
    removeState?: CommentRemoveState | undefined;
    /** 本文の欄の通知を指す `id` の頭（既定 `mdmark-comment-edit`） */
    id?: string;
}) => string;
/** 箇所が見つからないコメントを、選んだ文字と本文の組で並べた一覧の HTML を返却する。空なら空の文字 */
export declare const renderCommentOrphans: ({ comments, id, drawBody, }: {
    /** 箇所が見つからないコメント */
    comments: Array<{
        quote: string;
        body: string;
    }>;
    /** タイトルの `id` */
    id: string;
    /** 本文を描く関数 */
    drawBody: DrawCommentBody;
}) => string;
/** 本文の右の余白の列に、コメントの箇所の行の高さで配置するボタンの HTML を返却する */
export declare const renderCommentMarker: ({ quote, count, current, closed, }: {
    /** 行の最初の箇所の選んだ文字 */
    quote: string;
    /** 同じ行の箇所の、異なる範囲の数（既定 1） */
    count?: number;
    /** 箇所のうち吹き出しを開いているものがあるか（既定 `false`） */
    current?: boolean;
    /** 箇所を包む、いちばん外側の閉じた要素の種類 */
    closed?: CommentClosedKind;
}) => string;
/** 本文を選んだときにコメントのボタンの右に並べる、利用側が指定したアイコンだけのボタンの並びの HTML を返却する */
export declare const renderSelectionActions: ({ actions, wrapped, }: {
    /** 指定の順のボタン。`svg` は探したアイコン（見つからなければ持たない） */
    actions: Array<MdmarkSelectionAction & {
        svg?: string;
    }>;
    /** コメントのボタンの下に折り返して並べるか（既定 `false`） */
    wrapped?: boolean;
}) => string;
