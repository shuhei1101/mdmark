# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/nonfunctional/NFR-472-1.yaml](https://docs.shuhdev.com/mdmark/docs/nonfunctional/NFR-472-1.yaml?rev=develop) | 非機能要件（NFR-10・NFR-21） | 更新対象 |
| ドキュメント | [docs/config/CFG-472-2.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-2.yaml?rev=develop) | 設定『VS Code 拡張機能』 | 値を変更する場合のみ更新 |
| ドキュメント | [docs/interface/IF-472-16.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-16.ts.yaml?rev=develop) | インターフェース定義『PDFに印刷する』 | 値を変更する場合のみ更新 |
| ドキュメント | [docs/interface/IF-472-15.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-15.ts.yaml?rev=develop) | インターフェース定義『HTMLに書き出す』 | 値を変更する場合のみ更新 |
| ドキュメント | [docs/interface/IF-472-22.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-22.ts.yaml?rev=develop) | インターフェース定義『プレビューを開く』 | 値を変更する場合のみ更新 |
| ドキュメント | [docs/interface/IF-472-23.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-23.ts.yaml?rev=develop) | インターフェース定義『拡張機能の配布物を作る』 | 変えない。確認の対象の workflow |
| ドキュメント | [docs/module/MOD-472-59.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-59.ts.yaml?rev=develop) | モジュール構成『document-view.ts』 | 更新対象。`INSPECT_PLAY_LIMIT_MS` の根拠（要件の論点 1） |
| ドキュメント | [docs/module/MOD-472-100.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-100.ts.yaml?rev=develop) | モジュール構成『html.ts』 | 更新対象。`PRINT_WAIT_RATIO`（1.5 倍）を `PRINT_DRAW_MARGIN_SEC`（60 秒の加算）に置き換える |
| ドキュメント | [docs/module/MOD-472-90.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-90.ts.yaml?rev=develop) | モジュール構成『panel.ts』 | 値を変更する場合のみ更新 |
| 実装 | [vscode/src/settings.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/settings.ts) | 設定の既定 | 値を変更する場合のみ更新 |
| 実装 | [vscode/package.json](https://github.com/shuhei1101/mdmark/blob/develop/vscode/package.json) | 設定の定義 | 値を変更する場合のみ更新 |
| 実装 | [vscode/src/export/html.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/export/html.ts) | 印刷を待つ処理 | 計測の対象 |
| 実装 | [vscode/src/webview/features/preview/panel/document-view.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/document-view.ts) | 再生が進むのを待つ処理 | 値を変更する場合のみ更新 |
| 実装 | [vscode/src/preview/panel.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/panel.ts) | `INSPECT_LONG_TIMEOUT_MS` | 値を変更する場合のみ更新 |
| 実装 | [.github/workflows/vscode-release.yml](https://github.com/shuhei1101/mdmark/blob/develop/.github/workflows/vscode-release.yml) | 拡張機能の公開 | 確認を次の公開へ引き継ぐ |

<!-- /table -->

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 印刷のダイアログを出すまで | 書き出した HTML を開いてから描き終えるまでの時間のうち、モジュールの応答以外の処理（図・色分けの描画とフォントの読み込み）を、図とコードブロックが多い文書で計測する。実測の最大 40.8 秒を切り上げた 60 秒を、仮の値 50% の代わりに余裕とし、既定を `moduleSec` + 60 秒（120 秒）にする | 描画の時間は `moduleSec` に比例しないため、倍率でなく固定の秒数を加える。`vscode/package.json` の設定の説明文も変更する |
| 再生が進むのを待つ上限 | プレビューの検査の `play` で、再生の位置が 0.5 秒に進むまでを、起動直後を含めて計測する | 要件の論点 1 |
| `vscode-release.yml` の確認 | 確認のためのタグを打たず、次の公開の手順へ引き継ぐ | 要件の論点 4 |
| 拡張機能の入れ替え | `vscode/` の実装を変更した場合は、`vscode/package.json` の `version` を上げ、入れ替えの反映作業を追加する | 変更しない場合は不要 |

<!-- /table -->

## テスト結果

[ライブラリ本体の計画書](./ライブラリ本体.mark.md) にまとめて記載する。
