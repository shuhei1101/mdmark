/** `null` でも `undefined` でもないことを確認して返却する。どちらかなら、作りの誤りとして例外を投げる */
export const defined = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) {
    throw new Error("値がありません");
  }
  return value;
};

/** 配列でない `null` 以外のオブジェクトか */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 値が `values` のどれかかを確認する関数を作る */
export const oneOf =
  <T>(values: readonly T[]) =>
  (value: unknown): value is T =>
    values.some((item) => item === value);

/** `table` が自身のキーとして `key` を持てば、その値を返却する */
export const entryOf = <V>({
  table,
  key,
}: {
  table: Readonly<Record<string, V>>;
  key: string;
}): V | undefined => (Object.hasOwn(table, key) ? table[key] : undefined);

/** 例外の `code`（Node の `ErrnoException` の `ENOENT` など。無ければ `undefined`） */
export const errorCodeOf = (error: unknown): unknown =>
  isRecord(error) ? error["code"] : undefined;
