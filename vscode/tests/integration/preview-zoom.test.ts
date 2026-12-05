import * as assert from "node:assert";
import { join } from "node:path";
import * as vscode from "vscode";
import type { HostMessage } from "../../src/messages.ts";
import {
  EXTENSION_ID,
  inspect,
  installMessages,
  installOpenExternal,
  installRecorder,
  lastPanel,
  openMarkdown,
  previewOpen,
  previewZoomStyle,
  type RecordedPanel,
  readZoom,
  recordedPanels,
  renders,
  resetEnvironment,
  settledStart,
  sleep,
  waitFor,
  waitForRendered,
  workspaceDir,
  writeFixture,
  writeZoom,
} from "./helpers.ts";

/** セクションの数 */
const SECTIONS = 10;
/** 1 つのセクションの行数（見出し 1 行・空行 1 行・40 段落 × 2 行） */
const SECTION_LINES = 82;
/** 狭い幅の帯とみなす右側の目次の高さの上限（px） */
const BAND_MAX_HEIGHT = 120;
/** 何も送信されないことを確認するときに待つ時間（ミリ秒） */
const QUIET_MS = 700;

/** `prefix` の見出しで区切った 10 のセクションを持ち、画面の高さの 3 倍を超える Markdown */
const longDocument = (prefix = "セクション"): string =>
  Array.from({ length: SECTIONS }, (_, section) =>
    [
      `## ${prefix} ${section + 1}`,
      "",
      ...Array.from({ length: 40 }, (_, paragraph) => [
        `${section + 1}-${paragraph + 1} 段落の本文です。`,
        "",
      ]).flat(),
    ].join("\n"),
  ).join("\n");

/** `n` 番目のセクション（1 始まり）の見出しの行（0 始まり） */
const headingLine = (n: number): number => (n - 1) * SECTION_LINES;

/** 狭い幅で右側の目次を上端の帯にしているときの、帯の下端（帯が無いときは 0） */
const bandBottom = async (): Promise<number> => {
  const [aside] = await inspect(".mdmark-side-toc");
  return aside !== undefined && aside.height < BAND_MAX_HEIGHT
    ? aside.top + aside.height
    : 0;
};

/** 本文の最初の段落の高さ */
const paragraphHeight = async (): Promise<number> => {
  const [paragraph] = await inspect("p[data-source-line]");
  assert.ok(paragraph, "段落が無い");
  return paragraph.height;
};

/** `n` 番目のセクションの見出しが、見えている先頭（狭い幅の帯があればその下端）から 1 行分の高さの中にあるか */
const headingAtTop = async (n: number): Promise<boolean> => {
  const heading = (await inspect("h2")).find((item) =>
    item.text.includes(`セクション ${n}`),
  );
  const inset = await bandBottom();
  return (
    heading !== undefined &&
    Math.abs(heading.top - inset) <= (await paragraphHeight())
  );
};

/** 拡張機能の `package.json` の `contributes` のうち、倍率のコマンドの確認に使用するもの */
const contributes = (): {
  keybindings: Array<{ command: string; when: string }>;
  menus: { commandPalette: Array<{ command: string; when?: string }> };
} => {
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  assert.ok(extension, "拡張機能が見つからない");
  return extension.packageJSON.contributes;
};

/** 送信した `zoom` */
const zooms = (record: RecordedPanel) =>
  record.sent.filter(
    (message): message is Extract<HostMessage, { type: "zoom" }> =>
      message.type === "zoom",
  );

/** 長い文書を左の列のエディタと右の列のプレビューで開き、プレビューの見えている先頭を 5 番目のセクションの見出しにする */
const openLong = async (): Promise<{
  editor: vscode.TextEditor;
  record: RecordedPanel;
}> => {
  await writeFixture("long.md", longDocument());
  const editor = await openMarkdown("long.md");
  await vscode.commands.executeCommand("mdmark.openPreviewToSide");
  const record = lastPanel();
  await waitForRendered(record);
  const line = headingLine(5);
  editor.revealRange(
    new vscode.Range(line, 0, line, 0),
    vscode.TextEditorRevealType.AtTop,
  );
  await settledStart(editor);
  await waitFor(() => headingAtTop(5), {
    message: "プレビューの先頭が 5 番目のセクションの見出しにならない",
  });
  return { editor, record };
};

/** 倍率のコマンドを実行し、`zoom` が `count` 個になったら、その `level` と描く先を包む要素の CSS の `zoom` を確認する */
const zoomTo = async (options: {
  record: RecordedPanel;
  command: "zoomIn" | "zoomOut" | "zoomReset";
  level: number;
}): Promise<void> => {
  const { record, command, level } = options;
  const before = zooms(record).length;
  await vscode.commands.executeCommand(`mdmark.preview.${command}`);
  await waitFor(() => zooms(record).length > before, {
    message: `${command} で zoom が送信されない`,
  });
  assert.strictEqual(zooms(record).at(-1)?.level, level);
  await waitFor(async () => (await previewZoomStyle()) === String(level), {
    message: `描く先を包む要素の zoom が ${level} にならない`,
  });
};

