import * as v from "valibot";
import { afterEach, expect, test, vi } from "vitest";
import type { LibraryEntry } from "../../../src/config.ts";
import type { MdmarkExtension } from "../../../src/extensions.ts";
import type { ImportModule, LibraryModule } from "../../../src/libraries.ts";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { unchecked } from "../../unchecked.ts";
import { LONG_LIMIT, SHORT_LIMIT } from "../helpers/limits.ts";

/** 読み込みの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLibraries = () => import("../../../src/libraries.ts");

/** 読み込み中のブロックの処理を読み込む */
const loadEmbed = () => import("../../../src/shared/embed.part.ts");

/** 通知ブロックの処理を読み込む */
const loadNotice = () => import("../../../src/shared/notice.part.ts");

/** 拡張の処理を読み込む */
const loadExtensions = () => import("../../../src/extensions.ts");

const cleanups: Array<() => void> = [];

/** 登録表を空にしてから拡張を登録し、後始末のために空にする関数を記録する */
const registerTracked = async (extension: MdmarkExtension): Promise<void> => {
  const { registerExtension, resetExtensions } = await loadExtensions();
  resetExtensions();
  registerExtension(extension);
  cleanups.push(resetExtensions);
};

// 対応表の URL を解決した結果（ページの URL を基準にする）
const MODULE_URL = `${location.origin}/fixtures/test-lib.js`;

/** 図のマーカーの `test-lib` だけを持つ対応表 */
const TEST_LIB: Record<string, LibraryEntry> = {
  "test-lib": { url: "/fixtures/test-lib.js", figure: true },
};

/** HTML を中に持つ描く先の要素を作る */
const createRoot = (html: string): HTMLElement => {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
};

/** DOM が書き出す構造に統一した HTML にする */
const normalize = (html: string): string => {
  return createRoot(html).innerHTML;
};

/** マーカーの場所の要素を、文書の並びの順に返却する */
const findSlots = (root: HTMLElement): HTMLElement[] => {
  return [...root.querySelectorAll<HTMLElement>("[data-mdmark-slot]")];
};

/** console.error の出力を黙らせて見張る */
const spyConsoleError = () => {
  return vi.spyOn(console, "error").mockImplementation(() => {});
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
});

// マーカーの場所ごとに draw を呼び、描けた場所の読み込み中のマーカーを削除する（正常系）
test("test_load_libraries", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const root = createRoot(
    renderEmbed({ name: "test-lib", options: { items: ["a", "b"] } }) +
      renderEmbed({ name: "test-lib" }),
  );
  const draw = vi.fn();
  const importModule = vi.fn<ImportModule>(() => Promise.resolve({ draw }));
  // 実行
  await load({
    root,
    limit: LONG_LIMIT,
    libraries: TEST_LIB,
    isCurrent: () => true,
    importModule,
  });
  // 検証
  const [first, second] = findSlots(root);
  expect(importModule).toHaveBeenCalledTimes(1);
  expect(importModule).toHaveBeenCalledWith(MODULE_URL);
  expect(draw).toHaveBeenCalledWith({
    slot: first,
    options: { items: ["a", "b"] },
  });
  expect(draw).toHaveBeenCalledWith({ slot: second, options: {} });
  for (const slot of [first, second]) {
    expect(defined(slot).hasAttribute("role")).toBe(false);
    expect(defined(slot).hasAttribute("data-mdmark-drawn")).toBe(true);
  }
});

// マーカーの場所が無ければ何も読み込まない（正常系）
test("test_load_libraries_when_no_slot", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const root = createRoot("<p>段落</p>");
  const importModule = vi.fn<ImportModule>();
  // 実行
  await load({
    root,
    limit: LONG_LIMIT,
    libraries: TEST_LIB,
    isCurrent: () => true,
    importModule,
  });
  // 検証
  expect(importModule).not.toHaveBeenCalled();
});

// 対応表に無い名前のマーカーの場所を取り除き、何も読み込まない（正常系）
test("test_load_libraries_when_unknown_slot", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const root = createRoot(
    '<div class="mdmark-embed" data-mdmark-slot="zzz"></div><div class="mdmark-embed" data-mdmark-slot="constructor"></div>',
  );
  const importModule = vi.fn<ImportModule>();
  const errorSpy = spyConsoleError();
  // 実行
  const loaded = load({
    root,
    limit: LONG_LIMIT,
    libraries: {},
    isCurrent: () => true,
    importModule,
  });
  // 検証
  await expect(loaded).resolves.toBeUndefined();
  expect(findSlots(root)).toHaveLength(0);
  expect(importModule).not.toHaveBeenCalled();
  expect(errorSpy).not.toHaveBeenCalled();
});

