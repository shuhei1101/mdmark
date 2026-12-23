import type { LayoutSteps } from "../shared/layout-steps.logic.ts";
import { clampDiagramHeight, RESIZE } from "./geometry.ts";

// ドラッグの間にリサイズハンドルに付ける class
const RESIZING_CLASS = "is-resizing";

// 上下キーと、高さを変える向き
const KEY_STEPS: Record<string, number> = {
  ArrowUp: -RESIZE.step,
  ArrowDown: RESIZE.step,
};

/** 文書の中の同じ順の同じ題名の図だけが同じ高さを読み込む、文書の状態の記録の鍵 */
export const diagramHeightKey = ({
  index,
  title,
}: {
  index: number;
  title: string;
}): string => `${String(index)}:${title}`;

/** リサイズハンドルのドラッグと上下キーで表示する枠の高さを変え、ダブルクリックで今の倍率の図の全体が収まる高さにし、変えた高さを保つ。付けたときに保った高さを当て、その高さと操作を削除する関数を返却する処理を、書き込みと読み取りの工程に区切って返却する */
export const attachDiagramResize = function* ({
  viewport,
  handle,
  key,
  heights,
  fit: fitHeight,
  onResize,
}: {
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
}): LayoutSteps<{ restored: number | null; detach: () => void }> {
  const controller = new AbortController();
  const { signal } = controller;

  /** スクリーンリーダーの値（今の高さ `height` と、図の全体が収まる高さ `fit` までの変えられる範囲）を書き換える */
  const updateValues = ({
    height,
    fit,
  }: {
    height: number;
    fit: number;
  }): void => {
    handle.setAttribute("aria-valuenow", String(Math.round(height)));
    handle.setAttribute("aria-valuemin", String(RESIZE.min));
    handle.setAttribute(
      "aria-valuemax",
      String(Math.round(Math.max(RESIZE.min, fit, height))),
    );
    handle.setAttribute("aria-valuetext", `${String(Math.round(height))}px`);
  };

  /** 高さを範囲に収めて当て、保って通知する */
  const setHeight = (height: number): void => {
    const next = clampDiagramHeight(height);
    viewport.style.height = `${String(next)}px`;
    updateValues({ height: next, fit: fitHeight() });
    heights.set(key, Math.round(next));
    onResize(next);
  };

  const currentHeight = (): number => viewport.getBoundingClientRect().height;

  // ドラッグ: 縦の移動の分だけ高さを変える。`RESIZE.dragThreshold` 未満の動きでは変えない
  let drag:
    | { y: number; height: number; id: number; moved: boolean }
    | undefined;
  handle.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      drag = {
        y: event.clientY,
        height: currentHeight(),
        id: event.pointerId,
        moved: false,
      };
      handle.setPointerCapture(event.pointerId);
      handle.classList.add(RESIZING_CLASS);
    },
    { signal },
  );
  handle.addEventListener(
    "pointermove",
    (event) => {
      if (!drag || event.pointerId !== drag.id) {
        return;
      }
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.abs(dy) < RESIZE.dragThreshold) {
        return;
      }
      drag.moved = true;
      setHeight(drag.height + dy);
    },
    { signal },
  );
  const endDrag = (): void => {
    drag = undefined;
    handle.classList.remove(RESIZING_CLASS);
  };
  handle.addEventListener("pointerup", endDrag, { signal });
  handle.addEventListener("pointercancel", endDrag, { signal });

  // 上下キー: 1 回で `RESIZE.step` ずつ変える
  handle.addEventListener(
    "keydown",
    (event) => {
      const step = KEY_STEPS[event.key];
      if (step === undefined) {
        return;
      }
      event.preventDefault();
      setHeight(currentHeight() + step);
    },
    { signal },
  );

  // ダブルクリック: 倍率を変えずに、今の倍率の図の全体が収まる高さにする
  handle.addEventListener(
    "dblclick",
    () => {
      setHeight(fitHeight());
    },
    { signal },
  );

  // 保った高さは、操作で変えるときと同じく範囲に収めて適用する
  const kept = heights.get(key);
  const restored = kept === undefined ? null : clampDiagramHeight(kept);
  if (restored !== null) {
    viewport.style.height = `${String(restored)}px`;
  }
  yield "read";
  const values = { height: restored ?? currentHeight(), fit: fitHeight() };
  yield "write";
  updateValues(values);
  return {
    restored,
    detach: () => {
      controller.abort();
    },
  };
};
