/** 完了を待たずに始めた描画の処理を、描画ごとにまとめて待つ記録 */
export type DrawnWaits = {
  /** 次の描画を始める。前の描画の待ちを打ち切り、記録を空にする */
  start: () => void;
  /** 今の描画に、終わるのを待つ処理を追加する。`wait` は `whenDrawn` が待つたびに呼ぶ */
  add: (wait: () => Promise<unknown>) => void;
  /** 文書を片付ける。待っている `whenDrawn` を解決し、以降の `whenDrawn` は待たずに解決する */
  end: () => void;
  /** 今の描画の処理が全て終わったら解決する。reject しない */
  whenDrawn: () => Promise<void>;
};

/** 1 回の描画の、待つ処理の並びと打ち切り */
type Drawing = {
  waits: Array<() => Promise<unknown>>;
  /** 描画が打ち切られたら解決する */
  stopped: Promise<void>;
  stop: () => void;
};

/** 待つ処理の無い描画を作る */
const createDrawing = (): Drawing => {
  let stop = (): void => undefined;
  const stopped = new Promise<void>((resolve) => {
    stop = resolve;
  });
  return { waits: [], stopped, stop };
};

/** 描画の待ちの記録を作る */
export const createDrawnWaits = (): DrawnWaits => {
  // 片付けた後は undefined
  let drawing: Drawing | undefined = createDrawing();
  const whenDrawn = async (): Promise<void> => {
    let current = drawing;
    while (current !== undefined) {
      await Promise.race([
        Promise.allSettled(current.waits.map((wait) => wait())),
        current.stopped,
      ]);
      // 待つ間に描画が替わっていれば、替わった描画を待つ
      if (current === drawing) {
        return;
      }
      current = drawing;
    }
  };
  return {
    start: () => {
      drawing?.stop();
      drawing = createDrawing();
    },
    add: (wait) => {
      drawing?.waits.push(wait);
    },
    end: () => {
      drawing?.stop();
      drawing = undefined;
    },
    whenDrawn,
  };
};
