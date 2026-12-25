import { type FocusContent } from "../shared/focus-target.interact.ts";
/** 行の要素の種類ごとの、行の中で探すセレクター */
declare const ROW_CONTROLS: {
    readonly check: '.mdmark-comment-list-check input[type="checkbox"]';
    readonly main: "button.mdmark-comment-list-main";
    readonly edit: 'button[data-item-action="edit"]';
    readonly delete: 'button[data-item-action="delete"]';
    readonly restore: "button[data-restore]";
    readonly editor: "textarea.mdmark-comment-list-textarea";
    readonly save: 'button[data-item-action="save"]';
    readonly cancel: 'button[data-item-action="cancel"]';
};
/** 行の要素の種類 */
type RowControl = keyof typeof ROW_CONTROLS;
/** スロットの種類 */
declare const SLOT_NAMES: readonly ["lead", "body", "footer"];
type SlotName = (typeof SLOT_NAMES)[number];
/** 一覧の中でフォーカスを持つ要素の場所 */
export type CommentListFocusPlace = {
    kind: "row";
    id: string;
    control: RowControl;
} | {
    kind: "slot";
    id: string;
    name: SlotName;
    content: FocusContent;
}
/** 操作のボタン（`actions[].key`） */
 | {
    kind: "action";
    key: string;
} | {
    kind: "selectAll";
}
/** どの種類でもない要素 */
 | {
    kind: "list";
};
/** 描き直しの前に記録する、行の並びとフォーカスの場所 */
export type CommentListFocusRecord = {
    /** 行のコメントの `id` の、文書のまとまりをまたいだ上からの並び */
    order: string[];
    /** フォーカスの場所 */
    place: CommentListFocusPlace;
};
/** 行の並びと、フォーカスを持つ要素の場所を記録する */
export declare const captureCommentListFocus: (root: HTMLElement) => CommentListFocusRecord | undefined;
/** 同じ行、次、前、先頭の行の同じ種類の要素へ移し、無ければ一覧へ移す（スロットの中身を入れた後に呼ぶ） */
export declare const restoreCommentListFocus: ({ root, record, }: {
    root: HTMLElement;
    record: CommentListFocusRecord;
}) => void;
export {};
