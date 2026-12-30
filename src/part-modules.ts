import type { CommentsPartModule } from "./comments/index.ts";
import type { ResolvedConfig } from "./config.ts";
import type { MapHooks } from "./map/index.ts";
import { type TimeoutLimit, withTimeout } from "./shared/timeout.logic.ts";
import type { ViewPartModule } from "./views/index.ts";

/** 部品のモジュールの名前 */
export type PartName = "view" | "comments" | "map";

/** `setPartModuleLoader` で読み込みを差し替えられる名前（部品の名前と `mermaid`） */
export type PartLoaderName = PartName | "mermaid";

/** map の部品のモジュール（`dist/map.js`）の構造 */
export type MapPartModule = {
  attachMap: (args: {
    root: HTMLElement;
    config: ResolvedConfig;
    hooks?: MapHooks;
  }) => () => void;
};

/** 部品の名前ごとのモジュールの構造 */
type PartModules = {
  view: ViewPartModule;
  comments: CommentsPartModule;
  map: MapPartModule;
};

/** 読み込んだモジュールとその URL */
export type LoadedPart<Name extends PartName> = {
  /** 読み込んだ URL */
  url: string;
  /** モジュール */
  module: PartModules[Name];
};

/** モジュールを読み込む関数 */
export type ImportModule = (url: string) => Promise<Record<string, unknown>>;

// 配布ファイル 1 つの大きさの上限を守るため、部品を `dist/index.js` と分け、文書に部品がある場合のみ読み込む
// 部品のエントリーポイントは `dist/index.js` を import せず、使用する関数をそれぞれにまとめる。部品の CSS は `src/index.css` に入れる
/** 部品の名前から、`dist/index.js` の隣に配置する配布ファイルの名前を参照する */
export const PART_MODULE_FILES: Readonly<Record<PartName, string>> = {
  view: "view.js",
  comments: "comments.js",
  map: "map.js",
};

/** `setPartModuleLoader` が受け付ける名前。`PART_MODULE_FILES` のキーと `mermaid` */
export const PART_LOADER_NAMES: readonly PartLoaderName[] = [
  "view",
  "comments",
  "map",
  "mermaid",
];

/** 部品のモジュールが export しているべき関数の名前 */
const PART_EXPORTS: Readonly<Record<PartName, readonly string[]>> = {
  view: ["drawView", "attachView"],
  comments: ["attachComments"],
  map: ["attachMap"],
};

/** `setPartModuleLoader` で、部品と mermaid のモジュールを返却する関数を入れる（書き出した HTML の起動の処理と利用側のページが呼ぶ）。無い部品の名前は `PART_MODULE_FILES` を `import.meta.url` から解決して読み込む。無い `mermaid` は mermaid.ts がまとめた mermaid か `mermaid.url` から読み込む */
export const partModuleLoaders = new Map<
  PartLoaderName,
  () => Promise<Record<string, unknown>>
>();

/** 部品の名前ごとの読み込みの Promise */
type PartCache = { [Name in PartName]?: Promise<LoadedPart<Name>> };

/** 部品の名前から読み込みの Promise を参照する。ページの中で 1 回だけ読み込む（失敗も記録し、再読み込みしない） */
const partModules: PartCache = {};

/** 読み込んだ部品のモジュールの記録を消す（テストが読み込みをやり直すときに呼ぶ） */
export const clearPartModules = (): void => {
  for (const name of Object.keys(PART_MODULE_FILES)) {
    Reflect.deleteProperty(partModules, name);
  }
};

/** 読み込んだモジュールが、部品の名前の export を全て関数で持つかを確認する関数を作る */
const isPartModuleOf =
  <Name extends PartName>(name: Name) =>
  (module: Record<string, unknown>): module is PartModules[Name] =>
    PART_EXPORTS[name].every(
      (exported) => typeof module[exported] === "function",
    );

/** `mermaid` の名前から、`loader` を呼んだ Promise を参照する。ページの中で 1 回だけ呼ぶ（失敗も記録し、呼び直さない）。`mount` ごとに記録する URL の mermaid と分けて持つ */
export const mermaidByLoader = new Map<
  "mermaid",
  Promise<Record<string, unknown>>
>();

/** 動的 `import()` でモジュールを読み込む */
const importByUrl: ImportModule = (url) => import(/* @vite-ignore */ url);

/** エラーに読み込んだ URL を `cause` として持たせる。持っていれば変えない */
const withUrl = ({ error, url }: { error: unknown; url: string }): Error => {
  if (error instanceof Error) {
    error.cause ??= url;
    return error;
  }
  return new Error(String(error), { cause: url });
};

/** 部品のモジュールを読み込み、export の構造を確認して返却する。`url` はエラーの `cause` と戻り値に持たせる */
const readPartModule = async <Name extends PartName>({
  name,
  url,
  limit,
  importModule,
}: {
  name: Name;
  url: string;
  limit: TimeoutLimit;
  importModule: ImportModule;
}): Promise<LoadedPart<Name>> => {
  let module: Record<string, unknown>;
  try {
    module = await withTimeout({ run: () => importModule(url), limit });
  } catch (error) {
    throw withUrl({ error, url });
  }
  if (!isPartModuleOf(name)(module)) {
    const exported = PART_EXPORTS[name].find(
      (key) => typeof module[key] !== "function",
    );
    throw new Error(
      `モジュールが ${String(exported)} を export していません: ${name}`,
      {
        cause: url,
      },
    );
  }
  return { url, module };
};

