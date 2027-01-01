import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  env,
  ProgressLocation,
  type TextDocument,
  Uri,
  window,
  workspace,
} from "vscode";
import { readFrontmatterValues } from "../../../src/cli/documents.ts";
import { formatCheckIssue } from "../../../src/cli/issues.ts";
import { VERSION_PATTERN } from "../../../src/cli/versions.ts";
import type { MdmarkAlias } from "../../../src/knowledge/aliases.ts";
import { readFrontmatterMetadata } from "../../../src/knowledge/references.ts";
import {
  configLimit,
  type TimeoutLimit,
} from "../../../src/shared/timeout.logic.ts";
import type { PreviewConfig } from "../config.ts";
import { applyColorTheme, isFile, loadConfig } from "../config.ts";
import { type ExtensionDeps, LAST_VERSION_KEY } from "../deps.ts";
import { bundleExtensions } from "../extensions-bundle.ts";
import { startSlowProgress } from "../loading.ts";
import { distUrl } from "../preview/html.ts";
import { readIncludes } from "../preview/includes.ts";
import {
  type PreviewSettings,
  readSettings,
  responseLimit,
} from "../settings.ts";
import { decideVersion, fetchDistTags, registryLimit } from "../version.ts";
import { baseDirOf } from "../workspace.ts";
import { loadDistRenderer } from "./dist.ts";
import { embedLocalLibraries, embedLocalSyntax } from "./embed.ts";
import { buildExportHtml, printWaitSec, resolveExportPath } from "./html.ts";
import { writeFileAtomically } from "./write.ts";

/** 書き出す HTML の文書のキー。Markdown を含むワークスペースのフォルダからの相対パスを `/` 区切りにした値で、ワークスペースの外ならファイル名 */
const exportDocumentKey = (markdownPath: string): string => {
  const folder = workspace.getWorkspaceFolder(Uri.file(markdownPath));
  return folder === undefined
    ? basename(markdownPath)
    : relative(folder.uri.fsPath, markdownPath).split(sep).join("/");
};

/** 書き出す HTML の `<title>`: 先頭のフロントマターの使用できる `title`、無ければ Markdown のファイル名 */
const exportTitle = ({
  markdownPath,
  markdown,
}: {
  markdownPath: string;
  markdown: string;
}): string => {
  return (
    readFrontmatterMetadata(
      readFrontmatterValues({ [markdownPath]: markdown })[markdownPath],
    ).title ?? basename(markdownPath)
  );
};

/** 書き出した後に何をするか */
export type ExportMode = "export" | "browser" | "print";

/** 書き出した通知のボタン */
const OPEN_LABEL = "ブラウザで開く";

/** 重ねた設定の `features` のうち値が真偽値のものだけを返却する（`MdmarkConfig` の `features` の形） */
const features = (value: Record<string, unknown> | undefined) =>
  Object.fromEntries(
    Object.entries(value ?? {}).filter(
      (entry): entry is [string, boolean] => typeof entry[1] === "boolean",
    ),
  );

/** 設定を重ねて読み込み、読み込めないファイルと用語の問題をログに出す。開けない設定ファイルでは `undefined` */
const loadExportConfig = async ({
  document,
  configPath,
  log,
}: {
  document: TextDocument;
  configPath: string;
  log: ExtensionDeps["log"];
}): Promise<Awaited<ReturnType<typeof loadConfig>> | undefined> => {
  const markdownPath = document.uri.fsPath;
  let load: Awaited<ReturnType<typeof loadConfig>>;
  try {
    load = await loadConfig({
      cwd: dirname(markdownPath),
      configPath,
      baseDir: baseDirOf(document.uri),
      purpose: "export",
      env: process.env,
      home: homedir(),
      readFile: (target) => readFile(target, "utf8"),
      isFile,
    });
  } catch (error) {
    // 開けない設定ファイルでは、設定なしで書き出す
    log.error(
      "設定ファイルを開けない",
      configPath,
      error instanceof Error ? error : String(error),
    );
    return undefined;
  }
  if (load.problem) {
    log.warn(
      "設定ファイルを読み込めないため、そのファイルを重ねずに書き出す",
      load.problem.path,
      load.problem.line ?? load.problem.settingKey ?? "",
      load.problem.message,
    );
  }
  for (const issue of load.aliasIssues) {
    log.warn(formatCheckIssue(issue));
  }
  return load;
};

