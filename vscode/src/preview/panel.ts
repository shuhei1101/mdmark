import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  commands,
  env,
  Range,
  type TextDocument,
  TextEditorRevealType,
  Uri,
  ViewColumn,
  type WebviewPanel,
  window,
  workspace,
} from "vscode";
import { formatCheckIssue } from "../../../src/cli/issues.ts";
import { VERSION_PATTERN } from "../../../src/cli/versions.ts";
import type { MdmarkConfig } from "../../../src/config.ts";
import { displayConfigPath } from "../../../src/config-files.ts";
import type { MdmarkAlias } from "../../../src/knowledge/aliases.ts";
import {
  configLimit,
  timeoutMessage,
} from "../../../src/shared/timeout.logic.ts";
import type { ConfigProblem, PreviewConfig } from "../config.ts";
import {
  applyColorTheme,
  applyPreviewTheme,
  isFile,
  libraryOrigins,
  loadConfig,
  resolveConfigPath,
  resolveHtmlScripts,
  resolveLibraries,
  resolveMermaid,
  resolveSyntax,
} from "../config.ts";
import { openConfigFile } from "../config-file.ts";
import { type ExtensionDeps, LAST_VERSION_KEY } from "../deps.ts";
import { bundleExtensions } from "../extensions-bundle.ts";
import type {
  AxeViolation,
  HostMessage,
  InspectedElement,
  WebviewMessage,
} from "../messages.ts";
import { readSettings, responseLimit, SETTING_DEFAULTS } from "../settings.ts";
import { decideVersion, fetchDistTags, registryLimit } from "../version.ts";
import { baseDirOf } from "../workspace.ts";
import { assetCandidates } from "./assets.ts";
import { buildCsp, buildPreviewHtml, createNonce, distUrl } from "./html.ts";
import { readIncludes } from "./includes.ts";
import { resolveLink } from "./links.ts";
import { createEditorScrollGuard } from "./scroll-guard.ts";

/** `inspect` の結果を待つ上限（ミリ秒。テストの場合のみ使用する）。Webview の準備の前に送信した要求には応答が来ないため、送信し直すテストの条件の待ち（10 秒）の半分にする */
const INSPECT_TIMEOUT_MS = 5000;

/** 再生を伴う `inspect` と、`axe` の結果を待つ上限（ミリ秒。テストの場合のみ使用する）。Webview の中で再生の位置が進むのを待つ 10 秒の 1.5 倍 */
const INSPECT_LONG_TIMEOUT_MS = 15_000;

/** 重ねた設定ファイル・`theme`・`extensions`・用語のファイル・`mdmark.configPath`・読み込めない設定ファイルの、見張るパスの並び */
const watchedFiles = ({
  load,
  configPath,
  baseDir,
}: {
  load: Awaited<ReturnType<typeof loadConfig>>;
  configPath: string;
  baseDir: string;
}): string[] => {
  const watched = [
    ...load.files,
    ...(load.theme === undefined ? [] : [load.theme]),
    ...load.extensions,
    ...load.aliasFiles,
    ...(configPath === "" ? [] : [resolveConfigPath({ configPath, baseDir })]),
  ];
  if (load.problem) {
    watched.push(load.problem.path);
  }
  return watched;
};

/** テストの問い合わせの返事と、描いた結果の知らせのメッセージ */
type ReplyMessage = Extract<
  WebviewMessage,
  {
    type:
      | "inspected"
      | "axed"
      | "loadFailed"
      | "extensionTimedOut"
      | "rendered";
  }
>;

/** テストの問い合わせの返事か、描いた結果の知らせか */
const isReplyMessage = (message: WebviewMessage): message is ReplyMessage =>
  message.type === "inspected" ||
  message.type === "axed" ||
  message.type === "loadFailed" ||
  message.type === "extensionTimedOut" ||
  message.type === "rendered";

