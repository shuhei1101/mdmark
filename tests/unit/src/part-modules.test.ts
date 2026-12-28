import { expect, test, vi } from "vitest";
import type { ImportModule } from "../../../src/part-modules.ts";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { errorOf } from "../../checked.ts";
import { unchecked } from "../../unchecked.ts";
import { LONG_LIMIT, SHORT_LIMIT } from "../helpers/limits.ts";

/** 部品のモジュールを読み込む処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPartModules = () => import("../../../src/part-modules.ts");

/** 読み込んだ記録と読み込みの差し替えを空にした、部品のモジュールを読み込む処理を返却する */
const freshPartModules = async () => {
  const partModules = await loadPartModules();
  partModules.clearPartModules();
  partModules.partModuleLoaders.clear();
  return partModules;
};

/** ビューの部品のモジュールの構造 */
const VIEW_MODULE = { drawView: () => () => {}, attachView: () => () => {} };

// 隣の配布ファイルを読み込み、同じ名前は 1 回だけ読み込む（正常系）
test("test_load_part_module", async () => {
  // 準備
  const { loadPartModule } = await freshPartModules();
  const importModule = vi.fn<ImportModule>(() => Promise.resolve(VIEW_MODULE));
  // 実行
  const first = await loadPartModule({
    limit: LONG_LIMIT,
    name: "view",
    importModule,
  });
  const second = await loadPartModule({
    limit: LONG_LIMIT,
    name: "view",
    importModule,
  });
  // 検証
  expect(importModule).toHaveBeenCalledTimes(1);
  expect(importModule.mock.calls[0]?.[0]).toMatch(/view\.js$/);
  expect(second).toBe(first);
  expect(first.module).toBe(VIEW_MODULE);
});

// 差し替えた関数で読み込み、URL を読み込まない（正常系）
test("test_load_part_module_when_loader", async () => {
  // 準備
  const { loadPartModule, setPartModuleLoader } = await freshPartModules();
  const importModule = vi.fn<ImportModule>(() => Promise.resolve(VIEW_MODULE));
  setPartModuleLoader({
    name: "view",
    loader: () => Promise.resolve(VIEW_MODULE),
  });
  // 実行
  const loaded = await loadPartModule({
    limit: LONG_LIMIT,
    name: "view",
    importModule,
  });
  // 検証
  expect(importModule).not.toHaveBeenCalled();
  expect(loaded.module).toBe(VIEW_MODULE);
  expect(loaded.url).toBe("view.js");
});

// 関数を export しないモジュールを拒む（異常系）
test("test_load_part_module_when_shape_mismatch", async () => {
  // 準備
  const { loadPartModule } = await freshPartModules();
  const importModule = vi.fn<ImportModule>(() => Promise.resolve({}));
  // 実行
  const loading = loadPartModule({
    limit: LONG_LIMIT,
    name: "comments",
    importModule,
  });
  // 検証
  const error: unknown = await loading.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(Error);
  expect(errorOf(error).message).toContain("attachComments");
  expect(errorOf(error).cause).toBe(importModule.mock.calls[0]?.[0]);
});

// 読み込めないモジュールは元のエラーで reject し、次も再読み込みしない（異常系）
test("test_load_part_module_when_rejected", async () => {
  // 準備
  const { loadPartModule } = await freshPartModules();
  const failure = new Error("network");
  const importModule = vi.fn(() => {
    return Promise.reject(failure);
  });
  // 実行・検証
  await expect(
    loadPartModule({ limit: LONG_LIMIT, name: "view", importModule }),
  ).rejects.toBe(failure);
  await expect(
    loadPartModule({ limit: LONG_LIMIT, name: "view", importModule }),
  ).rejects.toBe(failure);
  expect(importModule).toHaveBeenCalledTimes(1);
});

/** map の部品のモジュールの構造 */
const MAP_MODULE = { attachMap: () => () => {} };

