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

/** 描いた後・ラベルの大きさが変わったとき・図の幅が 0 でなくなったときに、はみ出す長さを測って図の大きさに含める処理。押している間は測らず、離した後に測る。要素を動かした後は、図の画面上の位置と倍率を保つ */
export const attachLabelOverflowSteps = (_options: {
  /** 図の枠 */
  figure: HTMLElement;
  /** 図の本体。中身が差し替わるたびに測り直す */
  stage: HTMLElement;
  zoom: Pick<ZoomControl, "setInsetSteps">;
  /** 中断すると、監視を解除する */
  signal: AbortSignal;
}): LayoutSteps<void> => {
  throw notImplemented("attachLabelOverflowSteps");
};
