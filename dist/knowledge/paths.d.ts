/** mdmark の記法で記載する文書のファイル名の末尾 */
export declare const MARK_MARKDOWN_SUFFIX = ".mark.md";
/** `.` と空の要素を除き、`/` で区切ったパスにそろえる（`./a//b.md` → `a/b.md`） */
export declare const normalizePath: (path: string) => string;
/** パスのファイル名から最後の拡張子を除いたもの（`使い方/guide.md` → `guide`） */
export declare const fileTitle: (path: string) => string;
/** 文書の `path` を基準に、本文のリンクの `href` を索引のファイルからのパスにする。参照にしないリンクは `undefined` */
export declare const resolveLink: ({ fromPath, href, }: {
    fromPath: string;
    href: string;
}) => string | undefined;
/** 描く文書の `path` から参照先の `path` を指す相対パスを作る。描く文書の `path` が無ければ参照先のまま */
export declare const relativeHref: ({ fromPath, toPath, }: {
    fromPath: string | undefined;
    toPath: string;
}) => string;
/** パスが mdmark の記法で記載する文書（`MARK_MARKDOWN_SUFFIX` で終わる）か */
export declare const isMarkMarkdown: (path: string) => boolean;
/** `basePath` の文書（無ければ索引のファイル）を基準に記載したリンク先を、`ownPath` の文書からのリンク先にする。URL と `/` で始まるパスは変えず、`?`・`#` 以降はそのまま付ける */
export declare const rebaseHref: ({ href, basePath, ownPath, }: {
    href: string;
    basePath: string | undefined;
    ownPath: string | undefined;
}) => string;
