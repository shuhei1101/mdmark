import { afterEach, expect, test, vi } from "vitest";
import { dependencies } from "../../../package.json";
import type { FetchHead, ImportIconModule } from "../../../src/inline-icons.ts";
import type { MdmarkIconNode } from "../../../src/shared/icon-node.logic.ts";
import type * as TimeoutModule from "../../../src/shared/timeout.logic.ts";
import { createRootFromHtml, removeRoots } from "../helpers/dom.ts";
import { loadSource } from "../helpers/lazy.ts";
import { LONG_LIMIT, SHORT_LIMIT } from "../helpers/limits.ts";

/** まとめていないアイコンの読み込みを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadInlineIcons = () => import("../../../src/inline-icons.ts");

/** 待ちの上限の処理を読み込む */
const loadTimeout = () =>
  loadSource(
    import.meta.glob<typeof TimeoutModule>(
      "../../../src/shared/timeout.logic.ts",
    ),
  );

/** 中が空の行内のアイコンを段落に入れた HTML */
const emptyIcons = (names: string[]): string => {
  return names
    .map(
      (name) =>
        `<p><span class="mdmark-inline-icon" data-icon="${name}" aria-hidden="true"></span> 本文</p>`,
    )
    .join("");
};

/** 構造を 1 つ持つ Lucide のアイコンのモジュール */
const ICON_MODULE = { default: [["path", { d: "M1 1" }]] };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  removeRoots();
});

// 名前ごとに 1 回だけ読み込む（正常系）
test("test_load_inline_icons", async () => {
  // 準備
  const { loadInlineIcons: load } = await loadInlineIcons();
  const root = createRootFromHtml(
    emptyIcons(["sailboat", "sailboat", "anchor"]),
  );
  const importModule = vi.fn<ImportIconModule>(() =>
    Promise.resolve(ICON_MODULE),
  );
  const fetchHead = vi.fn<FetchHead>(() => Promise.resolve(new Response(null)));
  // 実行
  await load({
    root,
    limit: LONG_LIMIT,
    icons: {},
    isCurrent: () => true,
    importModule,
    fetchHead,
  });
  // 検証
  const urls = importModule.mock.calls.map(([url]) => url);
  expect(urls).toHaveLength(2);
  expect(urls.some((url) => url.endsWith("/sailboat.mjs"))).toBe(true);
  expect(urls.some((url) => url.endsWith("/anchor.mjs"))).toBe(true);
  expect(root.querySelectorAll(".mdmark-inline-icon svg")).toHaveLength(3);
  expect(fetchHead).not.toHaveBeenCalled();
});

// 404 は記載の警告にする（異常系）
test("test_load_inline_icons_when_not_found", async () => {
  // 準備
  const { loadInlineIcons: load } = await loadInlineIcons();
  const root = createRootFromHtml(emptyIcons(["no-such-icon"]));
  const importModule = vi.fn<ImportIconModule>(() => {
    return Promise.reject(
      new TypeError("Failed to fetch dynamically imported module"),
    );
  });
  const fetchHead = vi.fn<FetchHead>(() =>
    Promise.resolve(new Response(null, { status: 404 })),
  );
  // 実行
  await load({
    root,
    limit: LONG_LIMIT,
    icons: {},
    isCurrent: () => true,
    importModule,
    fetchHead,
  });
  // 検証
  expect(root.innerHTML).toMatch(
    /<code data-mdmark-icon-fallback(?:="")?>icon:no-such-icon<\/code>/,
  );
  const warning = root.querySelector(".mdmark-syntax-warning");
  expect(warning).not.toBeNull();
  expect(warning?.nextElementSibling?.tagName).toBe("P");
  expect(root.querySelector(".mdmark-notice")).toBeNull();
});

// 読み込めないときは通知ブロックを 1 つ配置する（異常系）
test("test_load_inline_icons_when_offline", async () => {
  // 準備
  const { loadInlineIcons: load } = await loadInlineIcons();
  const root = createRootFromHtml(emptyIcons(["sailboat", "anchor"]));
  const importModule = vi.fn<ImportIconModule>(() => {
    return Promise.reject(
      new TypeError("Failed to fetch dynamically imported module"),
    );
  });
  const fetchHead = vi.fn<FetchHead>(() => {
    return Promise.reject(new TypeError("Failed to fetch"));
  });
  // 実行
  await load({
    root,
    limit: LONG_LIMIT,
    icons: {},
    isCurrent: () => true,
    importModule,
    fetchHead,
  });
  // 検証
  expect(root.querySelectorAll(".mdmark-inline-icon")).toHaveLength(0);
  expect(root.querySelectorAll("code")).toHaveLength(2);
  expect(root.querySelectorAll(".mdmark-notice")).toHaveLength(1);
  expect(root.firstElementChild?.classList.contains("mdmark-notice")).toBe(
    true,
  );
});

