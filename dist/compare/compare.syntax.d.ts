import type { StateCore, Token } from "markdown-it";
import type { Mark } from "../render/marks.ts";
import { type CollapseMode } from "../shared/collapse.logic.ts";
import { type CompareMode } from "./compare.part.ts";
/** 比べる文の数 */
export declare const COMPARE_TEXT_COUNT = 2;
/** マーカーの設定から既定の見せ方（無ければ `tabs`）と折り畳みの指定を読み込む */
export declare const readCompareOptions: (mark: Mark) => {
    mode: CompareMode;
    collapse: CollapseMode;
    title?: string;
};
/** 範囲（`from` から `to` の前まで）の中で最初に出る見出しの階層の `heading_open` の位置を、文の区切りとして返却する */
export declare const splitCompareTexts: ({ tokens, from, to, }: {
    tokens: Token[];
    from: number;
    to: number;
}) => number[];
/** コアルール。`compare` がオンなら、`compare` の範囲を見出しで 2 つの文に区切って部品にする */
export declare const buildCompare: (state: StateCore) => void;
