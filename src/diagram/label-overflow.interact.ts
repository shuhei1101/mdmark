import {
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import type { ZoomControl, ZoomInset } from "../shared/zoom.interact.ts";
import { DIAGRAM_MARGIN } from "./geometry.ts";

/** 図の端より外へはみ出しうるラベル（線とメッセージのラベル・配置の軸の線のラベル・状態の輪の線のラベル・ER 図とクラス図の線の端の文字） */
const LABEL_SELECTOR = [
  ".mdmark-diagram-label",
  ".map-axis-wire-label",
  ".map-state-loop-label",
  ".map-er-marks text",
  ".map-class-ends text",
].join(",");

/** 図の端に接するラベルを、小数の誤差ではみ出しとみなさない長さ（px） */
const OVERFLOW_EPSILON = 0.5;

/** 図の端より外へはみ出すラベルを図の大きさに含めるための、上下左右に広げる長さ（等倍の px。はみ出す側のみ、最も外側のラベルの端に図の端の余白を加えた長さ）。図の幅が 0 で測れなければ `undefined` */
export const measureLabelOverflow = (
  stage: HTMLElement,
): ZoomInset | undefined => {
  const base = stage.getBoundingClientRect();
  if (base.width === 0 || stage.offsetWidth === 0) return undefined;
  const scale = base.width / stage.offsetWidth;
  const rects = [...stage.querySelectorAll(LABEL_SELECTOR)]
    .map((label) => label.getBoundingClientRect())
    .filter(({ width, height }) => width > 0 && height > 0);
  /** 図の端から最も外側のラベルの端までの長さに、余白を加えた長さ */
  const lengthOf = (distance: (rect: DOMRect) => number): number => {
    // 倍率で割った値の誤差で、倍率ごとに大きさが変わらないよう、整数に丸める
    const longest = Math.max(0, ...rects.map(distance)) / scale;
    return longest > OVERFLOW_EPSILON
      ? Math.round(longest) + DIAGRAM_MARGIN
      : 0;
  };
  return {
    left: lengthOf((rect) => base.left - rect.left),
    right: lengthOf((rect) => rect.right - base.right),
    top: lengthOf((rect) => base.top - rect.top),
    bottom: lengthOf((rect) => rect.bottom - base.bottom),
  };
};

/** 図の要素（ノード・グループ・線の区間）を動かす処理が、動かし始めと終わりに図の枠へ送信するイベントの名前。ドラッグでは動かし始めと離した後、キー操作では描き直しの前と後に送信する */
export const DIAGRAM_MOVE_EVENT = "mdmark-diagram-move";

/** `DIAGRAM_MOVE_EVENT` の `detail` */
export type DiagramMoveDetail = { phase: "start" | "end" };

/** 図の枠に `DIAGRAM_MOVE_EVENT` を送信する */
export const notifyDiagramMove = ({
  figure,
  phase,
}: {
  figure: HTMLElement;
  phase: DiagramMoveDetail["phase"];
}): void => {
  figure.dispatchEvent(
    new CustomEvent<DiagramMoveDetail>(DIAGRAM_MOVE_EVENT, {
      detail: { phase },
    }),
  );
};

/** 測り直す図の処理を作る関数 */
type Measure = () => LayoutSteps<void>;

/** 測り直しを待つ図 */
const waiting = new Set<Measure>();

/** 待っている図をまとめて測る */
const measureWaiting = (): void => {
  const targets = [...waiting];
  waiting.clear();
  runLayoutSteps(targets.map((measure) => measure()));
};

/** 測り直す図として記録し、同じ時点の監視の通知を全て受け取った後に、まとめて測る */
const requestMeasure = (measure: Measure): void => {
  if (waiting.size === 0) queueMicrotask(measureWaiting);
  waiting.add(measure);
};

/** 監視しているラベルから、そのラベルを持つ図の処理を参照する表 */
const measureOf = new WeakMap<Element, Measure>();

let labelObserver: ResizeObserver | undefined;

/** 全ての図のラベルの大きさを監視する（図ごとに分けると、通知も計測も図ごとに分かれるため、1 つを共有する） */
const sharedLabelObserver = (): ResizeObserver => {
  labelObserver ??= new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const measure = measureOf.get(target);
      if (measure) requestMeasure(measure);
    }
  });
  return labelObserver;
};

/**
 * はみ出す長さを測って図の大きさに含め、図の本体の CSS カスタムプロパティ `--mdmark-diagram-inset-left`・`--mdmark-diagram-inset-right` に左右の長さを入れる処理
 *
 * - 付けたときに測る。その後は、図の本体の中身の差し替え・ラベルの大きさの変化・図の幅が 0 でなくなったことを監視し、測り直す図として記録する。同じ時点に集まった図は、`runLayoutSteps` の 1 回の呼び出しでまとめて測る
 * - `DIAGRAM_MOVE_EVENT` の `start` から `end` までは測らない。`end` の後の測り直しでは、図の画面上の位置と倍率を保つ
 */
export const attachLabelOverflowSteps = function* ({
  figure,
  stage,
  zoom,
  signal,
}: {
  /** 図の枠 */
  figure: HTMLElement;
  /** 図の本体 */
  stage: HTMLElement;
  zoom: Pick<ZoomControl, "setInsetSteps">;
  /** 中断すると、監視を解除する */
  signal: AbortSignal;
}): LayoutSteps<void> {
  const observer = sharedLabelObserver();
  let labels: Element[] = [];
  let moving = false;
  // 次の計測で、図の画面上の位置と倍率を保つか
  let keep = false;
  const measureSteps: Measure = function* () {
    if (moving) return;
    yield "read";
    const inset = measureLabelOverflow(stage);
    if (inset === undefined) return;
    yield "write";
    const kept = keep;
    keep = false;
    for (const side of ["left", "right"] as const) {
      const name = `--mdmark-diagram-inset-${side}`;
      const value = `${String(inset[side])}px`;
      if (stage.style.getPropertyValue(name) !== value)
        stage.style.setProperty(name, value);
    }
    yield* zoom.setInsetSteps({ inset, keep: kept });
  };
  const unwatchLabels = (): void => {
    for (const label of labels) observer.unobserve(label);
    labels = [];
  };
  /** 今のラベルを監視し直す */
  const watchLabels = (): void => {
    unwatchLabels();
    labels = [...stage.querySelectorAll(LABEL_SELECTOR)];
    for (const label of labels) {
      measureOf.set(label, measureSteps);
      observer.observe(label);
    }
  };
  const remeasure = (): void => {
    if (moving) return;
    watchLabels();
    requestMeasure(measureSteps);
  };
  figure.addEventListener(
    DIAGRAM_MOVE_EVENT,
    (event) => {
      const { phase } = (event as CustomEvent<DiagramMoveDetail>).detail;
      moving = phase === "start";
      if (moving) return;
      keep = true;
      remeasure();
    },
    { signal },
  );
  const redraws = new MutationObserver(remeasure);
  redraws.observe(stage, { childList: true });
  signal.addEventListener(
    "abort",
    () => {
      redraws.disconnect();
      unwatchLabels();
      waiting.delete(measureSteps);
    },
    { once: true },
  );
  watchLabels();
  yield* measureSteps();
};
