# VSCode拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [HTMLに書き出す](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-15.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | 異常系（バージョンを決められない・通知）の `test` が `test_error_when_version_undecidable` | 更新対象。同じ名前のテスト関数は『プレビューを開く』の確認 |
| ドキュメント | [プレビューを開く](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-22.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `mdmark.openPreviewToSide`・`mdmark.openPreview` の定義 | 更新対象。読み込み中の表示を確認する行が無い |
| ドキュメント | [設定を開く](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-24.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | 歯車のボタンの表示条件とアイコンが `constraints` にある | ボタンの登録内容を確認する行が無い |
| ドキュメント | [プレビューを拡大・縮小する](https://docs.shuhdev.com/mdmark/docs/interface/IF-900-1.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | ショートカットとコマンドパレットの表示条件が `constraints` にある | 登録内容を確認する行が無い |
| テスト | [vscode/tests/integration/00-undecidable.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/00-undecidable.test.ts) | `test_error_when_version_undecidable_on_export` | 書き出しの確認 |
| テスト | [vscode/tests/integration/commands.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/commands.test.ts) | `test_normal_when_command_titles`・`test_normal_when_editor_title_button`・`test_normal_when_settings_button`・`test_normal_when_command_palette_conditions` | 拡張機能の全コマンドの登録内容を確認する |
| テスト | [vscode/tests/integration/preview-open.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/preview-open.test.ts) | `test_normal_when_loading_shown` | 1 秒を過ぎても描き終えないときの読み込み中の表示を確認する |

<!-- /table -->

VS Code 拡張機能のインターフェース定義は `test_file` を持たないため、`flows[].test` の名前で対応を確認する。

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| `test_error_when_version_undecidable_on_export` | 『HTMLに書き出す』の異常系の行の `test` を、この名前に修正する | テストは変えない |
| `test_normal_when_loading_shown` | 『プレビューを開く』に、読み込み中の表示を出す正常系の行を追加する | - |
| `commands.test.ts` の 4 つのテスト関数 | 設計書の行に対応させる | `未確定` |

<!-- /table -->

`commands.test.ts` の 4 つのテスト関数の対応づけ（決める工程: インターフェース定義設計）

| 案 | 内容 | メリット | デメリット |
| --- | --- | --- | --- |
| A | 拡張機能がコマンド・ボタン・ショートカットを登録する操作のインターフェース定義を新設し、4 つの行を記載する | 設計書とテストファイルが 1 対 1 で対応し、全コマンドの一覧を 1 か所で確認できる | 各コマンドの設計書の `constraints` を `refs` で参照する必要がある |
| B | 確認内容をコマンドごとに分け、各コマンドの設計書に行を追加する | コマンドの設計書だけで登録内容まで分かる | 全コマンドを一括で確認するテストを分割する必要があり、余分なコマンドの登録を検出できない |

推奨: A

表示名とコマンドパレットの表示条件のテストは、登録内容の全体が一覧と等しいことを確認しており、1 つのコマンドの設計書には収まらないため。

## テスト結果

### 単体

なし（`vscode/src/` と単体テストを変えない）

### 結合

未実行
