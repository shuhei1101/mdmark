import { afterEach, beforeAll, expect, test, vi } from "vitest";
import type { Transpiler } from "../../../src/html-scripts.ts";
import type * as TimeoutModule from "../../../src/shared/timeout.logic.ts";
import { checked, errorOf } from "../../checked.ts";
import { createRootFromHtml, removeRoots } from "../helpers/dom.ts";
import { loadSource } from "../helpers/lazy.ts";
import { LONG_LIMIT, SHORT_LIMIT } from "../helpers/limits.ts";
import { renderDoc } from "../helpers/render.ts";

/** 範囲のスクリプトの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadHtmlScripts = () => import("../../../src/html-scripts.ts");

/** 待ちの上限の処理を読み込む */
const loadTimeout = () =>
  loadSource(
    import.meta.glob<typeof TimeoutModule>(
      "../../../src/shared/timeout.logic.ts",
    ),
  );

/** 手元の @babel/standalone を読み込む `importModule` */
const importBabel = () => import("@babel/standalone");

/** @babel/standalone の読み込みを待つ上限（ミリ秒）。負荷の高い端末での全件実行で、読み込みを含む最初のテストの最大 11.7 秒の 10 倍を 10 秒単位で切り上げた */
const BABEL_LOAD_TIMEOUT_MS = 120_000;

// 約 4MB のモジュールの初回の読み込みを、各テストの待ちに含めない
beforeAll(async () => {
  await importBabel();
}, BABEL_LOAD_TIMEOUT_MS);

afterEach(async () => {
  vi.useRealTimers();
  const { setEmbeddedHtmlScripts } = await loadHtmlScripts();
  setEmbeddedHtmlScripts(undefined);
  removeRoots();
  vi.restoreAllMocks();
});

/** 範囲に `html` と、言語 `lang` のコードブロックを配置した Markdown */
const range = ({ lang, code }: { lang: "ts" | "js"; code: string }): string => {
  return [
    "<!-- html -->",
    "",
    "```html",
    "<p>範囲</p>",
    "```",
    "",
    `\`\`\`${lang}`,
    code,
    "```",
    "",
    "<!-- /html -->",
    "",
  ].join("\n");
};

/** `html-scripts` をオンにして範囲を描いた要素と、範囲の根の要素を返却する */
const mountRanges = (
  ranges: string[],
): {
  root: HTMLElement;
  scopes: HTMLElement[];
} => {
  const { html } = renderDoc({
    markdown: ranges.join("\n"),
    features: { "html-scripts": true },
  });
  const root = createRootFromHtml(html);
  const scopes = [...root.querySelectorAll<HTMLElement>("div.mdmark-html")];
  return { root, scopes };
};

/** 型の注釈と enum を持ち、根の要素に `data-ran` を付け、`destroy` で `data-destroyed` を付ける `ts` */
const TYPED_TS = [
  'enum Mark { Ran = "1" }',
  "export default (root: HTMLElement): (() => void) => {",
  "  root.dataset.ran = Mark.Ran;",
  '  return () => { root.dataset.destroyed = "1"; };',
  "};",
].join("\n");

// `ts` を変換して根の要素で呼び、`destroy` を返却する（正常系）
test("test_run_html_scripts", async () => {
  // 準備
  const { runHtmlScripts, HTML_SCRIPTS_REGISTRY } = await loadHtmlScripts();
  const { root, scopes } = mountRanges([range({ lang: "ts", code: TYPED_TS })]);
  const scriptsBefore = document.head.querySelectorAll("script").length;
  // 実行
  const destroy = await runHtmlScripts({
    limit: LONG_LIMIT,
    root,
    url: "/babel.mjs",
    isCurrent: () => true,
    cache: new Map(),
    importModule: importBabel,
  });
  // 検証
  expect(scopes[0]?.dataset["ran"]).toBe("1");
  expect(scopes[0]?.dataset["destroyed"]).toBeUndefined();
  destroy();
  expect(scopes[0]?.dataset["destroyed"]).toBe("1");
  expect(document.head.querySelectorAll("script")).toHaveLength(scriptsBefore);
  expect(HTML_SCRIPTS_REGISTRY in window).toBe(false);
});

