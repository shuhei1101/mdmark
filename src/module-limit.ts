import type { ResolvedConfig } from "./config.ts";
import {
  DEFAULT_TIMEOUTS_SEC,
  isTimeoutSec,
  TIMEOUT_RANGE_SEC,
  type TimeoutLimit,
} from "./shared/timeout.logic.ts";

// 部品の配布ファイル（`dist/map.js` など）から import すると、この値を持たないコピーを読み取る。部品へは、`dist/index.js` の側が決めた上限を引数で指定する
/** `setDefaultTimeouts` が入れる、ページ全体の読み込みの上限の秒数 */
let pageModuleSec: number | undefined;

/** ページ全体の、部品と外部ライブラリのモジュール 1 つの読み込みを待つ上限を変更する。範囲外の値は `TypeError` を投げ、前の値を変えない */
export const setDefaultTimeouts = ({
  moduleSec,
}: {
  /** 上限の秒数（1〜3600 の整数） */
  moduleSec: number;
}): void => {
  if (!isTimeoutSec(moduleSec)) {
    throw new TypeError(
      `moduleSec は ${String(TIMEOUT_RANGE_SEC.min)}〜${String(TIMEOUT_RANGE_SEC.max)} の整数で指定してください: ${String(moduleSec)}`,
    );
  }
  pageModuleSec = moduleSec;
};

/** `mount` のモジュールの読み込みの上限。設定の `timeouts.moduleSec`、ページ全体の既定、60 秒の順に使用する */
export const mountModuleLimit = (config: ResolvedConfig): TimeoutLimit => ({
  sec:
    config.timeouts.moduleSec ??
    pageModuleSec ??
    DEFAULT_TIMEOUTS_SEC.moduleSec,
  key: "設定 timeouts.moduleSec",
});

/** 設定を受け取らない `mountView`・`mountComments`・カスタム要素の、モジュールの読み込みの上限。ページ全体の既定、60 秒の順に使用する */
export const pageModuleLimit = (): TimeoutLimit => ({
  sec: pageModuleSec ?? DEFAULT_TIMEOUTS_SEC.moduleSec,
  key: "setDefaultTimeouts",
});
