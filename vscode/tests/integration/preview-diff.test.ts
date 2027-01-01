import * as assert from "node:assert";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  closeRepositories,
  commitAll,
  createRepo,
  git,
  gitUri,
  inspect,
  installMessages,
  installOpenExternal,
  installRecorder,
  lastPanel,
  modifiedEditor,
  openDiffView,
  openMarkdown,
  type RecordedPanel,
  readFixture,
  recordedPanels,
  renders,
  resetEnvironment,
  setSetting,
  settledStart,
  sleep,
  waitFor,
  waitForQuiet,
  waitForRendered,
  watchChildProcesses,
  writeFixture,
} from "./helpers.ts";

/** 変更前の `guide.md` */
const BEFORE_GUIDE =
  "# ガイド\n\n最初の段落です。\n\n古い手順を削除します。\n\n最後の段落です。\n";

/** 変更後の `guide.md`: 2 番目の段落を共通する単語の無い段落に入れ替える */
const AFTER_GUIDE =
  "# ガイド\n\n最初の段落です。\n\n表の列を増やす案をまとめました。\n\n最後の段落です。\n";

/** 追加・削除のブロックの選択子 */
const ADDED = 'div.mdmark-diff-block[data-kind="add"]';
const DELETED = 'div.mdmark-diff-block[data-kind="del"]';

/** テストごとに別のフォルダへリポジトリを作るための通し番号 */
let serial = 0;

/** 差分ビューを開いた状態 */
type DiffView = {
  /** リポジトリのフォルダの絶対パス */
  dir: string;
  /** 変更後の `guide.md` の URI（`file:`） */
  modified: vscode.Uri;
  /** リポジトリの `guide.md` の、ワークスペースからの相対パス */
  relative: string;
};

/** 見出しで区切った 10 のセクションを持つ長い Markdown。`edit` が `true` のとき、5 番目のセクションの最初の段落を削除し、8 番目のセクションの末尾に段落を追加する */
const longDocument = (edit: boolean): string => {
  return Array.from({ length: 10 }, (...[, index]) => {
    const section = index + 1;
    const paragraphs = Array.from(
      { length: 40 },
      (...[, paragraph]) =>
        `${String(section)}-${String(paragraph + 1)} 段落の本文です。`,
    ).filter((text) => !(edit && section === 5 && text.startsWith("5-1 ")));
    if (edit && section === 8) {
      paragraphs.push("8-41 追加した段落です。");
    }
    return [
      `## セクション ${String(section)}`,
      "",
      ...paragraphs.flatMap((p) => [p, ""]),
    ].join("\n");
  }).join("\n");
};

/** 新しいリポジトリに `before` をコミットして `guide.md` を配置する。`after` があれば、作業ツリーの `guide.md` を `after` に書き換える（保存した状態でステージはしない） */
const createDiffRepo = async ({
  before,
  after,
}: {
  before: string;
  after?: string;
}): Promise<DiffView> => {
  serial += 1;
  const name = `diff-repo-${String(serial)}`;
  const dir = await createRepo({ name, files: { "guide.md": before } });
  const relative = join(name, "guide.md");
  if (after !== undefined) {
    await writeFixture({ relative, content: after });
  }
  return { dir, modified: vscode.Uri.file(join(dir, "guide.md")), relative };
};

/** 作業ツリーの変更の差分ビュー（変更前は `HEAD`、変更後は作業ツリーのファイル）を開き、プレビューを横に開いて最初の描画を待つ */
const openWorkingTreePreview = async (
  view: DiffView,
): Promise<RecordedPanel> => {
  await openDiffView({
    original: await gitUri({ file: view.modified, ref: "HEAD" }),
    modified: view.modified,
  });
  await vscode.commands.executeCommand("mdmark.openPreviewToSide");
  const record = lastPanel();
  await waitForRendered({ record });
  return record;
};

/** 変更後の側のエディタで、`line` の行を先頭にして、止まった先頭の行を返却する。差分エディタでは `AtTop` が指定した行の手前に空ける行数が通常のエディタと違うため、`line` が先頭になるまで手前の行数を替えて試す */
const revealAtTop = async ({
  editor,
  line,
}: {
  editor: vscode.TextEditor;
  line: number;
}): Promise<number> => {
  let start = -1;
  for (const offset of [4, 3, 5, 2, 1, 0]) {
    const target = line + offset;
    editor.revealRange(
      new vscode.Range(target, 0, target, 0),
      vscode.TextEditorRevealType.AtTop,
    );
    start = await settledStart(editor);
    if (start === line) {
      return start;
    }
  }
  return start;
};

/** 狭い幅の右側の目次を上端の帯にしているときの、帯の下端（帯が無いときは 0）。帯は 1 行分の高さで、広い幅の右の列は画面の高さいっぱいの縦長 */
const bandBottom = async (): Promise<number> => {
  const [aside] = await inspect({ selector: ".mdmark-side-toc" });
  return aside !== undefined && aside.height < 120
    ? aside.top + aside.height
    : 0;
};