/** `baseUrl` の隣の配布ファイルを読み込む。URL を作れないときは同期で投げずに reject し、エラーの `cause` に配布ファイルの名前を持たせる */
const readSiblingPartModule = async <Name extends PartName>({
  name,
  limit,
  importModule,
  baseUrl,
}: {
  name: Name;
  limit: TimeoutLimit;
  importModule: ImportModule;
  baseUrl: string;
}): Promise<LoadedPart<Name>> => {
  let url: string;
  try {
    url = new URL(`./${PART_MODULE_FILES[name]}`, baseUrl).href;
  } catch (error) {
    throw withUrl({ error, url: PART_MODULE_FILES[name] });
  }
  return readPartModule({ name, url, limit, importModule });
};

/** 部品の配布ファイルをページの中で 1 回だけ読み込み、export の構造を確認して返却する。読み込めない・構造が合わない・隣の URL を作れないときは元のエラーで reject し、エラーの `cause` に URL（作れないときは配布ファイルの名前）を持たせる。`limit` までに読み込みが完了しなければ `TimeoutError` で reject し、その失敗も記録する */
export const loadPartModule = <Name extends PartName>({
  name,
  limit,
  importModule = importByUrl,
  baseUrl = import.meta.url,
}: {
  name: Name;
  /** 読み込みの上限。最初に読み込みを始めた側の値を使用する */
  limit: TimeoutLimit;
  importModule?: ImportModule;
  baseUrl?: string;
}): Promise<LoadedPart<Name>> => {
  const loaded: Promise<LoadedPart<Name>> | undefined = partModules[name];
  if (loaded !== undefined) {
    return loaded;
  }
  const loader = partModuleLoaders.get(name);
  const loading =
    loader === undefined
      ? readSiblingPartModule({ name, limit, importModule, baseUrl })
      : readPartModule({
          name,
          url: PART_MODULE_FILES[name],
          limit,
          importModule: loader,
        });
  const cache: PartCache = { [name]: loading };
  Object.assign(partModules, cache);
  return loading;
};

/** `setPartModuleLoader` で `mermaid` に指定した関数をページの中で 1 回だけ呼び、その Promise を返却する。指定が無ければ `undefined` を返却する。関数が拒否するか同期で投げたときは元のエラー、`limit` までに解決しなければ `TimeoutError` で reject する。構造の確認は呼ぶ側（mermaid.ts）がする */
export const loadMermaidByLoader = (
  limit: TimeoutLimit,
): Promise<Record<string, unknown>> | undefined => {
  const loaded = mermaidByLoader.get("mermaid");
  if (loaded !== undefined) {
    return loaded;
  }
  const loader = partModuleLoaders.get("mermaid");
  if (loader === undefined) {
    return undefined;
  }
  const loading = withTimeout({ run: loader, limit });
  mermaidByLoader.set("mermaid", loading);
  return loading;
};

/** 読み込みの失敗のエラーが `cause` に持つ URL。持っていなければ空 */
const failedUrlOf = (error: unknown): string =>
  error instanceof Error && typeof error.cause === "string" ? error.cause : "";

/** 読み込めなかった部品の名前・URL・元のエラーを `console.error` に出す */
export const reportPartFailure = ({
  name,
  error,
}: {
  name: PartName;
  error: unknown;
}): void => {
  console.error(
    "[mdmark] 部品のモジュールを読み込めません",
    name,
    failedUrlOf(error),
    error,
  );
};

/** `reportPartFailureOnce` が出した、部品の名前と URL の組 */
const reportedFailures = new Set<string>();

/** 同じ部品と URL の読み込みの失敗を、ページの中で 1 回だけ `console.error` に出す */
export const reportPartFailureOnce = (failure: {
  name: PartName;
  error: unknown;
}): void => {
  const key = `${failure.name}:${failedUrlOf(failure.error)}`;
  if (!reportedFailures.has(key)) {
    reportedFailures.add(key);
    reportPartFailure(failure);
  }
};

/** 部品か mermaid のモジュールの読み込みを、モジュールを返却する関数に差し替える。`dist/index.js` の公開関数で、書き出した HTML の起動の処理も呼ぶ。名前か関数が誤っていると `TypeError` を投げ、差し替えを変えない */
export const setPartModuleLoader = ({
  name,
  loader,
}: {
  name: PartLoaderName;
  loader: () => Promise<Record<string, unknown>>;
}): void => {
  if (!PART_LOADER_NAMES.includes(name)) {
    throw new TypeError(
      `name は ${PART_LOADER_NAMES.join("・")} のどれかを指定してください: ${name}`,
    );
  }
  if (typeof loader !== "function") {
    throw new TypeError("loader はモジュールを返却する関数を指定してください");
  }
  partModuleLoaders.set(name, loader);
};
