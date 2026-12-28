import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import {
  basename,
  dirname,
  extname,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { build } from "esbuild";
import { bundleModule, createFetchText } from "../bundle-module.ts";
import {
  COLOR_THEMES,
  DEFAULT_COLOR_THEME,
  type MdmarkConfig,
  resolveConfig,
} from "../config.ts";
import type { MdmarkAlias } from "../knowledge/aliases.ts";
import { type MdmarkIndex, normalizeIndex } from "../knowledge/index-shape.ts";
import { normalizePath } from "../knowledge/paths.ts";
import {
  collectReferences,
  type MdmarkReferences,
  readFrontmatterMetadata,
} from "../knowledge/references.ts";
import { type MdmarkRendered, renderForMount } from "../mount.ts";
import { usedLibraryMarks } from "../render/used.ts";
import type { MdmarkIconNode } from "../shared/icon-node.logic.ts";
import { configLimit } from "../shared/timeout.logic.ts";
import { loadAliases } from "./aliases.ts";
import { copyMedia } from "./assets.ts";
import { type LoadedConfig, requireConfig } from "./config.ts";
import {
  documentTitle,
  readFrontmatterValues,
  readIndexWithDocuments,
} from "./documents.ts";
import {
  bundleViewer,
  cacheFetchText,
  compileHtmlScripts,
  createViewerEntry,
  type FetchText,
  hasDynamicImport,
  inlineImages,
  usedParts,
  usedSyntaxLanguages,
  usesMap,
  usesMermaid,
  type ViewerEmbeds,
} from "./embed.ts";
import { CliError, type CliIo } from "./errors.ts";
import { registerConfigExtensions } from "./export-markdown.ts";
import { assembleHtml, type ExportPayload } from "./html.ts";
import { collectIconNodes } from "./icons.ts";
import { collectIncludes, includeProblemMessage } from "./includes.ts";
import { formatCheckIssue } from "./issues.ts";
import { hideNames } from "./traces.ts";

/** 索引に追加する、用語集の文書の `id` の頭 */
const GLOSSARY_ID_PREFIX = "mdmark-glossary-";

/** OS の区切りを `/` にそろえる */
const toPosix = (path: string): string => {
  return path.split(sep).join("/");
};

/** 失敗の理由を 1 行の文字にする */
const reasonOf = (error: unknown): string => {
  return (
    (error instanceof Error ? error.message : String(error)).split("\n")[0] ??
    ""
  );
};

/** 画像を埋めた文書、まとめた外部ライブラリと拡張、読み込んだ利用側の CSS を持つ書き出しの中身を用意するための入力 */
type EmbedOptions = {
  /** 読み込んだ設定 */
  loaded: LoadedConfig;
  /** 埋める文書のパス（設定ファイルのフォルダからの相対パス）と絶対パス */
  docs: Array<{ path: string; file: string }>;
  /** `export` は `document`、`build` は `bundle` */
  kind: "document" | "bundle";
  /** 最初に開く文書のパス */
  entry: string;
  /** 出力の HTML の絶対パス（動画と音声のコピー先を決める） */
  out: string;
  /** URL を読み込む関数（`bundleViewer` と共有する `cacheFetchText` の関数） */
  fetchText: FetchText;
  /** 埋め込みの Markdown の mdmark の名前とマーカーでないコメントを隠すか */
  hideTraces?: boolean | undefined;
};

/** URL の先頭 */
const URL_PATTERN = /^https?:\/\//;

/** まとめる読み込み先: URL はそのまま、パスは設定ファイルのあるフォルダを基準にした絶対パス */
const moduleSource = ({
  path,
  baseDir,
}: {
  path: string;
  baseDir: string;
}): string => {
  return URL_PATTERN.test(path) ? path : resolve(baseDir, path);
};

/** `build.glossary` の文書を、参照の表に指定する文書に追加する（索引に無い文書は、索引の文書として追加する） */
const addGlossaryDocs = ({
  options,
  target,
}: {
  options: EmbedOptions & { markdowns: Map<string, string> };
  target: {
    referenceDocs: MdmarkIndex["docs"];
    documents: Record<string, string>;
    indexPathOf: (path: string) => string;
  };
}): void => {
  const { loaded, kind, markdowns } = options;
  const { referenceDocs, documents, indexPathOf } = target;
  const glossaryPaths =
    kind === "bundle" ? (loaded.config.build?.glossary ?? []) : [];
  const prefix = options.hideTraces
    ? hideNames(GLOSSARY_ID_PREFIX)
    : GLOSSARY_ID_PREFIX;
  glossaryPaths.forEach((...[glossaryPath, position]) => {
    const path = normalizePath(glossaryPath);
    const markdown = markdowns.get(path);
    if (markdown === undefined) {
      return;
    }
    const key = indexPathOf(path);
    documents[key] = markdown;
    if (!referenceDocs.some((doc) => normalizePath(doc.path) === key)) {
      referenceDocs.push({
        id: `${prefix}${String(position)}`,
        path: key,
        title: documentTitle({ path, markdown }),
      });
    }
  });
};

/** 参照の表を作る。索引の文書が無いときは `undefined` */
const referencesOf = ({
  index,
  documents,
  loaded,
  withFrontmatter,
}: {
  index: MdmarkIndex;
  documents: Record<string, string>;
  loaded: LoadedConfig;
  withFrontmatter: boolean;
}): MdmarkReferences | undefined => {
  if (index.docs.length === 0) {
    return undefined;
  }
  return collectReferences({
    index,
    documents,
    config: { features: loaded.config.features ?? {} },
    ...(withFrontmatter && { frontmatter: readFrontmatterValues(documents) }),
  });
};

/** 索引と参照の表を用意する: 索引があれば読み込み、`bundle` では `build.glossary` の文書を追加して参照の表を作る */
const prepareReferences = async ({
  loaded,
  docs,
  kind,
  entry,
  out,
  fetchText,
  hideTraces,
  markdowns,
}: EmbedOptions & { markdowns: Map<string, string> }): Promise<{
  index: MdmarkIndex | undefined;
  references: MdmarkReferences | undefined;
  docIdOf: (path: string) => string | undefined;
  titleOf: (path: string) => string | undefined;
}> => {
  const info = await readIndexWithDocuments(loaded);
  const index = info ? normalizeIndex(info.raw).index : undefined;
  // 索引の文書のパスは、索引のファイルのあるフォルダからの相対パス
  const baseDir = info ? info.indexDir : loaded.dir;
  const indexPathOf = (path: string): string =>
    toPosix(relative(baseDir, join(loaded.dir, path)));

  // 参照の表に指定する索引と文書: 索引が無くても `build.glossary` の用語集の表を全ての文書で有効にするため、追加する
  const referenceDocs = [...(index?.docs ?? [])];
  const documents: Record<string, string> = { ...info?.documents };
  addGlossaryDocs({
    options: {
      loaded,
      docs,
      kind,
      entry,
      out,
      fetchText,
      hideTraces,
      markdowns,
    },
    target: { referenceDocs, documents, indexPathOf },
  });
  const references = referencesOf({
    index: { schema: 2, docs: referenceDocs, terms: index?.terms ?? [] },
    documents,
    loaded,
    // フロントマターは索引があるときだけ解析して補う
    withFrontmatter: info !== undefined,
  });
  // 文書の `id`・タイトルは、フロントマターで補った参照の表の文書から引く
  const byPath = (path: string) =>
    (references?.docs ?? index?.docs)?.find(
      (doc) => normalizePath(doc.path) === indexPathOf(path),
    );
  return {
    index,
    references,
    docIdOf: (path) => byPath(path)?.id,
    titleOf: (path) => byPath(path)?.title,
  };
};

/** 色分けのライブラリの本体と、文書が使用する言語のモジュールを `syntax.url` からまとめられるか確認し、読み込み先を返却する。使用する言語が無い、または本体をまとめられないときは `undefined`（まとめられなければ警告に追加する）。言語のモジュールだけまとめられなければ、その言語を入れずに警告に追加する */
const bundleSyntax = async ({
  languages,
  url,
  loaded,
  warnings,
  fetchText,
}: {
  languages: string[];
  url: string;
  loaded: LoadedConfig;
  warnings: string[];
  fetchText: FetchText;
}): Promise<ViewerEmbeds["syntax"]> => {
  if (languages.length === 0) {
    return undefined;
  }
  const folder = url.endsWith("/") ? url : `${url}/`;
  const bundle = async (path: string): Promise<string | undefined> => {
    const result = await bundleModule({
      entry: `${folder}${path}`,
      baseDir: loaded.dir,
      deps: {
        fetchText,
        build,
      },
    });
    if ("code" in result) {
      return moduleSource({ path: `${folder}${path}`, baseDir: loaded.dir });
    }
    warnings.push(
      `${basename(loaded.path)}: 色分けのライブラリ \`${folder}${path}\` をまとめられません（${result.error}）。\`syntax.url\` を修正してください。`,
    );
    return undefined;
  };
  const core = await bundle("core.min.js");
  if (core === undefined) {
    return undefined;
  }
  const bundled: Record<string, string> = {};
  for (const language of languages) {
    const source = await bundle(`languages/${language}.min.js`);
    if (source !== undefined) {
      bundled[language] = source;
    }
  }
  return { core, languages: bundled };
};

/** 設定の `assets.root` を設定ファイルのフォルダから解決する。フォルダが無ければ警告にして `undefined` を返却する */
const resolveAssetsRoot = async ({
  loaded,
  warnings,
}: {
  loaded: LoadedConfig;
  warnings: string[];
}): Promise<string | undefined> => {
  const root = loaded.config.assets?.root;
  if (root === undefined) {
    return undefined;
  }
  const dir = resolve(loaded.dir, root);
  try {
    if ((await stat(dir)).isDirectory()) {
      return dir;
    }
  } catch {
    // 無いときは警告にする
  }
  warnings.push(
    `${basename(loaded.path)}: \`assets.root\` のフォルダ \`${root}\` がありません。文書のフォルダだけで探します。`,
  );
  return undefined;
};

/** 文書を読み込み、動画と音声をコピーしてから画像を埋める（`bundle` は同じ画像を 1 回だけ埋める） */
const readDocuments = async ({
  loaded,
  docs,
  kind,
  out,
  assetsRoot,
  warnings,
}: EmbedOptions & {
  assetsRoot: string | undefined;
  warnings: string[];
}): Promise<{
  originals: Map<string, string>;
  inlined: Map<string, string>;
  assets: Map<string, { key: string; url: string }> | undefined;
}> => {
  const originals = new Map<string, string>();
  const inlined = new Map<string, string>();
  const copied = new Map<string, string>();
  const assets =
    kind === "bundle"
      ? new Map<string, { key: string; url: string }>()
      : undefined;
  for (const doc of docs) {
    const original = await readFile(doc.file, "utf8");
    const media = await copyMedia({
      markdown: original,
      docFile: doc.file,
      assetsRoot,
      baseDir: loaded.dir,
      out,
      copied,
    });
    const result = await inlineImages({
      markdown: media.markdown,
      docFile: doc.file,
      options: {
        assetsRoot,
        ...(assets ? { assets } : {}),
      },
    });
    originals.set(doc.path, original);
    inlined.set(doc.path, result.markdown);
    warnings.push(
      ...[...media.warnings, ...result.warnings].map(
        (text) => `${doc.path}: ${text}`,
      ),
    );
  }
  return { originals, inlined, assets };
};

/** 文書の include のマーカーの取り込み先を読み込む（設定ファイルのフォルダの中だけ。同じファイルの本文は 1 回だけ埋める） */
const readIncludes = async ({
  loaded,
  docs,
  originals,
  warnings,
}: {
  loaded: LoadedConfig;
  docs: EmbedOptions["docs"];
  originals: Map<string, string>;
  warnings: string[];
}): Promise<{
  includeTexts: Record<string, string>;
  includeKeys: Map<string, Record<string, string>>;
}> => {
  const includeTexts: Record<string, string> = {};
  const includeKeys = new Map<string, Record<string, string>>();
  /** 文書のフォルダからのパスを、設定ファイルのフォルダからのパスにする */
  const fromConfig = ({
    docFile,
    path,
  }: {
    docFile: string;
    path: string;
  }): string => toPosix(relative(loaded.dir, resolve(dirname(docFile), path)));
  for (const doc of docs) {
    const result = await collectIncludes({
      docPath: doc.file,
      markdown: originals.get(doc.path) ?? "",
      root: loaded.dir,
    });
    const keys: Record<string, string> = {};
    for (const [key, text] of Object.entries(result.includes)) {
      const path = fromConfig({ docFile: doc.file, path: key });
      keys[key] = path;
      includeTexts[path] = text;
    }
    includeKeys.set(doc.path, keys);
    for (const problem of result.problems) {
      const file =
        problem.file === ""
          ? doc.path
          : fromConfig({ docFile: doc.file, path: problem.file });
      warnings.push(
        `${file}:${String(problem.line)}: ${includeProblemMessage(problem)}`,
      );
    }
  }
  return { includeTexts, includeKeys };
};

/** 文書にマーカーのある外部ライブラリを、URL ごとに 1 回だけまとめてみて、まとめられたマーカーの読み込み先を返却する */
const bundleLibraries = async ({
  loaded,
  urls,
  markdowns,
  fetchText,
  warnings,
}: {
  loaded: LoadedConfig;
  urls: Record<string, string>;
  markdowns: string[];
  fetchText: FetchText;
  warnings: string[];
}): Promise<Record<string, string>> => {
  const configName = basename(loaded.path);
  const bundled = new Map<string, ReturnType<typeof bundleModule>>();
  const modules: Record<string, string> = {};
  for (const mark of usedLibraryMarks({ markdowns, libraries: urls })) {
    const url = urls[mark] ?? "";
    let pending = bundled.get(url);
    if (!pending) {
      pending = bundleModule({
        entry: url,
        baseDir: loaded.dir,
        deps: { fetchText, build },
      });
      bundled.set(url, pending);
    }
    const result = await pending;
    if (!("code" in result)) {
      warnings.push(
        `${configName}: 外部ライブラリ \`${mark}\` をまとめられません（${result.error}）。URL かパスを修正してください。`,
      );
      continue;
    }
    modules[mark] = moduleSource({ path: url, baseDir: loaded.dir });
    if (hasDynamicImport(result.code)) {
      warnings.push(
        dynamicImportWarning({
          configName,
          what: `外部ライブラリ \`${mark}\``,
        }),
      );
    }
  }
  return modules;
};

/** 設定の拡張を 1 つずつまとめてみて、まとめられた拡張の読み込み先を返却する */
const bundleExtensions = async ({
  loaded,
  fetchText,
  warnings,
}: {
  loaded: LoadedConfig;
  fetchText: FetchText;
  warnings: string[];
}): Promise<string[]> => {
  const configName = basename(loaded.path);
  const extensions: string[] = [];
  for (const path of loaded.config.extensions ?? []) {
    const result = await bundleModule({
      entry: path,
      baseDir: loaded.dir,
      deps: { fetchText, build },
    });
    if (!("code" in result)) {
      warnings.push(
        `${configName}: 拡張 \`${path}\` をまとめられません（${result.error}）。パスを修正してください。`,
      );
      continue;
    }
    extensions.push(moduleSource({ path, baseDir: loaded.dir }));
    if (hasDynamicImport(result.code)) {
      warnings.push(
        dynamicImportWarning({ configName, what: `拡張 \`${path}\`` }),
      );
    }
  }
  return extensions;
};

/** 利用側の CSS を読み込む（設定に無ければ `undefined`。読み込めなければ警告にして `undefined`） */
const readThemeCss = async ({
  loaded,
  warnings,
}: {
  loaded: LoadedConfig;
  warnings: string[];
}): Promise<string | undefined> => {
  const theme = loaded.config.theme;
  if (theme === undefined) {
    return undefined;
  }
  try {
    return await readFile(resolve(loaded.dir, theme), "utf8");
  } catch (error) {
    warnings.push(
      `${basename(loaded.path)}: 利用側の CSS \`${theme}\` を読み込めません（${reasonOf(error)}）。パスを修正してください。`,
    );
    return undefined;
  }
};

/** 文書に mermaid のコードブロックがあれば、mermaid をまとめてみて読み込み先を返却する（まとめられなければ警告にして `undefined`） */
const bundleMermaid = async ({
  loaded,
  used,
  fetchText,
  warnings,
}: {
  loaded: LoadedConfig;
  used: boolean;
  fetchText: FetchText;
  warnings: string[];
}): Promise<string | undefined> => {
  if (!used) {
    return undefined;
  }
  const { url } = resolveConfig({ config: loaded.config }).mermaid;
  const result = await bundleModule({
    entry: url,
    baseDir: loaded.dir,
    deps: { fetchText, build },
  });
  if ("code" in result) {
    return moduleSource({ path: url, baseDir: loaded.dir });
  }
  warnings.push(
    `${basename(loaded.path)}: mermaid \`${url}\` をまとめられません（${result.error}）。\`mermaid.url\` を修正してください。`,
  );
  return undefined;
};

/** 知らないテーマの名前の警告。知らない名前は埋める設定にもコピーし、開いたときに `mount` が既定のテーマで描く */
const colorThemeWarnings = (loaded: LoadedConfig): string[] => {
  const colorTheme = loaded.config.colorTheme;
  return colorTheme === undefined || COLOR_THEMES.some((t) => t === colorTheme)
    ? []
    : [
        `${basename(loaded.path)}: 不明なテーマ名 ${colorTheme} です。既定の ${DEFAULT_COLOR_THEME} で描画します。`,
      ];
};

/** 埋める設定。mermaid の url は除いて写し（開いたときに外へ要求しない）、外部ライブラリの値はマーカーの名前にする（埋めたモジュールは開いたときにまとめたモジュールを指定するため、埋められなかったマーカーが外へ要求しない） */
const payloadConfig = ({
  config,
  libraryNames,
}: {
  config: LoadedConfig["config"];
  libraryNames: string[];
}): ExportPayload["config"] => {
  const { url: _mermaidUrl, ...mermaid } = config.mermaid ?? {};
  const picked = {
    features: config.features,
    tooltips: config.tooltips,
    "side-toc": config["side-toc"],
    table: config.table,
    colorTheme: config.colorTheme,
    colorScheme: config.colorScheme,
    labels: config.labels,
    map: config.map,
    mermaid: Object.keys(mermaid).length > 0 ? mermaid : undefined,
  };
  return {
    ...Object.fromEntries(
      Object.entries(picked).filter(([, value]) => value !== undefined),
    ),
    libraries: Object.fromEntries(libraryNames.map((name) => [name, name])),
  } satisfies ExportPayload["config"];
};

/** 値を持つときだけ、キーと値の組（空のオブジェクトは持たないものとする） */
const whenFilled = <K extends string, V extends object>({
  key,
  value,
}: {
  key: K;
  value: V | undefined;
}): Partial<Record<K, V>> => {
  const entry: Partial<Record<K, V>> = {};
  if (value !== undefined && Object.keys(value).length > 0) {
    entry[key] = value;
  }
  return entry;
};

/** `bundle` で 1 回だけ埋めた画像を指す `src` の頭 */
const ASSET_PREFIX = "mdmark-asset:";

/** 画像・動画・音声を置き換えた文書の Markdown を、開いたときに `mount` に指定する値と同じ値で公開関数 `renderForMount` にかけ、書き出しの中身の文書 1 つの描いた結果と純粋な Markdown を作る */
export const renderPayloadDoc = async ({
  markdown,
  config,
  index,
  docId,
  references,
  aliases,
  includes,
  icons,
  path,
}: {
  /** 画像・動画・音声を置き換えた文書の Markdown */
  markdown: string;
  /** 利用側の設定 */
  config: MdmarkConfig;
  /** 索引 */
  index?: MdmarkIndex | undefined;
  /** 文書の索引の `id` */
  docId?: string | undefined;
  /** 参照の表 */
  references?: MdmarkReferences | undefined;
  /** エイリアス */
  aliases?: MdmarkAlias[] | undefined;
  /** 取り込む文書の表。キーは文書のフォルダからのパス */
  includes?: Record<string, string> | undefined;
  /** まとめていない名前のアイコンの形状の表 */
  icons?: Record<string, MdmarkIconNode> | undefined;
  /** 文書の、設定ファイルのフォルダからの相対パス */
  path: string;
}): Promise<{ rendered: MdmarkRendered; pureMarkdown: string }> => {
  return renderForMount({
    markdown,
    config,
    index,
    docId,
    references,
    aliases,
    includes,
    icons,
    path,
  });
};

/** `bundle` の画像のキーを `data:` URL に戻した Markdown（`assets` が無ければそのまま） */
const withAssetUrls = ({
  markdown,
  assets,
}: {
  markdown: string;
  assets: Map<string, { key: string; url: string }> | undefined;
}): string => {
  let restored = markdown;
  for (const asset of assets?.values() ?? []) {
    restored = restored.replaceAll(`${ASSET_PREFIX}${asset.key}`, asset.url);
  }
  return restored;
};

/** 描いた HTML の `data:` URL を、`bundle` の画像のキーに戻す（同じ画像を 1 回だけ埋めるため） */
const withAssetKeys = ({
  html,
  assets,
}: {
  html: string;
  assets: Map<string, { key: string; url: string }> | undefined;
}): string => {
  let keyed = html;
  for (const asset of assets?.values() ?? []) {
    keyed = keyed.replaceAll(asset.url, `${ASSET_PREFIX}${asset.key}`);
  }
  return keyed;
};

/** 文書の画像を埋め、マーカーのある外部ライブラリと設定の拡張と色分けのモジュールがまとめられることを確認して読み込み先を集め、`theme` を読み込み、索引があれば参照の表を作って、書き出しの中身と警告を返却する */
export const prepareEmbeds = async ({
  loaded,
  docs,
  kind,
  entry,
  fetchText,
  out,
  hideTraces,
}: EmbedOptions): Promise<{
  payload: ExportPayload;
  embeds: ViewerEmbeds;
  themeCss?: string | undefined;
  warnings: string[];
}> => {
  const warnings: string[] = [];
  const assetsRoot = await resolveAssetsRoot({ loaded, warnings });
  const { originals, inlined, assets } = await readDocuments({
    loaded,
    docs,
    kind,
    entry,
    fetchText,
    out,
    hideTraces,
    assetsRoot,
    warnings,
  });
  const markdowns = [...originals.values()];
  const { includeTexts, includeKeys } = await readIncludes({
    loaded,
    docs,
    originals,
    warnings,
  });
  // 文書と取り込む文書のまとめていない名前のアイコンの形状を、依存の lucide から取り出す
  const iconResult = collectIconNodes({
    markdowns: [...markdowns, ...Object.values(includeTexts)],
    mapKinds: loaded.config.map?.kinds,
  });
  for (const name of iconResult.missing) {
    warnings.push(
      `\`icon:${name}\` の \`${name}\` は Lucide に無いアイコンの名前です。https://lucide.dev/icons/ で名前を確認してください。`,
    );
  }
  const resolved = resolveConfig({ config: loaded.config });
  const libraries = Object.fromEntries(
    Object.entries(resolved.libraries).map(([name, library]) => [
      name,
      library.url,
    ]),
  );
  const modules = await bundleLibraries({
    loaded,
    urls: libraries,
    markdowns,
    fetchText,
    warnings,
  });
  const extensions = await bundleExtensions({ loaded, fetchText, warnings });
  const themeCss = await readThemeCss({ loaded, warnings });

  /** 文書のフォルダからのパスをキーにした、文書の取り込む文書の表 */
  const includesOf = (path: string): Record<string, string> =>
    Object.fromEntries(
      Object.entries(includeKeys.get(path) ?? {}).map(([key, file]) => [
        key,
        includeTexts[file] ?? "",
      ]),
    );
  const used = {
    markdowns,
    includes: docs.map((doc) => includesOf(doc.path)),
    config: loaded.config,
  };
  // 文書に色分けの対象があれば、色分けの本体と使用する言語のモジュールをまとめてみる
  const syntax = await bundleSyntax({
    languages: usedSyntaxLanguages(used),
    url: resolved.syntax.url,
    loaded,
    warnings,
    fetchText,
  });
  const mermaid = await bundleMermaid({
    loaded,
    used: usesMermaid(used),
    fetchText,
    warnings,
  });

  // 設定の `aliases` の YAML を読み込み、使用できない行・レコードを警告にする
  const aliasResult = await loadAliases(loaded);
  warnings.push(...aliasResult.issues.map(formatCheckIssue));

  warnings.push(...colorThemeWarnings(loaded));

  const refs = await prepareReferences({
    loaded,
    docs,
    kind,
    entry,
    fetchText,
    out,
    hideTraces,
    markdowns: originals,
  });
  // 拡張のマーカーをマーカーの場所として描くため、設定の拡張を Node で登録してから描く（読み込めない拡張の警告は bundleExtensions が出す）
  await registerConfigExtensions(loaded);
  const payloadDocs: ExportPayload["docs"] = [];
  for (const doc of docs) {
    const markdown = inlined.get(doc.path) ?? "";
    const docId = refs.docIdOf(doc.path);
    const { rendered, pureMarkdown } = await renderPayloadDoc({
      markdown: withAssetUrls({ markdown, assets }),
      config: loaded.config,
      index: refs.index,
      docId,
      references: refs.references,
      aliases: aliasResult.aliases,
      includes: includesOf(doc.path),
      icons: iconResult.icons,
      path: doc.path,
    });
    payloadDocs.push({
      path: doc.path,
      title: documentTitle({
        path: doc.path,
        markdown,
        indexTitle: refs.titleOf(doc.path),
        frontmatterTitle: readFrontmatterMetadata(
          readFrontmatterValues({ [doc.path]: markdown })[doc.path],
        ).title,
      }),
      rendered: {
        ...rendered,
        html: withAssetKeys({ html: rendered.html, assets }),
      },
      pureMarkdown: withAssetKeys({ html: pureMarkdown, assets }),
      docId,
    });
  }
  const payload: ExportPayload = {
    kind,
    config: payloadConfig({
      config: loaded.config,
      libraryNames: Object.keys(libraries),
    }),
    index: refs.index,
    references: refs.references,
    docs: payloadDocs,
    ...whenFilled({ key: "icons", value: iconResult.icons }),
    entry,
    ...(aliasResult.aliases ? { aliases: aliasResult.aliases } : {}),
    ...(assets
      ? {
          assets: Object.fromEntries(
            [...assets.values()].map((asset) => [asset.key, asset.url]),
          ),
        }
      : {}),
  };
  // `html-scripts` がオンの文書の範囲の `ts`・`js` を、開いたときに変換のライブラリを読み込まずに動かせるよう変えておく
  const compiled = await compileHtmlScripts({
    documents: [...originals.entries()].map(([path, markdown]) => ({
      path,
      markdown,
    })),
    config: loaded.config,
  });
  warnings.push(...compiled.warnings);
  const embeds: ViewerEmbeds = {
    libraries: modules,
    extensions,
    ...(syntax ? { syntax } : {}),
    ...(mermaid ? { mermaid } : {}),
    view: usedParts({ markdowns }),
    map: usesMap({ markdowns, config: loaded.config }),
    ...(compiled.scripts.length > 0 ? { htmlScripts: compiled.scripts } : {}),
  };
  return { payload, embeds, themeCss, warnings };
};

/** まとめた後も動的 `import()` が残る外部ライブラリ・拡張の警告 */
const dynamicImportWarning = ({
  configName,
  what,
}: {
  configName: string;
  what: string;
}): string => {
  return `${configName}: ${what} はまとめた後も動的 import() が残り、blob: と動的 import を許さない環境では読み込めません。読み込む先をリテラルの文字列にしてください。`;
};

/** 配布物の CSS を読み込み、起動の処理（`dist/viewer.js`）・ビューの部品のモジュール（`dist/view.js`）があることを確認して絶対パスを返却する。`bundle` では画面の規則（`viewer.css`）を CSS の後ろに追加する */
export const readDistAssets = async ({
  distDir,
  kind,
}: {
  /** `dist/` の場所 */
  distDir: string;
  /** 書き出しの種類 */
  kind: "document" | "bundle";
}): Promise<{ distCss: string; viewer: string; view: string; map: string }> => {
  let distCss: string;
  const viewer = resolve(distDir, "viewer.js");
  const view = resolve(distDir, "view.js");
  const map = resolve(distDir, "map.js");
  try {
    distCss = await readFile(join(distDir, "index.css"), "utf8");
    await stat(viewer);
    await stat(view);
  } catch (error) {
    throw new CliError(
      `配布物を読み込めません（${reasonOf(error)}）。mdmark をもう一度入れてください。`,
    );
  }
  if (kind === "bundle") {
    try {
      distCss += `\n${await readFile(join(distDir, "viewer.css"), "utf8")}`;
    } catch (error) {
      if (
        !(error instanceof Error && "code" in error && error.code === "ENOENT")
      ) {
        throw error;
      }
    }
  }
  return { distCss, viewer, view, map };
};

/** HTML を書き込む。親のフォルダが無ければ作り、書き込めなければ書き込めなかったパスを示す誤りを投げる */
export const writeHtml = async ({
  file,
  display,
  html,
}: {
  /** 記載する先の絶対パス */
  file: string;
  /** 利用者に見せる記載する先のパス */
  display: string;
  /** HTML */
  html: string;
}): Promise<void> => {
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, html);
  } catch (error) {
    throw new CliError(
      `書き込めない: ${display} に書き込めません（${reasonOf(error)}）。出力先のフォルダを確認してください。`,
    );
  }
};

