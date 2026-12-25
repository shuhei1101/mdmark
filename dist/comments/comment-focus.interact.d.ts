import type { MdmarkComment } from "./spec.ts";
/** マーカーと、付いたコメント */
type MarkedComments = ReadonlyMap<HTMLElement, MdmarkComment[]>;
/** フォーカスを記録するために参照する、付けたコメントの状態 */
type CaptureOptions = {
    /** マーカーと、付いたコメント */
    marked: MarkedComments;
    /** 開いている入力欄か吹き出し（`mark` は吹き出しを開いたマーカー） */
    popover?: {
        element: HTMLElement;
        mark?: HTMLElement;
    } | undefined;
    /** コメントのボタンと、選んだ箇所のボタンの並び */
    controls: HTMLElement[];
    /** 入力欄を開いた範囲か、今選んでいる範囲 */
    quoted?: Range | undefined;
};
/** 付け直しの前に記録する、マーカーのコメントの並びとフォーカスの場所 */
export type CommentFocusRecord = {
    /** フォーカスを戻すマーカーのコメントの `id`（入力欄とボタンがフォーカスを持つ場合は空の配列） */
    ids: string[];
    /** 全てのマーカーのコメントの `id` を、本文に出る順に重なりなく並べた配列 */
    order: string[];
    /** マーカーか選んだ文字を含むブロック */
    block: HTMLElement | undefined;
};
/** 要素をフォーカスできるようにして、スクロールせずにフォーカスを移す */
export declare const focusBlock: (block: HTMLElement | null | undefined) => void;
/** マーカー・吹き出し・入力欄・ボタンのどれかがフォーカスを持てば、対応するマーカーのコメントかブロックを記録する */
export declare const captureCommentFocus: (options: CaptureOptions) => CommentFocusRecord | undefined;
/** 同じコメント、次、前、先頭のマーカーの順に移し、マーカーが無ければブロック、ブロックも無ければ要素へ移す（待つ間に利用者が別の要素へ移していれば何もしない） */
export declare const restoreCommentFocus: ({ root, marked, record: { ids, order, block }, }: {
    root: HTMLElement;
    marked: MarkedComments;
    record: CommentFocusRecord;
}) => void;
export {};
