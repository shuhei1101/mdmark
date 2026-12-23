import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
/** 文書の中の同じ順の同じ題名の図だけが同じ高さを読み込む、文書の状態の記録の鍵 */
export declare const diagramHeightKey: ({ index, title, }: {
    index: number;
    title: string;
}) => string;
/** リサイズハンドルのドラッグと上下キーで表示する枠の高さを変え、ダブルクリックで今の倍率の図の全体が収まる高さにし、変えた高さを保つ。付けたときに保った高さを当て、その高さと操作を削除する関数を返却する処理を、書き込みと読み取りの工程に区切って返却する */
export declare const attachDiagramResize: ({ viewport, handle, key, heights, fit: fitHeight, onResize, }: {
    /** 表示する枠 */
    viewport: HTMLElement;
    /** リサイズハンドル */
    handle: HTMLElement;
    /** 高さを保つ鍵（`diagramHeightKey`） */
    key: string;
    /** 文書の図の高さの記録 */
    heights: Map<string, number>;
    /** 今の倍率の図の全体が収まる高さを返却する */
    fit: () => number;
    /** 高さを変えたときに、変えた高さで呼ぶ */
    onResize: (height: number) => void;
}) => LayoutSteps<{
    restored: number | null;
    detach: () => void;
}>;
