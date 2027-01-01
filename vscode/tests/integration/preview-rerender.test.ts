import * as assert from "node:assert";
import { createServer } from "node:http";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  defined,
  isString,
  recordOf,
} from "../../../src/shared/narrow.logic.ts";
import { SETTING_DEFAULTS } from "../../src/settings.ts";
import { checked, portOf } from "../checked.ts";
import { valueAt } from "../value-at.ts";
import {
  audit,
  blockAtTop,
  blockAtTopMessage,
  clickInPreview,
  closeRepositories,
  createRepo,
  extensionLogSince,
  extensionLogSize,
  failHtmlAssignment,
  failNextRender,
  gitUri,
  guideMarkdown,
  inspect,
  installMessages,
  installOpenExternal,
  installRecorder,
  lastPanel,
  openDiffView,
  openMarkdown,
  paramMarkdown,
  type RecordedPanel,
  readFixture,
  recordedPanels,
  recordHtmlUpdates,
  renders,
  replaceFirstLine,
  resetEnvironment,
  setSetting,
  settledStart,
  sleep,
  waitFor,
  waitForQuiet,
  waitForRendered,
  workspaceDir,
  writeFixture,
} from "./helpers.ts";

/** 外部ライブラリの代役のモジュール: マーカーの場所の文字を `drawn` にする */
const LIBRARY_SOURCE = `export function draw({ slot }) {
  slot.textContent = "drawn";
}
`;

/** 拡張機能が待ちを始める時刻と、テストが変更の通知で取る時刻の差、タイマーが早く発火する分の許容（ミリ秒） */
const TIMER_TOLERANCE_MS = 10;

/** 長い文書の見出し A の行（0 始まり）。前に 8 つの段落を配置し、文書の先頭から離す */
const HEADING_A_LINE = 18;
/** 見えている範囲の先頭を見出し A の途中に配置する位置（元の行番号）。見出し A と次の段落の間を 4 分の 1 だけ進めた位置 */
const WITHIN_HEADING_A = HEADING_A_LINE + 0.5;
/** 長い文書の見出し B の行（0 始まり）。見出し A の下で、エディタを先頭から動かさずに見える範囲にある */
const HEADING_B_LINE = 26;

/** 段落を `count` 個並べた行（段落ごとに空行を挟む） */
const paragraphs = ({
  prefix,
  count,
}: {
  prefix: string;
  count: number;
}): string[] => {
  return Array.from({ length: count }, (...[, index]) => [
    `${prefix}-${String(index + 1)} 段落の本文です。`,
    "",
  ]).flat();
};

/** 見出し A・B の後ろに画面の高さを大きく超える段落を持つ Markdown。`first` は最初の段落の文 */
const longMarkdown = (first = "最初の段落です。"): string => {
  const lines = [
    "# 長い文書",
    "",
    first,
    "",
    ...paragraphs({ prefix: "前", count: 7 }),
    "## 見出し A",
    "",
    ...paragraphs({ prefix: "A", count: 3 }),
    "## 見出し B",
    "",
    ...paragraphs({ prefix: "B", count: 200 }),
  ];
  assert.strictEqual(lines[HEADING_A_LINE], "## 見出し A");
  assert.strictEqual(lines[HEADING_B_LINE], "## 見出し B");
  return lines.join("\n");
};

/** Webview で、`text` を含む見出し（h2）の見えている範囲の先頭からの位置 */
const headingTop = async (text: string): Promise<number | undefined> => {
  return (await inspect({ selector: "h2" })).find((item) =>
    item.text.includes(text),
  )?.top;
};

/** プレビューを `line` の位置が先頭に来るまでスクロールし、止まった後の見出し A の位置を返却する（エディタは動かさない） */
const scrollPreviewTo = async ({
  record,
  line,
}: {
  record: RecordedPanel;
  line: number;
}): Promise<number> => {
  const start = await headingTop("見出し A");
  // 拡張機能を経由せずに Webview へ送信し、Webview の中だけでスクロールする
  await record.postRaw({ type: "scrollToLine", line });
  await waitFor({
    condition: async () => (await headingTop("見出し A")) !== start,
    options: {
      message: "プレビューがスクロールしない",
    },
  });
  // スクロールの通知で見えている先頭の行を保存し終えるまで待つ
  await waitForQuiet(record);
  const top = await headingTop("見出し A");
  assert.ok(top !== undefined, "見出し A が無い");
  return top;
};

/** 狭い幅の右側の目次を上端の帯にしているときの、帯の下端（帯が無いときは 0）。帯は 1 行分の高さで、広い幅の右の列は画面の高さいっぱいの縦長 */
const bandBottom = async (): Promise<number> => {
  const [aside] = await inspect({ selector: ".mdmark-side-toc" });
  return aside !== undefined && aside.height < 120
    ? aside.top + aside.height
    : 0;
};

/** 見出し A の上端が、見えている範囲の先頭（上端の帯があればその下端）より上に出ていることを確認する */
const assertWithinHeadingA = async (top: number): Promise<void> => {
  const inset = await bandBottom();
  assert.ok(
    top < inset,
    `見出し A の上端が見えている範囲の先頭より上に出ていない: ${String(top)}（先頭 ${String(inset)}）`,
  );
};

/** `panel` と同じ列で Markdown でないファイルを開き、パネルを背面に回す（Markdown を開くとプレビューがその文書へ追従する） */
const hidePanel = async (record: RecordedPanel): Promise<void> => {
  await writeFixture({ relative: "notes.txt", content: "メモ\n" });
  const notes = await vscode.workspace.openTextDocument(
    vscode.Uri.file(join(workspaceDir(), "notes.txt")),
  );
  await vscode.window.showTextDocument(notes, record.panel.viewColumn);
  await waitFor({
    condition: () => !record.panel.visible,
    options: { message: "背面に回らない" },
  });
};

/** セクションの数 */
const SECTIONS = 10;
/** 1 つのセクションの行数（見出し 1 行・空行 1 行・40 段落 × 2 行） */
const SECTION_LINES = 82;
/** `b.md` の見出しの前に配置する注意書きと画像の行数 */
const B_HEADER_LINES = 6;

/** `prefix` の見出しで区切った 10 のセクションを持ち、画面の高さの 3 倍を超える Markdown の行 */
const sectionLines = (prefix: string): string[] => {
  return Array.from({ length: SECTIONS }, (...[, section]) => [
    `## ${prefix} ${String(section + 1)}`,
    "",
    ...paragraphs({ prefix: `${prefix}${String(section + 1)}`, count: 40 }),
  ]).flat();
};

