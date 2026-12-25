/** 編集中の押下の監視 */
export type CellPressWatch = {
  /** 入力欄の外を押している間なら、確定を待つ状態にして `true` を返却する */
  defer: () => boolean;
  /** 確定を待っていれば、その場で確定する */
  settle: () => void;
  /** 受け取りを解除する */
  stop: () => void;
};

/** 押したボタンを離したことを表すイベント */
const RELEASE_EVENTS = ["mouseup", "dragend"] as const;

/** 離したことが届かない押下を終えるイベント */
const INTERRUPT_EVENTS = ["keydown", "contextmenu", "blur"] as const;

/** 押した操作の処理が終わるのを待っている監視の数（どの表の描画も待つため、ページで 1 つにする） */
let pendingCount = 0;

/** 待ち終えた時点で呼ぶ処理（予約した順） */
const reservedRuns: Array<() => void> = [];

/** 待っている監視を 1 つ減らし、無くなったら予約した処理を呼ぶ */
const finishPress = (): void => {
  pendingCount -= 1;
  if (pendingCount > 0) {
    return;
  }
  for (const run of reservedRuns.splice(0)) {
    run();
  }
};

/** どれかの表で、フォーカスが外れてから、押した操作の処理が終わった後の次のタスクまでの間か */
export const isCellPressPending = (): boolean => pendingCount > 0;

/** 押した操作の処理が終わった後に 1 回だけ呼ぶ処理を予約する */
export const afterCellPress = (run: () => void): void => {
  reservedRuns.push(run);
};

/** 編集を始めてから終えるまで `window` で押下を受け、押した要素の処理より前か、押下が終わった後に 1 回だけ確定する */
export const watchCellPress = ({
  cell,
  commit,
}: {
  cell: HTMLElement;
  commit: () => void;
}): CellPressWatch => {
  /** セルの外を押している間か */
  let isPressed = false;
  /** 押下が終わるまで確定を待っているか */
  let isWaiting = false;

  /** 確定を待つ状態を終え、押した操作の処理が終わった後の次のタスクで、描画の待ちを解く */
  const endWaiting = (): void => {
    isWaiting = false;
    isPressed = false;
    setTimeout(finishPress);
  };
  const settle = (): void => {
    if (isWaiting) {
      endWaiting();
      commit();
    }
  };
  const onMouseDown = (event: MouseEvent): void => {
    if (isWaiting) {
      settle();
      return;
    }
    isPressed =
      event.button === 0 &&
      !(event.target instanceof Node && cell.contains(event.target));
  };
  const onRelease = (): void => {
    if (isWaiting) {
      // 同じ押下の `click` が先に発生していれば、確定済みになる
      setTimeout(settle);
    } else {
      isPressed = false;
    }
  };
  /** 離したことが届かない押下を終える */
  const onInterrupt = (event: Event): void => {
    // `blur` は、要素のフォーカスが外れたときにもキャプチャで届く
    if (event.type === "blur" && event.target !== window) {
      return;
    }
    if (isWaiting) {
      settle();
    } else {
      isPressed = false;
    }
  };

  const capture = { capture: true };
  window.addEventListener("mousedown", onMouseDown, capture);
  window.addEventListener("click", settle, capture);
  for (const type of RELEASE_EVENTS) {
    window.addEventListener(type, onRelease, capture);
  }
  for (const type of INTERRUPT_EVENTS) {
    window.addEventListener(type, onInterrupt, capture);
  }
  return {
    defer: () => {
      if (isPressed && !isWaiting) {
        isWaiting = true;
        pendingCount += 1;
      }
      return isWaiting;
    },
    settle,
    stop: () => {
      window.removeEventListener("mousedown", onMouseDown, capture);
      window.removeEventListener("click", settle, capture);
      for (const type of RELEASE_EVENTS) {
        window.removeEventListener(type, onRelease, capture);
      }
      for (const type of INTERRUPT_EVENTS) {
        window.removeEventListener(type, onInterrupt, capture);
      }
      isPressed = false;
      if (isWaiting) {
        endWaiting();
      }
    },
  };
};
