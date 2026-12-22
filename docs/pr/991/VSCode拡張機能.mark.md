# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/interface/IF-472-21.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/interface/IF-472-21.ts.yaml) | インターフェース定義『プレビューを再描画する』 | 正常系（差分ビューの変更後の側へ移る）と、制約「アクティブなエディタへの追従」。追従の失敗をログに出力する決まりは無い |
| ドキュメント | [docs/module/MOD-472-96.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-96.ts.yaml) | `extension.ts` | 通知の登録 |
| ドキュメント | [docs/module/MOD-472-89.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-89.ts.yaml)・[docs/module/MOD-472-90.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-90.ts.yaml)・[docs/module/MOD-900-2.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-900-2.ts.yaml) | `manager.ts`・`panel.ts`・`follow.ts` | 追従の処理（変更なし） |
| 実装 | [vscode/src/extension.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/extension.ts) | 通知の登録 | `void manager.handleActiveEditor(editor)` で、失敗を処理していない |
| 実装 | [vscode/src/preview/manager.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/manager.ts)・[vscode/src/preview/follow.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/follow.ts) | 追従の判定 | 変更前の側かを、通知の時点のアクティブなタブが `TabInputTextDiff` かで判定する |
| 実装 | [vscode/src/preview/panel.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/panel.ts) | 描く文書の切り替えと送信 | フォルダが変わると HTML を入れ直し、`ready` を受けるまで `render` を送信しない |
| テスト | [vscode/tests/integration/preview-rerender.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/preview-rerender.test.ts)・[vscode/tests/integration/helpers.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/helpers.ts) | 結合テストと共通の処理 | `waitFor` の `message` は関数を受け、`extensionLogSince` が拡張機能のログを返却する |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 原因の修正 | 結合テストの共通の処理 `openDiffView` が、差分ビューを左の列（`ViewColumn.One`）を指定して開き、左の列のアクティブなタブが差分ビューになるまで待つ | 原因は「原因の切り分け」の表。拡張機能の追従の処理は変えない |
| fail 時の出力 | `変更後の側の render が送信されない` のメッセージに、パネルのタイトルと `visible`・アクティブなタブグループの列・アクティブなエディタの URI・アクティブなタブの種類・送信した `render` の URI の一覧・`ready` を受けた回数・拡張機能のログを添える | タイトルは変更前と変更後のどちらも `プレビュー guide.md` になるため、URI で区別する |
| 追従の失敗のログ | `handleActiveEditor` の失敗を拡張機能のログに `error` で出力し、次のエディタの切り替えで追従を続ける | 結合テスト `test_error_when_switch_fails` を追加する |
| バージョン | `vscode/package.json` の `version` を `0.4.0` から `0.4.1` に上げる | knowledge の規約『VS Code 拡張機能の配布』 |

### 原因の切り分け

原因はテストにあり、拡張機能は設計のとおりに動いていた。
fail した[全件実行](https://github.com/shuhei1101/mdmark/actions/runs/50991511147)のログには止まった段階の情報が無いため、作業フォルダの外のコピーに診断の出力を加え、該当するテストを手元で繰り返し実行した。

| 順番 | 起きたこと |
| --- | --- |
| 1 | テストが `a.md` を左の列に開き、フォーカスを左の列に戻す |
| 2 | 約 10 ms 後に、プレビューの Webview がフォーカスを取り直し、アクティブなタブグループが右の列に戻る |
| 3 | `vscode.diff` に列の指定が無いため、差分ビューが右の列に開き、プレビューのパネルが背面に回る |
| 4 | 拡張機能は `guide.md` へ追従するが、背面のパネルには `render` を送信しない（IF-472-21 の制約「背面のパネル」） |

| 実行 | VS Code | 並列数 | 結果 |
| --- | --- | --- | --- |
| 修正前 | `1.151.1` | 1 | 40 回のうち 3 回 fail。3 回とも上の順番 |
| 修正後 | `1.151.1`・`1.141.0` | 2 | 60 回とも pass |
| 修正後 | `1.151.1`・`1.141.0` | 4 | 100 回のうち 4 回 fail（`inspect の応答が来ない` 3 回・テストの時間切れ 1 回） |
| 修正後 | `1.151.1`・`1.141.0` | 3 | 途中で中止。中止の前に 6 回 fail |

並列数 3・4 の fail は、端末の負荷（8 コアで load average 40〜70）による遅れと判断した。
並列数 3 の fail のトレースでは、差分ビューを開くところまで進んだ 4 回とも左の列に開き、プレビューも表に出たままだった。
処理は正しい順に進んでいたが、`ready` の受信だけで最大約 9 秒かかっていた。
並列数 4 の実行ではトレースを取っておらず、同じ原因かは直接確認していない。

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| インターフェース定義設計 | `811614ba..92b7bbd8` | - |

## テスト結果

なし
