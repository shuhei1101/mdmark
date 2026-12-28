import { type DrawCommentBody } from "./comment.part.ts";
import type { CommentGroup } from "./marks.interact.ts";
import type { MdmarkCommentStore } from "./spec.ts";
/** `attachCommentActions` の戻り値 */
export type CommentActions = {
    /** 開いている入力欄か削除の確認を閉じる。閉じたか、確認で残したか、修正・削除を待っているなら真、どちらも開いていなければ偽を返却する */
    cancel: () => boolean;
    /** 吹き出しを閉じてよいか。書き換えた本文があれば破棄の確認を出す */
    canLeave: () => boolean;
    /** 修正・削除を待つ間は `busy`、本文を書き換えていれば `dirty`、ほかは `clean` */
    state: () => "clean" | "dirty" | "busy";
    /** 再読み込みで残した吹き出しに、読み込んだコメントを反映する */
    sync: (groups: CommentGroup[]) => void;
};
/** 開いた吹き出しのコメントごとの「編集」「削除」に、入力欄・削除の確認と `store.update`・`store.remove` の呼び出しを付け、開いている入力欄か削除の確認を扱う関数を返却する */
export declare const attachCommentActions: ({ bubble, groups, drawBody, store, docId, isActive, onUpdated, onRemoved, confirmDiscard, onEmpty, onLayout, closeOnEvent, }: {
    /** `renderCommentBubble` で開いた吹き出し */
    bubble: HTMLElement;
    /** 吹き出しに出したコメントのまとまり */
    groups: CommentGroup[];
    /** 本文を描く関数 */
    drawBody: DrawCommentBody;
    /** 読み込みと保存の関数 */
    store: MdmarkCommentStore;
    /** 対象の ID */
    docId: string;
    /** 付けたコメントがまだ削除されていないか */
    isActive: () => boolean;
    /** 修正できたときに通知する */
    onUpdated: (args: {
        id: string;
        body: string;
    }) => void;
    /** 削除できたときに通知し、同じマーカーに残るコメントのまとまりを受け取る */
    onRemoved: (id: string) => CommentGroup[];
    /** 書き換えた本文を破棄してよいかを確認する */
    confirmDiscard: () => boolean;
    /** 再読み込みで無くなったコメントを除き、1 件も残らなくなったときに通知する */
    onEmpty: () => void;
    /** 吹き出しの中を書き換えた後に、位置と並びのスクロールを調整し直させる */
    onLayout: () => void;
    /** 修正・削除の関数の戻り値を待たずに編集欄・削除の確認を閉じ、本文の表示を変えないか（既定 `false`） */
    closeOnEvent?: boolean;
}) => CommentActions;