/** 相対パスの `libraries`・`html-scripts.url`・`mermaid.url` を `data:` の URL で埋め、相対パスの `syntax.url` の本体と使用する言語のモジュールを import map で割り当てた設定を返却する */
const embedExportLibraries = async ({
  document,
  loaded,
  deps,
}: {
  document: TextDocument;
  loaded: Record<string, unknown> & PreviewConfig;
  deps: ExtensionDeps;
}): Promise<{ config: PreviewConfig; importMap: Record<string, string> }> => {
  const {
    libraries,
    "html-scripts": htmlScripts,
    mermaid,
    syntax,
    ...rest
  } = loaded;
  const bundle = (paths: string[]) =>
    bundleExtensions({
      paths,
      extensionPath: deps.context.extensionPath,
      limit: configLimit({ config: loaded, name: "moduleSec" }),
    });
  // 相対パスは重ねる前に絶対パスにしてある
  const embedded = await embedLocalLibraries({
    markdown: document.getText(),
    libraries,
    htmlScripts,
    mermaid,
    config: { features: features(rest.features) },
    bundle,
  });
  const embeddedSyntax = await embedLocalSyntax({
    markdown: document.getText(),
    syntax,
    config: { features: features(rest.features) },
    bundle,
  });
  for (const failure of [...embedded.failures, ...embeddedSyntax.failures]) {
    deps.log.warn("ライブラリをまとめられない", failure.path, failure.error);
  }
  const config: PreviewConfig = {
    ...rest,
    ...definedEntry({ key: "libraries", value: embedded.libraries }),
    ...definedEntry({ key: "html-scripts", value: embedded.htmlScripts }),
    ...definedEntry({ key: "mermaid", value: embedded.mermaid }),
    ...definedEntry({ key: "syntax", value: embeddedSyntax.syntax }),
  };
  return { config, importMap: embeddedSyntax.imports };
};

/** 値が `undefined` でなければ `{ [key]: value }`、`undefined` なら空のオブジェクト */
const definedEntry = <K extends string, V>({
  key,
  value,
}: {
  key: K;
  value: V | undefined;
}): Partial<Record<K, V>> => {
  const entry: Partial<Record<K, V>> = {};
  if (value !== undefined) {
    entry[key] = value;
  }
  return entry;
};

/** `theme` の CSS を読み込む。無いか読み込めなければ `undefined` */
const readThemeCss = async ({
  theme,
  log,
}: {
  theme: string | undefined;
  log: ExtensionDeps["log"];
}): Promise<string | undefined> => {
  if (theme === undefined) {
    return undefined;
  }
  try {
    return await readFile(theme, "utf8");
  } catch (error) {
    log.warn(
      "theme の CSS を読み込めない",
      theme,
      error instanceof Error ? error.message : String(error),
    );
    return undefined;
  }
};

/** `extensions` をまとめる。まとめられない拡張はログに出して除く */
const bundleExportExtensions = async ({
  paths,
  limit,
  deps,
}: {
  paths: string[];
  /** URL の取得 1 回の上限 */
  limit: TimeoutLimit;
  deps: ExtensionDeps;
}): Promise<string[]> => {
  const extensions: string[] = [];
  for (const result of await bundleExtensions({
    paths,
    extensionPath: deps.context.extensionPath,
    limit,
  })) {
    if ("error" in result) {
      deps.log.warn("拡張をまとめられない", result.path, result.error);
    } else {
      extensions.push(result.code);
    }
  }
  return extensions;
};

