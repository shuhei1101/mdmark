import type { StateCore } from "markdown-it";
import { type DrawDescription } from "./description.ts";
import { type Dictionary } from "./dictionary.ts";
/** 本文の文字を辞書の単語で区切った 1 つ分: 文字のままの部分と、単語に下線を付けてツールチップを配置した HTML */
export type TermSegment = {
    kind: "text";
    content: string;
} | {
    kind: "tip";
    html: string;
};
/** 用語・文書の別名に下線を、やめた言い方にマーカーを付けた場所（付けたら、同じ範囲の同じ単語には付けない）。やめた言い方は用語の下線とは別に、言い方ごとに数える */
export type SeenTerms = {
    terms: Set<string>;
    docs: Set<string>;
    avoided: Set<string>;
};
/** 描いた説明の HTML を受け取り、代わりに出す文字列を返却する関数 */
export type HoldHtml = (html: string) => string;
/** 文字を辞書の単語で区切る。同じ用語・文書は `seen` にあれば付けず、付けたら `seen` に追加する。ツールチップの `id` は `nextTipId` が決める。単語が 1 つも該当しなければ文字 1 つだけを返却する */
export declare const termSegments: ({ text, dictionary, nonce, ownPath, seen, nextTipId, draw, hold, }: {
    /** 照合する文字 */
    text: string;
    /** 辞書 */
    dictionary: Dictionary;
    /** 描く文書の索引のパス（関連文書のリンクの基準） */
    ownPath: string | undefined;
    /** すでに下線を付けた用語・文書 */
    seen: SeenTerms;
    /** 次のツールチップの `id` */
    nextTipId: () => string;
    /** mdmark が出した要素のマーカーの値 */
    nonce: string;
    /** 意味と説明を描く関数 */
    draw: DrawDescription;
    /** 描いた説明の HTML を、許可の検査から外して保留する関数。省くとそのまま出す */
    hold?: HoldHtml | undefined;
}) => TermSegment[];
/** `glossary` か `backlinks` がオンなら、本文の文字を辞書の単語と照合し、該当した単語を単語とツールチップの組に置き換える */
export declare const termsRule: (state: StateCore) => void;
