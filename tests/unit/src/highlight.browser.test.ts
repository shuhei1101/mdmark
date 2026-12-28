import core from "highlight.js/lib/core";
import diff from "highlight.js/lib/languages/diff";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import typescript from "highlight.js/lib/languages/typescript";
import yaml from "highlight.js/lib/languages/yaml";
import { afterEach, expect, test, vi } from "vitest";
import { renderCodeBlock } from "../../../src/code-block/code-block.part.ts";
import type * as HighlightModule from "../../../src/highlight.ts";
import type { SyntaxImport } from "../../../src/highlight.ts";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { LONG_LIMIT, SHORT_LIMIT } from "../helpers/limits.ts";
import { renderDoc } from "../helpers/render.ts";

/** 色分けの処理を読み込む（実装が無い間は各テストが個別に失敗する。ファイルが無いと Vite の解決が失敗してテストファイルごと落ち、ほかのテストも巻き込むため、URL を組んで読み込む） */
const loadHighlight = (): Promise<typeof HighlightModule> =>
  import(
    /* @vite-ignore */ new URL("../../../src/highlight.ts", import.meta.url)
      .href
  );

/** 色分けのライブラリを配置する URL（ページの origin を基準に解決される） */
const BASE_URL = "/hl/";

/** 本体の URL（解決後） */
const CORE_URL = `${location.origin}/hl/core.min.js`;

/** typescript の言語のモジュールの URL（解決後） */
const TYPESCRIPT_URL = `${location.origin}/hl/languages/typescript.min.js`;

/** yaml の言語のモジュールの URL（解決後） */
const YAML_URL = `${location.origin}/hl/languages/yaml.min.js`;

/** 言語のモジュール名から、npm の言語の定義を参照する */
const LANGUAGES: Record<string, unknown> = {
  typescript,
  yaml,
  dockerfile,
  diff,
};

/** 行に分けない typescript のコードブロックと、行番号を付けて 3 行に分けた yaml のコードブロックを持つ要素を作る */
const createRoot = (): HTMLElement => {
  const root = document.createElement("div");
  root.innerHTML =
    renderCodeBlock({
      language: "ts",
      title: "",
      lineNumbers: false,
      lines: [{ text: "const a: number = 1;" }, { text: "// b < c" }],
      syntax: "typescript",
    }) +
    renderCodeBlock({
      language: "yaml",
      title: "",
      lineNumbers: true,
      lines: [{ text: "key: |" }, { text: "  a < b" }, { text: "  c" }],
      syntax: "yaml",
    });
  return root;
};

/** 本体と言語のモジュールを返却し、`failing` の URL は拒否する読み込みの関数を作る */
const createImport = (failing: Record<string, Error> = {}) => {
  const hljs = core.newInstance();
  return vi.fn<SyntaxImport>((url) => {
    const error = failing[url];
    if (error) {
      return Promise.reject(error);
    }
    if (url.endsWith("/core.min.js")) {
      return Promise.resolve({ default: hljs });
    }
    const name = /\/([a-z]+)\.min\.js$/.exec(url)?.[1] ?? "yaml";
    return Promise.resolve({ default: LANGUAGES[name] });
  });
};

/** 色分けの `span` を持つ `code` を返却する */
const coloredCodes = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>("code")].filter(
    (code) => code.querySelector('span[class^="hljs-"]') !== null,
  );

/** 行の数と `data-line` を並べた文字 */
const lineShape = (root: HTMLElement): string[] =>
  [...root.querySelectorAll<HTMLElement>(".mdmark-code-line")].map(
    (line) => line.dataset["line"] ?? "",
  );

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// 行に分けた構造と分けない構造の両方を色分けし、文字と行の構造を変えない（正常系）
test("test_highlight_code_blocks", async () => {
  // 準備
  const { highlightCodeBlocks } = await loadHighlight();
  const root = createRoot();
  const text = root.textContent;
  const shape = lineShape(root);
  const importModule = createImport();
  // 実行
  await highlightCodeBlocks({
    limit: LONG_LIMIT,
    root,
    url: BASE_URL,
    isCurrent: () => true,
    modules: new Map(),
    importModule,
  });
  // 検証
  expect(importModule.mock.calls.map(([url]) => url).sort()).toEqual(
    [CORE_URL, TYPESCRIPT_URL, YAML_URL].sort(),
  );
  expect(coloredCodes(root)).toHaveLength(2);
  expect(root.textContent).toBe(text);
  expect(lineShape(root)).toEqual(shape);
});

