/** 外部ライブラリか拡張を読み込めないマーカーの場所、差分の取り出し元がリビジョンの一覧か本文を返却できない場所、またはまとめていないアイコンを読み込めない文書の先頭に配置する、通知ブロックの HTML を返却する */
export declare const renderNotice: ({ name, figure, source, reason, }: {
    /** 読み込めなかったマーカーの名前。`diff-content` では取り出せなかったリビジョンの説明（複数なら `「…」と「…」` の中身）。`diff-blocks`・`icons` では使用しない */
    name: string;
    /** 図のマーカーか（既定 `true`）。`diff-revisions`・`diff-content`・`diff-blocks`・`selection-actions` では使用しない */
    figure?: boolean;
    /** 読み込めなかったもの（既定 `library`） */
    source?: "library" | "extension" | "part" | "diff-revisions" | "diff-content" | "diff-blocks" | "icons" | "table-data" | "data" | "selection-actions";
    /** `table-data`・`data` の本文で、指定の名前に続ける誤りの内容と修正方法。`selection-actions` では使用しない */
    reason?: string;
}) => string;
