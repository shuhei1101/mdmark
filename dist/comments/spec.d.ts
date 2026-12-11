/** `save` に指定する、まだ `id` の無いコメント */
export type MdmarkCommentDraft = {
    /** 選んだ文字（前後の空白を落とす） */
    quote: string;
    /** 選んだ文字の直前の本文の文字 */
    prefix: string;
    /** 選んだ文字の直後の本文の文字 */
    suffix: string;
    /** コメントの本文（前後の空白を落とす） */
    body: string;
};
/** 保存したコメント。`MdmarkCommentDraft` に `id` を追加したもの */
export type MdmarkComment = MdmarkCommentDraft & {
    /** 保存先が付けた ID */
    id: string;
};
/** 利用側が記載する、コメントの読み込みと保存 */
export type MdmarkCommentStore = {
    /** 対象のコメントを返却する */
    load: (target: {
        docId: string;
    }) => Promise<MdmarkComment[]>;
    /** 下書きを保存し、`id` を付けたコメントを返却する */
    save: (target: {
        docId: string;
        comment: MdmarkCommentDraft;
    }) => Promise<MdmarkComment>;
    /** コメントの本文を書き換える。持つときだけ吹き出しに「編集」を出す */
    update?: (target: {
        docId: string;
        id: string;
        body: string;
    }) => Promise<void>;
    /** コメントを削除する。持つときだけ吹き出しに「削除」を出す */
    remove?: (target: {
        docId: string;
        id: string;
    }) => Promise<void>;
};
/** `mountComments` の Promise の値 */
export type MdmarkCommentsHandle = {
    /** マーカーを削除して文字を元の並びに戻し、ボタン・入力欄・吹き出し・一覧と `document` の受け取りを解除する。2 回目以降は何もしない */
    destroy: () => void;
};
/** `<mdmark-comments>` の `selectionActions` の 1 件 */
export type MdmarkSelectionAction = {
    /** ボタンの ID。`mdmark-selection-action` の `detail.id` で通知する */
    id: string;
    /** ボタンの名前。`aria-label` と `title` に入れる */
    label: string;
    /** アイコンの名前。配布物にまとめたアイコン → Lucide のモジュールの順に探す */
    icon: string;
};
/** `load`・`save` が返却した値が `MdmarkComment` の構造かを返却する */
export declare const isComment: (value: unknown) => value is MdmarkComment;
/** 読み込みと保存の関数が `load`・`save` の関数を持ち、`update`・`remove` を持つなら関数かを確認し、合わなければ `name` を含む `TypeError` を投げる */
export declare const checkCommentStore: ({ store, name, }: {
    store: unknown;
    name: string;
}) => void;
/** `mountComments` の引数を確認し、合わなければ誤った引数の名前を含む `TypeError` を投げる */
export declare const checkCommentOptions: (options: unknown) => asserts options is {
    el: HTMLElement;
    store: MdmarkCommentStore;
    docId: string;
    matchIgnore?: string;
};
/** `selectionActions` に代入した値から正しい指定の要素を指定の順に取り出し、最初の誤りの指定の名前を返却する */
export declare const checkSelectionActions: (value: unknown) => {
    actions: Array<MdmarkSelectionAction & {
        index: number;
    }>;
    error?: string;
};