// 古い描画の結果を書き込まない（正常系）
test("test_load_inline_icons_when_stale", async () => {
  // 準備
  const { loadInlineIcons: load } = await loadInlineIcons();
  const root = createRootFromHtml(emptyIcons(["sailboat", "no-such-icon"]));
  let current = true;
  const importModule = vi.fn<ImportIconModule>(() => {
    current = false;
    return Promise.reject(
      new TypeError("Failed to fetch dynamically imported module"),
    );
  });
  const fetchHead = vi.fn(async (url: string) =>
    url.includes("no-such-icon")
      ? new Response(null, { status: 404 })
      : Promise.reject(new TypeError("Failed to fetch")),
  );
  // 実行
  await load({
    root,
    limit: LONG_LIMIT,
    icons: {},
    isCurrent: () => current,
    importModule,
    fetchHead,
  });
  // 検証
  expect(root.querySelector(".mdmark-notice")).toBeNull();
  expect(root.querySelector(".mdmark-syntax-warning")).toBeNull();
  expect(root.querySelectorAll(".mdmark-inline-icon")).toHaveLength(2);
});

// まとめたバージョンの URL にする（正常系）
test("test_lucide_icon_url", async () => {
  // 準備
  const { lucideIconUrl } = await loadInlineIcons();
  // 実行
  const url = lucideIconUrl("sailboat");
  // 検証
  expect(url).toBe(
    `https://cdn.jsdelivr.net/npm/lucide@${dependencies.lucide}/dist/esm/icons/sailboat.mjs`,
  );
});

// icons にあれば読み込まず、無ければ Lucide のモジュールを読み込む（正常系）
test("test_find_icon_node", async () => {
  // 準備
  const { findIconNode } = await loadInlineIcons();
  const own: MdmarkIconNode = [["circle", { r: "4" }]];
  const importModule = vi.fn<ImportIconModule>(() =>
    Promise.resolve(ICON_MODULE),
  );
  const fetchHead = vi.fn<FetchHead>(() => Promise.resolve(new Response(null)));
  // 実行
  const ownResult = await findIconNode({
    limit: LONG_LIMIT,
    name: "own",
    icons: { own },
    importModule,
    fetchHead,
  });
  const ownCalls = importModule.mock.calls.length;
  const lucideResult = await findIconNode({
    limit: LONG_LIMIT,
    name: "sailboat",
    icons: { own },
    importModule,
    fetchHead,
  });
  // 検証
  expect(ownResult.node).toBe(own);
  expect(ownCalls).toBe(0);
  expect(lucideResult.node).toEqual(ICON_MODULE.default);
  expect(importModule.mock.calls[0]?.[0]).toMatch(/\/sailboat\.mjs$/);
});

// HEAD が 404 なら Lucide に無い名前にする（異常系）
test("test_find_icon_node_when_not_found", async () => {
  // 準備
  const { findIconNode } = await loadInlineIcons();
  const importModule = vi.fn<ImportIconModule>(() => {
    return Promise.reject(
      new TypeError("Failed to fetch dynamically imported module"),
    );
  });
  const fetchHead = vi.fn<FetchHead>(() =>
    Promise.resolve(new Response(null, { status: 404 })),
  );
  // 実行
  const result = await findIconNode({
    limit: LONG_LIMIT,
    name: "no-such-icon",
    icons: {},
    importModule,
    fetchHead,
  });
  // 検証
  expect(result).toEqual({ node: undefined, notFound: true });
});

// HEAD を送信できなければ Lucide に無い名前にしない（異常系）
test("test_find_icon_node_when_offline", async () => {
  // 準備
  const { findIconNode } = await loadInlineIcons();
  const importModule = vi.fn<ImportIconModule>(() => {
    return Promise.reject(
      new TypeError("Failed to fetch dynamically imported module"),
    );
  });
  const headError = new TypeError("Failed to fetch");
  const fetchHead = vi.fn<FetchHead>(() => Promise.reject(headError));
  // 実行
  const result = await findIconNode({
    limit: LONG_LIMIT,
    name: "sailboat",
    icons: {},
    importModule,
    fetchHead,
  });
  // 検証
  expect(result).toEqual({
    node: undefined,
    notFound: false,
    error: headError,
  });
});

// 読み込みが時間切れの場合は HEAD を送信しない（異常系）
test("test_find_icon_node_when_stalled", async () => {
  // 準備
  const { findIconNode } = await loadInlineIcons();
  const { TimeoutError } = await loadTimeout();
  const fetchHead = vi.fn<FetchHead>(() => Promise.resolve(new Response(null)));
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // 実行
  const finding = findIconNode({
    name: "sailboat",
    icons: {},
    limit: SHORT_LIMIT,
    importModule: () => new Promise(() => {}),
    fetchHead,
  });
  await vi.advanceTimersByTimeAsync(1000);
  const result = await finding;
  // 検証
  expect(result).toMatchObject({ node: undefined, notFound: false });
  expect("error" in result && result.error).toBeInstanceOf(TimeoutError);
  expect(fetchHead).not.toHaveBeenCalled();
});

// 名前を行内のコードにした文を返却する（正常系）
test("test_missing_icon_message", async () => {
  // 準備
  const { missingIconMessage } = await loadInlineIcons();
  // 実行
  const message = missingIconMessage("no-such-icon");
  // 検証
  expect(
    message.startsWith(
      "の `no-such-icon` は Lucide に無いアイコンの名前です。",
    ),
  ).toBe(true);
});