// `js` も `export` の文を変えて動かす（正常系）
test("test_run_html_scripts_when_js", async () => {
  // 準備
  const { runHtmlScripts } = await loadHtmlScripts();
  const { root, scopes } = mountRanges([
    range({
      lang: "js",
      code: "export const x = 1; export default (root) => { root.dataset.x = String(x) }",
    }),
  ]);
  // 実行
  await runHtmlScripts({
    limit: LONG_LIMIT,
    root,
    url: "/babel.mjs",
    isCurrent: () => true,
    cache: new Map(),
    importModule: importBabel,
  });
  // 検証
  expect(scopes[0]?.dataset["x"]).toBe("1");
});

// 関数でない既定のエクスポート・例外・構文エラーの範囲の前に記載の警告を配置し、次の範囲を動かす（異常系）
test("test_run_html_scripts_when_invalid", async () => {
  // 準備
  const { runHtmlScripts } = await loadHtmlScripts();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const { root, scopes } = mountRanges([
    range({ lang: "ts", code: "export default 1 as number;" }),
    range({
      lang: "js",
      code: 'export default () => { throw new Error("失敗"); };',
    }),
    range({ lang: "js", code: "export default (root) => {" }),
    range({
      lang: "js",
      code: 'export default (root) => { root.dataset.ran = "1"; };',
    }),
  ]);
  // 実行
  await runHtmlScripts({
    limit: LONG_LIMIT,
    root,
    url: "/babel.mjs",
    isCurrent: () => true,
    cache: new Map(),
    importModule: importBabel,
  });
  // 検証
  for (const scope of scopes.slice(0, 3)) {
    expect(
      scope.previousElementSibling?.classList.contains("mdmark-syntax-warning"),
    ).toBe(true);
  }
  expect(
    scopes[3]?.previousElementSibling?.classList.contains(
      "mdmark-syntax-warning",
    ),
  ).toBe(false);
  expect(root.querySelectorAll(".mdmark-syntax-warning")).toHaveLength(3);
  expect(scopes[3]?.dataset["ran"]).toBe("1");
  expect(consoleError).toHaveBeenCalledTimes(3);
});

// 変換のライブラリを読み込めないとき、全ての範囲の前に通知ブロックを配置する（異常系）
test("test_run_html_scripts_when_transpiler_unavailable", async () => {
  // 準備
  const { runHtmlScripts } = await loadHtmlScripts();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { root, scopes } = mountRanges([
    range({
      lang: "ts",
      code: 'export default (root: HTMLElement) => { root.dataset.ran = "1"; };',
    }),
    range({
      lang: "js",
      code: 'export default (root) => { root.dataset.ran = "1"; };',
    }),
  ]);
  // 実行
  const run = runHtmlScripts({
    limit: LONG_LIMIT,
    root,
    url: "/babel.mjs",
    isCurrent: () => true,
    cache: new Map(),
    importModule: () => Promise.reject(new Error("読み込めない")),
  });
  // 検証
  await expect(run).resolves.toBeTypeOf("function");
  for (const scope of scopes) {
    expect(
      scope.previousElementSibling?.classList.contains("mdmark-notice"),
    ).toBe(true);
    expect(scope.dataset["ran"]).toBeUndefined();
  }
  expect(root.querySelectorAll(".mdmark-notice")).toHaveLength(2);
});

/** 埋めた関数の表で参照する `js` の範囲のコード */
const EMBEDDED_CODE = 'export default (root) => { root.dataset.ran = "1"; };';

// 埋めた関数の表があるときは、変換のライブラリも `script` 要素も使用しない（正常系）
test("test_run_html_scripts_when_embedded", async () => {
  // 準備
  const { runHtmlScripts, setEmbeddedHtmlScripts } = await loadHtmlScripts();
  const call = vi.fn((root: HTMLElement) => {
    root.dataset["ran"] = "1";
  });
  setEmbeddedHtmlScripts(new Map([[`${EMBEDDED_CODE}\n`, () => call]]));
  const importModule = vi.fn(importBabel);
  const append = vi.spyOn(document.head, "append");
  const { root, scopes } = mountRanges([
    range({ lang: "js", code: EMBEDDED_CODE }),
  ]);
  // 実行
  await runHtmlScripts({
    limit: LONG_LIMIT,
    root,
    url: "/babel.mjs",
    isCurrent: () => true,
    cache: new Map(),
    importModule,
  });
  // 検証
  expect(call).toHaveBeenCalledTimes(1);
  expect(call).toHaveBeenCalledWith(scopes[0]);
  expect(scopes[0]?.dataset["ran"]).toBe("1");
  expect(importModule).not.toHaveBeenCalled();
  expect(append).not.toHaveBeenCalled();
});