// 上限まで読み込みが完了しない言語のみ色分けせずに残す（異常系）
test("test_highlight_code_blocks_when_stalled", async () => {
  // 準備
  const { highlightCodeBlocks } = await loadHighlight();
  const root = createRoot();
  const importReady = createImport();
  const importModule = vi.fn<SyntaxImport>((url) =>
    url === YAML_URL ? new Promise(() => {}) : importReady(url),
  );
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // 実行
  const highlighting = highlightCodeBlocks({
    root,
    url: BASE_URL,
    isCurrent: () => true,
    modules: new Map(),
    limit: SHORT_LIMIT,
    importModule,
  });
  await vi.advanceTimersByTimeAsync(1000);
  await highlighting;
  // 検証
  const colored = coloredCodes(root);
  expect(colored).toHaveLength(1);
  expect(colored[0]?.getAttribute("data-mdmark-syntax")).toBe("typescript");
  const logged = consoleError.mock.calls.flat().map(String).join(" ");
  expect(logged).toContain("1 秒");
  expect(logged).toContain(SHORT_LIMIT.key);
});

// 色分けの対象が無ければ何も読み込まない（正常系）
test("test_highlight_code_blocks_when_no_target", async () => {
  // 準備
  const { highlightCodeBlocks } = await loadHighlight();
  const root = document.createElement("div");
  root.innerHTML = '<pre><code class="language-ts">const a = 1;</code></pre>';
  const importModule = createImport();
  // 実行
  await highlightCodeBlocks({
    limit: LONG_LIMIT,
    root,
    url: BASE_URL,
    isCurrent: () => true,
    modules: new Map(),
    importModule,
  });
  // 検証
  expect(importModule).not.toHaveBeenCalled();
});

// 本体を読み込めないときは色分けせずに残し、エラーを出す（異常系）
test("test_highlight_code_blocks_when_core_fails", async () => {
  // 準備
  const { highlightCodeBlocks } = await loadHighlight();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createRoot();
  const before = root.innerHTML;
  const importModule = createImport({ [CORE_URL]: new Error("404") });
  // 実行
  await highlightCodeBlocks({
    limit: LONG_LIMIT,
    root,
    url: BASE_URL,
    isCurrent: () => true,
    modules: new Map(),
    importModule,
  });
  // 検証
  expect(root.innerHTML).toBe(before);
  expect(importModule.mock.calls.map(([url]) => url)).toEqual([CORE_URL]);
  expect(consoleError).toHaveBeenCalledTimes(1);
  const output = (consoleError.mock.calls[0] ?? []).map(String).join(" ");
  expect(output).toContain(CORE_URL);
  expect(output).toContain("404");
});

// 読み込めない言語だけ色分けせずに残す（異常系）
test("test_highlight_code_blocks_when_language_fails", async () => {
  // 準備
  const { highlightCodeBlocks } = await loadHighlight();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createRoot();
  const yamlBefore = root.querySelectorAll("code")[1]?.innerHTML;
  const importModule = createImport({ [YAML_URL]: new Error("404") });
  // 実行
  await highlightCodeBlocks({
    limit: LONG_LIMIT,
    root,
    url: BASE_URL,
    isCurrent: () => true,
    modules: new Map(),
    importModule,
  });
  // 検証
  const codes = root.querySelectorAll("code");
  expect(codes[0]?.querySelector('span[class^="hljs-"]')).not.toBeNull();
  expect(codes[1]?.innerHTML).toBe(yamlBefore);
  expect(consoleError).toHaveBeenCalledTimes(1);
  const output = (consoleError.mock.calls[0] ?? []).map(String).join(" ");
  expect(output).toContain("languages/yaml.min.js");
});

// 読み込み終えたときに再描画していたら色を適用しない（正常系）
test("test_highlight_code_blocks_when_stale", async () => {
  // 準備
  const { highlightCodeBlocks } = await loadHighlight();
  const root = createRoot();
  const before = root.innerHTML;
  // 実行
  await highlightCodeBlocks({
    limit: LONG_LIMIT,
    root,
    url: BASE_URL,
    isCurrent: () => false,
    modules: new Map(),
    importModule: createImport(),
  });
  // 検証
  expect(root.innerHTML).toBe(before);
});

// 同じモジュールの記録で 2 回呼ぶとモジュールを再読み込みしない（正常系）
test("test_highlight_code_blocks_when_cached", async () => {
  // 準備
  const { highlightCodeBlocks } = await loadHighlight();
  const first = createRoot();
  const second = createRoot();
  const modules = new Map<string, ReturnType<SyntaxImport>>();
  const importModule = createImport();
  // 実行
  for (const root of [first, second]) {
    await highlightCodeBlocks({
      limit: LONG_LIMIT,
      root,
      url: BASE_URL,
      isCurrent: () => true,
      modules,
      importModule,
    });
  }
  // 検証
  expect(importModule).toHaveBeenCalledTimes(3);
  expect(coloredCodes(first)).toHaveLength(2);
  expect(coloredCodes(second)).toHaveLength(2);
});

