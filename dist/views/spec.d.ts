import { type FilterKind } from "../table/table.logic.ts";
/** ボードの列の見出しに使用できるアイコンの名前 */
export declare const VIEW_ICON_NAMES: readonly ["circle", "circle-dashed", "circle-dot", "circle-pause", "circle-check", "circle-x", "inbox", "archive", "clock", "flag", "star", "bug", "eye", "lock", "zap", "ban"];
/** ボードの列の見出しに使用できるアイコンの名前 */
export type ViewIconName = (typeof VIEW_ICON_NAMES)[number];
/** ボードの列の値から参照する既定のアイコン。無い値は `FALLBACK_VALUE_ICON` */
export declare const DEFAULT_VALUE_ICONS: Readonly<Record<string, ViewIconName>>;
/** 既定の対応にも `icons` にも無い値のアイコン */
export declare const FALLBACK_VALUE_ICON: ViewIconName;
/** `mountView` に指定する項目と表示の指定 */
export type MdmarkViewOptions = {
    /** 列名。表形式の列の並びと、ボードの項目に出す値の並び */
    columns: string[];
    /** 列名をキーにした項目の値。並びは表の行の順 */
    items: Record<string, string>[];
    /** ボードで列に分ける列名 */
    group?: string | undefined;
    /** 描いた直後に出すビュー */
    default?: "board" | "table" | undefined;
    /** 表形式で絞り込みを付ける列と種類 */
    filter?: Record<string, FilterKind> | undefined;
    /** 表形式で値ごとの並べ替えの順を指定する列と、値をキー・整数の番号を値にした対応。ボードの列と項目の並びには使用しない */
    sortOrder?: Record<string, Record<string, number>> | undefined;
    /** ボードの列の見出しの値からアイコンの名前を参照する対応。既定の対応に重ねる */
    icons?: Record<string, ViewIconName> | undefined;
};
/** `mountView` の Promise の値 */
export type MdmarkViewHandle = {
    /** 要素の中を空にし、ビューの操作と `document` の受け取りを解除する。2 回目以降は何もしない */
    destroy: () => void;
};
/** `render` が `div.mdmark-view` の `data-view` に JSON で記載し、`attachView` が読み込む指定 */
export type ViewSpec = {
    /** ボードで分ける列の位置。`group=` が無いか表に無ければ `null` */
    group: number | null;
    /** 描いた直後に出すビュー */
    mode: "board" | "table";
    /** `group=` の列が表に無いときの記載の警告の `id`。それ以外は空 */
    boardDisabled: string;
    /** `icons=` の読み込めた対応 */
    icons: Record<string, ViewIconName>;
};
/** `data-view` に埋めた値が `ViewSpec` の構造か */
export declare const isViewSpec: (value: unknown) => value is ViewSpec;
/** アイコンの名前として使用できるか */
export declare const isViewIconName: (name: string) => name is ViewIconName;
/** `mountView` の引数がインターフェース定義のとおりかを確認し、合わなければ誤った引数の名前を含む `TypeError` を投げる */
export declare const checkViewOptions: (options: unknown) => asserts options is MdmarkViewOptions & {
    el: HTMLElement;
};
/** `<mdmark-view>` の `boardColumns` の、ボードの列 1 つの指定 */
export type MdmarkViewBoardColumn = {
    /** 列の見出しに、カードの数の代わりに出す件数（0 以上の整数） */
    count?: number | undefined;
    /** 列の、カードの一覧か 0 件の表示の後に配置する要素。複製せず、描き直しでも同じ要素を配置する */
    footer?: HTMLElement | undefined;
};
/** ビューのカスタム要素だけの指定 */
type ViewElementOptions = {
    order: unknown;
    columnEmptyText: unknown;
    boardColumns: unknown;
    viewSwitch: unknown;
    filterDrawer: unknown;
    stackMaxWidth: unknown;
    dragScroll: unknown;
    fill: unknown;
    scrollPosition: unknown;
};
/** 誤りの指定の名前と内容 */
type ViewOptionIssue = {
    name: string;
    reason: string;
};
/** `order`・`columnEmptyText`・`boardColumns`・`viewSwitch`・`filterDrawer`・`stackMaxWidth`・`dragScroll`・`fill`・`scrollPosition` を確認し、最初に見つけた誤りの指定の名前と内容を返却する */
export declare const checkViewElementOptions: ({ order, columnEmptyText, boardColumns, viewSwitch, filterDrawer, dragScroll, fill, scrollPosition, stackMaxWidth, }: ViewElementOptions) => ViewOptionIssue | undefined;
export {};
