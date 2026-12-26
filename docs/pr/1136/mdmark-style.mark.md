# mdmark-style

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/scenario/SC-472-97.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-97.yaml?rev=develop) | 単一ユースケース『ClaudeCodeの返答を共通スタイルで描く』 | 追従。ファイルツリーにする言語 |
| ドキュメント | [docs/interface/IF-472-45.tsx.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-45.tsx.yaml?rev=develop) | インターフェース定義『返答を共通スタイルで描く』 | 更新対象。描き換えるブロックの制約 |
| ドキュメント | [docs/screen/SCR-472-5.tsx.yaml](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-5.tsx.yaml?rev=develop) | 画面設計『ClaudeCodeの返答と発言』 | 更新対象。ファイルツリーの説明 |
| ドキュメント | [docs/module/MOD-472-353.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-353.ts.yaml?rev=develop) | モジュール構成『blocks.ts』 | 更新対象 |
| 実装 | [src/mdmark-style/blocks.ts](https://github.com/shuhei1101/mdmark/blob/develop/src/mdmark-style/blocks.ts) | 返答のブロックを分ける処理と、ファイルツリーにするかの判定 `isPlainTree` | 更新対象 |
| テスト | [tests/unit/src/mdmark-style/blocks.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/src/mdmark-style/blocks.test.ts) | `blocks.ts` の単体テスト | 更新対象 |

<!-- /table -->

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| ファイルツリーの判定 | ライブラリ本体の対象の言語の一覧を参照し、同じ判定にする | 言語は小文字にして比べる |
| `markdown` のコードブロック | 言語 `markdown` のコードブロックとして描く | Markdown として描く機能は追加しない |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `fa037525..5f971fd4` | - |
| インターフェース定義設計 | `5f971fd4..9932efaf` | - |
| 画面設計 | `9932efaf..e4b03ecc` | - |
| モジュール構成設計 | `e4b03ecc..54d92b32` | - |

## テスト結果

### 単体

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [tests/unit/src/mdmark-style/blocks.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/src/mdmark-style/blocks.test.ts) | 全実行 | 変更 | ✓ | `テスト結果/20261227032009_86588fb5_単体テスト.log` |

結合テストの実行範囲は、[ライブラリ本体の計画書](./ライブラリ本体.mark.md) の表にまとめて記載する。
