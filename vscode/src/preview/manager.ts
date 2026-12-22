import { basename, dirname, relative } from "node:path";
import {
  type FileSystemWatcher,
  RelativePattern,
  TabInputTextDiff,
  type TextDocument,
  type TextEditor,
  type TextEditorVisibleRangesChangeEvent,
  Uri,
  ViewColumn,
  window,
  workspace,
} from "vscode";
import { CONFIG_FILE } from "../../../src/config-files.ts";
import { type ExtensionDeps, PREVIEW_ZOOM_KEY } from "../deps.ts";
import type { AxeViolation, InspectedElement } from "../messages.ts";
import { readSettings } from "../settings.ts";
import { baseDirOf } from "../workspace.ts";
import { panelKey, pickDiffTarget } from "./diff-target.ts";
import { shouldFollowEditor } from "./follow.ts";
import { createPreviewPanel, type PreviewPanel, uriBaseName } from "./panel.ts";
import { nextZoom, normalizeZoom, type ZoomAction } from "./zoom.ts";

/** `window.createWebviewPanel` に指定する viewType */
export const VIEW_TYPE = "mdmark.preview";

/** 開く列 */
export type OpenColumn = ViewColumn.Beside | ViewColumn.Active;

/** 変わった設定ファイルか、設定の変更 */
export type ConfigChange =
  | { kind: "file"; path: string }
  | {
      kind: "setting";
      affects: (args: { section: string; scope: Uri }) => boolean;
    };

/** アクティブなタブが差分ビューなら、変更前と変更後の URI を返却する */
const activeDiffTab = ():
  | { original: string; modified: string }
  | undefined => {
  const input = window.tabGroups.activeTabGroup.activeTab?.input;
  return input instanceof TabInputTextDiff
    ? {
        original: input.original.toString(),
        modified: input.modified.toString(),
      }
    : undefined;
};

