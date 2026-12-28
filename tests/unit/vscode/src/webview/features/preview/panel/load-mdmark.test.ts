import { expect, test, vi } from "vitest";
import { errorOf } from "../../../../../../../checked.ts";
import { unchecked } from "../../../../../../../unchecked.ts";
import { LONG_LIMIT, SHORT_LIMIT } from "../../../../../../helpers/limits.ts";

/** 配布物の読み込みを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLoadMdmark = () =>
  import(
    "../../../../../../../../vscode/src/webview/features/preview/panel/load-mdmark.ts"
  );

// 404 は指定したバージョンが無い（正常系）
test("test_classify_load_failure", async () => {
  // 準備
  const { classifyLoadFailure } = await loadLoadMdmark();
  const fetchMock = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(null, { status: 404 })),
  );
  // 実行
  const failure = await classifyLoadFailure({
    limit: LONG_LIMIT,
    url: "https://cdn.jsdelivr.net/gh/x/mdmark@v9.9.9/dist/index.js",
    fetch: fetchMock,
  });
  // 検証
  expect(failure).toEqual({ reason: "versionMissing", timedOut: false });
  expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "HEAD" });
});

// ネットワークのエラーと 404 以外はオフライン（正常系）
test("test_classify_load_failure_when_network_error", async () => {
  // 準備
  const { classifyLoadFailure } = await loadLoadMdmark();
  const networkError = vi.fn(() => {
    return Promise.reject(new TypeError("Failed to fetch"));
  });
  const unavailable = vi.fn(() =>
    Promise.resolve(new Response(null, { status: 503 })),
  );
  const url = "https://cdn.jsdelivr.net/gh/x/mdmark@v0.10.0/dist/index.js";
  // 実行
  const failures = [
    await classifyLoadFailure({
      limit: LONG_LIMIT,
      url,
      fetch: unchecked<typeof fetch>(networkError),
    }),
    await classifyLoadFailure({
      limit: LONG_LIMIT,
      url,
      fetch: unchecked<typeof fetch>(unavailable),
    }),
  ];
  // 検証
  expect(failures).toEqual([
    { reason: "offline", timedOut: false },
    { reason: "offline", timedOut: false },
  ]);
});

// 応答が無ければ上限で打ち切る（異常系）
test("test_classify_load_failure_when_stalled", async () => {
  // 準備
  const { classifyLoadFailure } = await loadLoadMdmark();
  const stalled = vi.fn<typeof fetch>(
    (...[, init]) =>
      new Promise((...[, reject]) => {
        init?.signal?.addEventListener("abort", () => {
          reject(errorOf(init.signal?.reason));
        });
      }),
  );
  // 実行
  const failure = await classifyLoadFailure({
    url: "https://cdn.jsdelivr.net/gh/x/mdmark@v0.10.0/dist/index.js",
    fetch: stalled,
    limit: SHORT_LIMIT,
  });
  // 検証
  expect(failure).toEqual({ reason: "offline", timedOut: true });
});

// diffModes に blocks があれば対応する（正常系）
test("test_supports_diff_blocks", async () => {
  // 準備
  const { supportsDiffBlocks } = await loadLoadMdmark();
  // 実行・検証
  expect(supportsDiffBlocks({ diffModes: ["button", "open", "blocks"] })).toBe(
    true,
  );
});

// diffModes が無いか blocks を含まなければ対応しない（正常系）
test("test_supports_diff_blocks_when_missing", async () => {
  // 準備
  const { supportsDiffBlocks } = await loadLoadMdmark();
  // 実行・検証
  expect(supportsDiffBlocks({})).toBe(false);
  expect(supportsDiffBlocks({ diffModes: ["button"] })).toBe(false);
  expect(supportsDiffBlocks({ diffModes: "blocks" })).toBe(false);
});

// 順に登録し、読み込めない拡張を飛ばす（正常系）
test("test_register_extensions", async () => {
  // 準備
  const { registerExtensions } = await loadLoadMdmark();
  const registerExtension = vi.fn();
  const mdmark = { mount: vi.fn(), registerExtension };
  const importModule = vi.fn((url: string) => {
    if (url === "b.js") {
      return Promise.reject(new Error("読み込めない"));
    }
    return Promise.resolve({ default: { name: url } });
  });
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => undefined);
  // 実行
  await registerExtensions({
    limit: LONG_LIMIT,
    mdmark,
    urls: ["a.js", "b.js", "c.js"],
    onTimeout: vi.fn(),
    importModule,
  });
  // 検証
  expect(registerExtension.mock.calls).toEqual([
    [{ name: "a.js" }],
    [{ name: "c.js" }],
  ]);
  expect(consoleError).toHaveBeenCalledTimes(1);
  consoleError.mockRestore();
});

// 上限を超えた拡張を飛ばして続け、遅れて届いても登録しない（異常系）
test("test_register_extensions_when_stalled", async () => {
  // 準備
  const { registerExtensions } = await loadLoadMdmark();
  const registerExtension = vi.fn();
  const onTimeout = vi.fn();
  let resolveSlow: (module: { default?: unknown }) => void = () => undefined;
  const importModule = vi.fn((url: string) =>
    url === "a.js"
      ? new Promise<{ default?: unknown }>((resolve) => {
          resolveSlow = resolve;
        })
      : Promise.resolve({ default: { name: url } }),
  );
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => undefined);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    // 実行
    const registering = registerExtensions({
      mdmark: { mount: vi.fn(), registerExtension },
      urls: ["a.js", "b.js"],
      limit: SHORT_LIMIT,
      onTimeout,
      importModule,
    });
    await vi.advanceTimersByTimeAsync(1000);
    await registering;
    resolveSlow({ default: { name: "a.js" } });
    await vi.advanceTimersByTimeAsync(0);
    // 検証
    expect(registerExtension.mock.calls).toEqual([[{ name: "b.js" }]]);
    expect(onTimeout.mock.calls).toEqual([["a.js"]]);
  } finally {
    vi.useRealTimers();
    consoleError.mockRestore();
  }
});
