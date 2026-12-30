import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
/** 列の幅のつまみにフォーカスして ←・→ キーを 1 回押したときに変える幅（px） */
export declare const COLUMN_RESIZE_STEP_PX = 16;
/** タッチの 2 回のタップをダブルタップとみなす、前のタップを離してから次のタップを離すまでの上限（ms） */
export declare const DOUBLE_TAP_MS = 300;
/** タッチの `pointerdown` から `pointerup` までの移動がこの幅（px）以内なら、ドラッグでなくタップとして数える */
export declare const TAP_MOVE_TOLERANCE_PX = 8;
/** 列の幅のつまみに操作を付ける引数 */
export type ColumnResizeOptions = {
    /** 列ごとの最下段の見出しのセル */
    headCells: HTMLTableCellElement[];
    /** 列の幅の上限（px）を返却する */
    maxWidth: (column: number) => number;
    /** 幅を変えた後と戻した後に呼ぶ */
    onResize: (column: number) => LayoutSteps<void>;
    /** 読者の操作で幅を変えた後と戻した後に、`onResize` に続けて呼ぶ */
    onChange: () => void;
    /** 列の幅を今描けるか（列の幅を決めて見えている表の、表示している列か） */
    isDrawable: (column: number) => boolean;
    /** 見出しのセルに幅を入れた後に呼ぶ（表の幅を列の幅の合計に合わせる） */
    onWidthWritten?: () => LayoutSteps<void>;
    /** 工程に区切った処理を実行する（状態を戻す間は、ためて後でまとめる） */
    schedule: (steps: LayoutSteps<void>) => void;
};
/** 見出しのセルの外側の幅（余白と罫線を含む。px）を、利用側の `box-sizing` によらず `width` にする */
export declare const writeColumnWidth: ({ cell, width, }: {
    cell: HTMLElement;
    width: number;
}) => void;
/** 付けた列の幅のつまみの操作。`detach` は受け取りを削除して幅の指定を全て戻し、`refreshValues` は全ての列のつまみの値を書き換える処理、`restoreWidth` は指定された幅を保持して描く処理（描けない列は保持のみする）、`drawPending` は保持したまま描いていない列のうち描けるようになった列を描く処理、`widths` は保持している幅（外側の幅。px）を返却する */
export type ColumnResize = {
    detach: () => void;
    refreshValues: () => LayoutSteps<void>;
    restoreWidth: (args: {
        column: number;
        width: number;
    }) => LayoutSteps<void>;
    drawPending: () => LayoutSteps<void>;
    widths: () => Array<{
        column: number;
        width: number;
    }>;
};
/** 表の最下段の見出しのつまみに、ドラッグ・←→ キーで列の幅を変え、ダブルクリック・ダブルタップ・Enter で戻す操作を付ける */
export declare const attachColumnResize: ({ table, options, }: {
    table: HTMLTableElement;
    options: ColumnResizeOptions;
}) => LayoutSteps<ColumnResize>;
