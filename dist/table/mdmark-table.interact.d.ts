import { type MdmarkTableColumn, type MdmarkTableEditCaret, type MdmarkTableRow, type MdmarkTableValue } from "./mdmark-table.logic.ts";
/** セルの編集のイベントの値 */
export type MdmarkTableCellEditDetail = {
    /** 行のキー */
    key: string;
    /** 列のキー */
    column: string;
    /** 編集する前の値 */
    oldValue: MdmarkTableValue;
    /** 確定した入力欄の文字列 */
    value: string;
};
/** 行とセルの操作の通知先 */
export type TableRowHandlers = {
    /** 行の押下 */
    onRowClick: (key: string) => void;
    /** セルの編集の確定。`false` を返却するとセルを前の値に戻す */
    onCellEdit: (detail: MdmarkTableCellEditDetail) => boolean;
    /** 行の追加 */
    onRowAdd: () => void;
    /** 編集を確定したセルをもう一度描く */
    renderCell: (args: {
        cell: HTMLTableCellElement;
        key: string;
        column: number;
    }) => void;
    /** 編集する前の値 */
    valueOf: (args: {
        key: string;
        column: number;
    }) => MdmarkTableValue | string[];
    /** 行のキーを入力して行を追加するときだけ指定する。あると「行追加」は入力行を開き、「追加」か Enter で `onSubmit` を呼ぶ */
    addInput?: {
        id: string;
        keyTitle: string;
        /** 入力行に欄を配置する列（入力行を開く時にのみ呼ぶ） */
        fields: () => Array<{
            key: string;
            title: string;
        }>;
        onSubmit: (input: {
            key: string;
            values: Record<string, string>;
        }) => TableRowAddResult;
    } | undefined;
    /** 列の番号の入力位置（省くと `select`） */
    editCaretOf?: ((column: number) => MdmarkTableEditCaret) | undefined;
};
/** 行のキーの入力行の確定の結果（`error` は誤りを出し、`kept` は入力行を残し、`added` は閉じる） */
export type TableRowAddResult = {
    kind: "error" | "kept" | "added";
    message?: string | undefined;
};
/** 描き直した後に編集を続けるための、編集中のセルの場所 */
export type TableCellEdit = {
    /** 行のキー */
    row: string;
    /** 列のキー */
    column: string;
    /** 入力欄の入力位置 */
    offset: number;
};
/** 行のキーを持つ本文の行 */
export declare const keyedRows: (wrapper: HTMLElement) => HTMLTableRowElement[];
/** 押せる行か */
export declare const isPressable: (row: Element | null) => boolean;
/** 表示している本文の行（絞り込みで隠れた行と今のページの外の行を除く） */
export declare const shownRows: (wrapper: HTMLElement) => HTMLTableRowElement[];
/** `tabindex="0"` にする行を 1 つにする */
export declare const setFocusRow: ({ wrapper, target, }: {
    wrapper: HTMLElement;
    target: HTMLTableRowElement;
}) => void;
/** 表の中でフォーカスを持つ要素か、フォーカスが移る途中の移る先の要素を返却する（表の中に無ければ `undefined`） */
export declare const focusTargetIn: (wrapper: HTMLElement) => HTMLElement | undefined;
/** `attachTableRows` を付けた表の編集中のセルを、編集を通知せずに前の中身へ戻す。取り消したかを返却する */
export declare const cancelTableEdit: ({ wrapper, }: {
    wrapper: HTMLElement;
}) => boolean;
/** `attachTableRows` を付けた表の編集中のセルの、行と列のキーと入力位置 */
export declare const editedCellIn: (wrapper: HTMLElement) => TableCellEdit | undefined;
/** 描き直した表で、同じ行のキー・同じ列のセルの編集を今の値で始め、入力位置を戻す。そのセルが無いか、表示していないか、編集できなければ何もしない */
export declare const resumeCellEdit: ({ wrapper, edit, }: {
    wrapper: HTMLElement;
    edit: TableCellEdit;
}) => void;
/** 行とセルの操作を付け、受け取りを解除して編集中のセルを取り消す（押した操作の確定を待っていれば確定する）関数を返却する */
export declare const attachTableRows: ({ wrapper, handlers, }: {
    wrapper: HTMLElement;
    handlers: TableRowHandlers;
}) => (() => void);
/** `data-key` が `key` の行をその行のページへ移してからフォーカスを移し、画面に入るまでスクロールする。行を押せない表では、フォーカスを移さない。行を出したかを返却する（無いキーと絞り込みで隠れた行は何もしない） */
export declare const focusRowByKey: ({ wrapper, key, }: {
    wrapper: HTMLElement;
    key: string;
}) => boolean;
/** セル 1 つの中身を `render({ value, row })` の返却値に置き換える（例外のときは値を文字で出す） */
export declare const renderCellContent: ({ cell, column, row, value, }: {
    cell: HTMLTableCellElement;
    column: MdmarkTableColumn;
    row: MdmarkTableRow;
    value: MdmarkTableValue | string[];
}) => void;
/** `render` を持つ列のセルに `data-value` を付け、中身を `render({ value, row })` の返却値に置き換える */
export declare const applyCellRenderers: ({ wrapper, spec, }: {
    wrapper: HTMLElement;
    spec: {
        columns: MdmarkTableColumn[];
        rows: MdmarkTableRow[];
    };
}) => void;
/** 編集を始めた入力欄に、`select` なら全てを選び、`pointer` なら押した位置の文字の間か末尾に入力位置を配置する */
export declare const placeCaret: ({ input, mode, offset: offsetOption, }: {
    input: HTMLInputElement;
    mode: MdmarkTableEditCaret;
    offset?: number;
}) => void;
/** 編集を始める前のセルで、押した座標がセルの文字の何文字目の後ろかを返却する。文字の上でないときは `undefined` */
export declare const caretOffsetAt: ({ cell, x, y, }: {
    cell: HTMLTableCellElement;
    x: number;
    y: number;
}) => number | undefined;