/** 注意書きと相対パスの画像 `images/b.png` の後ろに 10 のセクションを持つ `b.md` の Markdown */
const bMarkdown = (): string => {
  const header = [
    "> [!NOTE]",
    "> b の注意書き",
    "",
    "![b の画像](images/b.png)",
    "",
    "",
  ];
  assert.strictEqual(header.length, B_HEADER_LINES);
  return [...header, ...sectionLines("B セクション")].join("\n");
};

/** `n` 番目のセクション（1 始まり）の見出しの行（0 始まり）。`offset` は見出しの前の行数 */
const sectionLine = ({
  n,
  offset = 0,
}: {
  n: number;
  offset?: number;
}): number => {
  return offset + (n - 1) * SECTION_LINES;
};

/** 1 x 1 の PNG */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

/** Webview で、`text` を含む見出し（h2）が、見えている先頭（狭い幅の帯があればその下端）から 1 行分の高さの中にあるか */
const headingNearTop = async (text: string): Promise<boolean> => {
  const top = await headingTop(text);
  const [paragraph] = await inspect({ selector: "p[data-source-line]" });
  const inset = await bandBottom();
  return (
    top !== undefined &&
    paragraph !== undefined &&
    Math.abs(top - inset) <= paragraph.height
  );
};

/** エディタで `line` を見えている先頭にし、スクロールが止まるまで待つ */
const revealAtTop = async ({
  editor,
  line,
}: {
  editor: vscode.TextEditor;
  line: number;
}): Promise<number> => {
  editor.revealRange(
    new vscode.Range(line, 0, line, 0),
    vscode.TextEditorRevealType.AtTop,
  );
  // スクロールが始まる前の位置を、止まった位置とみなさない（AtTop は指定した行の手前に数行を空ける）
  const start = (): number => editor.visibleRanges[0]?.start.line ?? 0;
  await waitFor({
    condition: () => start() <= line && start() > line - 10,
    options: {
      message: () =>
        `${String(line)} 行を先頭にするスクロールが始まらない: ${String(start())}`,
    },
  });
  return settledStart(editor);
};

/** 長い `a.md` と、`docs/` に配置した注意書きと画像を持つ長い `b.md`（`docs/mdmark.config.yaml` で `features.callout: false`）を左の列のタブで開き、`b.md` の見えている先頭を 5 番目のセクションの見出しにして、`a.md` を表にして右の列にプレビューを開く。`bStart` は `b.md` の見えている先頭の行 */
const openTwoFolders = async (): Promise<{
  a: vscode.TextEditor;
  b: vscode.TextEditor;
  bStart: number;
  record: RecordedPanel;
}> => {
  await writeFixture({
    relative: "a.md",
    content: sectionLines("A セクション").join("\n"),
  });
  await writeFixture({ relative: "docs/b.md", content: bMarkdown() });
  await writeFixture({ relative: "docs/images/b.png", content: PNG });
  await writeFixture({
    relative: "docs/mdmark.config.yaml",
    content: "features:\n  callout: false\n",
  });
  const b = await openMarkdown("docs/b.md");
  const bStart = await revealAtTop({
    editor: b,
    line: sectionLine({ n: 5, offset: B_HEADER_LINES }),
  });
  const a = await openMarkdown("a.md");
  await vscode.commands.executeCommand("mdmark.openPreviewToSide");
  const record = lastPanel();
  await waitForRendered({ record });
  await waitForQuiet(record);
  return { a, b, bStart, record };
};

/** 左の列で `editor` の文書のタブを選び、VS Code が `start` の行まで見えている位置を復元するまで待つ */
const selectTab = async ({
  editor,
  start,
}: {
  editor: vscode.TextEditor;
  start: number;
}): Promise<void> => {
  const shown = await vscode.window.showTextDocument(
    editor.document,
    vscode.ViewColumn.One,
  );
  await waitFor({
    condition: () => shown.visibleRanges[0]?.start.line === start,
    options: {
      message: () =>
        `${editor.document.fileName} の見えている先頭が ${String(start)} 行に戻らない: ${String(shown.visibleRanges[0]?.start.line)}`,
    },
  });
};

/** 拡張機能のログに `texts` を全て持つ `error` の行が出るまで待ち、その行が 1 行だけであることを確認する */
const assertErrorLogged = async ({
  offset,
  texts,
}: {
  offset: number;
  texts: string[];
}): Promise<void> => {
  const errors = async (): Promise<string[]> =>
    (await extensionLogSince(offset)).filter((line) =>
      ["[error]", ...texts].every((text) => line.includes(text)),
    );
  await waitFor({
    condition: async () => (await errors()).length > 0,
    options: {
      message: async () =>
        `error の行が出ない: ${texts.join("・")}\n${(await extensionLogSince(offset)).join("\n")}`,
    },
  });
  assert.strictEqual((await errors()).length, 1);
};

/** Webview に `text` を含む h1 が描かれるまで待つ */
const waitForTitle = async (text: string): Promise<void> => {
  await waitFor({
    condition: async () =>
      (await inspect({ selector: "h1" })).some((item) =>
        item.text.includes(text),
      ),
    options: { message: `${text} の見出しを描かない` },
  });
};

/** 今の Webview の HTML の `<base>` の URL（無ければ空文字） */
const htmlBaseOf = (record: RecordedPanel): string =>
  /<base[^>]*href="([^"]*)"/.exec(record.panel.webview.html)?.[1] ?? "";

/** プレビューの追従がどこまで進んだかを表す行（fail のメッセージに添える） */
const followState = async ({
  record,
  logOffset,
}: {
  record: RecordedPanel;
  logOffset: number;
}): Promise<string> => {
  const { activeTabGroup } = vscode.window.tabGroups;
  const input = activeTabGroup.activeTab?.input;
  return [
    `パネル: ${record.panel.title}（列 ${String(record.panel.viewColumn)}・visible ${String(record.panel.visible)}）`,
    `アクティブな列: ${String(activeTabGroup.viewColumn)}`,
    `アクティブなタブ: ${activeTabGroup.activeTab?.label ?? "なし"}（差分ビュー ${String(input instanceof vscode.TabInputTextDiff)}）`,
    `アクティブなエディタ: ${String(vscode.window.activeTextEditor?.document.uri)}`,
    `render の URI: ${renders(record)
      .map((message) => message.uri)
      .join(", ")}`,
    `ready の回数: ${String(record.received.filter((message) => message.type === "ready").length)}`,
    "拡張機能のログ:",
    ...(await extensionLogSince(logOffset)),
  ].join("\n");
};

/** `relative` の文書の URI の文字列 */
const uriOf = (relative: string): string => {
  return vscode.Uri.file(join(workspaceDir(), relative)).toString();
};

