import { type LayoutSteps } from "../shared/layout-steps.logic.ts";
/** `attachStickyRows` が表ごとの留める要素（表を包む横のスクロールの要素。無ければ `table`）に付ける属性。値は `timeline`（`animation-timeline` でずらす）・`script`（JS でずらす量を入れる）・`self`（留める要素自身のスクロールに `position: sticky` で従わせる）で、CSS はこの属性で適用する規則を分ける */
export declare const STICKY_MODE_ATTRIBUTE = "data-mdmark-sticky";
/** 表のメニューのボタンを持つ囲む要素に付ける属性。値は留め方（`timeline`・`script`・`self`）で、CSS はこの属性でボタンを見出し行と同じだけずらす（`self` はずらさない） */
export declare const STICKY_MENU_ATTRIBUTE = "data-mdmark-sticky-menu";
/** `attachStickyRows` の処理を、レイアウトの書き込みと読み取りの工程に区切って返却する。`root` の中の本文の行を持つ全ての表の見出し行をスクロールする場所の上端（`--mdmark-sticky-top`）に、集計の行をその下端に、表がスクロールする場所にかかっている間だけ留める。受け取りと `ResizeObserver` を削除し、属性と CSS 変数を取り除く関数を返却する */
export declare const attachStickyRowsSteps: (root: HTMLElement) => LayoutSteps<() => void>;
/** `root` の中の全ての表の見出し行と集計の行を留め、取り除く関数を返却する（`attachStickyRowsSteps` を最後まで進める） */
export declare const attachStickyRows: (root: HTMLElement) => (() => void);
