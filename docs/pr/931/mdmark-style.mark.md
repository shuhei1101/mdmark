# mdmark-style

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [ClaudeCodeプラグイン / mdmark-style / blocks.ts](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-353.ts.yaml?rev=develop) | 返答のマーカーをブロックの属性にする処理 | 定義との突き合わせの対象 |
| 実装 | [src/mdmark-style/blocks.ts](https://github.com/shuhei1101/mdmark/blob/078521ad34f4e92031493860b198a76d536141a5/src/mdmark-style/blocks.ts) | マーカーごとの処理の表（`MARKER_HANDLERS`）と `STACK_MARKERS` | 定義と突き合わせる |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| マーカーごとの処理の表 | `MARKER_HANDLERS`・`STACK_MARKERS` が持つマーカーの名前が定義のマーカーにあることを、単体テストで実行時の値を比べて確認する | 処理の表は mdmark-style が描くマーカーだけを持つため、定義の全てのマーカーを持つことは求めない |
| 既存機能への影響 | 返答の描き方は変えない | - |

## テスト結果

### 単体

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| `tests/unit/src/syntax-definitions.test.ts` | `test_syntax_mark_features_match_style_handlers` | 追加 | ✅ | `MARKER_HANDLERS`・`STACK_MARKERS` のマーカーの名前が定義のマーカーにあることを確認する。全件の結果は計画書『ライブラリ本体』の `## テスト結果` |

`src/mdmark-style/` は変えていないため、結合テストは実行しない
