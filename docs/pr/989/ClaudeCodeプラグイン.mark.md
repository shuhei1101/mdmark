# ClaudeCodeプラグイン

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [CSSのテンプレートを登録する](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-2.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `add_template` の定義 | 更新対象。annotations を確認する行が無い |
| テスト | [tests/integration/ClaudeCodeプラグイン/add-template.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/add-template.test.ts) | `test_normal_annotations` | 更新対象 |
| ドキュメント | [CSSのテンプレートを配置する](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-3.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `apply_template` の定義 | 更新対象。annotations を確認する行が無い |
| テスト | [tests/integration/ClaudeCodeプラグイン/apply-template.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/apply-template.test.ts) | `test_normal_annotations` | 更新対象 |
| ドキュメント | [複数の文書を1枚のHTMLにまとめる](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-13.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `build_site` の定義 | 更新対象。annotations を確認する行が無い |
| テスト | [tests/integration/ClaudeCodeプラグイン/build-site.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/build-site.test.ts) | `test_normal_annotations` | 更新対象 |
| ドキュメント | [点検する](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-10.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `check` の定義 | 更新対象。annotations を確認する行が無い |
| テスト | [tests/integration/ClaudeCodeプラグイン/check.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/check.test.ts) | `test_normal_annotations` | 更新対象 |
| ドキュメント | [文書をHTMLに書き出す](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-9.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `export_html` の定義 | 更新対象。annotations を確認する行が無い |
| テスト | [tests/integration/ClaudeCodeプラグイン/export-html.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/export-html.test.ts) | `test_normal_annotations` | 更新対象 |
| ドキュメント | [文書をMarkdownに書き出す](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-50.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `export_markdown` の定義 | 更新対象。annotations を確認する行が無い |
| テスト | [tests/integration/ClaudeCodeプラグイン/export-markdown.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/export-markdown.test.ts) | `test_normal_annotations` | 更新対象 |
| ドキュメント | [CSSのテンプレートの一覧を返却する](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-1.ts.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | `list_templates` の定義 | 更新対象。annotations を確認する行が無い |
| テスト | [tests/integration/ClaudeCodeプラグイン/list-templates.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/list-templates.test.ts) | `test_normal_annotations` | 更新対象 |

<!-- /table -->

7 つのテスト関数は、ツールの一覧の annotations が設計書の `read_only`・`destructive` と一致することを確認する。

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 7 つのインターフェース定義 | ツールの一覧で annotations を返却する正常系の行を追加する | 期待値は、テストが確認している `readOnlyHint`・`destructiveHint` の値にする |
| 7 つのテスト関数の名前 | `test_normal_annotations` を `test_normal_when_annotations` に変更する | `flows[].test` の命名（`正常系（{条件}）` → `test_normal_when_{条件}`）に合わせる。確認内容は変えない |

<!-- /table -->

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| インターフェース定義設計 | [811614ba..eb2a9a77](https://github.com/shuhei1101/mdmark/compare/811614ba8e325afe1b243ce8f5bb5c7134b6fba4...eb2a9a7783eeb62aed9680ad03f50cb4901787bc) | - |
| インターフェース定義設計 | [eb2a9a77..66928d14](https://github.com/shuhei1101/mdmark/compare/eb2a9a7783eeb62aed9680ad03f50cb4901787bc...66928d14a8a76dadb376474a6865ac1b801ea50f) | レビューの指摘の修正 |

## テスト結果

### 単体

なし（`plugin/` の実装と単体テストを変えない）

### 結合テストの実行範囲

計画書[ライブラリ本体](./ライブラリ本体.mark.md)の表に、全ての変更したファイルをまとめて記載した。

### 結合

[ランナーでの実行](https://github.com/shuhei1101/mdmark/actions/runs/51022921840)で全て pass。ログは `テスト結果/20261222185828_032d903f_結合テスト.log`。

<!-- table: {"kind": "data"} -->

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [tests/integration/ClaudeCodeプラグイン/add-template.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/add-template.test.ts) | 全実行 | 変更 | ✓ | - |
| [tests/integration/ClaudeCodeプラグイン/apply-template.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/apply-template.test.ts) | 全実行 | 変更 | ✓ | - |
| [tests/integration/ClaudeCodeプラグイン/build-site.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/build-site.test.ts) | 全実行 | 変更 | ✓ | - |
| [tests/integration/ClaudeCodeプラグイン/check.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/check.test.ts) | 全実行 | 変更 | ✓ | - |
| [tests/integration/ClaudeCodeプラグイン/export-html.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/export-html.test.ts) | 全実行 | 変更 | ✓ | - |
| [tests/integration/ClaudeCodeプラグイン/export-markdown.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/export-markdown.test.ts) | 全実行 | 変更 | ✓ | - |
| [tests/integration/ClaudeCodeプラグイン/list-templates.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/list-templates.test.ts) | 全実行 | 変更 | ✓ | - |

<!-- /table -->

### lint

lint 層の全件を実行し、違反は無い。ログは `テスト結果/20261222185828_032d903f_lint.log`。
