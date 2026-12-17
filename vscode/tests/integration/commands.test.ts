import * as assert from "node:assert";
import * as vscode from "vscode";
import {
  arrayOf,
  isString,
  objectOf,
  recordOf,
} from "../../../src/shared/narrow.logic.ts";
import { checked } from "../checked.ts";
import { valueAt } from "../value-at.ts";
import { EXTENSION_ID } from "./helpers.ts";

/** コマンドの ID と表示名 */
const COMMAND_TITLES: Record<string, string> = {
  "mdmark.openPreviewToSide": "プレビューを横に開く",
  "mdmark.openPreview": "プレビューを開く",
  "mdmark.refreshPreview": "プレビューをリロード",
  "mdmark.preview.zoomIn": "プレビューを拡大",
  "mdmark.preview.zoomOut": "プレビューを縮小",
  "mdmark.preview.zoomReset": "プレビューの倍率を戻す",
  "mdmark.openConfig": "設定ファイルを開く",
  "mdmark.openSettings": "設定を開く",
  "mdmark.exportHtml": "HTML に書き出す",
  "mdmark.openInBrowser": "ブラウザで開く",
  "mdmark.printToPdf": "PDF に印刷",
};

/** mdmark のプレビューにフォーカスがあるときの条件 */
const PREVIEW_FOCUSED = "activeWebviewPanelId == 'mdmark.preview'";

/** 拡大・縮小・倍率を戻すの既定のショートカット（macOS は `ctrl` を `cmd` にする） */
const ZOOM_KEYS: Array<[string, string]> = [
  ["mdmark.preview.zoomIn", "ctrl+="],
  ["mdmark.preview.zoomIn", "ctrl+shift+="],
  ["mdmark.preview.zoomIn", "ctrl+numpad_add"],
  ["mdmark.preview.zoomOut", "ctrl+-"],
  ["mdmark.preview.zoomOut", "ctrl+shift+-"],
  ["mdmark.preview.zoomOut", "ctrl+numpad_subtract"],
  ["mdmark.preview.zoomReset", "ctrl+0"],
  ["mdmark.preview.zoomReset", "ctrl+numpad0"],
];

/** Markdown を開いているか mdmark のプレビューにフォーカスがあるときの条件 */
const MARKDOWN_OR_PREVIEW =
  "editorLangId == markdown || activeWebviewPanelId == 'mdmark.preview'";

type Contributes = {
  commands: Array<{
    command: string;
    title: string;
    category: string;
    icon?: string;
  }>;
  menus: Record<
    string,
    Array<{ command: string; when?: string; group?: string }>
  >;
  keybindings: Array<{
    command: string;
    key: string;
    mac: string;
    when: string;
  }>;
};

/** 拡張機能が追加するもの */
const contributes = (): Contributes => {
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  assert.ok(extension, "拡張機能が見つからない");
  const manifest: unknown = extension.packageJSON;
  return checked({
    value: valueAt({ value: manifest, path: ["contributes"] }),
    is: objectOf({
      required: {
        commands: arrayOf(
          objectOf({
            required: {
              command: isString,
              title: isString,
              category: isString,
            },
            optional: { icon: isString },
          }),
        ),
        menus: recordOf(
          arrayOf(
            objectOf({
              required: { command: isString },
              optional: { when: isString, group: isString },
            }),
          ),
        ),
        keybindings: arrayOf(
          objectOf({
            required: {
              command: isString,
              key: isString,
              mac: isString,
              when: isString,
            },
          }),
        ),
      },
    }),
  });
};

suite("コマンドと通知の入口", () => {
  // コマンドの表示名・カテゴリ・登録
  test("test_normal_when_command_titles", async () => {
    // 準備
    await vscode.extensions.getExtension(EXTENSION_ID)?.activate();
    const registered = await vscode.commands.getCommands(true);
    // 検証
    const commands = contributes().commands;
    assert.deepStrictEqual(
      Object.fromEntries(commands.map((item) => [item.command, item.title])),
      COMMAND_TITLES,
    );
    for (const item of commands) {
      assert.strictEqual(item.category, "mdmark");
      assert.ok(
        registered.includes(item.command),
        `${item.command} が登録されていない`,
      );
    }
  });

  // エディタのタイトルのボタンと既定のショートカット
  test("test_normal_when_editor_title_button", () => {
    const { menus, keybindings, commands } = contributes();
    assert.deepStrictEqual(menus["editor/title"], [
      {
        command: "mdmark.openPreviewToSide",
        when: "editorLangId == markdown",
        group: "navigation",
      },
      {
        command: "mdmark.openSettings",
        when: "activeWebviewPanelId == 'mdmark.preview'",
        group: "navigation",
      },
    ]);
    assert.strictEqual(
      commands.find((item) => item.command === "mdmark.openPreviewToSide")
        ?.icon,
      "$(open-preview)",
    );
    assert.deepStrictEqual(keybindings, [
      {
        command: "mdmark.openPreviewToSide",
        key: "shift+alt+d",
        mac: "shift+alt+d",
        when: "editorLangId == markdown",
      },
      ...ZOOM_KEYS.map(([command, key]) => ({
        command,
        key,
        mac: key.replace("ctrl+", "cmd+"),
        when: PREVIEW_FOCUSED,
      })),
    ]);
  });

  // 設定を開くボタン: プレビューがアクティブなときだけ出る歯車で、表示名がツールチップとスクリーンリーダー向けの名前になる
  test("test_normal_when_settings_button", () => {
    const { menus, commands } = contributes();
    const button = (menus["editor/title"] ?? []).find(
      (item) => item.command === "mdmark.openSettings",
    );
    assert.deepStrictEqual(button, {
      command: "mdmark.openSettings",
      when: "activeWebviewPanelId == 'mdmark.preview'",
      group: "navigation",
    });
    const command = commands.find(
      (item) => item.command === "mdmark.openSettings",
    );
    assert.strictEqual(command?.icon, "$(gear)");
    assert.strictEqual(command.category, "mdmark");
    assert.strictEqual(command.title, "設定を開く");
  });

  // コマンドパレットに出す条件
  test("test_normal_when_command_palette_conditions", () => {
    const palette = contributes().menus["commandPalette"] ?? [];
    const conditions = Object.fromEntries(
      palette.map((item) => [item.command, item.when]),
    );
    assert.deepStrictEqual(conditions, {
      "mdmark.openPreviewToSide": MARKDOWN_OR_PREVIEW,
      "mdmark.openPreview": MARKDOWN_OR_PREVIEW,
      "mdmark.refreshPreview": "mdmark.previewOpen",
      "mdmark.preview.zoomIn": "mdmark.previewOpen",
      "mdmark.preview.zoomOut": "mdmark.previewOpen",
      "mdmark.preview.zoomReset": "mdmark.previewOpen",
      "mdmark.openConfig": undefined,
      "mdmark.openSettings": undefined,
      "mdmark.exportHtml": MARKDOWN_OR_PREVIEW,
      "mdmark.openInBrowser": MARKDOWN_OR_PREVIEW,
      "mdmark.printToPdf": MARKDOWN_OR_PREVIEW,
    });
  });
});
