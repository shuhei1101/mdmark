import { isRecord } from "./narrow.logic.ts";

/** 待ちの上限の秒数と、上限を変更する方法 */
export type TimeoutLimit = {
  /** 上限の秒数 */
  sec: number;
  /** 時間切れの文に入れる、変更する設定か関数の呼び名（`設定 timeouts.moduleSec`・`setDefaultTimeouts` など） */
  key: string;
};

/** 利用者が変更できる全ての上限に許可する秒数の最小と最大 */
export const TIMEOUT_RANGE_SEC = { min: 1, max: 3600 };

/** 設定の `timeouts` のキーが無い場合と、値が範囲外の場合に使用する秒数 */
export const DEFAULT_TIMEOUTS_SEC = { moduleSec: 60, commandSec: 600 };

/** 値が `TIMEOUT_RANGE_SEC` の範囲の整数か */
export const isTimeoutSec = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= TIMEOUT_RANGE_SEC.min &&
  value <= TIMEOUT_RANGE_SEC.max;

/** 重ねた設定の `timeouts` の値から上限を作る。値が無い・範囲外の場合は `DEFAULT_TIMEOUTS_SEC` を使用する */
export const configLimit = ({
  config,
  name,
}: {
  config: { timeouts?: unknown };
  name: keyof typeof DEFAULT_TIMEOUTS_SEC;
}): TimeoutLimit => {
  const value = isRecord(config.timeouts) ? config.timeouts[name] : undefined;
  return {
    sec: isTimeoutSec(value) ? value : DEFAULT_TIMEOUTS_SEC[name],
    key: `設定 timeouts.${name}`,
  };
};

/** `{秒数} 秒以内に{事象}でした。待つ時間は{key}で変更できます` を返却する。`key` の英字の側に半角空白を配置する */
export const timeoutMessage = ({
  limit,
  event = "応答がありません",
}: {
  limit: TimeoutLimit;
  /** 終わらなかった事象（コマンドの完了は `終わりません`） */
  event?: string | undefined;
}): string => {
  const before = /^[A-Za-z0-9]/.test(limit.key) ? " " : "";
  const after = /[A-Za-z0-9]$/.test(limit.key) ? " " : "";
  return `${String(limit.sec)} 秒以内に${event}でした。待つ時間は${before}${limit.key}${after}で変更できます`;
};

/** 上限まで終わらなかったことを表す誤り */
export class TimeoutError extends Error {
  override name = "TimeoutError";
  /** 超えた上限 */
  readonly limit: TimeoutLimit;

  constructor({
    limit,
    event,
  }: {
    limit: TimeoutLimit;
    event?: string | undefined;
  }) {
    super(timeoutMessage({ limit, event }));
    this.limit = limit;
  }
}

/** 処理を始め、上限までに解決しなければ `TimeoutError` で reject する。`import()` など中断できない処理に使用し、遅れて届いた結果は使用しない */
export const withTimeout = <T>({
  run,
  limit,
  event,
}: {
  run: () => Promise<T>;
  limit: TimeoutLimit;
  event?: string | undefined;
}): Promise<T> =>
  new Promise((...[resolve, reject]) => {
    const timer = setTimeout(() => {
      reject(new TimeoutError({ limit, event }));
    }, limit.sec * 1000);
    // 同期で投げた例外も reject にする
    new Promise<T>((start) => {
      start(run());
    })
      .finally(() => {
        clearTimeout(timer);
      })
      .then(resolve, reject);
  });

/** 上限で中断する signal を指定して処理を始め、上限で打ち切った場合は `TimeoutError` で reject する */
export const withAbort = async <T>({
  run,
  limit,
}: {
  run: (signal: AbortSignal) => Promise<T>;
  limit: TimeoutLimit;
}): Promise<T> => {
  const signal = AbortSignal.timeout(limit.sec * 1000);
  try {
    return await run(signal);
  } catch (error) {
    throw signal.aborted ? new TimeoutError({ limit }) : error;
  }
};
