/** 描く先の幅がこの値（rem）未満の間、横並びをインラインで出す */
export declare const COMPARE_NARROW_REM = 48;
/** 描き直した中身に本文と同じ記法の操作を付け、削除する関数を返却する */
export type AttachContent = (element: HTMLElement) => () => void;
/** 各 `mdmark-compare` を見せ方のボタンを持つ状態で描き直し、見せ方の切り替え・狭い幅での切り替え（`data-narrow`）・印刷の前後の切り替えを付ける。監視と受け取りを削除し、範囲を `render` の構造に戻す関数を返却する */
export declare const attachCompare: ({ root, options, }: {
    root: HTMLElement;
    options: {
        attach: AttachContent;
    };
}) => (() => void);
