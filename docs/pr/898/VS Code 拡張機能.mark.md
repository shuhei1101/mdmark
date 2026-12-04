# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/interface/IF-472-44.yaml](https://github.com/shuhei1101/mdmark/blob/69f2f882/docs/interface/IF-472-44.yaml) | テストの全件実行 | 入力 `paths` があると VS Code 拡張機能の結合テストの step が skipped |
| ドキュメント | [docs/test-procedure/TP-472-1.yaml](https://github.com/shuhei1101/mdmark/blob/69f2f882/docs/test-procedure/TP-472-1.yaml) | テスト実行方法 | 結合テストの層の部分実行 |
| 実装 | [.github/workflows/test.yml](https://github.com/shuhei1101/mdmark/blob/69f2f882/.github/workflows/test.yml) | 条件 `env.PATHS == ''` | - |
| 実装 | [vscode/package.json](https://github.com/shuhei1101/mdmark/blob/69f2f882/vscode/package.json) | `test:integration` | ファイルの絞り込みを持たない |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 部分実行の範囲 | 部分実行でも VS Code 拡張機能の結合テストを実行範囲に入れられるようにする | `paths` に `vscode/` で始まる要素を含めると VS Code 拡張機能の結合テストを回す（インターフェース定義『テストの全件実行』） |
| 全件実行 | `paths` を空にした全件実行は変えない | - |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `69f2f882..f9f176f1` | - |
| 単一ユースケース設計 | `48e32251..c8434f04` | レビューの指摘の修正 |
| インターフェース定義設計 | `ec547c33..96f3f936` | - |
| インターフェース定義設計 | `0102a15e..4d28923a` | レビューの指摘の修正 |

## テスト結果

#895 は `.github/workflows/test.yml` の条件だけを変え、規約『V字モデル』の対応表で関係する単体テストが無いため、単体テストを回していない。
workflow の条件は、[ライブラリ本体](./ライブラリ本体.mark.md) の `### 結合テストの実行範囲` の結合テストを `paths` に並べた起動で確認する。
