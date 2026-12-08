# VSCode拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-104.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-104.ts.yaml?rev=develop) | 設定 / config.ts（`PreviewConfig`・`pickPreviewConfig`・`loadConfig`・`resolveLibraries`・`resolveHtmlScripts`・`resolveMermaid`・`resolveSyntax`・`libraryOrigins`） | `PreviewConfig` を `MdmarkConfig` から導く型にし、除くキーの一覧と取り出し方・各関数の型を合わせる。`loadConfig` の戻り値の説明（8 件のキー）を修正する |
| ドキュメント | [docs/module/MOD-472-102.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-102.ts.yaml?rev=develop) | 書き出し / embed.ts（`embedLocalLibraries`・`embedLocalSyntax`） | `args`・`returns` の型を `MdmarkConfig` の該当するキーの型にする |
| ドキュメント | [docs/module/MOD-472-99.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-99.ts.yaml?rev=develop) / [docs/module/MOD-472-90.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-90.ts.yaml?rev=develop) | 書き出し / export.ts・プレビュー / panel.ts | `PreviewConfig` を受ける型の追従を確認する |
| ドキュメント | [docs/interface/IF-472-21.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-21.ts.yaml?rev=develop) | プレビューを再描画する（制約「設定の取り出し方」） | 取り出すキーを「`MdmarkConfig` のキーのうち `assets` を除くもの」にする |
| ドキュメント | [docs/interface/IF-472-22.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-22.ts.yaml?rev=develop) | プレビューを開く（`render` の `config` の構造） | `config` の構造に `code`・`media` を追加する。`code.wrap`・`media.*` が有効になる正常系を追加する |
| ドキュメント | [docs/interface/IF-472-15.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-15.ts.yaml?rev=develop) | HTMLに書き出す | 書き出した HTML の `config` に `code`・`media` が入る正常系を追加する |
| ドキュメント | [docs/scenario/SC-472-10.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-10.yaml?rev=develop) / [docs/scenario/SC-472-6.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-6.yaml?rev=develop) | VSCodeでプレビューを開く・HTMLに書き出す | `code.wrap`・`media.width`・`media.max-height` を記載した設定でプレビュー・書き出した HTML がその値で描かれるシナリオを追加する |
| ドキュメント | [docs/config/CFG-472-2.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-2.yaml?rev=develop) | 設定: VS Code 拡張機能 | `map`・`code`・`media` の行を追加する |
| ドキュメント | [docs/guide/VSCode拡張機能.mark.md](https://docs.shuhdev.com/mdmark/docs/guide/VSCode%E6%8B%A1%E5%BC%B5%E6%A9%9F%E8%83%BD.mark.md?rev=develop) | 公開ドキュメント『VSCode拡張機能』の「設定ファイルのキー」 | `mermaid`・`map`・`code`・`media` の行を追加する |
| 実装 | [vscode/src/config.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/src/config.ts) | `PreviewConfig`・`PREVIEW_MAP_KEYS`・`PREVIEW_STRING_KEYS`・`pickPreviewConfig` と URL を修正する関数 | 型とキーを `MdmarkConfig` から導く |
| 実装 | [vscode/src/export/embed.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/src/export/embed.ts) / [vscode/src/export/export.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/src/export/export.ts) | 書き出す HTML の `config` と相対パスの値の埋め方 | 型を `MdmarkConfig` から導く |
| テスト | [tests/unit/vscode/src/config.test.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/tests/unit/vscode/src/config.test.ts) / [tests/unit/vscode/src/export/embed.test.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/tests/unit/vscode/src/export/embed.test.ts) | 設定の取り出し・埋め方の単体テスト | キーの一致と `code`・`media` の取り出しのケースを追加する |
| テスト | [vscode/tests/integration/preview-open.test.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/tests/integration/preview-open.test.ts) / [vscode/tests/integration/export.test.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/tests/integration/export.test.ts) | プレビューと書き出しの結合テスト | `code.wrap`・`media.width`・`media.max-height` が描いた結果に出るケースを追加する |

<!-- /table -->

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| `PreviewConfig` | `MdmarkConfig` から `mount` に指定しないキー（`assets`）を除いた型にする | 除くキーは 1 つの配列で持ち、型もその配列から導く |
| 取り出すキー | ライブラリ本体の `MdmarkConfig` のキーの一覧から除くキーを除外して導く。値がマップのキーはマップのときだけ、`colorTheme`・`colorScheme` は文字列のときだけ取り出す（今の取り出し方を保つ） | 値の種類（マップ・文字列）の分け方は設計の工程で決める |
| URL を修正する関数・書き出しで埋める関数 | 引数・戻り値の型を `MdmarkConfig["libraries"]`・`MdmarkConfig["html-scripts"]`・`MdmarkConfig["mermaid"]`・`MdmarkConfig["syntax"]` にする | 記載した値に知らない型の値があっても今と同じく mdmark が無視する |
| `code`・`media` | 記載した値のまま `mount` に指定する | 相対パスの解決と CSP の変更は要らない |
| 単体テスト | 実行時の値で `MdmarkConfig` のキーの一覧と、取り出すキーと除くキーの和が一致することを確認する。`code`・`media` の取り出しのケースを追加する | - |
| 結合テスト | プレビューと書き出した HTML で、`code.wrap: true` のコードブロックの折り返しと、`media.width` の動画の幅と `media.max-height` の高さの上限を確認する | 不具合は拡張機能の画面で有効にならないことなので、描いた結果で確認する |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `74c61acf..5ecb1b5d` | VSCodeでプレビューを開く・HTMLに書き出すに、`code.wrap`・`media` が有効になる正常シナリオを追加 |
| インターフェース定義設計 | `5ecb1b5d..362f5c64` | プレビューを再描画する（制約「設定の取り出し方」）・プレビューを開く（`render` の `config` を制約「設定の取り出し方」の参照にし、正常系を追加）・HTMLに書き出す（正常系を追加） |
| モジュール構成設計 | `362f5c64..5c8bf758` | 設定と機能 / config.ts に `MDMARK_CONFIG_KEYS` を追加し、設定 / config.ts の `PreviewConfig` を `MdmarkConfig` から導く型にした。URL を修正する関数・書き出しで埋める関数・パネルの値の型を `MdmarkConfig` の該当するキーの型にした |
| モジュール構成設計 | `bb274f0a..cbe3f21b` | `test_load_config_when_all_keys` の値を、各キーの検めに通る値にした |

## テスト結果

| 工程 | 結果 | 補足 |
| --- | --- | --- |
| ドキュメント修正 | 実行しない | 設定『VS Code 拡張機能』とガイド『VSCode拡張機能』の文書だけを変え、対応する単体・結合テストが無い |
