import { type DrawCommentBody } from "./comment.part.ts";
import { type CommentFocusRecord } from "./comment-focus.interact.ts";
import { type MdmarkCommentDraft, type MdmarkCommentStore, type MdmarkSelectionAction } from "./spec.ts";
/** `attachComments` の Promise の値 */
export type CommentsController = {
    /** マーカーを削除して文字を元に戻し、配置した要素と受け取りを解除する。2 回目以降は何もしない */
    detach: () => void;
    /** `load` をもう一度呼んでマーカーをもう一度付ける */
    reload: () => Promise<void>;
    /** その `id` のコメントのマーカーへ移って強調し、移れたかを返却する */
    focus: (id: string) => boolean;
    /** マーカー・吹き出し・入力欄・ボタンのフォーカスの場所を記録する。`detach` より先に呼ぶ */
    captureFocus: () => CommentFocusRecord | undefined;
    /** 記録に対応するマーカーかブロックへフォーカスを戻す */
    restoreFocus: (record: CommentFocusRecord) => void;
};
/** コメントの部品のモジュール（`dist/comments.js`）が export する関数 */
export type CommentsPartModule = {
    /** `mountComments` と `mount` が呼ぶ */
    attachComments: (options: {
        root: HTMLElement;
        store: MdmarkCommentStore;
        docId: string;
        drawBody: DrawCommentBody;
        reveal?: (element: HTMLElement) => void;
        margin?: boolean;
        closeOnEvent?: boolean;
        onQuote?: CommentQuoteHandler;
        matchIgnore?: string;
        selectionActions?: Array<MdmarkSelectionAction & {
            svg?: string;
        }>;
        onSelectionAction?: SelectionActionHandler;
    }) => Promise<CommentsController>;
};
/** ボタンを押したときに入力欄を開かずに選んだ箇所を受け取る関数 */
export type CommentQuoteHandler = (draft: Omit<MdmarkCommentDraft, "body">) => void;
/** 選んだ箇所のボタンを押したときに、ボタンの `id` と選んだ箇所を受け取る関数 */
export type SelectionActionHandler = (detail: Omit<MdmarkCommentDraft, "body"> & {
    id: string;
}) => void;
/** 枠を箇所の下に配置し、下に収まらなければ上に配置し、左右は画面の中に収める */
export declare const placePopover: ({ element, rect, }: {
    /** 配置する枠 */
    element: HTMLElement;
    /** 箇所の矩形 */
    rect: DOMRect;
}) => void;
/** 読み込んだコメントにマーカーを付け、文字の選び・ボタン・入力欄・吹き出しの操作を付け、削除する関数を返却する */
export declare const attachComments: ({ root, store, docId, drawBody, reveal, margin, closeOnEvent, onQuote, matchIgnore, selectionActions, onSelectionAction, }: {
    /** 範囲の要素 */
    root: HTMLElement;
    /** 読み込みと保存の関数 */
    store: MdmarkCommentStore;
    /** 対象の ID */
    docId: string;
    /** 本文を描く関数 */
    drawBody: DrawCommentBody;
    /** マーカーを囲む閉じたセクションと行の詳細を開く */
    reveal?: (element: HTMLElement) => void;
    /** 余白のマーカーを配置するか（既定 `false`） */
    margin?: boolean;
    /** 保存・修正・削除の関数の戻り値を待たずに閉じ、表示を変えないか（既定 `false`。コメントのカスタム要素だけが `true` を指定する） */
    closeOnEvent?: boolean;
    /** ボタンを押したときに入力欄を開かずに選んだ箇所を受け取る（`externalForm` のコメントのカスタム要素だけが指定する） */
    onQuote?: CommentQuoteHandler;
    /** 箇所を探す前に、空白のほかに除外する文字。省くと除外しない */
    matchIgnore?: string;
    /** コメントのボタンの直後に並べる選んだ箇所のボタン（`svg` は探したアイコン。コメントのカスタム要素だけが指定する） */
    selectionActions?: Array<MdmarkSelectionAction & {
        svg?: string;
    }>;
    /** 選んだ箇所のボタンを押したときに、ボタンの `id` と選んだ箇所を受け取る */
    onSelectionAction?: SelectionActionHandler | undefined;
}) => Promise<CommentsController>;
