import type { StateCore, Token } from "markdown-it";
import { type Mark } from "../render/marks.ts";
import type { RenderEnv } from "../render/parser.ts";
/** markdown-it の `env` を `RenderEnv` として取り出す。mdmark の描画の外から渡されたときは例外を投げる */
export declare const renderEnvOf: (env: unknown) => RenderEnv;
/** mdmark が作ったトークンの `meta` を、`is` で型を確認して取り出す。合わなければ作りの誤りとして例外を投げる */
export declare const metaOf: <T>({ token, is, }: {
    token: Token;
    is: (meta: unknown) => meta is T;
}) => T;
/** 解析の環境を取り出す */
export declare const envOf: (state: StateCore) => RenderEnv;
/** 記法の機能がオンか */
export declare const featureOn: ({ state, name, }: {
    state: StateCore;
    name: string;
}) => boolean;
/** mdmark が出した要素としてマーカーを付けた HTML を、`html_block` のトークンにする。`source` を指定すると、その `map`（元の行）を写す */
export declare const ownBlock: ({ state, html, source, }: {
    state: StateCore;
    html: string;
    source?: Token | undefined;
}) => Token;
/** タブの中身の境目: タブの先頭（`start`）・中身の間（`between`）・タブの終わり（`end`） */
export type TabBoundary = "start" | "between" | "end";
/** `ownBlock` と同じ HTML のトークンに、タブの中身の境目の目印を付ける */
export declare const tabBoundaryBlock: ({ state, html, source, boundary, }: {
    state: StateCore;
    html: string;
    boundary: TabBoundary;
    source?: Token | undefined;
}) => Token;
/** タブの中身の境目のトークンなら、その境目を返却する */
export declare const tabBoundaryOf: (token: Token | undefined) => TabBoundary | undefined;
/** マーカーのトークンなら、そのマーカーを返却する */
export declare const markOf: (token: Token | undefined) => Mark | undefined;
/** `openIndex` のマーカーに対する閉じのマーカーの位置を返却する。無ければ `-1` */
export declare const findClose: ({ tokens, openIndex, name, }: {
    tokens: Token[];
    openIndex: number;
    name: string;
}) => number;
/** `open` に対応する閉じのトークンの位置を、階層で探す */
export declare const findNestedClose: ({ tokens, openIndex, }: {
    tokens: Token[];
    openIndex: number;
}) => number;
/** インライン要素の文字（タグを除いたもの）を集める */
export declare const textOf: (token: Token) => string;
