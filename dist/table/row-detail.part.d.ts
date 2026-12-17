/** 行の詳細の行と、行の先頭のセルの開閉のボタンの HTML を返却する */
export declare const renderRowDetail: ({ id, row, columns, label, open, toggle, body, }: {
    /** 詳細の行の id（開閉のボタンの `aria-controls` が指す） */
    id: string;
    /** 詳細を持つ行の位置（見出し行を除いて 1 から） */
    row: number;
    /** 表の列の数 */
    columns: number;
    /** 行の先頭のセルの文字 */
    label: string;
    /** 詳細が開いているか（既定 `false`） */
    open?: boolean | undefined;
    /** 開閉のボタンを付けるか（既定 `true`） */
    toggle?: boolean;
    /** 詳細の中身の HTML（`SLOT_MARKER` を指定できる） */
    body: string;
}) => {
    row: string;
    toggle: string;
};
