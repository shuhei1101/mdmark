import type { TableState } from "./table.interact.ts";
import { type FilterKind } from "./table.logic.ts";
import type { TableOptions } from "./table.part.ts";
/** 行の値の型 */
export type MdmarkTableValue = string | number | null;
/** 列の定義（`<mdmark-table>` の `columns` の要素） */
export type MdmarkTableColumn = {
    /** 列のキー */
    key: string;
    /** 列名 */
    title: string;
    /** 描いた直後にピン止めする */
    pinned?: boolean;
    /** 描いた直後に隠す */
    hidden?: boolean;
    /** 絞り込み（`match` は値の配列の列の描いた直後の絞り込みの方法、`options` は `select` の候補の並び） */
    filter?: {
        type?: FilterKind;
        match?: "any" | "all";
        options?: string[];
    };
    /** 列の幅。意味は表のマーカーの設定の `columns.{列名}.width` */
    width?: {
        mode?: "auto" | "wrap" | "nowrap";
        min?: number;
        max?: number;
    } | undefined;
    /** 編集できる列 */
    editable?: boolean;
    /** セルの中身の描き方 */
    render?: (args: {
        value: MdmarkTableValue;
        row: MdmarkTableRow;
    }) => Node | string;
    /** 要素の幅がこの値（px）以下のとき、その列の見出しとセルを隠す */
    hideMaxWidth?: number;
    /** `false` の列は並べ替えのボタンを出さず、その列で並べ替えない */
    sortable?: boolean;
    /** 値ごとの並べ替えの順。セルの値をキー、順の番号（整数）を値にする */
    sortOrder?: Record<string, number> | undefined;
    /** 本文のセルの中身の縦の位置 */
    verticalAlign?: "top" | "middle";
    /** `false` の列は行の追加の入力行に欄を配置せず、`mdmark-row-add` の `values` に含めない */
    addInput?: boolean;
    /** 編集を始めたときの入力位置（省くと要素の `editCaret`） */
    editCaret?: MdmarkTableEditCaret;
    /** `true` の列は、行の値によらず値の配列の列にする（値ごとのチップと、どれかを含む・全てを含むの絞り込み） */
    multiValue?: boolean;
};
/** 並べ替え・絞り込み・ページ分けの担当（`element` は表の部品が全ての行を処理し、`app` はアプリが処理した 1 ページ分の行を指定する） */
export type MdmarkTableRowProcessing = "element" | "app";
/** 編集を始めたときの入力位置（`select` は値を全て選ぶ、`pointer` は押した位置の文字の間に置く） */
export type MdmarkTableEditCaret = "select" | "pointer";
/** 行のデータ（`<mdmark-table>` の `rows` の要素） */
export type MdmarkTableRow = {
    /** 行のキー */
    key: string;
    /** 列のキーごとの値 */
    values: Record<string, MdmarkTableValue | string[]>;
    /** `false` の行は編集できる列のセルでも編集を始めない */
    editable?: boolean;
    /** 行の `tr` に付ける class */
    className?: string;
    /** 列のキーごとのセルの `td` に付ける class */
    cellClassNames?: Record<string, string>;
};
/** 受け付ける機能（`add`・`rowpress` は表の部品の機能に含めず、行の追加のボタンと行を押せるかの指定に変換する） */
export declare const TABLE_ELEMENT_FEATURES: readonly ["sort", "pin", "filter", "resize", "count", "columns", "reorder", "add", "rowpress"];
/** 機能の名前 */
export type MdmarkTableFeatureName = (typeof TABLE_ELEMENT_FEATURES)[number];
/** 入力した行のキーと入力欄の値を受け、誤りの文言か `null` を返却する */
export type MdmarkTableValidateKey = (args: {
    key: string;
    values: Record<string, string>;
}) => string | null;
/** 行の追加の指定（`features.add`） */
export type MdmarkTableAddFeature = {
    /** `false` で機能を除く */
    enabled?: boolean;
    /** 行のキーの入力欄のラベル。あると「行追加」で入力行を開く */
    keyTitle?: string;
    /** 入力した行のキーの検査 */
    validateKey?: MdmarkTableValidateKey;
    /** 空のキーの誤りの文言（省くと部品の文言） */
    emptyKeyMessage?: string;
    /** 重なるキーの誤りの文言。`{key}` を入力したキーに置き換える（省くと部品の文言） */
    duplicateKeyMessage?: string;
};
/** 表の機能（`<mdmark-table>` の `features`） */
export type MdmarkTableFeatures = Partial<Record<Exclude<MdmarkTableFeatureName, "add">, {
    enabled?: boolean;
}>> & {
    add?: MdmarkTableAddFeature;
};
/** 列 1 つの絞り込みの値（`select` は配列、`text` は文字列、`date` は `from`・`to`、値の配列の列は `values` と `match`） */
export type MdmarkTableFilterValue = string[] | string | {
    from?: string;
    to?: string;
} | {
    values: string[];
    match: "any" | "all";
};
/** 表の状態（`state` と `mdmark-table-state` の `detail`） */
export type MdmarkTableState = {
    /** 並べ替えている列と向き。`null` は並べ替えていない */
    sort?: {
        key: string;
        direction: "asc" | "desc";
    } | null;
    /** 列のキーごとの絞り込みの値 */
    filters?: Record<string, MdmarkTableFilterValue>;
    /** ピン止めしている列のキー */
    pinned?: string[];
    /** 隠している列のキー */
    hidden?: string[];
    /** 今の列の並び */
    order?: string[];
    /** 利用者が変えた列の幅（em） */
    widths?: Record<string, number>;
    /** 今のページ（1 始まり）。`pageSize` を持つ表だけが参照する */
    page?: number;
};
/** 行のキーが空のときに入力欄の下に出す誤りの文言 */
export declare const EMPTY_ROW_KEY_MESSAGE = "\u884C\u306E\u30AD\u30FC\u304C\u7A7A\u306E\u305F\u3081\u8FFD\u52A0\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u884C\u306E\u30AD\u30FC\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002";
/** 指定の誤り */
export type TableSpecIssue = {
    /** 誤った指定の名前 */
    path: string;
    /** 誤りの内容と修正方法 */
    reason: string;
};
/** 確認済みの指定 */
export type TableSpec = {
    columns: MdmarkTableColumn[];
    rows: MdmarkTableRow[];
    features: MdmarkTableFeatures | undefined;
};
/** `state` の構造を確認し、最初に見つけた誤りを返却する。無い列のキーは誤りにしない */
export declare const checkTableState: (state: unknown) => TableSpecIssue | undefined;
/** `columns`・`rows`・`features` を確認し、最初に見つけた誤りを返却する（誤りが無ければ `undefined`） */
export declare const checkTableSpec: (spec: {
    columns: unknown;
    rows: unknown;
    features: unknown;
    state?: unknown;
    editCaret?: unknown;
    pageSize?: unknown;
    rowProcessing?: unknown;
    totalRows?: unknown;
    fill?: unknown;
    scrollPosition?: unknown;
}) => TableSpecIssue | undefined;
/** 行の値をセルに出す文字にする（文字列の配列は `, ` でつなぐ） */
export declare const cellText: (value: MdmarkTableValue | string[] | undefined) => string;
/** 行の値をセルの HTML にする。文字列の配列は値ごとのチップを並べる */
export declare const cellHtml: (value: MdmarkTableValue | string[] | undefined) => string;
/** 入力した行のキーを、空・既にある・`validateKey` の順に検査し、誤りの文言か `null` を返却する（`validateKey` の例外はそのまま投げる） */
export declare const checkNewRowKey: ({ key, values, rows, validateKey, emptyKeyMessage, duplicateKeyMessage, }: {
    key: string;
    values: Record<string, string>;
    rows: MdmarkTableRow[];
    validateKey?: MdmarkTableValidateKey | undefined;
    emptyKeyMessage?: string | undefined;
    duplicateKeyMessage?: string | undefined;
}) => string | null;
/** 公開の `MdmarkTableState` を、`restoreTableState` が受ける `TableState` にする。無い列のキー・絞り込みを持たない列の絞り込みを除く */
export declare const toInternalState: ({ state, columns, emPx, }: {
    state: MdmarkTableState;
    columns: MdmarkTableColumn[];
    emPx: number;
}) => TableState;
/** 描いていた表から記録した状態に、その表に無かった列の `hidden`・`pinned` の指定を加える（`state` は書き換えない） */
export declare const withAddedColumns: ({ state, columns, }: {
    state: TableState;
    columns: MdmarkTableColumn[];
}) => TableState;
/** `captureTableState` の `TableState` を、全てのキーを持つ `MdmarkTableState` にする（幅は小数第 2 位で丸めた em） */
export declare const toPublicState: ({ state, emPx, }: {
    state: TableState;
    emPx: number;
}) => Required<MdmarkTableState>;
/** 確認済みの指定を `renderTable` の引数にする。`pinned`（戻す状態のピン止めする列のキー）を指定すると、列の定義の `pinned` の代わりにその列だけを留める。`hidden`（戻す状態の隠す列のキー）を指定すると、列の定義の `hidden` の代わりにその列のみを隠す */
export declare const toTableOptions: ({ spec, pinned, hidden, pageSize, rowProcessing, totalRows, }: {
    spec: TableSpec;
    pinned?: string[] | undefined;
    hidden?: string[] | undefined;
    /** 1 ページの行数（省くと区切らない） */
    pageSize?: number | undefined;
    /** 並べ替え・絞り込み・ページ分けの担当（省くと `element`） */
    rowProcessing?: MdmarkTableRowProcessing | undefined;
    /** アプリが行を処理する表の、全てのページの行の数 */
    totalRows?: number | undefined;
}) => TableOptions;
/** 2 つの表の部品の引数で、行の値から決まる列の操作が同じかを返却する */
export declare const hasSameColumnTools: ({ before, after, rowProcessing, }: {
    /** 描いている表の引数 */
    before: TableOptions;
    /** 代入された行の引数 */
    after: TableOptions;
    /** 行の処理の担当 */
    rowProcessing: MdmarkTableRowProcessing | undefined;
}) => boolean;
