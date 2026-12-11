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
