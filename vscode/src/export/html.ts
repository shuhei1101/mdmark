import { basename, dirname, extname, resolve } from "node:path";
import type { MdmarkAlias } from "../../../src/knowledge/aliases.ts";
import type { MdmarkRendered } from "../../../src/mount.ts";
import {
  configLimit,
  timeoutMessage,
} from "../../../src/shared/timeout.logic.ts";
import type { PreviewConfig } from "../config.ts";
import { escapeHtml } from "../escape.ts";

/** 印刷を待つ上限の既定を決める際に、モジュール 1 つの読み込みの上限に加える秒数。読み込んだ後の描画を待つための余裕 */
const PRINT_DRAW_MARGIN_SEC = 60;

/** 印刷のダイアログを出すまでの待ちの上限の秒数を決める。設定 `mdmark.timeouts.printSec`、無ければモジュールの読み込みの上限に `PRINT_DRAW_MARGIN_SEC` を加えた値にする */
export const printWaitSec = ({
  printSec,
  config,
}: {
  /** 設定 `mdmark.timeouts.printSec` */
  printSec: number | null;
  /** 重ねた設定 */
  config: PreviewConfig;
}): number =>
  printSec ??
  configLimit({ config, name: "moduleSec" }).sec + PRINT_DRAW_MARGIN_SEC;

/** 書き出す HTML のパスを決める。`outputDir` が空なら Markdown と同じフォルダ、相対パスならワークスペースのフォルダから、絶対パスならそのまま。拡張子を `.html` に替えた名前を付ける */
export const resolveExportPath = ({
  markdownPath,
  outputDir,
  workspaceDir,
}: {
  /** Markdown の絶対パス */
  markdownPath: string;
  /** `mdmark.export.outputDir` */
  outputDir: string;
  /** Markdown を含むワークスペースのフォルダ（ワークスペースの外の Markdown は Markdown のフォルダ） */
  workspaceDir: string;
}): string => {
  const name = `${basename(markdownPath, extname(markdownPath))}.html`;
  const directory =
    outputDir === "" ? dirname(markdownPath) : resolve(workspaceDir, outputDir);
  return resolve(directory, name);
};

/** `JSON.stringify` し、`<` を JSON の Unicode エスケープ（6 文字）に置き換えて返却する。本文の `</script>` で `script` 要素が閉じない */
export const escapeScriptJson = (value: unknown): string => {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
};

/** ES モジュールのコードを、`file:` のページから `import()` で読み込める `data:` の URL にする */
export const moduleDataUrl = (code: string): string => {
  return `data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`;
};

/** まとめた拡張を順に読み込み、`mount` の前に登録する（読み込めない拡張は飛ばす） */
const REGISTER_EXTENSIONS_SCRIPT = `
for (const url of data.extensions) {
  try {
    registerExtension((await import(url)).default);
  } catch (error) {
    console.error("拡張を登録できません:", error);
  }
}`;

/** 印刷を待つ処理。描画の完了・フォントの読み込み・読み込んだ後の再配置の順に待ち、1 回だけ `window.print()` を呼ぶ。`whenDrawn` を持たないバージョンの配布物では、外部ライブラリのマーカーの場所が無くなり、フォントを読み込み終えたら呼ぶ。待ちの上限を超えたら、上限と変更方法を `console.warn` に出してそのまま呼ぶ */
const printScript = ({ waitSec }: { waitSec: number }): string => `
let printed = false;
const print = () => {
  if (printed) {
    return;
  }
  printed = true;
  window.print();
};
const printWhenDrawn = async () => {
  await handle.whenDrawn();
  // 描いた文字がフォントの読み込みを始めるため、描き終えた後に取得する
  await document.fonts.ready;
  await handle.whenDrawn();
  print();
};
const printWhenPlaceholdersGone = async () => {
  await document.fonts.ready;
  const placeholders = () => main.querySelector('.mdmark-embed[role="status"]') !== null;
  const observer = new MutationObserver(() => {
    if (!placeholders()) {
      observer.disconnect();
      print();
    }
  });
  if (placeholders()) {
    observer.observe(main, { childList: true, subtree: true, attributes: true });
  } else {
    print();
  }
};
if (handle.whenDrawn) {
  printWhenDrawn();
} else {
  printWhenPlaceholdersGone();
}
setTimeout(() => {
  if (!printed) {
    console.warn(${escapeScriptJson(
      timeoutMessage({
        limit: { sec: waitSec, key: "設定 mdmark.timeouts.printSec" },
        event: "図の読み込みが終わりません",
      }),
    )});
  }
  print();
}, ${String(waitSec * 1000)});
`;

