# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/interface/IF-472-21.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/interface/IF-472-21.ts.yaml) | インターフェース定義『プレビューを再描画する』 | 正常系（差分ビューの変更後の側へ移る）と、制約「アクティブなエディタへの追従」。追従の失敗をログに出力する決まりは無い |
| ドキュメント | [docs/module/MOD-472-96.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-96.ts.yaml) | `extension.ts` | 通知の登録 |
| ドキュメント | [docs/module/MOD-472-89.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-89.ts.yaml)・[docs/module/MOD-472-90.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-90.ts.yaml)・[docs/module/MOD-900-2.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-900-2.ts.yaml) | `manager.ts`・`panel.ts`・`follow.ts` | 追従の処理。失敗のログ・失敗した後のやり直し・`render` の送信の失敗のログの更新対象 |
| 実装 | [vscode/src/extension.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/extension.ts) | 通知の登録 | `void manager.handleActiveEditor(editor)` で、失敗を処理していない |
| 実装 | [vscode/src/preview/manager.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/manager.ts)・[vscode/src/preview/follow.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/follow.ts) | 追従の判定 | 変更前の側かを、通知の時点のアクティブなタブが `TabInputTextDiff` かで判定する |
| 実装 | [vscode/src/preview/panel.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/panel.ts) | 描く文書の切り替えと送信 | フォルダが変わると HTML を入れ直し、`ready` を受けるまで `render` を送信しない |
| テスト | [vscode/tests/integration/preview-rerender.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/preview-rerender.test.ts)・[vscode/tests/integration/helpers.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/helpers.ts) | 結合テストと共通の処理 | `waitFor` の `message` は関数を受け、`extensionLogSince` が拡張機能のログを返却する |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 原因の修正 | 結合テストの共通の処理 `openDiffView` が、差分ビューを左の列（`ViewColumn.One`）を指定して開き、左の列のアクティブなタブが差分ビューになるまで待つ | 原因は「原因の切り分け」の表。差分ビューへの追従の判定は変えない |
| fail 時の出力 | `変更後の側の render が送信されない` のメッセージに、パネルのタイトルと `visible`・アクティブなタブグループの列・アクティブなエディタの URI・アクティブなタブの種類・送信した `render` の URI の一覧・`ready` を受けた回数・拡張機能のログを添える | タイトルは変更前と変更後のどちらも `プレビュー guide.md` になるため、URI で区別する |
| 追従の失敗のログ | `PreviewManager.handleActiveEditor` の中で失敗を受け、拡張機能のログに `error` で出力する。`extension.ts` は変えない | 結合テスト `test_error_when_switch_fails` を追加する |
| 追従の失敗の後のやり直し | 失敗したことを `PreviewPanel.switchFailed` に保持し、次にアクティブになった Markdown が同じ文書でも、HTML をもう一度入れて替える処理をやり直す。切り替えた後の最初の描画までの `render` の送信の失敗も含める | 単体テスト `test_should_follow_editor_when_switch_failed` と結合テスト `test_error_when_switch_render_fails` を追加する |
| `render` の送信の失敗のログ | `renderNow` が、`render` を組む処理と Webview への送信の完了までの失敗を受け、拡張機能のログに `error` で出力する | 結合テスト `test_error_when_render_fails` を追加する |
| パネルを閉じたとき | 処理を待つ間にパネルを閉じたことによる失敗は、ログに出力しない | 利用者の操作の結果で、調査の対象にならないため |
| 安定して pass することの確認 | 下の「確認の基準」の表のとおり、結合テスト作成の工程で確認する | - |
| バージョン | `vscode/package.json` の `version` を `0.4.0` から `0.4.1` に上げる | knowledge の規約『VS Code 拡張機能の配布』 |

### 確認の基準

| 確認 | 基準 |
| --- | --- |
| 繰り返しの実行 | `test_normal_when_diff_modified_side` のみを、`1.141.0` と `stable` のそれぞれで、修正前の測定と同じ並列数 1 で 40 回実行し、`変更後の側の render が送信されない` が 0 件。修正前の割合（40 回のうち 3 回）のままなら、40 回とも pass する確率は約 4% |
| 全件実行 | `workflow_dispatch` の結合テストの全件実行で、2 つのバージョンとも全て pass |
| 別の理由の fail | 並列数 1 の繰り返しか全件実行で出た場合は、fail 時の出力から原因を調べて修正し、繰り返しの実行をやり直す。端末の負荷によるものとみなして済ませない |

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
| インターフェース定義設計 | `92b7bbd8..b5fb3657` | レビューの指摘の修正 |
| モジュール構成設計 | `b5fb3657..97d4a866` | `IF-472-21` の修正を含む（前回の合格の提案の反映） |
| モジュール構成設計 | `97d4a866..f0f24ea8` | レビューの指摘の修正 |

## テスト結果

なし
