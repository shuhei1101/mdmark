import type { RenderEnv } from "../render/parser.ts";
import { type ResolveIdLink } from "../render/sanitize.ts";
import type { MdmarkIndex } from "./index-shape.ts";
/** 説明の出所。相対パスの基準と、文字の扱いを決める（`index` は索引、`glossary` は用語集の表、`alias` はエイリアス） */
export type DescriptionSource = {
    kind: "index";
} | {
    kind: "glossary";
    docId: string;
} | {
    kind: "alias";
};
/** 描く説明 */
export type DescriptionValue = {
    /** 記載した説明。`glossary` では文字のみの意味 */
    text: string;
    /** `glossary` の、記法を保った意味 */
    markdown?: string | undefined;
    /** 出所 */
    source: DescriptionSource;
};
/** 説明を HTML にする関数 */
export type DrawDescription = (value: DescriptionValue) => string;
/** 描く文書と索引から、同じ出所の同じ値を 1 回のみ描く関数を返却する */
export declare const createDescriptionDrawer: ({ index, docId, resolveIdLink, }: {
    /** 索引 */
    index?: MdmarkIndex | undefined;
    /** 描く文書の `id` */
    docId?: string | undefined;
    /** `id:` のリンク先を URL に変える利用側の関数 */
    resolveIdLink?: ResolveIdLink | undefined;
}) => DrawDescription;
/** 描画の環境の説明を描く関数を返却する。無ければ作って `env` に入れ、1 回の描画の中で結果を共有する */
export declare const descriptionDrawerOf: (env: RenderEnv) => DrawDescription;
