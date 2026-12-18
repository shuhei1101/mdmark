/** `null` でも `undefined` でもないことを確認して返却する。どちらかなら、作りの誤りとして例外を投げる */
export declare const defined: <T>(value: T | null | undefined) => T;
/** 配列でない `null` 以外のオブジェクトか */
export declare const isRecord: (value: unknown) => value is Record<string, unknown>;
/** 値が `values` のどれかかを確認する関数を作る */
export declare const oneOf: <T>(values: readonly T[]) => (value: unknown) => value is T;
/** `table` が自身のキーとして `key` を持てば、その値を返却する */
export declare const entryOf: <V>({ table, key, }: {
    table: Readonly<Record<string, V>>;
    key: string;
}) => V | undefined;
/** 例外の `code`（Node の `ErrnoException` の `ENOENT` など。無ければ `undefined`） */
export declare const errorCodeOf: (error: unknown) => unknown;
/** 文字か */
export declare const isString: (value: unknown) => value is string;
/** `NaN` でない数か */
export declare const isNumber: (value: unknown) => value is number;
/** 真偽値か */
export declare const isBoolean: (value: unknown) => value is boolean;
/** 型の判定の関数 */
type Guard<T> = (value: unknown) => value is T;
/** 型の判定の関数が絞る型 */
type Guarded<F> = F extends Guard<infer T> ? T : never;
/** 配列で、全ての要素が `is` で真になるかを確認する関数を作る */
export declare const arrayOf: <T>(is: Guard<T>) => (value: unknown) => value is T[];
/** オブジェクトで、自身の全てのキーの値が `is` で真になるかを確認する関数を作る */
export declare const recordOf: <T>(is: Guard<T>) => (value: unknown) => value is Record<string, T>;
/** `undefined` か、`is` で真になるかを確認する関数を作る */
export declare const orUndefined: <T>(is: Guard<T>) => (value: unknown) => value is T | undefined;
/** キーから型の判定の関数への対応表 */
type GuardTable = Record<string, Guard<unknown>>;
/** `objectOf` が作る判定の関数が絞る型（`optional` を指定しないときの `O` は `GuardTable` のままになるため、省略できるキーを持たない） */
type ObjectOf<R extends GuardTable, O extends GuardTable> = {
    [K in keyof R]: Guarded<R[K]>;
} & (string extends keyof O ? unknown : {
    [K in keyof O]?: Guarded<O[K]>;
});
/** オブジェクトで、`required` のキーを自身のキーとして持ってその値がそのキーの判定で真になり、`optional` のキーは無いかその値がそのキーの判定で真になるかを確認する関数を作る。`undefined` を認めるキーは `orUndefined` の判定を指定する */
export declare const objectOf: <R extends GuardTable, O extends GuardTable>({ required, optional, }: {
    required: R;
    optional?: O;
}) => (value: unknown) => value is ObjectOf<R, O>;
export {};
