# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/interface/IF-472-15.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-15.ts.yaml?rev=design%2Fmap%2Fflowchart-mermaid-and-layout) | インターフェース定義『HTMLに書き出す』 | 更新対象。相対パスの `mermaid.url` を埋める条件 |
| ドキュメント | [docs/interface/IF-472-16.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-16.ts.yaml?rev=design%2Fmap%2Fflowchart-mermaid-and-layout) | インターフェース定義『PDFに印刷する』 | `flowchart` も mermaid の描画を待つ。記載が変わる場合に更新 |
| ドキュメント | [docs/interface/IF-472-21.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-21.ts.yaml?rev=design%2Fmap%2Fflowchart-mermaid-and-layout) | インターフェース定義『プレビューを再描画する』 | 再描画の後も切り替えを保つ。記載が変わる場合に更新 |
| ドキュメント | [docs/interface/IF-472-22.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-22.ts.yaml?rev=design%2Fmap%2Fflowchart-mermaid-and-layout) | インターフェース定義『プレビューを開く』 | 追加する設定のキーを `mount` へ指定する。記載が変わる場合に更新 |
| ドキュメント | [docs/config/CFG-472-2.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-2.yaml?rev=design%2Fmap%2Fflowchart-mermaid-and-layout) | 設定『VS Code 拡張機能』 | 更新対象。拡張機能が取り出す設定のキー |
| 実装 | [vscode/src/config.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/config.ts) | 設定の読み込み | `mermaid`・`map` のキーを取り出す |
| 実装 | [vscode/src/preview/panel.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/panel.ts) | プレビュー | 設定を `mount` へ指定する |
| 実装 | [vscode/src/export/export.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/export/export.ts) | `embedExportLibraries` | 使用の判定へ `features` のみを指定する |
| 実装 | [vscode/src/export/embed.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/export/embed.ts) | `embedLocalLibraries` | 相対パスの `mermaid.url` を、`usesMermaid` が真の場合に埋める |
| 実装 | [vscode/package.json](https://github.com/shuhei1101/mdmark/blob/develop/vscode/package.json) | 拡張機能のバージョン | 0.4.6 |
| テスト | [tests/unit/vscode/src/export/embed.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/export/embed.test.ts) | 相対パスのライブラリの埋め込み | - |

<!-- /table -->

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 使用の判定 | `embedExportLibraries` から、追加する設定のキーも使用の判定へ指定する | 既定を mdmark に変更した文書には埋め込まない |
| 書き出した HTML | 既定の jsDelivr の URL はそのまま残し、`mermaid.url` が相対パスの場合のみ、Mermaid を使用する文書に埋め込む | jsDelivr へ接続できる環境で、既定の描画と切り替えが動作する |
| プレビュー | 追加する設定のキーを `mount` へ指定し、編集による再描画の後も、図ごとの切り替えを保つ | 文書のキーの状態に保存する（[要件](./要件.mark.md)） |
| 印刷 | Mermaid で描く `flowchart` の描画の完了を待ってから、印刷のダイアログを出す | 今の待ちの対象に mermaid の図を含む |
| バージョン | `vscode/package.json` の `version` を上げる | 利用者の入れ替えは反映作業に記載する |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 複合ユースケース設計 | `e42d43ac..4083ea3f` | `SC-472-88` |
| 複合ユースケース設計 | `4083ea3f..27507c1c` | レビューの指摘の修正 |
| 単一ユースケース設計 | `27507c1c..40c1deef` | `SC-472-6`・`SC-472-9`・`SC-472-10` |
| 単一ユースケース設計 | `40c1deef..7a2ee110` | レビューの指摘の修正（`SC-472-6`・`SC-472-9`・`SC-472-31`） |

## テスト結果

未実施