// 読み込み終える前に再描画したら動かさない（正常系）
test("test_run_html_scripts_when_stale", async () => {
  // 準備
  const { runHtmlScripts } = await loadHtmlScripts();
  const { root, scopes } = mountRanges([
    range({ lang: "js", code: EMBEDDED_CODE }),
  ]);
  // 実行
  await runHtmlScripts({
    limit: LONG_LIMIT,
    root,
    url: "/babel.mjs",
    isCurrent: () => false,
    cache: new Map(),
    importModule: importBabel,
  });
  // 検証
  expect(scopes[0]?.dataset["ran"]).toBeUndefined();
});

// 1 回だけ読み込み、`disableScriptTags` を呼ぶ（正常系）
test("test_load_transpiler", async () => {
  // 準備
  const { loadTranspiler } = await loadHtmlScripts();
  const transform = vi.fn(() => ({ code: "" }));
  const disableScriptTags = vi.fn();
  const importModule = vi.fn(() =>
    Promise.resolve({
      default: { transform, disableScriptTags },
    }),
  );
  const cache = new Map<string, Promise<Transpiler>>();
  // 実行
  const first = await loadTranspiler({
    limit: LONG_LIMIT,
    url: "/babel.mjs",
    cache,
    importModule,
  });
  const second = await loadTranspiler({
    limit: LONG_LIMIT,
    url: "/babel.mjs",
    cache,
    importModule,
  });
  // 検証
  expect(importModule).toHaveBeenCalledTimes(1);
  expect(disableScriptTags).toHaveBeenCalledTimes(1);
  expect(first.transform).toBe(transform);
  expect(second.transform).toBe(transform);
});

// `transform` を持たないモジュールは拒否する（異常系）
test("test_load_transpiler_when_no_transform", async () => {
  // 準備
  const { loadTranspiler } = await loadHtmlScripts();
  // 実行
  const loaded = loadTranspiler({
    limit: LONG_LIMIT,
    url: "/babel.mjs",
    cache: new Map(),
    importModule: () => Promise.resolve({}),
  });
  // 検証
  await expect(loaded).rejects.toBeInstanceOf(Error);
});

// 上限まで読み込みが完了しないライブラリを拒否する（異常系）
test("test_load_transpiler_when_stalled", async () => {
  // 準備
  const { loadTranspiler } = await loadHtmlScripts();
  const { TimeoutError } = await loadTimeout();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // 実行
  const loading = loadTranspiler({
    url: "/babel.mjs",
    cache: new Map(),
    limit: SHORT_LIMIT,
    importModule: () => new Promise(() => {}),
  }).catch((caught: unknown) => caught);
  await vi.advanceTimersByTimeAsync(1000);
  const error = errorOf(await loading);
  // 検証
  expect(error).toBeInstanceOf(TimeoutError);
  expect(error.message).toContain("1 秒");
  expect(error.message).toContain(SHORT_LIMIT.key);
});

// 登録の呼び出しで包み、行のコメントと `</script` で壊れない（正常系）
test("test_wrap_range_script", async () => {
  // 準備
  const { wrapRangeScript, HTML_SCRIPTS_REGISTRY } = await loadHtmlScripts();
  const registered: Array<{ index: number; run: unknown }> = [];
  Reflect.set(
    window,
    HTML_SCRIPTS_REGISTRY,
    (...[index, run]: [index: number, run: unknown]) => {
      registered.push({ index, run });
    },
  );
  // 実行
  const source = wrapRangeScript({
    code: 'exports.default = () => "</script>" // 末尾',
    index: 2,
  });
  const script = document.createElement("script");
  script.textContent = source;
  document.head.append(script);
  script.remove();
  Reflect.deleteProperty(window, HTML_SCRIPTS_REGISTRY);
  // 検証
  expect(source).toContain(HTML_SCRIPTS_REGISTRY);
  expect(source).toContain("2");
  expect(source).not.toContain("</script");
  expect(registered).toHaveLength(1);
  expect(registered[0]?.index).toBe(2);
  const exports: { default?: () => string } = {};
  const run = checked({
    value: registered[0]?.run,
    is: (
      value: unknown,
    ): value is (...args: [m: unknown, e: unknown, r: unknown]) => void =>
      typeof value === "function",
  });
  run({ exports }, exports, () => {
    throw new Error("require は使用できない");
  });
  expect(exports.default?.()).toBe("</script>");
});