// 埋めたモジュールがあれば URL を読み込まずに使用し、埋めていない言語は色分けしない（正常系）
test("test_highlight_code_blocks_when_embedded", async () => {
  // 準備
  const { highlightCodeBlocks, setEmbeddedSyntax } = await loadHighlight();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createRoot();
  const yamlBefore = root.querySelectorAll("code")[1]?.innerHTML;
  const importModule = createImport();
  setEmbeddedSyntax({
    core: { default: core.newInstance() },
    languages: { typescript: { default: typescript } },
  });
  try {
    // 実行
    await highlightCodeBlocks({
      limit: LONG_LIMIT,
      root,
      url: BASE_URL,
      isCurrent: () => true,
      modules: new Map(),
      importModule,
    });
  } finally {
    setEmbeddedSyntax(undefined);
  }
  // 検証
  expect(importModule).not.toHaveBeenCalled();
  const codes = root.querySelectorAll("code");
  expect(codes[0]?.querySelector('span[class^="hljs-"]')).not.toBeNull();
  expect(codes[1]?.innerHTML).toBe(yamlBefore);
  expect(consoleError).not.toHaveBeenCalled();
});

// 本体を埋めていなければ何も読み込まずに色分けせずに残す（正常系）
test("test_highlight_code_blocks_when_embedded_without_core", async () => {
  // 準備
  const { highlightCodeBlocks, setEmbeddedSyntax } = await loadHighlight();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createRoot();
  const before = [...root.querySelectorAll("code")].map(
    (code) => code.innerHTML,
  );
  const importModule = createImport();
  setEmbeddedSyntax({ languages: {} });
  try {
    // 実行
    await highlightCodeBlocks({
      limit: LONG_LIMIT,
      root,
      url: BASE_URL,
      isCurrent: () => true,
      modules: new Map(),
      importModule,
    });
  } finally {
    setEmbeddedSyntax(undefined);
  }
  // 検証
  expect(importModule).not.toHaveBeenCalled();
  expect(consoleError).not.toHaveBeenCalled();
  expect(
    [...root.querySelectorAll("code")].map((code) => code.innerHTML),
  ).toEqual(before);
});

// dockerfile と、行のマーカーを持つ diff を色分けする（正常系）
test("test_highlight_code_blocks_when_dockerfile_and_diff", async () => {
  // 準備
  const { highlightCodeBlocks } = await loadHighlight();
  const root = document.createElement("div");
  root.innerHTML = renderDoc({
    markdown: [
      "```dockerfile",
      "FROM node:22",
      "```",
      "",
      "```diff",
      "-old",
      "+new // [!code ++]",
      "```",
      "",
    ].join("\n"),
  }).html;
  const importModule = createImport();
  // 実行
  await highlightCodeBlocks({
    limit: LONG_LIMIT,
    root,
    url: BASE_URL,
    isCurrent: () => true,
    modules: new Map(),
    importModule,
  });
  // 検証: 言語のモジュールを読み込む
  const urls = importModule.mock.calls.map(([url]) => url);
  expect(urls).toContain(`${location.origin}/hl/languages/dockerfile.min.js`);
  expect(urls).toContain(`${location.origin}/hl/languages/diff.min.js`);
  // 検証: dockerfile の命令と、diff の削除した行・追加した行が色分けされる
  const [dockerCode, diffCode] = [...root.querySelectorAll("code")];
  expect(defined(dockerCode).querySelector("span.hljs-keyword")).not.toBeNull();
  expect(defined(diffCode).querySelector("span.hljs-deletion")).not.toBeNull();
  expect(defined(diffCode).querySelector("span.hljs-addition")).not.toBeNull();
  // 検証: 行のマーカーは残る
  const lines = [
    ...defined(diffCode).querySelectorAll<HTMLElement>(".mdmark-code-line"),
  ];
  expect(defined(lines[1]).dataset["kind"]).toBe("add");
});

// 置き換える場合のみ、前後を 1 回ずつ通知する（正常系）
test("test_highlight_code_blocks_when_notified", async () => {
  // 準備
  const { highlightCodeBlocks } = await loadHighlight();
  vi.spyOn(console, "error").mockImplementation(() => {});
  /** 要素の祖先で受けた通知の名前と、受けた時点の色分けの有無を返却する */
  const notificationsOf = async (
    importModule: SyntaxImport,
  ): Promise<Array<[string, boolean]>> => {
    const parent = document.createElement("div");
    const root = createRoot();
    parent.append(root);
    const records: Array<[string, boolean]> = [];
    for (const name of [
      "mdmark-syntax-paint-start",
      "mdmark-syntax-paint-end",
    ]) {
      parent.addEventListener(name, () => {
        records.push([
          name,
          root.querySelector("code span[class^=hljs]") !== null,
        ]);
      });
    }
    await highlightCodeBlocks({
      limit: LONG_LIMIT,
      root,
      url: BASE_URL,
      isCurrent: () => true,
      modules: new Map(),
      importModule,
    });
    return records;
  };
  // 実行・検証
  expect(await notificationsOf(createImport())).toEqual([
    ["mdmark-syntax-paint-start", false],
    ["mdmark-syntax-paint-end", true],
  ]);
  expect(await notificationsOf(() => Promise.reject(new Error("404")))).toEqual(
    [],
  );
});
