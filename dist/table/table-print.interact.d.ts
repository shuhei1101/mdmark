import { type LayoutSteps } from "../shared/layout-steps.logic.ts";
/** 印刷の間に付けたものを取り除く関数 */
type Cleanup = () => void;
/** コンテナクエリ・`contain-intrinsic-inline-size`・`adoptedStyleSheets` の全てに対応するブラウザかを返却する */
export declare const supportsPrintStack: () => boolean;
/** 印刷で折り返す列（長文の列と、長い単語かリンクを持つ列）の今の並びの位置を返却する */
export declare const printBreakColumns: ({ table, wrapper, columnCount, }: {
    /** 表 */
    table: HTMLTableElement;
    /** 表の囲み（`div.mdmark-table`） */
    wrapper: HTMLElement;
    /** 列の数 */
    columnCount: number;
}) => Set<number>;
/** 表を印刷と同じ条件にして、表の組みに必要な幅（px。端数は切り上げる）を測る処理を返却する。折り返す列の class は先に付けておく */
export declare const measurePrintWidth: (table: HTMLTableElement) => LayoutSteps<number>;
/** `printStackRules` の規則をルートの `adoptedStyleSheets` の末尾に加え、取り除く関数を返却する */
export declare const addPrintStackRules: ({ root, widths, }: {
    /** 表の属するルート */
    root: Document | ShadowRoot;
    /** 表ごとの必要な幅（px） */
    widths: number[];
}) => Cleanup;
/** 印刷の前に要素の中の表を測って紙の幅に収める属性と規則を付け、印刷の後に取り除く受け取りを `window` に付け、削除する関数を返却する。受け取りは登録した順に呼ばれるため、閉じた範囲を開く受け取りと表を描き直す受け取りより後に付ける */
export declare const attachTablePrint: (root: HTMLElement) => (() => void);
export {};