/** Markdown の文書の `line` 行目を書き換える（保存はしない） */
const replaceLine = async ({
  editor,
  line,
  text,
}: {
  editor: vscode.TextEditor;
  line: number;
  text: string;
}): Promise<void> => {
  const range = editor.document.lineAt(line).range;
  await editor.edit((builder) => {
    builder.replace(range, text);
  });
};

/** 設定ファイルを持たず注意書きを持つ Markdown でプレビューを開き、最初の描画を待つ */
const openGuide = async ({
  config,
  configPath,
}: {
  config?: string;
  configPath?: string;
} = {}): Promise<{ editor: vscode.TextEditor; record: RecordedPanel }> => {
  await writeFixture({ relative: "guide.md", content: await guideMarkdown() });
  if (config !== undefined) {
    await writeFixture({
      relative: configPath ?? "mdmark.config.yaml",
      content: config,
    });
  }
  const editor = await openMarkdown("guide.md");
  await vscode.commands.executeCommand("mdmark.openPreviewToSide");
  const record = lastPanel();
  await waitForRendered({ record });
  return { editor, record };
};

suite("プレビューを再描画する", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
  });
  teardown(async () => {
    await closeRepositories();
    await resetEnvironment();
  });

  // 打つたびに待ち、最後の全文だけを送信する（正常系）
  test("test_normal", async () => {
    // 準備
    const { editor, record } = await openGuide();
    const before = renders(record).length;
    // 最後の書き換えの時刻は、拡張機能が待ちを始めるのと同じ文書の変更の通知で取る
    let lastEdit = 0;
    const watcher = vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document === editor.document) {
        lastEdit = Date.now();
      }
    });
    // 実行: 100 ms おきに 3 回書き換える（保存しない）
    try {
      for (const text of ["# 見出し 1", "# 見出し 2", "# 見出し 3"]) {
        await replaceFirstLine({ editor, text });
        // 続けて入力する間隔を空ける
        await sleep(100);
      }
    } finally {
      watcher.dispose();
    }
    // 検証
    await waitFor({ condition: () => renders(record).length > before });
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(600);
    const sent = renders(record).slice(before);
    assert.strictEqual(sent.length, 1);
    assert.ok(sent[0]?.markdown.startsWith("# 見出し 3"));
    const sentAt = record.sentAt[record.sent.indexOf(defined(sent[0]))] ?? 0;
    assert.ok(
      sentAt - lastEdit >= SETTING_DEFAULTS.updateDelayMs - TIMER_TOLERANCE_MS,
      `最後の書き換えから ${String(sentAt - lastEdit)} ms`,
    );
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "h1" })).some((item) =>
          item.text.includes("見出し 3"),
        ),
    });
  });

  // liveUpdate が false のときは保存でだけ送信する（正常系）
  test("test_normal_when_live_update_off", async () => {
    // 準備
    await setSetting({ key: "preview.liveUpdate", value: false });
    const { editor, record } = await openGuide();
    const before = renders(record).length;
    // 実行・検証: 保存する前は送信しない
    await replaceFirstLine({ editor, text: "# 書き換えた見出し" });
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(700);
    assert.strictEqual(renders(record).length, before);
    // 保存すると 1 回送る
    await editor.document.save();
    await waitFor({ condition: () => renders(record).length === before + 1 });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "h1" })).some((item) =>
          item.text.includes("書き換えた見出し"),
        ),
    });
  });

  // 設定ファイルの保存で、新しい features で再描画する（正常系）
  test("test_normal_when_config_saved", async () => {
    // 準備
    const { record } = await openGuide({ config: "# 設定\n" });
    assert.ok((await inspect({ selector: ".markdown-alert" })).length > 0);
    const before = renders(record).length;
    // 実行
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "features:\n  callout: false\n",
    });
    // 検証
    await waitFor({
      condition: () => renders(record).length > before,
      options: {
        message: "再描画されない",
      },
    });
    assert.deepStrictEqual(renders(record).at(-1)?.config.features, {
      callout: false,
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".markdown-alert" })).length === 0,
    });
    assert.ok((await inspect({ selector: "blockquote" })).length > 0);
  });

  // 設定ファイルの labels を config に入れ、操作できる部品のボタンを設定の文言で再描画する（正常系）
  test("test_normal_when_param_copy_label_configured", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: await paramMarkdown(),
    });
    await writeFixture({ relative: "mdmark.config.yaml", content: "# 設定\n" });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    const before = renders(record).length;
    // 実行
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "labels:\n  paramCopy: コピー\n",
    });
    // 検証
    await waitFor({
      condition: () => renders(record).length > before,
      options: {
        message: "再描画されない",
      },
    });
    assert.deepStrictEqual(renders(record).at(-1)?.config.labels, {
      paramCopy: "コピー",
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "button.mdmark-param-copy" })).some(
          (item) => item.text === "コピー",
        ),
    });
  });

  // 設定ファイルの map を config に入れ、map の図を設定の種類と線で再描画する（正常系）
  test("test_normal_when_map_configured", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: [
        "# 案内",
        "",
        "<!-- map -->",
        "",
        "```mermaid",
        "flowchart LR",
        '  doc["文書"]:::store',
        '  read["読み取り"]',
        "  doc -.-> read",
        "```",
        "",
        "<!-- /map -->",
        "",
      ].join("\n"),
    });
    await writeFixture({ relative: "mdmark.config.yaml", content: "# 設定\n" });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    const config = (shape: string) =>
      [
        "map:",
        "  kinds:",
        `    store: { label: 保存先, icon: database, shape: ${shape} }`,
        "  lines:",
        '    "-.->": { dash: dashed }',
        "",
      ].join("\n");
    const node = '[data-diagram="map"] .mdmark-diagram-node[data-node="doc"]';
    // 最後に送信した render の store の形状
    const lastShape = () =>
      valueAt({
        value: renders(record).at(-1)?.config.map,
        path: ["kinds", "store", "shape"],
      });
    // 実行
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: config("rect"),
    });
    // 検証: 書き込んだ形状の render を待つ（書き込みの前後の余分な再描画を数えない）
    await waitFor({
      condition: () => lastShape() === "rect",
      options: {
        message: "rect の render が送信されない",
      },
    });
    assert.deepStrictEqual(renders(record).at(-1)?.config.map, {
      kinds: { store: { label: "保存先", icon: "database", shape: "rect" } },
      lines: { "-.->": { dash: "dashed" } },
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: `${node} .mdmark-diagram-node-kind svg` }))
          .length > 0,
      options: { message: "種類の行のアイコンが描かれない" },
    });
    const [kind] = await inspect({
      selector: `${node} .mdmark-diagram-node-kind`,
    });
    assert.strictEqual(kind?.text, "保存先");
    const [wire] = await inspect({
      selector:
        '[data-diagram="map"] .mdmark-diagram-wire[data-wire="doc->read"]',
    });
    assert.ok(wire?.attributes["stroke-dasharray"]);
    // 実行: 知らない形状にする
    const sentBefore = record.sent.length;
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: config("hexagon"),
    });
    // 検証: その値のまま送り、設定の誤りを送らず、角の丸い四角で描く
    await waitFor({
      condition: () => lastShape() === "hexagon",
      options: {
        message: "hexagon の render が送信されない",
      },
    });
    assert.ok(
      !record.sent
        .slice(sentBefore)
        .some((message) => message.type === "configError"),
    );
    await waitFor({
      condition: async () =>
        (await inspect({ selector: node })).some(
          (item) => item.attributes["data-shape"] === "rounded",
        ),
    });
  });

  // aliases の行が指す YAML を保存すると、再作成したエイリアスで再描画する（正常系）
  test("test_normal_when_aliases_yaml_saved", async () => {
    // 準備
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: [
        "aliases:",
        "  - id: terms",
        "    paths: [glossary.yaml]",
        "    alias_type: term",
        "    records: terms",
        "",
      ].join("\n"),
    });
    const glossary = (meaning: string) =>
      [
        "terms:",
        "  - id: render",
        "    name: 描画",
        "    aliases: [レンダリング]",
        `    description: ${meaning}`,
        "",
      ].join("\n");
    await writeFixture({
      relative: "glossary.yaml",
      content: glossary("前の意味"),
    });
    await writeFixture({
      relative: "guide.md",
      content: "# 案内\n\nレンダリングの段落\n",
    });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    const before = renders(record).length;
    // 実行
    await writeFixture({
      relative: "glossary.yaml",
      content: glossary("書き換えた意味"),
    });
    // 検証
    await waitFor({
      condition: () =>
        renders(record).at(-1)?.aliases?.[0]?.description === "書き換えた意味",
      options: { message: "aliases の YAML の保存で再描画されない" },
    });
    assert.strictEqual(renders(record).length, before + 1);
    await waitFor({
      condition: async () =>
        (await inspect({ selector: '[role="tooltip"]' })).some((tip) =>
          tip.text.includes("書き換えた意味"),
        ),
    });
  });

  // 取り込んでいるファイルを保存すると、再読み込みした取り込む文書で再描画する（正常系）
  test("test_normal_when_include_target_saved", async () => {
    // 準備
    await writeFixture({
      relative: "docs/guide.md",
      content:
        '# 案内\n\n<!-- include: {"path": "共通/手順.md", "heading": "実行"} -->\n',
    });
    await writeFixture({
      relative: "docs/共通/手順.md",
      content: "## 実行\n\n前の段落\n",
    });
    await writeFixture({ relative: "docs/other.md", content: "# 別の文書\n" });
    await openMarkdown("docs/guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    const before = renders(record).length;
    // 実行: 取り込んでいないファイルを保存する
    const other = await vscode.workspace.openTextDocument(
      vscode.Uri.file(join(workspaceDir(), "docs/other.md")),
    );
    await other.save();
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(700);
    // 検証
    assert.strictEqual(renders(record).length, before);
    // 実行: 取り込んでいるファイルを書き換えて保存する
    const procedure = await vscode.workspace.openTextDocument(
      vscode.Uri.file(join(workspaceDir(), "docs/共通/手順.md")),
    );
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      procedure.uri,
      new vscode.Range(2, 0, 2, "前の段落".length),
      "書き換えた段落",
    );
    await vscode.workspace.applyEdit(edit);
    await procedure.save();
    // 検証
    await waitFor({
      condition: () => renders(record).length === before + 1,
      options: {
        message: "取り込み先の保存で再描画されない",
      },
    });
    assert.strictEqual(
      renders(record).at(-1)?.includes?.["共通/手順.md"],
      "## 実行\n\n書き換えた段落\n",
    );
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-include" })).some((item) =>
          item.text.includes("書き換えた段落"),
        ),
    });
  });

  // 設定ファイルが無ければ設定なしで描き、通知を出さない（正常系）
  test("test_normal_when_config_missing", async () => {
    // 準備・実行
    const { record } = await openGuide();
    // 検証
    assert.deepStrictEqual(renders(record)[0]?.config, {});
    assert.ok(!record.sent.some((message) => message.type === "configError"));
    assert.strictEqual(
      (await inspect({ selector: ".mdmark-config-band" })).length,
      0,
    );
  });

  // 背面の間は送信せず、ready を受けて最後の全文を送信し、再作成した Webview を背面に回す前の位置へ戻す（正常系）
  test("test_normal_when_revealed", async () => {
    // 準備: 左の列のエディタと右の列のプレビューで長い文書を開き、プレビューを見えている範囲の先頭が見出し A の途中に該当するまでスクロールして位置を記録する
    await writeFixture({ relative: "long.md", content: longMarkdown() });
    const editor = await openMarkdown("long.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    await waitForQuiet(record);
    const savedTop = await scrollPreviewTo({ record, line: WITHIN_HEADING_A });
    await assertWithinHeadingA(savedTop);
    // 右の列で別の Markdown を開き、プレビューのパネルをその後ろに回す
    await hidePanel(record);
    const before = renders(record).length;
    // 実行: 背面の間に、エディタのスクロールを動かさずに見出し B を 3 回書き換える
    for (const text of ["## 見出し B 1", "## 見出し B 2", "## 見出し B 3"]) {
      await replaceLine({ editor, line: HEADING_B_LINE, text });
      // 続けて入力する間隔を空ける
      await sleep(100);
    }
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(700);
    assert.strictEqual(renders(record).length, before);
    const editorStart = editor.visibleRanges[0]?.start.line;
    const receivedBefore = record.received.length;
    // 表に戻す
    record.panel.reveal(record.panel.viewColumn);
    // 検証
    await waitFor({
      condition: () => renders(record).length > before,
      options: {
        message: "戻した後に送信されない",
      },
    });
    assert.ok(
      renders(record).at(-1)?.markdown.includes("## 見出し B 3\n"),
      "3 回目の全文を送信していない",
    );
    await waitFor({
      condition: async () => (await headingTop("見出し B 3")) !== undefined,
      options: {
        message: "見出し B が 3 回目の文字にならない",
      },
    });
    await waitFor({
      condition: async () => {
        const top = await headingTop("見出し A");
        return top !== undefined && Math.abs(top - savedTop) <= 1;
      },
      options: { message: "見出し A が背面に回す前の位置に戻らない" },
    });
    // 戻したスクロールでは revealLine を送信せず、エディタも動かない
    await sleep(700);
    const revealed = record.received
      .slice(receivedBefore)
      .filter((message) => message.type === "revealLine");
    assert.deepStrictEqual(revealed, []);
    assert.strictEqual(editor.visibleRanges[0]?.start.line, editorStart);
  });

  // 差分のパネルも、再作成した Webview を背面に回す前の位置へ戻す（正常系）
  test("test_normal_when_diff_revealed", async () => {
    // 準備: 最初の段落だけを書き換えた長い文書の差分ビューから差分のプレビューを開き、見えている範囲の先頭が見出し A の途中に該当するまでスクロールして位置を記録する
    const dir = await createRepo({
      name: "diff-repo-revealed",
      files: {
        "guide.md": longMarkdown(),
      },
    });
    const after = longMarkdown("書き換えた最初の段落です。");
    await writeFixture({
      relative: join("diff-repo-revealed", "guide.md"),
      content: after,
    });
    const modified = vscode.Uri.file(join(dir, "guide.md"));
    await openDiffView({
      original: await gitUri({ file: modified, ref: "HEAD" }),
      modified,
    });
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-diff-block" })).length > 0,
      options: { message: "差分のブロックが出ない" },
    });
    await waitForQuiet(record);
    const savedTop = await scrollPreviewTo({ record, line: WITHIN_HEADING_A });
    await assertWithinHeadingA(savedTop);
    // 同じ列で別の Markdown を開き、差分のパネルをその後ろに回す
    await hidePanel(record);
    const before = renders(record).length;
    // 実行
    record.panel.reveal(record.panel.viewColumn);
    // 検証
    await waitFor({
      condition: () => renders(record).length > before,
      options: {
        message: "戻した後に送信されない",
      },
    });
    assert.ok(
      renders(record).at(-1)?.previous !== undefined,
      "previous を持たない",
    );
    await waitFor({
      condition: async () => {
        const top = await headingTop("見出し A");
        return top !== undefined && Math.abs(top - savedTop) <= 1;
      },
      options: { message: "見出し A が背面に回す前の位置に戻らない" },
    });
  });

  // アクティブなエディタを別のフォルダの Markdown に替えると、その文書のフォルダを <base> にした HTML をもう一度入れて、その文書と設定で描き、エディタの見えている行へ合わせる（正常系）
  test("test_normal_when_editor_switched", async () => {
    // 準備
    const { b, bStart: start, record } = await openTwoFolders();
    const sentBefore = record.sent.length;
    const receivedBefore = record.received.length;
    const updates = recordHtmlUpdates(record);
    // 実行
    await selectTab({ editor: b, start });
    // 検証
    await waitFor({
      condition: () => renders(record).at(-1)?.uri === uriOf("docs/b.md"),
      options: {
        message: "b.md の render が送信されない",
      },
    });
    const render = renders(record).at(-1);
    assert.strictEqual(render?.markdown, bMarkdown());
    assert.deepStrictEqual(render.config.features, { callout: false });
    assert.strictEqual(recordedPanels().length, 1);
    assert.strictEqual(record.panel.title, "プレビュー b.md");
    // 始めに、registry の応答を待つ間の HTML に入れ替える
    // 続くフォルダの設定と HTML の入れ替えの間には待ちを挟まない（挟むと、読み込み直された前の HTML に b.md を描く）
    assert.deepStrictEqual(updates, ["html", "options", "html", "wait"]);
    assert.ok(
      record.received
        .slice(receivedBefore)
        .some((message) => message.type === "ready"),
      "b.md を選んだ後に ready が届かない",
    );
    const sent = record.sent.slice(sentBefore);
    const zoomIndex = sent.findIndex((message) => message.type === "zoom");
    const renderIndex = sent.findIndex((message) => message.type === "render");
    assert.ok(
      zoomIndex >= 0 && zoomIndex < renderIndex,
      `zoom（${String(zoomIndex)}）が render（${String(renderIndex)}）より前に無い`,
    );
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "blockquote" })).length > 0,
      options: {
        message: "b.md の注意書きが引用で描かれない",
      },
    });
    assert.strictEqual(
      (await inspect({ selector: ".markdown-alert" })).length,
      0,
    );
    await waitFor({
      condition: () => blockAtTop(start),
      options: {
        message: blockAtTopMessage({
          label:
            "b.md のエディタの先頭の行のブロックがプレビューの先頭に来ない",
          line: start,
        }),
      },
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "img" })).some(
          (item) => (item.naturalWidth ?? 0) > 0,
        ),
      options: { message: "images/b.png が docs/ を基準に読み込まれない" },
    });
  });

  // Markdown でないエディタがアクティブになっても、最後に描いた Markdown を出し続ける（正常系）
  test("test_normal_when_non_markdown_editor", async () => {
    // 準備
    await writeFixture({ relative: "a.md", content: "# A の文書\n\n段落\n" });
    await writeFixture({ relative: "notes.txt", content: "メモ\n" });
    await openMarkdown("a.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    const before = renders(record).length;
    // 実行
    await openMarkdown("notes.txt");
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(700);
    // 検証
    assert.strictEqual(renders(record).length, before);
    assert.strictEqual(record.panel.title, "プレビュー a.md");
    assert.ok(
      (await inspect({ selector: "h1" })).some((item) =>
        item.text.includes("A の文書"),
      ),
    );
  });

  // 差分ビューの変更後の側がアクティブになると、差分でないパネルに色分けせずに描き、変更前の側では替えない（正常系）
  test("test_normal_when_diff_modified_side", async () => {
    // 準備
    const dir = await createRepo({
      name: "diff-repo-follow",
      files: {
        "guide.md": "# 案内\n\n最初の段落\n",
      },
    });
    const after = "# 案内\n\n最初の段落\n\n追加した段落\n";
    await writeFixture({
      relative: join("diff-repo-follow", "guide.md"),
      content: after,
    });
    await writeFixture({ relative: "a.md", content: "# A の文書\n" });
    await openMarkdown("a.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    const modified = vscode.Uri.file(join(dir, "guide.md"));
    const logOffset = await extensionLogSize();
    // 実行: 左の列にフォーカスを戻し、差分ビューを開く
    await openMarkdown("a.md");
    await openDiffView({
      original: await gitUri({ file: modified, ref: "HEAD" }),
      modified,
    });
    // 検証
    await waitFor({
      condition: () => renders(record).at(-1)?.uri === modified.toString(),
      options: {
        message: async () =>
          `変更後の側の render が送信されない\n${await followState({ record, logOffset })}`,
      },
    });
    const render = renders(record).at(-1);
    assert.strictEqual(render?.markdown, after);
    assert.strictEqual(render.previous, undefined);
    await waitFor({
      condition: () => record.panel.title === "プレビュー guide.md",
      options: {
        message: `タイトルが プレビュー guide.md にならない: ${record.panel.title}`,
      },
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "p" })).some((item) =>
          item.text.includes("追加した段落"),
        ),
      options: { message: "変更後の全文を描かない" },
    });
    assert.strictEqual(
      (await inspect({ selector: ".mdmark-diff-block" })).length,
      0,
    );
    assert.strictEqual(recordedPanels().length, 1);
    // 実行: 変更前の側へフォーカスを移す
    const before = renders(record).length;
    await vscode.commands.executeCommand(
      "workbench.action.compareEditor.focusSecondarySide",
    );
    await waitFor({
      condition: () =>
        vscode.window.activeTextEditor?.document.uri.scheme === "git",
      options: { message: "変更前の側にフォーカスが移らない" },
    });
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(700);
    // 検証
    assert.strictEqual(renders(record).length, before);
  });

  // パネルが背面の間にアクティブなエディタを替えると、表に戻したときに替えた文書を描き、替えた先のエディタの行へ合わせる（正常系）
  test("test_normal_when_switched_while_hidden", async () => {
    // 準備: プレビューを a.md の 3 番目のセクションまでスクロールしてから、右の列で notes.txt を開いてパネルを背面に回す
    const { b, bStart: start, record } = await openTwoFolders();
    await record.postRaw({ type: "scrollToLine", line: sectionLine({ n: 3 }) });
    await waitFor({
      condition: () => headingNearTop("A セクション 3"),
      options: {
        message: "プレビューが a.md の 3 番目のセクションまでスクロールしない",
      },
    });
    // スクロールの通知で見えている先頭の行を保存し終えるまで待つ
    await waitForQuiet(record);
    await hidePanel(record);
    // 実行: 左の列で b.md のタブを選ぶ
    const before = renders(record).length;
    await selectTab({ editor: b, start });
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(700);
    // 検証: 背面の間は送信しない
    assert.strictEqual(renders(record).length, before);
    // 実行: プレビューのタブを表に戻す
    record.panel.reveal(record.panel.viewColumn);
    // 検証
    await waitFor({
      condition: () => renders(record).length > before,
      options: {
        message: "表に戻した後に render が送信されない",
      },
    });
    assert.strictEqual(renders(record).at(-1)?.markdown, bMarkdown());
    assert.strictEqual(record.panel.title, "プレビュー b.md");
    await waitFor({
      condition: () => blockAtTop(start),
      options: {
        message: blockAtTopMessage({
          label:
            "b.md のエディタの先頭の行のブロックがプレビューの先頭に来ない",
          line: start,
        }),
      },
    });
  });

  // アクティブなエディタを同じフォルダの別の Markdown に替えると、HTML を入れずに render だけで描き、エディタの見えている行へ合わせる（正常系）
  test("test_normal_when_editor_switched_in_same_folder", async () => {
    // 準備
    const cMarkdown = sectionLines("C セクション").join("\n");
    await writeFixture({
      relative: "a.md",
      content: sectionLines("A セクション").join("\n"),
    });
    await writeFixture({ relative: "c.md", content: cMarkdown });
    const c = await openMarkdown("c.md");
    const start = await revealAtTop({ editor: c, line: sectionLine({ n: 5 }) });
    await openMarkdown("a.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    await waitForQuiet(record);
    const sentBefore = record.sent.length;
    const receivedBefore = record.received.length;
    // 実行
    await selectTab({ editor: c, start });
    // 検証
    await waitFor({
      condition: () => renders(record).at(-1)?.uri === uriOf("c.md"),
      options: {
        message: "c.md の render が送信されない",
      },
    });
    assert.strictEqual(renders(record).at(-1)?.markdown, cMarkdown);
    assert.strictEqual(recordedPanels().length, 1);
    assert.strictEqual(record.panel.title, "プレビュー c.md");
    await waitFor({
      condition: () => blockAtTop(start),
      options: {
        message: blockAtTopMessage({
          label:
            "c.md のエディタの先頭の行のブロックがプレビューの先頭に来ない",
          line: start,
        }),
      },
    });
    assert.ok(
      !record.received
        .slice(receivedBefore)
        .some((message) => message.type === "ready"),
      "c.md を選んだ後に ready が届いた",
    );
    assert.ok(
      !record.sent.slice(sentBefore).some((message) => message.type === "zoom"),
      "c.md を選んだ後に zoom が送信された",
    );
  });

  // Markdown の uri を文書のキーにして描き、別の Markdown へ切り替えて戻ると、読者が変えた部品の状態で描く（正常系）
  test("test_normal_when_switched_back", async () => {
    // 準備
    const doc = (title: string) =>
      [
        `# ${title}`,
        "",
        "<!-- map -->",
        "",
        "```mermaid",
        "flowchart LR",
        "  subgraph lib [ライブラリ]",
        "    A[読み取り] --> B[描画]",
        "  end",
        "```",
        "",
        "<!-- /map -->",
        "",
        "## 導入",
        "",
        '<!-- section: {"open": false} -->',
        "",
        "導入の段落",
        "",
      ].join("\n");
    await writeFixture({ relative: "a.md", content: doc("A") });
    await writeFixture({ relative: "b.md", content: doc("B") });
    const b = await openMarkdown("b.md");
    const a = await openMarkdown("a.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    const toggle = "h2 .mdmark-section-toggle";
    /** 導入のセクションのボタンの `aria-expanded` と、`lib` のグループが閉じているか（図を描き終えるまで待つ） */
    const states = async () => {
      await waitFor({
        condition: async () =>
          (await inspect({ selector: '[data-group="lib"]' })).length > 0,
        options: { message: "map の図が描かれない" },
      });
      const [button] = await inspect({ selector: toggle });
      return {
        section: button?.attributes["aria-expanded"],
        libClosed:
          (await inspect({ selector: '.map-closed-group[data-group="lib"]' }))
            .length > 0,
      };
    };
    assert.deepStrictEqual(await states(), {
      section: "false",
      libClosed: false,
    });
    // 実行: 導入のセクションを開き、lib のグループを閉じる
    clickInPreview({ record, selector: toggle });
    clickInPreview({ record, selector: '[data-group-toggle="lib"]' });
    await waitFor({
      condition: async () =>
        JSON.stringify(await states()) ===
        JSON.stringify({ section: "true", libClosed: true }),
      options: {
        message: "導入のセクションが開かないか、lib のグループが閉じない",
      },
    });
    // 実行・検証: b.md へ切り替えると、マーカーのとおりの状態で描く
    await vscode.window.showTextDocument(b.document, vscode.ViewColumn.One);
    await waitFor({
      condition: () => renders(record).at(-1)?.uri === uriOf("b.md"),
      options: {
        message: "b.md の render が送信されない",
      },
    });
    await waitFor({
      condition: async () =>
        JSON.stringify(await states()) ===
        JSON.stringify({ section: "false", libClosed: false }),
      options: { message: "b.md がマーカーのとおりの状態で描かれない" },
    });
    // 実行・検証: a.md へ戻すと、読者が変えた状態で描く
    await vscode.window.showTextDocument(a.document, vscode.ViewColumn.One);
    await waitFor({
      condition: () => renders(record).at(-1)?.uri === uriOf("a.md"),
      options: {
        message: "a.md の render が送信されない",
      },
    });
    await waitFor({
      condition: async () =>
        JSON.stringify(await states()) ===
        JSON.stringify({ section: "true", libClosed: true }),
      options: { message: "a.md が読者が変えた状態で描かれない" },
    });
  });

  // 設定ファイルからの相対パスの libraries を Webview で読み込める URL にして指定する（正常系）
  test("test_normal_when_relative_library", async () => {
    // 準備
    await writeFixture({
      relative: "config/libs/my-lib.js",
      content: LIBRARY_SOURCE,
    });
    await writeFixture({
      relative: "config/mdmark.config.yaml",
      content: "libraries:\n  my-lib: ./libs/my-lib.js\n",
    });
    await setSetting({ key: "configPath", value: "config/mdmark.config.yaml" });
    await writeFixture({
      relative: "docs/guide.md",
      content: "# 見出し\n\n<!-- my-lib -->\n",
    });
    await openMarkdown("docs/guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 検証
    const expected = record.panel.webview
      .asWebviewUri(
        vscode.Uri.file(join(workspaceDir(), "config", "libs", "my-lib.js")),
      )
      .toString();
    const libraries = checked({
      value: renders(record)[0]?.config.libraries,
      is: recordOf(isString),
    });
    assert.strictEqual(libraries["my-lib"], expected);
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-embed[data-mdmark-drawn]" }))
          .length === 1,
      options: {
        message: "マーカーの場所が描かれない",
      },
    });
    assert.strictEqual(
      (await inspect({ selector: ".mdmark-notice" })).length,
      0,
    );
  });

  // 読み込めない YAML を保存すると、前の設定で描いたまま読み込めない行を通知する（異常系）
  test("test_error_when_config_unreadable", async () => {
    // 準備
    const { record } = await openGuide({
      config: "features:\n  callout: false\n",
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".markdown-alert" })).length === 0,
    });
    const before = renders(record).length;
    // 実行: 4 行目に閉じていない `[` を持つ設定ファイル
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "a: 1\nb: 2\nc: 3\nfeatures: [",
    });
    // 検証
    await waitFor({
      condition: () =>
        record.sent.some((message) => message.type === "configError"),
    });
    const error = record.sent.find((message) => message.type === "configError");
    assert.strictEqual(error?.type === "configError" ? error.line : 0, 4);
    assert.strictEqual(
      error?.type === "configError" ? error.path : "",
      "mdmark.config.yaml",
    );
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(500);
    assert.strictEqual(renders(record).length, before);
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-config-band" })).length === 1,
      options: {
        message: "帯が出ない",
      },
    });
    const buttons = await inspect({
      selector: '.mdmark-config-band [data-action="openConfig"]',
    });
    assert.strictEqual(buttons.length, 1);
    assert.strictEqual(
      (await inspect({ selector: ".markdown-alert" })).length,
      0,
    );
    assert.deepStrictEqual(await audit(), []);
  });

  // 読み込めない設定ファイルを修正して保存すると、新しい設定で描き帯を削除する（正常系）
  test("test_normal_when_config_fixed", async () => {
    // 準備: 読み込めない設定ファイルで開いている
    const { record } = await openGuide({
      config: "a: 1\nb: 2\nc: 3\nfeatures: [",
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-config-band" })).length === 1,
    });
    const before = renders(record).length;
    // 実行
    await writeFixture({
      relative: "mdmark.config.yaml",
      content: "features:\n  callout: false\n",
    });
    // 検証
    await waitFor({ condition: () => renders(record).length > before });
    assert.deepStrictEqual(renders(record).at(-1)?.config.features, {
      callout: false,
    });
    await waitFor({
      condition: () =>
        record.sent.some((message) => message.type === "configOk"),
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-config-band" })).length === 0,
    });
  });

  // 開いたまま設定ファイルにまだ CSP に無い origin の libraries を追加して保存すると、HTML をもう一度入れてそのモジュールを読み込む（正常系）
  test("test_normal_when_library_origin_added", async () => {
    // 準備: 別の配信元
    const requested: string[] = [];
    const library = createServer((...[request, response]) => {
      requested.push(request.url ?? "");
      response.writeHead(200, {
        "Content-Type": "text/javascript; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
      });
      response.end(LIBRARY_SOURCE);
    });
    await new Promise<void>((resolve) =>
      library.listen(0, "127.0.0.1", resolve),
    );
    try {
      const origin = `http://127.0.0.1:${String(portOf(library))}`;
      await writeFixture({
        relative: "guide.md",
        content: '# 見出し\n\n<!-- my-chart: {"label": "a"} -->\n',
      });
      await writeFixture({
        relative: "mdmark.config.yaml",
        content: "# 設定\n",
      });
      await openMarkdown("guide.md");
      await vscode.commands.executeCommand("mdmark.openPreviewToSide");
      const record = lastPanel();
      await waitForRendered({ record });
      // 実行
      await writeFixture({
        relative: "mdmark.config.yaml",
        content: `libraries:\n  my-chart: ${origin}/my-chart.js\n`,
      });
      // 検証
      await waitForRendered({ record, count: 2 });
      assert.ok(record.panel.webview.html.includes(origin));
      await waitFor({
        condition: () => requested.includes("/my-chart.js"),
        options: {
          message: "別の配信元がモジュールの要求を受けない",
        },
      });
      await waitFor({
        condition: async () =>
          (await inspect({ selector: ".mdmark-embed[data-mdmark-drawn]" }))
            .length === 1,
      });
      assert.strictEqual(
        (await inspect({ selector: ".mdmark-notice" })).length,
        0,
      );
      assert.strictEqual(recordedPanels().length, 1);
    } finally {
      library.close();
    }
  });

  // mdmark.colorTheme を変えると設定ファイルの colorTheme を上書きして再描画し、空に戻すと設定ファイルのテーマで描く（正常系）
  test("test_normal_when_color_theme_changed", async () => {
    // 準備
    const config = "colorTheme: theme-paper\n";
    await setSetting({ key: "preview.theme", value: "light" });
    const { record } = await openGuide({ config });
    /** Webview の文書に付いたテーマの属性 */
    const shownTheme = async () =>
      (await inspect({ selector: "[data-mdmark-color-theme]" }))[0]?.attributes[
        "data-mdmark-color-theme"
      ];
    await waitFor({
      condition: async () => (await shownTheme()) === "theme-paper",
    });
    // 実行・検証: theme-slate にする
    let before = renders(record).length;
    await setSetting({ key: "colorTheme", value: "theme-slate" });
    await waitFor({
      condition: () => renders(record).length > before,
      options: {
        message: "再描画されない",
      },
    });
    assert.strictEqual(
      renders(record).at(-1)?.config.colorTheme,
      "theme-slate",
    );
    await waitFor({
      condition: async () => (await shownTheme()) === "theme-slate",
    });
    // 実行・検証: 空に戻す
    before = renders(record).length;
    await setSetting({ key: "colorTheme", value: "" });
    await waitFor({
      condition: () => renders(record).length > before,
      options: {
        message: "再描画されない",
      },
    });
    assert.strictEqual(
      renders(record).at(-1)?.config.colorTheme,
      "theme-paper",
    );
    await waitFor({
      condition: async () => (await shownTheme()) === "theme-paper",
    });
    // 設定ファイルは書き換わらない
    assert.strictEqual(await readFixture("mdmark.config.yaml"), config);
  });

  // アクティブなエディタの Markdown へ替える処理が失敗すると、ログに出力し、同じ Markdown へ戻ったときも替える処理をやり直す（異常系）
  test("test_error_when_switch_fails", async () => {
    // 準備
    await writeFixture({ relative: "a.md", content: "# A の文書\n" });
    await writeFixture({ relative: "docs/b.md", content: "# B の文書\n" });
    await writeFixture({ relative: "notes.txt", content: "メモ\n" });
    await openMarkdown("docs/b.md");
    await openMarkdown("notes.txt");
    await openMarkdown("a.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    const logOffset = await extensionLogSize();
    const restoreHtml = failHtmlAssignment({
      record,
      message: "HTML を入れられない",
    });
    // 実行: b.md へ替える処理を失敗させる
    await openMarkdown("docs/b.md");
    // 検証
    await assertErrorLogged({
      offset: logOffset,
      texts: [
        "描く Markdown を替えられない",
        join("docs", "b.md"),
        "HTML を入れられない",
      ],
    });
    assert.strictEqual(record.panel.title, "プレビュー b.md");
    restoreHtml();
    // 実行: Markdown でないエディタへ移る
    await openMarkdown("notes.txt");
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(700);
    // 検証
    assert.strictEqual(record.panel.title, "プレビュー b.md");
    assert.ok(
      !htmlBaseOf(record).endsWith("/docs/"),
      "失敗した後に b.md のフォルダの HTML を入れた",
    );
    assert.ok(
      !renders(record).some((message) => message.uri === uriOf("docs/b.md")),
      "失敗した後に、前の HTML に b.md を描いた",
    );
    const receivedBefore = record.received.length;
    // 実行: 同じ b.md へ戻る
    await openMarkdown("docs/b.md");
    // 検証
    await waitFor({
      condition: () =>
        htmlBaseOf(record).endsWith("/docs/") &&
        record.received
          .slice(receivedBefore)
          .some((message) => message.type === "ready") &&
        renders(record).at(-1)?.uri === uriOf("docs/b.md"),
      options: {
        message: async () =>
          `戻った後に b.md の render が送信されない\n${await followState({ record, logOffset })}`,
      },
    });
    await waitForTitle("B の文書");
    // 実行: 続けて a.md を選ぶ
    await openMarkdown("a.md");
    // 検証
    await waitFor({
      condition: () => renders(record).at(-1)?.uri === uriOf("a.md"),
      options: { message: "a.md の render が送信されない" },
    });
  });

  // render を送信する処理が失敗すると、ログに出力し、次の書き換えで再描画する（異常系）
  test("test_error_when_render_fails", async () => {
    // 準備
    const { editor, record } = await openGuide();
    const logOffset = await extensionLogSize();
    failNextRender({ record, message: "メッセージを送信できない" });
    // 実行: 1 回目の書き換えの render を失敗させる
    await replaceFirstLine({ editor, text: "# 1 回目" });
    // 検証
    await assertErrorLogged({
      offset: logOffset,
      texts: ["render を送信できない", "guide.md", "メッセージを送信できない"],
    });
    // 実行: 2 回目の書き換え
    await replaceFirstLine({ editor, text: "# 2 回目" });
    // 検証
    await waitForTitle("2 回目");
  });

  // 同じフォルダの Markdown へ替えた直後の render の送信が失敗すると、同じ Markdown へ戻ったときに HTML をもう一度入れてやり直す（異常系）
  test("test_error_when_switch_render_fails", async () => {
    // 準備
    await writeFixture({ relative: "a.md", content: "# A の文書\n" });
    await writeFixture({ relative: "c.md", content: "# C の文書\n" });
    await writeFixture({ relative: "notes.txt", content: "メモ\n" });
    await openMarkdown("c.md");
    await openMarkdown("notes.txt");
    await openMarkdown("a.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    const logOffset = await extensionLogSize();
    failNextRender({ record, message: "メッセージを送信できない" });
    // 実行: c.md へ替えた直後の render を失敗させる
    await openMarkdown("c.md");
    // 検証
    await assertErrorLogged({
      offset: logOffset,
      texts: ["render を送信できない", "c.md", "メッセージを送信できない"],
    });
    // 実行: Markdown でないエディタへ移り、同じ c.md へ戻る
    await openMarkdown("notes.txt");
    const receivedBefore = record.received.length;
    await openMarkdown("c.md");
    // 検証
    await waitFor({
      condition: () => renders(record).at(-1)?.uri === uriOf("c.md"),
      options: {
        message: async () =>
          `戻った後に c.md の render が送信されない\n${await followState({ record, logOffset })}`,
      },
    });
    assert.ok(
      record.received
        .slice(receivedBefore)
        .some((message) => message.type === "ready"),
      "c.md へ戻った後に ready が届かない",
    );
    await waitForTitle("C の文書");
  });
});
