/** 記載したリンク先から、出力するリンク先を返却する関数。リンクにしない場合は `undefined` を返却する */
export type ResolveValueHref = (href: string) => string | undefined;
/** 用語の意味・説明・コメントの本文を、範囲を絞った Markdown で描く。行内の要素のみで組み、文字は全てエスケープする。空白のみの値では空の文字を返却する */
export declare const renderMarkdownValue: ({ markdown, breaks, interactive, resolveHref, }: {
    /** 描く値 */
    markdown: string;
    /** 段落の中の 1 つの改行を改行として出すか（既定は空白にする） */
    breaks?: boolean | undefined;
    /** リンクとコードブロックにフォーカスできるか */
    interactive?: boolean | undefined;
    /** 記載したリンク先から、出力するリンク先を返却する関数。許可の検査はこの後に適用する */
    resolveHref?: ResolveValueHref | undefined;
}) => string;
