import { act, cleanup, renderHook } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterEach, expect, vi } from "vitest";
import { handlers } from "../../../../../../../../../vscode/src/webview/testing/msw/handlers.ts";
import { unchecked } from "../../../../../../../../unchecked.ts";
import {
  LONG_LIMIT,
  SHORT_LIMIT,
} from "../../../../../../../helpers/limits.ts";
import { test } from "../../../../msw-test.ts";

/** 配布物を読み込む hook を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadHook = () =>
  import(
    "../../../../../../../../../vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.ts"
  );

/** 配布物の URL（MSW の HEAD のハンドラが該当する） */
const DIST_JS =
  "https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark@9.9.9/dist/index.js";
/** 配布物の CSS の URL */
const DIST_CSS = DIST_JS.replace("index.js", "index.css");
/** 読み込み中を出すまでの待ち（設計書の `LOADING_DELAY_MS`） */
const LOADING_DELAY_MS = 1000;

afterEach(() => {
  cleanup();
  document.head.querySelector(`link[href="${DIST_CSS}"]`)?.remove();
  vi.useRealTimers();
});

/** 配布物を読み込む場合の、待ち始めた時刻と上限 */
const waiting = () => ({
  distCss: undefined,
  pending: false,
  startedAt: Date.now(),
  limit: LONG_LIMIT,
});

/** 結果の処理を記録する代役 */
const callbacks = () => ({
  onLoaded: vi.fn(),
  onFailed: vi.fn(),
  onSlow: vi.fn(),
});

// 読み込めたら onLoaded を呼ぶ（正常系）
test("test_use_load_mdmark_when_loaded", async () => {
  // 準備
  const { useLoadMdmark } = await loadHook();
  const mdmark = { mount: vi.fn() };
  const handlersOf = callbacks();
  // 実行
  renderHook(() => {
    useLoadMdmark({
      distJs: DIST_JS,
      ...waiting(),
      load: () => Promise.resolve(mdmark),
      ...handlersOf,
    });
  });
  // 検証
  await vi.waitFor(() => {
    expect(handlersOf.onLoaded).toHaveBeenCalledWith(mdmark);
  });
  expect(handlersOf.onLoaded).toHaveBeenCalledTimes(1);
  expect(handlersOf.onFailed).not.toHaveBeenCalled();
});

// 読み込めなければ理由を見分けて onFailed を呼ぶ（異常系）
test("test_use_load_mdmark_when_failed", async ({ worker }) => {
  // 準備
  worker.use(...handlers("versionMissing"));
  const { useLoadMdmark } = await loadHook();
  const handlersOf = callbacks();
  // 実行
  renderHook(() => {
    useLoadMdmark({
      distJs: DIST_JS,
      ...waiting(),
      load: () => Promise.reject(new TypeError("Failed to fetch")),
      ...handlersOf,
    });
  });
  // 検証
  await vi.waitFor(() => {
    expect(handlersOf.onFailed).toHaveBeenCalledWith({
      reason: "versionMissing",
      timedOut: false,
    });
  });
  expect(handlersOf.onFailed).toHaveBeenCalledTimes(1);
});

// 削除した後の結果とタイマーを捨てる（正常系）
test("test_use_load_mdmark_when_unmounted", async () => {
  // 準備
  const { useLoadMdmark } = await loadHook();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const handlersOf = callbacks();
  let resolveLoad: (value: { mount: () => void }) => void = () => undefined;
  const load = () =>
    new Promise<{ mount: () => void }>((resolve) => {
      resolveLoad = resolve;
    });
  const { unmount } = renderHook(() => {
    useLoadMdmark({
      distJs: DIST_JS,
      ...waiting(),
      load: unchecked<never>(load),
      ...handlersOf,
    });
  });
  // 実行
  unmount();
  await act(() => {
    resolveLoad({ mount: () => undefined });
    vi.advanceTimersByTime(LOADING_DELAY_MS);
    return Promise.resolve();
  });
  // 検証
  expect(handlersOf.onLoaded).not.toHaveBeenCalled();
  expect(handlersOf.onSlow).not.toHaveBeenCalled();
});

