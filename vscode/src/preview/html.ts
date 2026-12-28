import { NPM_PACKAGE_NAME } from "../../../src/cli/versions.ts";
import { escapeHtml } from "../escape.ts";

/** テストで差し替えないときの jsDelivr の配信元（末尾の `/` を持たない） */
export const DIST_BASE = `https://cdn.jsdelivr.net/npm/${NPM_PACKAGE_NAME}`;

/** `{配信元}@{バージョン}/dist/{ファイル}` を返却する */
export const distUrl = ({
  base,
  version,
  file,
}: {
  /** 配信元（`DIST_BASE` か `MDMARK_VSCODE_DIST_BASE`） */
  base: string;
  /** mdmark のバージョン */
  version: string;
  /** 配布物のファイル */
  file: "index.js" | "index.css";
}): string => {
  return `${base}@${version}/dist/${file}`;
};

/** インターフェース定義の制約「CSP」のとおりの `Content-Security-Policy` の値を組む */
/** まとめていない名前のアイコンを読み込む jsDelivr の origin */
const ICONS_ORIGIN = "https://cdn.jsdelivr.net";

export const buildCsp = ({
  nonce,
  distOrigin,
  libraryOrigins,
  cspSource,
}: {
  /** この HTML の nonce */
  nonce: string;
  /** 配布物の origin */
  distOrigin: string;
  /** `libraries` の origin */
  libraryOrigins: string[];
  /** `Webview.cspSource` */
  cspSource: string;
}): string => {
  return [
    "default-src 'none'",
    `script-src ${[...new Set([`'nonce-${nonce}'`, distOrigin, ...libraryOrigins, ICONS_ORIGIN, cspSource])].join(" ")}`,
    `style-src ${distOrigin} ${cspSource} 'unsafe-inline'`,
    `img-src ${cspSource} https: data:`,
    `media-src ${cspSource} https: data:`,
    `font-src ${distOrigin} ${cspSource}`,
    `connect-src ${[...new Set([distOrigin, ICONS_ORIGIN])].join(" ")}`,
  ].join("; ");
};

/** Webview の HTML を組む。CSP・`<base>`・パネルの CSS・描く先を包む要素・nonce 付きのパネルのスクリプトを持つ。属性に入れる値はエスケープする。配布物の CSS は、応答を待つ間に描画とスクリプトの実行を止めないよう、`link` にせず `data-dist-css` に入れる。バージョンを決められないときは配布物の `data-dist-js` と `data-dist-css` を持たず `data-status="versionUndecidable"`（registry の応答を待つ間は `versionPending`）を持つ */
export const buildPreviewHtml = ({
  nonce,
  distJs,
  distCss,
  version,
  configPath,
  extensions,
  test,
  themeHref,
  csp,
  baseHref,
  styleUri,
  scriptUri,
  pending = false,
  startedAt,
  timeoutSec,
}: {
  /** 全ての `script` に付ける nonce */
  nonce: string;
  /** `Content-Security-Policy` の値 */
  csp: string;
  /** Markdown のフォルダの `asWebviewUri` に `/` を付けたもの */
  baseHref: string;
  /** 配布物の `index.js` の URL */
  distJs?: string;
  /** 配布物の `index.css` の URL */
  distCss?: string;
  /** 読み込むバージョン */
  version?: string;
  /** `media/preview.js` の `asWebviewUri` */
  scriptUri: string;
  /** `media/preview.css` の `asWebviewUri` */
  styleUri: string;
  /** `mdmark.configPath` の記載したままの値 */
  configPath: string;
  /** 重ねた設定の `theme` の `asWebviewUri` */
  themeHref?: string | undefined;
  /** まとめた `extensions` のファイルの `asWebviewUri` */
  extensions: string[];
  /** テストのときだけ `data-test` を持つ */
  test: boolean;
  /** registry の応答を待つ間の HTML か */
  pending?: boolean;
  /** 待ち始めた時刻（ミリ秒） */
  startedAt: number;
  /** 配布物と拡張の応答を待つ上限の秒数 */
  timeoutSec: number;
}): string => {
  const attributes = [
    'id="mdmark-preview"',
    distJs === undefined ? "" : `data-dist-js="${escapeHtml(distJs)}"`,
    distCss === undefined ? "" : `data-dist-css="${escapeHtml(distCss)}"`,
    version === undefined ? "" : `data-version="${escapeHtml(version)}"`,
    distJs === undefined
      ? `data-status="${pending ? "versionPending" : "versionUndecidable"}"`
      : "",
    `data-started-at="${String(startedAt)}"`,
    `data-timeout-sec="${String(timeoutSec)}"`,
    `data-config-path="${escapeHtml(configPath)}"`,
    extensions.length === 0
      ? ""
      : `data-extensions="${escapeHtml(JSON.stringify(extensions))}"`,
    test ? "data-test" : "",
  ].filter((attribute) => attribute !== "");
  const themeLink =
    themeHref === undefined
      ? ""
      : `<link id="mdmark-theme" rel="stylesheet" href="${escapeHtml(themeHref)}">\n`;
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<base href="${escapeHtml(baseHref)}">
${themeLink}<link rel="stylesheet" href="${escapeHtml(styleUri)}">
<title>mdmark プレビュー</title>
</head>
<body>
<div ${attributes.join(" ")}></div>
<script type="module" nonce="${escapeHtml(nonce)}" src="${escapeHtml(scriptUri)}"></script>
</body>
</html>
`;
};

/** `crypto.getRandomValues` の 16 バイトを base64url にした文字列を返却する（HTML を入れるたびに再作成する） */
export const createNonce = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Buffer.from(bytes).toString("base64url");
};