/** 1 つのパネル。差分でないパネルは描く Markdown を替えられる。読み込むバージョンと設定を決めて HTML を入れ、Webview とメッセージをやり取りし、再描画の待ちを 1 つだけ持つ */
export const createPreviewPanel = ({
  webviewPanel: webviewPanelOption,
  zoom: zoomOption,
  onWatchedChange: onWatchedChangeOption,
  document: documentOption,
  original: originalOption,
  deps: depsOption,
}: {
  webviewPanel: WebviewPanel;
  document: TextDocument;
  original?: TextDocument;
  deps: ExtensionDeps;
  zoom: () => number;
  onWatchedChange?: () => void;
}) => {
  /** 差分でないパネルが描く Markdown を替える。同じ Markdown なら、切り替えに失敗したままのときだけ HTML をもう一度入れてやり直す */
  const switchDocument = async (next: TextDocument): Promise<void> => {
    if (next.uri.toString() === document.uri.toString() && !switchFailed) {
      return;
    }
    const previousDir = dirname(fileUri.fsPath);
    clearTimeout(timer);
    timer = undefined;
    document = next;
    // 差分ビューの変更後の側が `git:` などの URI でも、ファイルの場所で設定を決める
    fileUri =
      document.uri.scheme === "untitled"
        ? document.uri
        : Uri.file(document.uri.fsPath);
    webviewPanel.title = `プレビュー ${uriBaseName(document)}`;
    syncEditorOnRendered = true;
    try {
      if (dirname(fileUri.fsPath) !== previousDir || switchFailed) {
        await load();
        return;
      }
      if (await reloadConfig()) {
        renderNow();
      }
    } catch (error) {
      // 待つ間に別の Markdown へ替わっていれば、その切り替えの結果に任せる
      if (document === next) {
        switchFailed = true;
      }
      throw error;
    }
  };
  /** 読み込むバージョンと設定をもう一度決め、Webview に HTML を入れる（開くときとリロードのとき）。失敗したら、応答を待つ間の HTML を残さず、最後に描いた HTML に戻してから例外を投げ直す */
  const load = async (): Promise<void> => {
    loadToken += 1;
    const token = loadToken;
    try {
      await loadHtml(token);
    } catch (error) {
      // 後の呼び出しが始まっていたら、HTML は後の呼び出しに任せる
      if (
        token === loadToken &&
        !disposed &&
        webviewPanel.webview.html !== settledHtml
      ) {
        ready = false;
        webviewPanel.webview.html = settledHtml;
      }
      throw error;
    }
  };
  /** `load` の番号 `token` の処理。番号が今の `loadToken` と違えば、結果を使用せずに終わる */
  const loadHtml = async (token: number): Promise<void> => {
    const startedAt = Date.now();
    const { log } = deps;
    const configuration = workspace.getConfiguration("mdmark", fileUri);
    const settings = readSettings((key) => configuration.get(key));
    distLimit = responseLimit(settings.timeouts);
    const waiting = { startedAt, timeoutSec: distLimit.sec };
    // registry を照会する値のときは、応答を待つ間の表示を出せるよう、先に配布物を読み込まない HTML を入れる
    if (!VERSION_PATTERN.test(settings.version)) {
      ready = false;
      webviewPanel.webview.html = buildPreviewHtml({
        ...htmlOptions({ configPath: settings.configPath, extensions: [] }),
        ...waiting,
        pending: true,
      });
    }
    const lastVersion = deps.context.globalState.get<string>(LAST_VERSION_KEY);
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
    // 待つ間に後の呼び出しが始まったか、パネルが閉じていたら、結果を使用しない
    if (token !== loadToken || disposed) {
      return;
    }
    if (decision.kind === "decided" && decision.lastVersion !== undefined) {
      await deps.context.globalState.update(
        LAST_VERSION_KEY,
        decision.lastVersion,
      );
    }
    await reloadConfig();
    // 後の呼び出しが始まっていたら、HTML は後の呼び出しに任せる
    if (token !== loadToken) {
      return;
    }
    const extensions = await prepareExtensions();
    if (token !== loadToken) {
      return;
    }
    ready = false;
    cspLibraryOrigins = libraryOrigins({
      libraries: rawLibraries,
      htmlScripts: rawHtmlScripts,
      mermaid: rawMermaid,
      syntax: rawSyntax,
    });
    const webview = webviewPanel.webview;
    updateResourceRoots();
    const common = {
      ...htmlOptions({ configPath: settings.configPath, extensions }),
      ...waiting,
    };
    const version = decision.kind === "decided" ? decision.version : undefined;
    // 描けない理由には、利用者が記載した `v{X}.{Y}.{Z}` をそのまま出す
    const label = VERSION_PATTERN.test(settings.version)
      ? settings.version
      : version;
    settledHtml = previewHtml({ common, version, label });
    webview.html = settledHtml;
    switchFailed = false;
  };
  /** バージョンによらない、Webview の HTML を組む値を返却する（nonce は呼ぶたびに再作成する） */
  const htmlOptions = ({
    configPath,
    extensions,
  }: {
    configPath: string;
    extensions: string[];
  }) => {
    const webview = webviewPanel.webview;
    const nonce = createNonce();
    const media = (file: string) =>
      webview
        .asWebviewUri(Uri.joinPath(deps.context.extensionUri, "media", file))
        .toString();
    return {
      nonce,
      csp: buildCsp({
        nonce,
        distOrigin: new URL(deps.distBase).origin,
        libraryOrigins: cspLibraryOrigins,
        cspSource: webview.cspSource,
      }),
      baseHref: `${webview.asWebviewUri(Uri.file(dirname(document.uri.fsPath))).toString()}/`,
      scriptUri: media("preview.js"),
      styleUri: media("preview.css"),
      configPath,
      themeHref:
        wanted.theme === undefined
          ? undefined
          : webview.asWebviewUri(Uri.file(wanted.theme)).toString(),
      extensions: extensions.map((file) =>
        webview.asWebviewUri(Uri.file(file)).toString(),
      ),
      test: deps.test,
    };
  };
  /** 決めたバージョンの配布物を読み込む HTML を返却する。バージョンが無ければ配布物を読み込まない HTML */
  const previewHtml = ({
    common,
    version,
    label,
  }: {
    common: Parameters<typeof buildPreviewHtml>[0];
    version: string | undefined;
    label: string | undefined;
  }): string => {
    if (version === undefined) {
      loaded = undefined;
      return buildPreviewHtml(common);
    }
    const { distBase } = deps;
    const distJs = distUrl({ base: distBase, version, file: "index.js" });
    loaded = { version, distJs };
    return buildPreviewHtml({
      ...common,
      distJs,
      distCss: distUrl({ base: distBase, version, file: "index.css" }),
      version: label ?? version,
    });
  };
  /** 設定を重ねて読み込み、読み込めない設定ファイルが無ければ `config` を替えて（前に帯を出していたら）`configOk` を、あれば前に使用した `config` を残して `configError` を送信する。読み込めない設定ファイルが無いかを返却する */
  const reloadConfig = async (): Promise<boolean> => {
    const { log } = deps;
    const configuration = workspace.getConfiguration("mdmark", fileUri);
    const settings = readSettings((key) => configuration.get(key));
    const baseDir = baseDirOf(fileUri);
    let load: Awaited<ReturnType<typeof loadConfig>>;
    try {
      load = await loadConfig({
        cwd: dirname(fileUri.fsPath),
        configPath: settings.configPath,
        baseDir,
        purpose: "preview",
        env: process.env,
        home: homedir(),
        readFile: (target) => readFile(target, "utf8"),
        isFile,
      });
    } catch (error) {
      log.error(
        "設定ファイルを開けない",
        settings.configPath,
        error instanceof Error ? error : String(error),
      );
      return false;
    }
    updateWatched(
      watchedFiles({ load, configPath: settings.configPath, baseDir }),
    );
    nearest = load.nearest;
    includeRoot =
      load.nearest === undefined
        ? dirname(fileUri.fsPath)
        : dirname(load.nearest);
    if (load.problem && configUsed) {
      reportProblem(load.problem);
      return false;
    }
    applyLoadedConfig(load);
    aliases = load.aliases;
    for (const issue of load.aliasIssues) {
      log.warn(formatCheckIssue(issue));
    }
    configUsed = true;
    if (load.problem) {
      reportProblem(load.problem);
      return false;
    }
    markConfigOk();
    return true;
  };
  /** 見張るファイルを入れ替え、変わっていれば知らせる */
  const updateWatched = (next: string[]): void => {
    const changed =
      next.length !== watched.length ||
      next.some((...[path, index]) => path !== watched[index]);
    watched = next;
    if (changed) {
      onWatchedChange();
    }
  };
  /** 重ねた設定の値を取り込み、相対パスの URL を Webview の URL にした `config` にする */
  const applyLoadedConfig = (
    load: Awaited<ReturnType<typeof loadConfig>>,
  ): void => {
    const {
      libraries,
      "html-scripts": htmlScripts,
      mermaid,
      syntax,
      ...rest
    } = load.config;
    rawLibraries = libraries;
    rawHtmlScripts = htmlScripts;
    rawMermaid = mermaid;
    rawSyntax = syntax;
    assetsRoot = load.assetsRoot;
    wanted = { theme: load.theme, extensions: load.extensions };
    // 相対パスは重ねる前に絶対パスにしてある
    const configDir = dirname(fileUri.fsPath);
    const toUrl = (target: string) =>
      webviewPanel.webview.asWebviewUri(Uri.file(target)).toString();
    const resolved: PreviewConfig = { ...rest };
    if (libraries !== undefined) {
      resolved.libraries = resolveLibraries({ libraries, configDir, toUrl });
    }
    if (htmlScripts !== undefined) {
      resolved["html-scripts"] = resolveHtmlScripts({
        htmlScripts,
        configDir,
        toUrl,
      });
    }
    if (mermaid !== undefined) {
      resolved.mermaid = resolveMermaid({ mermaid, configDir, toUrl });
    }
    if (syntax !== undefined) {
      resolved.syntax = resolveSyntax({ syntax, configDir, toUrl });
    }
    config = resolved;
  };
  /** 読み込めない設定ファイルを帯に出す */
  const reportProblem = (problem: ConfigProblem): void => {
    deps.log.warn(
      "設定ファイルを読み込めない",
      problem.path,
      problem.line ?? problem.settingKey ?? "",
      problem.message,
    );
    configProblem = problem;
    void post(configErrorMessage(problem));
  };
  /** 帯に出す `configError` */
  const configErrorMessage = (problem: ConfigProblem): HostMessage => {
    const path = displayConfigPath({
      path: problem.path,
      base: baseDirOf(fileUri),
      home: homedir(),
    });
    return problem.line === undefined
      ? {
          type: "configError",
          path,
          settingKey: problem.settingKey ?? "",
        }
      : { type: "configError", path, line: problem.line };
  };
  /** `extensions` のパスの並びかその中身が今の HTML と違えばもう一度まとめ、まとめたファイルの並びを返却する（まとめられない拡張は飛ばす） */
  const prepareExtensions = async (): Promise<string[]> => {
    const { log, context } = deps;
    const hashed = await Promise.all(
      wanted.extensions.map(async (path) => ({
        path,
        hash: await readFile(path).then(
          (bytes) => createHash("sha256").update(bytes).digest("hex"),
          () => "",
        ),
      })),
    );
    const same =
      hashed.length === embedded.extensions.length &&
      hashed.every(
        (...[entry, index]) =>
          entry.path === embedded.extensions[index]?.path &&
          entry.hash === embedded.extensions[index].hash,
      );
    if (!same) {
      const directory = join(context.globalStorageUri.fsPath, "extensions");
      const results = await bundleExtensions({
        paths: hashed.map((entry) => entry.path),
        extensionPath: context.extensionPath,
        limit: configLimit({ config, name: "moduleSec" }),
      });
      const extensions: Array<{ path: string; hash: string; file?: string }> =
        [];
      for (const [index, result] of results.entries()) {
        const hash = hashed[index]?.hash ?? "";
        if ("error" in result) {
          log.warn("拡張をまとめられない", result.path, result.error);
          extensions.push({ path: result.path, hash });
          continue;
        }
        const name = createHash("sha256").update(result.code).digest("hex");
        const file = join(directory, `${name}.mjs`);
        await mkdir(directory, { recursive: true });
        await writeFile(file, result.code);
        extensions.push({ path: result.path, hash, file });
      }
      embedded = { ...embedded, extensions };
    }
    embedded = { ...embedded, theme: wanted.theme };
    return embedded.extensions.flatMap((entry) =>
      entry.file === undefined ? [] : [entry.file],
    );
  };
  /** `libraries` の origin の集まり・`extensions`（変わったファイルが拡張なら中身も）・`theme` のパスが今の HTML と違うか */
  const needsHtmlReload = (path: string | undefined): boolean => {
    const next = libraryOrigins({
      libraries: rawLibraries,
      htmlScripts: rawHtmlScripts,
      mermaid: rawMermaid,
      syntax: rawSyntax,
    });
    const sameOrigins =
      next.length === cspLibraryOrigins.length &&
      next.every((origin) => cspLibraryOrigins.includes(origin));
    const sameExtensions =
      wanted.extensions.length === embedded.extensions.length &&
      wanted.extensions.every(
        (...[entry, index]) => entry === embedded.extensions[index]?.path,
      ) &&
      (path === undefined || !wanted.extensions.includes(path));
    const sameTheme = wanted.theme === embedded.theme;
    return !sameOrigins || !sameExtensions || !sameTheme;
  };
  /** 前に帯を出していたときだけ `configOk` を送信する */
  const markConfigOk = (): void => {
    if (configProblem !== undefined) {
      configProblem = undefined;
      void post({ type: "configOk" });
    }
  };
  /** 待ちを削除し、パネルが見えていて `ready` を受けていれば、その時点の全文・`config` を `mdmark.colorTheme` で上書きした設定・配色で `render` を送信する。見えていなければ送信しない。送信できなければログに出力する */
  const renderNow = (): void => {
    clearTimeout(timer);
    timer = undefined;
    if (!webviewPanel.visible || !ready) {
      return;
    }
    const target = document;
    postRender().catch((error: unknown) => {
      if (disposed) {
        return;
      }
      deps.log.error(
        "render を送信できない",
        target.uri.fsPath,
        error instanceof Error ? error : String(error),
      );
      // 切り替えた後の最初の描画の失敗は、同じ Markdown へ戻ったときにやり直す
      if (document === target && syncEditorOnRendered) {
        switchFailed = true;
      }
    });
  };
  /** 取り込む文書を再読み込みし、全文・設定・配色と一緒に `render` を送信する。パネルが見えているのに Webview に届かなければ例外を投げる */
  const postRender = async (): Promise<void> => {
    const configuration = workspace.getConfiguration("mdmark", fileUri);
    const settings = readSettings((key) => configuration.get(key));
    const markdown = document.getText();
    const { includes, paths } = await readIncludes({
      markdownPath: fileUri.fsPath,
      markdown,
      root: includeRoot ?? dirname(fileUri.fsPath),
      readFile: async (target) => {
        try {
          return new TextDecoder().decode(
            await workspace.fs.readFile(Uri.file(target)),
          );
        } catch {
          return undefined;
        }
      },
    });
    includePaths = paths;
    const delivered = await post({
      type: "render",
      uri: document.uri.toString(),
      markdown,
      includes,
      ...(aliases === undefined ? {} : { aliases: aliases }),
      ...(original === undefined ? {} : { previous: original.getText() }),
      config: applyPreviewTheme({
        config: applyColorTheme({
          config: config,
          colorTheme: settings.colorTheme,
        }),
        theme: settings.theme,
      }),
      theme: settings.theme,
    });
    // 見えていなければ、表に戻したときの `ready` で送信する
    if (!delivered && !disposed && webviewPanel.visible) {
      throw new Error("Webview に届かない");
    }
  };
  /** テストの問い合わせの返事と、描いた結果の知らせを処理する */
  const handleReply = (message: ReplyMessage): void => {
    switch (message.type) {
      case "inspected":
        pendingInspects.get(message.id)?.(message.elements);
        pendingInspects.delete(message.id);
        return;
      case "axed":
        pendingAudits.get(message.id)?.(message.violations);
        pendingAudits.delete(message.id);
        return;
      case "loadFailed":
        reportLoadFailed(message);
        return;
      case "extensionTimedOut":
        deps.log.warn(
          "拡張を読み込めない",
          message.url,
          timeoutMessage({ limit: distLimit }),
        );
        return;
      case "rendered":
        onRendered(message.uri);
        return;
    }
  };
  /** `ready` を受けて保持した倍率を送信してから描き、読み込めない設定ファイルがあれば帯を出し直す */
  const onReady = (): void => {
    ready = true;
    void post({ type: "zoom", level: zoom() });
    renderNow();
    if (configProblem !== undefined) {
      void post(configErrorMessage(configProblem));
    }
  };
  /** 描く Markdown を替えた後、替えた先の `uri` を持つ最初の `rendered` で、設定がオンでエディタが見えていれば、エディタの見えている先頭の行を `scrollToLine` で送信する */
  const onRendered = (uri: string): void => {
    if (!syncEditorOnRendered || uri !== document.uri.toString()) {
      return;
    }
    syncEditorOnRendered = false;
    const configuration = workspace.getConfiguration("mdmark", fileUri);
    const settings = readSettings((key) => configuration.get(key));
    const line = findEditor()?.visibleRanges[0]?.start.line;
    if (!settings.scrollPreviewWithEditor || line === undefined) {
      return;
    }
    void post({ type: "scrollToLine", line });
  };
  /** 読み込めない設定ファイル、無ければ近い設定ファイルを開く */
  const openConfig = async (): Promise<void> => {
    const configuration = workspace.getConfiguration("mdmark", fileUri);
    const settings = readSettings((key) => configuration.get(key));
    await openConfigFile({
      path: configProblem?.path ?? nearest,
      cwd: dirname(fileUri.fsPath),
      configPath: settings.configPath,
      baseDir: baseDirOf(fileUri),
      log: deps.log,
    });
  };
  /** 記載したパスごとにファイルを探し、Webview の URL（無ければ `null`）を `assetsResolved` で送信する */
  const resolveAssets = async ({
    id,
    paths,
  }: {
    id: number;
    paths: string[];
  }): Promise<void> => {
    const urls: Record<string, string | null> = {};
    for (const path of paths) {
      const found = await findAsset(path);
      urls[path] =
        found === undefined
          ? null
          : `${webviewPanel.webview.asWebviewUri(Uri.file(found.file)).toString()}${found.suffix}`;
    }
    void post({ type: "assetsResolved", id, urls });
  };
  /** 記載したパスのファイルを既定のアプリで開く */
  const openAsset = async (path: string): Promise<void> => {
    const found = await findAsset(path);
    if (found === undefined) {
      deps.log.warn("開けないファイル", path);
      return;
    }
    await env.openExternal(Uri.file(found.file));
  };
  /** 配布物を読み込めなかった理由をログに出す */
  const reportLoadFailed = ({
    reason,
    timedOut,
  }: Extract<WebviewMessage, { type: "loadFailed" }>): void => {
    const { log } = deps;
    if (reason === "diffUnsupported") {
      log.warn("差分の色分けに対応しないバージョン", loaded?.version);
      return;
    }
    log.warn(
      "配布物を読み込めない",
      reason,
      loaded?.version,
      loaded?.distJs,
      ...(timedOut ? [timeoutMessage({ limit: distLimit })] : []),
    );
  };
  /** `localResourceRoots` を、描いている Markdown の基準のフォルダ・拡張機能の `media/`・`assets.root` のフォルダ・`theme` のファイルのフォルダ・まとめた拡張のフォルダにする。設定すると今の HTML が読み込み直されるため、HTML を入れる直前に呼ぶ */
  const updateResourceRoots = (): void => {
    const webview = webviewPanel.webview;
    const base = [
      Uri.file(baseDirOf(fileUri)),
      Uri.joinPath(deps.context.extensionUri, "media"),
    ];
    const roots = [
      ...(assetsRoot === undefined ? [] : [assetsRoot]),
      ...(wanted.theme === undefined ? [] : [dirname(wanted.theme)]),
      join(deps.context.globalStorageUri.fsPath, "extensions"),
    ];
    const added = [...new Set(roots)].filter(
      (path) => !base.some((root) => root.fsPath === path),
    );
    webview.options = {
      ...webview.options,
      localResourceRoots: [...base, ...added.map((path) => Uri.file(path))],
    };
  };
  /** 記載したパスを Markdown のフォルダ、次に `assets.root` で探し、ワークスペースの中にあった最初のファイルと、URL の後ろに戻すクエリとフラグメントを返却する */
  const findAsset = async (
    path: string,
  ): Promise<{ file: string; suffix: string } | undefined> => {
    const workspaceDirs = [
      baseDirOf(fileUri),
      ...(workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
    ];
    const { files, suffix } = assetCandidates({
      path,
      options: {
        docDir: dirname(document.uri.fsPath),
        assetsRoot: assetsRoot,
        workspaceDirs,
      },
    });
    for (const file of files) {
      try {
        await workspace.fs.stat(Uri.file(file));
        return { file, suffix };
      } catch {
        // 無いときは次の候補を探す
      }
    }
    return undefined;
  };
  /** エディタが見えているときだけ、行をエディタの先頭に配置する（エディタをもう一度開かない） */
  const revealEditorLine = (line: number): void => {
    const configuration = workspace.getConfiguration("mdmark", fileUri);
    const settings = readSettings((key) => configuration.get(key));
    const editor = findEditor();
    if (!settings.scrollEditorWithPreview || editor === undefined) {
      return;
    }
    const visibleStart = editor.visibleRanges[0]?.start.line ?? 0;
    if (!scrollGuard.shouldReveal({ line, visibleStart })) {
      return;
    }
    editor.revealRange(new Range(line, 0, line, 0), TextEditorRevealType.AtTop);
  };
  /** この Markdown を見せているエディタ。複数の列に見えていればアクティブなエディタを優先する */
  const findEditor = () => {
    const uri = document.uri.toString();
    const active = window.activeTextEditor;
    if (active?.document.uri.toString() === uri) {
      return active;
    }
    return window.visibleTextEditors.find(
      (editor) => editor.document.uri.toString() === uri,
    );
  };
  /** 押したリンクを、外部の URL は既定のブラウザ、Markdown は元のエディタと同じ列、それ以外のファイルは `vscode.open` で開く */
  const openLink = async (href: string): Promise<void> => {
    const { log } = deps;
    const target = resolveLink({
      href,
      markdownDir: dirname(document.uri.fsPath),
    });
    if (target.kind === "none") {
      log.warn("開けないリンク", href);
      return;
    }
    if (target.kind === "external") {
      await env.openExternal(Uri.parse(target.url));
      return;
    }
    const uri = Uri.file(target.path);
    const exists = await stat(target.path).then(
      () => true,
      () => false,
    );
    if (!exists) {
      log.warn("リンク先が無い", href, target.path);
      return;
    }
    if (target.kind === "markdown") {
      const column = findEditor()?.viewColumn ?? ViewColumn.One;
      await window.showTextDocument(uri, { viewColumn: column });
      return;
    }
    await commands.executeCommand("vscode.open", uri);
  };
  /** Webview にメッセージを送信する */
  const post = (message: HostMessage): Thenable<boolean> => {
    return webviewPanel.webview.postMessage(message);
  };
  /** VS Code のパネル */
  const webviewPanel: WebviewPanel = webviewPanelOption;
  /** 描いている Markdown（差分のパネルは変更後の文書）。差分でないパネルでは、描く Markdown を替えると替わる */
  let document: TextDocument;
  /** 差分のパネルの変更前の文書。通常のパネルでは `undefined` */
  const original: TextDocument | undefined = originalOption;
  /** 設定のスコープ・設定ファイルの基準のフォルダを決める URI。差分の変更後が `git:` などの URI でも、ファイルの場所で決める。描く Markdown を替えると替わる */
  let fileUri: Uri;
  /** 拡張機能の共通の依存 */
  const deps: ExtensionDeps = depsOption;
  /** 最後に読み込めた設定（`libraries` は Webview で読み込める URL に修正した値。読み込めたことが無ければ `{}`） */
  let config: PreviewConfig = {};
  /** 取り込みの根のフォルダ（設定ファイルのフォルダ。無ければ Markdown のフォルダ） */
  let includeRoot: string | undefined;
  /** 前回の `render` で読み込んだ取り込む文書のパス */
  let includePaths: string[] = [];
  /** `config` の `libraries` の URL を修正する前の値（CSP に入れる origin の元） */
  let rawLibraries: MdmarkConfig["libraries"];
  /** 設定ファイルに書き込んだままの `html-scripts`（CSP の origin に使用する） */
  let rawHtmlScripts: MdmarkConfig["html-scripts"];
  /** 設定ファイルに書き込んだままの `mermaid`（CSP の origin に使用する） */
  let rawMermaid: MdmarkConfig["mermaid"];
  /** 設定ファイルに書き込んだままの `syntax`（CSP の origin に使用する） */
  let rawSyntax: MdmarkConfig["syntax"];
  /** 今の HTML の CSP に入れた `libraries` の origin（`load` が記載する）。設定ファイルを再読み込みした後の origin と比べ、違えば HTML をもう一度入れる */
  let cspLibraryOrigins: string[] = [];
  /** 設定ファイルを読み込めていないときの読み込めない行 */
  let configProblem: ConfigProblem | undefined;
  /** 前に使用した設定があるか */
  let configUsed = false;
  /** 最も近い設定ファイル */
  let nearest: string | undefined;
  /** 見張るファイル（重ねた設定ファイル・`theme`・`extensions`・`aliases` の行の `paths` に該当した YAML・記載した `mdmark.configPath` のファイル・端末の設定） */
  let watched: string[] = [];
  /** 最後に使用したエイリアス。読み込めない設定ファイルがあるときは前に使用したエイリアスを残す */
  let aliases: MdmarkAlias[] | undefined;
  /** 再読み込みした `theme`・`extensions` の絶対パス */
  let wanted: { theme?: string | undefined; extensions: string[] } = {
    extensions: [],
  };
  /** 今の HTML に入れた `theme` と、`extensions` の絶対パス・中身の SHA-256・まとめて記載したファイル */
  let embedded: {
    theme?: string | undefined;
    extensions: Array<{ path: string; hash: string; file?: string }>;
  } = { extensions: [] };
  /** `theme` の CSS を替えた回数（`link` の URL に付けて再読み込みさせる） */
  let themeVersion = 0;
  /** 見張るファイルが変わったときに呼ぶ関数 */
  const onWatchedChange: () => void = onWatchedChangeOption ?? (() => {});
  /** 再描画するまでの待ち。待つ間に変更が来たらもう一度始める */
  let timer: NodeJS.Timeout | undefined;
  /** 今の HTML の Webview から `ready` を受けたか */
  let ready = false;
  /** 今の倍率を返却する関数（`PreviewManager` が持つ倍率） */
  const zoom: () => number = zoomOption;
  /** 読み込むたびに増やす番号。リロードが重なったとき、後の呼び出しだけが HTML を入れる */
  let loadToken = 0;
  /** 最後に入れた、応答を待つ間のものでない HTML（まだ無ければ空） */
  let settledHtml = "";
  /** エディタを動かした直後の通知を捨てる判定 */
  const scrollGuard = createEditorScrollGuard();
  /** `inspect` の `id` → 結果を指定する関数（テストのときだけ使用する） */
  const pendingInspects = new Map<
    number,
    (elements: InspectedElement[]) => void
  >();
  /** 最後に HTML へ入れた配布物のバージョンと `index.js` の URL（決められなかったときは `undefined`） */
  let loaded: { version: string; distJs: string } | undefined;
  /** 今の HTML が配布物と拡張の応答を待つ上限（時間切れのログに出す） */
  let distLimit = responseLimit(SETTING_DEFAULTS.timeouts);
  /** `axe` の `id` → 結果を指定する関数（テストのときだけ使用する） */
  const pendingAudits = new Map<number, (violations: AxeViolation[]) => void>();
  /** 次の `inspect`・`axe` の `id` */
  let nextInspectId = 1;
  /** 設定ファイルの `assets.root` の絶対パス（無ければ `undefined`） */
  let assetsRoot: string | undefined;
  /** 描く Markdown を替えた後の最初の `rendered` で、エディタの見えている先頭の行へ合わせるか */
  let syncEditorOnRendered = false;
  /** 描く Markdown の切り替えに失敗したままか。HTML を入れたら `false` に戻す */
  let switchFailed = false;
  /** パネルが閉じられたか */
  let disposed = false;
  /** 今の列のまま表に出す */
  const reveal = (): void => {
    webviewPanel.reveal();
  };
  /** 指定した Markdown が描いている Markdown と違えば替え、指定した列で表に出す */
  const show = async ({
    column,
    document,
  }: {
    document: TextDocument;
    column: ViewColumn;
  }): Promise<void> => {
    webviewPanel.reveal(column);
    await switchDocument(document);
  };
  /** `ready` を受けていれば倍率を送信する。受けていなければ `ready` を受けたときに保持した倍率を送信する */
  const applyZoom = (level: number): void => {
    if (ready) {
      void post({ type: "zoom", level });
    }
  };
  /** 設定を再読み込みして変更を適用する。`libraries` の origin の集まり・`extensions`・`theme` のパスが変われば HTML をもう一度入れ、`theme` のファイルだけが変われば `theme` を送信し、それ以外は待たずに送信する。読み込めない設定ファイルがあれば送信しない */
  const applyConfigChange = async (path?: string): Promise<void> => {
    if (!(await reloadConfig())) {
      return;
    }
    if (needsHtmlReload(path)) {
      await load();
      return;
    }
    if (path !== undefined && path === wanted.theme) {
      themeVersion += 1;
      const href = webviewPanel.webview.asWebviewUri(Uri.file(path)).toString();
      void post({ type: "theme", href: `${href}?v=${String(themeVersion)}` });
      return;
    }
    renderNow();
  };
  /** 待ちをもう一度始め、`mdmark.preview.updateDelayMs` 後に送信する */
  const scheduleRender = (): void => {
    clearTimeout(timer);
    const configuration = workspace.getConfiguration("mdmark", fileUri);
    const settings = readSettings((key) => configuration.get(key));
    timer = setTimeout(() => {
      renderNow();
    }, settings.updateDelayMs);
  };
  /** 前回の `render` で読み込んだ取り込む文書に `path` が入っているか */
  const readsInclude = (path: string): boolean => {
    return includePaths.includes(path);
  };
  /** Webview のメッセージを `type` ごとに処理する */
  const handleMessage = async (message: WebviewMessage): Promise<void> => {
    if (isReplyMessage(message)) {
      handleReply(message);
      return;
    }
    switch (message.type) {
      case "ready":
        onReady();
        return;
      case "revealLine":
        revealEditorLine(message.line);
        return;
      case "openLink":
        await openLink(message.href);
        return;
      case "reload":
        await load();
        return;
      case "openConfig":
        await openConfig();
        return;
      case "resolveAssets":
        await resolveAssets({ id: message.id, paths: message.paths });
        return;
      case "openAsset":
        await openAsset(message.path);
        return;
    }
  };
  /** エディタの見えている範囲が変わったとき、自分が動かした通知でなければ、設定がオンのときに先頭の行を `scrollToLine` で送信する */
  const syncFromEditor = (range: { start: number; end: number }): void => {
    const configuration = workspace.getConfiguration("mdmark", fileUri);
    const settings = readSettings((key) => configuration.get(key));
    if (!settings.scrollPreviewWithEditor) {
      return;
    }
    if (!scrollGuard.takeVisibleRange(range)) {
      return;
    }
    void post({ type: "scrollToLine", line: range.start });
  };
  /** 新しい `id` で `inspect` を送信し、`inspected` を受けたら解決する（テストのときだけ呼ばれる）。`play` は `inspect` に指定する */
  const inspect = ({
    selector,
    play = false,
  }: {
    selector: string;
    play?: boolean;
  }): Promise<InspectedElement[]> => {
    const id = nextInspectId;
    nextInspectId += 1;
    const limitMs = play ? INSPECT_LONG_TIMEOUT_MS : INSPECT_TIMEOUT_MS;
    return new Promise((...[resolve, reject]) => {
      const timeout = setTimeout(() => {
        pendingInspects.delete(id);
        reject(
          new Error(
            `inspect の応答が ${String(limitMs / 1000)} 秒以内に来ない: ${selector}`,
          ),
        );
      }, limitMs);
      pendingInspects.set(id, (elements) => {
        clearTimeout(timeout);
        resolve(elements);
      });
      void post({ type: "inspect", id, selector, play });
    });
  };
  /** `inspect` と同じ番号の列の新しい `id` で `axe` を送信し、`axed` を受けたら解決する（テストのときだけ呼ばれる） */
  const audit = (): Promise<AxeViolation[]> => {
    const id = nextInspectId;
    nextInspectId += 1;
    return new Promise((...[resolve, reject]) => {
      const timeout = setTimeout(() => {
        pendingAudits.delete(id);
        reject(
          new Error(
            `axe の応答が ${String(INSPECT_LONG_TIMEOUT_MS / 1000)} 秒以内に来ない`,
          ),
        );
      }, INSPECT_LONG_TIMEOUT_MS);
      pendingAudits.set(id, (violations) => {
        clearTimeout(timeout);
        resolve(violations);
      });
      void post({ type: "axe", id });
    });
  };

  document = documentOption;
  fileUri =
    originalOption === undefined
      ? documentOption.uri
      : Uri.file(documentOption.uri.fsPath);
  webviewPanel.webview.onDidReceiveMessage((message: WebviewMessage) => {
    void handleMessage(message);
  });
  webviewPanel.onDidDispose(() => {
    disposed = true;
    clearTimeout(timer);
  });

  return {
    get watched() {
      return watched;
    },
    set watched(value: string[]) {
      watched = value;
    },
    /** 描く Markdown の切り替えに失敗したままか */
    get switchFailed(): boolean {
      return switchFailed;
    },
    /** パネルが表に出ているか */
    get visible(): boolean {
      return webviewPanel.visible;
    },
    /** パネルにフォーカスがあるか */
    get active(): boolean {
      return webviewPanel.active;
    },
    /** 対象の Markdown の URI（差分のパネルは変更後の URI） */
    get uri(): Uri {
      return document.uri;
    },
    /** 設定のスコープ・設定ファイルの基準のフォルダを決める URI */
    get scope(): Uri {
      return fileUri;
    },
    reveal,
    show,
    switchDocument,
    applyZoom,
    load,
    reloadConfig,
    applyConfigChange,
    scheduleRender,
    renderNow,
    readsInclude,
    handleMessage,
    syncFromEditor,
    inspect,
    audit,
  };
};

/** 1 つのパネル。差分でないパネルは描く Markdown を替えられる。読み込むバージョンと設定を決めて HTML を入れ、Webview とメッセージをやり取りし、再描画の待ちを 1 つだけ持つ */
export type PreviewPanel = ReturnType<typeof createPreviewPanel>;

/** タブのタイトルに出す Markdown のファイル名 */
export const uriBaseName = (document: TextDocument): string =>
  document.uri.path.split("/").at(-1) ?? document.uri.path;
