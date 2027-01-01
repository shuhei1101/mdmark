import * as assert from "node:assert";
import { cp, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import * as vscode from "vscode";
import { portOf } from "../checked.ts";
import { valueAt } from "../value-at.ts";
import {
  audit,
  CODE_WRAP_MEDIA_CONFIG,
  CODE_WRAP_MEDIA_MARKDOWN,
  clickInPreview,
  distPath,
  distRequests,
  EXTENSION_ID,
  extensionLogSince,
  extensionLogSize,
  focusInPreview,
  guideMarkdown,
  inspect,
  installMessages,
  installOpenExternal,
  installRecorder,
  lastPanel,
  opened as openedUrls,
  openMarkdown,
  REPO_ROOT,
  type RecordedPanel,
  recordedPanels,
  registryRequestCount,
  renders,
  resetEnvironment,
  STUB_ORIGIN,
  setSetting,
  sleep,
  stub,
  trackFile,
  waitFor,
  waitForRendered,
  workspaceDir,
  writeFixture,
} from "./helpers.ts";

/** 期待する配布物の要求が全て記録されるまで待ち、記録された配布物の要求を並べ替えて返却する（map.js は rendered の後に要求されうる） */
const settledDistRequests = async (
  expected: readonly string[],
): Promise<string[]> => {
  await waitFor({
    condition: async () => {
      const requests = await distRequests();
      return expected.every((path) => requests.includes(path));
    },
    options: { message: "配布物の要求が全て記録されない" },
  });
  return (await distRequests()).sort();
};

/** 用語のエイリアスの行を 1 つ持つ設定ファイル */
const ALIAS_CONFIG = [
  "aliases:",
  "  - id: terms",
  "    paths: [glossary.yaml]",
  "    alias_type: term",
  "    records: terms",
  "",
].join("\n");

/** 名前 `描画`・別名 `レンダリング` の用語 1 件を持つ YAML */
const GLOSSARY = (meaning: string) =>
  [
    "terms:",
    "  - id: render",
    "    name: 描画",
    "    aliases: [レンダリング]",
    `    description: ${meaning}`,
    "",
  ].join("\n");

/** 1 x 1 の PNG */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

/** パネルを閉じ、プレビューを開いた Markdown のエディタも閉じる */
const closePreviews = async (): Promise<void> => {
  for (const record of recordedPanels().splice(0)) {
    record.panel.dispose();
  }
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  // 閉じる前の読み込みの要求が、後の要求の記録に混ざらないよう待つ
  await sleep(500);
};

/** `guide.md` のプレビューを右の列に開き、見出しの異なる `other.md` を左の列で開いて、パネルの列で `notes.txt` を開いてパネルを背面に回し、左の列の `other.md` にフォーカスを戻す */
const openThenHide = async (): Promise<{
  record: RecordedPanel;
  other: vscode.TextEditor;
}> => {
  await writeFixture({ relative: "guide.md", content: await guideMarkdown() });
  await writeFixture({ relative: "other.md", content: "# 別の文書\n" });
  await writeFixture({ relative: "notes.txt", content: "メモ\n" });
  await openMarkdown("guide.md");
  await vscode.commands.executeCommand("mdmark.openPreviewToSide");
  const record = lastPanel();
  await waitForRendered({ record });
  const otherDocument = await vscode.workspace.openTextDocument(
    vscode.Uri.file(join(workspaceDir(), "other.md")),
  );
  await vscode.window.showTextDocument(otherDocument, vscode.ViewColumn.One);
  const notes = await vscode.workspace.openTextDocument(
    vscode.Uri.file(join(workspaceDir(), "notes.txt")),
  );
  await vscode.window.showTextDocument(notes, record.panel.viewColumn);
  await waitFor({
    condition: () => !record.panel.visible,
    options: {
      message: "パネルが背面に回らない",
    },
  });
  const other = await vscode.window.showTextDocument(
    otherDocument,
    vscode.ViewColumn.One,
  );
  return { record, other };
};

/** パネルのタイトルが `プレビュー other.md` で、`received` の `receivedBefore` 番目より後で Webview が `other.md` を描き終え、見出しが `other.md` の見出しになるまで待つ */
const waitForOtherShown = async ({
  record,
  receivedBefore,
}: {
  record: RecordedPanel;
  receivedBefore: number;
}): Promise<void> => {
  await waitFor({
    condition: () => record.panel.title === "プレビュー other.md",
    options: {
      message: () =>
        `タイトルが プレビュー other.md にならない: ${record.panel.title}`,
    },
  });
  const uri = vscode.Uri.file(join(workspaceDir(), "other.md")).toString();
  // 背面の間に破棄した Webview を表に戻すと HTML を入れ直すため、表に戻した後の other.md の rendered を受けてから Webview を調べる
  await waitFor({
    condition: () =>
      record.received
        .slice(receivedBefore)
        .some((message) => message.type === "rendered" && message.uri === uri),
    options: { message: "other.md の rendered を受けていない" },
  });
  await waitFor({
    condition: async () =>
      (await inspect({ selector: "h1" })).some((item) =>
        item.text.includes("別の文書"),
      ),
    options: { message: "Webview の見出しが other.md の見出しにならない" },
  });
};

/** 範囲に html・css・ts を配置し、ts がノードを押すと根の要素に class `is-open` を付与・解除する文書 */
const RANGE_SCRIPT_MARKDOWN = [
  "# 見出し",
  "",
  "<!-- html -->",
  "",
  "```html",
  '<div class="box">ノード</div>',
  "```",
  "",
  "```css",
  ".box { background-color: rgb(255, 0, 0); }",
  "```",
  "",
  "```ts",
  "export default (root: HTMLElement): void => {",
  '  root.querySelector(".box")?.addEventListener("click", () => {',
  '    root.classList.toggle("is-open");',
  "  });",
  "};",
  "```",
  "",
  "<!-- /html -->",
  "",
].join("\n");

/** 範囲の `ts` の変換のライブラリ（`@babel/standalone` の UMD）を、既定のエクスポートを持つ ES モジュールに包んで配る手元の配信を起動する */
const startTranspilerServer = async (): Promise<{
  url: string;
  requests: () => number;
  close: () => void;
}> => {
  const body = await readFile(
    join(REPO_ROOT, "node_modules", "@babel", "standalone", "babel.min.js"),
    "utf8",
  );
  let count = 0;
  const server = createServer((...[, response]) => {
    count += 1;
    response.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    });
    response.end(
      `const module = { exports: {} };\nconst exports = module.exports;\n${body}\nexport default module.exports;\n`,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = portOf(server);
  return {
    url: `http://127.0.0.1:${String(port)}/babel.mjs`,
    requests: () => count,
    close: () => server.close(),
  };
};

/** mermaid（`mermaid@12.3.0` の `dist/` の本体と chunk）を、jsDelivr と同じパス `/npm/mermaid@12.3.0/dist/` で配る手元の配信を起動する */
const startMermaidServer = async (): Promise<{
  url: string;
  requests: () => number;
  close: () => void;
}> => {
  const dist = join(REPO_ROOT, "node_modules", "mermaid", "dist");
  const prefix = "/npm/mermaid@12.3.0/dist/";
  let count = 0;
  const server = createServer((...[request, response]) => {
    const path = (request.url ?? "").split("?")[0] ?? "";
    const file = join(dist, path.slice(prefix.length));
    if (
      !path.startsWith(prefix) ||
      !file.startsWith(dist) ||
      !file.endsWith(".mjs")
    ) {
      response.writeHead(404);
      response.end();
      return;
    }
    count += 1;
    readFile(file).then(
      (body) => {
        response.writeHead(200, {
          "Content-Type": "text/javascript; charset=utf-8",
          "Access-Control-Allow-Origin": "*",
        });
        response.end(body);
      },
      () => {
        response.writeHead(404);
        response.end();
      },
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = portOf(server);
  return {
    url: `http://127.0.0.1:${String(port)}${prefix}mermaid.esm.min.mjs`,
    requests: () => count,
    close: () => server.close(),
  };
};

/** 脚注の番号が画面の途中に来るよう前に段落を並べ、`ts` のコードブロックを持つ文書 */
const TOOLTIP_SYNTAX_MARKDOWN = [
  "# 色分けと脚注",
  "",
  ...Array.from(
    { length: 6 },
    (...[, index]) => `段落 ${String(index + 1)}。\n`,
  ),
  "本文に脚注を付ける[^1]。",
  "",
  "```ts",
  "const answer: number = 42;",
  "```",
  "",
  "[^1]: 脚注の中身",
  "",
].join("\n");

/** `@highlightjs/cdn-assets` の `es/` フォルダをワークスペースの `hljs/` に写す */
const copyHighlight = async (): Promise<void> => {
  await cp(
    join(REPO_ROOT, "node_modules", "@highlightjs", "cdn-assets", "es"),
    join(workspaceDir(), "hljs"),
    { recursive: true },
  );
  trackFile("hljs");
};

suite("プレビューを開く", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
  });
  teardown(resetEnvironment);

  // registry の dist-tags.latest で最新のバージョンを決め、横の列のパネルに描かせる（正常系）
  test("test_normal", async () => {
    // 準備
    await stub.setDistTags({
      latest: "0.10.0",
      develop: "0.11.0-develop.gabc1234",
    });
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    assert.strictEqual(record.options.showOptions, vscode.ViewColumn.Beside);
    assert.strictEqual(record.options.title, "プレビュー guide.md");
    const expected = [
      distPath({ version: "0.10.0", file: "index.css" }),
      distPath({ version: "0.10.0", file: "index.js" }),
      distPath({ version: "0.10.0", file: "map.js" }),
    ];
    assert.deepStrictEqual(await settledDistRequests(expected), expected);
    assert.strictEqual(await registryRequestCount(), 1);
    assert.deepStrictEqual(
      (await stub.registryRequests()).map(({ accept }) => accept),
      ["application/vnd.npm.install-v1+json"],
    );
    // 前回のバージョンが v0.10.0 になったことを、registry が応えない状態のリロードで確認する
    await stub.setMode({ registry: "hang", dist: "ok" });
    await stub.clear();
    await vscode.commands.executeCommand("mdmark.refreshPreview");
    await waitForRendered({ record, count: 2 });
    assert.ok(
      (await distRequests()).includes(
        distPath({ version: "0.10.0", file: "index.js" }),
      ),
    );
    // Webview の本文
    for (const selector of [
      "h1",
      ".mdmark-table",
      ".markdown-alert",
      'figure.mdmark-diagram[data-diagram="map"]',
    ]) {
      await waitFor({
        condition: async () =>
          (await inspect({ selector: selector })).length > 0,
        options: {
          message: `${selector} が描かれていない`,
        },
      });
    }
    // パネルの部品にアクセシビリティの違反が無い
    assert.deepStrictEqual(await audit(), []);
    // CSP と nonce
    const html = record.panel.webview.html;
    const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/
      .exec(html)?.[1]
      ?.replaceAll("&#39;", "'");
    const nonce = /<script[^>]*nonce="([^"]*)"/.exec(html)?.[1];
    assert.ok(csp && nonce);
    const cspSource = record.panel.webview.cspSource;
    assert.strictEqual(
      csp,
      [
        "default-src 'none'",
        `script-src 'nonce-${nonce}' ${STUB_ORIGIN} https://cdn.jsdelivr.net ${cspSource}`,
        `style-src ${STUB_ORIGIN} ${cspSource} 'unsafe-inline'`,
        `img-src ${cspSource} https: data:`,
        `media-src ${cspSource} https: data:`,
        `font-src ${STUB_ORIGIN} ${cspSource}`,
        `connect-src ${STUB_ORIGIN} https://cdn.jsdelivr.net`,
      ].join("; "),
    );
    const scripts = html.match(/<script\b[^>]*>/g) ?? [];
    assert.ok(scripts.length > 0);
    for (const tag of scripts) {
      assert.ok(tag.includes(`nonce="${nonce}"`), tag);
    }
  });

  // mermaid の読み込み先の origin を CSP に入れ、違反を出さずに mermaid の図を描く（正常系（mermaid のコードブロック））
  test("test_normal_when_mermaid", async () => {
    // 準備
    const mermaid = await startMermaidServer();
    try {
      await stub.setDistTags({ latest: "0.10.0" });
      await writeFixture({
        relative: "flow.md",
        content:
          '<!-- features: {"map": false} -->\n\n# 図\n\n```mermaid\nflowchart LR\n  A[受付] --> B[回答]\n```\n',
      });
      await writeFixture({
        relative: "mdmark.config.yaml",
        content: `mermaid:\n  url: ${mermaid.url}\n`,
      });
      await openMarkdown("flow.md");
      // 実行
      await vscode.commands.executeCommand("mdmark.openPreviewToSide");
      const record = lastPanel();
      await waitForRendered({ record });
      // 検証: mermaid の図
      await waitFor({
        condition: async () =>
          (
            await inspect({
              selector:
                'figure.mdmark-diagram[data-diagram="mermaid"] .mdmark-mermaid > svg',
            })
          ).length === 1,
        options: { message: "mermaid の図を描かない", timeout: 60_000 },
      });
      assert.ok(mermaid.requests() > 0);
      assert.strictEqual(
        (await inspect({ selector: ".mdmark-notice" })).length,
        0,
      );
      // 検証: CSP
      const html = record.panel.webview.html;
      const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/
        .exec(html)?.[1]
        ?.replaceAll("&#39;", "'");
      const scriptSrc = csp
        ?.split("; ")
        .find((directive) => directive.startsWith("script-src "));
      assert.ok(scriptSrc);
      assert.ok(scriptSrc.includes(new URL(mermaid.url).origin), scriptSrc);
      for (const word of ["blob:", "'unsafe-inline'", "'unsafe-eval'"]) {
        assert.ok(!scriptSrc.includes(word), scriptSrc);
      }
      const [root] = await inspect({ selector: "html" });
      assert.strictEqual(root?.attributes["data-mdmark-csp-violations"], "0");
    } finally {
      mermaid.close();
    }
  });

  // 設定の tooltips と、設定ファイルのフォルダから解決した syntax.url を mount に指定し、手元の色分けのライブラリで色分けしてツールチップを参照の下に出す（正常系（ツールチップの位置と相対パスの色分けのライブラリ））
  test("test_normal_when_tooltips_and_relative_syntax", async () => {
    // 準備
    await stub.setDistTags({ latest: "0.10.0" });
    await copyHighlight();
    await writeFixture({
      relative: "guide.md",
      content: TOOLTIP_SYNTAX_MARKDOWN,
    });
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "tooltips:\n  placement: bottom\nsyntax:\n  url: ./hljs/\n",
    });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証: mount に指定した設定
    const config = renders(record).at(-1)?.config;
    assert.deepStrictEqual(config?.tooltips, { placement: "bottom" });
    const syntaxUrl = config.syntax?.url ?? "";
    assert.ok(syntaxUrl.endsWith("/hljs/"), syntaxUrl);
    assert.ok(!syntaxUrl.startsWith("./"), syntaxUrl);
    // 検証: 手元の色分けのライブラリで色分けする
    await waitFor({
      condition: async () =>
        (await inspect({ selector: 'pre code [class^="hljs-"]' })).length > 0,
      options: { message: "色分けしない" },
    });
    assert.strictEqual(
      (await inspect({ selector: ".mdmark-notice" })).length,
      0,
    );
    // 検証: ツールチップを参照の下に出す
    focusInPreview({ record, selector: ".mdmark-fn-link" });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-fn-ref.is-open" })).length === 1,
      options: { message: "脚注のツールチップを開かない" },
    });
    const [link] = await inspect({ selector: ".mdmark-fn-link" });
    const [tip] = await inspect({
      selector: ".mdmark-fn-ref.is-open .mdmark-fn-tip",
    });
    assert.ok(link && tip);
    assert.ok(
      tip.top >= link.top + link.height - 1,
      JSON.stringify({ link, tip }),
    );
    // 検証: CSP の違反
    const [root] = await inspect({ selector: "html" });
    assert.strictEqual(root?.attributes["data-mdmark-csp-violations"], "0");
  });

  // CSP を広げずに、範囲の ts をページの nonce を付けた script 要素で動かす（正常系（範囲のスクリプトと CSS））
  test("test_normal_when_range_scripts", async () => {
    // 準備
    const transpiler = await startTranspilerServer();
    try {
      await stub.setDistTags({ latest: "0.10.0" });
      await writeFixture({
        relative: "guide.md",
        content: RANGE_SCRIPT_MARKDOWN,
      });
      await writeFixture({
        relative: "mdmark.config.yaml",
        content: [
          "features:",
          "  html-scripts: true",
          "html-scripts:",
          `  url: ${transpiler.url}`,
          "",
        ].join("\n"),
      });
      await openMarkdown("guide.md");
      // 実行
      await vscode.commands.executeCommand("mdmark.openPreviewToSide");
      const record = lastPanel();
      await waitForRendered({ record });
      // 検証: 範囲の css を根の要素に限って当て、ts を動かす
      await waitFor({
        condition: () => transpiler.requests() === 1,
        options: {
          message: "変換のライブラリを読み込まない",
        },
      });
      assert.strictEqual(
        (await inspect({ selector: ".mdmark-html-style" })).length,
        1,
      );
      assert.strictEqual(
        (await inspect({ selector: '.mdmark-html[data-html-scope="0"] .box' }))
          .length,
        1,
      );
      await waitFor({
        condition: async () => {
          clickInPreview({ record, selector: ".mdmark-html .box" });
          // クリックが反映されるまで待ち、開いていなければもう一度押す
          await sleep(200);
          const root = (await inspect({ selector: ".mdmark-html" }))[0];
          return root?.className.split(" ").includes("is-open") === true;
        },
        options: { message: "範囲の ts が動かない" },
      });
      // 検証: CSP
      const html = record.panel.webview.html;
      const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/
        .exec(html)?.[1]
        ?.replaceAll("&#39;", "'");
      const scriptSrc = csp
        ?.split("; ")
        .find((directive) => directive.startsWith("script-src "));
      assert.ok(scriptSrc);
      assert.ok(scriptSrc.includes(new URL(transpiler.url).origin), scriptSrc);
      for (const word of ["blob:", "'unsafe-inline'", "'unsafe-eval'"]) {
        assert.ok(!scriptSrc.includes(word), scriptSrc);
      }
      const [root] = await inspect({ selector: "html" });
      assert.strictEqual(root?.attributes["data-mdmark-csp-violations"], "0");
      assert.strictEqual(
        (await inspect({ selector: ".mdmark-notice" })).length,
        0,
      );
      assert.strictEqual(
        (await inspect({ selector: ".mdmark-syntax-warning" })).length,
        0,
      );
    } finally {
      transpiler.close();
    }
  });

  // 設定の aliases から作ったエイリアスを render で送信し、mount の opts.aliases に指定して下線とツールチップを出す（正常系）
  test("test_normal_when_aliases", async () => {
    // 準備
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: ALIAS_CONFIG,
    });
    await writeFixture({
      relative: "glossary.yaml",
      content: GLOSSARY("Markdown を HTML にすること"),
    });
    await writeFixture({
      relative: "guide.md",
      content: "# 案内\n\nレンダリングの段落\n",
    });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    const aliases = renders(record).at(-1)?.aliases ?? [];
    assert.strictEqual(aliases.length, 1);
    assert.strictEqual(aliases[0]?.alias_type, "term");
    assert.strictEqual(aliases[0].name, "描画");
    assert.deepStrictEqual(aliases[0].aliases, ["レンダリング"]);
    const terms = await inspect({ selector: ".mdmark-term" });
    assert.ok(terms.some((term) => term.text === "レンダリング"));
    const tips = await inspect({ selector: '[role="tooltip"]' });
    assert.ok(
      tips.some(
        (tip) =>
          tip.text.includes("用語") &&
          tip.text.includes("描画") &&
          tip.text.includes("Markdown を HTML にすること"),
      ),
      JSON.stringify(tips.map((tip) => tip.text)),
    );
  });

  // aliases の行の paths に該当するファイルが無いとき、その行を除いたエイリアスで描き、出力チャネルに警告を記載する（異常系）
  test("test_error_when_aliases_missing", async () => {
    // 準備
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: [
        ALIAS_CONFIG.trimEnd(),
        "  - id: missing",
        "    paths: [missing/*.yaml]",
        "    alias_type: term",
        "",
      ].join("\n"),
    });
    await writeFixture({
      relative: "glossary.yaml",
      content: GLOSSARY("Markdown を HTML にすること"),
    });
    await writeFixture({
      relative: "guide.md",
      content: "# 案内\n\nレンダリングの段落\n",
    });
    await openMarkdown("guide.md");
    const logOffset = await extensionLogSize();
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    const aliases = renders(record).at(-1)?.aliases ?? [];
    assert.deepStrictEqual(
      aliases.map((alias) => alias.name),
      ["描画"],
    );
    await waitFor({
      condition: async () =>
        (await extensionLogSince(logOffset)).some((line) =>
          line.includes("mdmark.config.yaml:aliases[1].paths: alias_no_files:"),
        ),
      options: { message: "エイリアスのずれの警告が出力チャネルに出ない" },
    });
    assert.ok(!record.sent.some((message) => message.type === "configError"));
  });

  // include のマーカーの取り込み先をワークスペースから読み込んで指定し、プレビューに描かせる（正常系）
  test("test_normal_when_includes", async () => {
    // 準備
    await writeFixture({
      relative: "docs/guide.md",
      content: [
        "# 案内",
        "",
        '<!-- include: {"path": "共通/手順.md", "heading": "実行"} -->',
        "",
        '<!-- include: {"path": "missing.md"} -->',
        "",
      ].join("\n"),
    });
    const procedure = "## 準備\n\n準備の段落\n\n## 実行\n\n実行の段落\n";
    await writeFixture({ relative: "docs/共通/手順.md", content: procedure });
    await openMarkdown("docs/guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    assert.deepStrictEqual(renders(record).at(-1)?.includes, {
      "共通/手順.md": procedure,
    });
    const include = await inspect({ selector: ".mdmark-include" });
    assert.ok(include.some((item) => item.text.includes("実行の段落")));
    assert.ok(!include.some((item) => item.text.includes("準備の段落")));
    assert.ok(
      (await inspect({ selector: ".mdmark-syntax-warning" })).length > 0,
    );
  });

  // mdmark.openPreview は同じ列のタブに開く（正常系）
  test("test_normal_when_same_column", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    const editor = await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreview");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    assert.strictEqual(record.options.showOptions, vscode.ViewColumn.Active);
    assert.strictEqual(record.panel.viewColumn, editor.viewColumn);
  });

  // 差分でないパネルがあれば、作らずに対象の Markdown を描いて表に出す（正常系）
  test("test_normal_when_already_open", async () => {
    // 準備
    const { record, other } = await openThenHide();
    const receivedBefore = record.received.length;
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    // 検証
    await waitFor({
      condition: () => record.panel.visible,
      options: {
        message: "パネルが表に出ない",
      },
    });
    await waitForOtherShown({ record, receivedBefore });
    assert.strictEqual(recordedPanels().length, 1);
    assert.strictEqual(await registryRequestCount(), 1);
    assert.notStrictEqual(record.panel.viewColumn, other.viewColumn);
  });

  // 差分でないパネルが横の列にあるとき、mdmark.openPreview はパネルをエディタの列へ移して描く（正常系）
  test("test_normal_when_already_open_same_column", async () => {
    // 準備
    const { record, other } = await openThenHide();
    const receivedBefore = record.received.length;
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreview");
    // 検証
    await waitFor({
      condition: () =>
        record.panel.visible && record.panel.viewColumn === other.viewColumn,
      options: { message: "パネルが other.md の列で表に出ない" },
    });
    await waitForOtherShown({ record, receivedBefore });
    assert.strictEqual(recordedPanels().length, 1);
    assert.strictEqual(await registryRequestCount(), 1);
  });

  // mdmark.version に記載したバージョンを、registry を照会せずに読み込む（正常系）
  test("test_normal_when_version_pinned", async () => {
    // 準備: 前回のバージョンを v0.7.0 にする
    await stub.setDistTags({ latest: "0.7.0" });
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitForRendered({ record: lastPanel() });
    await closePreviews();
    await setSetting({ key: "version", value: "v0.6.0" });
    await stub.clear();
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    const expected = [
      distPath({ version: "0.6.0", file: "index.css" }),
      distPath({ version: "0.6.0", file: "index.js" }),
      distPath({ version: "0.6.0", file: "map.js" }),
    ];
    assert.deepStrictEqual(await settledDistRequests(expected), expected);
    assert.strictEqual(await registryRequestCount(), 0);
    // 前回のバージョンが v0.7.0 のままであることを、固定を削除して registry が応えない状態で開いて確認する
    await closePreviews();
    await setSetting({ key: "version", value: undefined });
    await stub.setMode({ registry: "hang", dist: "ok" });
    await stub.clear();
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitForRendered({ record: lastPanel() });
    assert.ok(
      (await distRequests()).includes(
        distPath({ version: "0.7.0", file: "index.js" }),
      ),
    );
  });

  // mdmark.version が develop のとき、registry の dist-tags.develop の完全なバージョンの配布物を読み込む（正常系）
  test("test_normal_when_develop", async () => {
    // 準備: 前回のバージョンを v0.6.0 にする
    await stub.setDistTags({
      latest: "0.6.0",
      develop: "0.11.0-develop.gabc1234",
    });
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitForRendered({ record: lastPanel() });
    await closePreviews();
    await setSetting({ key: "version", value: "develop" });
    await stub.clear();
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    const expected = [
      distPath({ version: "0.11.0-develop.gabc1234", file: "index.css" }),
      distPath({ version: "0.11.0-develop.gabc1234", file: "index.js" }),
      distPath({ version: "0.11.0-develop.gabc1234", file: "map.js" }),
    ];
    assert.deepStrictEqual(await settledDistRequests(expected), expected);
    assert.strictEqual(await registryRequestCount(), 1);
    // 前回のバージョンが v0.6.0 のままであることを、develop を削除して registry が応えない状態で開いて確認する
    await closePreviews();
    await setSetting({ key: "version", value: undefined });
    await stub.setMode({ registry: "hang", dist: "ok" });
    await stub.clear();
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitForRendered({ record: lastPanel() });
    assert.ok(
      (await distRequests()).includes(
        distPath({ version: "0.6.0", file: "index.js" }),
      ),
    );
  });

  // mdmark.version が develop で registry を取れない場合、前回のバージョンで代用せずに理由を出す（異常系）
  test("test_error_when_develop_undecidable", async () => {
    // 準備: 前回のバージョンを v0.6.0 にする
    await stub.setDistTags({ latest: "0.6.0" });
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitForRendered({ record: lastPanel() });
    await closePreviews();
    await setSetting({ key: "version", value: "develop" });
    await setSetting({ key: "timeouts.responseSec", value: 2 });
    await stub.setMode({ registry: "hang", dist: "ok" });
    await stub.clear();
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    // 検証
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-preview-notice" }).catch(() => []))
          .length === 1,
      options: { message: "描けない理由が出ない" },
    });
    const [notice] = await inspect({ selector: ".mdmark-preview-notice" });
    assert.ok(notice?.text.includes("バージョンを決められませんでした"));
    const [button] = await inspect({
      selector: '.mdmark-preview-notice [data-action="reload"]',
    });
    assert.ok(button, "「リロード」のボタンが無い");
    assert.deepStrictEqual(await distRequests(), []);
    // 前回のバージョンが v0.6.0 のままであることを、develop を削除して registry が応えない状態で開いて確認する
    await closePreviews();
    await setSetting({ key: "version", value: undefined });
    await stub.clear();
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitForRendered({ record: lastPanel() });
    assert.ok(
      (await distRequests()).includes(
        distPath({ version: "0.6.0", file: "index.js" }),
      ),
    );
  });

  // 配布物の応答が無い場合、設定した上限で描けない理由に切り替え、上限と設定のキーを出力チャネルに出す（異常系）
  test("test_error_when_distribution_stalled", async () => {
    // 準備
    await setSetting({ key: "timeouts.responseSec", value: 2 });
    await stub.setMode({ registry: "ok", dist: "hang" });
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    const logOffset = await extensionLogSize();
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    // 検証
    await waitFor({
      condition: () =>
        record.received.some(({ type }) => type === "loadFailed"),
      options: { message: "loadFailed が届かない" },
    });
    assert.deepStrictEqual(
      record.received.find(({ type }) => type === "loadFailed"),
      { type: "loadFailed", reason: "offline", timedOut: true },
    );
    await waitFor({
      condition: async () =>
        (
          await inspect({
            selector: '.mdmark-preview-notice [data-action="reload"]',
          })
        ).length === 1,
      options: { message: "「リロード」のボタンが無い" },
    });
    assert.ok(
      !(await inspect({ selector: '[role="status"]' })).some(({ text }) =>
        text.includes("読み込んでいます"),
      ),
    );
    await waitFor({
      condition: async () =>
        (await extensionLogSince(logOffset)).some(
          (line) =>
            line.includes("2 秒") &&
            line.includes("mdmark.timeouts.responseSec"),
        ),
      options: { message: "上限と設定のキーが出力チャネルに出ない" },
    });
    assert.deepStrictEqual(await stub.headRequests(), []);
  });

  // registry の応答が待ちの上限まで返らない場合、前回のバージョンで描く（正常系）
  test("test_normal_when_registry_unreachable", async () => {
    // 準備: 前回のバージョンを v0.6.0 にする
    await stub.setDistTags({ latest: "0.6.0" });
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitForRendered({ record: lastPanel() });
    await closePreviews();
    await stub.setDistTags({ latest: "0.10.0" });
    await stub.setMode({ registry: "hang", dist: "ok" });
    await stub.clear();
    await openMarkdown("guide.md");
    const logOffset = await extensionLogSize();
    // 実行: 経過時間は performance.now の差で測る（WSL2 の時計の補正で Date.now が戻ると短く出るため）
    const start = Date.now();
    const startMonotonic = performance.now();
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitFor({
      condition: async () =>
        (await distRequests()).includes(
          distPath({ version: "0.6.0", file: "index.js" }),
        ),
    });
    const elapsed = performance.now() - startMonotonic;
    const elapsedWall = Date.now() - start;
    await waitForRendered({ record });
    // 検証: 待ちの上限（3 秒）より前には要求せず、待ちの上限の中断の合図で /registry の要求を打ち切ってから要求する
    // 負荷で遅れるコマンドの経過時間には上限を置かず、/registry の要求を受けてから打ち切られるまでの時間に上限を置く
    const registryClosed = async () => {
      const registryRequests = await stub.registryRequests();
      return (
        registryRequests.length > 0 &&
        registryRequests.every(({ openMs }) => openMs !== null)
      );
    };
    await waitFor({
      condition: registryClosed,
      options: { timeout: 5000 },
    }).catch(() => undefined);
    const abortedWithin = (await stub.registryRequests()).every(
      ({ openMs }) => openMs !== null && openMs < 6000,
    );
    // 前回のバージョンは、registry の dist-tags を取れない旨を記録した後に決めて要求する。出力チャネルがログファイルへ書き込むまで待つ
    const loggedTimeout = async () =>
      (await extensionLogSince(logOffset)).some(
        (line) =>
          line.includes("registry の dist-tags を取れない") &&
          line.includes("TimeoutError"),
      );
    await waitFor({
      condition: loggedTimeout,
      options: { timeout: 5000 },
    }).catch(() => undefined);
    const timedOut = await loggedTimeout();
    if (
      !(
        elapsed >= 2800 &&
        (await registryClosed()) &&
        abortedWithin &&
        timedOut
      )
    ) {
      // 出力チャネルがログファイルへ書き込み終えるのを待つ
      await sleep(1000);
      const timings = (await stub.registryRequests()).map(
        ({ receivedAt, closedAt, openMs }) =>
          `受けた +${String(receivedAt - start)} ms・閉じられた ${closedAt === null ? "まだ" : `+${String(closedAt - start)} ms`}（Date.now）・受けてから閉じられるまで ${openMs === null ? "まだ" : `${String(Math.round(openMs))} ms`}（performance.now）`,
      );
      const reasons = (await extensionLogSince(logOffset)).filter((line) =>
        line.includes("registry の dist-tags を取れない"),
      );
      assert.fail(
        [
          `要求まで ${String(Math.round(elapsed))} ms（performance.now）・${String(elapsedWall)} ms（Date.now） ${JSON.stringify(await stub.requests())}`,
          `/registry の要求（開いた時刻から）: ${timings.join(" / ") || "なし"}`,
          `拡張機能のログ: ${reasons.join(" / ") || "なし"}`,
        ].join("\n"),
      );
    }
    assert.strictEqual(
      (await inspect({ selector: ".mdmark-preview-notice" })).length,
      0,
    );
    // 403 を返却する代役でも、待たずに前回のバージョンで描く
    await closePreviews();
    await stub.setMode({ registry: "forbidden", dist: "ok" });
    await stub.clear();
    await openMarkdown("guide.md");
    const startForbidden = performance.now();
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitForRendered({ record: lastPanel() });
    assert.ok(performance.now() - startForbidden < 2800);
    assert.ok(
      (await distRequests()).includes(
        distPath({ version: "0.6.0", file: "index.js" }),
      ),
    );
  });

  // 配色を固定する設定を、描く先を包む要素の class にし、auto に戻すと削除する（正常系）
  test("test_normal_when_theme_fixed", async () => {
    // 準備
    await setSetting({ key: "preview.theme", value: "light" });
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証: light の間
    const [fixed] = await inspect({ selector: "#mdmark-preview" });
    assert.ok(fixed?.className.split(" ").includes("mdmark-theme-light"));
    assert.ok(!fixed?.className.split(" ").includes("mdmark-theme-dark"));
    // 実行: auto にする
    await setSetting({ key: "preview.theme", value: "auto" });
    await waitForRendered({ record, count: 2 });
    // 検証: パネルをもう一度開かずに class が削除される
    const [released] = await inspect({ selector: "#mdmark-preview" });
    assert.ok(!released?.className.includes("mdmark-theme-"));
    assert.strictEqual(recordedPanels().length, 1);
  });

  // preview.theme が auto のときは設定ファイルの colorScheme を指定し、文書の page のマーカーはどの設定より優先する（正常系）
  test("test_normal_when_color_scheme", async () => {
    // 準備
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "colorScheme: light\n",
    });
    await writeFixture({ relative: "a.md", content: "# A\n\n段落\n" });
    await writeFixture({
      relative: "b.md",
      content: '<!-- page: {"scheme": "dark"} -->\n\n# B\n\n段落\n',
    });
    await setSetting({ key: "preview.theme", value: "auto" });
    await openMarkdown("a.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証: 設定ファイルの明暗を指定する
    assert.strictEqual(renders(record).at(-1)?.config.colorScheme, "light");
    const [light] = await inspect({ selector: "[data-mdmark-color-theme]" });
    assert.ok(light?.className.split(" ").includes("mdmark-theme-light"));
    // 実行: preview.theme を dark にする
    await setSetting({ key: "preview.theme", value: "dark" });
    // 検証: 設定ファイルの明暗を指定せず、包む要素を dark にする
    await waitFor({
      condition: () =>
        renders(record).some(
          (message) =>
            message.theme === "dark" && !("colorScheme" in message.config),
        ),
      options: {
        message: "dark で colorScheme を除いた config を送っていない",
      },
    });
    await waitForRendered({ record, count: renders(record).length });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "#mdmark-preview" }))[0]?.className
          .split(" ")
          .includes("mdmark-theme-dark") ?? false,
      options: { message: "包む要素が mdmark-theme-dark を持たない" },
    });
    // 実行: b.md を開き、preview.theme を light にする
    await openMarkdown("b.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const recordB = lastPanel();
    await setSetting({ key: "preview.theme", value: "light" });
    await waitFor({
      condition: () =>
        renders(recordB).some(
          (message) =>
            message.theme === "light" && message.markdown.includes("# B"),
        ),
      options: { message: "b.md を light で描いていない" },
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "[data-mdmark-color-theme]" }))[0]?.className
          .split(" ")
          .includes("mdmark-theme-dark") ?? false,
      options: { message: "b.md のマーカーの明暗で描いていない" },
    });
  });

  // Markdown からの相対パスの画像を読み込む（正常系）
  test("test_normal_when_relative_image", async () => {
    // 準備
    await writeFixture({ relative: "docs/images/figure.png", content: PNG });
    await writeFixture({
      relative: "docs/guide.md",
      content: "# 見出し\n\n![図](./images/figure.png)\n",
    });
    await openMarkdown("docs/guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    await waitFor({
      condition: async () =>
        ((await inspect({ selector: "img" }))[0]?.naturalWidth ?? 0) > 0,
      options: {
        message: "画像を読み込めていない",
      },
    });
  });

  // ワークスペースの外の画像は読み込まず、他の本文は描く（異常系）
  test("test_error_when_image_outside_workspace", async () => {
    // 準備: ワークスペースの 1 つ上に画像を配置する
    await writeFixture({ relative: "../mdmark-outside.png", content: PNG });
    await writeFixture({
      relative: "docs/guide.md",
      content: "# 見出し\n\n![外の画像](../../mdmark-outside.png)\n",
    });
    await openMarkdown("docs/guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(500);
    // 検証
    const [image] = await inspect({ selector: "img" });
    assert.strictEqual(image?.naturalWidth, 0);
    assert.strictEqual(image.attributes["alt"], "外の画像");
    assert.ok(
      (await inspect({ selector: "h1" })).some((item) =>
        item.text.includes("見出し"),
      ),
    );
  });

  // 配布物の配信元が応えないとき、オフラインの理由と「リロード」を出す（異常系）
  test("test_error_when_distribution_unreachable", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "features:\n  callout: false\n",
    });
    const markdown = await guideMarkdown();
    await stub.setMode({ registry: "ok", dist: "drop" });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    // 検証
    await waitFor({
      condition: () =>
        record.received.some((message) => message.type === "loadFailed"),
    });
    const failed = record.received.find(
      (message) => message.type === "loadFailed",
    );
    assert.strictEqual(
      failed?.type === "loadFailed" ? failed.reason : "",
      "offline",
    );
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-preview-notice" })).length === 1,
    });
    const [notice] = await inspect({ selector: ".mdmark-preview-notice" });
    assert.ok(notice?.text.includes("jsDelivr から読み込めませんでした"));
    assert.strictEqual(
      (await inspect({ selector: '[data-action="reload"]' })).length,
      1,
    );
    assert.strictEqual(
      (await inspect({ selector: ".mdmark-table" })).length,
      0,
    );
    assert.deepStrictEqual(await audit(), []);
    assert.strictEqual(
      await (async () =>
        (
          await vscode.workspace.openTextDocument(
            vscode.Uri.file(join(workspaceDir(), "guide.md")),
          )
        ).getText())(),
      markdown,
    );
  });

  // 1 秒経っても描き終えないとき、読み込み中を出し、描き終えたら削除する（正常系）
  test("test_normal_when_loading_shown", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await stub.setMode({ registry: "ok", dist: "slow" });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    // 検証: 開いてから 1 秒を過ぎるまでは出さず、過ぎると出る
    const opened = performance.now();
    let shownAfter = 0;
    await waitFor({
      condition: async () => {
        const found = await inspect({
          selector: ".mdmark-preview-loading",
        }).catch(() => []);
        if (found.length === 1) {
          shownAfter = performance.now() - opened;
          return true;
        }
        return false;
      },
      options: { message: "読み込み中が出ない" },
    });
    assert.ok(
      shownAfter >= 900,
      `読み込み中が ${String(Math.round(shownAfter))} ms で出た`,
    );
    const [loading] = await inspect({ selector: ".mdmark-preview-loading" });
    assert.strictEqual(loading?.attributes["role"], "status");
    assert.ok(loading.text.includes("mdmark を読み込んでいます"));
    assert.strictEqual(
      (await inspect({ selector: '.mdmark-preview-loading svg[role="img"]' }))
        .length,
      1,
    );
    // 描き終えたら消え、文書が出る
    await waitForRendered({ record });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-preview-loading" })).length === 0,
      options: { message: "読み込み中が消えない" },
    });
    assert.ok((await inspect({ selector: "h1" })).length > 0);
  });

  // 配布物の URL が 404 のとき、指定したバージョンが無い理由と「リロード」を出す（異常系）
  test("test_error_when_version_missing", async () => {
    // 準備
    await setSetting({ key: "version", value: "v9.9.9" });
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    // 検証
    await waitFor({
      condition: () =>
        record.received.some((message) => message.type === "loadFailed"),
    });
    const failed = record.received.find(
      (message) => message.type === "loadFailed",
    );
    assert.strictEqual(
      failed?.type === "loadFailed" ? failed.reason : "",
      "versionMissing",
    );
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-preview-notice" })).length === 1,
    });
    const [notice] = await inspect({ selector: ".mdmark-preview-notice" });
    assert.ok(notice?.text.includes("v9.9.9"));
    assert.strictEqual(
      (await inspect({ selector: '[data-action="reload"]' })).length,
      1,
    );
  });

  // Markdown でない文書でコマンドを呼んでもパネルを開かない（異常系）
  test("test_error_when_not_markdown", async () => {
    // 準備
    await writeFixture({ relative: "notes.txt", content: "メモ\n" });
    await openMarkdown("notes.txt");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(500);
    // 検証
    assert.strictEqual(recordedPanels().length, 0);
    assert.strictEqual(await registryRequestCount(), 0);
    const manifest: unknown =
      vscode.extensions.getExtension(EXTENSION_ID)?.packageJSON;
    assert.ok(
      JSON.stringify(
        valueAt({
          value: manifest,
          path: ["contributes", "menus", "editor/title"],
        }),
      ).includes("editorLangId == markdown"),
    );
    assert.ok(
      JSON.stringify(
        valueAt({ value: manifest, path: ["contributes", "keybindings"] }),
      ).includes("editorLangId == markdown"),
    );
  });
  // 動画・音声のパスを、文書のフォルダかアセットのルートにあるファイルの Webview の URL に替える（正常系）
  test("test_normal_when_relative_media", async () => {
    // 準備
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "assets:\n  root: assets\n",
    });
    const samples = join(REPO_ROOT, "docs/mock/refs/263/assets/media");
    const mp3 = await readFile(join(samples, "voice.mp3"));
    await writeFixture({ relative: "docs/media/demo.mp3", content: mp3 });
    await writeFixture({
      relative: "docs/media/demo.mp4",
      content: await readFile(join(samples, "demo.mp4")),
    });
    await writeFixture({ relative: "assets/media/intro.mp3", content: mp3 });
    await writeFixture({
      relative: "docs/guide.md",
      content: [
        "# 見出し",
        "",
        "![音声](media/demo.mp3)",
        "",
        "![動画](media/demo.mp4)",
        "",
        "![導入](media/intro.mp3)",
        "",
      ].join("\n"),
    });
    await openMarkdown("docs/guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    const webviewUrl = (relative: string) =>
      record.panel.webview
        .asWebviewUri(vscode.Uri.file(join(workspaceDir(), relative)))
        .toString();
    const expected = {
      音声: webviewUrl("docs/media/demo.mp3"),
      動画: webviewUrl("docs/media/demo.mp4"),
      導入: webviewUrl("assets/media/intro.mp3"),
    };
    const readSources = async () =>
      Object.fromEntries(
        (await inspect({ selector: "audio, video" })).map((element) => [
          element.attributes["aria-label"] ?? "",
          element.attributes["src"],
        ]),
      );
    await waitFor({
      condition: async () =>
        JSON.stringify(await readSources()) === JSON.stringify(expected),
    }).catch(() => undefined);
    assert.deepStrictEqual(await readSources(), expected);
    // 再生してから 1 秒後: 動画は進み、音声は読み込めている
    const played: unknown = Object.fromEntries(
      (await inspect({ selector: "audio, video", play: true })).map(
        (element) => [element.attributes["aria-label"], element],
      ),
    );
    const videoTime = Number(
      valueAt({ value: played, path: ["動画", "currentTime"] }) ?? 0,
    );
    assert.ok(videoTime >= 0.5, `動画: ${String(videoTime)}`);
    assert.strictEqual(
      valueAt({ value: played, path: ["音声", "readyState"] }),
      4,
    );
    assert.strictEqual(
      valueAt({ value: played, path: ["導入", "readyState"] }),
      4,
    );
    assert.strictEqual(
      (await inspect({ selector: ".mdmark-notice" })).length,
      0,
    );
    const csp = /Content-Security-Policy" content="([^"]*)"/.exec(
      record.panel.webview.html,
    )?.[1];
    assert.match(csp ?? "", /(?:^|;)\s*media-src /);
  });

  // 再生のボタンが持つ動画のパスを Webview の URL に替え、開いたダイアログでその動画を再生する（正常系）
  test("test_normal_when_modal_relative_media", async () => {
    // 準備
    const samples = join(REPO_ROOT, "docs/mock/refs/263/assets/media");
    await writeFixture({
      relative: "docs/media/demo.mp4",
      content: await readFile(join(samples, "demo.mp4")),
    });
    await writeFixture({
      relative: "docs/guide.md",
      content: [
        "# 見出し",
        "",
        "| 素材 |",
        "| --- |",
        "| ![素材 1](media/demo.mp4) |",
        "",
      ].join("\n"),
    });
    await openMarkdown("docs/guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証: 再生のボタンの data-media-src が Webview の URL
    const url = record.panel.webview
      .asWebviewUri(
        vscode.Uri.file(join(workspaceDir(), "docs/media/demo.mp4")),
      )
      .toString();
    const readSource = async () =>
      (await inspect({ selector: "button.mdmark-media-open" }))[0]?.attributes[
        "data-media-src"
      ];
    await waitFor({
      condition: async () => (await readSource()) === url,
    }).catch(() => undefined);
    assert.strictEqual(await readSource(), url);
    // 実行: 再生のボタンを押す
    clickInPreview({ record, selector: "button.mdmark-media-open" });
    // 検証: ダイアログの動画が同じ URL で、再生して 1 秒後に進む
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "dialog.mdmark-media-modal video" }))
          .length === 1,
      options: { message: "再生のダイアログが開かない" },
    });
    const [video] = await inspect({
      selector: "dialog.mdmark-media-modal video",
      play: true,
    });
    assert.strictEqual(video?.attributes["src"], url);
    const time = video.currentTime ?? 0;
    assert.ok(time >= 0.5, `動画: ${String(time)}`);
    assert.strictEqual(
      (await inspect({ selector: ".mdmark-notice" })).length,
      0,
    );
  });

  // 再生できない動画・音声を通知ブロックに替え、既定のアプリで開くリンクから開く（異常系）
  test("test_error_when_unsupported_media", async () => {
    // 準備
    await writeFixture({
      relative: "docs/media/voice.m4a",
      content: Buffer.from("m4a"),
    });
    await writeFixture({
      relative: "docs/media/clip.webm",
      content: Buffer.from("webm"),
    });
    await writeFixture({
      relative: "docs/guide.md",
      content: [
        "# 見出し",
        "",
        "![声](media/voice.m4a)",
        "",
        "![動き](media/clip.webm)",
        "",
        "本文の段落。",
        "",
      ].join("\n"),
    });
    await openMarkdown("docs/guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証: 2 つの要素の場所に通知ブロックを出す
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-notice" })).length === 2,
      options: {
        message: "通知ブロックが 2 つにならない",
      },
    });
    const notices = await inspect({ selector: ".mdmark-notice" });
    assert.ok(
      notices.some((notice) =>
        notice.text.includes("この音声をプレビューで再生できません"),
      ),
    );
    assert.ok(
      notices.some((notice) =>
        notice.text.includes("この動画をプレビューで再生できません"),
      ),
    );
    const links = await inspect({ selector: 'a[data-action="openAsset"]' });
    assert.deepStrictEqual(
      links.map((link) => [link.text, link.attributes["data-path"]]),
      [
        ["既定のアプリで開く", "media/voice.m4a"],
        ["既定のアプリで開く", "media/clip.webm"],
      ],
    );
    assert.strictEqual((await inspect({ selector: "audio, video" })).length, 0);
    assert.ok(
      (await inspect({ selector: "p" })).some(
        (item) => item.text === "本文の段落。",
      ),
    );
    // 実行: 音声の「既定のアプリで開く」を押す
    clickInPreview({ record, selector: 'a[data-path="media/voice.m4a"]' });
    // 検証
    await waitFor({
      condition: () => openedUrls.length === 1,
      options: {
        message: "openExternal が呼ばれない",
      },
    });
    assert.deepStrictEqual(openedUrls, [
      vscode.Uri.file(join(workspaceDir(), "docs/media/voice.m4a")).toString(),
    ]);
  });

  // 設定の code と media を mount に指定し、マーカーの無いコードブロックを折り返し、大きさを記載しない動画を設定の幅と高さの上限で描く（正常系）
  test("test_normal_when_code_wrap_and_media", async () => {
    // 準備
    await stub.setDistTags({ latest: "0.10.0" });
    const samples = join(REPO_ROOT, "docs/mock/refs/263/assets/media");
    await writeFixture({
      relative: "clip.mp4",
      content: await readFile(join(samples, "demo.mp4")),
    });
    await writeFixture({
      relative: "guide.md",
      content: CODE_WRAP_MEDIA_MARKDOWN,
    });
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: CODE_WRAP_MEDIA_CONFIG,
    });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証: mount に指定した設定
    const config = renders(record).at(-1)?.config;
    assert.deepStrictEqual(config?.code, { wrap: true });
    assert.deepStrictEqual(config.media, {
      width: "50%",
      "max-height": "40%",
    });
    // 検証: コードブロックを折り返す
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "pre.mdmark-code-wrap" })).length === 1,
      options: {
        message: "コードブロックを折り返さない",
      },
    });
    const [pre] = await inspect({ selector: "pre.mdmark-code-wrap" });
    assert.ok(pre && pre.scrollWidth <= pre.clientWidth, JSON.stringify(pre));
    // 検証: 動画の幅は本文の幅の 50%、高さの上限は画面の高さの 40%
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "video" })).length === 1,
      options: {
        message: "動画を描かない",
      },
    });
    const [body] = await inspect({ selector: ":has(> .mdmark-media)" });
    const [figure] = await inspect({ selector: ".mdmark-media" });
    const [video] = await inspect({ selector: "video" });
    const [root] = await inspect({ selector: "html" });
    assert.ok(body && figure && video && root);
    assert.ok(
      Math.abs(figure.width - body.clientWidth * 0.5) <= 1,
      JSON.stringify({ body: body.clientWidth, figure: figure.width }),
    );
    assert.ok(
      video.width <= figure.width + 1,
      JSON.stringify({ video, figure }),
    );
    assert.ok(
      Math.abs(Number.parseFloat(video.maxHeight) - root.clientHeight * 0.4) <=
        1,
      JSON.stringify({ maxHeight: video.maxHeight, height: root.clientHeight }),
    );
  });
});