// 隣の URL を作れないとき、同期で投げずに reject する（異常系）
test("test_load_part_module_when_url_unresolvable", async () => {
  // 準備
  const { loadPartModule } = await freshPartModules();
  const importModule = vi.fn<ImportModule>(() => Promise.resolve(MAP_MODULE));
  // 実行
  let loading: Promise<unknown> | undefined;
  expect(() => {
    loading = loadPartModule({
      limit: LONG_LIMIT,
      name: "map",
      importModule,
      baseUrl: "blob:null/0",
    });
  }).not.toThrow();
  // 検証
  const error: unknown = await defined(loading).then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(TypeError);
  expect(errorOf(error).cause).toBe("map.js");
  expect(importModule).not.toHaveBeenCalled();
});

// 知らない名前と関数でない loader を拒む（異常系）
test("test_set_part_module_loader_when_args_invalid", async () => {
  // 準備
  const { setPartModuleLoader, partModuleLoaders } = await freshPartModules();
  const set =
    unchecked<(params: { name: unknown; loader: unknown }) => void>(
      setPartModuleLoader,
    );
  // 実行・検証
  expect(() => {
    set({ name: "chart", loader: () => MAP_MODULE });
  }).toThrow(TypeError);
  expect(() => {
    set({ name: "chart", loader: () => MAP_MODULE });
  }).toThrow(/name/);
  expect(() => {
    set({ name: "map", loader: "map.js" });
  }).toThrow(TypeError);
  expect(() => {
    set({ name: "map", loader: "map.js" });
  }).toThrow(/loader/);
  expect(partModuleLoaders.size).toBe(0);
});

// 同じ名前の 2 回目は後の関数で置き換える（正常系）
test("test_set_part_module_loader_when_replaced", async () => {
  // 準備
  const { loadPartModule, setPartModuleLoader } = await freshPartModules();
  const first = vi.fn(() => Promise.resolve(MAP_MODULE));
  const second = vi.fn(() => Promise.resolve(MAP_MODULE));
  setPartModuleLoader({ name: "map", loader: first });
  setPartModuleLoader({ name: "map", loader: second });
  // 実行
  await loadPartModule({ limit: LONG_LIMIT, name: "map" });
  // 検証
  expect(second).toHaveBeenCalledTimes(1);
  expect(first).not.toHaveBeenCalled();
});

/** 読み込んだ記録・読み込みの差し替え・関数で読み込んだ mermaid の記録を空にした、部品のモジュールを読み込む処理を返却する */
const freshMermaidLoader = async () => {
  const partModules = await freshPartModules();
  partModules.mermaidByLoader.clear();
  return partModules;
};

/** mermaid の `loader` が返却するモジュール */
const MERMAID_MODULE = { default: {} };

// `mermaid` の名前を受け付ける（正常系）
test("test_set_part_module_loader_when_mermaid", async () => {
  // 準備
  const { setPartModuleLoader, partModuleLoaders } = await freshMermaidLoader();
  const loader = () => Promise.resolve(MERMAID_MODULE);
  // 実行・検証
  expect(() => {
    setPartModuleLoader({ name: "mermaid", loader });
  }).not.toThrow();
  expect(partModuleLoaders.get("mermaid")).toBe(loader);
});

// 指定した関数を 1 回だけ呼ぶ（正常系）
test("test_load_mermaid_by_loader", async () => {
  // 準備
  const { loadMermaidByLoader, setPartModuleLoader } =
    await freshMermaidLoader();
  const loader = vi.fn(() => Promise.resolve(MERMAID_MODULE));
  setPartModuleLoader({ name: "mermaid", loader });
  // 実行
  const first = loadMermaidByLoader(LONG_LIMIT);
  const second = loadMermaidByLoader(LONG_LIMIT);
  // 検証
  expect(loader).toHaveBeenCalledTimes(1);
  expect(second).toBe(first);
  await expect(first).resolves.toBe(MERMAID_MODULE);
});

