// 確認できる値には使用せず、`checked.ts` か `value-at.ts` の関数で確認する
/** 型を検めずに `T` として受ける判定（テストで、型に合わない値や一部だけの偽物を渡すために使用する） */
const isUnchecked = <T>(_value: unknown): _value is T => true;

/** テストで、型に合わない値・一部だけの偽物と、`import()` などで読み込んだモジュールを、受ける側の型 `T` として渡す */
export const unchecked = <T>(value: unknown): T => {
  if (!isUnchecked<T>(value)) {
    throw new TypeError("値を受けられません");
  }
  return value;
};
