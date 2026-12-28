import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { MdmarkRendered } from "../../../src/mount.ts";
import { isRecord } from "../../../src/shared/narrow.logic.ts";
import {
  type TimeoutLimit,
  withAbort,
} from "../../../src/shared/timeout.logic.ts";
import type { Logger } from "../log.ts";
import { distUrl } from "../preview/html.ts";

/** 配布物の公開関数 `renderForMount`（インターフェース定義『書き出す文書を描く』） */
export type RenderForMount = (
  options: { markdown: string } & Record<string, unknown>,
) => Promise<{ rendered: MdmarkRendered; pureMarkdown: string }>;

/** 配布物の `renderForMount` が関数か（引数と戻り値は呼んだ結果で確かめる） */
const isRenderForMount = (value: unknown): value is RenderForMount =>
  typeof value === "function";

/** 配布物の描く処理を読み込んだ結果 */
export type DistRenderer =
  | { kind: "ok"; renderForMount: RenderForMount }
  | { kind: "unavailable"; reason: string }
  | { kind: "unsupported" };

/** 取得した文字列を返却する関数を作る。応答が成功でなければ誤りを投げ、本文を読み終えるまでが `limit` を超えたら `TimeoutError` を投げる */
const createFetchDist =
  (limit: TimeoutLimit) =>
  (url: string): Promise<string> =>
    withAbort({
      limit,
      run: async (signal) => {
        const response = await fetch(url, { signal });
        if (!response.ok) {
          throw new Error(
            `${String(response.status)} ${response.statusText}`.trim(),
          );
        }
        return response.text();
      },
    });

/** 保存した配布物を再利用するバージョン（公開した内容が変わらない、プレリリースでない npm のバージョン） */
const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;

/** 誤りの文 */
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** リリースバージョンの配布物: 保存先の `index.js` が無いときだけ取得して保存する */
const saveRelease = async ({
  dir,
  fetchText,
  url,
}: {
  dir: string;
  url: string;
  fetchText: (url: string) => Promise<string>;
}): Promise<{ file: string } | { reason: string }> => {
  const file = join(dir, "index.js");
  try {
    await readFile(file, "utf8");
    return { file };
  } catch {
    // 保存していないので取得する
  }
  try {
    const code = await fetchText(url);
    await mkdir(dir, { recursive: true });
    await writeFile(file, code, "utf8");
    return { file };
  } catch (error) {
    await rm(file, { force: true });
    return { reason: reasonOf(error) };
  }
};

/** 更新前のプレリリースの配布物のフォルダ（`version` でもリリースバージョンでもない名前）を削除する。削除できないフォルダは警告を出して残す */
const removeOldPrereleases = async ({
  distDir,
  version,
  log,
}: {
  /** 保存先の `dist/` */
  distDir: string;
  version: string;
  log: Logger;
}): Promise<void> => {
  const names = (await readdir(distDir)).filter(
    (name) => name !== version && !RELEASE_VERSION.test(name),
  );
  for (const name of names) {
    try {
      await rm(join(distDir, name), { recursive: true, force: true });
    } catch (error) {
      log.warn("更新前の配布物を削除できない", name, reasonOf(error));
    }
  }
};

/** プレリリースの配布物: 呼ぶたびに取得し、内容ごとのファイルに保存して、同じフォルダのほかの `.js` を削除する（`import()` が前に読み込んだモジュールを返却しないようにする） */
const saveLatest = async ({
  fetchText,
  url,
  dir,
}: {
  dir: string;
  url: string;
  fetchText: (url: string) => Promise<string>;
}): Promise<{ file: string } | { reason: string }> => {
  let code: string;
  try {
    code = await fetchText(url);
  } catch (error) {
    return { reason: reasonOf(error) };
  }
  const name = `${createHash("sha256").update(code).digest("hex").slice(0, 16)}.js`;
  const file = join(dir, name);
  await mkdir(dir, { recursive: true });
  await writeFile(file, code, "utf8");
  for (const other of await readdir(dir)) {
    if (other !== name && other.endsWith(".js"))
      await rm(join(dir, other), { force: true });
  }
  return { file };
};

/** 決めたバージョンの jsDelivr の `dist/index.js` を拡張機能の保存先に保存して読み込み、`renderForMount` を返却する */
export const loadDistRenderer = async ({
  version,
  storageDir,
  distBase,
  limit,
  log,
  fetchText = createFetchDist(limit),
}: {
  /** 読み込む mdmark のバージョン */
  version: string;
  /** 保存先のフォルダ（`ExtensionContext.globalStorageUri` の `fsPath`） */
  storageDir: string;
  /** 配布物の配信元（`ExtensionDeps.distBase`） */
  distBase: string;
  /** 取得の上限 */
  limit: TimeoutLimit;
  /** ログの出力先（`ExtensionDeps.log`） */
  log: Logger;
  /** 取得する関数。省くと `fetch` で取得する */
  fetchText?: (url: string) => Promise<string>;
}): Promise<DistRenderer> => {
  const url = distUrl({ base: distBase, version, file: "index.js" });
  const distDir = join(storageDir, "dist");
  const isRelease = RELEASE_VERSION.test(version);
  const save = isRelease ? saveRelease : saveLatest;
  const saved = await save({ dir: join(distDir, version), url, fetchText });
  if ("reason" in saved) return { kind: "unavailable", reason: saved.reason };
  if (!isRelease) await removeOldPrereleases({ distDir, version, log });
  const file = saved.file;
  // 拡張機能の本体は CJS のため、指定子を変数にして esbuild が `import()` を `require` に置き換えないようにする
  const specifier = pathToFileURL(file).href;
  const module: unknown = await import(specifier);
  const renderForMount = isRecord(module)
    ? module["renderForMount"]
    : undefined;
  if (!isRenderForMount(renderForMount)) return { kind: "unsupported" };
  return { kind: "ok", renderForMount };
};