// 指定が無ければ undefined を返却する（正常系）
test("test_load_mermaid_by_loader_when_not_set", async () => {
  // 準備
  const { loadMermaidByLoader, setPartModuleLoader } =
    await freshMermaidLoader();
  // 実行: 指定せずに呼ぶ
  const before = loadMermaidByLoader(LONG_LIMIT);
  // 実行: 指定してから呼ぶ
  setPartModuleLoader({
    name: "mermaid",
    loader: () => Promise.resolve(MERMAID_MODULE),
  });
  const after = loadMermaidByLoader(LONG_LIMIT);
  // 検証
  expect(before).toBeUndefined();
  expect(after).toBeInstanceOf(Promise);
  await expect(after).resolves.toBe(MERMAID_MODULE);
});

// 拒否した関数は元のエラーで reject し、呼び直さない（異常系）
test("test_load_mermaid_by_loader_when_rejected", async () => {
  const error = new Error("missing");
  const rejecting = vi.fn((): Promise<Record<string, unknown>> => {
    return Promise.reject(error);
  });
  const throwing = vi.fn((): Promise<Record<string, unknown>> => {
    throw error;
  });
  for (const loader of [rejecting, throwing]) {
    // 準備
    const { loadMermaidByLoader, setPartModuleLoader } =
      await freshMermaidLoader();
    setPartModuleLoader({ name: "mermaid", loader });
    // 実行
    let first: Promise<Record<string, unknown>> | undefined;
    let second: Promise<Record<string, unknown>> | undefined;
    expect(() => {
      first = loadMermaidByLoader(LONG_LIMIT);
      second = loadMermaidByLoader(LONG_LIMIT);
    }).not.toThrow();
    // 検証
    await expect(first).rejects.toBe(error);
    await expect(second).rejects.toBe(error);
    expect(loader).toHaveBeenCalledTimes(1);
  }
});

// 上限まで読み込みが完了しない部品を reject し、遅れて届いても変えない（異常系）
test("test_load_part_module_when_stalled", async () => {
  // 準備
  const { TimeoutError } = await import("../../../src/shared/timeout.logic.ts");
  for (const source of ["url", "loader"] as const) {
    const { loadPartModule, setPartModuleLoader } = await freshPartModules();
    let resolveModule: (module: Record<string, unknown>) => void = () =>
      undefined;
    const importModule = vi.fn(
      () =>
        new Promise<Record<string, unknown>>((resolve) => {
          resolveModule = resolve;
        }),
    );
    if (source === "loader") {
      setPartModuleLoader({ name: "view", loader: () => importModule() });
    }
    const load = () =>
      loadPartModule({
        name: "view",
        limit: SHORT_LIMIT,
        ...(source === "url" ? { importModule } : {}),
      }).catch((error: unknown) => error);
    vi.useFakeTimers();
    try {
      // 実行
      const loading = load();
      await vi.advanceTimersByTimeAsync(1000);
      const first = await loading;
      resolveModule(VIEW_MODULE);
      const second = await load();
      // 検証
      for (const error of [first, second]) {
        expect(error).toBeInstanceOf(TimeoutError);
        expect(errorOf(error).cause).toMatch(/view\.js$/);
      }
      expect(importModule).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  }
});

// 同じ部品と URL は 1 回、違う部品は別に出す（正常系）
test("test_report_part_failure_once", async () => {
  // 準備
  const { reportPartFailureOnce } = await loadPartModules();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const url = "https://example.com/once/view.js";
  const error = new Error("読み込めない", { cause: url });
  // 実行
  reportPartFailureOnce({ name: "view", error });
  reportPartFailureOnce({ name: "view", error });
  reportPartFailureOnce({ name: "comments", error });
  // 検証
  const calls = consoleError.mock.calls;
  consoleError.mockRestore();
  expect(calls).toHaveLength(2);
  expect(calls[0]).toEqual(expect.arrayContaining(["view", url, error]));
  expect(calls[1]).toEqual(expect.arrayContaining(["comments", url, error]));
});
