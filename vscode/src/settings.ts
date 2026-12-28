import {
  isTimeoutSec,
  type TimeoutLimit,
} from "../../src/shared/timeout.logic.ts";

/** 拡張機能の設定 */
export type PreviewSettings = {
  /** `mdmark.version` */
  version: string;
  /** `mdmark.configPath` */
  configPath: string;
  /** `mdmark.preview.liveUpdate` */
  liveUpdate: boolean;
  /** `mdmark.preview.updateDelayMs`（範囲の外の値は既定に戻す） */
  updateDelayMs: number;
  /** `mdmark.preview.scrollPreviewWithEditor` */
  scrollPreviewWithEditor: boolean;
  /** `mdmark.preview.scrollEditorWithPreview` */
  scrollEditorWithPreview: boolean;
  /** `mdmark.preview.theme`（知らない値は `auto`） */
  theme: "auto" | "light" | "dark";
  /** `mdmark.export.outputDir` */
  outputDir: string;
  /** `mdmark.colorTheme`（知らない値と文字列でない値は `""`。空は設定ファイルに従う） */
  colorTheme:
    | ""
    | "dev-swiss"
    | "theme-paper"
    | "theme-slate"
    | "theme-contrast";
  /** `mdmark.timeouts.*` の待ちの上限の秒数（範囲の外の値は既定に戻す） */
  timeouts: {
    /** サーバーの応答を待つ上限 */
    responseSec: number;
    /** 前回のバージョンがある場合に、最新のバージョンの確認を待つ上限 */
    versionCheckSec: number;
    /** 印刷の前に描画の完了を待つ上限。`null` は設定ファイルの `timeouts.moduleSec` から決める */
    printSec: number | null;
  };
};

/** 設定が無いか型が違うときに使用する値。`package.json` の `contributes.configuration` の `default` と同じ値 */
export const SETTING_DEFAULTS: PreviewSettings = {
  version: "latest",
  configPath: "",
  liveUpdate: true,
  updateDelayMs: 300,
  scrollPreviewWithEditor: true,
  scrollEditorWithPreview: true,
  theme: "auto",
  outputDir: "",
  colorTheme: "",
  timeouts: { responseSec: 60, versionCheckSec: 3, printSec: null },
};

/** `mdmark.preview.updateDelayMs` に許すミリ秒の最小と最大 */
export const UPDATE_DELAY_RANGE = { min: 0, max: 5000 };

/** 配色に許す値 */
const THEMES = ["auto", "light", "dark"] as const;

/** `mdmark.colorTheme` に許す値 */
const COLOR_THEMES = [
  "",
  "dev-swiss",
  "theme-paper",
  "theme-slate",
  "theme-contrast",
] as const;

/** 文字列の設定を読み込む。文字列でなければ既定 */
const stringOf = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: string;
}): string => {
  return typeof value === "string" ? value : fallback;
};

/** 真偽値の設定を読み込む。真偽値でなければ既定 */
const booleanOf = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: boolean;
}): boolean => {
  return typeof value === "boolean" ? value : fallback;
};

/** 待ちの上限の設定を読み込む。使用できる秒数でなければ既定 */
const secOf = <T extends number | null>({
  value,
  fallback,
}: {
  value: unknown;
  fallback: T;
}): number | T => {
  return isTimeoutSec(value) ? value : fallback;
};

/** 設定 `mdmark.timeouts.responseSec` の上限 */
export const responseLimit = ({
  responseSec,
}: {
  responseSec: number;
}): TimeoutLimit => ({
  sec: responseSec,
  key: "設定 mdmark.timeouts.responseSec",
});

/** `mdmark` の設定の値を読み込み、型が違う値と範囲の外の値を `SETTING_DEFAULTS` に戻して返却する。`get` は `mdmark.` を除いたキーの値を返却する */
export const readSettings = (
  get: (key: string) => unknown,
): PreviewSettings => {
  const delay = get("preview.updateDelayMs");
  const theme = get("preview.theme");
  const colorTheme = get("colorTheme");
  return {
    version: stringOf({
      value: get("version"),
      fallback: SETTING_DEFAULTS.version,
    }),
    configPath: stringOf({
      value: get("configPath"),
      fallback: SETTING_DEFAULTS.configPath,
    }),
    liveUpdate: booleanOf({
      value: get("preview.liveUpdate"),
      fallback: SETTING_DEFAULTS.liveUpdate,
    }),
    updateDelayMs:
      typeof delay === "number" &&
      Number.isInteger(delay) &&
      delay >= UPDATE_DELAY_RANGE.min &&
      delay <= UPDATE_DELAY_RANGE.max
        ? delay
        : SETTING_DEFAULTS.updateDelayMs,
    scrollPreviewWithEditor: booleanOf({
      value: get("preview.scrollPreviewWithEditor"),
      fallback: SETTING_DEFAULTS.scrollPreviewWithEditor,
    }),
    scrollEditorWithPreview: booleanOf({
      value: get("preview.scrollEditorWithPreview"),
      fallback: SETTING_DEFAULTS.scrollEditorWithPreview,
    }),
    theme: THEMES.find((name) => name === theme) ?? SETTING_DEFAULTS.theme,
    outputDir: stringOf({
      value: get("export.outputDir"),
      fallback: SETTING_DEFAULTS.outputDir,
    }),
    colorTheme:
      COLOR_THEMES.find((name) => name === colorTheme) ??
      SETTING_DEFAULTS.colorTheme,
    timeouts: {
      responseSec: secOf({
        value: get("timeouts.responseSec"),
        fallback: SETTING_DEFAULTS.timeouts.responseSec,
      }),
      versionCheckSec: secOf({
        value: get("timeouts.versionCheckSec"),
        fallback: SETTING_DEFAULTS.timeouts.versionCheckSec,
      }),
      printSec: secOf({
        value: get("timeouts.printSec"),
        fallback: SETTING_DEFAULTS.timeouts.printSec,
      }),
    },
  };
};
