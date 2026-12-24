import { type LayoutSteps } from "../shared/layout-steps.logic.ts";
/** 列の幅を決めるときに測る本文の行の数の上限。表の先頭から数える */
export declare const MEASURE_ROWS = 200;
/** はみ出す表で、表のメニューのボタンのためにスクロールする要素の右に取る場所の幅（px）。`src/index.css` の `[data-menu-space]` の規則の幅と合わせる */
export declare const TABLE_MENU_SPACE = 32;
/** 表のメニューのボタンの場所を取っている表の囲みに付ける属性 */
export declare const MENU_SPACE_ATTRIBUTE = "data-menu-space";
/** 表示している列 1 つを測った結果 */
export type ColumnMeasure = {
    /** 元の列の位置 */
    column: number;
    /** 最も長い行の幅（px。セルの余白と罫線を含む） */
    longest: number;
    /** 最も長い半角の単語の幅（px。セルの余白と罫線を含む） */
    longestWord: number;
    /** 見出しのセルの文字の大きさ（px） */
    em: number;
    /** 見出しのセルの中身（列名とボタン）が収まる外側の幅（px。セルの余白と罫線を含む） */
    head: number;
    /** 見出しのセルの中身のうち、ピン止めのボタンを除いた中身が収まる外側の幅（px） */
    headBare: number;
    /** セルの中身が入力欄の列か */
    input: boolean;
};
/** 行を分ける要素（この要素の後ろで行を変える） */
export declare const LINE_BREAK_SELECTOR = "br, li, p";
/** 行の元の列の位置のセル（列を並べ替えた後もセルの `data-col` で参照する。無ければ今の並びの位置） */
export declare const cellOfColumn: ({ row, column, }: {
    row: HTMLTableRowElement;
    column: number;
}) => HTMLTableCellElement | undefined;
/** 表示している列ごとに、最も長い行の幅と最も長い半角の単語の幅と見出しの中身が収まる幅を測って返却する */
export declare const measureColumns: ({ table, headCells, menuPadding, }: {
    table: HTMLTableElement;
    headCells: HTMLTableCellElement[];
    /** 表のメニューのボタンの余白を付けた列の位置と、増えた余白の幅（px）。見出しの幅に含めない */
    menuPadding?: {
        column: number;
        width: number;
    } | undefined;
}) => LayoutSteps<ColumnMeasure[]>;
/** 列の幅を自動で決める処理の引数 */
export type AutoColumnWidthsOptions = {
    /** 表の囲み（`div.mdmark-table`） */
    wrapper: HTMLElement;
    /** 表を包む要素（`div.mdmark-table-scroll`） */
    scroller: HTMLElement;
    /** 列ごとの最下段の見出しのセル */
    headCells: HTMLTableCellElement[];
    /** 長文の列の最小の幅（em） */
    longColumnMin: number;
    /** 1 列の幅の上限を決める割合（表の見える幅に掛ける） */
    columnMaxRatio: number;
    /** 幅を入れた後に進める、工程に区切った処理を返却する */
    onApply?: () => LayoutSteps<void>;
    /** 列の幅を決めた（決め直した）後だけ、`onApply` の後に呼ぶ */
    onDecided?: () => LayoutSteps<void>;
    /** 表のメニューのボタンを持つ表の、最も右の見えている列の元の位置（ボタンの無い表は省くか `undefined`） */
    menuColumn?: () => number | undefined;
    /** 表のメニューのボタンの場所の有無を変えない間（つまみのドラッグ中）か */
    menuSpaceFixed?: () => boolean;
};
/** 列の幅を自動で決める処理の操作 */
export type AutoColumnWidths = {
    refresh: () => LayoutSteps<void>;
    columnsChanged: () => LayoutSteps<void>;
    /** 表示している列の幅を、今の見える幅で決め直す（狭い幅で隠す列が変わった後に呼ぶ） */
    redistribute: () => LayoutSteps<void>;
    /** 測った値を捨て、今のセルを測り直してから決め直す（本文の行を置き換えた後に呼ぶ） */
    remeasure: () => LayoutSteps<void>;
    /** 上限まで狭めた列の、狭める前の最小の幅（ほかの列は `undefined`） */
    uncappedWidth: (column: number) => number | undefined;
    /** 列の最も長い行の幅（測っていない列は `undefined`） */
    naturalWidth: (column: number) => number | undefined;
    detach: () => void;
};
/** 列の中身の幅を測って列の幅を決め、見出しのセルと表の CSS 変数に入れる */
export declare const attachAutoColumnWidths: ({ table, options, }: {
    table: HTMLTableElement;
    options: AutoColumnWidthsOptions;
}) => LayoutSteps<AutoColumnWidths>;
