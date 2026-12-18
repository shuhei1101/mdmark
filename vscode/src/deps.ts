import type { ExtensionContext } from "vscode";
import type { Logger } from "./log.ts";

/** `globalState` に前回のバージョンを記載するキー */
export const LAST_VERSION_KEY = "mdmark.lastVersion";

/** プレビューの倍率を保持する `globalState` のキー */
export const PREVIEW_ZOOM_KEY = "mdmark.previewZoom";

/** 拡張機能の処理が共通で受ける依存。`activate` が `extensionMode` と環境変数から作る */
export type ExtensionDeps = {
  /** VS Code が指定する文脈 */
  context: ExtensionContext;
  /** 配布物の配信元（末尾の `/` を持たない） */
  distBase: string;
  /** registry のパッケージの取得先 */
  registryUrl: string;
  /** `ExtensionMode.Test` で動いているか */
  test: boolean;
  /** ログの出力先 */
  log: Logger;
};
