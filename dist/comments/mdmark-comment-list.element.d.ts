/** 一覧のコメント（`comments` の要素） */
export type MdmarkCommentListItem = {
    /** コメントの ID */
    id: string;
    /** 文書の ID */
    docId: string;
    /** 文書のタイトル */
    docTitle: string;
    /** 選んだ文字 */
    quote: string;
    /** 本文 */
    body: string;
    /** ISO 8601 の作成日時 */
    createdAt: string;
};
/** 選んだコメントへの操作（`actions` の要素） */
export type MdmarkCommentListAction = {
    /** 操作のキー */
    key: string;
    /** ボタンの文言 */
    label: string;
};
/** 選択のイベントの値 */
export type MdmarkCommentsSelectDetail = {
    /** 選択中のコメントの `id`（`comments` の順） */
    ids: string[];
};
/** 操作のイベントの値 */
export type MdmarkCommentsActionDetail = {
    /** 押した操作の `actions[].key` */
    action: string;
    /** 押したときの選択中のコメントの `id`（`comments` の順） */
    ids: string[];
};
/** 箇所への移動のイベントの値 */
export type MdmarkCommentLocateDetail = {
    /** 押したコメントの `id` */
    id: string;
};
/** 削除のイベントの値 */
export type MdmarkCommentDeleteDetail = {
    /** 削除を押したコメントの `id` */
    id: string;
};
/** カスタム要素の名前 */
export declare const COMMENT_LIST_ELEMENT_NAME = "mdmark-comment-list";
/** HTMLElement の無い環境（Node）で読み込んでも失敗しない基底のクラス */
declare const BaseElement: typeof HTMLElement;
/** 指定の誤り */
type ListIssue = {
    name: string;
    reason: string;
};
/** 要素に代入された指定を確認し、最初に見つけた誤り（指定の名前と内容と修正方法）を返却する */
export declare const checkCommentList: (spec: {
    comments: unknown;
    selected: unknown;
    actions: unknown;
    emptyText: unknown;
}) => ListIssue | undefined;
/** コメントを代入すると、次のマイクロタスクで文書ごとにまとめた一覧か通知ブロックを描き、一覧の操作をイベントで送信するカスタム要素 */
export declare class MdmarkCommentListElement extends BaseElement {
    #private;
    /** コメント */
    get comments(): MdmarkCommentListItem[] | undefined;
    set comments(value: MdmarkCommentListItem[] | undefined);
    /** 選択中のコメントの `id`。読み取ると今の選択のコピー（`comments` の順、無い ID を除く）を返却する */
    get selected(): string[];
    set selected(value: string[]);
    /** 選んだコメントへの操作 */
    get actions(): MdmarkCommentListAction[];
    set actions(value: MdmarkCommentListAction[]);
    /** 空のときの文言 */
    get emptyText(): string | undefined;
    set emptyText(value: string | undefined);
    /** 登録する前に代入されていた自身のプロパティを取り出してアクセサーへ設定し、受け取りを付けて描画を予約する */
    connectedCallback(): void;
    /** 受け取りを解除する。プロパティと中身は残し、ページへ戻すと描き直す */
    disconnectedCallback(): void;
    /** 描画を次のマイクロタスクに 1 回だけ予約する */
    scheduleRender(): void;
    /** 指定を確認し、誤りがあれば通知ブロックを、無ければ一覧を描く */
    renderNow(): void;
    /** 押した要素の種類で、箇所への移動・操作・修正の開始・保存・取り消し・削除を実行する */
    handleClick(event: MouseEvent): void;
    /** チェックボックスで選択を切り替え、`mdmark-comments-select` を 1 回送信する */
    handleChange(event: Event): void;
    /** 入力欄の Esc は「キャンセル」と同じ処理をする */
    handleKeydown(event: KeyboardEvent): void;
}
/** 登録先に `mdmark-comment-list` が登録されていなければ `MdmarkCommentListElement` を登録する */
export declare const defineCommentListElement: (registry: CustomElementRegistry) => void;
export {};
