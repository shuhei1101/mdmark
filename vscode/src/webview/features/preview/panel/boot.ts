import {
  DEFAULT_TIMEOUTS_SEC,
  isTimeoutSec,
} from "../../../../../../src/shared/timeout.logic.ts";
import type {
  PreviewState,
  VsCodeApi,
} from "../../../shared/adapters/vscode-api.ts";

/** 描く先を包む要素の `data-*` に配置された、パネルの始め方 */
export type PreviewBoot = {
  /** 描く先を包む要素。React の木を描く場所で、配色の class を付ける */
  root: HTMLElement;
  /** 読み込む配布物の `index.js` の URL。バージョンを決められないときは持たない */
  distJs: string | undefined;
  /** 読み込む配布物の `index.css` の URL。バージョンを決められないときは持たない */
  distCss: string | undefined;
  /** 読み込むバージョン（描けない理由に出す） */
  version: string | undefined;
  /** 配布物を読み込まずに出す状態。`versionPending` は registry の応答を待つ間 */
  status: "versionUndecidable" | "versionPending" | undefined;
  /** 拡張機能が待ち始めた時刻（ミリ秒） */
  startedAt: number;
  /** 配布物と拡張の応答を待つ上限の秒数 */
  timeoutSec: number;
  /** `mdmark.configPath` の記載したままの値（帯に出す） */
  configPath: string;
  /** まとめた `extensions` の Webview で読み込める URL（`data-extensions` の JSON の配列） */
  extensions: string[];
  /** `inspect`・`axe` を受けるか */
  test: boolean;
};

/** `data-status` に許す値 */
const BOOT_STATUSES = ["versionUndecidable", "versionPending"] as const;

/** 描く先を包む要素の `data-*` からパネルの始め方を読み込む */
export const readBoot = (root: HTMLElement): PreviewBoot => ({
  root,
  distJs: root.dataset["distJs"],
  distCss: root.dataset["distCss"],
  version: root.dataset["version"],
  status: BOOT_STATUSES.find((status) => status === root.dataset["status"]),
  startedAt: readStartedAt(root.dataset["startedAt"]),
  timeoutSec: readTimeoutSec(root.dataset["timeoutSec"]),
  configPath: root.dataset["configPath"] ?? "",
  extensions: readExtensions(root.dataset["extensions"]),
  test: root.dataset["test"] !== undefined,
});

/** `data-started-at` を時刻として読み込む。数でないときは今の時刻 */
const readStartedAt = (value: string | undefined): number => {
  const startedAt = Number(value);
  return Number.isFinite(startedAt) ? startedAt : Date.now();
};

/** `data-timeout-sec` を上限の秒数として読み込む。使用できない値は既定 */
const readTimeoutSec = (value: string | undefined): number => {
  const sec = Number(value);
  return isTimeoutSec(sec) ? sec : DEFAULT_TIMEOUTS_SEC.moduleSec;
};

/** `data-extensions` を JSON の文字列の配列として読み込む。無い・読み込めない・文字列の配列でないときは空 */
const readExtensions = (value: string | undefined): string[] => {
  if (value === undefined) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) &&
      parsed.every((url) => typeof url === "string")
      ? parsed
      : [];
  } catch {
    return [];
  }
};

/** `getState` で読み込んだ値が `PreviewState`（数の `line` と文字列の `uri` を持つ）なら、その値を返却する。`startedAt` は数の場合のみ持つ */
export const savedStateFrom = (state: unknown): PreviewState | undefined => {
  if (
    typeof state !== "object" ||
    state === null ||
    !("line" in state) ||
    !("uri" in state)
  ) {
    return undefined;
  }
  const { line, uri } = state;
  if (typeof line !== "number" || typeof uri !== "string") {
    return undefined;
  }
  return "startedAt" in state && typeof state.startedAt === "number"
    ? { line, uri, startedAt: state.startedAt }
    : { line, uri };
};

/** 描き終えた HTML から再作成した Webview では、待ち始めた時刻を今の時刻にする（パネルを隠していた時間を、待った時間に数えない） */
export const restartWaiting = ({
  boot,
  savedState,
}: {
  boot: PreviewBoot;
  savedState: PreviewState | undefined;
}): PreviewBoot =>
  savedState?.startedAt === boot.startedAt
    ? { ...boot, startedAt: Date.now() }
    : boot;

/** 保存する状態に、HTML が持つ待ち始めた時刻を加える API を返却する */
export const withStartedAt = ({
  api,
  startedAt,
}: {
  api: VsCodeApi;
  /** HTML が持つ、待ち始めた時刻 */
  startedAt: number;
}): VsCodeApi => ({
  ...api,
  setState: (state) => {
    api.setState?.({ ...state, startedAt });
  },
});
