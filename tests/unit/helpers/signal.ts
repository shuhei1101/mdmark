/** 続きのマイクロタスクが全て終わる次のタスクまでに、Promise が解決か reject をしたか */
export const isSettled = async (
  promise: Promise<unknown>,
): Promise<boolean> => {
  let settled = false;
  const settle = () => {
    settled = true;
  };
  promise.then(settle, settle);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return settled;
};

/** テストの合図で解決か reject をする Promise */
export type Signal<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
};

/** テストの合図で解決か reject をする Promise を作る */
export const createSignal = <T = void>(): Signal<T> => {
  let settle: (value: T | PromiseLike<T>) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return {
    promise,
    resolve: (value) => {
      settle(value);
    },
    reject: (error) => {
      settle(Promise.reject(error));
    },
  };
};
