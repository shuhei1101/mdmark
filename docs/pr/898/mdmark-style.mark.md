# mdmark-style

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-353.ts.yaml](https://github.com/shuhei1101/mdmark/blob/69f2f882/docs/module/MOD-472-353.ts.yaml) | `blocks.ts` | `code`・`details`・`section` を今の書き方で読む |
| ドキュメント | [docs/module/MOD-472-358.ts.yaml](https://github.com/shuhei1101/mdmark/blob/69f2f882/docs/module/MOD-472-358.ts.yaml) | `marker-guide.ts` | ヒントの文が今の書き方を案内する |
| ドキュメント | [docs/interface/IF-472-45.tsx.yaml](https://github.com/shuhei1101/mdmark/blob/69f2f882/docs/interface/IF-472-45.tsx.yaml) | 返答を共通スタイルで描く | マーカーの読み取り |
| ドキュメント | [docs/interface/IF-472-47.ts.yaml](https://github.com/shuhei1101/mdmark/blob/69f2f882/docs/interface/IF-472-47.ts.yaml) | マーカーの記載方法を注入する | 案内の文 |
| 実装 | [src/mdmark-style/blocks.ts](https://github.com/shuhei1101/mdmark/blob/69f2f882/src/mdmark-style/blocks.ts) | パーサー | - |
| 実装 | [src/mdmark-style/marker-guide.ts](https://github.com/shuhei1101/mdmark/blob/69f2f882/src/mdmark-style/marker-guide.ts) | ヒントの文 | - |
| 実装 | [mdmark-style/hooks/mod/mod.js](https://github.com/shuhei1101/mdmark/blob/69f2f882/mdmark-style/hooks/mod/mod.js) | 配布物 | `src/mdmark-style/` から作り直す |
| テスト | [tests/integration/ClaudeCodeプラグイン/mdmark-style/](https://github.com/shuhei1101/mdmark/blob/69f2f882/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/mdmark-style/) | `render-reply.test.tsx`・`screen.test.tsx` | 今の書き方のマーカーを持つ |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| パーサー | `code` は `{"title", "lines", "highlight"}`、`details` は `{"title"}`、`section` は `{"open"}` の JSON の記載だけを読み、ライブラリ本体と同じく今の書き方の引数は適用しない | `table`・`fig`・`row-detail` は変えない |
| ヒントの文とガイド | ガイド『記法』と同じ JSON の記載を案内する | - |
| テストと配布物 | 単体・結合テストのマーカーを JSON の記載にし、配布物を作り直す | - |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `69f2f882..f9f176f1` | - |
| 単一ユースケース設計 | `48e32251..c8434f04` | レビューの指摘の修正 |
| インターフェース定義設計 | `ec547c33..96f3f936` | - |
| インターフェース定義設計 | `0102a15e..4d28923a` | レビューの指摘の修正 |
| モジュール構成設計 | `0908d4a1..1f89bf98` | - |
| モジュール構成設計 | `f1839b4b..65bb3dc6` | レビューの指摘の修正 |

## テスト結果

### 単体

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| `tests/unit/src/mdmark-style/blocks.test.ts` | 全実行 | 変更 | ✅ |  |
| `tests/unit/src/mdmark-style/marker-guide.test.ts` | 全実行 | 変更 | ✅ |  |
| 単体テスト（フロント）の全件 | 全実行 | 実行のみ | ✅ | 350 ファイル・3,226 テスト pass（ランナーの実行 47349682696・commit `6bcf1609`）<br>`テスト結果/20261204230526_6bcf1609_単体テスト.log` |

結合テストの実行範囲は [ライブラリ本体](./ライブラリ本体.mark.md) の `### 結合テストの実行範囲` にまとめた。

ドキュメント修正の工程は、`docs/guide/` のガイドと用語集だけを変え、規約『V字モデル』の対応表で関係する単体・結合テストが無いため、テストを回していない。
