/** 図の部品が定義から出した要素だけが持てる要素。文書に記載したものは取り除く */
export declare const DIAGRAM_ONLY_TAGS: Set<string>;
/** 画像の `src` と動画の `poster` に許す `data:` URL（書き出しが埋める画像）: 画像の種類と base64 と、配色ごとの画像のフラグメントだけ */
export declare const DATA_IMAGE_PATTERN: RegExp;
/** 本文のリンクと同じ許可（`SANITIZE_OPTIONS` の `allowedSchemes` のスキームか、スキームを持たない相対 URL）に該当する URL か */
export declare const isAllowedUrl: (url: string) => boolean;
/** `id:` で始まるリンク先（`id:` を含む値）を開く URL に変える、利用側の関数 */
export type ResolveIdLink = (ref: string) => string | undefined;
/** `id:` で始まるリンク先を利用側の関数で URL に変え、許可する URL だけを返却する（関数が無い・文字を返却しない・例外を投げる・許可しない URL のときは undefined） */
export declare const resolveIdHref: ({ href, resolveIdLink, }: {
    href: string;
    resolveIdLink: ResolveIdLink | undefined;
}) => string | undefined;
/** 埋め込んだ HTML の `style` に残す宣言: 名前と、値の許可の正規表現。値に `url(`・`expression(`・単位 `vw`・`vh` を含むものは、ここに該当しても落とす */
export declare const EMBED_STYLES: ReadonlyArray<{
    name: RegExp;
    value: RegExp;
}>;
/** 埋め込んだ HTML の要素の `style` から、`EMBED_STYLES` の宣言だけを残して `名前:値` を `;` でつないだ値にする。残る宣言が無ければ空の文字。postcss を使用しない */
export declare const filterEmbeddedStyle: (style: string) => string;
/** 埋め込んだ HTML の中の、図の部品の配置場所を預ける要素と、そのマーカーの属性。`sanitizeEmbedded` が残し、呼ぶ側が図の部品の HTML に戻す */
export declare const EMBED_PART_TAG = "mdmark-part";
export declare const EMBED_PART_ATTRIBUTE = "data-part";
/** 文字を `onText` に指定しない要素（用語の下線を付けない場所） */
export declare const TEXT_FILTER_SKIP_TAGS: Set<string>;
/** 許可していない要素のうち、中身の文字ごと落とす要素（sanitize-html の既定と同じ） */
export declare const EMBEDDED_NON_TEXT_TAGS: string[];
/** 埋め込んだ HTML の中身を落とす: `script` 要素・`on` で始まる属性・`javascript:` の URL・許していない `style` の宣言を落とし、`button` は `type="button"` で残す。`onText` は本文の文字（エスケープ済み。`a`・`code`・`pre`・`button`・見出しの中を除く）を受け、置き換える HTML を返却する。`keepClasses` が真なら、記載した人の class を記法の class を除いて残す */
export declare const sanitizeEmbedded: ({ html, onText, keepClasses, }: {
    html: string;
    onText: (text: string) => string;
    keepClasses?: boolean;
}) => string;
/** 許可していないものを落とした HTML を返却する。`nonce` と同じマーカーを持つ要素は mdmark が記法から出したものとして、記法の class・`data-*`・`id` などを残す。そのうち `sanitizeEmbedded` が記載した人の class を残した要素は、class を絞らない */
export declare const sanitize: ({ html, nonce, }: {
    html: string;
    nonce: string;
}) => string;
/** 部品『Markdownの値』が出力する要素・class・属性のみを残す。属性の文字列で受け取った値の HTML を、描く側で配置する前に適用する */
export declare const sanitizeValueHtml: (html: string) => string;
