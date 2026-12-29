# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-81.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-81.ts.yaml?rev=develop) | モジュール構成『run.ts』 | 更新対象 |
| ドキュメント | [docs/library/LIB-472-27.yaml](https://docs.shuhdev.com/mdmark/docs/library/LIB-472-27.yaml?rev=develop) | 外部ライブラリ『test-electron』 | 更新対象。`runTests` の環境変数の引き継ぎの動作確認を記録 |
| 実装 | [vscode/tests/integration/run.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/run.ts) | 代役の配信を起動し、`runTests` で VS Code を起動する | 更新対象。`process.env` の Git の環境変数を除外していない |
| 実装 | [vscode/tests/integration/helpers.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/helpers.ts) | 拡張機能ホストの中で `git` を実行する補助関数 | 変更なし。失敗が発生する箇所 |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 結合テストの起動 | `runIntegrationTests` の最初に `tests/git-env.ts` の `clearGitLocalEnv` を呼ぶ | `runTests` は `process.env` を VS Code に引き継ぐため、起動前の除外が拡張機能ホストと Git 拡張の `git` の両方に適用される |
| 残る変数 | `GIT_CONFIG_KEY_*`・`GIT_CONFIG_VALUE_*` は除外しない | `GIT_CONFIG_COUNT` が無ければ Git は参照しない |
| 回帰の確認 | 結合テストを、環境変数を除外せずに実行する | 起動処理の修正のため、テストケースは追加しない。実行の直前に、`GIT_CONFIG_*` の変数の名前と、値が空かどうかを結合テストのログに記録する（値は記録しない） |

## 設計書の確定コミット

| 工程 | 範囲 |
| --- | --- |
| モジュール構成設計 | `8db15edb..15708817` |

## テスト結果

なし
