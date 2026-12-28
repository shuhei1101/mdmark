import { useEffect, useRef, useState } from "react";
import type { HostMessage } from "../../../../messages.ts";
import { responseLimit } from "../../../../settings.ts";
import type {
  PreviewState,
  VsCodeApi,
} from "../../../shared/adapters/vscode-api.ts";
import { ConfigBand } from "../../../shared/components/config-band.tsx";
import {
  PreviewStatus,
  type PreviewStatusState,
} from "../../../shared/components/preview-status.tsx";
import { applyAssetUrls, collectAssetPaths } from "./assets.ts";
import type { PreviewBoot } from "./boot.ts";
import type { DocumentView } from "./document-view.ts";
import { useDocumentView } from "./hooks/use-document-view.ts";
import { useHostMessages } from "./hooks/use-host-messages.ts";
import { useLinkClicks } from "./hooks/use-link-clicks.ts";
import { useLoadMdmark } from "./hooks/use-load-mdmark.ts";
import { useMediaErrors } from "./hooks/use-media-errors.ts";
import { saveState, useScrollSync } from "./hooks/use-scroll-sync.ts";
import {
  type ImportModule,
  loadMdmark,
  type Mdmark,
  registerExtensions,
} from "./load-mdmark.ts";

/** 文書の代わりに出す状態の表示 */
type StatusView = { state: PreviewStatusState; version?: string };

/** プレビューの画面の props */
export type PanelScreenProps = {
  /** パネルの始め方 */
  boot: PreviewBoot;
  /** VS Code の Webview の API */
  api: VsCodeApi;
  /** 保存した状態。最初の `render` の `uri` が同じときだけ、その行へ戻す */
  savedState?: PreviewState;
  /** 配布物を読み込む関数（ストーリーと単体テストが代役を指定する） */
  load?: (url: string) => Promise<Mdmark>;
  /** 拡張を読み込む関数（単体テストが代役を指定する） */
  importModule?: ImportModule;
};

/** 帯に出す読み込めない設定ファイル */
type ConfigErrorView = { path: string; line?: number; settingKey?: string };

/** 配布物を読み込まずに出す状態が始め方にあるか */
const isUndecidable = (boot: PreviewBoot): boolean =>
  boot.status === "versionUndecidable" ||
  (boot.distJs === undefined && boot.status !== "versionPending");

/** 始め方のバージョンを添えた状態の表示 */
const statusWithVersion = ({
  state,
  version,
}: {
  state: PreviewStatusState;
  version: string | undefined;
}): StatusView => (version === undefined ? { state } : { state, version });

/** `render` で描いた後、相対パスの画像・動画・音声を拡張機能に Webview の URL へ解決させる */
const requestAssets = ({
  boot,
  api,
  assetsId,
}: {
  boot: PreviewBoot;
  api: VsCodeApi;
  assetsId: { current: number };
}): void => {
  const paths = collectAssetPaths(boot.root);
  if (paths.length > 0) {
    assetsId.current += 1;
    api.postMessage({ type: "resolveAssets", id: assetsId.current, paths });
  }
};

/** テストのときだけ、調べた要素か axe の違反を同じ `id` で返却する */
const answerTest = ({
  view,
  api,
  message,
}: {
  view: DocumentView;
  api: VsCodeApi;
  message: Extract<HostMessage, { type: "inspect" | "axe" }>;
}): Promise<void> =>
  message.type === "inspect"
    ? view
        .inspect({ selector: message.selector, play: message.play })
        .then((elements) => {
          api.postMessage({ type: "inspected", id: message.id, elements });
        })
    : view.audit().then((violations) => {
        api.postMessage({ type: "axed", id: message.id, violations });
      });

/** `configError` から帯に出す読み込めない設定ファイルを作る */
const configErrorOf = (
  message: Extract<HostMessage, { type: "configError" }>,
): ConfigErrorView => ({
  path: message.path,
  ...(message.line === undefined ? {} : { line: message.line }),
  ...(message.settingKey === undefined
    ? {}
    : { settingKey: message.settingKey }),
});

/** `theme` の CSS の `link` の `href` を替える（再描画しない） */
const replaceThemeHref = (href: string): void => {
  document.getElementById("mdmark-theme")?.setAttribute("href", href);
};

/** テストのときだけ、`document` の CSP の違反を数えて html 要素の `data-mdmark-csp-violations` に記載し、後始末で受け取りを解除する */
const useCspViolations = (test: boolean): void => {
  useEffect(() => {
    if (!test) {
      return;
    }
    const root = document.documentElement;
    let count = 0;
    root.dataset["mdmarkCspViolations"] = "0";
    const onViolation = (): void => {
      count += 1;
      root.dataset["mdmarkCspViolations"] = String(count);
    };
    document.addEventListener("securitypolicyviolation", onViolation);
    return () => {
      document.removeEventListener("securitypolicyviolation", onViolation);
    };
  }, [test]);
};

