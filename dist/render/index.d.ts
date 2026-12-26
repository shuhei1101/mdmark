import { type MdmarkConfig, type PageSettings, type ResolvedConfig } from "../config.ts";
import type { MdmarkParamDefinition } from "../diagram/definition.ts";
import type { MdmarkAlias } from "../knowledge/aliases.ts";
import { type MdmarkIndex } from "../knowledge/index-shape.ts";
import type { MdmarkReferences } from "../knowledge/references.ts";
import type { MdmarkIconNode } from "../shared/icon-node.logic.ts";
import type { CollectedWarning } from "../shared/syntax-warning.syntax.ts";
import { type ResolveIdLink } from "./sanitize.ts";
export type { CollectedWarning } from "../shared/syntax-warning.syntax.ts";
/** 本文の HTML と、文書のマーカーで決まった機能のオン・オフ */
export type RenderedDocument = {
    /** 本文の HTML 文字列 */
    html: string;
    /** 文書のマーカーを重ねて決まった機能のオン・オフ */
    features: Record<string, boolean>;
    /** 範囲で記載した拡張のマーカーから読み込んだ部品の定義。マーカーの場所の `data-mdmark-definition` の番号で参照する。出力の HTML には残さない */
    extensionDefinitions: unknown[];
    /** 描いた操作できる部品の定義。文書の中の並びの順。出力の HTML には残さない */
    paramDefinitions: MdmarkParamDefinition[];
    /** 本文に配置した記載の警告を、警告を配置した順に並べたもの */
    warnings: CollectedWarning[];
    /** 文書の先頭の page のマーカーから読み込んだページの設定 */
    page: PageSettings;
    /** 文書の注記の定義の ID（注記の機能がオフなら空） */
    annotationIds: string[];
};
/** Markdown を本文の HTML にし、文書のマーカーで決まった機能のオン・オフと一緒に返却する */
export declare const renderDocument: ({ index: indexOption, references, docId: docIdOption, config, aliases, includes, icons, resolveIdLink, path, breaks, headingIds, markdown, }: {
    /** Markdown */
    markdown: string;
    /** 既定を適用した設定 */
    config: ResolvedConfig;
    /** 索引。構造の合わない文書・用語は除いて使用する */
    index?: MdmarkIndex | undefined;
    /** 描く文書の索引の `id`。索引に無い `id` は省いたのと同じ */
    docId?: string | undefined;
    /** 参照の表 */
    references?: MdmarkReferences | undefined;
    /** エイリアス。そのまま入れ、使用できるものへの絞り込みは `buildDictionary` が行う */
    aliases?: MdmarkAlias[] | undefined;
    /** 取り込む文書の表。キーは描く文書のフォルダからのパス */
    includes?: Record<string, string> | undefined;
    /** まとめていない名前のアイコンの形状の表 */
    icons?: Record<string, MdmarkIconNode> | undefined;
    /** `id:` で始まるリンク先を URL に変える関数 */
    resolveIdLink?: ResolveIdLink | undefined;
    /** 描く文書の、設定ファイルのフォルダからの相対パス。エイリアスの行から描く用語集の表の詳細のリンク先を解くのに使用する */
    path?: string | undefined;
    /** 1 つの改行を `<br />` にするか（既定 `false`） */
    breaks?: boolean | undefined;
    /** 見出しの ID とアンカーを出すか（既定 `true`） */
    headingIds?: boolean | undefined;
}) => RenderedDocument;
/** `render` と同じ設定の当て方で描き、描いたときに配置する記載の警告を HTML にせずに返却する */
export declare const collectWarnings: ({ markdown, config, }: {
    markdown: string;
    config?: MdmarkConfig;
}) => CollectedWarning[];
/** `breaks`・`headingIds` が指定されて真偽値でないときに、その名前を含む `TypeError` を投げる */
export declare const checkRenderFlags: ({ breaks, headingIds, }: {
    breaks?: unknown;
    headingIds?: unknown;
}) => void;
/** 画面を持たずに Markdown を本文の HTML 文字列にする。`breaks`・`headingIds` が真偽値でないときは `TypeError` を投げる */
export declare const render: ({ markdown, ...opts }: {
    markdown: string;
    config?: MdmarkConfig;
    index?: MdmarkIndex;
    docId?: string;
    /** 省くと、関連文書の一覧は索引の `related` だけから出し、他の文書の用語集の表の用語を照合しない */
    references?: MdmarkReferences;
    /** `buildAliases` が作ったエイリアス。省くと、エイリアスを照合しない */
    aliases?: MdmarkAlias[];
    /** 取り込む文書の表。省くと、include のマーカーを取り込み先が無い警告にする */
    includes?: Record<string, string>;
    /** まとめていない名前のアイコンの形状の表。省くと、そのアイコンは中が空の要素にする */
    icons?: Record<string, MdmarkIconNode>;
    /** `id:` で始まるリンク先（`id:` を含む値）を開く URL に変える関数。省くと、`id:` のリンク先を許可しないリンク先として扱う */
    resolveIdLink?: ResolveIdLink | undefined;
    /** 描く文書の、設定ファイルのフォルダからの相対パス。エイリアスの行から描く用語集の表の詳細のリンク先を解くのに使用する */
    path?: string;
    /** 1 つの改行を `<br />` にするか（既定 `false`） */
    breaks?: boolean | undefined;
    /** 見出しの ID とアンカーを出すか（既定 `true`） */
    headingIds?: boolean | undefined;
}) => string;
