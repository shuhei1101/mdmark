import * as assert from "node:assert";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  arrayOf,
  isString,
  objectOf,
} from "../../../src/shared/narrow.logic.ts";
import type { HostMessage } from "../../src/messages.ts";
import { checked } from "../checked.ts";
import { valueAt } from "../value-at.ts";
import {
  blockAtTop,
  blockAtTopMessage,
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
/** 何も送信されないことを確認するときに待つ時間（ミリ秒） */
const QUIET_MS = 700;

/** `prefix` の見出しで区切った 10 のセクションを持ち、画面の高さの 3 倍を超える Markdown */
const longDocument = (prefix = "セクション"): string =>
  Array.from({ length: SECTIONS }, (...[, section]) =>
    [
      `## ${prefix} ${String(section + 1)}`,
      "",
      ...Array.from({ length: 40 }, (...[, paragraph]) => [
        `${String(section + 1)}-${String(paragraph + 1)} 段落の本文です。`,
        "",
      ]).flat(),
    ].join("\n"),
  ).join("\n");

/** `n` 番目のセクション（1 始まり）の見出しの行（0 始まり） */
const headingLine = (n: number): number => (n - 1) * SECTION_LINES;

/** 本文の最初の段落の高さ */
const paragraphHeight = async (): Promise<number> => {
  const [paragraph] = await inspect({ selector: "p[data-source-line]" });
  assert.ok(paragraph, "段落が無い");
  return paragraph.height;
};

/** 拡張機能の `package.json` の `contributes` のうち、倍率のコマンドの確認に使用するもの */
const contributes = (): {
  keybindings: Array<{ command: string; when: string }>;
  menus: { commandPalette: Array<{ command: string; when?: string }> };
} => {
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  assert.ok(extension, "拡張機能が見つからない");
  const manifest: unknown = extension.packageJSON;
  return checked({
    value: valueAt({ value: manifest, path: ["contributes"] }),
    is: objectOf({
      required: {
        keybindings: arrayOf(
          objectOf({ required: { command: isString, when: isString } }),
        ),
        menus: objectOf({
          required: {
            commandPalette: arrayOf(
              objectOf({
                required: { command: isString },
                optional: { when: isString },
              }),
            ),
          },
        }),
      },
    }),
  });
};

/** 送信した `zoom` */
const zooms = (record: RecordedPanel) =>
  record.sent.filter(
    (message): message is Extract<HostMessage, { type: "zoom" }> =>
      message.type === "zoom",
  );

/** 開いた長い文書の数。前のテストで動かしたエディタの位置を VS Code が復元しないよう、開くたびに別の名前にする */
let opened = 0;

/** 長い文書を左の列のエディタと右の列のプレビューで開き、エディタとプレビューの見えている先頭を 5 番目のセクションの見出しにする。`start` はエディタの見えている先頭の行 */
const openLong = async (): Promise<{
  editor: vscode.TextEditor;
  record: RecordedPanel;
  start: number;
}> => {
  opened += 1;
  const name = `long-${String(opened)}.md`;
  await writeFixture({ relative: name, content: longDocument() });
  const editor = await openMarkdown(name);
  await vscode.commands.executeCommand("mdmark.openPreviewToSide");
  const record = lastPanel();
  await waitForRendered({ record });
  const line = headingLine(5);
  editor.revealRange(
    new vscode.Range(line, 0, line, 0),
    vscode.TextEditorRevealType.AtTop,
  );
  const start = await settledStart(editor);
  await waitFor({
    condition: () => blockAtTop(start),
    options: {
      message: blockAtTopMessage({
        label: "エディタの先頭の行のブロックがプレビューの先頭に来ない",
        line: start,
      }),
    },
  });
  return { editor, record, start };
};

/** 倍率のコマンドを実行し、`zoom` が `count` 個になったら、その `level` と描く先を包む要素の CSS の `zoom` を確認する */
const zoomTo = async ({
  record,
  command,
  level,
}: {
  record: RecordedPanel;
  command: "zoomIn" | "zoomOut" | "zoomReset";
  level: number;
}): Promise<void> => {
  const before = zooms(record).length;
  await vscode.commands.executeCommand(`mdmark.preview.${command}`);
  await waitFor({
    condition: () => zooms(record).length > before,
    options: {
      message: `${command} で zoom が送信されない`,
    },
  });
  assert.strictEqual(zooms(record).at(-1)?.level, level);
  await waitFor({
    condition: async () => (await previewZoomStyle()) === String(level),
    options: {
      message: `描く先を包む要素の zoom が ${String(level)} にならない`,
    },
  });
};

/** `sent` の中で、最初の `zoom` が最初の `render` より前にあり、その `level` が `level` であることを確認する */
const assertZoomBeforeRender = ({
  sent,
  level,
}: {
  sent: HostMessage[];
  level: number;
}): void => {
  const zoomIndex = sent.findIndex((message) => message.type === "zoom");
  const renderIndex = sent.findIndex((message) => message.type === "render");
  assert.ok(
    zoomIndex >= 0 && zoomIndex < renderIndex,
    `zoom（${String(zoomIndex)}）が render（${String(renderIndex)}）より前に無い`,
  );
  const zoom = sent[zoomIndex];
  assert.strictEqual(zoom?.type === "zoom" ? zoom.level : undefined, level);
};

/** `uri` の `render` を送信するまで待つ */
const waitForRenderOf = async ({
  record,
  relative,
}: {
  record: RecordedPanel;
  relative: string;
}): Promise<void> => {
  const uri = vscode.Uri.file(join(workspaceDir(), relative)).toString();
  await waitFor({
    condition: () => renders(record).some((message) => message.uri === uri),
    options: {
      message: `${relative} の render が送信されない`,
    },
  });
};

suite("プレビューを拡大・縮小する", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
  });
  teardown(resetEnvironment);

  // プレビューにフォーカスがあるときのショートカットで拡大・縮小し、既定の倍率に戻す。見えている先頭のブロックは変わらない（正常系）
  test("test_normal", async () => {
    // 準備
    const { editor, record, start } = await openLong();
    const base = await paragraphHeight();
    const windowZoom = vscode.workspace
      .getConfiguration("window")
      .get("zoomLevel");
    const receivedBefore = record.received.length;
    record.panel.reveal(record.panel.viewColumn, false);
    await waitFor({
      condition: () => record.panel.active,
      options: {
        message: "プレビューにフォーカスが移らない",
      },
    });
    // 実行・検証: 拡大する
    await zoomTo({ record, command: "zoomIn", level: 1.1 });
    assert.strictEqual(await readZoom(), 1.1);
    assert.ok((await paragraphHeight()) > base, "拡大しても段落が大きくない");
    await waitFor({
      condition: () => blockAtTop(start),
      options: {
        message: blockAtTopMessage({
          label: "拡大した後に先頭のブロックが変わった",
          line: start,
        }),
      },
    });
    // 実行・検証: 2 回縮小する
    await vscode.commands.executeCommand("mdmark.preview.zoomOut");
    await zoomTo({ record, command: "zoomOut", level: 0.9 });
    assert.ok((await paragraphHeight()) < base, "縮小しても段落が小さくない");
    await waitFor({
      condition: () => blockAtTop(start),
      options: {
        message: blockAtTopMessage({
          label: "縮小した後に先頭のブロックが変わった",
          line: start,
        }),
      },
    });
    // 実行・検証: 倍率を戻す
    await zoomTo({ record, command: "zoomReset", level: 1 });
    assert.ok(Math.abs((await paragraphHeight()) - base) < 0.5);
    await waitFor({
      condition: () => blockAtTop(start),
      options: {
        message: blockAtTopMessage({
          label: "倍率を戻した後に先頭のブロックが変わった",
          line: start,
        }),
      },
    });
    // 倍率の変更でエディタを動かさず、VS Code の画面の倍率を変えない
    await sleep(QUIET_MS);
    assert.deepStrictEqual(
      record.received
        .slice(receivedBefore)
        .filter((message) => message.type === "revealLine"),
      [],
    );
    assert.strictEqual(editor.visibleRanges[0]?.start.line, start);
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

  // エディタにフォーカスがあるまま、コマンドで拡大する（正常系）
  test("test_normal_when_command_palette", async () => {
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
      vscode.window.activeTextEditor.viewColumn,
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

  // 上限で拡大・下限で縮小しても、倍率を変えず zoom を送信しない（正常系）
  test("test_normal_when_at_limit", async () => {
    // 準備
    await writeZoom(3);
    const { record } = await openLong();
    await waitFor({
      condition: async () => (await previewZoomStyle()) === "3",
      options: {
        message: async () =>
          `描く先を包む要素の zoom が 3 にならない: 送信した zoom ${JSON.stringify(zooms(record).map((zoom) => zoom.level))}、zoom の style ${String(await previewZoomStyle().catch((error: unknown) => String(error)))}、保持した倍率 ${JSON.stringify(await readZoom())}`,
      },
    });
    // 実行・検証: 上限で拡大する
    let before = zooms(record).length;
    await vscode.commands.executeCommand("mdmark.preview.zoomIn");
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(QUIET_MS);
    assert.strictEqual(zooms(record).length, before);
    assert.strictEqual(await readZoom(), 3);
    // 実行・検証: 12 回縮小する
    for (let count = 0; count < 12; count += 1) {
      await vscode.commands.executeCommand("mdmark.preview.zoomOut");
    }
    await waitFor({
      condition: () => zooms(record).at(-1)?.level === 0.5,
      options: {
        message: "12 回縮小しても 0.5 にならない",
      },
    });
    assert.strictEqual(await readZoom(), 0.5);
    // 実行・検証: 下限で縮小する
    before = zooms(record).length;
    await vscode.commands.executeCommand("mdmark.preview.zoomOut");
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(QUIET_MS);
    assert.strictEqual(zooms(record).length, before);
    assert.strictEqual(await readZoom(), 0.5);
  });

  // 描く Markdown を替えても、リロードしても、保持した倍率で描く（正常系）
  test("test_normal_when_document_switched", async () => {
    // 準備
    await writeZoom(1.1);
    await writeFixture({ relative: "a.md", content: "# A の文書\n\n段落\n" });
    await writeFixture({ relative: "b.md", content: "# B の文書\n\n段落\n" });
    const b = await openMarkdown("b.md");
    await openMarkdown("a.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    // 実行: 左の列で b.md のタブを選ぶ
    await vscode.window.showTextDocument(b.document, vscode.ViewColumn.One);
    // 検証
    await waitForRenderOf({ record, relative: "b.md" });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: "h1" })).some((item) =>
          item.text.includes("B の文書"),
        ),
      options: { message: "b.md を描かない" },
    });
    assert.strictEqual(await previewZoomStyle(), "1.1");
    // 実行: リロードする
    const sentBefore = record.sent.length;
    const readyBefore = record.received.filter(
      (message) => message.type === "ready",
    ).length;
    await vscode.commands.executeCommand("mdmark.refreshPreview");
    // 検証
    await waitFor({
      condition: () =>
        record.received.filter((message) => message.type === "ready").length >
          readyBefore &&
        record.sent
          .slice(sentBefore)
          .some((message) => message.type === "render"),
      options: { message: "リロードした後に render が送信されない" },
    });
    assertZoomBeforeRender({ sent: record.sent.slice(sentBefore), level: 1.1 });
    await waitFor({
      condition: async () => (await previewZoomStyle()) === "1.1",
      options: {
        message: "リロードした後の zoom が 1.1 にならない",
      },
    });
  });

  // mdmark のパネルが無いときは、倍率を変えず何もしない（異常系）
  test("test_error_when_no_preview", async () => {
    // 準備
    await writeFixture({ relative: "guide.md", content: "# 案内\n" });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.preview.zoomIn");
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(QUIET_MS);
    // 検証
    assert.strictEqual(await readZoom(), undefined);
    assert.strictEqual(await previewOpen(), false);
    assert.strictEqual(recordedPanels().length, 0);
  });

  // mdmark.previewZoom に記載した倍率で新規に開いたパネルを描き、段階に無い値は 1 で描く（正常系）
  test("test_normal_when_reopened", async () => {
    // 準備
    await writeZoom(1.25);
    await writeFixture({ relative: "guide.md", content: "# 案内\n\n段落\n" });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const first = lastPanel();
    await waitForRendered({ record: first });
    // 検証
    assertZoomBeforeRender({ sent: first.sent, level: 1.25 });
    await waitFor({
      condition: async () => (await previewZoomStyle()) === "1.25",
      options: {
        message: "描く先を包む要素の zoom が 1.25 にならない",
      },
    });
    assert.strictEqual(await previewOpen(), true);
    // 実行: パネルを閉じ、段階に無い 1.3 にして開き直す
    first.panel.dispose();
    await waitFor({
      condition: async () => !(await previewOpen()),
      options: {
        message: "パネルを閉じても mdmark.previewOpen が false にならない",
      },
    });
    await writeZoom(1.3);
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitFor({
      condition: () => recordedPanels().length === 2,
      options: {
        message: "パネルが新規に開かない",
      },
    });
    const second = lastPanel();
    await waitForRendered({ record: second });
    // 検証
    assertZoomBeforeRender({ sent: second.sent, level: 1 });
    await waitFor({
      condition: async () => (await previewZoomStyle()) === "1",
      options: {
        message: "描く先を包む要素の zoom が 1 にならない",
      },
    });
  });
});
