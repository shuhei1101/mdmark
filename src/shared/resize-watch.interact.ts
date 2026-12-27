import {
  guardSteps,
  type LayoutSteps,
  runLayoutSteps,
} from "./layout-steps.logic.ts";
import { defined } from "./narrow.logic.ts";

/** 再計算の種類の並び。1 回の描画の更新で、この順に進める。`width`（列の幅）・`hide`（狭い幅で隠す列）・`layout`（表のメニューのボタンの位置・ピン止め）・`sticky`（見出し行と集計の行の固定）・`overscroll`（端に達した後のスクロールを外側へ伝えない要素の判定） */
export const RESIZE_PHASES = [
  "width",
  "hide",
  "layout",
  "sticky",
  "overscroll",
] as const;

/** 再計算の種類 */
export type ResizePhase = (typeof RESIZE_PHASES)[number];

/** 大きさが変わった要素の通知を受け取り、進める処理の並びを返却する関数。1 つの処理の例外は、ほかの処理を止めない */
export type ResizeUpdate = (
  entry: ResizeObserverEntry,
) => Array<LayoutSteps<unknown>>;

/** 1 つの種類の監視。`updates` は、監視している要素ごとの、大きさが変わった場合の再計算 */
type PhaseWatch = {
  observer: ResizeObserver;
  updates: Map<Element, Set<ResizeUpdate>>;
};

/** 全ての要素で共有する、種類ごとの監視（監視する要素が無い間は `undefined`） */
let watches: Map<ResizePhase, PhaseWatch> | undefined;

/** 通知の要素に記録した再計算を、重なりを除いてまとめて進める。例外を投げた処理のみを終え、全て進めた後に `window` の `error` イベントで通知する */
const updateResized = ({
  entries,
  updates,
}: {
  entries: ResizeObserverEntry[];
  updates: PhaseWatch["updates"];
}): void => {
  const notified = new Map<ResizeUpdate, ResizeObserverEntry>();
  for (const entry of entries) {
    for (const update of updates.get(entry.target) ?? []) {
      notified.set(update, entry);
    }
  }
  const failures: unknown[] = [];
  runLayoutSteps(
    [...notified]
      .flatMap(([update, entry]) => update(entry))
      .map((steps) =>
        guardSteps({ steps, onError: (error) => failures.push(error) }),
      ),
  );
  for (const error of failures) {
    reportError(error);
  }
};

/** 1 つの種類の監視を作る */
const createWatch = (): PhaseWatch => {
  const updates: PhaseWatch["updates"] = new Map();
  const observer = new ResizeObserver((entries) => {
    updateResized({ entries, updates });
  });
  return { observer, updates };
};

/** 種類ごとの監視を作る。`ResizeObserver` は作成した順に通知を受け取るため、`RESIZE_PHASES` の順に作る */
const createWatches = (): Map<ResizePhase, PhaseWatch> =>
  new Map(RESIZE_PHASES.map((phase) => [phase, createWatch()]));

/** 全ての種類で監視する要素が無ければ、監視を解除して取り除く */
const discardIdleWatches = (): void => {
  const all = [...(watches?.values() ?? [])];
  if (all.some(({ updates }) => updates.size > 0)) {
    return;
  }
  for (const { observer } of all) {
    observer.disconnect();
  }
  watches = undefined;
};

/** 要素の大きさが変わった場合に、同じ種類のほかの要素の再計算とまとめて `update` の処理を進める。最初の通知は、その種類でまだ監視していない要素に付けた場合のみ届く。監視を止める関数を返却する */
export const watchResize = ({
  target,
  phase,
  update,
}: {
  target: Element;
  phase: ResizePhase;
  update: ResizeUpdate;
}): (() => void) => {
  watches ??= createWatches();
  const { observer, updates } = defined(watches.get(phase));
  /** 加えた `update` を取り除き、残りが無くなった要素の監視を止める */
  const release = (): void => {
    const added = updates.get(target);
    if (added?.delete(update) !== true) {
      return;
    }
    if (added.size === 0) {
      updates.delete(target);
      observer.unobserve(target);
    }
    discardIdleWatches();
  };
  const added = updates.get(target);
  if (added) {
    added.add(update);
    return release;
  }
  updates.set(target, new Set([update]));
  try {
    observer.observe(target);
  } catch (error) {
    release();
    throw error;
  }
  return release;
};
