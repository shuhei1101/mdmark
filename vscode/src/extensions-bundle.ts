import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import * as esbuild from "esbuild-wasm/lib/browser.js";
import {
  type BuildFunction,
  bundleModule,
  cacheFetchText,
  createFetchText,
  type FetchText,
} from "../../src/bundle-module.ts";
import type { TimeoutLimit } from "../../src/shared/timeout.logic.ts";

/** esbuild-wasm の初期化。1 つのプロセスで 1 回だけ */
let ready: Promise<void> | undefined;

/** `{extensionPath}/dist/esbuild.wasm` をコンパイルして esbuild-wasm を初期化する。2 回目以降は同じ初期化を返却する */
const ensureEsbuild = (extensionPath: string): Promise<void> => {
  ready ??= readFile(join(extensionPath, "dist", "esbuild.wasm"))
    .then((bytes) => WebAssembly.compile(bytes))
    .then((wasmModule) => esbuild.initialize({ wasmModule, worker: false }));
  return ready;
};

/** 重ねた設定の `extensions` を esbuild-wasm で 1 つずつ ES モジュールにまとめる（`.ts` も読み込み、URL の import はまとめに取り込む） */
export const bundleExtensions = async ({
  paths,
  extensionPath,
  limit,
  fetchText: fetchTextOption = createFetchText(limit),
}: {
  /** `extensions` の絶対パス */
  paths: string[];
  /** 拡張機能のフォルダ（`dist/esbuild.wasm` を読み込む） */
  extensionPath: string;
  /** URL の取得 1 回の上限 */
  limit: TimeoutLimit;
  /** URL を読み込む関数（省くと `limit` を上限にして取得する） */
  fetchText?: FetchText;
}): Promise<
  Array<{ path: string; code: string } | { path: string; error: string }>
> => {
  if (paths.length === 0) {
    return [];
  }
  await ensureEsbuild(extensionPath);
  const fetchText = cacheFetchText(fetchTextOption);
  const results: Array<
    { path: string; code: string } | { path: string; error: string }
  > = [];
  for (const path of paths) {
    const result = await bundleModule({
      entry: path,
      baseDir: dirname(path),
      deps: {
        fetchText,
        build: esbuild.build satisfies BuildFunction,
      },
    });
    results.push({ path, ...result });
  }
  return results;
};
