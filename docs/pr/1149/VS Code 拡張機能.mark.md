# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/scenario/SC-472-9.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-9.yaml?rev=develop) | 単一ユースケース『PDFに印刷する』 | 更新対象 |
| ドキュメント | [docs/interface/IF-472-16.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-16.ts.yaml?rev=develop) | インターフェース定義『PDFに印刷する』 | 更新対象。制約「印刷する時」とフロー |
| ドキュメント | [docs/module/MOD-472-100.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-100.ts.yaml?rev=develop) | モジュール構成『html.ts』 | 更新対象。`buildExportHtml` |
| ドキュメント | [docs/module/MOD-472-84.json.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-84.json.yaml?rev=develop) | モジュール構成『package.json』 | 更新対象。バージョン |
| ドキュメント | [docs/nonfunctional/NFR-472-1.yaml](https://docs.shuhdev.com/mdmark/docs/nonfunctional/NFR-472-1.yaml?rev=develop) | 非機能要件 | 更新対象。NFR-10 の根拠と超過時の記載 |
| 実装 | [vscode/src/export/html.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/export/html.ts) | 書き出す HTML | 更新対象。`printScript` |
| 実装 | [vscode/package.json](https://github.com/shuhei1101/mdmark/blob/develop/vscode/package.json) | 拡張機能のマニフェスト | 更新対象。バージョン |
| 実装 | [tests/unit/vscode/src/export/html.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/export/html.test.ts) | `buildExportHtml` の単体テスト | 更新対象 |
| 実装 | [vscode/tests/integration/export.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/export.test.ts) | 書き出しの結合テスト | 更新対象。`window.print` の代役を持つ |

<!-- /table -->

## 変更方針

要件の論点の推奨の案を前提にする。

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 印刷を待つ条件 | `mount` の描画完了の通知を待ち、続けて `document.fonts.ready` を取得して待ち、もう一度描画完了の通知を待ってから印刷する | 論点 1・5 の A で確定 |
| 通知を持たないバージョン | 現在の条件（読み込み中のブロックが無くなり、フォントを読み込み終えた）で印刷する | 論点 2 の A で確定 |
| 待ちの上限 | 値と計算方法は変更しない。上限を超えた場合の `console.warn` と印刷も変更しない | [作業 PR #1147](https://github.com/shuhei1101/mdmark/pull/1147) が変更中 |
| 上限に収まるかの確認 | 要件の 2 つの文書で、印刷までの所要時間を計測し、NFR-10 に記載する | 120 秒を前提に判定する |
| バージョン | `vscode/package.json` を 0.4.6 に上げる | 0.4.5 は #1147 が使用する |
| #1147 との競合 | 先にマージされた側の内容を develop から取り込んで解消する | `html.ts`・`IF-472-16`・`MOD-472-100`・`NFR-472-1`・`HTMLとPDFにする.md`・`package.json` が重なる |

<!-- /table -->

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `00a76528..f5e79427` | - |
| インターフェース定義設計 | `f5e79427..21a55e68` | - |
| インターフェース定義設計 | `21a55e68..941bfd9a` | レビューの指摘の修正 |

## テスト結果

### 単体

なし

### 結合テストの実行範囲

なし

### 結合

なし
