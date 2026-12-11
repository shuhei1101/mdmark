/** CSS 変数 `--mdmark-table-code-wrap-max`・`--mdmark-table-code-wrap-start` を整数として取得できないときに使用する値 */
export declare const CODE_WRAP_DEFAULTS: {
    readonly max: 32;
    readonly start: 16;
};
/** 描いた表のセルの中の、最大の文字数より長い行内のコードを、区切った部分の `span` と `wbr` に差し替える */
export declare const wrapTableCodes: (root: HTMLElement) => void;
