import * as assert from "node:assert";
import { existsSync } from "node:fs";
import {
  chmod,
  cp,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import playwright from "playwright";
import * as vscode from "vscode";
import {
  arrayOf,
  isBoolean,
  isNumber,
  isString,
  objectOf,
  recordOf,
} from "../../../src/shared/narrow.logic.ts";
import { LONG_TEST_TIMEOUT_MS } from "../../../tests/timeouts.ts";
import { checked } from "../checked.ts";
import { recordAt, valueAt } from "../value-at.ts";
import {
  CODE_WRAP_MEDIA_CONFIG,
  CODE_WRAP_MEDIA_MARKDOWN,
  clearMessages,
  distPath,
  distRequests,
  guideMarkdown,
  installMessages,
  installOpenExternal,
  installProgress,
  installRecorder,
  type LibraryServer,
  messages,
  opened,
  openMarkdown,
  paramMarkdown,
  progresses,
  REPO_ROOT,
  readFixture,
  replaceFirstLine,
  resetEnvironment,
  resetSavedDist,
  savedDistFiles,
  savedDistVersions,
  setSetting,
  sleep,
  startLibraryServer,
  stub,
  trackFile,
  waitFor,
  workspaceDir,
  writeFixture,
} from "./helpers.ts";

/** 1 ピクセルの PNG */
const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

/** 書き出した HTML を開くときのページ */
type OpenedPage = {
  page: playwright.Page;
  close: () => Promise<void>;
};

let browser: playwright.Browser | undefined;

/** Playwright の Chromium で書き出した HTML を `file:` で開く */
const openExported = async ({
  path,
  setup,
}: {
  path: string;
  setup?: (page: playwright.Page) => Promise<void>;
}): Promise<OpenedPage> => {
  browser ??= await playwright.chromium.launch();
  const page = await browser.newPage();
  await setup?.(page);
  await page.goto(pathToFileURL(path).href);
  return { page, close: () => page.close() };
};

/** 見出し・表・注意書き・図と画像、本文の `</script>` を持つ見本の文書を `docs/guide.md` に書き込んで開く */
const openGuide = async ({ extra }: { extra?: string } = {}): Promise<void> => {
  await writeFixture({
    relative: "docs/images/figure.png",
    content: PIXEL_PNG,
  });
  await writeFixture({
    relative: "docs/guide.md",
    content: [
      await guideMarkdown(),
      "![図](./images/figure.png)",
      "",
      "```html",
      "<script>alert(1)</script>",
      "```",
      "",
      "<!-- 原本だけの目印 6 -->",
      "",
      extra ?? "",
    ].join("\n"),
  });
  await openMarkdown("docs/guide.md");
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

/** Markdown が使用しない言語のモジュールの末尾に追加する目印 */
const UNUSED_LANGUAGE_SIGN = "unused-language-sign-484";

/** `@highlightjs/cdn-assets` の `es/` フォルダをワークスペースの `hljs/` に写す */
const copyHighlight = async (): Promise<void> => {
  await cp(
    join(REPO_ROOT, "node_modules", "@highlightjs", "cdn-assets", "es"),
    join(workspaceDir(), "hljs"),
    { recursive: true },
  );
  trackFile("hljs");
};

/** 書き出した HTML の `file:` の URL */
const exportedUrl = (relative: string): string => {
  return pathToFileURL(join(workspaceDir(), relative)).href;
};

/** 書き出せない通知の文: 書き出す先のパスと、OS が返却した理由を含む */
const assertExportFailedNotice = (message: string | undefined): void => {
  const path = join(workspaceDir(), "locked", "out", "guide.html");
  assert.ok(message, "書き出せない通知が出ていない");
  assert.ok(message.startsWith(`HTML を書き出せませんでした: ${path}（`));
  assert.ok(message.includes("EACCES"));
  assert.ok(
    message.endsWith(
      "）。設定 mdmark.export.outputDir を書き込めるフォルダに修正してください。",
    ),
  );
};

/** 書き込みを許さないフォルダを作る */
const createReadOnlyDir = async (relative: string): Promise<void> => {
  const path = join(workspaceDir(), relative);
  await mkdir(path, { recursive: true });
  await chmod(path, 0o555);
  trackFile(relative);
};

/** 書き出した HTML に埋めた本文と設定の JSON */
const exportedData = (
  html: string,
): {
  config: {
    libraries?: Record<string, string>;
    "html-scripts"?: { url?: string };
    mermaid?: { url?: string };
    tooltips?: { placement?: string };
    syntax?: { url?: string };
    code?: { wrap?: boolean };
    media?: { width?: string; "max-height"?: string };
  };
} => {
  const found = html.match(
    /<script type="application\/json" id="mdmark-data">([\s\S]*?)<\/script>/,
  );
  assert.ok(found?.[1], "埋めた JSON が無い");
  const isUrl = objectOf({ required: {}, optional: { url: isString } });
  return checked({
    value: JSON.parse(found[1]),
    is: objectOf({
      required: {
        config: objectOf({
          required: {},
          optional: {
            libraries: recordOf(isString),
            "html-scripts": isUrl,
            mermaid: isUrl,
            tooltips: objectOf({
              required: {},
              optional: { placement: isString },
            }),
            syntax: isUrl,
            code: objectOf({ required: {}, optional: { wrap: isBoolean } }),
            media: objectOf({
              required: {},
              optional: { width: isString, "max-height": isString },
            }),
          },
        }),
      },
    }),
  });
};

/** 書き出した HTML の `data:` の URL をすべて復号してつなげる */
const decodedDataUrls = (html: string): string => {
  return [...html.matchAll(/data:text\/javascript;charset=utf-8,([^"\\]+)/g)]
    .map((match) => decodeURIComponent(match[1] ?? ""))
    .join("\n");
};

/** マーカーの無いライブラリの目印の文字列 */
const UNUSED_LIBRARY_SIGN = "unused-library-sign-369";

/** 相対パスの `libraries` と `html-scripts.url` を記載した設定と、手元のライブラリを配置する */
const writeLocalLibraries = async (): Promise<void> => {
  await writeFixture({
    relative: "libs/test-lib.js",
    content:
      'import { label } from "./label.js";\nexport function draw({ slot }) { slot.textContent = label; }\n',
  });
  await writeFixture({
    relative: "libs/label.js",
    content: 'export const label = "drawn-local";\n',
  });
  await writeFixture({
    relative: "libs/unused.js",
    content: `export function draw({ slot }) { slot.textContent = "${UNUSED_LIBRARY_SIGN}"; }\n`,
  });
  const babel = await readFile(
    join(REPO_ROOT, "node_modules", "@babel", "standalone", "babel.min.js"),
    "utf8",
  );
  await writeFixture({
    relative: "libs/babel.mjs",
    content: `const module = { exports: {} };\nconst exports = module.exports;\n${babel}\nexport default module.exports;\n`,
  });
  await writeFixture({
    relative: "mdmark.config.yaml",
    content: [
      "libraries:",
      "  test-lib: ./libs/test-lib.js",
      "  unused-lib: ./libs/unused.js",
      "features:",
      "  html-scripts: true",
      "html-scripts:",
      "  url: ./libs/babel.mjs",
      "",
    ].join("\n"),
  });
};

/** `test-lib` のマーカーと、`.box` に記載する `ts` の範囲 */
const LOCAL_LIBRARIES_EXTRA = [
  "<!-- test-lib -->",
  "",
  "<!-- html -->",
  "",
  "```html",
  '<div class="box">ノード</div>',
  "```",
  "",
  "```ts",
  "export default (root: HTMLElement): void => {",
  '  const box = root.querySelector<HTMLElement>(".box");',
  "  if (box) {",
  '    box.textContent = "ran-ts";',
  "  }",
  "};",
  "```",
  "",
  "<!-- /html -->",
  "",
].join("\n");

suite("HTML に書き出す", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
    installProgress();
  });
  suiteTeardown(async () => {
    await browser?.close();
    browser = undefined;
  });
  teardown(async () => {
    await chmod(join(workspaceDir(), "locked"), 0o755).catch(() => undefined);
    await resetEnvironment();
  });

  // Markdown と同じフォルダに書き出し、通知の「ブラウザで開く」から開く
  test("test_normal", async () => {
    // 準備
    await openGuide();
    messages.answer = "ブラウザで開く";
    trackFile("docs/guide.html");
    const started = performance.now();
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証: 1 秒未満で終わったら、進捗の通知を出さない（負荷の高い端末で 1 秒を超えた場合は、出てよい）
    if (performance.now() - started < 1000) {
      assert.deepStrictEqual(progresses, []);
    }
    await waitFor({
      condition: () => opened.length === 1,
      options: {
        message: "ブラウザで開くが呼ばれない",
      },
    });
    assert.deepStrictEqual(opened, [exportedUrl("docs/guide.html")]);
    assert.strictEqual(messages.info.length, 1);
    assert.strictEqual(
      messages.info[0],
      `HTML を書き出しました: ${join(workspaceDir(), "docs", "guide.html")}`,
    );
    assert.deepStrictEqual(messages.infoItems[0], ["ブラウザで開く"]);
    const files = await readdir(join(workspaceDir(), "docs"));
    assert.deepStrictEqual(
      files.filter((name) => name.endsWith(".html")),
      ["guide.html"],
    );
    assert.ok(!files.some((name) => name.endsWith(".tmp")));
    // 書き出した HTML は描いた結果と純粋な Markdown を埋め、元の Markdown（目印の HTML コメントと map のマーカー）を埋めない
    const source = await readFile(
      join(workspaceDir(), "docs", "guide.html"),
      "utf8",
    );
    assert.ok(!source.includes("原本だけの目印 6"));
    assert.ok(!source.includes("<!-- map"));
    const data = recordAt({
      value: JSON.parse(
        source.match(
          /<script\b[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/,
        )?.[1] ?? "{}",
      ),
      path: [],
    });
    assert.ok(!("markdown" in data));
    assert.ok("rendered" in data);
    assert.ok("pureMarkdown" in data);
    const exported = await openExported({
      path: join(workspaceDir(), "docs", "guide.html"),
    });
    try {
      await exported.page.waitForSelector(
        'figure.mdmark-diagram[data-diagram="map"]',
      );
      assert.ok((await exported.page.locator("h1").count()) > 0);
      assert.ok((await exported.page.locator("table").count()) > 0);
      assert.ok((await exported.page.locator(".markdown-alert").count()) > 0);
      await exported.page.waitForFunction(
        () => document.querySelector<HTMLImageElement>("img")?.naturalWidth,
      );
      assert.ok(
        (await exported.page.locator("pre").allInnerTexts()).some((text) =>
          text.includes("<script>alert(1)</script>"),
        ),
      );
    } finally {
      await exported.close();
    }
  });

  // outputDir のフォルダに書き込み、保存していない書き換えも入れる
  test("test_normal_when_output_dir", async () => {
    // 準備
    await openGuide();
    await setSetting({ key: "export.outputDir", value: "out" });
    trackFile("out");
    const editor = vscode.window.activeTextEditor;
    assert.ok(editor);
    await editor.edit((builder) => {
      builder.replace(editor.document.lineAt(0).range, "# 保存前の見出し");
    });
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    const path = join(workspaceDir(), "out", "guide.html");
    await waitFor({
      condition: () => existsSync(path),
      options: { message: "書き出されない" },
    });
    assert.ok(!existsSync(join(workspaceDir(), "docs", "guide.html")));
    const exported = await openExported({ path });
    try {
      await exported.page.waitForSelector("h1");
      assert.strictEqual(
        await exported.page.locator("h1").first().innerText(),
        "保存前の見出し",
      );
      // 画像は Markdown のフォルダ（docs）から解決される
      await exported.page.waitForFunction(
        () => document.querySelector<HTMLImageElement>("img")?.naturalWidth,
      );
    } finally {
      await exported.close();
    }
  });

  // 書き出す先に書き込めないとき、理由を通知して何も残さない
  test("test_error_when_output_unwritable", async () => {
    // 準備
    await openGuide();
    await createReadOnlyDir("locked");
    await setSetting({ key: "export.outputDir", value: "locked/out" });
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    assert.strictEqual(messages.error.length, 1);
    assertExportFailedNotice(messages.error[0]);
    assert.deepStrictEqual(opened, []);
    assert.deepStrictEqual(await readdir(join(workspaceDir(), "locked")), []);
  });

  // mdmark.version が develop で registry を取れない場合、前回のバージョンで代用せずに書き出さず通知する（バージョンを決められない）
  test("test_error_when_develop_undecidable", async () => {
    // 準備: latest で書き出して前回のバージョンを v0.10.0 にし、書き出した HTML を削除する
    await openGuide();
    trackFile("docs/guide.html");
    await vscode.commands.executeCommand("mdmark.exportHtml");
    await waitFor({
      condition: () => existsSync(join(workspaceDir(), "docs", "guide.html")),
      options: { message: "前回のバージョンを記録する書き出しが終わらない" },
    });
    await rm(join(workspaceDir(), "docs", "guide.html"));
    await setSetting({ key: "version", value: "develop" });
    await setSetting({ key: "timeouts.responseSec", value: 2 });
    await stub.setMode({ registry: "hang", dist: "ok" });
    await stub.clear();
    clearMessages();
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    assert.strictEqual(messages.error.length, 1);
    assert.strictEqual(
      messages.error[0],
      "HTML を書き出せませんでした。読み込む mdmark のバージョンを決められません。ネットワークにつながっているかを確認してから、もう一度実行してください。",
    );
    assert.ok(!existsSync(join(workspaceDir(), "docs", "guide.html")));
    assert.deepStrictEqual(await distRequests(), []);
  });

  // 一度書き出したリリースバージョンは、registry と配信元が応えなくても保存した配布物で書き出す（正常系（保存済みの配布物で書き出す））
  test("test_normal_when_saved_release_offline", async () => {
    // 準備
    await resetSavedDist([]);
    await openGuide();
    trackFile("docs/guide.html");
    const path = join(workspaceDir(), "docs", "guide.html");
    const exportHtml = () =>
      vscode.commands.executeCommand<vscode.Uri | undefined>(
        "mdmark.exportHtml",
      );
    // 実行: 1 回目は取得して保存し、2 回目は registry と配信元が応えない
    const first = await exportHtml();
    await stub.setMode({ registry: "hang", dist: "drop" });
    const editor = vscode.window.activeTextEditor;
    assert.ok(editor);
    await replaceFirstLine({ editor, text: "# オフラインの見出し" });
    const second = await exportHtml();
    // 検証
    assert.strictEqual(first?.fsPath, path);
    assert.strictEqual(second?.fsPath, path);
    assert.ok(
      (await readFixture("docs/guide.html")).includes("オフラインの見出し"),
    );
    assert.deepStrictEqual(messages.error, []);
    assert.deepStrictEqual(await distRequests(), [
      distPath({ version: "0.10.0", file: "index.js" }),
    ]);
  });

  // develop の配布物を取得したとき、更新前の配布物を削除してリリースバージョンを残す（正常系（更新前の develop の配布物を削除する））
  test("test_normal_when_old_develop_dist_removed", async () => {
    // 準備
    await resetSavedDist(["0.10.0", "0.11.0-develop.gaaaaaaa", "v0.9.0"]);
    await stub.setDistTags({
      latest: "0.10.0",
      develop: "0.11.0-develop.gbbbbbbb",
    });
    await setSetting({ key: "version", value: "develop" });
    await openGuide();
    trackFile("docs/guide.html");
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    assert.deepStrictEqual(messages.error, []);
    assert.ok(existsSync(join(workspaceDir(), "docs", "guide.html")));
    assert.deepStrictEqual(await savedDistVersions(), [
      "0.10.0",
      "0.11.0-develop.gbbbbbbb",
    ]);
  });

  // develop の配布物を取得できないときは、保存したものへ戻らずに理由を通知する（異常系（develop の配布物を取得できない・通知））
  test("test_error_when_develop_dist_unavailable", async () => {
    // 準備: 同じバージョンを一度書き出し、書き出した HTML を削除する
    const version = "0.11.0-develop.gbbbbbbb";
    await resetSavedDist(["0.10.0"]);
    await stub.setDistTags({ latest: "0.10.0", develop: version });
    await setSetting({ key: "version", value: "develop" });
    await openGuide();
    trackFile("docs/guide.html");
    const path = join(workspaceDir(), "docs", "guide.html");
    await vscode.commands.executeCommand("mdmark.exportHtml");
    assert.ok(existsSync(path), "準備の書き出しが終わらない");
    await rm(path);
    const saved = await savedDistFiles();
    assert.ok(saved.some((file) => file.startsWith(version)));
    await setSetting({ key: "timeouts.responseSec", value: 2 });
    await stub.setMode({ registry: "ok", dist: "drop" });
    clearMessages();
    // 実行
    const result = await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    assert.strictEqual(result, undefined);
    assert.ok(!existsSync(path));
    assert.strictEqual(messages.error.length, 1);
    assert.ok(messages.error[0]?.includes(version));
    assert.deepStrictEqual(await savedDistFiles(), saved);
  });

  // 配布物の応答が無いときは、設定した上限で打ち切り、進捗の通知を閉じてから理由を通知する（異常系（配布物の応答が上限まで返らない・通知））
  test("test_error_when_dist_stalled", async () => {
    // 準備
    await resetSavedDist([]);
    await setSetting({ key: "timeouts.responseSec", value: 2 });
    await openGuide();
    trackFile("docs/guide.html");
    await stub.setMode({ registry: "ok", dist: "hang" });
    clearMessages();
    // 実行
    const result = await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    assert.strictEqual(result, undefined);
    assert.ok(!existsSync(join(workspaceDir(), "docs", "guide.html")));
    assert.strictEqual(messages.error.length, 1);
    const [message = ""] = messages.error;
    assert.ok(message.includes("2 秒"));
    assert.ok(message.includes("mdmark.timeouts.responseSec"));
    assert.deepStrictEqual(progresses, [
      { title: "mdmark を読み込んでいます", errorsAtClose: 0 },
    ]);
    assert.ok(
      !(await savedDistFiles()).some((file) => file.endsWith("index.js")),
    );
  });

  // 相対パスの mermaid.url を、本体と chunk をまとめた data: の URL で埋め、Chromium で file:// で開いて描く
  test("test_normal_when_relative_mermaid", async function () {
    // 5MB の mermaid を esbuild-wasm でまとめる書き出しを最大 120 秒待つ
    this.timeout(LONG_TEST_TIMEOUT_MS);
    // 準備
    const dist = join(REPO_ROOT, "node_modules", "mermaid", "dist");
    await cp(
      join(dist, "mermaid.esm.min.mjs"),
      join(workspaceDir(), "libs", "mermaid", "mermaid.esm.min.mjs"),
    );
    await cp(
      join(dist, "chunks", "mermaid.esm.min"),
      join(workspaceDir(), "libs", "mermaid", "chunks", "mermaid.esm.min"),
      { recursive: true },
    );
    trackFile("libs/mermaid");
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "mermaid:\n  url: ./libs/mermaid/mermaid.esm.min.mjs\n",
    });
    await writeFixture({
      relative: "docs/flow.md",
      content:
        '<!-- features: {"map": false} -->\n\n# 図\n\n```mermaid\nflowchart LR\n  A[受付] --> B[回答]\n```\n',
    });
    await openMarkdown("docs/flow.md");
    trackFile("docs/flow.html");
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    const path = join(workspaceDir(), "docs", "flow.html");
    await waitFor({
      condition: () => existsSync(path),
      options: {
        message: "書き出されない",
        timeout: 120_000,
      },
    });
    const html = await readFixture("docs/flow.html");
    const { config } = exportedData(html);
    assert.ok(config.mermaid?.url?.startsWith("data:text/javascript"));
    const exported = await openExported({ path });
    try {
      await exported.page.waitForSelector(
        'figure.mdmark-diagram[data-diagram="mermaid"] .mdmark-mermaid > svg',
        { timeout: 60_000 },
      );
      assert.strictEqual(
        await exported.page.locator(".mdmark-notice").count(),
        0,
      );
    } finally {
      await exported.close();
    }
  });

  // 相対パスの syntax.url の本体と文書が使用する言語のモジュールを data: の URL にして import map で割り当て、Chromium で file:// で開いて色分けし、ツールチップを参照の下に出す（正常系（ツールチップの位置と相対パスの色分けのライブラリ））
  test("test_normal_when_tooltips_and_relative_syntax", async () => {
    // 準備
    await copyHighlight();
    const unused = join(workspaceDir(), "hljs", "languages", "python.min.js");
    await writeFile(
      unused,
      `${await readFile(unused, "utf8")}\n// ${UNUSED_LANGUAGE_SIGN}\n`,
    );
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "tooltips:\n  placement: bottom\nsyntax:\n  url: ./hljs/\n",
    });
    await writeFixture({
      relative: "docs/syntax.md",
      content: TOOLTIP_SYNTAX_MARKDOWN,
    });
    await openMarkdown("docs/syntax.md");
    trackFile("docs/syntax.html");
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証: 埋めた設定と import map
    const path = join(workspaceDir(), "docs", "syntax.html");
    await waitFor({
      condition: () => existsSync(path),
      options: {
        message: "書き出されない",
        timeout: 60_000,
      },
    });
    const html = await readFixture("docs/syntax.html");
    const { config } = exportedData(html);
    assert.deepStrictEqual(config.tooltips, { placement: "bottom" });
    const folder = `${pathToFileURL(join(workspaceDir(), "hljs")).href}/`;
    assert.strictEqual(config.syntax?.url, folder);
    const importMap = /<script type="importmap">([\s\S]*?)<\/script>/.exec(
      html,
    )?.[1];
    assert.ok(importMap, "import map が無い");
    const imports = checked({
      value: valueAt({ value: JSON.parse(importMap), path: ["imports"] }),
      is: recordOf(isString),
    });
    assert.deepStrictEqual(Object.keys(imports).sort(), [
      `${folder}core.min.js`,
      `${folder}languages/typescript.min.js`,
    ]);
    for (const url of Object.values(imports)) {
      assert.ok(url.startsWith("data:text/javascript"), url.slice(0, 40));
    }
    assert.ok(!decodedDataUrls(html).includes(UNUSED_LANGUAGE_SIGN));
    // 検証: file:// で開いて色分けし、ツールチップを参照の下に出す
    const fileRequests: string[] = [];
    const exported = await openExported({
      path,
      setup: (page) => {
        page.on("request", (request) => {
          if (request.url().startsWith("file:")) {
            fileRequests.push(request.url());
          }
        });
        return Promise.resolve();
      },
    });
    try {
      await exported.page.waitForSelector('pre code [class^="hljs-"]');
      assert.strictEqual(
        await exported.page.locator(".mdmark-notice").count(),
        0,
      );
      await exported.page.focus(".mdmark-fn-link");
      await exported.page.waitForSelector(
        ".mdmark-fn-ref.is-open .mdmark-fn-tip",
      );
      const link = await exported.page.locator(".mdmark-fn-link").boundingBox();
      const tip = await exported.page
        .locator(".mdmark-fn-ref.is-open .mdmark-fn-tip")
        .boundingBox();
      assert.ok(link && tip);
      assert.ok(
        tip.y >= link.y + link.height - 1,
        JSON.stringify({ link, tip }),
      );
      assert.deepStrictEqual(
        fileRequests.filter((url) => url !== exportedUrl("docs/syntax.html")),
        [],
      );
    } finally {
      await exported.close();
    }
  });

  // 相対パスの libraries と html-scripts.url を data: の URL で埋め、Chromium で file:// で開いて描く
  test("test_normal_when_relative_libraries", async () => {
    // 準備
    await writeLocalLibraries();
    await writeFixture({
      relative: "docs/guide.md",
      content: `# 手元のライブラリ\n\n${LOCAL_LIBRARIES_EXTRA}`,
    });
    await openMarkdown("docs/guide.md");
    trackFile("docs/guide.html");
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    const path = join(workspaceDir(), "docs", "guide.html");
    await waitFor({
      condition: () => existsSync(path),
      options: { message: "書き出されない" },
    });
    const html = await readFixture("docs/guide.html");
    const { config } = exportedData(html);
    assert.ok(
      config.libraries?.["test-lib"]?.startsWith("data:text/javascript"),
    );
    assert.ok(config["html-scripts"]?.url?.startsWith("data:text/javascript"));
    assert.ok(!Object.hasOwn(config.libraries ?? {}, "unused-lib"));
    assert.ok(!decodedDataUrls(html).includes(UNUSED_LIBRARY_SIGN));
    const fileRequests: string[] = [];
    const exported = await openExported({
      path,
      setup: (page) => {
        page.on("request", (request) => {
          if (request.url().startsWith("file:")) {
            fileRequests.push(request.url());
          }
        });
        return Promise.resolve();
      },
    });
    try {
      await exported.page.waitForFunction(
        () =>
          document.querySelector(".mdmark-embed")?.textContent ===
            "drawn-local" &&
          document.querySelector(".box")?.textContent === "ran-ts",
      );
      assert.strictEqual(
        await exported.page.locator(".mdmark-notice").count(),
        0,
      );
      assert.deepStrictEqual(
        fileRequests.filter((url) => url !== exportedUrl("docs/guide.html")),
        [],
      );
    } finally {
      await exported.close();
    }
  });

  // mdmark.preview.theme によらず、設定ファイルの colorScheme を埋めた HTML を書き出す
  test("test_normal_when_config_color_scheme", async () => {
    // 準備
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "colorScheme: dark\n",
    });
    await openGuide();
    await setSetting({ key: "preview.theme", value: "light" });
    trackFile("docs/guide.html");
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    const path = join(workspaceDir(), "docs", "guide.html");
    await waitFor({
      condition: () => existsSync(path),
      options: { message: "書き出されない" },
    });
    assert.match(await readFixture("docs/guide.html"), /"colorScheme":"dark"/);
    const exported = await openExported({
      path,
      setup: async (page) => {
        await page.emulateMedia({ colorScheme: "light" });
      },
    });
    try {
      await exported.page.waitForSelector(".mdmark h1");
      const root = await exported.page.evaluate(() => {
        const element = document.querySelector("[data-mdmark-color-theme]");
        return {
          dark: element?.classList.contains("mdmark-theme-dark") ?? false,
          background: element
            ? getComputedStyle(element)
                .getPropertyValue("--mdmark-color-bg")
                .trim()
            : "",
        };
      });
      assert.deepStrictEqual(root, { dark: true, background: "#131316" });
    } finally {
      await exported.close();
    }
  });

  // 設定ファイルの labels を埋めた HTML を書き出し、開いた HTML で操作できる部品のボタンを設定の文言で描く
  test("test_normal_when_param_copy_label", async () => {
    // 準備
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "labels:\n  paramCopy: コピー\n",
    });
    await openGuide({ extra: await paramMarkdown() });
    trackFile("docs/guide.html");
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    const path = join(workspaceDir(), "docs", "guide.html");
    await waitFor({
      condition: () => existsSync(path),
      options: { message: "書き出されない" },
    });
    assert.match(
      await readFixture("docs/guide.html"),
      /"labels":\{"paramCopy":"コピー"\}/,
    );
    const exported = await openExported({ path });
    try {
      const button = exported.page.locator("button.mdmark-param-copy");
      await button.waitFor();
      assert.strictEqual(await button.textContent(), "コピー");
    } finally {
      await exported.close();
    }
  });
  // 設定の code と media を書き出した HTML に埋め、file:// で開いてマーカーの無いコードブロックを折り返し、大きさを記載しない動画を設定の幅と高さの上限で描く
  test("test_normal_when_code_wrap_and_media", async () => {
    // 準備
    const samples = join(REPO_ROOT, "docs/mock/refs/263/assets/media");
    await writeFixture({
      relative: "docs/clip.mp4",
      content: await readFile(join(samples, "demo.mp4")),
    });
    await writeFixture({
      relative: "docs/guide.md",
      content: CODE_WRAP_MEDIA_MARKDOWN,
    });
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: CODE_WRAP_MEDIA_CONFIG,
    });
    await openMarkdown("docs/guide.md");
    trackFile("docs/guide.html");
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証: 埋めた設定
    const path = join(workspaceDir(), "docs", "guide.html");
    await waitFor({
      condition: () => existsSync(path),
      options: { message: "書き出されない" },
    });
    const { config } = exportedData(await readFixture("docs/guide.html"));
    assert.deepStrictEqual(config.code, { wrap: true });
    assert.deepStrictEqual(config.media, { width: "50%", "max-height": "40%" });
    // 検証: file:// で開いて、コードブロックを折り返し、動画を設定の幅と高さの上限で描く
    const exported = await openExported({ path });
    try {
      await exported.page.waitForSelector("pre.mdmark-code-wrap");
      await exported.page.waitForSelector("video");
      const pre = await exported.page.$eval(
        "pre.mdmark-code-wrap",
        (element) => ({
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
        }),
      );
      const figure = await exported.page.$eval(".mdmark-media", (element) => ({
        width: element.getBoundingClientRect().width,
        body: element.parentElement?.clientWidth ?? 0,
      }));
      const video = await exported.page.$eval("video", (element) => ({
        width: element.getBoundingClientRect().width,
        maxHeight: getComputedStyle(element).maxHeight,
        viewport: document.documentElement.clientHeight,
      }));
      assert.ok(pre.scrollWidth <= pre.clientWidth, JSON.stringify(pre));
      assert.ok(
        Math.abs(figure.width - figure.body * 0.5) <= 1,
        JSON.stringify(figure),
      );
      assert.ok(
        video.width <= figure.width + 1,
        JSON.stringify({ video, figure }),
      );
      assert.ok(
        Math.abs(Number.parseFloat(video.maxHeight) - video.viewport * 0.4) <=
          1,
        JSON.stringify(video),
      );
    } finally {
      await exported.close();
    }
  });
});

