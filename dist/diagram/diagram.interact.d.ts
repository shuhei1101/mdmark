import type { TooltipPlacement } from "../config.ts";
import { type LayoutSteps } from "../shared/layout-steps.logic.ts";
import { ZOOM } from "./geometry.ts";
export { ZOOM };
/** 図の中身を再描画したときに `figure` へ送信するイベント（ツールチップをもう一度付ける） */
export declare const DIAGRAM_REDRAW_EVENT = "mdmark-diagram-redraw";
/** 図の `id` の頭 `from` を `to` にもう一度振り、それを指す属性も合わせて修正する */
export declare const renumberIds: ({ scope, from, to, }: {
    scope: HTMLElement;
    from: string;
    to: string;
}) => void;
/** 図 1 つの保った高さと、変えた高さを保つ関数。保つ先は指定する側が決める */
export type DiagramHeightRecord = {
    /** 図を付けたときに適用する保った高さ（px）。無ければ `undefined` */
    kept: number | undefined;
    /** リサイズハンドルで高さを変えるたびに、変えた高さ（px の整数）で呼ぶ */
    save: (height: number) => void;
};
/** 全画面のモーダルに複製した図（modal）に、元の図（source）の部品の操作を付け直し、解除する関数を返す */
export type AttachModal = (args: {
    modal: HTMLElement;
    source: HTMLElement;
}) => () => void;
/** 図を全画面のモーダルで開き、開いた全画面を閉じる関数を返却する。閉じるボタンか Esc で閉じたら、付けた操作と監視を解除して `dialog` を削除し、フォーカスを全画面のボタンへ戻す */
export declare const openDiagramDialog: ({ figure, opener, placement, attachModal, }: {
    /** 開く図 */
    figure: HTMLElement;
    /** 全画面のボタン */
    opener: HTMLButtonElement;
    /** モーダルの中のツールチップを先に出す側 */
    placement: TooltipPlacement;
    /** 複製した図に部品の操作を付け直し、解除する関数を返す（map の図） */
    attachModal?: AttachModal | undefined;
}) => (() => void);
/** `root` の中の図 1 つに、`attachDiagrams` と同じ操作を付ける処理を、書き込みと読み取りの工程に区切って返却する。付け終えると、付けた操作と監視を解除し、開いている全画面を閉じる関数を返却する */
export declare const attachDiagramSteps: ({ root, figure, placement, heightRecord, attachModal, }: {
    /** 図の範囲の要素 */
    root: HTMLElement;
    /** 付ける図 */
    figure: HTMLElement;
    /** 図のツールチップを先に出す側（`attachDiagramTips` と `openDiagramDialog` へ指定する） */
    placement: TooltipPlacement;
    /** リサイズハンドルで変えた高さの読み書き */
    heightRecord: DiagramHeightRecord;
    /** 全画面のモーダルに複製した図へ部品の操作を付け直す関数（`openDiagramDialog` へ指定する） */
    attachModal?: AttachModal;
}) => LayoutSteps<() => void>;
/** `root` の中の図ごとに、開いたときの倍率を当て、拡大・縮小・移動・全画面のボタンとキー・ドラッグ、ツールチップを付ける。付けた操作と監視を解除し、開いている全画面を閉じる関数を返却する */
export declare const attachDiagrams: ({ root, placement, heights, figures: figuresOption, attachModal, }: {
    /** 描いた要素 */
    root: HTMLElement;
    /** 図のツールチップを先に出す側（`attachDiagramTips` と `openDiagramDialog` へ指定する） */
    placement: TooltipPlacement;
    /** リサイズハンドルで変えた高さの記録（省くと付けるたびに空の記録） */
    heights?: Map<string, number>;
    /** 付ける図（省くと `root` の中の全ての図。高さのキーの通し番号は `root` の中の順） */
    figures?: HTMLElement[];
    /** 全画面のモーダルに複製した図へ部品の操作を付け直す関数（`openDiagramDialog` へ指定する） */
    attachModal?: AttachModal;
}) => (() => void);
