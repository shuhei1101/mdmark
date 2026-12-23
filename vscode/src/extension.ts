import { dirname } from "node:path";
import {
  commands,
  type ExtensionContext,
  ExtensionMode,
  type FileSystemWatcher,
  type Uri,
  ViewColumn,
  window,
  workspace,
} from "vscode";
import { CONFIG_FILE } from "../../src/config-files.ts";
import { isRecord } from "../../src/shared/narrow.logic.ts";
import { openConfigFile } from "./config-file.ts";
import { type ExtensionDeps, PREVIEW_ZOOM_KEY } from "./deps.ts";
import { type ExportMode, exportMarkdown } from "./export/export.ts";
import type { Logger } from "./log.ts";
import type { AxeViolation, InspectedElement } from "./messages.ts";
import { DIST_BASE } from "./preview/html.ts";
import { createPreviewManager } from "./preview/manager.ts";
import { readSettings } from "./settings.ts";
import { REGISTRY_URL } from "./version.ts";
import { baseDirOf } from "./workspace.ts";

/** テストのときの戻り値: 結合テストが Webview の DOM を確認するインターフェース */
export type TestApi = {
  /** 最後に表に出たパネルの要素を調べる */
  inspectPreview: (args: {
    selector: string;
    play?: boolean;
  }) => Promise<InspectedElement[]>;
  /** 最後に表に出たパネルを axe で検査する */
  auditPreview: () => Promise<AxeViolation[]>;
  /** `globalState` の `mdmark.previewZoom` に記載した値をそのまま返却する（空なら `undefined`） */
  readPreviewZoom: () => unknown;
  /** `globalState` の `mdmark.previewZoom` に値をそのまま記載し（`undefined` は削除する）、`PreviewManager` の今の倍率にもう一度読み込む。開いているパネルへ `zoom` を送信しない */
  writePreviewZoom: (value: unknown) => Promise<void>;
  /** コンテキストキー `mdmark.previewOpen` に最後に入れた値（まだ入れていなければ `false`） */
  isPreviewOpen: () => boolean;
};

/** パネルが 1 つ以上開いているかを記載するコンテキストキー */
const PREVIEW_OPEN_CONTEXT = "mdmark.previewOpen";

/** テストのときだけ読み込む、配布物の配信元と dist-tags の取得先を差し替える環境変数 */
const DIST_BASE_ENV = "MDMARK_VSCODE_DIST_BASE";
const REGISTRY_URL_ENV = "MDMARK_VSCODE_REGISTRY_URL";

/** コマンドの引数の URI。エディタのタイトルのボタンからは VS Code が文書の URI を指定する */
/** コマンドの引数が `Uri` か（`fsPath` を持つオブジェクトか） */
const isUri = (value: unknown): value is Uri =>
  isRecord(value) && typeof value["fsPath"] === "string";

const uriArgument = (value: unknown): Uri | undefined => {
  return isUri(value) ? value : undefined;
};

/** ワークスペースの全ての `mdmark.config.yaml` の作成・変更・削除を見張る（パネルごとの見張るファイルは `PreviewManager` が張る） */
const watchConfigFiles = (
  onChange: (path: string) => void,
): FileSystemWatcher => {
  const watcher = workspace.createFileSystemWatcher(`**/${CONFIG_FILE}`);
  const notify = (uri: Uri) => {
    onChange(uri.fsPath);
  };
  watcher.onDidCreate(notify);
  watcher.onDidChange(notify);
  watcher.onDidDelete(notify);
  return watcher;
};

