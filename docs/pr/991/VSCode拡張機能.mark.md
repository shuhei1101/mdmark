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
| 前の HTML への描画の防止 | `localResourceRoots` の設定を、切り替えの初めでなく HTML を入れる直前にし、設定から HTML を入れるまでに待ちを挟まない | 原因は「確認の途中で見つかった別の fail」。結合テスト作成の工程で追加した |
| 安定して pass することの確認 | 下の「確認の基準」の表のとおり、結合テスト作成の工程で確認する | - |
| バージョン | `vscode/package.json` の `version` を `0.4.0` から `0.4.1` に上げる | knowledge の規約『VS Code 拡張機能の配布』 |

### 確認の基準

| 確認 | 基準 |
| --- | --- |
| 繰り返しの実行 | `test_normal_when_diff_modified_side` のみを、`1.141.0` と `stable` のそれぞれで、修正前の測定と同じ並列数 1 で 40 回実行し、`変更後の側の render が送信されない` が 0 件。修正前の割合（40 回のうち 3 回）のままなら、40 回とも pass する確率は約 4% |
| 全件実行 | `workflow_dispatch` で VS Code 拡張機能の結合テスト（`vscode/tests/integration`）の全件を実行し、2 つのバージョンとも全て pass |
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
このうち `inspect の応答が来ない` の 3 回は、次の原因でも発生しうる。

### 確認の途中で見つかった別の fail

結合テスト作成の工程の確認で、次の fail が出た。
どれも修正し、全件実行と繰り返しの実行をやり直した。

| 出た実行 | fail | 原因と修正 |
| --- | --- | --- |
| 1 回目の全件実行 | `release.test.ts` の 2 件 | 期待値のバージョン `0.4.0` の更新が漏れていた。`0.4.1` に修正した |
| 1 回目の全件実行 | `test_error_when_switch_fails` | 失敗した後に、前の HTML が読み込み直されて `b.md` を描いた。下の説明の拡張機能の修正の後は、同じワークスペースの文書では読み込み直しが起きず、`b.md` の `render` は 0 回になる。やり直しは HTML の `<base>` と新しい HTML の `ready` で確認する |
| 2 回目の繰り返し（`1.141.0` の 40 回のうち 1 回） | `test_normal_when_diff_modified_side` の `inspect の応答が来ない` | 下の説明のとおり、拡張機能を修正した |
| レビューの指摘の修正中の手元の実行（1 回） | `test_normal_when_editor_switched` の `0 行に戻らない` | テストの補助関数 `revealAtTop` が、スクロールが始まる前の位置を止まった位置とみなしていた。始まるまで待つようにした |
| レビューの指摘の修正中の全件実行（`2b68346b` で 2 回） | 2 回とも、クリックを使用する同じテスト 4 件 | `injectClickRelay` の共通化で、クリックの中継のスクリプトがテストのファイルの数だけ重なって入った。差し替える前の setter を使う形に戻した |

拡張機能は、切り替えの初めに `localResourceRoots` を設定し、設定ファイルなどの読み込みを待ってから HTML を入れていた。
VS Code は `localResourceRoots` の値が変わると、今の HTML を読み込み直す。
切り替えの初めの設定では、拡張のフォルダなどを外していたため、ワークスペースが同じ文書の間でも値が変わっていた。
待ちが長いと、読み込み直された前の HTML から `ready` が届き、そこに替えた先の Markdown を描く。
その直後に HTML が入れ替わると、Webview へ送信済みのメッセージが失われる。

| 確認 | 修正前 | 修正後 |
| --- | --- | --- |
| HTML を入れる前の待ちを、最初の `inspect` の直後か最大 3 秒まで延ばした実行 | 4 回とも fail。3 回は `inspect の応答が来ない` | 4 回とも pass。前の HTML から `ready` は届かない |

繰り返しで出た 1 回の fail が、この順で起きたことの直接の記録は無い（記録を加えた 100 回では再現しなかった）。

設定と HTML の入れ替えの間に待ちが無いことは、`test_normal_when_editor_switched` で確認する。
設定の時点を修正前に戻すと、このテストは 2 回とも fail した。

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| インターフェース定義設計 | `811614ba..92b7bbd8` | - |
| インターフェース定義設計 | `92b7bbd8..b5fb3657` | レビューの指摘の修正 |
| モジュール構成設計 | `b5fb3657..97d4a866` | `IF-472-21` の修正を含む（前回の合格の提案の反映） |
| モジュール構成設計 | `97d4a866..f0f24ea8` | レビューの指摘の修正 |
| 実装 | `f0f24ea8..3da71c58` | `MOD-472-90` の `renderNow` で、閉じられたかの確認を先にする（合格の提案の反映） |
| 結合テスト作成 | `3da71c58..e499c6cb` | `IF-472-21` の追従に失敗した後の動作と、`MOD-472-90` の `localResourceRoots` を設定する時点の修正。develop の取り込みを含む |
| 結合テスト作成 | `e499c6cb..fb39556c` | レビューの指摘の修正（`IF-472-21` に、待ちを挟まない制約と、追従に失敗した後の期待値を記載） |

## テスト結果

### 単体

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [tests/unit/vscode/src/preview/follow.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/preview/follow.test.ts) | 全実行 | 変更 | ✓ | 3 テスト pass（`test_should_follow_editor_when_switch_failed` を追加）<br>`テスト結果/20261222201839_f844067d_単体テスト.log` |
| `tests/unit/` のほかの 360 ファイル | 全実行 | 実行のみ | ✓ | 3,397 テスト pass。上と同じログ |

