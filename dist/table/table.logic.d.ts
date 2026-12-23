import type { TablePinMode } from "../config.ts";
/** 設定の `table.pin` が `through` でないときと、表の部品に `pinMode` を省いたときのピン止めの動き */
export declare const DEFAULT_TABLE_PIN_MODE: TablePinMode;
/** 絞り込みの種類 */
export type FilterKind = "select" | "text" | "date";
/** `filter=` に記載できる絞り込みの種類。省いたときは先頭 */
export declare const FILTER_KINDS: readonly FilterKind[];
/** 列 1 つに適用した絞り込み */
export type FilterValue = {
    /** 列の位置 */
    column: number;
    /** `select` の選んだ値 */
    values?: string[] | undefined;
    /** `text` のキーワード */
    text?: string | undefined;
    /** `date` の開始日（`YYYY-MM-DD`） */
    from?: string | undefined;
    /** `date` の終了日（`YYYY-MM-DD`） */
    to?: string | undefined;
    /** 値の配列の列の絞り込みの方法（どれかを含む・全てを含む） */
    match?: "any" | "all" | undefined;
};
/** セルの文字の前後の空白と `,` を除いて数にする。空か数として読み込めなければ `undefined` */
export declare const parseNumberCell: (text: string) => number | undefined;
/** 並べ替えの比較。両方が数値なら数の大きさ、それ以外は辞書の順で比べる */
export declare const compareCells: ({ a, b }: {
    a: string;
    b: string;
}) => number;
/** 値ごとの並べ替えの順で比べるセル */
export type SortCell = {
    /** セルの文字。順の番号で前後を決定できないときに `compareCells` で比べる */
    text: string;
    /** 順の番号と照合するセルの値。前後の空白を除いて照合する */
    values: string[];
};
/** 値が、文字のキーと整数の番号の組のオブジェクトか */
export declare const isSortOrder: (value: unknown) => value is Record<string, number>;
/** 順の番号でセルを比べ、番号の無いセルを向きによらず後ろに配置する */
export declare const compareSortCells: ({ a, b, options, }: {
    a: SortCell;
    b: SortCell;
    options: {
        direction: 1 | -1;
        order?: Record<string, number> | undefined;
    };
}) => number;
/** セルが絞り込みに合うか。値が空の絞り込みは全てに合う */
export declare const matchesFilter: ({ cell, kind, value, }: {
    cell: string;
    kind: FilterKind;
    value: FilterValue;
}) => boolean;
/** 集計の計算 */
export type TotalCalc = "sum" | "avg" | "count";
/** `total=列名:計算` に記載できる計算。集計の行のタイトルは `TOTAL_LABELS` */
export declare const TOTAL_CALCS: readonly TotalCalc[];
/** 集計の行に出すタイトル */
export declare const TOTAL_LABELS: Readonly<Record<TotalCalc, string>>;
/** セルの文字を集計して表示する文字にする。`sum`・`avg` は数として読み込めるセルだけ、`count` は空でないセルを数える */
export declare const computeTotal: ({ cells, calc, }: {
    cells: string[];
    calc: TotalCalc;
}) => string;
/** 集計する列と計算 */
export type TotalSpec = {
    column: number;
    calc: TotalCalc;
};
/** 数として読み込めない値を持つ、集計する列と計算 */
export type UnreadableTotal = {
    column: number;
    calc: "sum" | "avg";
    /** 読み込めないセルの文字（重なりを除いて現れた順） */
    values: string[];
};
/** `sum`・`avg` の列ごとに、空でなく数として読み込めないセルの文字を集める。読み込めないセルが無い列と計算、`count` は返却しない */
export declare const findUnreadableTotals: ({ rows, totals, }: {
    rows: string[][];
    totals: TotalSpec[];
}) => UnreadableTotal[];
/** 行ごとのセルの文字を、セルをタブで、行を改行で区切った文字にする。セルの中のタブと改行は空白 1 つにする */
export declare const tableToTsv: (rows: string[][]) => string;
/** 行ごとのセルの文字を、先頭の行を見出しの行にした Markdown の表にする。セルの中の `|` は `\|` にし、改行は空白 1 つにする */
export declare const tableToMarkdown: (rows: string[][]) => string;
/** `animation-timeline` を持たないブラウザで、見出し行を下げる量（0 以上）と集計の行を動かす量（0 以下。集計の行が無ければ 0）を、ずらす前の位置から求める */
export declare const stickyShift: ({ stickyTop, viewportBottom, headTop, headBottom, bodyTop, bodyBottom, footTop, footBottom, }: {
    stickyTop: number;
    viewportBottom: number;
    headTop: number;
    headBottom: number;
    bodyTop: number;
    bodyBottom: number;
    footTop?: number | undefined;
    footBottom?: number | undefined;
}) => {
    head: number;
    foot: number;
};
/** `animation-timeline` を持つブラウザで、CSS のアニメーションが使用する動く範囲（px）を求める。集計の行が無ければ `footMax`・`footEnd` は 0 */
export declare const stickyRange: ({ tableTop, tableBottom, headTop, headBottom, bodyTop, bodyBottom, footTop, footBottom, }: {
    tableTop: number;
    tableBottom: number;
    headTop: number;
    headBottom: number;
    bodyTop: number;
    bodyBottom: number;
    footTop?: number | undefined;
    footBottom?: number | undefined;
}) => {
    headStart: number;
    headMax: number;
    footMax: number;
    footEnd: number;
};
/** 見出しの行ごとのセルの `rowspan`・`colspan` から、列ごとに、その列だけを覆い最下段まで届くセルの位置を返却する。複数の列をまたぐセルしか無い列は `undefined` */
export declare const bottomHeadCells: (rows: Array<Array<{
    rowSpan: number;
    colSpan: number;
}>>) => Array<{
    row: number;
    cell: number;
} | undefined>;
/** 表示している行の結合する列の値から、列ごとに隣り合う同じ値の範囲の `rowspan` を決める。範囲の始まりは覆う行の数、続く行は 0。左にある結合する列の範囲の切れ目でも切る。値が `undefined` のセルは前後のどちらの行とも結合しない */
export declare const mergeSpans: ({ values, columns, }: {
    values: Array<Array<string | undefined>>;
    columns: number[];
}) => number[][];
/** 横に結合した範囲を、表示している列の今の並びで分ける。元の列の位置ごとに、隣り合う部分の最も左の列へ列の数、続く列と隠している列へ 0 を返却する */
export declare const leftMergeSpans: ({ starts, order, hidden, }: {
    /** 元の列の位置ごとの、属する範囲の始まりの列の位置（結合していない列は自分の位置） */
    starts: number[];
    /** 今の並びの順の、元の列の位置 */
    order: number[];
    /** 隠している列の元の位置 */
    hidden: Set<number>;
}) => number[];
/** `data-pin` の位置・行見出しの列の数・ピン止めの動きから、描いた直後に留める列の位置を小さい順に返却する */
export declare const initialPinnedColumns: ({ pin, rowHeadCount, mode, pinDefault, unpin, }: {
    /** `data-pin` の位置（無ければ空） */
    pin: number[];
    /** `th scope="row"` の行見出しの列の数 */
    rowHeadCount: number;
    /** ピン止めの動き */
    mode: TablePinMode;
    /** `data-pin` が無いときに既定の列を留めるか（設定の `table.pin_default`） */
    pinDefault: boolean;
    /** `data-unpin` の位置（既定で留める列から除く。無ければ空） */
    unpin?: number[];
}) => number[];
/** ピン止めのボタンを押した列と今の留める列から、新しい留める列の位置を小さい順に返却する（指定された配列は書き換えない） */
export declare const togglePinnedColumn: ({ pinned, column, mode, }: {
    /** 今の留める列 */
    pinned: number[];
    /** 押した列の位置 */
    column: number;
    /** ピン止めの動き */
    mode: TablePinMode;
}) => number[];
/** 列ごとの幅と留める列から、留める列ごとにそれより左で留めた列の幅の合計（`start`）と右で留めた列の幅の合計（`end`）を返却する */
export declare const pinOffsets: ({ widths, pinned, }: {
    /** 列ごとの幅（隠した列は 0） */
    widths: number[];
    /** 留める列の位置 */
    pinned: number[];
}) => Map<number, {
    start: number;
    end: number;
}>;
/** 選んだ列を左から順に幅を足し、表の見えている幅に収まる列（`fitted`）と、見えている幅を超える列から右の列（`unpinned`）に分けて返却する */
export declare const fitPinnedColumns: ({ widths, pinned, visibleWidth, }: {
    /** 列ごとの幅（隠した列は 0） */
    widths: number[];
    /** 選んだ列の位置 */
    pinned: number[];
    /** 表を包む要素の `clientWidth` */
    visibleWidth: number;
}) => {
    fitted: number[];
    unpinned: number[];
};
/** 列の幅を、列の最小幅から上限までに収めた値を返却する。上限が最小幅より小さいときは最小幅を返す */
export declare const clampColumnWidth: ({ width, min, max, }: {
    /** 指定したい幅（px） */
    width: number;
    /** 列の最小幅（px） */
    min: number;
    /** 上限（px） */
    max: number;
}) => number;
/** 表の見えている幅から、ほかに留めている列の幅の合計を引いた幅を返却する。表がはみ出していないときは見えている幅をそのまま返す */
export declare const columnWidthLimit: ({ visibleWidth, overflowing, widths, pinned, column, natural, }: {
    /** 表を包む要素の `clientWidth` */
    visibleWidth: number;
    /** 表がはみ出しているか */
    overflowing: boolean;
    /** 列ごとの幅（隠した列は 0） */
    widths: number[];
    /** 留めている列の位置 */
    pinned: number[];
    /** 幅を変える列の位置 */
    column: number;
    /** その列の最も長い行が折り返さずに収まる幅（px） */
    natural?: number | undefined;
}) => number;
/** 改行で分けた 1 行がこの文字数（コードポイントの数）以上のセルを持つ列を長文の列にする */
export declare const LONG_COLUMN_CHARS = 20;
/** 設定の `table.long_column_min` が無いか読み込めないときの、長文の列の最小の幅（em） */
export declare const DEFAULT_LONG_COLUMN_MIN_EM = 45;
/** 設定の `table.column_max_ratio` が無いか読み込めないときの、1 列の幅の上限を決める割合（表の見える幅に掛ける） */
export declare const DEFAULT_COLUMN_MAX_RATIO = 0.8;
/** セルの文字が、空・数値・日付・✓ のどれかなら `true` */
export declare const isCompactCellText: (text: string) => boolean;
/** 列ごとのセルを改行で分けた行（`findLongColumns` の引数） */
export type ColumnLines = {
    /** 見出しのセルの行 */
    head: string[];
    /** 本文のセルごとの行と、短い値だけのセルか */
    cells: {
        lines: string[];
        compact: boolean;
    }[];
};
/** 本文のセルが全て短い値でなく、見出しか本文のセルの行のどれかが `LONG_COLUMN_CHARS` 文字以上の列の位置を、小さい順に返却する */
export declare const findLongColumns: (columns: ColumnLines[]) => number[];
/** 長文の列のうち `sorts` で `true` を指定していない列と、`sorts` で `false` を指定した列の位置を、小さい順に返却する */
export declare const findNoSortColumns: ({ long, sorts, }: {
    /** 長文の列の位置 */
    long: number[];
    /** `columns.{列名}.sort` を記載した列と値 */
    sorts: Array<{
        column: number;
        sort: boolean;
    }>;
}) => number[];
/** `filter.type` を省いた列の絞り込みの種類。候補から選べない列（長文の列・候補を持たない列）なら `text`、ほかは `select` */
export declare const defaultFilterKind: (unselectable: boolean) => FilterKind;
/** 列の折り返すかと最小の幅・望む幅（px） */
export type ColumnBounds = {
    wraps: boolean;
    min: number;
    wanted: number;
};
/** 列が折り返すかと最小の幅・望む幅を決める（読者がつまみで幅を変えた列は呼ぶ側で除く） */
export declare const columnBounds: ({ nowrap, long, range, longest, longestWord, em, longColumnMin, }: {
    /** `width.mode` が `nowrap` か */
    nowrap: boolean;
    /** 長文の列か */
    long: boolean;
    /** `data-width` の範囲（em） */
    range?: {
        min?: number;
        max?: number;
    };
    /** 最も長い行の幅（px。セルの余白と罫線を含む） */
    longest: number;
    /** 最も長い半角の単語の幅（px。セルの余白と罫線を含む） */
    longestWord: number;
    /** 表の文字の大きさ（px） */
    em: number;
    /** 長文の列の最小の幅（em） */
    longColumnMin: number;
}) => ColumnBounds;
/** 幅を分ける列 1 つ */
export type DistributedColumn = ColumnBounds & {
    /** 上限まで狭めてよい列か */
    cappable?: boolean;
    /** 狭める下限（px） */
    floor?: number;
};
/** 列ごとの最小の幅・望む幅と表の見える幅から、列の幅（px）と横にスクロールさせるかと、上限まで狭める列の位置を返却する */
export declare const distributeColumnWidths: ({ columns, available, cap, }: {
    columns: DistributedColumn[];
    available: number;
    /** 1 列の幅の上限（px。省くと狭めない） */
    cap?: number;
}) => {
    widths: number[];
    overflow: boolean;
    capped: number[];
};
/** 列が属する結合した見出しの範囲とピン止めの側 */
export type ColumnPlace = {
    /** 結合した見出しの範囲（`{行}:{位置}`。範囲の外は `undefined`） */
    group: string | undefined;
    /** ピン止めした列か */
    pinned: boolean;
};
/** 動かす列と動かす先の列が同じ結合した見出しの範囲で、ピン止めの同じ側にあるときだけ `true` を返却する */
export declare const canMoveColumn: ({ from, to, }: {
    from: ColumnPlace;
    to: ColumnPlace;
}) => boolean;
/** 列の順（元の列の位置の並び）の `column` を `target` の前か後ろへ動かした新しい並びを返却する */
export declare const moveColumn: ({ order, column, target, side, }: {
    /** 今の列の順 */
    order: number[];
    /** 動かす列（元の列の位置） */
    column: number;
    /** 動かす先の列（元の列の位置） */
    target: number;
    /** `target` の前か後ろか */
    side: "before" | "after";
}) => number[];
/** 区切る前の行の数・1 ページの行数・望むページから、全ページ数・1〜全ページ数に収めた今のページ・今のページの先頭と末尾の行の番号（1 始まり。0 行はどちらも 0）を返却する */
export declare const tablePageRange: ({ total, pageSize, page, }: {
    /** 絞り込みを適用した後で、区切る前の行の数 */
    total: number;
    /** 1 ページの行数 */
    pageSize: number;
    /** 望むページ（1 始まり） */
    page: number;
}) => {
    page: number;
    pages: number;
    first: number;
    last: number;
};
