import { afterEach, expect, test, vi } from "vitest";

/** 始め方の読み取りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadBoot = () =>
  import(
    "../../../../../../../../vscode/src/webview/features/preview/panel/boot.ts"
  );

const placed: HTMLElement[] = [];

afterEach(() => {
  for (const element of placed.splice(0)) {
    element.remove();
  }
});

/** `data-*` を持つ要素を配置する */
const element = (dataset: Record<string, string>): HTMLElement => {
  const root = document.createElement("div");
  Object.assign(root.dataset, dataset);
  document.body.append(root);
  placed.push(root);
  return root;
};

// data-* を読み込み、知らない status と配列でない data-extensions は持たない（正常系）
test("test_read_boot", async () => {
  // 準備
  const { readBoot } = await loadBoot();
  const full = element({
    distJs:
      "https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@v0.7.0/dist/index.js",
    distCss:
      "https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@v0.7.0/dist/index.css",
    version: "v0.7.0",
    configPath: "docs/mdmark.config.yaml",
    extensions: '["web:/w/e.js"]',
    startedAt: "1000",
    timeoutSec: "5",
    test: "",
  });
  const other = element({ status: "other", extensions: "x" });
  // 実行
  const first = readBoot(full);
  const second = readBoot(other);
  // 検証
  expect(first).toEqual({
    root: full,
    distJs:
      "https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@v0.7.0/dist/index.js",
    distCss:
      "https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@v0.7.0/dist/index.css",
    version: "v0.7.0",
    status: undefined,
    configPath: "docs/mdmark.config.yaml",
    extensions: ["web:/w/e.js"],
    startedAt: 1000,
    timeoutSec: 5,
    test: true,
  });
  expect(second.status).toBeUndefined();
  expect(second.configPath).toBe("");
  expect(second.extensions).toEqual([]);
  expect(second.test).toBe(false);
});

// 待ち始めた時刻と上限を読み込み、使用できない値は既定にする（正常系）
test("test_read_boot_when_pending", async () => {
  // 準備
  const { readBoot } = await loadBoot();
  const pending = element({
    status: "versionPending",
    startedAt: "1000",
    timeoutSec: "5",
  });
  const invalid = element({ startedAt: "x", timeoutSec: "0" });
  vi.useFakeTimers({ toFake: ["Date"], now: 12_345 });
  // 実行
  const first = readBoot(pending);
  const second = readBoot(invalid);
  vi.useRealTimers();
  // 検証
  expect(first.status).toBe("versionPending");
  expect(first.startedAt).toBe(1000);
  expect(first.timeoutSec).toBe(5);
  expect(second.startedAt).toBe(12_345);
  expect(second.timeoutSec).toBe(60);
});

// line が数で uri が文字列のときだけ返却する（正常系）
test("test_saved_state_from", async () => {
  // 準備
  const { savedStateFrom } = await loadBoot();
  // 実行・検証
  expect(savedStateFrom({ line: 20.5, uri: "file:///a.md" })).toEqual({
    line: 20.5,
    uri: "file:///a.md",
  });
  expect(savedStateFrom({ line: 20.5 })).toBeUndefined();
  expect(savedStateFrom({ line: "20", uri: "file:///a.md" })).toBeUndefined();
  expect(savedStateFrom(undefined)).toBeUndefined();
  expect(savedStateFrom(null)).toBeUndefined();
});

// 同じ HTML で描き終えた状態があれば、待ち始めた時刻を今にする（正常系）
test("test_restart_waiting", async () => {
  // 準備
  const { readBoot, restartWaiting, savedStateFrom, withStartedAt } =
    await loadBoot();
  const boot = readBoot(element({ startedAt: "1000" }));
  const setState = vi.fn();
  withStartedAt({
    api: { postMessage: vi.fn(), setState },
    startedAt: boot.startedAt,
  }).setState?.({ line: 3, uri: "file:///a.md" });
  const savedState = savedStateFrom(setState.mock.calls[0]?.[0]);
  vi.useFakeTimers({ toFake: ["Date"], now: 12_345 });
  // 実行
  const recreated = restartWaiting({ boot, savedState });
  const reloaded = restartWaiting({
    boot: { ...boot, startedAt: 2000 },
    savedState,
  });
  const first = restartWaiting({ boot, savedState: undefined });
  // 検証
  expect(savedState?.startedAt).toBe(1000);
  expect(recreated).toEqual({ ...boot, startedAt: 12_345 });
  expect(reloaded.startedAt).toBe(2000);
  expect(first).toBe(boot);
});
