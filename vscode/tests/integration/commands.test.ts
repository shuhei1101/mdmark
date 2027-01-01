import * as assert from "node:assert";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import * as vscode from "vscode";
import {
  arrayOf,
  isString,
  objectOf,
  recordOf,
} from "../../../src/shared/narrow.logic.ts";
import { checked } from "../checked.ts";
import { valueAt } from "../value-at.ts";
import {
  clearMessages,
  EXTENSION_ID,
  installMessages,
  installOpenExternal,
  installRecorder,
  messages,
  opened,
  openMarkdown,
  readFixture,
  resetEnvironment,
  setSetting,
  stub,
  trackFile,
  workspaceDir,
  writeFixture,
} from "./helpers.ts";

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

/** 「作成」で記載する雛形の中身 */
const CONFIG_TEMPLATE_TEXT = `# mdmark の設定。端末の設定（~/.config/mdmark/settings.yaml）に重ねて読み込みます。端末の設定の config.cascade を true にすると、上のフォルダの mdmark.config.yaml も重ねます

# 機能のオン・オフ（使用するときは次の 2 行の # を削除する）
# features:
#   callout: false

# 外部ライブラリのモジュール。相対パスはこのファイルのあるフォルダから（使用するときは次の 2 行の # を削除する）
# libraries:
#   my-chart: ./libs/my-chart.js

# 右側の目次の出し方。hover か fixed（使用するときは次の 2 行の # を削除する）
# side-toc:
#   mode: fixed

# 配色のテーマ。dev-swiss・theme-paper・theme-slate・theme-contrast のどれか。VS Code の設定 mdmark.colorTheme が空でないときはそちらが優先（使用するときは次の 1 行の # を削除する）
# colorTheme: theme-paper

# 利用側の CSS。相対パスはこのファイルのあるフォルダから（使用するときは次の 1 行の # を削除する）
# theme: ./theme.css

# 拡張のモジュール。相対パスはこのファイルのあるフォルダから（使用するときは次の 2 行の # を削除する）
# extensions:
#   - ./extensions/example.js
`;

/** 代役の配信が配布物を返却しない（404）バージョン */
const UNAVAILABLE_VERSION = "9.9.9";

/** 代役の配信が `renderForMount` を持たない配布物を返却するバージョン */
const UNSUPPORTED_VERSION = "0.8.0";

/** `mdmark.version` の値を指定して `guide.md` を HTML に書き出し、出た誤りの通知を返却する */
const exportWithSetting = async (value: string): Promise<string[]> => {
  await writeFixture({ relative: "guide.md", content: "# 見出し\n" });
  trackFile("guide.html");
  await setSetting({ key: "version", value });
  await openMarkdown("guide.md");
  clearMessages();
  await vscode.commands.executeCommand("mdmark.exportHtml");
  return [...messages.error];
};

/** バージョンを固定して `guide.md` を HTML に書き出し、出た誤りの通知を返却する */
const exportWith = (version: string): Promise<string[]> =>
  exportWithSetting(`v${version}`);

/** 書き出した HTML があるか */
const isExported = (): boolean =>
  existsSync(join(workspaceDir(), "guide.html"));