/** 状態の表示・帯・描く先の要素を並べ、配布物の読み込み・拡張機能のメッセージ・スクロール・リンクをつなぐ */
export const PanelScreen = ({
  boot,
  api,
  savedState,
  load = loadMdmark,
  importModule,
}: PanelScreenProps) => {
  const [status, setStatus] = useState<StatusView | undefined>(() =>
    isUndecidable(boot) ? { state: "versionUndecidable" } : undefined,
  );
  const [configError, setConfigError] = useState<ConfigErrorView | undefined>();
  // メッセージの処理と読み込みの結果の処理で投げた例外。次の描画で投げて Error Boundary へ指定する
  const [failure, setFailure] = useState<{ error: unknown } | undefined>();
  if (failure !== undefined) {
    throw failure.error;
  }
  const { view, documentRef } = useDocumentView(
    savedState === undefined
      ? { root: boot.root }
      : { root: boot.root, saved: savedState },
  );
  // 最初の `rendered` を送信したか、描けない理由を出したか
  const settled = useRef(isUndecidable(boot));
  // 最後に送信した `resolveAssets` の番号
  const assetsId = useRef(0);

  /** 処理を呼び、投げた例外を Error Boundary へ指定する */
  const run = (handle: () => void): void => {
    try {
      handle();
    } catch (error) {
      setFailure({ error });
    }
  };

  /** 描く。差分のパネルで配布物が差分の色分けに対応しないときは、描かずに理由を出す */
  const render = (message: Extract<HostMessage, { type: "render" }>): void => {
    settled.current = true;
    if (message.previous !== undefined && !view.supportsDiff()) {
      setStatus(
        statusWithVersion({ state: "diffUnsupported", version: boot.version }),
      );
      api.postMessage({ type: "loadFailed", reason: "diffUnsupported" });
      return;
    }
    view.render(message);
    setStatus(undefined);
    api.postMessage({ type: "rendered", uri: message.uri });
    saveState({ view, api });
    requestAssets({ boot, api, assetsId });
  };

  /** 最後に送信した `resolveAssets` への回答だけを適用する */
  const applyResolvedAssets = (
    message: Extract<HostMessage, { type: "assetsResolved" }>,
  ): void => {
    if (message.id === assetsId.current) {
      applyAssetUrls({ root: boot.root, urls: message.urls });
    }
  };

  /** テストの起動のときだけ、テストからの問い合わせに回答する */
  const answerTestMessage = (
    message: Extract<HostMessage, { type: "inspect" | "axe" }>,
  ): void => {
    if (boot.test) {
      answerTest({ view, api, message }).catch((error: unknown) => {
        setFailure({ error });
      });
    }
  };

  const onMessage = (message: HostMessage): void => {
    switch (message.type) {
      case "render":
        render(message);
        return;
      case "assetsResolved":
        applyResolvedAssets(message);
        return;
      case "scrollToLine":
        view.scrollToLine(message.line);
        return;
      case "zoom":
        view.setZoom(message.level);
        return;
      case "configError":
        setConfigError(configErrorOf(message));
        return;
      case "configOk":
        setConfigError(undefined);
        return;
      case "theme":
        replaceThemeHref(message.href);
        return;
      case "inspect":
      case "axe":
        answerTestMessage(message);
        return;
      default:
        // MSW の Service Worker など、拡張機能以外が送信するメッセージは処理しない
        return;
    }
  };

  useCspViolations(boot.test);
  useLinkClicks(api);
  useScrollSync({ view, api });
  useMediaErrors(boot.root);
  useHostMessages((message) => {
    run(() => {
      onMessage(message);
    });
  });
  const limit = responseLimit({ responseSec: boot.timeoutSec });
  useLoadMdmark({
    distJs: boot.status === undefined ? boot.distJs : undefined,
    distCss: boot.distCss,
    pending: boot.status === "versionPending",
    startedAt: boot.startedAt,
    limit,
    load,
    onLoaded: (mdmark) => {
      registerExtensions({
        mdmark,
        urls: boot.extensions,
        limit,
        onTimeout: (url) => {
          api.postMessage({ type: "extensionTimedOut", url });
        },
        importModule,
      })
        .then(() => {
          run(() => {
            view.useMdmark(mdmark);
            api.postMessage({ type: "ready" });
          });
        })
        .catch((error: unknown) => {
          setFailure({ error });
        });
    },
    onFailed: ({ reason, timedOut }) => {
      run(() => {
        settled.current = true;
        setStatus(statusWithVersion({ state: reason, version: boot.version }));
        api.postMessage({
          type: "loadFailed",
          reason,
          ...(timedOut ? { timedOut } : {}),
        });
      });
    },
    onSlow: () => {
      // 1 秒未満で描き終えるときに読み込み中が一瞬だけ出ないよう、待ってから出す
      if (!settled.current) {
        setStatus({ state: "loading" });
      }
    },
  });

  return (
    <>
      {status !== undefined && (
        <PreviewStatus
          state={status.state}
          {...(status.version === undefined ? {} : { version: status.version })}
          onReload={() => {
            api.postMessage({ type: "reload" });
          }}
        />
      )}
      {configError !== undefined &&
        (configError.line === undefined ? (
          <ConfigBand
            path={configError.path}
            settingKey={configError.settingKey ?? ""}
            onOpenConfig={() => {
              api.postMessage({ type: "openConfig" });
            }}
          />
        ) : (
          <ConfigBand
            path={configError.path}
            line={configError.line}
            onOpenConfig={() => {
              api.postMessage({ type: "openConfig" });
            }}
          />
        ))}
      <div ref={documentRef} hidden={status !== undefined} />
    </>
  );
};