suite("ブラウザで開く", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
    installProgress();
  });
  suiteTeardown(async () => {
    await browser?.close();
    browser = undefined;
  });
  teardown(async () => {
    await chmod(join(workspaceDir(), "locked"), 0o755).catch(() => undefined);
    await resetEnvironment();
  });

  // 書き出した HTML が無くても、書き出してから開く
  test("test_normal", async () => {
    // 準備
    await openGuide();
    const editor = vscode.window.activeTextEditor;
    assert.ok(editor);
    await editor.edit((builder) => {
      builder.replace(editor.document.lineAt(0).range, "# 保存前の見出し");
    });
    trackFile("docs/guide.html");
    assert.ok(!existsSync(join(workspaceDir(), "docs", "guide.html")));
    // 実行
    await vscode.commands.executeCommand("mdmark.openInBrowser");
    // 検証
    assert.deepStrictEqual(opened, [exportedUrl("docs/guide.html")]);
    assert.deepStrictEqual(messages.info, []);
    const exported = await openExported({
      path: join(workspaceDir(), "docs", "guide.html"),
    });
    try {
      await exported.page.waitForSelector("h1");
      assert.strictEqual(
        await exported.page.locator("h1").first().innerText(),
        "保存前の見出し",
      );
    } finally {
      await exported.close();
    }
  });

  // 書き出せないときはブラウザを開かない
  test("test_error_when_output_unwritable", async () => {
    // 準備
    await openGuide();
    await createReadOnlyDir("locked");
    await setSetting({ key: "export.outputDir", value: "locked/out" });
    // 実行
    await vscode.commands.executeCommand("mdmark.openInBrowser");
    // 検証
    assert.strictEqual(messages.error.length, 1);
    assertExportFailedNotice(messages.error[0]);
    assert.deepStrictEqual(opened, []);
  });

  // 設定ファイルの colorTheme を mdmark.colorTheme で上書きしたテーマで、書き出した HTML を描く
  test("test_normal_when_color_theme_selected", async () => {
    // 準備
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "colorTheme: theme-paper\n",
    });
    await openGuide();
    await setSetting({ key: "colorTheme", value: "theme-slate" });
    trackFile("docs/guide.html");
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    const path = join(workspaceDir(), "docs", "guide.html");
    await waitFor({
      condition: () => existsSync(path),
      options: { message: "書き出されない" },
    });
    assert.match(
      await readFixture("docs/guide.html"),
      /"config":\{"colorTheme":"theme-slate"\}/,
    );
    const exported = await openExported({
      path,
      setup: async (page) => {
        await page.emulateMedia({ colorScheme: "light" });
      },
    });
    try {
      await exported.page.waitForSelector(".mdmark h1");
      const background = await exported.page.evaluate(() => {
        const root = document.querySelector(".mdmark");
        return root ? getComputedStyle(root).backgroundColor : "";
      });
      assert.strictEqual(background, "rgb(248, 250, 252)");
    } finally {
      await exported.close();
    }
  });
});

