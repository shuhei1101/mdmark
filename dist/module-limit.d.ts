import type { ResolvedConfig } from "./config.ts";
import { type TimeoutLimit } from "./shared/timeout.logic.ts";
/** ページ全体の、部品と外部ライブラリのモジュール 1 つの読み込みを待つ上限を変更する。範囲外の値は `TypeError` を投げ、前の値を変えない */
export declare const setDefaultTimeouts: ({ moduleSec, }: {
    /** 上限の秒数（1〜3600 の整数） */
    moduleSec: number;
}) => void;
/** `mount` のモジュールの読み込みの上限。設定の `timeouts.moduleSec`、ページ全体の既定、60 秒の順に使用する */
export declare const mountModuleLimit: (config: ResolvedConfig) => TimeoutLimit;
/** 設定を受け取らない `mountView`・`mountComments`・カスタム要素の、モジュールの読み込みの上限。ページ全体の既定、60 秒の順に使用する */
export declare const pageModuleLimit: () => TimeoutLimit;
