/** キーの移動先を決める値 */
type CellKey = Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey">;
/** 行を押せない表で表示している編集できるセルを、文書の順に返却する（行を押せる表では空） */
export declare const focusableCellsOf: (wrapper: HTMLElement) => HTMLTableCellElement[];
/** 行を押せない表の編集できるセルのうち、`target` のみを `tabindex="0"` にする（ほかは `-1`） */
export declare const setFocusCell: ({ wrapper, target, }: {
    wrapper: HTMLElement;
    target: HTMLTableCellElement;
}) => void;
/** `tabindex="0"` のセルが表示されていなければ、表示している最初の編集できるセルへ替え、隠れたセルがフォーカスを持っていればフォーカスも移す */
export declare const keepFocusCell: (wrapper: HTMLElement) => void;
/** 移動のキーに対応する移動先のセルを返却する。移動のキーでなければ `undefined`、移動先が無ければ今のセルを返却する */
export declare const cellAfterKey: ({ wrapper, cell, event, }: {
    wrapper: HTMLElement;
    cell: HTMLTableCellElement;
    event: CellKey;
}) => HTMLTableCellElement | undefined;
/** 行を押せない表のセルの全体が、留めた見出し行とピン止めの列に隠れずに見える位置までスクロールする */
export declare const revealCell: ({ wrapper, cell, }: {
    wrapper: HTMLElement;
    cell: HTMLTableCellElement;
}) => void;
/** セルを `tabindex="0"` にしてフォーカスを移し、留めた見出し行とピン止めの列に隠れない位置に出す */
export declare const focusTableCell: ({ wrapper, cell, }: {
    wrapper: HTMLElement;
    cell: HTMLTableCellElement;
}) => void;
/** 行を押せない表の行を、フォーカスを移さずに画面に出し、その行か最も近い行（後、前の順）の編集できるセルを `tabindex="0"` にする */
export declare const showTableRow: ({ wrapper, row, }: {
    wrapper: HTMLElement;
    row: HTMLTableRowElement;
}) => void;
/** 行を押せない表の本文がフォーカスを持つ場合に、行を置き換えた後に同じ行と列のセルへフォーカスを戻す関数を返却する */
export declare const captureCellFocus: (wrapper: HTMLElement) => (() => void) | undefined;
export {};
