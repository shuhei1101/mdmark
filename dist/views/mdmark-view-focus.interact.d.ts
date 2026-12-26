import { type FocusableElement, type FocusContent } from "../shared/focus-target.interact.ts";
import { type TableFocusRecord } from "../table/mdmark-table-focus.interact.ts";
/** ビューの中でフォーカスを持つ要素の場所 */
export type ViewFocusPlace = 
/** ボードのカードか、カードの中の要素 */
{
    kind: "card";
    key: string;
    content: FocusContent | undefined;
}
/** 列の末尾の要素か、その中の要素（描き直しでも同じ要素を配置する） */
 | {
    kind: "footer";
    element: FocusableElement;
}
/** ビューの切り替えのボタンとボード（描き直した後に同じ役割の要素を探すセレクター） */
 | {
    kind: "control";
    selector: string;
}
/** 表形式の表の中の要素（場所は記録の `table` が持つ） */
 | {
    kind: "table";
};
/** 描き直しの前に記録する、カードの並び・Tab の対象・表の記録・フォーカスの場所 */
export type ViewFocusRecord = {
    /** ボードのカードのキーの、左の列から順に、列の中は上からの並び */
    order: string[];
    /** `tabindex="0"` のカードのキー */
    stop: string | undefined;
    /** 表形式の表の記録（表が無ければ `undefined`） */
    table: TableFocusRecord | undefined;
    /** フォーカスの場所（要素の中の要素がフォーカスを持たなければ `undefined`） */
    place: ViewFocusPlace | undefined;
};
/** カードの並びと Tab の対象と、フォーカスを持つ要素の場所を記録する */
export declare const captureViewFocus: (root: HTMLElement) => ViewFocusRecord;
/** 記録に対応するカード・カードの中の要素・列の末尾の要素・切り替えのボタン・表の行へフォーカスを移し、Tab の対象のカードを 1 つにする */
export declare const restoreViewFocus: ({ root, record, }: {
    root: HTMLElement;
    record: ViewFocusRecord;
}) => void;
