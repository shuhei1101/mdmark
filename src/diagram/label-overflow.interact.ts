import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import type { ZoomControl, ZoomInset } from "../shared/zoom.interact.ts";

/** 未実装を表す例外 */
const notImplemented = (name: string): Error =>
  new Error(`${name} は未実装です`);

/** 図の端より外へはみ出すラベルを図の大きさに含めるための、上下左右に広げる長さ（等倍の px。はみ出す側のみ、最も外側のラベルの端に図の端の余白を加えた長さ）。図の幅が 0 で測れなければ `undefined` */
export const measureLabelOverflow = (
  _stage: HTMLElement,
): ZoomInset | undefined => {
  throw notImplemented("measureLabelOverflow");
};

/** 図の要素（ノード・グループ・線の区間）を動かす処理が、動かし始めと終わりに図の枠へ送信するイベントの名前。ドラッグでは動かし始めと離した後、キー操作では描き直しの前と後に送信する */
export const DIAGRAM_MOVE_EVENT = "mdmark-diagram-move";

/** `DIAGRAM_MOVE_EVENT` の `detail` */
export type DiagramMoveDetail = { phase: "start" | "end" };

/** 図の枠に `DIAGRAM_MOVE_EVENT` を送信する */
export const notifyDiagramMove = (_options: {
  figure: HTMLElement;
  phase: DiagramMoveDetail["phase"];
}): void => {
  throw notImplemented("notifyDiagramMove");
};

/**
 * はみ出す長さを測って図の大きさに含め、図の本体の CSS カスタムプロパティ `--mdmark-diagram-inset-left`・`--mdmark-diagram-inset-right` に左右の長さを入れる処理
 *
 * - 付けたときに測る。その後は、図の本体の中身の差し替え・ラベルの大きさの変化・図の幅が 0 でなくなったことを監視し、測り直す図として記録する。同じ時点に集まった図は、`runLayoutSteps` の 1 回の呼び出しでまとめて測る
 * - `DIAGRAM_MOVE_EVENT` の `start` から `end` までは測らない。`end` の後の測り直しでは、図の画面上の位置と倍率を保つ
 */
export const attachLabelOverflowSteps = (_options: {
  /** 図の枠 */
  figure: HTMLElement;
  /** 図の本体 */
  stage: HTMLElement;
  zoom: Pick<ZoomControl, "setInsetSteps">;
  /** 中断すると、監視を解除する */
  signal: AbortSignal;
}): LayoutSteps<void> => {
  throw notImplemented("attachLabelOverflowSteps");
};
