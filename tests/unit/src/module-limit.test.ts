import { beforeEach, expect, test, vi } from "vitest";
import { unchecked } from "../../unchecked.ts";

/** 読み込みの上限の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadModuleLimit = () => import("../../../src/module-limit.ts");

/** 設定の処理を読み込む */
const loadConfig = () => import("../../../src/config.ts");

// ページ全体の既定はモジュールの中に残るため、テストごとに読み込み直す
beforeEach(() => {
  vi.resetModules();
});

// 範囲外の値を拒み、前の値を保つ（異常系）
test("test_set_default_timeouts_when_out_of_range", async () => {
  // 準備
  const { setDefaultTimeouts, pageModuleLimit } = await loadModuleLimit();
  setDefaultTimeouts({ moduleSec: 1 });
  for (const value of [0, 3601, 1.5, "1"]) {
    const set = () => {
      setDefaultTimeouts({ moduleSec: unchecked<number>(value) });
    };
    // 実行・検証
    expect(set).toThrow(TypeError);
    expect(set).toThrow("moduleSec");
  }
  expect(pageModuleLimit().sec).toBe(1);
});

// 設定、ページ全体の既定、60 秒の順に使用する（正常系）
test("test_mount_module_limit", async () => {
  // 準備
  const { mountModuleLimit, setDefaultTimeouts } = await loadModuleLimit();
  const { resolveConfig } = await loadConfig();
  const configs = [
    resolveConfig({ config: { timeouts: { moduleSec: 10 } } }),
    resolveConfig({}),
  ];
  // 実行
  const before = configs.map(mountModuleLimit);
  setDefaultTimeouts({ moduleSec: 5 });
  const after = configs.map(mountModuleLimit);
  // 検証
  expect(before.map(({ sec }) => sec)).toEqual([10, 60]);
  expect(after.map(({ sec }) => sec)).toEqual([10, 5]);
  for (const { key } of [...before, ...after]) {
    expect(key).toBe("設定 timeouts.moduleSec");
  }
});

// ページ全体の既定、60 秒の順に使用する（正常系）
test("test_page_module_limit", async () => {
  // 準備
  const { pageModuleLimit, setDefaultTimeouts } = await loadModuleLimit();
  // 実行
  const before = pageModuleLimit();
  setDefaultTimeouts({ moduleSec: 5 });
  const after = pageModuleLimit();
  // 検証
  expect(before).toEqual({ sec: 60, key: "setDefaultTimeouts" });
  expect(after).toEqual({ sec: 5, key: "setDefaultTimeouts" });
});