// 読み込めないマーカーの場所を通知ブロックに替え、エラーを出す（正常系）
test("test_load_libraries_when_import_fails", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const { renderNotice } = await loadNotice();
  const root = createRoot(renderEmbed({ name: "test-lib" }));
  const error = new Error("404");
  const importModule = vi.fn<ImportModule>().mockRejectedValue(error);
  const errorSpy = spyConsoleError();
  // 実行
  const loaded = load({
    root,
    limit: LONG_LIMIT,
    libraries: TEST_LIB,
    isCurrent: () => true,
    importModule,
  });
  // 検証
  await expect(loaded).resolves.toBeUndefined();
  expect(root.innerHTML).toBe(
    normalize(renderNotice({ name: "test-lib", figure: true })),
  );
  expect(errorSpy).toHaveBeenCalledTimes(1);
  const args = errorSpy.mock.calls[0];
  expect(args).toContain("test-lib");
  expect(args).toContain(MODULE_URL);
  expect(args).toContain(error);
});

// draw が例外を投げたマーカーの場所を通知ブロックに替える（正常系）
test("test_load_libraries_when_draw_throws", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const { renderNotice } = await loadNotice();
  const root = createRoot(renderEmbed({ name: "test-lib" }));
  const importModule = vi.fn<ImportModule>(() =>
    Promise.resolve({
      draw: () => {
        throw new Error("描けない");
      },
    }),
  );
  spyConsoleError();
  // 実行
  await load({
    root,
    limit: LONG_LIMIT,
    libraries: { "test-lib": { url: "/fixtures/test-lib.js", figure: false } },
    isCurrent: () => true,
    importModule,
  });
  // 検証
  expect(root.innerHTML).toBe(
    normalize(renderNotice({ name: "test-lib", figure: false })),
  );
});

// draw を export しないモジュールのマーカーの場所を通知ブロックに替える（正常系）
test("test_load_libraries_when_draw_missing", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const { renderNotice } = await loadNotice();
  const root = createRoot(renderEmbed({ name: "test-lib" }));
  const importModule = vi.fn<ImportModule>(() =>
    Promise.resolve(unchecked<LibraryModule>({})),
  );
  const errorSpy = spyConsoleError();
  // 実行
  await load({
    root,
    limit: LONG_LIMIT,
    libraries: TEST_LIB,
    isCurrent: () => true,
    importModule,
  });
  // 検証
  expect(root.innerHTML).toBe(
    normalize(renderNotice({ name: "test-lib", figure: true })),
  );
  expect(errorSpy).toHaveBeenCalledTimes(1);
});

// 再描画した後に読み込み終えた古いマーカーの場所には手を付けない（正常系）
test("test_load_libraries_when_stale", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const root = createRoot(renderEmbed({ name: "test-lib" }));
  const importModule = vi
    .fn<ImportModule>()
    .mockRejectedValue(new Error("404"));
  const errorSpy = spyConsoleError();
  // 実行
  await load({
    root,
    limit: LONG_LIMIT,
    libraries: TEST_LIB,
    isCurrent: () => false,
    importModule,
  });
  // 検証
  expect(root.innerHTML).toBe(normalize(renderEmbed({ name: "test-lib" })));
  expect(errorSpy).not.toHaveBeenCalled();
});

// draw がマーカーの場所を取り除いてから例外を投げても、通知ブロックに替えず拒否しない（正常系）
test("test_load_libraries_when_draw_removes_slot", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const root = createRoot(renderEmbed({ name: "test-lib" }));
  const importModule = vi.fn<ImportModule>(() =>
    Promise.resolve({
      draw: ({ slot }) => {
        slot.remove();
        throw new Error("描けない");
      },
    }),
  );
  const errorSpy = spyConsoleError();
  // 実行
  const loaded = load({
    root,
    limit: LONG_LIMIT,
    libraries: TEST_LIB,
    isCurrent: () => true,
    importModule,
  });
  // 検証
  await expect(loaded).resolves.toBeUndefined();
  expect(root.querySelector(".mdmark-notice")).toBeNull();
  expect(errorSpy).toHaveBeenCalledTimes(1);
});

// 拡張のマーカーを load で読み込み、引数の JSON のオブジェクトで draw を呼ぶ（正常系）
test("test_load_libraries_when_extension", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const draw = vi.fn();
  const extensionLoad = vi.fn(() => Promise.resolve({ draw }));
  await registerTracked({
    name: "greet",
    directive: "greet",
    load: extensionLoad,
  });
  const options = { target: "world", lang: "ja" };
  const root = createRoot(
    renderEmbed({ name: "greet", options }) +
      renderEmbed({ name: "greet", options }),
  );
  // 実行
  await load({ limit: LONG_LIMIT, root, libraries: {}, isCurrent: () => true });
  // 検証
  expect(extensionLoad).toHaveBeenCalledTimes(1);
  expect(draw).toHaveBeenCalledTimes(2);
  for (const slot of findSlots(root)) {
    expect(draw).toHaveBeenCalledWith({
      slot,
      value: { options: { target: "world", lang: "ja" } },
    });
  }
});