/** 追加・削除のブロックが出るのを待つ */
const waitForBlocks = async (selector: string): Promise<void> => {
  await waitFor({
    condition: async () => (await inspect({ selector: selector })).length > 0,
    options: {
      message: `${selector} が出ない`,
    },
  });
};

/** `selector` に該当する要素の文字を並べて返却する */
const texts = async (selector: string): Promise<string[]> => {
  return (await inspect({ selector: selector })).map((item) => item.text);
};

suite("差分ビューの変更をプレビューで確認する", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
  });
  teardown(async () => {
    await closeRepositories();
    await resetEnvironment();
  });

  // 作業ツリーの差分ビューから開くと、変更後の文書のブロックを色分けした差分のパネルを開く（正常系）
  test("test_normal_when_opened_from_diff_view", async () => {
    // 準備
    const view = await createDiffRepo({
      before: BEFORE_GUIDE,
      after: AFTER_GUIDE,
    });
    const watcher = watchChildProcesses();
    try {
      // 実行
      const record = await openWorkingTreePreview(view);
      await waitForBlocks(DELETED);
      // 検証
      assert.strictEqual(record.options.showOptions, vscode.ViewColumn.Beside);
      assert.strictEqual(record.options.title, "差分プレビュー guide.md");
      const first = renders(record)[0];
      assert.strictEqual(first?.markdown, AFTER_GUIDE);
      assert.strictEqual(first.previous, BEFORE_GUIDE);
      assert.strictEqual((await inspect({ selector: ADDED })).length, 1);
      assert.ok((await texts(ADDED))[0]?.includes("表の列を増やす案"));
      assert.strictEqual((await inspect({ selector: DELETED })).length, 1);
      assert.ok((await texts(DELETED))[0]?.includes("古い手順を削除します"));
      assert.strictEqual(
        (await inspect({ selector: ".mdmark-diff-toggle" })).length,
        0,
      );
      // 拡張機能は Git のコマンドを実行しない（子プロセスを作らない）
      assert.strictEqual(watcher.fromExtension(), 0);
    } finally {
      watcher.stop();
    }
    // 差分でない普通のエディタから開いたプレビューは、別のパネルになる
    await openMarkdown(view.relative);
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    assert.strictEqual(recordedPanels().length, 2);
    assert.strictEqual(lastPanel().options.title, "プレビュー guide.md");
  });

  // 両側が Git の URI のコミットの差分でも、両方の内容を読み込んで差分のパネルを開く（正常系）
  test("test_normal_when_commit_diff", async () => {
    // 準備
    const view = await createDiffRepo({
      before: BEFORE_GUIDE,
      after: AFTER_GUIDE,
    });
    const secondCommit = await commitAll({
      dir: view.dir,
      message: "2 回目のコミット",
    });
    const firstCommit = await git({
      cwd: view.dir,
      args: ["rev-parse", "HEAD~1"],
    });
    await openDiffView({
      original: await gitUri({ file: view.modified, ref: firstCommit }),
      modified: await gitUri({ file: view.modified, ref: secondCommit }),
    });
    const watcher = watchChildProcesses();
    try {
      // 実行
      await vscode.commands.executeCommand("mdmark.openPreviewToSide");
      const record = lastPanel();
      await waitForRendered({ record });
      await waitForBlocks(DELETED);
      // 検証
      assert.strictEqual(record.options.title, "差分プレビュー guide.md");
      const first = renders(record)[0];
      assert.strictEqual(first?.markdown, AFTER_GUIDE);
      assert.strictEqual(first.previous, BEFORE_GUIDE);
      assert.strictEqual((await inspect({ selector: ADDED })).length, 1);
      assert.strictEqual((await inspect({ selector: DELETED })).length, 1);
      assert.strictEqual(watcher.fromExtension(), 0);
    } finally {
      watcher.stop();
    }
  });

  // 差分に対応しないバージョンを読み込んだときは、変更後の文書だけを描かず、理由とリロードを出す（異常系）
  test("test_error_when_version_without_diff", async () => {
    // 準備
    await setSetting({ key: "version", value: "v0.8.0" });
    const view = await createDiffRepo({
      before: BEFORE_GUIDE,
      after: AFTER_GUIDE,
    });
    await openDiffView({
      original: await gitUri({ file: view.modified, ref: "HEAD" }),
      modified: view.modified,
    });
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitFor({
      condition: () =>
        record.received.some((message) => message.type === "loadFailed"),
      options: { message: "loadFailed を受けていない" },
    });
    // 検証
    const failed = record.received.find(
      (message) => message.type === "loadFailed",
    );
    assert.strictEqual(
      failed?.type === "loadFailed" ? failed.reason : undefined,
      "diffUnsupported",
    );
    assert.ok(!record.received.some((message) => message.type === "rendered"));
    await waitFor({
      condition: async () =>
        (await texts(".mdmark-preview-notice")).some((text) =>
          text.includes("v0.8.0"),
        ),
      options: { message: "描けない理由が出ない" },
    });
    const [notice] = await texts(".mdmark-preview-notice");
    assert.ok(notice?.includes("差分の表示に対応していません"));
    assert.strictEqual(
      (await inspect({ selector: 'button[data-action="reload"]' })).length,
      1,
    );
    // 変更後の文書だけの表示を出さない
    assert.strictEqual((await inspect({ selector: ".mdmark" })).length, 0);
    assert.strictEqual(
      (await inspect({ selector: ".mdmark-diff-block" })).length,
      0,
    );
    // Markdown と差分ビューは変わらない
    assert.strictEqual(await readFixture(view.relative), AFTER_GUIDE);
    assert.ok(
      vscode.window.tabGroups.all
        .flatMap((group) => group.tabs)
        .some((tab) => tab.input instanceof vscode.TabInputTextDiff),
    );
  });

  // 変更後の側を書き換えると、待ってから同じパネルを再描画し、色を適用したブロックは同じまま出る（正常系）
  test("test_normal_when_diff_modified_side_edited", async () => {
    // 準備
    const view = await createDiffRepo({
      before: BEFORE_GUIDE,
      after: AFTER_GUIDE,
    });
    const record = await openWorkingTreePreview(view);
    await waitForBlocks(DELETED);
    const addedBefore = await texts(ADDED);
    const deletedBefore = await texts(DELETED);
    const before = renders(record).length;
    // 実行: 変更後の側の末尾に段落を 1 つ追記する（保存しない）
    const editor = modifiedEditor(view.modified);
    const end = editor.document.lineAt(editor.document.lineCount - 1).range.end;
    await editor.edit((builder) => {
      builder.insert(end, "\n新しく追記した段落です。\n");
    });
    // 検証
    await waitFor({
      condition: () => renders(record).length > before,
      options: {
        message: "再描画されない",
      },
    });
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(600);
    const sent = renders(record).slice(before);
    assert.strictEqual(sent.length, 1);
    assert.ok(sent[0]?.markdown.includes("新しく追記した段落です。"));
    assert.strictEqual(sent[0]?.previous, BEFORE_GUIDE);
    await waitFor({
      condition: async () =>
        (await texts(ADDED)).some((text) => text.includes("新しく追記した")),
    });
    const addedAfter = await texts(ADDED);
    assert.deepStrictEqual(
      addedAfter.slice(0, addedBefore.length),
      addedBefore,
    );
    assert.deepStrictEqual(await texts(DELETED), deletedBefore);
    assert.strictEqual(recordedPanels().length, 1);
  });

  // 差分のパネルは変更後の側のエディタと合わせ、削除したブロックを飛ばしてその行のブロックを先頭に配置する（正常系）
  test("test_normal_when_diff_preview", async () => {
    // 準備
    const after = longDocument(true);
    const view = await createDiffRepo({ before: longDocument(false), after });
    const record = await openWorkingTreePreview(view);
    await waitForBlocks(DELETED);
    await waitForQuiet(record);
    const editor = modifiedEditor(view.modified);
    const heading = after.split("\n").indexOf("## セクション 8");
    const scrolls = () =>
      record.sent.filter((message) => message.type === "scrollToLine");
    const before = scrolls().length;
    // 実行: 変更後の側で 8 番目のセクションの見出しの行を先頭にする
    const start = await revealAtTop({ editor, line: heading });
    // 検証
    await waitFor({
      condition: () => scrolls().length > before,
      options: {
        message: "scrollToLine が送信されない",
      },
    });
    await waitFor({
      condition: () => {
        const last = scrolls().at(-1);
        return last?.type === "scrollToLine" && last.line === start;
      },
      options: { message: "止まった先頭の行を送信していない" },
    });
    assert.strictEqual(start, heading);
    // 先頭の行のブロックが、プレビューの見えている先頭（狭い幅の帯があればその下端）から 1 行分の高さの中に来る
    await waitFor({
      condition: async () => {
        const block = (
          await inspect({ selector: `[data-source-line="${String(start)}"]` })
        )[0];
        const inset = await bandBottom();
        return (
          block !== undefined &&
          block.top - inset <= block.height &&
          block.top + block.height > inset
        );
      },
      options: {
        message: "8 番目のセクションの見出しがプレビューの先頭に来ない",
      },
    });
    assert.ok(
      (await texts(`[data-source-line="${String(start)}"]`))[0]?.includes(
        "セクション 8",
      ),
    );
    // 5 番目のセクションの削除したブロックは、行を持たず、合わせる先にならない
    assert.strictEqual((await inspect({ selector: DELETED })).length, 1);
    assert.strictEqual(
      (
        await inspect({ selector: `${DELETED}, ${DELETED} [data-source-line]` })
      ).filter((item) => "data-source-line" in item.attributes).length,
      0,
    );
  });
});
