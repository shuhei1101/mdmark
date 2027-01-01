// 外部から受ける値は `unknown` で受け、このファイルの判定の関数で絞る。確認した後の型で受けると、`no-unnecessary-condition` が確認を不要と判定する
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

/** 文字か */
export const isString = (value: unknown): value is string =>
  typeof value === "string";

/** `NaN` でない数か */
export const isNumber = (value: unknown): value is number =>
  typeof value === "number" && !Number.isNaN(value);

/** 真偽値か */
export const isBoolean = (value: unknown): value is boolean =>
  typeof value === "boolean";

/** 型の判定の関数 */
type Guard<T> = (value: unknown) => value is T;

/** 型の判定の関数が絞る型 */
type Guarded<F> = F extends Guard<infer T> ? T : never;

/** 配列で、全ての要素が `is` で真になるかを確認する関数を作る */
export const arrayOf =
  <T>(is: Guard<T>) =>
  (value: unknown): value is T[] =>
    Array.isArray(value) && value.every((item) => is(item));

/** オブジェクトで、自身の全てのキーの値が `is` で真になるかを確認する関数を作る */
export const recordOf =
  <T>(is: Guard<T>) =>
  (value: unknown): value is Record<string, T> =>
    isRecord(value) && Object.values(value).every((item) => is(item));

/** `undefined` か、`is` で真になるかを確認する関数を作る */
export const orUndefined =
  <T>(is: Guard<T>) =>
  (value: unknown): value is T | undefined =>
    value === undefined || is(value);

/** キーから型の判定の関数への対応表 */
type GuardTable = Record<string, Guard<unknown>>;

/** `objectOf` が作る判定の関数が絞る型（`optional` を指定しないときの `O` は `GuardTable` のままになるため、省略できるキーを持たない） */
type ObjectOf<R extends GuardTable, O extends GuardTable> = {
  [K in keyof R]: Guarded<R[K]>;
} & (string extends keyof O ? unknown : { [K in keyof O]?: Guarded<O[K]> });

/** オブジェクトで、`required` のキーを自身のキーとして持ってその値がそのキーの判定で真になり、`optional` のキーは無いかその値がそのキーの判定で真になるかを確認する関数を作る。`undefined` を認めるキーは `orUndefined` の判定を指定する */
export const objectOf =
  <R extends GuardTable, O extends GuardTable>({
    required,
    optional,
  }: {
    required: R;
    optional?: O;
  }) =>
  (value: unknown): value is ObjectOf<R, O> =>
    isRecord(value) &&
    Object.entries(required).every(
      ([key, is]) => Object.hasOwn(value, key) && is(value[key]),
    ) &&
    Object.entries(optional ?? {}).every(
      ([key, is]) => !Object.hasOwn(value, key) || is(value[key]),
    );
