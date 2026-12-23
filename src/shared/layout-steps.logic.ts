/** 工程の種類（レイアウトの書き込みか読み取り） */
type LayoutStepKind = "write" | "read";

/** レイアウトの書き込みと読み取りの切り替わりで、次の工程の種類を `yield` する処理。最初の `yield` までは書き込みの工程として扱う */
export type LayoutSteps<T> = Generator<LayoutStepKind, T, void>;

/** 進めている処理。`next` は次の工程の種類（終わった処理は `undefined`） */
type RunningSteps<T> = {
  steps: LayoutSteps<T>;
  index: number;
  next: LayoutStepKind | undefined;
};

/** 指定した全ての処理を、書き込みの工程と読み取りの工程にまとめて進め、全ての処理が終わったら、処理ごとの戻り値を並びの順で返却する */
export const runLayoutSteps = <T>(steps: Array<LayoutSteps<T>>): T[] => {
  const results: T[] = [];
  const running = steps.map(
    (...[item, index]): RunningSteps<T> => ({
      steps: item,
      index,
      next: "write",
    }),
  );
  /** 次が `kind` の処理が無くなるまで、並びの順に 1 工程ずつ進める */
  const drain = (kind: LayoutStepKind): void => {
    let targets = running.filter(({ next }) => next === kind);
    while (targets.length > 0) {
      for (const target of targets) {
        const { done, value } = target.steps.next();
        if (done === true) {
          target.next = undefined;
          results[target.index] = value;
        } else {
          target.next = value;
        }
      }
      targets = targets.filter(({ next }) => next === kind);
    }
  };
  while (running.some(({ next }) => next !== undefined)) {
    drain("write");
    drain("read");
  }
  return results;
};
