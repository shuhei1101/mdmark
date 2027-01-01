import * as assert from "node:assert";
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  clearMessages,
  distPath,
  distRequests,
  guideMarkdown,
  inspect,
  installMessages,
  installOpenExternal,
  installRecorder,
  lastPanel,
  messages,
  opened,
  openMarkdown,
  recordedPanels,
  resetEnvironment,
  setSetting,
  sleep,
  stub,
  waitFor,
  waitForRendered,
  workspaceDir,
  writeFixture,
} from "./helpers.ts";

// 前回のバージョン（globalState）が空の状態で実行する。このファイルより前に、dist-tags から決めたバージョンを記載するテストを実行しない

/** 読み込み中の要素があるか。Webview の準備の前に送信した要求には応答が来ないため、短い時間で打ち切る */
const isLoadingShown = async (): Promise<boolean> => {
  const elements = await Promise.race([
    inspect({ selector: '[role="status"]' }).catch(() => []),
    sleep(300).then(() => []),
  ]);
  return elements.some(({ text }) => text.includes("読み込んでいます"));
};

suite("バージョンを決められない（前回のバージョンが空）", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
  });
  teardown(resetEnvironment);

  // registry の dist-tags を取れず前回のバージョンも無いとき、配布物を要求せずに理由を出す（異常系）
  test("test_error_when_version_undecidable", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await setSetting({ key: "timeouts.responseSec", value: 2 });
    await stub.setMode({ registry: "hang", dist: "ok" });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    // 検証
    // Webview のスクリプトが読み込み終わる前の inspect は応答が来ないため、空としてもう一度待つ
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-preview-notice" }).catch(() => []))
          .length === 1,
      options: { message: "描けない理由が出ない" },
    });
    const [notice] = await inspect({ selector: ".mdmark-preview-notice" });
    assert.ok(notice?.text.includes("プレビューを表示できません"));
    assert.ok(notice?.text.includes("バージョンを決められませんでした"));
    const [button] = await inspect({
      selector: '.mdmark-preview-notice [data-action="reload"]',
    });
    assert.ok(button, "「リロード」のボタンが無い");
    assert.deepStrictEqual(await distRequests(), []);
    assert.strictEqual(
      record.received.filter((message) => message.type === "ready").length,
      0,
    );
  });

  // 書き出すときも、バージョンを決められなければ記載せずに通知する（異常系）
  test("test_error_when_version_undecidable_on_export", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await setSetting({ key: "timeouts.responseSec", value: 2 });
    await stub.setMode({ registry: "hang", dist: "ok" });
    await openMarkdown("guide.md");
    clearMessages();
    // 実行
    await vscode.commands.executeCommand("mdmark.exportHtml");
    // 検証
    assert.strictEqual(messages.error.length, 1);
    assert.strictEqual(
      messages.error[0],
      "HTML を書き出せませんでした。読み込む mdmark のバージョンを決められません。ネットワークにつながっているかを確認してから、もう一度実行してください。",
    );
    assert.deepStrictEqual(opened, []);
    assert.ok(!existsSync(join(workspaceDir(), "guide.html")));
  });

  // 前回のバージョンを記録するため、このファイルの最後に配置する
  // 前回のバージョンが無いときは、registry の遅い応答を長い上限まで待ち、待つ間に読み込み中を出す（正常系）
  test("test_normal_when_registry_slow_without_last_version", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await stub.setMode({ registry: "slow", dist: "ok" });
    await openMarkdown("guide.md");
    // 実行: コマンドは registry の応答を待つため、終わる前にパネルを確認する
    const command = vscode.commands.executeCommand("mdmark.openPreviewToSide");
    await waitFor({
      condition: () => recordedPanels().length === 1,
      options: { message: "registry の応答の前にパネルが無い" },
    });
    const record = lastPanel();
    // 検証: 応答を待つ間に、読み込み中の要素がある
    await waitFor({
      condition: isLoadingShown,
      options: { message: "読み込み中の要素が出ない" },
    });
    assert.deepStrictEqual(await distRequests(), []);
    await command;
    await waitForRendered({ record });
    assert.ok(
      (await distRequests()).includes(
        distPath({ version: "0.10.0", file: "index.js" }),
      ),
    );
    assert.ok(!record.received.some(({ type }) => type === "loadFailed"));
    assert.ok(
      !(await inspect({ selector: '[role="status"]' })).some(({ text }) =>
        text.includes("読み込んでいます"),
      ),
    );
  });
});