全件はランナーで実行した（[実行の結果](https://github.com/shuhei1101/mdmark/actions/runs/51043486210)）。
`panel.ts` を最後に変更する前の全件実行も全て pass した（`テスト結果/20261222191610_7553494c_単体テスト.log`）。
手元の全件実行では、この PR が変更しないコードのブラウザのテスト 3 件が間欠的に fail した（[#997](https://github.com/shuhei1101/mdmark/issues/997)）。
実装の前の Red のログは `テスト結果/20261222185326_6fe2e66d_単体テスト.log`、lint のログは `テスト結果/20261222190117_3da71c58_lint.log`。
最後の変更の後の lint のログは `テスト結果/20261222210910_740fa7b1_lint.log`。
lint は、git 管理外の `vscode/.vscode-test/` を除くと違反が無い（[#996](https://github.com/shuhei1101/mdmark/issues/996)）。

`manager.ts`・`panel.ts` は `vscode` を import するため単体テストを持たず、結合テストで確認する。

### 結合テストの実行範囲

| 変更したファイル | 結果 | 実行する結合テスト | 結合テストが無いエントリーポイント |
| --- | --- | --- | --- |
| `docs/interface/IF-472-21.ts.yaml` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/module/MOD-472-89.ts.yaml` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/module/MOD-472-90.ts.yaml` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/module/MOD-900-2.ts.yaml` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/README.md` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/VSCode拡張機能.mark.md` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/requirements.yaml` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/tasks.yaml` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/テスト結果/20261222185326_6fe2e66d_単体テスト.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/テスト結果/20261222190117_3da71c58_lint.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/テスト結果/20261222191610_7553494c_単体テスト.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/テスト結果/20261222193025_8f0a6f0b_lint.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/テスト結果/20261222201405_f844067d_lint.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/テスト結果/20261222201554_f844067d_結合テスト.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/テスト結果/20261222201839_f844067d_単体テスト.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/テスト結果/20261222210910_740fa7b1_lint.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/テスト結果/20261222211633_740fa7b1_結合テスト.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/反映作業/VS Code 拡張機能の入れ替え/dry-run.log` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/反映作業/VS Code 拡張機能の入れ替え/実行.sh` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/反映作業/VS Code 拡張機能の入れ替え/疎通確認.sh` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/反映作業/VS Code 拡張機能の入れ替え/確認.sh` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/反映作業/index.yaml` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/991/要件.mark.md` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `docs/pr/files.yml` | R7（設計書・PR ドキュメントで、結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/preview/follow.test.ts` | R7（単体テストのファイルで、結合テストが参照しない） | - | - |
| `vscode/package-lock.json` | R7（変更は `version` のみ。拡張機能を読み込む VS Code 拡張機能の結合テストが参照する） | `vscode/tests/integration` | - |
| `vscode/package.json` | R7（変更は `version` のみ。拡張機能を読み込む VS Code 拡張機能の結合テストが参照する） | `vscode/tests/integration` | - |
| `vscode/src/preview/follow.ts` | R7（プレビューを開く VS Code 拡張機能の結合テストが参照する） | `vscode/tests/integration` | - |
| `vscode/src/preview/manager.ts` | R7（プレビューを開く VS Code 拡張機能の結合テストが参照する） | `vscode/tests/integration` | - |
| `vscode/src/preview/panel.ts` | R7（プレビューを開く VS Code 拡張機能の結合テストが参照する） | `vscode/tests/integration` | - |
| `vscode/tests/integration/helpers.ts` | R7（VS Code 拡張機能の結合テストの共通の処理） | `vscode/tests/integration` | - |
| `vscode/tests/integration/preview-rerender.test.ts` | R2 | `vscode/tests/integration` | - |
| `vscode/tests/integration/release.test.ts` | R2 | `vscode/tests/integration` | - |

VS Code 拡張機能の結合テストは、VS Code の 1 回の起動で全てのファイルを実行し、ファイルを選ぶ指定を持たない。
このため、変更に関係するテストが一部のファイルでも、`vscode/tests/integration` の全てを実行する。
`tests/integration/` には、変更したファイルを参照する結合テストは無い（`vscode/` を検索して 0 件）。

### 結合

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [vscode/tests/integration/preview-rerender.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/preview-rerender.test.ts) | 全実行 | 変更 | ✓ | `test_error_when_switch_fails`・`test_error_when_render_fails`・`test_error_when_switch_render_fails` を追加し、`test_normal_when_diff_modified_side` を修正。`test_normal_when_editor_switched` に、設定と HTML の入れ替えの間の待ちの確認を追加<br>`テスト結果/20261222211633_740fa7b1_結合テスト.log` |
| [vscode/tests/integration/release.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/release.test.ts) | 全実行 | 変更 | ✓ | バージョンの期待値を `0.4.1` に修正。上と同じログ |
| `vscode/tests/integration/` のほかの 11 ファイル | 全実行 | 実行のみ | ✓ | 上と同じログ |

「確認の基準」に対する結果は次のとおり。

| 確認 | 結果 |
| --- | --- |
| 繰り返しの実行 | `1.141.0`・`stable`（`1.151.1`）とも、並列数 1 で 40 回全て pass。`変更後の側の render が送信されない` は 0 件（端末の load average は 50〜73。最後の変更の `740fa7b1` で実行。`テスト結果/20261222211633_740fa7b1_結合テスト.log`） |
| 指摘で修正したテストの繰り返し | `test_normal_when_editor_switched`・`test_error_when_switch_fails` も、2 つのバージョンとも 40 回ずつ全て pass（`2b68346b`） |
| 全件実行 | [ランナーの実行](https://github.com/shuhei1101/mdmark/actions/runs/51053702983)で、2 つのバージョンとも 111 件全て pass |
| 別の理由の fail | 途中の実行で出た fail は「確認の途中で見つかった別の fail」のとおり修正し、両方をやり直した |
