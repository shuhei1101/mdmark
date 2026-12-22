# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/interface/IF-472-21.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/interface/IF-472-21.ts.yaml) | インターフェース定義『プレビューを再描画する』 | 正常系（差分ビューの変更後の側へ移る）と、制約「アクティブなエディタへの追従」。追従の失敗をログに出力する決まりは無い |
| ドキュメント | [docs/module/MOD-472-96.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-96.ts.yaml) | `extension.ts` | 通知の登録 |
| ドキュメント | [docs/module/MOD-472-89.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-89.ts.yaml)・[docs/module/MOD-472-90.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-90.ts.yaml)・[docs/module/MOD-900-2.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-900-2.ts.yaml) | `manager.ts`・`panel.ts`・`follow.ts` | 原因が追従の処理にある場合の更新対象 |
| 実装 | [vscode/src/extension.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/extension.ts) | 通知の登録 | `void manager.handleActiveEditor(editor)` で、失敗を処理していない |
| 実装 | [vscode/src/preview/manager.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/manager.ts)・[vscode/src/preview/follow.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/follow.ts) | 追従の判定 | 変更前の側かを、通知の時点のアクティブなタブが `TabInputTextDiff` かで判定する |
| 実装 | [vscode/src/preview/panel.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/panel.ts) | 描く文書の切り替えと送信 | フォルダが変わると HTML を入れ直し、`ready` を受けるまで `render` を送信しない |
| テスト | [vscode/tests/integration/preview-rerender.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/preview-rerender.test.ts)・[vscode/tests/integration/helpers.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/helpers.ts) | 結合テストと共通の処理 | `waitFor` の `message` は関数を受け、`extensionLogSince` が拡張機能のログを返却する |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 原因の切り分け | 設計の最初に、fail した[全件実行](https://github.com/shuhei1101/mdmark/actions/runs/50991511147)の 2 回目のログを参照し、該当するテストを繰り返し実行して、下の表のどの段階で止まるかを特定する | ログは Issue 受付の時点で GitHub API の上限により取得できていない |
| fail 時の出力 | `変更後の側の render が送信されない` のメッセージに、パネルのタイトルと `visible`・アクティブなエディタの URI・アクティブなタブの種類・送信した `render` の URI の一覧・`ready` を受けた回数・拡張機能のログを添える | タイトルは変更前と変更後のどちらも `プレビュー guide.md` になるため、URI で区別する |
| 追従の失敗のログ | `handleActiveEditor` の失敗を拡張機能のログに `error` で出力する | - |
| 原因の修正 | 拡張機能の不具合なら拡張機能と設計書を、テストの問題ならテストを修正する | `未確定`（決める段: インターフェース定義設計）。原因の特定の後に決める |
| バージョン | `vscode/package.json` の `version` を `0.4.0` から `0.4.1` に上げる | knowledge の規約『VS Code 拡張機能の配布』 |

止まった段階の候補は次のとおり。
どれもコードの参照による仮説で、発生は確認していない。

| 段階 | 候補 | 見分け方 |
| --- | --- | --- |
| 通知 | 変更後の側のエディタの `onDidChangeActiveTextEditor` が届かない | `guide.md` の `render` が無く、タイトルが `プレビュー a.md` のまま |
| 判定 | タブの情報の更新が通知より遅れて変更前の側（`git:` の URI）へ追従し、変更後の側の通知が続かない | 最後の `render` の URI が `git:` |
| 切り替え | `switchDocument` か `load` が失敗した | タイトルが `プレビュー guide.md` で、`guide.md` の `render` が無く、ログに失敗が残る |
| 送信 | 入れ直した HTML の Webview から `ready` が届かない、またはパネルが背面にある | タイトルが `プレビュー guide.md` で、`ready` の回数が増えないか `visible` が `false` |

## テスト結果

なし
