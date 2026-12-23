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

/** 指定した全ての処理を、書き込みの工程と読み取りの工程にまとめた 1 つの処理にする。戻り値は処理ごとの戻り値の並び */
export const joinLayoutSteps = function* <T>(
  steps: Array<LayoutSteps<T>>,
): LayoutSteps<T[]> {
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
  const remains = (kind: LayoutStepKind): boolean =>
    running.some(({ next }) => next === kind);
  drain("write");
  while (remains("read")) {
    yield "read";
    drain("read");
    if (remains("write")) {
      yield "write";
      drain("write");
    }
  }
  return results;
};

/** 指定した全ての処理を、書き込みの工程と読み取りの工程にまとめて進め、全ての処理が終わったら、処理ごとの戻り値を並びの順で返却する */
export const runLayoutSteps = <T>(steps: Array<LayoutSteps<T>>): T[] => {
  const joined = joinLayoutSteps(steps);
  let step = joined.next();
  while (step.done !== true) {
    step = joined.next();
  }
  return step.value;
};

/** 処理が投げた例外を `onError` に渡して、その処理だけを終える（ほかの処理とまとめても、ほかの処理を止めない） */
export const guardSteps = function* ({
  steps,
  onError,
}: {
  steps: LayoutSteps<unknown>;
  onError: (error: unknown) => void;
}): LayoutSteps<void> {
  try {
    yield* steps;
  } catch (error) {
    onError(error);
  }
};