/** コマンドと VS Code の通知を登録し、テストのときだけ `TestApi` を返却する */
export const activate = (context: ExtensionContext): TestApi | undefined => {
  const test = context.extensionMode === ExtensionMode.Test;
  const output = window.createOutputChannel("mdmark", { log: true });
  const log: Logger = output;
  const deps: ExtensionDeps = {
    context,
    distBase: (test ? process.env[DIST_BASE_ENV] : undefined) ?? DIST_BASE,
    registryUrl:
      (test ? process.env[REGISTRY_URL_ENV] : undefined) ?? REGISTRY_URL,
    test,
    log,
  };
  // コンテキストキー `mdmark.previewOpen` に最後に入れた値
  let previewOpen = false;
  const manager = createPreviewManager({
    deps,
    onPanelsChange: () => {
      previewOpen = manager.count > 0;
      void commands.executeCommand(
        "setContext",
        PREVIEW_OPEN_CONTEXT,
        previewOpen,
      );
    },
  });
  /** 書き出すコマンドの本体: 対象の Markdown を開いて書き出す。`export` のときのみ、書き出した HTML を返却する */
  const exportCommand = (mode: ExportMode) => async (uri?: unknown) => {
    const target = manager.targetUri(uriArgument(uri));
    if (target === undefined) {
      return undefined;
    }
    const document = await workspace.openTextDocument(target);
    if (document.languageId !== "markdown") {
      return undefined;
    }
    const exported = await exportMarkdown({ document, mode, deps });
    return mode === "export" ? exported : undefined;
  };
  context.subscriptions.push(
    output,
    commands.registerCommand("mdmark.openPreviewToSide", (uri?: unknown) =>
      manager.open({ uri: uriArgument(uri), column: ViewColumn.Beside }),
    ),
    commands.registerCommand("mdmark.openPreview", (uri?: unknown) =>
      manager.open({ uri: uriArgument(uri), column: ViewColumn.Active }),
    ),
    commands.registerCommand("mdmark.refreshPreview", (uri?: unknown) =>
      manager.refresh(uriArgument(uri)),
    ),
    commands.registerCommand("mdmark.preview.zoomIn", () =>
      manager.changeZoom("in"),
    ),
    commands.registerCommand("mdmark.preview.zoomOut", () =>
      manager.changeZoom("out"),
    ),
    commands.registerCommand("mdmark.preview.zoomReset", () =>
      manager.changeZoom("reset"),
    ),
    commands.registerCommand("mdmark.openConfig", async (uri?: unknown) => {
      const target = manager.targetUri(uriArgument(uri));
      const scope = target ?? workspace.workspaceFolders?.[0]?.uri;
      const configuration = workspace.getConfiguration("mdmark", scope);
      const settings = readSettings((key) => configuration.get(key));
      const baseDir =
        target !== undefined
          ? baseDirOf(target)
          : (workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd());
      await openConfigFile({
        cwd: target !== undefined ? dirname(target.fsPath) : baseDir,
        configPath: settings.configPath,
        baseDir,
        log,
      });
    }),
    commands.registerCommand("mdmark.openSettings", () =>
      commands.executeCommand(
        "workbench.action.openSettings",
        `@ext:${context.extension.id}`,
      ),
    ),
    commands.registerCommand("mdmark.exportHtml", exportCommand("export")),
    commands.registerCommand("mdmark.openInBrowser", exportCommand("browser")),
    commands.registerCommand("mdmark.printToPdf", exportCommand("print")),
    workspace.onDidChangeTextDocument((event) => {
      manager.handleDocumentChange({ document: event.document, saved: false });
    }),
    workspace.onDidSaveTextDocument((document) => {
      manager.handleDocumentChange({ document, saved: true });
    }),
    workspace.onDidChangeConfiguration((event) => {
      manager.handleConfigChange({
        kind: "setting",
        affects: ({ section, scope }) =>
          event.affectsConfiguration(section, scope),
      });
    }),
    window.onDidChangeTextEditorVisibleRanges((event) => {
      manager.handleVisibleRanges(event);
    }),
    window.onDidChangeActiveTextEditor((editor) => {
      void manager.handleActiveEditor(editor);
    }),
    watchConfigFiles((path) => {
      manager.handleConfigChange({ kind: "file", path });
    }),
  );
  if (!test) {
    return undefined;
  }
  return {
    inspectPreview: (args) => manager.inspectPreview(args),
    auditPreview: () => manager.auditPreview(),
    readPreviewZoom: () => context.globalState.get(PREVIEW_ZOOM_KEY),
    writePreviewZoom: async (value) => {
      await context.globalState.update(PREVIEW_ZOOM_KEY, value);
      manager.reloadZoom();
    },
    isPreviewOpen: () => previewOpen,
  };
};
