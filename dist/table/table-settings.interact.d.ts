/** 行のうち `data-col` を持つセルを、列の順 `order` にもう一度並べる（持たないセルとセルの配置場所は変えない） */
export declare const reorderRowCells: ({ row, order, }: {
    row: HTMLTableRowElement;
    order: number[];
}) => void;
/** テーブル設定のパネルのつまみに、ドラッグ＆ドロップ・↑・↓ キー・押して開く列の移動のメニューで列を動かす操作を付ける。列を動かしたら見出し・本文の行・集計の行のセルと一覧をもう一度並べ、`onReorder` に新しい列の順を指定する。受け取りを解除する関数を返却する */
export declare const attachTableSettings: ({ wrapper, table, onReorder, }: {
    /** `div.mdmark-table` */
    wrapper: HTMLElement;
    /** 囲みの中の表 */
    table: HTMLTableElement;
    /** 列を動かした後に呼ぶ */
    onReorder: (order: number[]) => void;
}) => (() => void);