/** 文書 1 つを `kind: document` の中身にして HTML を書き込み、書き込んだ絶対パス・利用者に見せるパス・警告を返却する。標準出力・標準エラーには書き込まない */
export const exportDocument = async ({
  cwd,
  config,
  file,
  out,
  keepTraces,
  distDir,
}: {
  /** 今のフォルダ */
  cwd: string;
  /** 書き出す Markdown のパス */
  file: string;
  /** 書き出す HTML のパス */
  out?: string | undefined;
  /** 使用する設定ファイルのパス */
  config?: string | undefined;
  /** `dist/` の場所 */
  distDir: string;
  /** 開発のときに mdmark の名前・HTML のコメント・バージョンを残すか */
  keepTraces?: boolean | undefined;
}): Promise<{ out: string; display: string; warnings: string[] }> => {
  const loaded = await requireConfig({ cwd, explicit: config });
  const docFile = resolve(cwd, file);
  try {
    await readFile(docFile);
  } catch {
    throw new CliError(
      `文書が無い: ${file} が見つかりません。文書のパスを修正してください。`,
    );
  }
  const path = normalizePath(toPosix(relative(loaded.dir, docFile)));
  const outFile = out
    ? resolve(cwd, out)
    : join(dirname(docFile), `${basename(docFile, extname(docFile))}.html`);
  const display = out ?? toPosix(relative(cwd, outFile));
  const fetchText = cacheFetchText(
    createFetchText(configLimit({ config: loaded.config, name: "moduleSec" })),
  );
  const hide = keepTraces !== true;
  const { payload, embeds, themeCss, warnings } = await prepareEmbeds({
    loaded,
    docs: [{ path, file: docFile }],
    kind: "document",
    entry: path,
    out: outFile,
    fetchText,
    hideTraces: hide,
  });
  const { distCss, viewer, view, map } = await readDistAssets({
    distDir,
    kind: "document",
  });
  const script = await bundleViewer({
    entry: createViewerEntry({ viewer, view, map, embeds, hideTraces: hide }),
    baseDir: loaded.dir,
    fetchText,
    ...(hide
      ? {
          hideTraces: {
            keys: (embeds.htmlScripts ?? []).map(({ source }) => source),
          },
        }
      : {}),
  });
  await writeHtml({
    file: outFile,
    display,
    html: assembleHtml({
      payload,
      distCss,
      themeCss,
      script,
      hideTraces: hide,
    }),
  });
  return { out: outFile, display, warnings };
};

/** 文書 1 つを HTML に書き出し、警告と `書き出した: {出力}` を出す */
export const runExport = async ({
  options,
  io,
}: {
  options: {
    /** 書き出す Markdown のパス */
    file: string;
    /** 書き出す HTML のパス */
    out?: string | undefined;
    /** 使用する設定ファイルのパス */
    config?: string | undefined;
    /** `dist/` の場所 */
    distDir: string;
    /** 開発のときに mdmark の名前・HTML のコメント・バージョンを残すか */
    keepTraces?: boolean | undefined;
  };
  io: CliIo;
}): Promise<0> => {
  const { display, warnings } = await exportDocument({
    cwd: io.cwd,
    ...options,
  });
  for (const warning of warnings) {
    io.stderr(`警告: ${warning}`);
  }
  io.stdout(`書き出した: ${display}`);
  return 0;
};
