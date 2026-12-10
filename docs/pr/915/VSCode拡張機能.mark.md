# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| 実装 | [vscode/src/webview/features/preview/panel/document-view.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/document-view.ts) | プレビューの `mount` の呼び出し | `documentKey` を指定しない。今は map の図・図の高さ・動画の幅だけを保つ。#909 |
| 実装 | [vscode/src/export/html.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/export/html.ts) | 書き出した HTML の `mount` の呼び出し | `documentKey` を指定しない。#909 |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| プレビュー | 開いている Markdown のパスを `documentKey` に指定して `mount` し、map の図・図の高さ・動画の幅に加えて開閉・タブ・表の状態も再描画の後に保つ | - |
| 書き出した HTML | ライブラリ本体の書き出した 1 文書の HTML と同じ扱いにする | 要件の「今の保持を維持する」から決めた |
| 行の詳細・表のツリーと見本 | ライブラリ本体と同じ扱いにする（プレビューでも戻す） | 承認確認でユーザーが案 A を選んだ |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `e65d1f1..f7e8761` | - |
| 単一ユースケース設計 | `1283dd1..b34480e` | レビューの指摘の修正 |
| インターフェース定義設計 | `9dcc0c1..984ff39` | - |
| インターフェース定義設計 | `ae2f1e5..a4940c7` | レビューの指摘の修正 |
| インターフェース定義設計 | `6e07cb4..42264d4` | 承認確認の決定の反映 |
| モジュール構成設計 | `e85bf7e..380b2b4` | - |
| モジュール構成設計 | `e98c750..a1f8482` | レビューの指摘の修正 |
| モジュール構成設計 | `5364586..4c67b26` | レビューの指摘の修正 |
| モジュール構成設計 | `d345670b..f0300e44` | 書き出す HTML の `documentKey` を省略できるようにした |

## テスト結果

### 単体

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| 単体テスト（TL-5）の全件 | 全実行 | 変更 | ✅ | `tests/unit/vscode/` を含む全件をランナーで回した。回した commit は `aa723320`<br>`テスト結果/20261211023119_aa723320_単体テスト.log` |
| lint（TL-8） | 全実行 | 実行のみ | ✅ | `vscode/` の tsc を含む<br>`テスト結果/20261211023119_aa723320_lint.log` |

### 結合テストの実行範囲

[ライブラリ本体.mark.md](./ライブラリ本体.mark.md) の「結合テストの実行範囲」の表の `vscode/` の行（`vscode/tests/integration/export.test.ts`・`vscode/tests/integration/preview-rerender.test.ts`）

### 結合

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| `vscode/tests/integration/preview-rerender.test.ts` | `test_normal_when_switched_back` | 新規 | ✅ | 別の Markdown へ切り替えて戻ると、読者が変えた部品の状態で描く。map の設定のテストの準備のノードを四角にした<br>`テスト結果/20261211025532_efca6dec_結合テスト.log` |
| `vscode/tests/integration/release.test.ts` | 全実行 | 変更 | ✅ | 拡張機能のバージョンを 0.3.2 に合わせた |
| `vscode/tests/integration/export.test.ts` | 全実行 | 実行のみ | ✅ | VS Code 1.141.0 と stable の両方で、拡張機能の結合テストが 101 passing |