/** 設定を重ねて読み込み、相対パスの `libraries`・`html-scripts.url`・`mermaid.url` を `data:` の URL で埋め、相対パスの `syntax.url` の本体と使用する言語のモジュールを import map で割り当て、`theme` の CSS を読み込み、`extensions` をまとめる。読み込めない設定ファイルは重ねずに残りで書き出す */
const readExportConfig = async ({
  document,
  configPath,
  deps,
}: {
  document: TextDocument;
  configPath: string;
  deps: ExtensionDeps;
}): Promise<{
  config: PreviewConfig;
  themeCss: string | undefined;
  extensions: string[];
  importMap: Record<string, string>;
  aliases: MdmarkAlias[] | undefined;
  /** 取り込む文書を読み込む根のフォルダ（プレビューと同じく、近い設定ファイルのフォルダ。無ければ Markdown のフォルダ） */
  includeRoot: string;
}> => {
  const markdownDir = dirname(document.uri.fsPath);
  const load = await loadExportConfig({ document, configPath, log: deps.log });
  if (load === undefined) {
    return {
      config: {},
      themeCss: undefined,
      extensions: [],
      importMap: {},
      aliases: undefined,
      includeRoot: markdownDir,
    };
  }
  const { config, importMap } = await embedExportLibraries({
    document,
    loaded: load.config,
    deps,
  });
  return {
    config,
    themeCss: await readThemeCss({ theme: load.theme, log: deps.log }),
    extensions: await bundleExportExtensions({
      paths: load.extensions,
      limit: configLimit({ config: load.config, name: "moduleSec" }),
      deps,
    }),
    importMap,
    aliases: load.aliases,
    includeRoot:
      load.nearest === undefined ? markdownDir : dirname(load.nearest),
  };
};

// registry を照会する場合は照会の直前、照会しない場合は配布物の読み込みの直前に始め、次の処理か失敗の通知へ進む前に終了を待つ
/** 応答を待つ間の進捗の通知。1 秒経っても終わらない場合のみ出す */
const startLoadingProgress = () =>
  startSlowProgress({
    show: (done) =>
      window.withProgress(
        {
          location: ProgressLocation.Notification,
          title: "mdmark を読み込んでいます",
          cancellable: false,
        },
        () => done,
      ),
  });

/** 書き出しに使用する、決めたバージョン・重ねた設定・配布物の描く処理 */
type ExportSource =
  | { kind: "undecidable" }
  | {
      kind: "loaded";
      version: string;
      exported: Awaited<ReturnType<typeof readExportConfig>>;
      renderer: Awaited<ReturnType<typeof loadDistRenderer>>;
    };

/** 読み込むバージョンを決め、設定と、決めたバージョンの配布物の描く処理を読み込む。応答を待つ間の進捗の通知は、終わるか失敗したら閉じてから返却する */
const loadExportSource = async ({
  document,
  settings,
  deps,
}: {
  document: TextDocument;
  settings: PreviewSettings;
  deps: ExtensionDeps;
}): Promise<ExportSource> => {
  const { log } = deps;
  const lastVersion = deps.context.globalState.get<string>(LAST_VERSION_KEY);
  // registry を照会しない場合は、配布物の読み込みから待ち始める
  let progress = VERSION_PATTERN.test(settings.version)
    ? undefined
    : startLoadingProgress();
  try {
    const decision = await decideVersion({
      setting: settings.version,
      lastVersion,
      fetchDistTags: () =>
        fetchDistTags({
          url: deps.registryUrl,
          limit: registryLimit({
            setting: settings.version,
            lastVersion,
            timeouts: settings.timeouts,
          }),
          fetch: globalThis.fetch,
          log,
        }),
      log,
    });
    if (decision.kind === "undecidable") {
      return decision;
    }
    if (decision.lastVersion !== undefined) {
      await deps.context.globalState.update(
        LAST_VERSION_KEY,
        decision.lastVersion,
      );
    }
    const { version } = decision;
    const exported = await readExportConfig({
      document,
      configPath: settings.configPath,
      deps,
    });
    progress ??= startLoadingProgress();
    const renderer = await loadDistRenderer({
      version,
      storageDir: deps.context.globalStorageUri.fsPath,
      distBase: deps.distBase,
      limit: responseLimit(settings.timeouts),
      log,
    });
    return { kind: "loaded", version, exported, renderer };
  } finally {
    await progress?.finish();
  }
};

