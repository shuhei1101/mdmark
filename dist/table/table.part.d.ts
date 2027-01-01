import type { TablePinMode } from "../config.ts";
import type { ColorName } from "../shared/colors.logic.ts";
import { type FilterKind, type FilterValue, type TotalCalc } from "./table.logic.ts";
/** 表の種類 */
export type TableKind = "default" | "data" | "plain";
/** 表の機能 */
export type TableFeature = "sort" | "pin" | "filter" | "resize" | "count" | "columns" | "reorder" | "total" | "copy" | "rowlink";
/** 集計する列 */
export type TableTotal = {
    /** 列の位置 */
    column: number;
    /** 計算 */
    calc: TotalCalc;
};
/** コピーのボタンの状態 */
export type CopyState = "idle" | "copied" | "failed";
/** コピーの形式 */
export type CopyFormat = "markdown" | "tsv";
/** 絞り込みを付ける列 */
export type TableFilter = {
    /** 列の位置 */
    column: number;
    /** 絞り込みの種類 */
    kind: FilterKind;
    /** 値の配列の列の、描いた直後の絞り込みの方法 */
    match?: "any" | "all";
    /** `select` の候補の並び */
    options?: readonly string[];
};
/** 開いている行の追加の入力行 */
export type TableAddInput = {
    /** 誤りの文言の要素の `id` の頭 */
    id: string;
    /** 行のキーの入力欄のラベル */
    keyTitle: string;
    /** 行のキーの入力欄の値 */
    key: string;
    /** 表示している列ごとのラベルと値 */
    fields: Array<{
        label: string;
        value: string;
    }>;
    /** 誤りの文言（空なら出さない） */
    error: string;
};
/** 表の部品の引数 */
export type TableOptions = {
    /** 表の種類（既定 `default`） */
    kind?: TableKind | undefined;
    /** 付ける機能 */
    features: string[];
    /** 列の見出しの HTML。`body` を指定するときは省く */
    columns?: string[] | undefined;
    /** 行ごとのセルの HTML。`body` を指定するときは省く */
    rows?: string[][] | undefined;
    /** 絞り込みを付ける列 */
    filters?: TableFilter[] | undefined;
    /** 折り畳みに入れるかと既定の開閉（既定 `none`） */
    collapse?: "none" | "closed" | "open" | undefined;
    /** 折り畳みの見出し（既定は `表（{本文の行の数} 行）`） */
    title?: string | undefined;
    /** `rows` を省いたときの本文の行の数。折り畳みの見出しに使用する */
    rowCount?: number | undefined;
    /** 並べ替えた列と向き */
    sort?: {
        column: number;
        direction: "ascending" | "descending";
    } | undefined;
    /** 表が幅からはみ出しているか。`true` のときだけピン止めのボタンを出す */
    overflow?: boolean | undefined;
    /** 表のメニューのボタンの場所を、スクロールする要素の右に取るか（省くと `overflow` と同じ値） */
    menuSpace?: boolean | undefined;
    /** 留める列の位置（小さい順。省くと `rowHeader` の全ての列） */
    pinned?: number[] | undefined;
    /** `pinned` のうち、表の見えている幅に収まらず留めない列の位置 */
    unpinned?: number[] | undefined;
    /** ピン止めの動き（既定 `each`）。ボタンの名前と押した状態にする列が変わる */
    pinMode?: TablePinMode | undefined;
    /** 開いた絞り込みのドロワーの列の位置 */
    openFilter?: number | undefined;
    /** 適用している絞り込み */
    filterValues?: FilterValue[] | undefined;
    /** 既定で隠す列の位置（`data-hide`。先頭の列は含まない） */
    hide?: number[] | undefined;
    /** 今隠している列の位置（既定は `hide`） */
    hiddenColumns?: number[] | undefined;
    /** 列の表示のメニューを開いているか */
    openColumns?: boolean | undefined;
    /** 表のメニューを開いているか */
    openMenu?: boolean | undefined;
    /** 集計する列（`data-total`） */
    totals?: TableTotal[] | undefined;
    /** コピーのボタンの状態（既定 `idle`） */
    copyState?: CopyState | undefined;
    /** 本文の行ごとの `id`。行に `id` と行へのリンクを付ける */
    rowIds?: string[] | undefined;
    /** URL の `#ID` が指す行の位置 */
    targetRow?: number | undefined;
    /** 出している集計の行の計算（既定は `totals` の全ての計算） */
    shownTotals?: TotalCalc[] | undefined;
    /** 集計のメニューを開いているか */
    openTotals?: boolean | undefined;
    /** コピーの形式のメニューを開いているか */
    openCopy?: boolean | undefined;
    /** クリップボードに書き込めなかったときに手でコピーさせるパネルの中身 */
    copyFallback?: {
        format: CopyFormat;
        text: string;
    } | undefined;
    /** `targetRow` の行の URL をコピーした結果 */
    rowLinkNotice?: "copied" | "failed" | undefined;
    /** 長文の列の位置（`data-long`） */
    long?: number[] | undefined;
    /** 並べ替えを付けない列の位置（`data-no-sort`） */
    noSort?: number[] | undefined;
    /** 列の位置をキー、値と並べ替えの順の番号の組を値にしたオブジェクト（`data-sort-order`） */
    sortOrder?: Record<number, Record<string, number>> | undefined;
    /** 狭い幅で隠す列としきい値（`data-narrow-hide`。px） */
    narrowHide?: Array<{
        column: number;
        maxWidth: number;
    }> | undefined;
    /** 今、狭い幅で隠している列の位置 */
    narrowHidden?: number[] | undefined;
    /** 本文のセルの中身を行の上端に配置する列の位置（`data-valign-top`） */
    valignTop?: number[] | undefined;
    /** `width.min`・`width.max` を記載した列（`data-width`。em の数） */
    widthRanges?: Array<{
        column: number;
        min?: number;
        max?: number;
    }> | undefined;
    /** `mount` が自動で決めた列の幅（見出しのセルの外側の幅の px） */
    autoWidths?: Array<{
        column: number;
        width: number;
    }> | undefined;
    /** 1 列の幅の上限を超えるため、セルの中で折り返す列の位置 */
    capped?: number[] | undefined;
    /** `mount` が印刷の前に測る、表の組みに必要な幅（px） */
    printWidth?: number | undefined;
    /** 印刷で折り返す列の位置。`printWidth` があるときだけ使用する */
    printBreak?: number[] | undefined;
    /** 表の代わりに配置する HTML（`SLOT_MARKER` を指定できる） */
    body?: string | undefined;
    /** ドロワーの `id` の頭（既定 `mdmark-table`）。ビューの中の表のように、文書の中に表が 2 つ以上あるときに重ならない値を指定する */
    id?: string | undefined;
    /** 強調する列の位置と色 */
    highlight?: Array<{
        column: number;
        color: ColorName;
    }> | undefined;
    /** 本文の行ごとの色（色を付けない行は `null`） */
    rowColors?: Array<ColorName | null> | undefined;
    /** `columns.{列名}.pinned` の `true` の列の位置（小さい順。`data-pin` に半角の空白で区切って写す） */
    pin?: number[] | undefined;
    /** `columns.{列名}.pinned` の `false` の列の位置（既定で留める列から除く。`data-unpin` に半角の空白で区切って写す） */
    unpin?: number[] | undefined;
    /** 幅を指定した列と、その列の外側の幅（px） */
    widths?: Array<{
        column: number;
        width: number;
    }> | undefined;
    /** つまみをドラッグしている列の位置 */
    resizing?: number | undefined;
    /** 折り返さずに広く取る列の位置 */
    wide?: number[] | undefined;
    /** 真偽値を ✓ と空欄で出す列の位置（`data-check`） */
    check?: number[] | undefined;
    /** 階層にするキーの列の位置（`data-tree`） */
    tree?: number | undefined;
    /** 今の列の順（元の列の位置の並び。ストーリーで使用する） */
    order?: number[] | undefined;
    /** ドラッグしている列と、落とす先の列と向き（ストーリーで使用する） */
    dragging?: {
        column: number;
        target: number;
        side: "before" | "after";
    } | undefined;
    /** 階層の表の型の列の位置 */
    treeType?: number | undefined;
    /** 階層の表の必須の列の位置 */
    treeRequired?: number | undefined;
    /** 階層の表の既定の列の位置 */
    treeDefault?: number | undefined;
    /** 畳んだ行のパス（ストーリーで使用する） */
    collapsedPaths?: string[] | undefined;
    /** キーの列の絞り込みの単語（ストーリーで使用する） */
    treeFilter?: string | undefined;
    /** 選んだ行のパス（ストーリーで使用する） */
    selectedPath?: string | undefined;
    /** 表の下に配置する YAML の見本（ストーリーで使用する） */
    example?: {
        heading: string;
        tabs: Array<{
            name: string;
            lines?: Array<{
                text: string;
                path?: string;
            }>;
        }>;
        active?: number;
        hidden?: boolean;
    } | undefined;
    /** 見出しの行ごとのセル。指定すると `columns` の代わりに見出しの行をこの行の並びで描く */
    headRows?: TableHeadCell[][] | undefined;
    /** 本文の各行で `<th scope="row">` にする先頭の列の数（既定 0） */
    rowHeader?: number | undefined;
    /** 表示している行の隣り合う同じ値を結合する列の位置（小さい順） */
    mergeColumns?: number[] | undefined;
    /** 言語 `csv` のコードブロックから作った表の、記載したとおりの CSV */
    rawCsv?: string | undefined;
    /** 元の CSV を出しているか（既定 `false`） */
    rawShown?: boolean | undefined;
    /** 列ごとの列のキー（最下段の `th` の `data-column-key`） */
    columnKeys?: string[] | undefined;
    /** 本文の行ごとの行のキー（`tr` の `data-key`） */
    rowKeys?: string[] | undefined;
    /** 行を押せる表か（行に `mdmark-row-pressable` と `tabindex` を付ける） */
    pressable?: boolean | undefined;
    /** `tabindex="0"` にする本文の行の位置（既定は先頭の行） */
    focusRow?: number | undefined;
    /** 行を押せない表で `tabindex="0"` にする編集できるセル（既定は表示している最初の編集できるセル） */
    focusCell?: {
        row: number;
        column: number;
    } | undefined;
    /** 編集できる列の位置 */
    editable?: number[] | undefined;
    /** 編集しているセル（ストーリーで使用する） */
    editing?: {
        row: number;
        column: number;
        value: string;
    } | undefined;
    /** 表の下の左端に `行追加` のボタンを配置するか */
    addRow?: boolean | undefined;
    /** 本文の行ごとに `tr` へ付ける class（空の文字は付けない） */
    rowClasses?: string[] | undefined;
    /** セルの `td` へ付ける class */
    cellClasses?: Array<{
        row: number;
        column: number;
        className: string;
    }> | undefined;
    /** 編集できない本文の行の位置 */
    lockedRows?: number[] | undefined;
    /** 選択中の本文の行の位置 */
    selectedRow?: number | undefined;
    /** 開いている行の追加の入力行 */
    addInput?: TableAddInput | undefined;
    /** 表の下に配置するページの操作（今のページ・1 ページの行数・区切る前の行の数） */
    pager?: TablePager | undefined;
    /** 本文のセルが値の配列の列の位置 */
    arrayColumns?: number[] | undefined;
    /** 行ごとの、値の配列の列の位置をキーにした行の値の配列。`td` の `data-values` に入れ、`render` で中身を差し替えたセルでも、絞り込みの候補と照合に同じ値を使用する */
    arrayValues?: Array<Record<number, readonly string[]>> | undefined;
};
/** 元の CSV の右上に重ねる「表で表示」のボタンの HTML を返却する（元の CSV を出していなければ `hidden` を付ける） */
export declare const renderRawToggle: (shown: boolean) => string;
/** 多段の見出しのセル */
export type TableHeadCell = {
    /** セルの HTML */
    html: string;
    /** セルの左端の列の位置 */
    column: number;
    /** 覆う行の数（既定 1） */
    rowspan?: number;
    /** 覆う列の数（既定 1） */
    colspan?: number;
};
/** 見出しのボタンとドロワーを作る引数 */
export type TableToolsOptions = {
    /** ドロワーの id の頭 */
    id: string;
    /** 列の位置 */
    column: number;
    /** 列名 */
    label: string;
    /** 機能 */
    features: string[];
    /** 並べ替えのボタンにするか（既定 `true`。`false` なら `features` に `sort` があっても列名を文字のままにする） */
    sortable?: boolean | undefined;
    /** 絞り込み（`select` は候補の値。`match` は値の配列の列の絞り込みの方法） */
    filter?: {
        kind: FilterKind;
        values: string[];
        match?: "any" | "all" | undefined;
    } | undefined;
    /** 絞り込みを適用しているか */
    active?: boolean | undefined;
    /** ドロワーを開いているか */
    open?: boolean | undefined;
    /** 適用している絞り込み */
    value?: FilterValue | undefined;
    /** ピン止めのボタンを出すか（既定 `false`。`mount` が幅を測って決める） */
    pinVisible?: boolean | undefined;
    /** ピン止めのボタンを押した状態にするか */
    pinPressed?: boolean | undefined;
    /** ピン止めのボタンを、表の見えている幅に収まらず留まっていない状態にするか */
    pinUnpinned?: boolean | undefined;
    /** ピン止めの動き（既定 `each`）。ボタンの名前が変わる */
    pinMode?: TablePinMode | undefined;
    /** 列の幅のつまみを描く時点の列の幅（px）。無ければ `自動` */
    width?: number | undefined;
};
/** 値の配列の列の絞り込みのドロワーの候補の上に配置する「どれかを含む」「全てを含む」のボタンの組の HTML を返却する */
export declare const renderFilterMatch: ({ match: matchOption, label, }: {
    label: string;
    match: "any" | "all";
}) => string;
/** `select` の絞り込みの候補の値を、チェックボックスを持つ `li` の並びの HTML にして返却する */
export declare const renderFilterOptions: ({ candidates, checked, }: {
    /** 候補の値の並び */
    candidates: string[];
    /** 選んでいる値 */
    checked: string[];
}) => string;
/** 表の見えている幅に収まらず留まっていない列のピン止めのボタンの名前に付ける文言 */
export declare const PIN_UNPINNED_SUFFIX = "\uFF08\u8868\u306E\u5E45\u306B\u53CE\u307E\u3089\u306A\u3044\u305F\u3081\u7559\u307E\u3063\u3066\u3044\u307E\u305B\u3093\uFF09";
/** ピン止めのボタンの名前（`aria-label`）を返却する。留まっていない列は `PIN_UNPINNED_SUFFIX` を付ける */
export declare const pinButtonLabel: ({ label, mode, unpinned, }: {
    /** 列名 */
    label: string;
    /** ピン止めの動き */
    mode: TablePinMode;
    /** 表の見えている幅に収まらず留まっていないか */
    unpinned: boolean;
}) => string;
/** 列 1 つの見出しの中身（並べ替え・絞り込み・ピン止めのボタンと、`resize` のときは列の幅のつまみ）と、その列の絞り込みのドロワーの HTML を返却する */
export declare const renderTableTools: ({ id, column, label, features, filter, width, sortable, active, open, value, pinVisible, pinPressed, pinUnpinned, pinMode, }: TableToolsOptions) => {
    header: string;
    drawer: string;
};
/** コピーのボタンの状態ごとの文言とアイコン */
export declare const COPY_STATES: {
    readonly idle: {
        readonly label: "表をコピー";
        readonly icon: "copy";
    };
    readonly copied: {
        readonly label: "コピーしました";
        readonly icon: "check";
    };
    readonly failed: {
        readonly label: "コピーできませんでした";
        readonly icon: "circle-alert";
    };
};
/** コピーのボタンの中身（アイコンとスクリーンリーダー向けの名前）の HTML */
export declare const renderCopyButtonContent: (state: CopyState) => string;
/** コピーの形式の名前と用途 */
export declare const COPY_FORMATS: {
    readonly markdown: {
        readonly name: "Markdown の表";
        readonly note: "文書に貼るとそのまま表になる";
    };
    readonly tsv: {
        readonly name: "TSV";
        readonly note: "表計算ソフトに貼るとセルに分かれる";
    };
};
/** `renderTableMenu` の引数 */
export type TableMenuOptions = {
    /** メニューの id の頭 */
    id: string;
    /** 狭い幅で隠している列の位置 */
    narrowHidden?: number[] | undefined;
    /** 付ける機能 */
    features: string[];
    /** 列名 */
    labels: string[];
    /** 表示している行の数 */
    shown: number;
    /** 全ての行の数 */
    total: number;
    /** 隠している列の位置 */
    hiddenColumns: number[];
    /** 表のメニューを開いているか（既定 `false`） */
    openMenu?: boolean | undefined;
    /** テーブル設定のパネルを開いているか（既定 `false`） */
    openColumns?: boolean | undefined;
    /** 今の列の順（既定は元の列の順） */
    order?: number[] | undefined;
    /** 列ごとの結合した見出しの範囲（既定は全て範囲の外） */
    groups?: Array<string | undefined> | undefined;
    /** 結合した見出しの範囲ごとの見出しの文字 */
    groupLabels?: Record<string, string> | undefined;
    /** 留めている列の数（既定 0） */
    pinned?: number | undefined;
    /** ドラッグしている列と、落とす先の列と向き */
    dragging?: {
        column: number;
        target: number;
        side: "before" | "after";
    } | undefined;
    /** コピーの結果（既定 `idle`） */
    copyState?: CopyState | undefined;
    /** 集計する計算 */
    totals?: TotalCalc[] | undefined;
    /** 出している集計の行の計算（既定は `totals` の全て） */
    shownTotals?: TotalCalc[] | undefined;
    /** 集計のメニューを開いているか（既定 `false`） */
    openTotals?: boolean | undefined;
    /** コピーの形式のメニューを開いているか（既定 `false`） */
    openCopy?: boolean | undefined;
    /** CSV の表か（「元の CSV を表示」を並べる） */
    raw?: boolean | undefined;
};
/** 表のメニューの件数。`shown`（表示している行の数）は、アプリが行を処理する表では持たない */
export type TableMenuCount = {
    shown?: number;
    total: number;
};
/** 表のメニューのボタンのスクリーンリーダー向けの名前を返却する */
export declare const tableMenuLabel: ({ count, hidden, }: {
    /** 件数（`count` の機能が無ければ省く。`shown` が無ければ全体の件数だけを出す） */
    count?: TableMenuCount | undefined;
    /** 隠している列の数 */
    hidden: number;
}) => string;
/** 表のメニューのボタンの中身（コピーの結果のアイコンと隠した列の数のバッジ）の HTML を返却する */
export declare const renderTableMenuButtonContent: ({ copyState, hidden, }: {
    copyState: CopyState;
    hidden: number;
}) => string;
/** 表のメニューのボタンと、表のメニュー（件数・項目・集計とコピーの形式のメニュー）・テーブル設定のパネルの HTML を返却する。件数・項目のどちらも無ければ両方とも空 */
export declare const renderTableMenu: ({ openMenu, openTotals, openCopy, copyState: copyStateOption, id, narrowHidden, features, labels, shown, total, hiddenColumns, openColumns, order, groups, groupLabels, pinned, dragging, totals, shownTotals, raw: rawOption, }: TableMenuOptions) => {
    button: string;
    menus: string;
};
/** 表のメニューのボタンの隠した列の数・`is-active`・スクリーンリーダー向けの名前を書き換える */
export declare const updateTableMenuButton: ({ button, options, }: {
    button: HTMLElement;
    options: {
        count?: TableMenuCount | undefined;
        hidden: number;
    };
}) => void;
/** `renderTableSettings` の引数 */
export type TableSettingsOptions = {
    /** パネルの id の頭 */
    id: string;
    /** 元の列の順の列名 */
    columns: string[];
    /** 今の列の順（元の列の位置の並び） */
    order: number[];
    /** 隠している列の位置 */
    hidden: number[];
    /** `columns`・`reorder` のうち付けた機能 */
    features: TableFeature[];
    /** 列ごとの結合した見出しの範囲 */
    groups: Array<string | undefined>;
    /** 結合した見出しの範囲ごとの見出しの文字 */
    groupLabels?: Record<string, string> | undefined;
    /** 留めている列の数 */
    pinned: number;
    /** ドラッグしている列と、落とす先の列と向き */
    dragging?: {
        column: number;
        target: number;
        side: "before" | "after";
    } | undefined;
    /** 狭い幅で隠している列の位置 */
    narrowHidden?: number[] | undefined;
};
/** 狭い幅で隠している列があるときのテーブル設定の案内 */
export declare const NARROW_HIDDEN_NOTE = "\u5E45\u304C\u72ED\u3044\u305F\u3081\u96A0\u308C\u3066\u3044\u308B\u5217\u306F\u3001\u8868\u793A\u3092\u5207\u308A\u66FF\u3048\u3089\u308C\u307E\u305B\u3093";
/** 狭い幅で隠している列の目のアイコンのスクリーンリーダー向けの名前 */
export declare const narrowHiddenEyeLabel: (name: string) => string;
/** テーブル設定の案内の、狭い幅で隠している列の文 */
export declare const renderNarrowHiddenNote: () => string;
/** テーブル設定のパネル（タイトル・列名の一覧・案内）の HTML を返却する。`hidden` は付けない */
export declare const renderTableSettings: ({ id, features, narrowHidden, columns, order, hidden, groups, groupLabels, pinned, dragging, }: TableSettingsOptions) => string;
/** 階層の表のキーのセルの中身（深さの数の縦線・末尾の名前・配列の `[]`・必須の *）の HTML を返却する */
export declare const renderTreeKeyCell: ({ name, depth, required, }: {
    /** `splitKeyPath` の末尾の名前 */
    name: string;
    /** 深さ */
    depth: number;
    /** 必須か */
    required: boolean;
}) => string;
/** 型のセルの文字を、`a | b` の構造なら値ごとのチップ、それ以外はバッジにした HTML を返却する */
export declare const renderTypeCell: (text: string) => string;
/** 階層の行の開閉・パスのコピー・見本の表示を切り替えるボタンの HTML を返却する */
export declare const renderTreeTools: ({ kind, path, expanded, controls, }: {
    /** 返却するボタン */
    kind: "toggle" | "copy" | "example";
    /** 行のパス */
    path?: string;
    /** 開いているか */
    expanded?: boolean;
    /** 見本の `id` */
    controls?: string;
}) => string;
/** 集計の行（`<tfoot>`）の HTML を返却する。計算ごとに 1 行（`sum`・`avg`・`count` の順）で、列の数だけセルを持つ。先頭のセルに計算の名前、集計する列のセルに値を出し、隠している列のセルと出さない計算の行は隠す */
export declare const renderTotalRows: ({ columns, totals, shown, hiddenColumns, labels, narrowHidden: narrowHiddenOption, }: {
    /** 列の数 */
    columns: number;
    /** 集計する列と計算と整えた値 */
    totals: Array<TableTotal & {
        value: string;
    }>;
    /** 出す計算（既定は全て） */
    shown?: TotalCalc[] | undefined;
    /** 隠している列の位置 */
    hiddenColumns: number[];
    /** 狭い幅で隠している列の位置 */
    narrowHidden?: number[] | undefined;
    /** 列名（`data-label`） */
    labels: string[];
}) => string;
/** 手でコピーさせるパネルの形式。`tree` はファイルツリーの元の罫線のテキスト、`document` は文書を変換した純粋な Markdown */
export type CopyPanelFormat = CopyFormat | "tree" | "document";
/** クリップボードに書き込めなかったときに、帯の直後へ配置する手でコピーさせるパネルの HTML を返却する */
export declare const renderCopyPanel: ({ id, format, text, reason, }: {
    /** タイトルの id の頭 */
    id: string;
    /** コピーの形式 */
    format: CopyPanelFormat;
    /** コピーする文字 */
    text: string;
    /** タイトルに添える理由 */
    reason?: string | undefined;
}) => string;
/** 行へのリンクのマーカーを持つ先頭のセルの HTML を返却する。`content` は先頭のセルの中身（`SLOT_MARKER` を指定して前後に分けられる）。`notice` を指定すると、URL をコピーした結果をマーカーの横の通知に出す */
export declare const renderRowLink: ({ content, id, label, notice, }: {
    /** 先頭のセルの中身 */
    content: string;
    /** 行の id */
    id: string;
    /** 行の名前 */
    label: string;
    /** URL をコピーした結果 */
    notice?: "copied" | "failed" | undefined;
}) => string;
/** 真偽値のセルの中身の HTML を返却する。`true` は ✓ のアイコン、`false` はスクリーンリーダー向けの `いいえ` */
export declare const renderCheckCell: (value: "true" | "false") => string;
/** 編集中のセルの案内 */
export declare const CELL_EDITOR_HINT = "Enter \u3067\u78BA\u5B9A\u30FBEsc \u3067\u53D6\u308A\u6D88\u3059";
/** 編集中のセルの中身（入力欄と案内）の HTML を返却する */
export declare const renderCellEditor: ({ hintId: hintIdOption, value, label, }: {
    /** 入力欄の文字 */
    value: string;
    /** 入力欄のスクリーンリーダー向けの名前 */
    label: string;
    /** 案内の `id` */
    hintId: string;
}) => string;
/** 開いている行の追加の入力行の HTML を返却する */
export declare const renderAddInput: ({ id, error: errorArg, keyTitle, key, fields: fieldsArg, }: TableAddInput) => string;
/** 表の下に配置するページの操作の値 */
type TablePager = {
    /** 今のページ（1 始まり） */
    page: number;
    /** 1 ページの行数 */
    pageSize: number;
    /** 絞り込みを適用した後で、区切る前の行の数 */
    total: number;
};
/** 表の下に配置するページの操作（件数と範囲・前へ・`{今} / {全}`・次へ）の HTML を返却する。1 つのページに表が複数並ぶため、ランドマーク（`nav`）ではなく `role="group"` にする */
export declare const renderTablePager: ({ page, pageSize, total, }: TablePager) => string;
/** 表の下の左端に配置する `行追加` のボタンの HTML を返却する */
export declare const renderAddRow: () => string;
/** 編集中のセルの入力欄の名前（`{列名}（{行の番号} 行目）を編集する`） */
export declare const cellEditorLabel: ({ column, rowNumber, }: {
    column: string;
    rowNumber: number;
}) => string;
/** セルの文字が真偽値か */
export declare const isCheckValue: (text: string) => text is "true" | "false";
/** 候補を `options` にある値をその順で先に、無い値を列の並べ替えと同じ昇順で後ろに並べる（`options` に無ければそのまま） */
export declare const orderFilterCandidates: ({ values, options, }: {
    values: string[];
    options?: readonly string[] | undefined;
}) => string[];
/** 値の配列の行が絞り込みに合うか（`all` は選んだ全ての値、`any` はどれかを持つ） */
export declare const matchesArrayFilter: ({ chips, value, }: {
    chips: string[];
    value: FilterValue;
}) => boolean;
/** 表を囲む HTML を返却する。`body` を指定すると囲みだけを作り、指定しなければ `columns`・`rows` から表を作る */
export declare const renderTable: ({ tree, rows, id, kind: kindOption, rawCsv, features, columns, filters, collapse, title, rowCount, sort, overflow, menuSpace, pinned, unpinned, pinMode, openFilter, filterValues, hide, hiddenColumns, openColumns, openMenu, totals, copyState, rowIds, targetRow, shownTotals, openTotals, openCopy, copyFallback, rowLinkNotice, long, noSort, sortOrder, narrowHide, narrowHidden, valignTop, widthRanges, autoWidths, capped, printWidth, printBreak, body, highlight, rowColors, pin, unpin, widths, resizing, wide, check, order, dragging, treeType, treeRequired, treeDefault, collapsedPaths, treeFilter, selectedPath, example, headRows, rowHeader, mergeColumns, rawShown, columnKeys, rowKeys, pressable, focusRow, focusCell, editable, editing, addRow, rowClasses, cellClasses, lockedRows, selectedRow, addInput, arrayColumns, arrayValues, pager, }: TableOptions) => string;
/** 列の見出しと行のセルの HTML から、記法の表と同じ構造の操作を付ける前の表の HTML を返却する（`<mdmark-table>` が `renderTable` の `body` に指定する） */
export declare const renderPlainTable: ({ columns: columnsOption, rows, valignTop, kind, features, filters, collapse, title, rowCount, sort, overflow, menuSpace, pinned, unpinned, pinMode, openFilter, filterValues, hide, hiddenColumns, openColumns, openMenu, totals, copyState, rowIds, targetRow, shownTotals, openTotals, openCopy, copyFallback, rowLinkNotice, long, noSort, sortOrder, narrowHide, narrowHidden, widthRanges, autoWidths, capped, printWidth, printBreak, body: bodyOption, id, highlight, rowColors, pin, unpin, widths, resizing, wide, check, tree, order, dragging, treeType, treeRequired, treeDefault, collapsedPaths, treeFilter, selectedPath, example, headRows, rowHeader, mergeColumns, rawCsv, rawShown, columnKeys, rowKeys, pressable, focusRow, focusCell, editable, editing, addRow, rowClasses, cellClasses, lockedRows, selectedRow, addInput, arrayColumns, arrayValues, }: TableOptions) => string;
export {};
