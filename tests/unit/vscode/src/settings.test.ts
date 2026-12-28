import { expect, test } from "vitest";

/** 設定の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSettings = () => import("../../../../vscode/src/settings.ts");

/** キーごとの値を返却する `get` の代役を作る（無いキーは `undefined`） */
const createGet = (values: Record<string, unknown>) => {
  return (key: string) => values[key];
};

// 記載した値をそのまま読み込む（正常系）
test("test_read_settings", async () => {
  // 準備
  const { readSettings, SETTING_DEFAULTS } = await loadSettings();
  const get = createGet({
    version: "v0.6.0",
    "preview.updateDelayMs": 1000,
    "preview.theme": "dark",
  });
  // 実行
  const settings = readSettings(get);
  // 検証
  expect(settings).toEqual({
    ...SETTING_DEFAULTS,
    version: "v0.6.0",
    updateDelayMs: 1000,
    theme: "dark",
  });
});

// 入っているテーマの名前だけを読み込み、他の値は空に戻す（正常系）
test("test_read_settings_when_color_theme", async () => {
  // 準備
  const { readSettings } = await loadSettings();
  const values = ["theme-slate", "sepia", 1];
  // 実行
  const themes = values.map(
    (value) => readSettings(createGet({ colorTheme: value })).colorTheme,
  );
  // 検証
  expect(themes).toEqual(["theme-slate", "", ""]);
});

// 範囲の外・整数でない待ちと知らない配色は既定に戻す（正常系）
test("test_read_settings_when_out_of_range", async () => {
  // 準備
  const { readSettings, SETTING_DEFAULTS } = await loadSettings();
  const invalidDelays = [-1, 5001, 12.5, "300"];
  // 実行
  const results = invalidDelays.map((delay) =>
    readSettings(
      createGet({ "preview.updateDelayMs": delay, "preview.theme": "sepia" }),
    ),
  );
  const edges = [0, 5000].map((delay) =>
    readSettings(createGet({ "preview.updateDelayMs": delay })),
  );
  // 検証
  for (const settings of results) {
    expect(settings.updateDelayMs).toBe(300);
    expect(settings.theme).toBe("auto");
  }
  expect(SETTING_DEFAULTS.updateDelayMs).toBe(300);
  expect(edges.map((settings) => settings.updateDelayMs)).toEqual([0, 5000]);
});

// 範囲の秒数のみを読み込み、ほかの値は既定に戻す（正常系）
test("test_read_settings_when_timeouts", async () => {
  // 準備
  const { readSettings } = await loadSettings();
  const values = [5, 0, 3601, 1.5, "5", null];
  const readAll = (name: "responseSec" | "versionCheckSec" | "printSec") =>
    values.map(
      (value) =>
        readSettings(createGet({ [`timeouts.${name}`]: value })).timeouts[name],
    );
  // 実行・検証
  expect(readAll("responseSec")).toEqual([5, 60, 60, 60, 60, 60]);
  expect(readAll("versionCheckSec")).toEqual([5, 3, 3, 3, 3, 3]);
  expect(readAll("printSec")).toEqual([5, null, null, null, null, null]);
});
