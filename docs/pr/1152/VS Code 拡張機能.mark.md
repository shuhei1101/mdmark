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

### 単体

なし。`vscode/tests/integration/run.ts` に対応する単体テストが無く、`tests/git-env.ts` は変更していない。

lint は違反なし（`テスト結果/20261229181638_4fd066b4_lint.log`、結合テストの後の再実行は `テスト結果/20261229183210_4fd066b4_lint.log`）。

### 結合テストの実行範囲

VS Code 拡張機能の結合テストは、1 つのコマンドが `vscode/tests/integration/` の全ファイルを実行する。変更した `run.ts` は、その全てのテストの起動を受け持つ。

<!-- table: {"kind": "data"} -->

| 変更したファイル | 結果 | 実行する結合テスト | 結合テストが無いエントリーポイント |
| --- | --- | --- | --- |
| `docs/library/LIB-472-27.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/module/MOD-472-253.ts.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/module/MOD-472-41.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/module/MOD-472-81.ts.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/1152/README.md` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/1152/VS Code 拡張機能.mark.md` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/1152/requirements.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/1152/tasks.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/1152/テスト結果/20261229181638_4fd066b4_lint.log` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/1152/テスト結果/20261229182313_4fd066b4_結合テスト.log` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/1152/テスト結果/20261229183210_4fd066b4_lint.log` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/1152/ライブラリ本体.mark.md` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/1152/要件.mark.md` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/files.yml` | R7（参照する結合テストが無い） | - | - |
| `vscode/tests/integration/run.ts` | R7（結合テストの起動処理。全ての VS Code 拡張機能の結合テストが使用する） | `vscode/tests/integration/` | - |

<!-- /table -->

GitHub Actions は 2027-01-01 まで利用制限中でジョブが開始されないため、実行場所を手元に変更し、`xvfb-run -a npm --prefix vscode run test:integration` で実行する。

### 結合

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [vscode/tests/integration/](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/) | 全実行 | 実行のみ | ✓ | VS Code 1.141.0 と stable のそれぞれで 123 テスト pass<br>`テスト結果/20261229182313_4fd066b4_結合テスト.log` |

`GIT_CONFIG_COUNT` と、空の値の `GIT_CONFIG_VALUE_0`・`GIT_CONFIG_VALUE_2` を持つ環境で、環境変数を除外せずに実行した。変数の名前と、値が空かどうかは、ログの先頭に記録した。
