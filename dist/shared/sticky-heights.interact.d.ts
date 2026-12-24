import { type LayoutSteps } from "./layout-steps.logic.ts";
/** 表と外側の表で最も高い見出し行と集計の行の高さを、表の CSS 変数に入れる処理を、レイアウトの書き込みと読み取りの工程に区切って返却する（外側と内側の行は同じ端に重なって留まる） */
export declare const stickyHeightSteps: (table: HTMLTableElement) => LayoutSteps<void>;
/** 要素を囲む全ての表の高さの CSS 変数を、今の大きさに合わせる。閉じていた表は大きさの変化が届く前のため、スクロールする直前に呼ぶ */
export declare const updateStickyHeights: (element: Element) => void;
/** 高さの CSS 変数を取り除く */
export declare const clearStickyHeights: (table: HTMLTableElement) => void;