/** 書き出す HTML の `mdmark-data` の JSON に埋める値（`aliases`・`documentKey` は持つときだけ） */
const exportData = ({
  rendered,
  pureMarkdown,
  config,
  extensions,
  aliases,
  documentKey,
}: {
  rendered: MdmarkRendered;
  pureMarkdown: string;
  config: PreviewConfig;
  extensions: string[];
  aliases?: MdmarkAlias[] | undefined;
  documentKey?: string | undefined;
}): Record<string, unknown> => {
  return {
    rendered,
    pureMarkdown,
    config,
    // `file:` のページは `file:` のモジュールを読み込まないため、`data:` の URL にして読み込む
    extensions: extensions.map(moduleDataUrl),
    ...(aliases === undefined ? {} : { aliases }),
    ...(documentKey === undefined ? {} : { documentKey }),
  };
};

/** 書き出す HTML を組む。`<base>`・そのバージョンの `index.css` の `<link>`・描いた結果・純粋な Markdown・設定の JSON の `<script type="application/json">`・`importMap` が空でないときの `<script type="importmap">`・`index.js` を読み込んで `mount` を呼ぶ `<script type="module">` を持つ。`aliases` があるときは JSON に埋めて `mount` の `aliases` に指定する。`documentKey` は JSON に埋めて `mount` の `documentKey` に指定する。`print` があるときだけ印刷を待つ処理を追加する */
export const buildExportHtml = ({
  themeCss,
  importMap: importMapOption,
  extensions,
  title,
  baseHref,
  distCss,
  distJs,
  aliases,
  documentKey,
  print,
  rendered,
  pureMarkdown,
  config,
}: {
  /** 配布物の `renderForMount` で描いた結果（元の Markdown は受け取らない） */
  rendered: MdmarkRendered;
  /** 配布物の `renderForMount` が作った純粋な Markdown */
  pureMarkdown: string;
  /** 設定（相対パスの `libraries`・`html-scripts.url` は `data:` の URL にした値） */
  config: PreviewConfig;
  /** Markdown のファイル名 */
  title: string;
  /** 配布物の `index.js` の URL */
  distJs: string;
  /** 配布物の `index.css` の URL */
  distCss: string;
  /** Markdown のフォルダの `file:` の URL に `/` を付けたもの */
  baseHref: string;
  /** 印刷する場合の、描画の完了を待つ上限の秒数。印刷しない場合は指定しない */
  print?: { waitSec: number } | undefined;
  /** 重ねた設定の `theme` の CSS の中身 */
  themeCss?: string | undefined;
  /** 拡張をまとめた ES モジュールのコード（設定の順） */
  extensions: string[];
  /** import map の `imports`（相対パスの `syntax.url` の本体と言語のモジュールの `data:` の URL）。空なら配置しない */
  importMap?: Record<string, string> | undefined;
  /** 設定の `aliases` から作ったエイリアス。無いときは JSON にも `mount` にも指定しない */
  aliases?: MdmarkAlias[] | undefined;
  /** `mount` の `documentKey`（読者が変えた部品の状態を、同じタブで開き直したときに戻す）。無いときは JSON にも `mount` にも指定しない */
  documentKey?: string | undefined;
}): string => {
  const data = escapeScriptJson(
    exportData({
      extensions,
      aliases,
      documentKey,
      rendered,
      pureMarkdown,
      config,
    }),
  );
  const themeStyle =
    themeCss === undefined
      ? ""
      : `<style>${themeCss.replace(/<\/(style)/gi, "<\\/$1")}</style>\n`;
  const importMap =
    importMapOption === undefined || Object.keys(importMapOption).length === 0
      ? ""
      : `<script type="importmap">${escapeScriptJson({ imports: importMapOption })}</script>\n`;
  const register = extensions.length === 0 ? "" : REGISTER_EXTENSIONS_SCRIPT;
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<base href="${escapeHtml(baseHref)}">
<link rel="stylesheet" href="${escapeHtml(distCss)}">
${themeStyle}${importMap}</head>
<body>
<main></main>
<script type="application/json" id="mdmark-data">${data}</script>
<script type="module">
import { mount${extensions.length === 0 ? "" : ", registerExtension"} } from ${escapeScriptJson(distJs)};
const main = document.querySelector("main");
const data = JSON.parse(document.getElementById("mdmark-data").textContent);${register}
${print === undefined ? "" : "const handle = "}mount({ el: main, rendered: data.rendered, pureMarkdown: data.pureMarkdown, config: data.config${aliases === undefined ? "" : ", aliases: data.aliases"}${documentKey === undefined ? "" : ", documentKey: data.documentKey"} });${print === undefined ? "" : printScript(print)}
</script>
</body>
</html>
`;
};
