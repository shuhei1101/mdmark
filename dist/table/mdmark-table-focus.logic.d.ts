/** セルの中のフォーカスできる要素の情報 */
export type FocusItem = {
    /** 小文字のタグ名 */
    tag: string;
    /** 読み上げ用の名前（無ければ空の文字） */
    name: string;
};
/** 前の並びのうち今も残るキーを、同じキー・後ろの近い順・前の近い順に並べて返却する */
export declare const nearestKeys: ({ key, before, after, }: {
    key: string;
    before: string[];
    after: string[];
}) => string[];
/** 前のセルの要素の並びと今のセルの要素の並びから、フォーカスを戻す要素の位置を決める。対応する要素が無ければ `undefined` */
export declare const matchingItemIndex: ({ before, index, after, }: {
    before: FocusItem[];
    index: number;
    after: FocusItem[];
}) => number | undefined;
