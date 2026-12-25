import { type FocusItem } from "./mdmark-table-focus.logic.ts";
/** 表の中でフォーカスを持つ要素の場所 */
export type TableFocusPlace = 
/** 行を押せる表の行 */
{
    kind: "row";
    row: string;
}
/** 行を押せない表の編集できるセル */
 | {
    kind: "cell";
    row: string;
    column: string;
}
/** 本文のセルの中の要素 */
 | {
    kind: "content";
    row: string;
    column: string;
    element: HTMLElement;
    /** セルの中のフォーカスできる要素の並び */
    items: FocusItem[];
    /** `items` のうち `element` の位置 */
    index: number;
}
/** 本文の外の要素 */
 | {
    kind: "control";
    element: HTMLElement;
    /** 描き直された後に、同じ役割の要素か、閉じたものを開くボタンを探すセレクター */
    selector: string;
    /** 見出しと絞り込みのドロワーの要素の、列のキー */
    column?: string | undefined;
};
/** 行の代入と描き直しの前に記録する、行の並び・Tab の対象・フォーカスの場所 */
export type TableFocusRecord = {
    /** 絞り込みで隠れていない行のキーの、今の表示の順（今のページの外の行を含む） */
    order: string[];
    /** `tabindex="0"` の行か、編集できるセルの行と列のキー */
    stop: {
        row: string;
        column?: string;
    } | undefined;
    /** フォーカスの場所（表の中の要素がフォーカスを持たなければ `undefined`） */
    place: TableFocusPlace | undefined;
};
/** 表の行の並びと Tab の対象と、フォーカスを持つ要素の場所を記録する（編集中のセルは、呼ぶ前に取り消す） */
export declare const captureTableFocus: (wrapper: HTMLElement) => TableFocusRecord;
/** 行の代入か描き直しの後に、記録に対応する要素へスクロールせずにフォーカスを移し、Tab の対象を 1 つにする */
export declare const restoreTableFocus: ({ wrapper, record, }: {
    wrapper: HTMLElement;
    record: TableFocusRecord;
}) => void;
