import { type CommentAnchor, type CommentText } from "./anchor.ts";
import type { MdmarkComment } from "./spec.ts";
/** 1 つの範囲に付いたコメントのまとまり */
export type CommentGroup = {
    /** 範囲を見分ける値（`{始まり}:{終わり}`） */
    key: string;
    /** 最初のコメントの `quote` */
    quote: string;
    /** 付いたコメント（`load` が返却した順） */
    comments: MdmarkComment[];
};
/** 付けたマーカーの操作 */
export type CommentMarks = {
    /** 本文に出る順の、マーカーと、持つコメント（まとまりの順、まとまりの中は `load` の順） */
    marked: ReadonlyMap<HTMLElement, MdmarkComment[]>;
    /** 箇所にマーカーを付ける。先に `clear` を呼んでから集めた本文の文字を指定する */
    apply: (args: {
        anchors: CommentAnchor[];
        collected: CommentText;
    }) => void;
    /** マーカーを中の文字に戻し、線の状態も初期に戻す */
    clear: () => void;
    /** その `id` のコメントの本文を書き換える */
    update: (comment: {
        id: string;
        body: string;
    }) => void;
    /** その `id` のコメントを全てのマーカーから除き、コメントが残らないマーカーを中の文字に戻す */
    remove: (id: string) => void;
    /** マーカーが持つコメントのまとまり。取り除いたマーカーは空の配列 */
    groupsOf: (mark: HTMLElement) => CommentGroup[];
    /** 持つコメントの組み合わせが同じマーカー（本文に出る順。先頭が Tab で止まるマーカー） */
    sameAs: (mark: HTMLElement) => HTMLElement[];
    /** その `id` のコメントを持つマーカー（本文に出る順。先頭は必ず Tab で止まるマーカー） */
    withId: (id: string) => HTMLElement[];
    /** 吹き出しを開いているマーカーを記録し、線と `aria-expanded` を合わせる */
    setOpened: (mark: HTMLElement | undefined) => void;
    /** 強調するコメントを記録し、線を合わせる */
    setFocused: (id: string | undefined) => void;
    /** 強調しているコメントの `id` */
    focusedId: () => string | undefined;
};
/** 文字のセクションの中の範囲と、その範囲を含む箇所 */
type Piece = {
    node: Text;
    from: number;
    to: number;
    anchors: CommentAnchor[];
};
/** 箇所の境界と文字のセクションの境界で文字を区切り、区切りごとに、持つ箇所を返却する */
export declare const splitAnchors: ({ anchors, collected, }: {
    /** `locateComments` の箇所 */
    anchors: CommentAnchor[];
    /** `commentText` の本文の文字 */
    collected: CommentText;
}) => Piece[];
/** `root` の中のマーカーを付ける・取り除く・書き換える操作を返却する */
export declare const createCommentMarks: (root: HTMLElement) => CommentMarks;
export {};
