import { type LayoutSteps } from "../shared/layout-steps.logic.ts";
import type { MdmarkScrollPosition } from "../shared/scroll-position.logic.ts";
import { type MdmarkTableCellEditDetail } from "./mdmark-table.interact.ts";
import { type MdmarkTableColumn, type MdmarkTableEditCaret, type MdmarkTableFeatures, type MdmarkTableRow, type MdmarkTableRowProcessing, type MdmarkTableState } from "./mdmark-table.logic.ts";
export type { MdmarkTableCellEditDetail };
/** 行の押下のイベントの値 */
export type MdmarkTableRowClickDetail = {
    /** 押した行の行のキー */
    key: string;
};
/** 行の追加のイベントの値（`features.add.keyTitle` を持たないときは空のオブジェクト） */
export type MdmarkTableRowAddDetail = {
    /** 入力した行のキー */
    key?: string;
    /** 列のキーごとの入力欄の文字 */
    values?: Record<string, string>;
};
/** カスタム要素の名前 */
export declare const TABLE_ELEMENT_NAME = "mdmark-table";
/** HTMLElement の無い環境（Node）で読み込んでも失敗しない基底のクラス */
declare const BaseElement: typeof HTMLElement;
/** 列の定義と行のデータを代入すると、次のマイクロタスクで表か通知ブロックを描くカスタム要素 */
export declare class MdmarkTableElement extends BaseElement {
    #private;
    /** 並べ替え・絞り込み・ページ分けの担当（既定 `element`）。`app` は、アプリが処理した 1 ページ分の行を `rows` に、全てのページの行の数を `totalRows` に指定する */
    get rowProcessing(): MdmarkTableRowProcessing | undefined;
    set rowProcessing(value: MdmarkTableRowProcessing | undefined);
    /** アプリが行を処理する表の、絞り込んだ後の全てのページの行の数 */
    get totalRows(): number | undefined;
    set totalRows(value: number | undefined);
    /** 表を要素の高さに収め、表の中で縦と横にスクロールさせるか（既定 `false`） */
    get fill(): boolean | undefined;
    set fill(value: boolean | undefined);
    /** スクロール位置の扱い（`fill` の表のみ参照する）。`resetKey` が前に描いた値と違うと、縦の位置を先頭へ戻す */
    get scrollPosition(): MdmarkScrollPosition | undefined;
    set scrollPosition(value: MdmarkScrollPosition | undefined);
    /** 1 ページの行数。`undefined`・`null` は区切らない */
    get pageSize(): number | null | undefined;
    set pageSize(value: number | null | undefined);
    /** 編集を始めたときの入力位置（列の `editCaret` が優先。既定 `select`） */
    get editCaret(): MdmarkTableEditCaret | undefined;
    set editCaret(value: MdmarkTableEditCaret | undefined);
    /** 列の定義 */
    get columns(): MdmarkTableColumn[] | undefined;
    set columns(value: MdmarkTableColumn[] | undefined);
    /** 行のデータ */
    get rows(): MdmarkTableRow[] | undefined;
    set rows(value: MdmarkTableRow[] | undefined);
    /** 表の機能 */
    get features(): MdmarkTableFeatures | undefined;
    set features(value: MdmarkTableFeatures | undefined);
    /** 表の状態。代入するとその状態で描き直し、読み取ると今の状態を全てのキーで返却する（返却する値はコピー） */
    get state(): MdmarkTableState | undefined;
    set state(value: MdmarkTableState | undefined);
    /** その行を画面に入れてフォーカスを移す。表を描いていないときと無いキーは何もしない */
    focusRow(key: string): void;
    /** 登録する前に代入されていたプロパティを取り出してアクセサーへ設定し、描画を予約する */
    connectedCallback(): void;
    /** 操作を解除する（要素の中身とプロパティは残す） */
    disconnectedCallback(): void;
    /** 描画を次のマイクロタスクに 1 回だけ予約する */
    scheduleRender(): void;
    /** 描く処理が例外を投げた後に、付けた操作を解除して中を空にし、適用していた `state` を次の描画に残す */
    discard(): void;
    /** 指定を確認して、表か通知ブロックを描く処理を、レイアウトの書き込みと読み取りの工程に区切って返却する */
    renderNow(): LayoutSteps<void>;
}
/** 登録先に `mdmark-table` が登録されていなければ `MdmarkTableElement` を登録する */
export declare const defineTableElement: (registry: CustomElementRegistry) => void;
