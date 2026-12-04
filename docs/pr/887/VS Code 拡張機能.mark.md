# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/screen/SCR-472-1.ts.yaml](https://github.com/shuhei1101/mdmark/blob/5ee7b675/docs/screen/SCR-472-1.ts.yaml) | VS Code のコマンドと通知 | #832。新規のスキーマの欄で記載し直す |
| ドキュメント | [docs/screen/SCR-472-2.ts.yaml](https://github.com/shuhei1101/mdmark/blob/5ee7b675/docs/screen/SCR-472-2.ts.yaml) | VS Code のプレビュー（Webview） | #832 |
| ドキュメント | [docs/component/CMP-472-29.ts.yaml](https://github.com/shuhei1101/mdmark/blob/5ee7b675/docs/component/CMP-472-29.ts.yaml)・[CMP-472-35](https://github.com/shuhei1101/mdmark/blob/5ee7b675/docs/component/CMP-472-35.ts.yaml)・[CMP-472-63](https://github.com/shuhei1101/mdmark/blob/5ee7b675/docs/component/CMP-472-63.ts.yaml) | プレビューの状態の表示・再生できない動画・音声の通知・設定ファイルを読み込めない帯 | #832 |
| 実装 | [vscode/src/](https://github.com/shuhei1101/mdmark/tree/5ee7b675/vscode/src) | 拡張機能のホストと Webview（React） | 記載し直しで見つけた漏れがあれば修正する |

<!-- /table -->

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 画面設計書（#832） | SCR-472-1・SCR-472-2 を新規のスキーマの必須の欄（画面の型・離脱の警告・保持する状態・要素ごとのアイコン・狭い幅・閉じ方とフォーカス など）で記載し直し、検査に合格させる | - |
| 部品設計書（#832） | CMP-472-29・CMP-472-35・CMP-472-63 を新規の欄（保持する状態・画面幅ごとの状態・アクセシビリティのオブジェクト）で記載し直す | - |
| 見つけた漏れの修正（#832） | 記載し直しで見つけた漏れ・誤り・より良い設計を、`vscode/src/` の実装とテストまで合わせる | 変更が無ければこの行は対象外にする |

<!-- /table -->

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 部品設計 | `57a2b1b7..d59b7b77` | - |
| 画面設計 | `d59b7b77..f9e4cee4` | - |

## テスト結果

### 単体

なし。この作業 PR は画面設計書・部品設計書の記載だけを変え、`vscode/` のコードを変えていないため、規約『V字モデル』の対応表で関係する単体テストが無い。

### 結合

なし。同じ理由で関係する結合テストが無い。