// 上限を超えたら HEAD を送信せずに onFailed を呼び、遅れて届いた配布物を使用しない（異常系）
test("test_use_load_mdmark_when_stalled", async ({ worker }) => {
  // 準備
  const { useLoadMdmark } = await loadHook();
  let heads = 0;
  worker.use(
    http.head(DIST_JS, () => {
      heads += 1;
      return new HttpResponse(null, { status: 404 });
    }),
  );
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const handlersOf = callbacks();
  let resolveLoad: (value: { mount: () => void }) => void = () => undefined;
  const load = () =>
    new Promise<{ mount: () => void }>((resolve) => {
      resolveLoad = resolve;
    });
  renderHook(() => {
    useLoadMdmark({
      distJs: DIST_JS,
      distCss: undefined,
      pending: false,
      startedAt: Date.now(),
      limit: { sec: 2, key: "設定 mdmark.timeouts.responseSec" },
      load: unchecked<never>(load),
      ...handlersOf,
    });
  });
  // 実行
  await act(() => vi.advanceTimersByTimeAsync(2000));
  await act(async () => {
    resolveLoad({ mount: () => undefined });
    await vi.advanceTimersByTimeAsync(0);
  });
  // 検証
  expect(handlersOf.onFailed.mock.calls).toEqual([
    [{ reason: "offline", timedOut: true }],
  ]);
  expect(heads).toBe(0);
  expect(handlersOf.onLoaded).not.toHaveBeenCalled();
});

// 配布物を読み込めても CSS の応答が上限まで返らなければ、onLoaded を呼ばずに onFailed を呼ぶ（異常系）
test("test_use_load_mdmark_when_css_stalled", async ({ worker }) => {
  // 準備
  worker.use(http.get(DIST_CSS, () => new Promise<never>(() => undefined)));
  const { useLoadMdmark } = await loadHook();
  const handlersOf = callbacks();
  // 実行
  renderHook(() => {
    useLoadMdmark({
      ...waiting(),
      distJs: DIST_JS,
      distCss: DIST_CSS,
      limit: SHORT_LIMIT,
      load: () => Promise.resolve({ mount: vi.fn() }),
      ...handlersOf,
    });
  });
  // 検証
  await vi.waitFor(() => {
    expect(handlersOf.onFailed.mock.calls).toEqual([
      [{ reason: "offline", timedOut: true }],
    ]);
  });
  expect(handlersOf.onLoaded).not.toHaveBeenCalled();
});

// registry の応答を待つ間も、待ち始めた時刻から 1 秒で onSlow を呼ぶ（正常系）
test("test_use_load_mdmark_when_pending", async () => {
  // 準備
  const { useLoadMdmark } = await loadHook();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const load = vi.fn();
  const renderPending = (elapsedMs: number) => {
    const handlersOf = callbacks();
    const startedAt = Date.now() - elapsedMs;
    renderHook(() => {
      useLoadMdmark({
        distJs: undefined,
        distCss: undefined,
        pending: true,
        startedAt,
        limit: LONG_LIMIT,
        load,
        ...handlersOf,
      });
    });
    return handlersOf.onSlow;
  };
  // 実行
  const recent = renderPending(400);
  await act(() => vi.advanceTimersByTimeAsync(599));
  const callsBefore = recent.mock.calls.length;
  await act(() => vi.advanceTimersByTimeAsync(1));
  const old = renderPending(2000);
  await act(() => vi.advanceTimersByTimeAsync(0));
  // 検証
  expect(callsBefore).toBe(0);
  expect(recent).toHaveBeenCalledTimes(1);
  expect(old).toHaveBeenCalledTimes(1);
  expect(load).not.toHaveBeenCalled();
});