/** 差分でない `PreviewPanel` を 1 つと、変更前と変更後の URI の組ごとに差分の `PreviewPanel` を持ち、コマンドの対象を決め、エディタ・設定・設定ファイルの変更をパネルへ振り分ける。差分でないパネルをアクティブなエディタに追従させ、倍率を全てのパネルへ適用する */
export const createPreviewManager = ({
  deps: depsOption,
  onPanelsChange: onPanelsChangeOption,
}: {
  deps: ExtensionDeps;
  onPanelsChange?: () => void;
}) => {
  /** キーのパネルがあれば表に出す。差分でないパネルは文書に替えて開く列へ、差分のパネルは今の列のまま出す。パネルが無ければ false */
  const showExisting = async ({
    key,
    document,
    column,
  }: {
    key: string | undefined;
    document: TextDocument;
    column: OpenColumn;
  }): Promise<boolean> => {
    if (key === undefined) {
      if (preview === undefined) {
        return false;
      }
      lastActive = preview;
      // reveal に ViewColumn.Active を指定してもパネルは今の列から移らないため、アクティブなタブグループの列に解決する
      await preview.show({
        document,
        column:
          column === ViewColumn.Active
            ? window.tabGroups.activeTabGroup.viewColumn
            : column,
      });
      return true;
    }
    const existing = diffPanels.get(key);
    if (existing === undefined) {
      return false;
    }
    lastActive = existing;
    existing.reveal();
    return true;
  };
  /** 変更がこのパネルの Markdown に影響するか */
  const affects = ({
    change,
    panel,
  }: {
    change: ConfigChange;
    panel: PreviewPanel;
  }): boolean => {
    if (change.kind === "setting") {
      return (
        change.affects({ section: "mdmark.configPath", scope: panel.scope }) ||
        change.affects({
          section: "mdmark.preview.theme",
          scope: panel.scope,
        }) ||
        change.affects({ section: "mdmark.colorTheme", scope: panel.scope })
      );
    }
    if (panel.watched.includes(change.path)) {
      return true;
    }
    // まだ重ねていない上のフォルダの設定ファイルが作られた・変わった
    if (basename(change.path) !== CONFIG_FILE) {
      return false;
    }
    const rel = relative(dirname(change.path), panel.scope.fsPath);
    return !rel.startsWith("..");
  };
  /** 各パネルの `watched` の和に合わせて、ファイルごとの `FileSystemWatcher` を張り替える。ワークスペースの中の `mdmark.config.yaml` は拡張機能の入口の見張りに任せる（1 回の保存で 2 回当てない） */
  const syncWatchers = (): void => {
    const wanted = new Set(
      panels()
        .flatMap((panel) => panel.watched)
        .filter(
          (path) =>
            basename(path) !== CONFIG_FILE ||
            workspace.getWorkspaceFolder(Uri.file(path)) === undefined,
        ),
    );
    for (const [path, watcher] of watchers) {
      if (!wanted.has(path)) {
        watcher.dispose();
        watchers.delete(path);
      }
    }
    for (const path of wanted) {
      if (watchers.has(path)) {
        continue;
      }
      const watcher = workspace.createFileSystemWatcher(
        new RelativePattern(Uri.file(dirname(path)), basename(path)),
      );
      const notify = () => {
        handleConfigChange({ kind: "file", path });
      };
      watcher.onDidCreate(notify);
      watcher.onDidChange(notify);
      watcher.onDidDelete(notify);
      watchers.set(path, watcher);
    }
  };
  /** 差分でないパネル。開いている間は 1 つだけで、アクティブなエディタの Markdown を描く */
  let preview: PreviewPanel | undefined;
  /** パネルのキー（変更前と変更後の組）→ 差分のパネル */
  const diffPanels = new Map<string, PreviewPanel>();
  /** 拡張機能の共通の依存 */
  const deps: ExtensionDeps = depsOption;
  /** パネルの数が変わったときに呼ぶ関数 */
  const onPanelsChange: () => void = onPanelsChangeOption ?? (() => {});
  /** 最後に表に出たパネル */
  let lastActive: PreviewPanel | undefined;
  /** 見張るファイル → その `FileSystemWatcher`（各パネルの `watched` の和） */
  const watchers = new Map<string, FileSystemWatcher>();
  /** 今の倍率。`globalState` は保存先にだけ使う（`globalState.update` の後に、前に記載した値がメインのプロセスから遅れて届き、`globalState.get` が更新前の値を返却することがあるため） */
  let zoom: number;
  /** `globalState` に保持した倍率を今の倍率にもう一度読み込む（テストのときに `globalState` へ直接記載した後に呼ぶ） */
  const reloadZoom = (): void => {
    zoom = normalizeZoom(deps.context.globalState.get(PREVIEW_ZOOM_KEY));
  };
  /** 開いている全てのパネル */
  const panels = (): PreviewPanel[] => {
    return [
      ...(preview === undefined ? [] : [preview]),
      ...diffPanels.values(),
    ];
  };
  /** 指定された URI、無ければフォーカスのある mdmark のプレビューの Markdown、無ければアクティブなエディタの文書を返却する */
  const targetUri = (uri: Uri | undefined): Uri | undefined => {
    if (uri !== undefined) {
      return uri;
    }
    const focused = panels().find((panel) => panel.active);
    return focused?.uri ?? window.activeTextEditor?.document.uri;
  };
  /** プレビューする Markdown（差分ビューのときは変更前と変更後）を開く。Markdown でなければ `undefined` */
  const openMarkdown = async ({
    uri,
    diff,
  }: {
    uri: Uri | undefined;
    diff: { original: string; modified: string } | undefined;
  }): Promise<
    { document: TextDocument; original?: TextDocument } | undefined
  > => {
    if (diff === undefined) {
      const target = targetUri(uri);
      if (target === undefined) {
        return undefined;
      }
      const document = await workspace.openTextDocument(target);
      return document.languageId === "markdown" ? { document } : undefined;
    }
    const [original, document] = await Promise.all([
      workspace.openTextDocument(Uri.parse(diff.original)),
      workspace.openTextDocument(Uri.parse(diff.modified)),
    ]);
    if (
      original.languageId !== "markdown" ||
      document.languageId !== "markdown"
    ) {
      return undefined;
    }
    return { document, original };
  };
  /** プレビューを開く。差分ビューのときは変更後の文書を色分けする差分のパネルを開き、同じ組の差分のパネルがあれば今の列のまま表に出す。差分でなければ、差分でないパネルがあればその Markdown に替えて開く列へ表に出す。どちらもパネルが無ければ作って読み込ませる */
  const open = async ({
    uri,
    column,
  }: {
    uri?: Uri | undefined;
    column: OpenColumn;
  }): Promise<void> => {
    const diff = pickDiffTarget({
      tab: activeDiffTab(),
      uri: uri?.toString(),
    });
    const opened = await openMarkdown({ uri, diff });
    if (opened === undefined) {
      return;
    }
    const { document, original } = opened;
    const key =
      diff === undefined
        ? undefined
        : panelKey({ uri: document.uri.toString(), original: diff.original });
    if (await showExisting({ key, document, column })) {
      return;
    }
    const folder = baseDirOf(
      original === undefined ? document.uri : Uri.file(document.uri.fsPath),
    );
    const webviewPanel = window.createWebviewPanel(
      VIEW_TYPE,
      `${original === undefined ? "プレビュー" : "差分プレビュー"} ${uriBaseName(document)}`,
      column,
      {
        enableScripts: true,
        retainContextWhenHidden: false,
        localResourceRoots: [
          Uri.file(folder),
          Uri.joinPath(deps.context.extensionUri, "media"),
        ],
      },
    );
    const panel = createPreviewPanel({
      webviewPanel,
      document,
      ...(original === undefined ? {} : { original }),
      deps: deps,
      zoom: () => zoom,
      onWatchedChange: () => {
        syncWatchers();
      },
    });
    if (key === undefined) {
      preview = panel;
    } else {
      diffPanels.set(key, panel);
    }
    lastActive = panel;
    webviewPanel.onDidChangeViewState((event) => {
      if (event.webviewPanel.active) {
        lastActive = panel;
      }
    });
    webviewPanel.onDidDispose(() => {
      if (key === undefined) {
        preview = undefined;
      } else {
        diffPanels.delete(key);
      }
      syncWatchers();
      if (lastActive === panel) {
        lastActive = undefined;
      }
      onPanelsChange();
    });
    onPanelsChange();
    await panel.load();
  };
  /** 対象のパネルを再読み込みする。フォーカスのあるパネル、無ければ差分でないパネル。差分でないパネルは、指定された対象の Markdown が描いている Markdown と違えば先にその Markdown に替える。パネルが無ければ何もしない */
  const refresh = async (uri?: Uri): Promise<void> => {
    const focused = panels().find((panel) => panel.active);
    if (focused !== undefined) {
      await focused.load();
      return;
    }
    const panel = preview;
    if (panel === undefined) {
      return;
    }
    const target = targetUri(uri);
    if (target !== undefined && target.toString() !== panel.uri.toString()) {
      const document = await workspace.openTextDocument(target);
      if (document.languageId === "markdown") {
        await panel.switchDocument(document);
      }
    }
    await panel.load();
  };
  /** アクティブなエディタの Markdown へ、差分でないパネルが描く Markdown を替える。替えられなければ例外を投げずにログに出力する（待つ間にパネルが閉じられたときは出力しない） */
  const handleActiveEditor = async (
    editor: TextEditor | undefined,
  ): Promise<void> => {
    const panel = preview;
    if (editor === undefined || panel === undefined) {
      return;
    }
    const input = window.tabGroups.activeTabGroup.activeTab?.input;
    const follow = shouldFollowEditor({
      languageId: editor.document.languageId,
      uri: editor.document.uri.toString(),
      current: panel.uri.toString(),
      diffOriginal:
        input instanceof TabInputTextDiff
          ? input.original.toString()
          : undefined,
      switchFailed: panel.switchFailed,
    });
    if (!follow) {
      return;
    }
    try {
      await panel.switchDocument(editor.document);
    } catch (error) {
      if (preview !== panel) {
        return;
      }
      deps.log.error(
        "描く Markdown を替えられない",
        editor.document.uri.fsPath,
        error instanceof Error ? error : String(error),
      );
    }
  };
  /** 移す先の倍率を今の倍率にして `globalState` に保持し、全てのパネルへ適用する。パネルが無いか移す段階が無ければ何もしない */
  const changeZoom = async (action: ZoomAction): Promise<void> => {
    const list = panels();
    if (list.length === 0) {
      return;
    }
    const level = nextZoom({ level: zoom, action });
    if (level === undefined) {
      return;
    }
    zoom = level;
    for (const panel of list) {
      panel.applyZoom(level);
    }
    await deps.context.globalState.update(PREVIEW_ZOOM_KEY, level);
  };
  /** Markdown（差分のパネルは変更後）の URI が指定した URI と同じパネルを全て返却する。通常のパネルと差分のパネルの両方が該当する。変更前の文書は該当しない */
  const findPanels = (uri: Uri): PreviewPanel[] => {
    return panels().filter((panel) => panel.uri.toString() === uri.toString());
  };
  /** 文書の変更を、その Markdown のパネルへ指定する。`liveUpdate` が `true` なら変更で待ちを始め、`false` なら保存で待たずに送信する */
  const handleDocumentChange = (event: {
    document: TextDocument;
    saved: boolean;
  }): void => {
    // 取り込んでいるファイルを保存したパネルは、再読み込みした取り込む文書で再描画する
    if (event.saved) {
      for (const panel of panels()) {
        if (panel.readsInclude(event.document.uri.fsPath)) {
          panel.renderNow();
        }
      }
    }
    for (const panel of findPanels(event.document.uri)) {
      const configuration = workspace.getConfiguration("mdmark", panel.scope);
      const settings = readSettings((key) => configuration.get(key));
      if (settings.liveUpdate && !event.saved) {
        panel.scheduleRender();
      } else if (!settings.liveUpdate && event.saved) {
        panel.renderNow();
      }
    }
  };
  /** 設定ファイルの作成・変更・削除と、`mdmark.configPath`・`mdmark.preview.theme`・`mdmark.colorTheme` の変更を受け、影響するパネルに設定を再読み込みさせて待たずに送信させる。`libraries` の origin の集まりが CSP に入れたものと違うパネルは、HTML をもう一度入れる */
  const handleConfigChange = (change: ConfigChange): void => {
    for (const panel of panels()) {
      if (!affects({ change, panel })) {
        continue;
      }
      void panel.applyConfigChange(
        change.kind === "file" ? change.path : undefined,
      );
    }
  };
  /** エディタの見えている範囲を、その文書のパネルに指定する */
  const handleVisibleRanges = (
    event: TextEditorVisibleRangesChangeEvent,
  ): void => {
    const range = event.visibleRanges[0];
    if (range === undefined) {
      return;
    }
    for (const panel of findPanels(event.textEditor.document.uri)) {
      panel.syncFromEditor({ start: range.start.line, end: range.end.line });
    }
  };
  /** 最後に表に出たパネルの要素を調べる（テストのときだけ `activate` が返却する） */
  const inspectPreview = async ({
    selector,
    play = false,
  }: {
    selector: string;
    play?: boolean;
  }): Promise<InspectedElement[]> => {
    const panel = lastActive;
    if (panel === undefined) {
      throw new Error("開いているプレビューが無い");
    }
    return panel.inspect({ selector, play });
  };
  /** 最後に表に出たパネルを axe で検査する（テストのときだけ `activate` が返却する） */
  const auditPreview = async (): Promise<AxeViolation[]> => {
    const panel = lastActive;
    if (panel === undefined) {
      throw new Error("開いているプレビューが無い");
    }
    return panel.audit();
  };

  zoom = normalizeZoom(deps.context.globalState.get(PREVIEW_ZOOM_KEY));

  return {
    reloadZoom,
    /** 開いているパネルの数 */
    get count(): number {
      return panels().length;
    },
    targetUri,
    open,
    refresh,
    handleActiveEditor,
    changeZoom,
    handleDocumentChange,
    handleConfigChange,
    handleVisibleRanges,
    inspectPreview,
    auditPreview,
  };
};

/** 差分でない `PreviewPanel` を 1 つと、変更前と変更後の URI の組ごとに差分の `PreviewPanel` を持ち、コマンドの対象を決め、エディタ・設定・設定ファイルの変更をパネルへ振り分ける。差分でないパネルをアクティブなエディタに追従させ、倍率を全てのパネルへ適用する */
export type PreviewManager = ReturnType<typeof createPreviewManager>;
