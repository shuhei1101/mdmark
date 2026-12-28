import * as assert from "node:assert";
import * as vscode from "vscode";
import {
  deliver,
  distPath,
  distRequests,
  guideMarkdown,
  inspect,
  installMessages,
  installOpenExternal,
  installRecorder,
  lastPanel,
  openMarkdown,
  recordedPanels,
  registryRequestCount,
  resetEnvironment,
  sleep,
  stub,
  waitFor,
  waitForRendered,
  writeFixture,
} from "./helpers.ts";

suite("プレビューをリロードする", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
  });
  teardown(resetEnvironment);

  // 描けないときの「リロード」から、配布物を再読み込みして描く
  test("test_normal", async () => {
    // 準備: 配布物を読み込めずにオフラインの理由を出している
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await stub.setMode({ registry: "ok", dist: "drop" });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitFor({
      condition: () =>
        record.received.some((message) => message.type === "loadFailed"),
    });
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-preview-notice" })).length === 1,
    });
    await stub.setMode({ registry: "ok", dist: "ok" });
    await stub.clear();
    // 実行: 「リロード」のボタンが送信する reload を、Webview から届いたことにする
    deliver({ record, message: { type: "reload" } });
    // 検証
    await waitForRendered({ record });
    assert.strictEqual(await registryRequestCount(), 1);
    await waitFor({
      condition: async () =>
        (await inspect({ selector: ".mdmark-preview-notice" })).length === 0,
    });
    await waitFor({
      condition: async () =>
        (
          await inspect({
            selector: 'figure.mdmark-diagram[data-diagram="map"]',
          })
        ).length > 0,
      options: { message: "map の構成図が描かれていない" },
    });
    assert.ok(
      (await inspect({ selector: "h1" })).some((item) =>
        item.text.includes("見出し"),
      ),
    );
  });

  // mdmark.refreshPreview で、新しく公開されたバージョンを読み込む
  test("test_normal_when_from_command", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    await vscode.commands.executeCommand("mdmark.openPreviewToSide");
    const record = lastPanel();
    await waitForRendered({ record });
    await stub.setDistTags({ latest: "0.11.0" });
    await stub.clear();
    // 実行
    await vscode.commands.executeCommand("mdmark.refreshPreview");
    // 検証
    await waitForRendered({ record, count: 2 });
    assert.ok(
      (await distRequests()).includes(
        distPath({ version: "0.11.0", file: "index.js" }),
      ),
    );
    assert.ok(
      (await distRequests()).includes(
        distPath({ version: "0.11.0", file: "index.css" }),
      ),
    );
    assert.strictEqual(recordedPanels().length, 1);
  });

  // プレビューを開いていないときは何もしない
  test("test_error_when_no_preview", async () => {
    // 準備
    await writeFixture({
      relative: "guide.md",
      content: await guideMarkdown(),
    });
    await openMarkdown("guide.md");
    // 実行
    await vscode.commands.executeCommand("mdmark.refreshPreview");
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
    await sleep(500);
    // 検証
    assert.strictEqual(recordedPanels().length, 0);
    assert.strictEqual(await registryRequestCount(), 0);
  });
});
