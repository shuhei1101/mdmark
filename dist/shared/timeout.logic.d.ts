/** 待ちの上限の秒数と、上限を変更する方法 */
export type TimeoutLimit = {
    /** 上限の秒数 */
    sec: number;
    /** 時間切れの文に入れる、変更する設定か関数の呼び名（`設定 timeouts.moduleSec`・`setDefaultTimeouts` など） */
    key: string;
};
/** 利用者が変更できる全ての上限に許可する秒数の最小と最大 */
export declare const TIMEOUT_RANGE_SEC: {
    min: number;
    max: number;
};
/** 設定の `timeouts` のキーが無い場合と、値が範囲外の場合に使用する秒数 */
export declare const DEFAULT_TIMEOUTS_SEC: {
    moduleSec: number;
    commandSec: number;
};
/** 値が `TIMEOUT_RANGE_SEC` の範囲の整数か */
export declare const isTimeoutSec: (value: unknown) => value is number;
/** 重ねた設定の `timeouts` の値から上限を作る。値が無い・範囲外の場合は `DEFAULT_TIMEOUTS_SEC` を使用する */
export declare const configLimit: ({ config, name, }: {
    config: {
        timeouts?: unknown;
    };
    name: keyof typeof DEFAULT_TIMEOUTS_SEC;
}) => TimeoutLimit;
/** `{秒数} 秒以内に{事象}でした。待つ時間は{key}で変更できます` を返却する。`key` の英字の側に半角空白を配置する */
export declare const timeoutMessage: ({ limit, event, }: {
    limit: TimeoutLimit;
    /** 終わらなかった事象（コマンドの完了は `終わりません`） */
    event?: string | undefined;
}) => string;
/** 上限まで終わらなかったことを表す誤り */
export declare class TimeoutError extends Error {
    name: string;
    /** 超えた上限 */
    readonly limit: TimeoutLimit;
    constructor({ limit, event, }: {
        limit: TimeoutLimit;
        event?: string | undefined;
    });
}
/** 処理を始め、上限までに解決しなければ `TimeoutError` で reject する。`import()` など中断できない処理に使用し、遅れて届いた結果は使用しない */
export declare const withTimeout: <T>({ run, limit, event, }: {
    run: () => Promise<T>;
    limit: TimeoutLimit;
    event?: string | undefined;
}) => Promise<T>;
/** 上限で中断する signal を指定して処理を始め、上限で打ち切った場合は `TimeoutError` で reject する */
export declare const withAbort: <T>({ run, limit, }: {
    run: (signal: AbortSignal) => Promise<T>;
    limit: TimeoutLimit;
}) => Promise<T>;