suite("コマンドと通知の入口", () => {
  suiteSetup(() => {
    installRecorder();
    installMessages();
    installOpenExternal();
  });
  teardown(resetEnvironment);

  // プレビューを横に開くボタン: Markdown のエディタのタイトルにのみ、アイコンで出す（正常系（表示条件））
  test("test_editor_title_open_preview_visible_when", () => {
    const { menus, commands } = contributes();
    assert.deepStrictEqual(
      (menus["editor/title"] ?? []).filter(
        (item) => item.command === "mdmark.openPreviewToSide",
      ),
      [
        {
          command: "mdmark.openPreviewToSide",
          when: "editorLangId == markdown",
          group: "navigation",
        },
      ],
    );
    assert.strictEqual(
      commands.find((item) => item.command === "mdmark.openPreviewToSide")
        ?.icon,
      "$(open-preview)",
    );
  });

  // 設定を開くボタン: プレビューがアクティブな場合のみ、エディタのタイトルにアイコンで出す（正常系（表示条件））
  test("test_editor_title_open_settings_visible_when", () => {
    const { menus, commands } = contributes();
    assert.deepStrictEqual(
      (menus["editor/title"] ?? []).filter(
        (item) => item.command === "mdmark.openSettings",
      ),
      [
        {
          command: "mdmark.openSettings",
          when: PREVIEW_FOCUSED,
          group: "navigation",
        },
      ],
    );
    assert.strictEqual(
      commands.find((item) => item.command === "mdmark.openSettings")?.icon,
      "$(gear)",
    );
  });

  // コマンドの表示名: 全てのコマンドを決めた表示名・カテゴリ・既定のショートカットで登録し、ほかのボタンを追加しない（正常系（表示文言））
  test("test_command_titles_label", async () => {
    // 準備
    await vscode.extensions.getExtension(EXTENSION_ID)?.activate();
    const registered = await vscode.commands.getCommands(true);
    // 検証
    const { commands, keybindings, menus } = contributes();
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
    assert.strictEqual(menus["editor/title"]?.length, 2);
  });

  // コマンドの表示名: コマンドパレットに出す条件（正常系（表示条件））
  test("test_command_titles_visible_when", () => {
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

  // 雛形の中身: 「作成」で、キーを記載せずに記載方法をコメントで示す YAML を書き込む（正常系（表示文言））
  test("test_config_template_label", async () => {
    // 準備
    await writeFixture({ relative: "guide.md", content: "# 見出し\n" });
    await openMarkdown("guide.md");
    trackFile("mdmark.config.yaml");
    messages.answer = "作成";
    // 実行
    await vscode.commands.executeCommand("mdmark.openConfig");
    // 検証
    assert.strictEqual(
      await readFixture("mdmark.config.yaml"),
      CONFIG_TEMPLATE_TEXT,
    );
  });

  // 配布物を取得できない通知: バージョンと理由と対処を示す（異常系（表示文言））
  test("test_notify_dist_unavailable_label", async () => {
    // 実行
    const errors = await exportWith(UNAVAILABLE_VERSION);
    // 検証
    assert.deepStrictEqual(errors, [
      `HTML を書き出せませんでした。mdmark ${UNAVAILABLE_VERSION} の配布物を取得できません（404 Not Found）。ネットワークにつながっているかを確認してから、もう一度実行してください。`,
    ]);
  });

  // 配布物を取得できない通知: 取得できない場合に出して書き出さず、取得できる場合と、リリースバージョンが保存先にある場合は出さない。develop は保存先にあっても出す（異常系（表示条件））
  test("test_notify_dist_unavailable_visible_when", async () => {
    assert.strictEqual((await exportWith(UNAVAILABLE_VERSION)).length, 1);
    assert.ok(!isExported());
    assert.deepStrictEqual(opened, []);
    assert.deepStrictEqual(await exportWith("0.10.0"), []);
    assert.ok(isExported());
    assert.deepStrictEqual(await exportWithSetting("develop"), []);
    // 配布物を取得できなくする（どちらのバージョンも保存先にある）
    await stub.setMode({ registry: "ok", dist: "drop" });
    await rm(join(workspaceDir(), "guide.html"));
    assert.deepStrictEqual(await exportWith("0.10.0"), []);
    assert.ok(isExported());
    await rm(join(workspaceDir(), "guide.html"));
    assert.strictEqual((await exportWithSetting("develop")).length, 1);
    assert.ok(!isExported());
  });

  // 描いた HTML から起動できないバージョンの通知: バージョンと対処を示す（異常系（表示文言））
  test("test_notify_version_unsupported_label", async () => {
    // 実行
    const errors = await exportWith(UNSUPPORTED_VERSION);
    // 検証
    assert.deepStrictEqual(errors, [
      `HTML を書き出せませんでした。mdmark ${UNSUPPORTED_VERSION} はこの書き出しに対応していません。設定 mdmark.version を latest か、より新しいバージョンに修正してください。`,
    ]);
  });

  // 描いた HTML から起動できないバージョンの通知: 配布物が描く処理を公開していない場合に出して書き出さず、公開している場合は出さない（異常系（表示条件））
  test("test_notify_version_unsupported_visible_when", async () => {
    assert.strictEqual((await exportWith(UNSUPPORTED_VERSION)).length, 1);
    assert.ok(!isExported());
    assert.deepStrictEqual(opened, []);
    assert.deepStrictEqual(await exportWith("0.10.0"), []);
    assert.ok(isExported());
  });
});
