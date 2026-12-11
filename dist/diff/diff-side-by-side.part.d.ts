/** 左右に並べる差分の 1 行（向かい合う 1 組のブロック）。`before`・`after` はブロックを描いた HTML */
export type SideBySideRow = {
    kind: "same" | "change" | "add" | "del";
    before?: string;
    after?: string;
};
/** 部品設計『左右に並べる差分』の HTML 文字列を返却する。広い幅の 2 列と狭い幅の 1 列の 2 つの並びを描き、CSS がどちらかを隠す。`printPair` が真なら、印刷では描く先が狭くても 2 列を出す */
export declare const renderDiffSideBySide: ({ rows, idPrefix, printPair, before, after, }: {
    /** `heading` は列の見出しの文字（行内の HTML）。省くと `前: {label}` */
    before: {
        label: string;
        heading?: string;
    };
    /** `heading` は列の見出しの文字（行内の HTML）。省くと `後: {label}` */
    after: {
        label: string;
        heading?: string;
    };
    rows: SideBySideRow[];
    /** 列の見出しの `id` の頭（差分の場所の `id`） */
    idPrefix: string;
    /** 印刷で 2 列の並びを出すか（既定 `false`） */
    printPair?: boolean;
}) => string;