/** `window.print` を呼ばれた時刻と、その時の `details` の開閉を記録する */
const recordPrint = async (page: playwright.Page): Promise<void> => {
  await page.addInitScript(() => {
    const records: unknown[] = [];
    Reflect.set(window, "__prints", records);
    // ブラウザの印刷は、ダイアログの前後に beforeprint・afterprint を送信する
    window.print = () => {
      window.dispatchEvent(new Event("beforeprint"));
      records.push({
        drawn: document.querySelectorAll(".mdmark-embed[data-mdmark-drawn]")
          .length,
        details: [...document.querySelectorAll("details")].map(
          (item) => item.open,
        ),
      });
      window.dispatchEvent(new Event("afterprint"));
    };
  });
};

/** 記録した `window.print` の呼び出し */
const prints = async (
  page: playwright.Page,
): Promise<Array<{ drawn: number; details: boolean[] }>> => {
  return checked({
    value: await page.evaluate((): unknown => Reflect.get(window, "__prints")),
    is: arrayOf(
      objectOf({ required: { drawn: isNumber, details: arrayOf(isBoolean) } }),
    ),
  });
};

suite("PDF に印刷", () => {
  let library: LibraryServer | undefined;

  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
    installProgress();
  });
  suiteTeardown(async () => {
    await browser?.close();
    browser = undefined;
  });
  teardown(async () => {
    await library?.close();
    library = undefined;
    await chmod(join(workspaceDir(), "locked"), 0o755).catch(() => undefined);
    await resetEnvironment();
  });

  /** 外部ライブラリのマーカーと閉じた `details` を持つ見本を開く */
  const openPrintGuide = async ({
    config = "",
  }: {
    /** 設定ファイルに追加する行 */
    config?: string;
  } = {}): Promise<void> => {
    library = await startLibraryServer({ delayMs: 500 });
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: `libraries:\n  my-lib: ${library.url}\n${config}`,
    });
    await openGuide({
      extra:
        "<details><summary>概要</summary>本文</details>\n\n<!-- my-lib -->\n",
    });
    trackFile("docs/guide.html");
  };

  // 描き終えた後に印刷のダイアログを出す HTML を書き出して開く
  test("test_normal", async () => {
    // 準備
    await openPrintGuide();
    // 実行
    await vscode.commands.executeCommand("mdmark.printToPdf");
    // 検証
    assert.deepStrictEqual(opened, [exportedUrl("docs/guide.html")]);
    const path = join(workspaceDir(), "docs", "guide.html");
    const exported = await openExported({ path, setup: recordPrint });
    try {
      await exported.page.waitForFunction(() => {
        const prints: unknown = Reflect.get(window, "__prints");
        return Array.isArray(prints) && prints.length > 0;
      });
      // 発生しないこと・変わらないことの確認のため、固定時間待つ
      await sleep(500);
      const calls = await prints(exported.page);
      assert.strictEqual(calls.length, 1);
      assert.strictEqual(calls[0]?.drawn, 1);
      assert.deepStrictEqual(calls[0].details, [true]);
    } finally {
      await exported.close();
    }
    // 続けて「ブラウザで開く」を呼ぶと、印刷を待つ処理が消える
    await vscode.commands.executeCommand("mdmark.openInBrowser");
    const again = await openExported({ path, setup: recordPrint });
    try {
      await again.page.waitForSelector(".mdmark-embed[data-mdmark-drawn]");
      // 発生しないこと・変わらないことの確認のため、固定時間待つ
      await sleep(1000);
      assert.deepStrictEqual(await prints(again.page), []);
    } finally {
      await again.close();
    }
    assert.ok((await readFixture("docs/guide.html")).length > 0);
  });

  /** 印刷する HTML を書き出し、フォントを読み込み終えないページで開いて、待ちの上限（秒）の前では印刷せず、上限で 1 回だけ印刷することを確認する。`console.warn` に出た文を返却する */
  const assertPrintedAt = async (limitSec: number): Promise<string[]> => {
    await vscode.commands.executeCommand("mdmark.printToPdf");
    const warnings: string[] = [];
    const exported = await openExported({
      path: join(workspaceDir(), "docs", "guide.html"),
      setup: async (page) => {
        page.on("console", (message) => {
          if (message.type() === "warning") {
            warnings.push(message.text());
          }
        });
        await recordPrint(page);
        await page.addInitScript(() => {
          Object.defineProperty(document.fonts, "ready", {
            get: () => new Promise(() => undefined),
          });
        });
        // 読み込みにかかった時間を数えないよう、ページの時計を止めて開く
        await page.clock.install({ time: 0 });
        await page.clock.pauseAt(1000);
      },
    });
    try {
      // 実行・検証: 上限の直前では呼ばれない
      await exported.page.clock.runFor(limitSec * 1000 - 1);
      assert.deepStrictEqual(await prints(exported.page), []);
      // 上限で 1 回呼ばれ、その後は呼ばれない
      await exported.page.clock.runFor(1);
      assert.strictEqual((await prints(exported.page)).length, 1);
      await exported.page.clock.runFor(limitSec * 1000);
      assert.strictEqual((await prints(exported.page)).length, 1);
    } finally {
      await exported.close();
    }
    return warnings;
  };

  // 描き終えたことを確認できないまま待ちの上限（既定は 120 秒）を超えたら、そのまま印刷する
  test("test_normal_when_wait_limit_reached", async () => {
    // 準備
    await openPrintGuide();
    // 実行・検証
    await assertPrintedAt(120);
  });

  // 印刷を待つ上限は、モジュールの読み込みの上限に 60 秒を加えた値か、mdmark.timeouts.printSec にする
  test("test_normal_when_print_limit_configured", async () => {
    // 準備: printSec は既定（null）のまま、モジュールの読み込みの上限のみを変える
    await openPrintGuide({ config: "timeouts:\n  moduleSec: 100\n" });
    // 実行・検証
    const derived = await assertPrintedAt(160);
    // 準備: printSec を指定する
    await setSetting({ key: "timeouts.printSec", value: 5 });
    // 実行・検証
    const configured = await assertPrintedAt(5);
    for (const [warnings, limit] of [
      [derived, "160 秒"],
      [configured, "5 秒"],
    ] as const) {
      assert.ok(
        warnings.some(
          (text) =>
            text.includes(limit) && text.includes("mdmark.timeouts.printSec"),
        ),
        `${limit}の警告が無い: ${warnings.join(" / ")}`,
      );
    }
  });

  // mdmark.colorTheme で選んだテーマで書き出し、ブラウザがダークでも印刷の間はそのテーマの明るい配色にする
  test("test_normal_when_color_theme_selected", async () => {
    // 準備
    await setSetting({ key: "colorTheme", value: "theme-slate" });
    // リンク 1 つだけの段落はカードにするため、文の中にリンクを配置する
    await openGuide({
      extra: "詳しくは [リンク](https://example.com/) を確認する。\n",
    });
    trackFile("docs/guide.html");
    // 実行
    await vscode.commands.executeCommand("mdmark.printToPdf");
    // 検証
    const path = join(workspaceDir(), "docs", "guide.html");
    const exported = await openExported({
      path,
      setup: async (page) => {
        await page.emulateMedia({ colorScheme: "dark" });
        // 印刷のダイアログの代わりに、呼ばれたことだけを記録する
        await page.addInitScript(() => {
          Reflect.set(window, "__printed", false);
          window.print = () => {
            Reflect.set(window, "__printed", true);
          };
        });
      },
    });
    /** リンクの色の計算値 */
    const readLinkColor = () =>
      exported.page.evaluate(() => {
        const link = document.querySelector(
          '.mdmark a[href^="https://example.com"]',
        );
        return link ? getComputedStyle(link).color : "";
      });
    try {
      await exported.page.waitForFunction(
        () => Reflect.get(window, "__printed") === true,
      );
      // ダークの画面では theme-slate の暗い配色（印刷にする前に確認する）
      assert.strictEqual(await readLinkColor(), "rgb(125, 211, 252)");
      // 印刷のメディアでは、OS がダークでも theme-slate の明るい配色
      await exported.page.emulateMedia({ media: "print", colorScheme: "dark" });
      assert.strictEqual(await readLinkColor(), "rgb(29, 78, 216)");
    } finally {
      await exported.close();
    }
  });

  // 書き出せないときはブラウザを開かない
  test("test_error_when_output_unwritable", async () => {
    // 準備
    await openGuide();
    await createReadOnlyDir("locked");
    await setSetting({ key: "export.outputDir", value: "locked/out" });
    // 実行
    await vscode.commands.executeCommand("mdmark.printToPdf");
    // 検証
    assert.strictEqual(messages.error.length, 1);
    assertExportFailedNotice(messages.error[0]);
    assert.deepStrictEqual(opened, []);
  });
});
