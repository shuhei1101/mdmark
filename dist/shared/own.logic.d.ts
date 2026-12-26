/** 中身を持つ部品に中身の代わりに指定し、記法がこの前後で HTML を分ける文字列。Markdown に現れない制御文字だけで作る */
export declare const SLOT_MARKER = "\0mdmark-slot\0";
/** 部品の HTML の全ての開始タグに `data-mdmark-own="{nonce}"` を追加する。閉じタグと文字はそのまま */
export declare const markOwn: ({ html, nonce, }: {
    html: string;
    nonce: string;
}) => string;
/** `SLOT_MARKER` の位置で部品の HTML を分ける（差し込みインターフェースが n 個なら n + 1 個に分かれる） */
export declare const splitSlots: (html: string) => string[];
/** 許可の検査が要らない HTML を `held` に保留し、検査の後に `restoreHeld` が戻す位置のマーカーを返却する */
export declare const holdHtml: ({ html, held, nonce, }: {
    /** 保留する HTML。文字をエスケープし、リンク先を検査したもののみを指定する */
    html: string;
    /** 保留した HTML の並び。末尾に追加する */
    held: string[];
    /** 描くごとに作るマーカーの値 */
    nonce: string;
}) => string;
/** `holdHtml` のマーカーを、保留した HTML に戻す */
export declare const restoreHeld: ({ html, held, nonce, }: {
    html: string;
    held: readonly string[];
    nonce: string;
}) => string;
