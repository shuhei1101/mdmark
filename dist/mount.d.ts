import { type MdmarkCommentStore } from "./comments/spec.ts";
import { type MdmarkConfig } from "./config.ts";
import { type DiffMode, type DiffSource } from "./diff/source.ts";
import type { MdmarkAlias } from "./knowledge/aliases.ts";
import type { MdmarkIndex } from "./knowledge/index-shape.ts";
import type { MdmarkReferences } from "./knowledge/references.ts";
import { renderDocument } from "./render/index.ts";
import type { ResolveIdLink } from "./render/sanitize.ts";
import type { MdmarkIconNode } from "./shared/icon-node.logic.ts";
/** `mount` の `rendered` に指定する、`renderDocument` の戻り値のうち `mount` が使用する項目 */
export type MdmarkRendered = Pick<RenderedDocument, "html" | "features" | "page" | "paramDefinitions" | "extensionDefinitions">;
/** `mount` の第 2 引数 */
export type MountOptions = {
    /** 描く Markdown。`rendered` を指定しないとき必須 */
    markdown?: string;
    /** 書き出しが `render` と同じ処理で描いた結果。指定すると Markdown を描かず、その HTML を要素に入れて操作を付ける。`html` はもう一度サニタイズしない */
    rendered?: MdmarkRendered;
    /** `rendered` で描いた文書の Markdown のコピーとエクスポートのボタンが使用する純粋な Markdown。省くとボタンを配置しない */
    pureMarkdown?: string;
    /** 描く文書の、設定ファイルのフォルダからの相対パス（`render` の `path` と同じ） */
    path?: string;
    /** 利用側の設定。省いたキーには既定を適用する */
    config?: MdmarkConfig | undefined;
    /** 索引。省くと索引の用語と関連文書を出さない */
    index?: MdmarkIndex;
    /** 描く文書の索引の `id`。索引に無い `id` は省いたのと同じ */
    docId?: string;
    /** 読者が変えた部品の状態を sessionStorage に保つ文書のキー。空でない文字列のときだけ、同じページの同じキーの `mount` で状態を戻す。省くか空の文字列なら保たない */
    documentKey?: string;
    /** `collectReferences` の戻り値。省くと、関連文書の一覧は索引の `related` だけから出し、他の文書の用語集の表の用語を照合しない */
    references?: MdmarkReferences;
    /** `buildAliases` が作ったエイリアス。`glossary` がオンのとき、名前と別名に下線と種類ごとのツールチップを付ける。使用できないエイリアス（`env` を含む）は照合せず、通知ブロックも出さない */
    aliases?: MdmarkAlias[];
    /** 差分の取り出し元。指定すると描いた文書に差分を開く UI を付ける。指定するときは `docId` も要る */
    diffSource?: DiffSource;
    /** 差分の出し方。`button`（既定）は「変更表示」を押してから差分の行を出し、`open` は描いた時点で押した状態にし、`blocks` は描いた文書のブロックを追加と削除の色で塗り分け、`side-by-side` は「変更表示」を押してから前と後を描いた本文を左右に並べる。`diffSource` を指定しないときは使用しない。知らない値は `button` にする */
    diffMode?: DiffMode;
    /** 「変更表示」のボタンとリビジョンの選択を配置するか（既定 `true`）。`false` のときは配置せず、描いた時点で一番新しいリビジョンとその 1 つ前の差分を出す。真偽値でない値は `true` にする。`diffSource` を指定しないときと `diffMode` が `blocks` のときは使用しない */
    diffControls?: boolean;
    /** コメントの読み込みと保存の関数。`comments` の機能がオンのときだけ使用する。指定するときは `docId` も要る */
    commentStore?: MdmarkCommentStore | undefined;
    /** 比較元の Markdown。指定すると、本文の中で比較元から変えたブロックを `blocks` と同じ色で塗り分ける。`null` と省いたときは色分けしない */
    baseMarkdown?: string | null;
    /** `+columns` の表で列の表示を切り替えるたびに呼ぶ */
    onColumnsChange?: ((event: MdmarkColumnsChange) => void) | undefined;
    /** 再生のボタンで再生のダイアログを開くたびと、本文の `autoplay` の動画・音声が初めて画面に入った時に呼び、再生を始めるかを返却する関数。`false` を返却するか例外を投げると、再生を始めない。省くと再生を始める */
    mediaAutoplay?: (() => boolean) | undefined;
    /** 取り込む文書の表。キーは描く文書のフォルダからのパス。省くと include のマーカーを取り込み先が無い警告にする */
    includes?: Record<string, string>;
    /** まとめていない名前のアイコンの形状の表。表に無い名前は jsDelivr から読み込む */
    icons?: Record<string, MdmarkIconNode>;
    /** `id:` で始まるリンク先（`id:` を含む値）を開く URL に変える関数。本文のリンクと map のノードのリンクに使用する。省くと、`id:` のリンク先を許可しないリンク先として扱う */
    resolveIdLink?: ResolveIdLink | undefined;
    /** 1 つの改行を `<br />` として描くか（既定 `false`） */
    breaks?: boolean | undefined;
    /** 見出しの `id` とアンカーを出し、URL の `#ID` を追うか（既定 `true`）。`false` のときは本文の目次も出さない。`rendered` の HTML は書き換えない */
    headingIds?: boolean | undefined;
};
/** `onColumnsChange` が受け取る列の表示 */
export type MdmarkColumnsChange = {
    /** 本文の中の `+columns` の表の出現順（0 から。削除したブロックの中の表は数えない） */
    tableIndex: number;
    /** 隠している列の見出しの文字（列の順） */
    hidden: string[];
};
/** `mount` の戻り値 */
export type MountHandle = {
    /** 本文だけを再描画する。設定は `mount` に指定したものを使用する。`baseMarkdown` を指定すると比較元を差し替え、`null` で削除する。`includes` を指定すると取り込む文書の表を差し替える。`destroy` の後は何もしない */
    update: (options: {
        markdown: string;
        baseMarkdown?: string | null;
        includes?: Record<string, string>;
    }) => void;
    /** 要素の中を空にして class `mdmark` とテーマの属性を削除し、印刷の受け取りを解除する。2 回目以降は何もしない */
    destroy: () => void;
    /** 本文を再描画せずにコメントを再読み込みし、マーカーをもう一度付けてから解決する。コメントを付けていないときと `destroy` の後は解決する */
    reloadComments: () => Promise<void>;
    /** その `id` のコメントのマーカーへ移って強調する。マーカーが無い `id` と `destroy` の後は何もしない */
    focusComment: (id: string) => void;
    /** 完了を待たずに始めた描画の処理が、全て終わったら解決する。reject しない。待つ間に再描画した場合は最後の描画まで待ち、`destroy` の後は解決する */
    whenDrawn: () => Promise<void>;
};
/** Markdown を描いた結果 */
type RenderedDocument = ReturnType<typeof renderDocument>;
/** 比較元が文字列か `null` か `undefined` かを確認し、違えば `baseMarkdown` を含む `TypeError` を投げる */
export declare const checkBaseMarkdown: (value: unknown) => asserts value is string | null | undefined;
/** 要素の中に文書を描き、記法の操作を付け、外部ライブラリと拡張のマーカーを描かせ、ビューとコメントの部品を付け、印刷の受け取りを付けて、再描画と片付けの関数を返却する。`diffSource` か `commentStore` を指定して `docId` が無いとき、`commentStore`・`baseMarkdown`・`onColumnsChange`・`mediaAutoplay`・`breaks`・`headingIds` が合わないときは、何も描かずに `TypeError` を投げる */
export declare const mount: ({ el, ...opts }: MountOptions & {
    el: HTMLElement;
}) => MountHandle;
/** `renderForMount` の第 2 引数（開いたときに `mount` に指定するのと同じ値） */
export type RenderForMountOptions = {
    /** 利用側の設定。省いたキーには既定を適用する */
    config?: MdmarkConfig;
    /** 索引 */
    index?: MdmarkIndex | undefined;
    /** 描く文書の索引の `id` */
    docId?: string | undefined;
    /** 参照の表 */
    references?: MdmarkReferences | undefined;
    /** エイリアス */
    aliases?: MdmarkAlias[] | undefined;
    /** 取り込む文書の表。描いた結果と純粋な Markdown の両方に取り込む */
    includes?: Record<string, string> | undefined;
    /** まとめていない名前のアイコンの形状の表 */
    icons?: Record<string, MdmarkIconNode> | undefined;
    /** 描く文書の、設定ファイルのフォルダからの相対パス */
    path?: string;
};
/** `mount` が `markdown` を描くのと同じ処理で描き、`rendered` に指定する描いた結果と `pureMarkdown` に指定する純粋な Markdown を返却する（DOM を使用しない） */
export declare const renderForMount: ({ markdown, ...opts }: RenderForMountOptions & {
    markdown: string;
}) => Promise<{
    rendered: MdmarkRendered;
    pureMarkdown: string;
}>;
export {};
