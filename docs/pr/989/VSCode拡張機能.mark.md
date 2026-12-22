# VSCode拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [HTMLに書き出す](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-15.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | 異常系（バージョンを決められない・通知）の `test` が `test_error_when_version_undecidable` | 更新対象。同じ名前のテスト関数は『プレビューを開く』の確認 |
| ドキュメント | [プレビューを開く](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-22.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `mdmark.openPreviewToSide`・`mdmark.openPreview` の定義 | 更新対象。読み込み中の表示を確認する行が無い |
| ドキュメント | [設定を開く](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-24.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | 歯車のボタンの表示条件とアイコンが `constraints` にある | 変更しない |
| ドキュメント | [プレビューを拡大・縮小する](https://docs.shuhdev.com/mdmark/docs/interface/IF-900-1.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | ショートカットとコマンドパレットの表示条件が `constraints` にある | 変更しない |
| ドキュメント | [VSCodeのコマンドと通知](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-1.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `vscode/package.json` が登録するコマンドの表示名・ボタン・表示条件と、通知の文言の定義 | 更新対象。`test_file` の記載が無い |
| テスト | [vscode/tests/integration/00-undecidable.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/00-undecidable.test.ts) | `test_error_when_version_undecidable_on_export` | 書き出しの確認 |
| テスト | [vscode/tests/integration/commands.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/commands.test.ts) | `test_normal_when_command_titles`・`test_normal_when_editor_title_button`・`test_normal_when_settings_button`・`test_normal_when_command_palette_conditions` | 拡張機能の全コマンドの登録内容を確認する |
| テスト | [vscode/tests/integration/preview-open.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/preview-open.test.ts) | `test_normal_when_loading_shown` | 1 秒を過ぎても描き終えないときの読み込み中の表示を確認する |

<!-- /table -->

VS Code 拡張機能のインターフェース定義は `test_file` の記載が無いため、`flows[].test` の名前で対応を確認する。

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| `test_error_when_version_undecidable_on_export` | 『HTMLに書き出す』の異常系の行の `test` を、この名前に修正する | テストは変えない |
| `test_normal_when_loading_shown` | 『プレビューを開く』に、読み込み中の表示を出す正常系の行を追加する | - |
| 画面設計『VSCodeのコマンドと通知』 | `test_file` に `vscode/tests/integration/commands.test.ts` を記載し、`elements` に欠けているショートカットの `when` とボタンの `group` を追加する | コマンド・ボタン・表示条件は、この画面設計が既に定めている |
| `commands.test.ts` の 4 つのテスト関数 | `elements` の確認項目 1 つにテスト関数 1 つが対応するように分割し、欠けている確認を追加する。通知とダイアログの要素は、`export.test.ts`・`open-config.test.ts`・`00-undecidable.test.ts` の確認と突き合わせ、欠けている確認のみを追加する | 結合テスト作成の工程で実施する。画面設計はテスト関数の名前を記載する項目を持たない |

<!-- /table -->

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| インターフェース定義設計 | [811614ba..eb2a9a77](https://github.com/shuhei1101/mdmark/compare/811614ba8e325afe1b243ce8f5bb5c7134b6fba4...eb2a9a7783eeb62aed9680ad03f50cb4901787bc) | - |
| インターフェース定義設計 | [eb2a9a77..66928d14](https://github.com/shuhei1101/mdmark/compare/eb2a9a7783eeb62aed9680ad03f50cb4901787bc...66928d14a8a76dadb376474a6865ac1b801ea50f) | レビューの指摘の修正 |
| 画面設計 | [eb2a9a77..66928d14](https://github.com/shuhei1101/mdmark/compare/eb2a9a7783eeb62aed9680ad03f50cb4901787bc...66928d14a8a76dadb376474a6865ac1b801ea50f) | レビューの指摘により、コマンドの登録内容の対応先を画面設計にした |

## テスト結果

### 単体

なし（`vscode/src/` と単体テストを変えない）

### 結合テストの実行範囲

計画書[ライブラリ本体](./ライブラリ本体.mark.md)の表に、全ての変更したファイルをまとめて記載した。

### 結合

[ランナーでの実行](https://github.com/shuhei1101/mdmark/actions/runs/51022921840)で全て pass。ログは `テスト結果/20261222185828_032d903f_結合テスト.log`。

<!-- table: {"kind": "data"} -->

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [vscode/tests/integration/commands.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/commands.test.ts) | 全実行 | 変更 | ✓ | 9 テスト pass |
| `vscode/tests/integration` のほかのファイル | 全実行 | 実行のみ | ✓ | `commands.test.ts` を含めて、VS Code 1.141.0 と stable のそれぞれで 108 テスト pass |

<!-- /table -->

### lint

lint 層の全件を実行し、違反は無い。ログは `テスト結果/20261222185828_032d903f_lint.log`。
