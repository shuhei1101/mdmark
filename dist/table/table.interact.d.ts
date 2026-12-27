import type { TablePinMode } from "../config.ts";
import type { MdmarkColumnsChange } from "../mount.ts";
import { type LayoutSteps } from "../shared/layout-steps.logic.ts";
import { type PartStates } from "../shared/part-states.interact.ts";
import type { MdmarkTableRowProcessing } from "./mdmark-table.logic.ts";
import { compareCells, type FilterValue, matchesFilter } from "./table.logic.ts";
export { compareCells, type FilterValue, matchesFilter };
/** `data-hide`（`1 3`）から隠す列の位置を読み込む */
export declare const readColumnList: (value: string | undefined) => number[];
/** 列ごとの、ボタンを配置する見出しのセルを返却する。見出しが多段なら `bottomHeadCells` で決めた最下段のセルで、複数の列をまたぐセルしか無い列は DOM に配置しない空のセルにする */
export declare const columnHeadsOf: (table: HTMLTableElement) => HTMLTableCellElement[];
/** 囲む要素の中の `hidden` を持たない表のメニューとテーブル設定のパネルを、表のメニューのボタンの下に右端をそろえて配置する。ボタンが無ければ何もしない */
export declare const placeOpenTablePanels: (wrapper: HTMLElement) => void;
/** 表のメニューのボタンを持つ囲む要素に、ボタンを見出し行の縦の中央と表の見えている右端に合わせる位置を CSS 変数で入れる。ボタンや表が無ければ何もしない */
export declare const placeTableMenuButton: (wrapper: HTMLElement) => void;
/** `attachTables` の処理を、レイアウトの書き込みと読み取りの工程に区切って返却する。各 `mdmark-table` の `data-features`・`data-filter`・`data-pin` を読み込み、見出しにボタンとドロワーを配置して、並べ替え・ピン止め・絞り込みを付ける。`onColumnsChange` を指定したときは列の表示を切り替えるたびに通知する。ボタン・ドロワー・受け取り・`ResizeObserver` を削除する関数を返却する */
export declare const attachTablesSteps: ({ root, options, }: {
    root: HTMLElement;
    options?: {
        /** 列の表示を切り替えたときに通知する */
        onColumnsChange?: ((event: MdmarkColumnsChange) => void) | undefined;
        /** ピン止めの動き（既定 `each`） */
        pinMode?: TablePinMode | undefined;
        /** `data-pin` が無いときに描いた直後に既定の列を留めるか（既定 `false`） */
        pinDefault?: boolean | undefined;
        /** 長文の列の最小の幅（em。既定 `DEFAULT_LONG_COLUMN_MIN_EM`） */
        longColumnMin?: number | undefined;
        /** 1 列の幅の上限を決める、表の見える幅に掛ける割合（既定 `DEFAULT_COLUMN_MAX_RATIO`） */
        columnMaxRatio?: number | undefined;
        /** 並べ替え・絞り込み・ページ分けの担当。`app` は操作で行を変えず、表の状態だけを変えて通知する（既定 `element`） */
        rowProcessing?: MdmarkTableRowProcessing | undefined;
        /** アプリが行を処理する表の、全てのページの行の数 */
        totalRows?: number | undefined;
        /** 階層の表に指定する部品の開閉の記録（省くと記録しない） */
        partStates?: PartStates | undefined;
        /** `data-narrow-hide` の表で幅を測る要素（省くと `root`） */
        narrowTarget?: HTMLElement | undefined;
        /** URL の `#ID` を追うか。`false` なら `#ID` の指す行へ移らない（既定 `true`） */
        followHash?: boolean | undefined;
        /** 利用者の操作で並べ替え・絞り込み・ピン止め・列の表示・列の並び・列の幅・今のページが変わった後に呼ぶ */
        onStateChange?: (() => void) | undefined;
        /** 文書のキーで保つ並べ替え・絞り込み・列の幅の記録（省くと記録しない） */
        sortFilterStates?: TableSortFilterStates | undefined;
    };
}) => LayoutSteps<() => void>;
/** `root` の中の全ての表に操作を付け、取り除く関数を返却する（`attachTablesSteps` を最後まで進める） */
export declare const attachTables: (args: Parameters<typeof attachTablesSteps>[0]) => (() => void);
/** 表の操作の状態（列を列のキーで指す） */
export type TableState = {
    /** 並べ替えた列と向き */
    sort: {
        key: string;
        direction: "ascending" | "descending";
    } | undefined;
    /** 適用している絞り込み */
    filters: Array<{
        key: string;
        value: Omit<FilterValue, "column">;
    }>;
    /** 隠している列 */
    hidden: string[];
    /** 今の列の順 */
    order: string[];
    /** つまみで変えた列の幅（px） */
    widths: Array<{
        key: string;
        width: number;
    }>;
    /** ピン止めのボタンが押された列 */
    pinned: string[];
    /** 今のページ（1 始まり）。ページの操作を持たない表は `1` */
    page: number;
};
/** 最下段の見出しの、今の並びの位置にある列のキー（位置に見出しが無ければ空） */
export declare const columnKeyAt: ({ wrapper, position, }: {
    wrapper: HTMLElement;
    position: number;
}) => string;
/** 読者が変えた表の並べ替え・絞り込み・列の幅を、`partKey`（種類 `table`）の鍵で参照する記録 */
export type TableSortFilterStates = Map<string, {
    /** 並べ替えた列と向き */
    sort: TableState["sort"];
    /** 適用している絞り込み */
    filters: TableState["filters"];
    /** つまみで変えた列の、元の列の位置と幅（px） */
    widths: Array<{
        column: number;
        width: number;
    }>;
    /** 記録したときの元の列の順の列のキーの配列の `JSON.stringify` */
    marker: string;
}>;
/** 表の今のページ（1 始まり）。ページの操作を持たない表は `1` */
export declare const currentPageOf: (wrapper: HTMLElement) => number;
/** `attachTables` を付けた表から、並べ替え・絞り込み・列の表示と順・列の幅・ピン止めを記録する */
export declare const captureTableState: (wrapper: HTMLElement) => TableState;
/** `restoreTableState` の処理を、レイアウトの書き込みと読み取りの工程に区切って返却する。`attachTables` を付けた直後の表に、記録した状態のうち今の表にある列の状態を、利用者の操作と同じ処理で適用する */
export declare const restoreTableStateSteps: ({ wrapper, state, }: {
    wrapper: HTMLElement;
    state: TableState;
}) => LayoutSteps<void>;
/** `attachTables` を付けた直後の表に、記録した状態を適用する（`restoreTableStateSteps` を最後まで進める） */
export declare const restoreTableState: (args: {
    wrapper: HTMLElement;
    state: TableState;
}) => void;
/** 行が今のページの外にあるとき、その行のページへ移って `onStateChange` を 1 回呼ぶ。移った後に行が表示されているかを返却する（絞り込みで隠れた行はページを変えず `false`） */
export declare const revealTableRow: ({ wrapper, row, }: {
    wrapper: HTMLElement;
    row: HTMLTableRowElement;
}) => boolean;
/** 狭い幅で隠す列を、通知を待たずに今の幅で判定して適用する。工程に区切った処理で、狭い幅で隠す列を持たない表と、操作を付けていない表では何もしない */
export declare const hideNarrowColumnsSteps: (wrapper: HTMLElement) => LayoutSteps<void>;
/** `replaceTableRows` の引数 */
type ReplaceRowsOptions = {
    /** `attachTables` を付けた `div.mdmark-table` */
    wrapper: HTMLElement;
    /** `renderTable` の本文の行と同じ構造の `tr` の HTML */
    rowsHtml: string;
    /** 全てのページの行の数（アプリが行を処理する表のみ参照する） */
    totalRows: number;
    /** 行を入れた後・並べ替えの前に呼ぶ（セルの中身を差し替える） */
    beforeMeasure?: (() => void) | undefined;
    /** 列の幅を決めた後に呼ぶ（本文のフォーカスを戻す） */
    restoreFocus?: (() => void) | undefined;
    /** 要素の高さに収めた表の、縦のスクロールの位置を先頭へ戻すか（既定 `false`） */
    resetScroll?: boolean | undefined;
};
/** 表を包む横にスクロールする要素へ、スクロールせずにフォーカスを移す（`tabindex` が無ければ `-1` を付ける） */
export declare const focusTableScroller: (scroller: HTMLElement) => void;
/** `<mdmark-table>` の表の本文の行だけを置き換え、開いているドロワー・メニュー・入力欄・並べ替え・絞り込み・横のスクロールの位置を保つ。工程に区切った処理で、戻り値は置き換えたか（操作を付けていない表では `false`） */
export declare const replaceTableRows: ({ wrapper, ...options }: ReplaceRowsOptions) => LayoutSteps<boolean>;