// 引数が schema に合わない場所は記載の警告にし、load しない（異常系）
test("test_load_libraries_when_extension_args_invalid", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const extensionLoad = vi.fn(() => Promise.resolve({ draw: () => {} }));
  await registerTracked({
    name: "greet",
    directive: "greet",
    load: extensionLoad,
    schema: v.object({
      options: v.object({ target: v.pipe(v.string(), v.regex(/^[a-z]+$/)) }),
    }),
  });
  const root = createRoot(
    renderEmbed({ name: "greet", options: { target: "World" } }),
  );
  // 実行
  await load({ limit: LONG_LIMIT, root, libraries: {}, isCurrent: () => true });
  // 検証
  expect(root.querySelector(".mdmark-syntax-warning")).not.toBeNull();
  expect(extensionLoad).not.toHaveBeenCalled();
});

// load の拒否と validate の拒否は拡張の通知ブロックにする（異常系）
test("test_load_libraries_when_extension_fails", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const loadError = new Error("load failed");
  const validateError = new Error("validate failed");
  await registerTracked({
    name: "greet",
    directive: "greet",
    load: () => Promise.reject(loadError),
  });
  const { registerExtension } = await loadExtensions();
  registerExtension({
    name: "checked",
    directive: "checked",
    load: () => Promise.resolve({ draw: () => {} }),
    schema: {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: () => Promise.reject(validateError),
      },
    },
  });
  const root = createRoot(
    renderEmbed({ name: "greet" }) + renderEmbed({ name: "checked" }),
  );
  const errorSpy = spyConsoleError();
  // 実行
  await load({ limit: LONG_LIMIT, root, libraries: {}, isCurrent: () => true });
  // 検証
  const notices = [...root.querySelectorAll(".mdmark-notice")];
  expect(notices).toHaveLength(2);
  for (const notice of notices) {
    expect(notice.querySelector("p")?.textContent).toMatch(
      /^表示に使用する拡張（/,
    );
  }
  const calls = errorSpy.mock.calls;
  expect(
    calls.some((args) => args.includes("greet") && args.includes(loadError)),
  ).toBe(true);
  expect(
    calls.some(
      (args) => args.includes("checked") && args.includes(validateError),
    ),
  ).toBe(true);
});

// 埋めた外部ライブラリは URL を読み込まずに表の関数で読み込み、表に無い名前は通知ブロックにする（正常系）
test("test_load_libraries_when_embedded", async () => {
  // 準備
  const { loadLibraries: load, setEmbeddedLibraries } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const { renderNotice } = await loadNotice();
  const root = createRoot(
    renderEmbed({ name: "test-lib" }) + renderEmbed({ name: "other" }),
  );
  const draw = vi.fn();
  const importModule = vi.fn<ImportModule>();
  spyConsoleError();
  setEmbeddedLibraries({
    "test-lib": (): Promise<LibraryModule> => Promise.resolve({ draw }),
  });
  try {
    // 実行
    await load({
      limit: LONG_LIMIT,
      root,
      libraries: {
        ...TEST_LIB,
        other: { url: "/fixtures/other.js", figure: true },
      },
      isCurrent: () => true,
      importModule,
    });
  } finally {
    setEmbeddedLibraries(undefined);
  }
  // 検証
  expect(importModule).not.toHaveBeenCalled();
  const drawn = root.querySelector('[data-mdmark-slot="test-lib"]');
  expect(drawn?.hasAttribute("data-mdmark-drawn")).toBe(true);
  expect(draw).toHaveBeenCalledWith({ slot: drawn, options: {} });
  expect(root.querySelector('[data-mdmark-slot="other"]')).toBeNull();
  expect(root.innerHTML).toContain(
    normalize(renderNotice({ name: "other", figure: true })),
  );
});

// 上限まで読み込みが完了しない場所を通知ブロックに替え、遅れて届いても描かない（異常系）
test("test_load_libraries_when_stalled", async () => {
  // 準備
  const { loadLibraries: load } = await loadLibraries();
  const { renderEmbed } = await loadEmbed();
  const root = createRoot(
    renderEmbed({ name: "test-lib" }) + renderEmbed({ name: "slow-ext" }),
  );
  const draw = vi.fn();
  const pending: Array<(module: { draw: typeof draw }) => void> = [];
  const stall = () =>
    new Promise<{ draw: typeof draw }>((resolve) => {
      pending.push(resolve);
    });
  await registerTracked({
    name: "遅い拡張",
    directive: "slow-ext",
    load: stall,
  });
  const consoleError = spyConsoleError();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // 実行
  const loading = load({
    root,
    libraries: TEST_LIB,
    isCurrent: () => true,
    limit: SHORT_LIMIT,
    importModule: stall,
  });
  await vi.advanceTimersByTimeAsync(1000);
  await loading;
  for (const resolve of pending) {
    resolve({ draw });
  }
  await vi.advanceTimersByTimeAsync(0);
  // 検証
  expect(pending).toHaveLength(2);
  expect(findSlots(root)).toHaveLength(0);
  expect(root.querySelectorAll(".mdmark-notice")).toHaveLength(2);
  expect(draw).not.toHaveBeenCalled();
  for (const call of consoleError.mock.calls) {
    const logged = call.map(String).join(" ");
    expect(logged).toContain("1 秒");
    expect(logged).toContain(SHORT_LIMIT.key);
  }
  expect(consoleError).toHaveBeenCalledTimes(2);
});
