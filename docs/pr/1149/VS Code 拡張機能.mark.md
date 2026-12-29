# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/scenario/SC-472-9.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-9.yaml?rev=develop) | 単一ユースケース『PDFに印刷する』 | 更新対象 |
| ドキュメント | [docs/interface/IF-472-16.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-16.ts.yaml?rev=develop) | インターフェース定義『PDFに印刷する』 | 更新対象。制約「印刷する時」とフロー |
| ドキュメント | [docs/module/MOD-472-100.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-100.ts.yaml?rev=develop) | モジュール構成『html.ts』 | 更新対象。`buildExportHtml` |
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
| 上限に収まるかの確認 | 要件の 2 つの文書で、印刷までの所要時間を計測し、`## 実装` に記載する | 120 秒を前提に判定する。実測の記録は設計書に記載しない |
| バージョン | `vscode/package.json` を 0.4.6 に上げる | 0.4.5 は #1147 が使用する |
| #1147 との競合 | 先にマージされた側の内容を develop から取り込んで解消する | `html.ts`・`IF-472-16`・`MOD-472-100`・`NFR-472-1`・`HTMLとPDFにする.md`・`package.json` が重なる |

<!-- /table -->

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `00a76528..f5e79427` | - |
| インターフェース定義設計 | `f5e79427..21a55e68` | - |
| インターフェース定義設計 | `21a55e68..941bfd9a` | レビューの指摘の修正 |
| モジュール構成設計 | `941bfd9a..81946bcf` | - |

## 実装

書き出した HTML を Chromium で開き、`window.print` を、時刻と未描画の件数を記録する代役に差し替えて計測した（2026-12-29。モジュールは jsDelivr から読み込んだ）。

| 文書 | 変更 | 印刷までの時間 | 図になっていない Mermaid | 色分けの無いコード | svg の数（印刷の時点 → 1.5 秒後） |
| --- | --- | --- | --- | --- | --- |
| `docs/guide/図を描く/見本.mark.md` | 前 | 362 ms | 2 件 | 0 件 | 35 → 66 |
| `docs/guide/図を描く/見本.mark.md` | 後 | 357 ms | 0 件 | 0 件 | 66 → 66 |
| 合成（Mermaid 60 件・コードブロック 30 件） | 前 | 286 ms | 60 件 | 30 件 | 279 → 909 |
| 合成（Mermaid 60 件・コードブロック 30 件） | 後 | 794 ms | 0 件 | 0 件 | 909 → 909 |

印刷までの時間は、上限の 120 秒に収まる。

## テスト結果

### 単体

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [tests/unit/vscode/src/export/html.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/export/html.test.ts) | 全実行 | 変更 | ✓ | 全件実行（4,416 テスト pass）に含む<br>`テスト結果/20261229173925_7b6ed140_単体テスト.log` |

### 結合テストの実行範囲

[ライブラリ本体の計画書](./ライブラリ本体.mark.md) の表にまとめて記載する。

### 結合

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [vscode/tests/integration/export.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/export.test.ts) | 全実行 | 変更 | ✓ | 印刷の 4 テストを追加 |
| [vscode/tests/integration/release.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/release.test.ts) | 全実行 | 変更 | ✓ | 期待値のバージョンを 0.4.4 から 0.4.6 に変更 |
| [vscode/tests/integration/](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/) | 全実行 | 実行のみ | ✓ | コマンドが全ファイルを実行するため |

VS Code 1.141.0 と stable のそれぞれで、123 テスト pass（`テスト結果/20261229173925_7b6ed140_結合テスト.log`）。

1 回目の実行では 9 テストが失敗し、次のとおり対応した。どちらも実装の不具合ではない。

| 失敗 | 原因 | 対応 |
| --- | --- | --- |
| `release.test.ts` の 2 件 | 拡張機能のバージョンを 0.4.6 に上げたが、期待値が 0.4.4 のままだった | 期待値を 0.4.6 に変更した（`7b6ed140`） |
| 差分ビューを扱う 7 件 | エージェントのセッションの環境変数 `GIT_CONFIG_*` が、拡張機能ホストに一部のみ渡り、テストの `git` が失敗した | 環境変数を外して再実行した。入口の修正は、スコープ外に記載した |
