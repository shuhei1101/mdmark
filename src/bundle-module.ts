import { readFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import type { BuildOptions, Plugin } from "esbuild";
import { isRecord } from "./shared/narrow.logic.ts";
import { type TimeoutLimit, withAbort } from "./shared/timeout.logic.ts";

/** URL を読み込む関数 */
export type FetchText = (url: string) => Promise<string>;

/** esbuild の `build`。CLI はネイティブの esbuild の、VS Code 拡張機能は esbuild-wasm の `build` を指定する */
export type BuildFunction = (
  options: BuildOptions,
) => Promise<{ outputFiles?: Array<{ text: string }> | undefined }>;

/** まとめたモジュールの target に指定するブラウザのバージョン（対応ブラウザの下限） */
export const BROWSER_TARGETS = ["chrome99", "firefox98", "safari16.4"];

/** esbuild が URL の import を読み込む名前空間 */
const URL_NAMESPACE = "http-url";

/** esbuild がファイルを読み込む名前空間（esbuild-wasm はファイルシステムを持たず、`file` の名前空間は Windows のパスを拒む） */
const LOCAL_NAMESPACE = "local";

/** `http:`・`https:` の URL か */
const HTTP_PATTERN = /^https?:\/\//i;

/** ファイルのパスを指す import か（相対パス・絶対パス） */
const PATH_PATTERN = /^(?:\.{1,2}[\\/]|[\\/]|[A-Za-z]:[\\/])/;

/** TypeScript として読み込む拡張子 */
const TS_LOADERS: Readonly<Record<string, "ts" | "tsx">> = {
  ".ts": "ts",
  ".mts": "ts",
  ".cts": "ts",
  ".tsx": "tsx",
};

/** `fetch` で URL の本文を読み込む関数を作る。`limit` までに読み終えなければ `TimeoutError`、成功でない応答は `Error` で reject する */
export const createFetchText =
  (limit: TimeoutLimit): FetchText =>
  (url) =>
    withAbort({
      limit,
      run: async (signal) => {
        const response = await fetch(url, { signal });
        if (!response.ok) {
          throw new Error(
            `${url} は ${String(response.status)} を返却しました`,
          );
        }
        return response.text();
      },
    });

/** URL の import を `fetchText` で読み込んでまとめる esbuild のプラグイン。取得したモジュールの中の import は、そのモジュールの URL を基準に解く */
export const urlPlugin = (fetchText: FetchText): Plugin => {
  return {
    name: URL_NAMESPACE,
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: HTTP_PATTERN }, (args) => ({
        path: args.path,
        namespace: URL_NAMESPACE,
      }));
      pluginBuild.onResolve(
        { filter: /.*/, namespace: URL_NAMESPACE },
        (args) => ({
          path: new URL(args.path, args.importer).href,
          namespace: URL_NAMESPACE,
        }),
      );
      pluginBuild.onLoad(
        { filter: /.*/, namespace: URL_NAMESPACE },
        async (args) => ({
          contents: await fetchText(args.path),
          loader: "js",
        }),
      );
    },
  };
};

/** 入口とファイルのパスの import を `node:fs/promises` で読み込む esbuild のプラグイン */
const localPlugin: Plugin = {
  name: LOCAL_NAMESPACE,
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: PATH_PATTERN }, (args) => ({
      path:
        args.kind === "entry-point" || isAbsolute(args.path)
          ? args.path
          : resolve(args.resolveDir, args.path),
      namespace: LOCAL_NAMESPACE,
    }));
    pluginBuild.onLoad(
      { filter: /.*/, namespace: LOCAL_NAMESPACE },
      async (args) => ({
        contents: await readFile(args.path, "utf8"),
        loader: TS_LOADERS[extname(args.path)] ?? "js",
        resolveDir: dirname(args.path),
      }),
    );
  },
};

/** まとめられない理由の 1 行。esbuild の誤りは、文の 1 行目が件数のため、最初の誤りの文を使用する */
const bundleFailureReason = (error: unknown): string => {
  const errors: unknown = isRecord(error) ? error["errors"] : undefined;
  const first: unknown = Array.isArray(errors) ? errors[0] : undefined;
  if (isRecord(first) && typeof first["text"] === "string") {
    return first["text"];
  }
  const message = error instanceof Error ? error.message : String(error);
  return message.split("\n")[0] ?? "";
};

/** URL かファイルのモジュールを、import する先も含めて指定した esbuild の `build` で 1 つの ES モジュールのコードにまとめる。届かない・まとめられないときは例外を投げずに理由を返却する */
export const bundleModule = async ({
  entry,
  baseDir,
  deps,
}: {
  entry: string;
  baseDir: string;
  deps: { fetchText: FetchText; build: BuildFunction };
}): Promise<{ code: string } | { error: string }> => {
  const { fetchText, build } = deps;
  try {
    const result = await build({
      absWorkingDir: baseDir,
      entryPoints: [HTTP_PATTERN.test(entry) ? entry : resolve(baseDir, entry)],
      bundle: true,
      format: "esm",
      platform: "browser",
      target: BROWSER_TARGETS,
      minify: true,
      write: false,
      outfile: "bundle.js",
      plugins: [urlPlugin(fetchText), localPlugin],
      logLevel: "silent",
    });
    const code = result.outputFiles?.[0]?.text;
    if (code === undefined) {
      return { error: `${entry}: まとめた結果がありません` };
    }
    return { code };
  } catch (error) {
    return { error: `${entry}: ${bundleFailureReason(error)}` };
  }
};

/** 同じ URL を 1 回だけ読み込む `FetchText` を返却する。拒否した読み込みも記録し、再読み込みしない */
export const cacheFetchText = (fetchText: FetchText): FetchText => {
  const cache = new Map<string, Promise<string>>();
  return (url) => {
    let pending = cache.get(url);
    if (!pending) {
      pending = fetchText(url);
      cache.set(url, pending);
    }
    return pending;
  };
};