/** `sent` の中で、最初の `zoom` が最初の `render` より前にあり、その `level` が `level` であることを確認する */
const assertZoomBeforeRender = (sent: HostMessage[], level: number): void => {
  const zoomIndex = sent.findIndex((message) => message.type === "zoom");
  const renderIndex = sent.findIndex((message) => message.type === "render");
  assert.ok(
    zoomIndex >= 0 && zoomIndex < renderIndex,
    `zoom（${zoomIndex}）が render（${renderIndex}）より前に無い`,
  );
  const zoom = sent[zoomIndex];
  assert.strictEqual(zoom?.type === "zoom" ? zoom.level : undefined, level);
};

/** `uri` の `render` を送信するまで待つ */
const waitForRenderOf = async (
  record: RecordedPanel,
  relative: string,
): Promise<void> => {
  const uri = vscode.Uri.file(join(workspaceDir(), relative)).toString();
  await waitFor(() => renders(record).some((message) => message.uri === uri), {
    message: `${relative} の render が送信されない`,
  });
};

suite("プレビューを拡大・縮小する", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
  });
  teardown(resetEnvironment);

  // プレビューにフォーカスがあるときのショートカットで拡大・縮小し、既定の倍率に戻す。見えている先頭のブロックは変わらない
  test("test_normal", async function () {
    // 長い文書の描画と、スクロールが止まるまでの待ちに時間がかかる
    this.timeout(60000);
    // 準備
    const { editor, record } = await openLong();
    const base = await paragraphHeight();
    const editorStart = editor.visibleRanges[0]?.start.line;
    const windowZoom = vscode.workspace
      .getConfiguration("window")
      .get("zoomLevel");
    const receivedBefore = record.received.length;
    record.panel.reveal(record.panel.viewColumn, false);
    await waitFor(() => record.panel.active, {
      message: "プレビューにフォーカスが移らない",
    });
    // 実行・検証: 拡大する
    await zoomTo({ record, command: "zoomIn", level: 1.1 });
    assert.strictEqual(await readZoom(), 1.1);
    assert.ok((await paragraphHeight()) > base, "拡大しても段落が大きくない");
    await waitFor(() => headingAtTop(5), {
      message: "拡大した後に 5 番目のセクションの見出しが先頭に無い",
    });
    // 実行・検証: 2 回縮小する
    await vscode.commands.executeCommand("mdmark.preview.zoomOut");
    await zoomTo({ record, command: "zoomOut", level: 0.9 });
    assert.ok((await paragraphHeight()) < base, "縮小しても段落が小さくない");
    await waitFor(() => headingAtTop(5), {
      message: "縮小した後に 5 番目のセクションの見出しが先頭に無い",
    });
    // 実行・検証: 倍率を戻す
    await zoomTo({ record, command: "zoomReset", level: 1 });
    assert.ok(Math.abs((await paragraphHeight()) - base) < 0.5);
    await waitFor(() => headingAtTop(5), {
      message: "倍率を戻した後に 5 番目のセクションの見出しが先頭に無い",
    });
    // 倍率の変更でエディタを動かさず、VS Code の画面の倍率を変えない
    await sleep(QUIET_MS);
    assert.deepStrictEqual(
      record.received
        .slice(receivedBefore)
        .filter((message) => message.type === "revealLine"),
      [],
    );
    assert.strictEqual(editor.visibleRanges[0]?.start.line, editorStart);
    assert.strictEqual(
      vscode.workspace.getConfiguration("window").get("zoomLevel"),
      windowZoom,
    );
    // プレビューにフォーカスがあるときのショートカット
    const keybindings = contributes().keybindings.filter((item) =>
      item.command.startsWith("mdmark.preview.zoom"),
    );
    assert.strictEqual(keybindings.length, 8);
    assert.ok(
      keybindings.every(
        (item) => item.when === "activeWebviewPanelId == 'mdmark.preview'",
      ),
    );
  });

  // エディタにフォーカスがあるまま、コマンドで拡大する
  test("test_normal_when_command_palette", async function () {
    this.timeout(60000);
    // 準備
    const { editor, record } = await openLong();
    await vscode.window.showTextDocument(editor.document, editor.viewColumn);
    // 実行・検証
    await zoomTo({ record, command: "zoomIn", level: 1.1 });
    assert.strictEqual(
      vscode.window.activeTextEditor?.document.uri.toString(),
      editor.document.uri.toString(),
    );
    assert.strictEqual(
      vscode.window.activeTextEditor?.viewColumn,
      editor.viewColumn,
    );
    const palette = contributes().menus.commandPalette.filter((item) =>
      item.command.startsWith("mdmark.preview.zoom"),
    );
    assert.deepStrictEqual(
      palette.map((item) => item.when),
      ["mdmark.previewOpen", "mdmark.previewOpen", "mdmark.previewOpen"],
    );
  });

  // 上限で拡大・下限で縮小しても、倍率を変えず zoom を送信しない
  test("test_normal_when_at_limit", async function () {
    this.timeout(60000);
    // 準備
    await writeZoom(3);
    const { record } = await openLong();
    await waitFor(async () => (await previewZoomStyle()) === "3", {
      message: "描く先を包む要素の zoom が 3 にならない",
    });
    // 実行・検証: 上限で拡大する
    let before = zooms(record).length;
    await vscode.commands.executeCommand("mdmark.preview.zoomIn");
    await sleep(QUIET_MS);
    assert.strictEqual(zooms(record).length, before);
    assert.strictEqual(await readZoom(), 3);
    // 実行・検証: 12 回縮小する
    for (let count = 0; count < 12; count += 1) {
      await vscode.commands.executeCommand("mdmark.preview.zoomOut");
    }
    await waitFor(() => zooms(record).at(-1)?.level === 0.5, {
      message: "12 回縮小しても 0.5 にならない",
    });
    assert.strictEqual(await readZoom(), 0.5);
    // 実行・検証: 下限で縮小する
    before = zooms(record).length;
    await vscode.commands.executeCommand("mdmark.preview.zoomOut");
    await sleep(QUIET_MS);
    assert.strictEqual(zooms(record).length, before);
    assert.strictEqual(await readZoom(), 0.5);
  });

  // 描く Markdown を替えても、リロードしても、保持した倍率で描く
  test("test_normal_when_document_switched", async () => {
    // 準備
    await writeZoom(1.1);
    await writeFixture("a.md", "# A の文書\n\n段落\n");
    await writeFixture("b.md", "# B の文書\n\n段落\n");
    const b = await openMarkdown("b.md");
    await openMarkdown("a.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered(record);
    // 実行: 左の列で b.md のタブを選ぶ
    await vscode.window.showTextDocument(b.document, vscode.ViewColumn.One);
    // 検証
    await waitForRenderOf(record, "b.md");
    await waitFor(
      async () =>
        (await inspect("h1")).some((item) => item.text.includes("B の文書")),
      { message: "b.md を描かない" },
    );
    assert.strictEqual(await previewZoomStyle(), "1.1");
    // 実行: リロードする
    const sentBefore = record.sent.length;
    const readyBefore = record.received.filter(
      (message) => message.type === "ready",
    ).length;
    await vscode.commands.executeCommand("mdmark.refreshPreview");
    // 検証
    await waitFor(
      () =>
        record.received.filter((message) => message.type === "ready").length >
          readyBefore &&
        record.sent
          .slice(sentBefore)
          .some((message) => message.type === "render"),
      { message: "リロードした後に render が送信されない" },
    );
    assertZoomBeforeRender(record.sent.slice(sentBefore), 1.1);
    await waitFor(async () => (await previewZoomStyle()) === "1.1", {
      message: "リロードした後の zoom が 1.1 にならない",
    });
  });

  // mdmark のパネルが無いときは、倍率を変えず何もしない
  test("test_error_when_no_preview", async () => {
    // 準備
    await writeFixture("guide.md", "# 案内\n");
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.preview.zoomIn");
    await sleep(QUIET_MS);
    // 検証
    assert.strictEqual(await readZoom(), undefined);
    assert.strictEqual(await previewOpen(), false);
    assert.strictEqual(recordedPanels().length, 0);
  });

  // mdmark.previewZoom に記載した倍率で新規に開いたパネルを描き、段階に無い値は 1 で描く
  test("test_normal_when_reopened", async () => {
    // 準備
    await writeZoom(1.25);
    await writeFixture("guide.md", "# 案内\n\n段落\n");
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const first = lastPanel();
    await waitForRendered(first);
    // 検証
    assertZoomBeforeRender(first.sent, 1.25);
    await waitFor(async () => (await previewZoomStyle()) === "1.25", {
      message: "描く先を包む要素の zoom が 1.25 にならない",
    });
    assert.strictEqual(await previewOpen(), true);
    // 実行: パネルを閉じ、段階に無い 1.3 にして開き直す
    first.panel.dispose();
    await waitFor(async () => (await previewOpen()) === false, {
      message: "パネルを閉じても mdmark.previewOpen が false にならない",
    });
    await writeZoom(1.3);
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitFor(() => recordedPanels().length === 2, {
      message: "パネルが新規に開かない",
    });
    const second = lastPanel();
    await waitForRendered(second);
    // 検証
    assertZoomBeforeRender(second.sent, 1);
    await waitFor(async () => (await previewZoomStyle()) === "1", {
      message: "描く先を包む要素の zoom が 1 にならない",
    });
  });
});
