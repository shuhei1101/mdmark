import { type FetchHead, type ImportIconModule } from "../inline-icons.ts";
import type { TimeoutLimit } from "../shared/timeout.logic.ts";
import { type MdmarkComment, type MdmarkCommentDraft, type MdmarkSelectionAction } from "./spec.ts";
/** コメントの編集のイベントの値 */
export type MdmarkCommentEditDetail = {
    /** 編集したコメントの `id` */
    id: string;
    /** 確定した本文 */
    body: string;
};
/** コメントの削除のイベントの値 */
export type MdmarkCommentRemoveDetail = {
    /** 削除するコメントの `id` */
    id: string;
};
/** 選んだ箇所のイベントの値 */
export type MdmarkCommentQuoteDetail = Omit<MdmarkCommentDraft, "body">;
/** 選んだ箇所のボタンのイベントの値 */
export type MdmarkSelectionActionDetail = MdmarkCommentQuoteDetail & {
    /** 押したボタンの `id` */
    id: string;
};
/** 探したアイコンの svg を付けた選んだ箇所のボタン（見つからなければ `svg` を持たない） */
type ResolvedAction = MdmarkSelectionAction & {
    svg?: string;
};
/** 選んだ箇所のボタンの指定ごとに、アイコンの名前を配布物にまとめたアイコン → Lucide のモジュールの順に探して svg を付け、Lucide に無い名前を返却する */
export declare const resolveActionIcons: ({ actions, limit, importModule, fetchHead, }: {
    /** `checkSelectionActions` の `actions` */
    actions: Array<MdmarkSelectionAction & {
        index: number;
    }>;
    /** アイコンの読み込みの上限 */
    limit: TimeoutLimit;
    /** モジュールを読み込む関数（省くと `findIconNode` の既定） */
    importModule?: ImportIconModule;
    /** `HEAD` を送信する関数（省くと `findIconNode` の既定） */
    fetchHead?: FetchHead;
}) => Promise<{
    buttons: ResolvedAction[];
    missing: Array<{
        index: number;
        name: string;
    }>;
}>;
/** カスタム要素の名前 */
export declare const COMMENTS_ELEMENT_NAME = "mdmark-comments";
/** HTMLElement の無い環境（Node）で読み込んでも失敗しない基底のクラス */
declare const BaseElement: typeof HTMLElement;
/** 付いたコメントを代入すると、子の本文にコメントの操作を付け直し、保存・編集・削除をイベントで送信するカスタム要素 */
export declare class MdmarkCommentsElement extends BaseElement {
    #private;
    /** 付いたコメント */
    get comments(): MdmarkComment[] | undefined;
    set comments(value: MdmarkComment[] | undefined);
    /** 吹き出しに「編集」を出すか */
    get editable(): boolean;
    set editable(value: boolean);
    /** 吹き出しに「削除」を出すか */
    get removable(): boolean;
    set removable(value: boolean);
    /** コメントのボタンを押しても入力欄を開かず、選んだ箇所を `mdmark-comment-quote` で送信するか */
    get externalForm(): boolean;
    set externalForm(value: boolean);
    /** 箇所を探す前に、空白のほかに除外する文字。省くと除外しない */
    get matchIgnore(): string | undefined;
    set matchIgnore(value: string | undefined);
    /** 本文を選んだときにコメントのボタンの直後に並べる、アイコンだけのボタン。省くと出さない */
    get selectionActions(): MdmarkSelectionAction[] | undefined;
    set selectionActions(value: MdmarkSelectionAction[] | undefined);
    /** 登録する前に代入されていたプロパティを取り出してアクセサーへ設定し、付け直しを予約する */
    connectedCallback(): void;
    /** マーカーを削除して文字を元に戻し、`document` の受け取りを解除する */
    disconnectedCallback(): void;
    /** その `id` のコメントの最初のマーカーへ、囲む閉じたセクション・タブ・行の詳細・`details` を開いて移り、移れたかを返却する。付け直しを待つ間は、終わってから移る */
    focusComment(id: string): Promise<boolean>;
    /** 付け直しを次のマイクロタスクに 1 回だけ予約する */
    scheduleAttach(): void;
    /** 付け直しを終え、続く付け直しが無ければ、待っている移動の要求を解決する */
    attachNow(): Promise<void>;
}
/** 登録先に `mdmark-comments` が登録されていなければ `MdmarkCommentsElement` を登録する */
export declare const defineCommentsElement: (registry: CustomElementRegistry) => void;
export {};