/** Markdown を HTML に書き出し、`mode` に合わせて通知するか開く。書き出した HTML の `Uri` を返却する。書き出せなかったときは `undefined` */
export const exportMarkdown = async ({
  document,
  mode,
  deps,
}: {
  /** 書き出す Markdown */
  document: TextDocument;
  /** 書き出した後に何をするか */
  mode: ExportMode;
  /** 拡張機能の共通の依存 */
  deps: ExtensionDeps;
}): Promise<Uri | undefined> => {
  const { log } = deps;
  const configuration = workspace.getConfiguration("mdmark", document.uri);
  const settings = readSettings((key) => configuration.get(key));
  const source = await loadExportSource({ document, settings, deps });
  if (source.kind === "undecidable") {
    await window.showErrorMessage(
      "HTML を書き出せませんでした。読み込む mdmark のバージョンを決められません。ネットワークにつながっているかを確認してから、もう一度実行してください。",
    );
    return undefined;
  }
  const { version, exported, renderer } = source;
  const config = applyColorTheme({
    config: exported.config,
    colorTheme: settings.colorTheme,
  });
  // 書き出す先を決め、全文（保存していない書き換えを含む）を描いた結果と純粋な Markdown で HTML を組んで記載する
  const markdownPath = document.uri.fsPath;
  const path = resolveExportPath({
    markdownPath,
    outputDir: settings.outputDir,
    workspaceDir: baseDirOf(document.uri),
  });
  const markdown = document.getText();
  if (renderer.kind === "unavailable") {
    log.error("配布物を取得できない", version, renderer.reason);
    await window.showErrorMessage(
      `HTML を書き出せませんでした。mdmark ${version} の配布物を取得できません（${renderer.reason}）。ネットワークにつながっているかを確認してから、もう一度実行してください。`,
    );
    return undefined;
  }
  if (renderer.kind === "unsupported") {
    log.error("描いた HTML から起動できないバージョン", version);
    await window.showErrorMessage(
      `HTML を書き出せませんでした。mdmark ${version} はこの書き出しに対応していません。設定 mdmark.version を latest か、より新しいバージョンに修正してください。`,
    );
    return undefined;
  }
  const { includes } = await readIncludes({
    markdownPath,
    markdown,
    root: exported.includeRoot,
    readFile: async (target) => {
      try {
        return await readFile(target, "utf8");
      } catch {
        return undefined;
      }
    },
  });
  const { rendered, pureMarkdown } = await renderer.renderForMount({
    markdown,
    config,
    includes,
    ...(exported.aliases === undefined ? {} : { aliases: exported.aliases }),
  });
  const html = buildExportHtml({
    rendered,
    pureMarkdown,
    config,
    title: exportTitle({ markdownPath, markdown }),
    distJs: distUrl({
      base: deps.distBase,
      version,
      file: "index.js",
    }),
    distCss: distUrl({
      base: deps.distBase,
      version,
      file: "index.css",
    }),
    baseHref: `${pathToFileURL(dirname(markdownPath)).href}/`,
    print:
      mode === "print"
        ? {
            waitSec: printWaitSec({
              printSec: settings.timeouts.printSec,
              config,
            }),
          }
        : undefined,
    themeCss: exported.themeCss,
    extensions: exported.extensions,
    importMap: exported.importMap,
    aliases: exported.aliases,
    documentKey: exportDocumentKey(markdownPath),
  });
  try {
    await writeFileAtomically({ path, content: html });
  } catch (error) {
    const reason = error instanceof Error ? error : new Error(String(error));
    log.error("HTML を書き出せない", path, reason);
    await window.showErrorMessage(
      `HTML を書き出せませんでした: ${path}（${reason.message}）。設定 mdmark.export.outputDir を書き込めるフォルダに修正してください。`,
    );
    return undefined;
  }
  log.info("HTML を書き出した", path, version, mode);
  const uri = Uri.file(path);
  if (mode === "export") {
    // 通知の応答は待たずに返却する
    void window
      .showInformationMessage(`HTML を書き出しました: ${path}`, OPEN_LABEL)
      .then((choice) => {
        if (choice === OPEN_LABEL) {
          return env.openExternal(uri);
        }
        return undefined;
      });
  } else {
    await env.openExternal(uri);
  }
  return uri;
};
