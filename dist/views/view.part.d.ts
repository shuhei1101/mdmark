import type { FilterValue } from "../table/table.logic.ts";
import { type TableFilter } from "../table/table.part.ts";
/** 使用できるアイコンと切り替えの `board`・`table` の、24 の格子の lucide の svg の中身 */
export declare const VIEW_ICON_PATHS: Readonly<Record<string, string>>;
/** 「ボード」「表」の切り替えの HTML を返却する */
export declare const renderViewSwitch: ({ mode, boardDisabled, }: {
    /** 出すビュー */
    mode: "board" | "table";
    /** ボードにできない理由の記載の警告の `id` */
    boardDisabled?: string | undefined;
}) => string;
/** ボードの列 1 つの指定 */
type ViewBoardColumn = {
    /** 列の見出しに、項目の数の代わりに出す件数 */
    count?: number | undefined;
    /** 列の末尾に、要素を差し込む空の場所を持たせるか */
    footer?: boolean | undefined;
};
/** 値ごとの列に項目を並べたボードの HTML を返却する。`group` が列の位置でなければ空のボード */
export declare const renderViewBoard: ({ columns, items, group, icons, hidden, keys, cardSlots, selected, order, columnEmptyText, boardColumns, stacked, dragScroll, }: {
    /** 列名 */
    columns: string[];
    /** 項目ごとの値（`columns` と同じ並び） */
    items: string[][];
    /** 分ける列の位置 */
    group: number;
    /** 値からアイコンの名前を参照する上書きの対応 */
    icons: Record<string, string>;
    /** 隠すか（既定 `false`） */
    hidden?: boolean;
    /** 項目ごとのキー（`items` と同じ並び）。あれば項目を押せるようにする */
    keys?: string[] | undefined;
    /** カードの中身を描かず、差し込む場所だけを持たせるか */
    cardSlots?: boolean | undefined;
    /** 選択中の項目のキー */
    selected?: string | undefined;
    /** 列の値の並び（無い値は後ろに出た順で並べ、`order` にだけある値は 0 件の列にする） */
    order?: string[] | undefined;
    /** 0 件の列に出す、値ごとの文言 */
    columnEmptyText?: Record<string, string> | undefined;
    /** 列の値ごとの、見出しに出す件数と、末尾の要素を差し込む場所を持たせるか */
    boardColumns?: Record<string, ViewBoardColumn> | undefined;
    /** 列を縦に並べるか */
    stacked?: boolean | undefined;
    /** 背景のドラッグで横にスクロールするか */
    dragScroll?: boolean | undefined;
}) => string;
/** 項目の表を、`group` の列の値ごとに並べたボードと、表形式で切り替えて出す HTML を返却する */
export declare const renderView: ({ columns, items, group, id, keys, filterDrawer, filters: filtersProp, selected: selectedProp, boardDisabled, mode: modeProp, sortOrder, filterValues, openFilter, icons, cardSlots, order, columnEmptyText, boardColumns, viewSwitch, stacked, dragScroll, }: {
    /** 列名 */
    columns: string[];
    /** 項目ごとの値（`columns` と同じ並び） */
    items: string[][];
    /** ボードで分ける列名。無ければ切り替えを配置せず、表形式だけを出す */
    group?: string | undefined;
    /** 出しているビュー（既定は `group` があればボード） */
    mode?: "board" | "table" | undefined;
    /** 表形式で絞り込みを付ける列 */
    filters?: TableFilter[] | undefined;
    /** 表形式に適用している絞り込み */
    filterValues?: FilterValue[] | undefined;
    /** 開いた絞り込みのドロワーの列の位置 */
    openFilter?: number | undefined;
    /** ボードの列の見出しのアイコンの上書き */
    icons?: Record<string, string> | undefined;
    /** ボードにできない理由の記載の警告の `id` */
    boardDisabled?: string | undefined;
    /** 項目ごとのキー（`items` と同じ並び）。あればボードの項目と表形式の行を押せるようにする */
    keys?: string[] | undefined;
    /** ボードのカードの中身を描かず、差し込む場所だけを持たせるか */
    cardSlots?: boolean | undefined;
    /** 選択中の項目のキー（`keys` に無いキーは選択中を出さない） */
    selected?: string | undefined;
    /** ビューの要素の `id` の頭 */
    id: string;
    /** ボードの列の値の並び */
    order?: string[] | undefined;
    /** ボードの 0 件の列に出す、値ごとの文言 */
    columnEmptyText?: Record<string, string> | undefined;
    /** 列の値ごとの、見出しに出す件数と、末尾の要素を差し込む場所を持たせるか */
    boardColumns?: Record<string, ViewBoardColumn> | undefined;
    /** `false` のときはボードと表形式の切り替えを出さない */
    viewSwitch?: boolean | undefined;
    /** `false` のときは表形式の絞り込みを出さない */
    filterDrawer?: boolean | undefined;
    /** ボードの列を縦に並べるか */
    stacked?: boolean | undefined;
    /** ボードの背景のドラッグで横にスクロールするか */
    dragScroll?: boolean | undefined;
    /** 表形式で値ごとの並べ替えの順を指定する列名と、値と順の番号の組 */
    sortOrder?: Record<string, Record<string, number>> | undefined;
}) => string;
export {};
