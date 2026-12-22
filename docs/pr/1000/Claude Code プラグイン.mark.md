# Claude Code プラグイン

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [SC-472-15](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-15.yaml?rev=develop) | ガイドを参照する | ガイドのページのパスを記載している |
| ドキュメント | [DATA-472-8](https://docs.shuhdev.com/mdmark/docs/data/DATA-472-8.yaml?rev=develop)・[ER-472-4](https://docs.shuhdev.com/mdmark/docs/er/ER-472-4.yaml?rev=develop) | ガイドの索引の行 | 例のパスが `記法.mark.md` を指す |
| ドキュメント | [MCP](https://docs.shuhdev.com/mdmark/docs/guide/MCP.mark.md?rev=develop) | 手で記載した MCP ツールの一覧 | 設計書から生成したページに置き換える |
| 実装 | [plugin/guide-index.yaml](https://github.com/shuhei1101/mdmark/blob/develop/plugin/guide-index.yaml) | ガイドの索引 | `page` が移動するページを指す |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| ガイドの索引 | `page` を移動後のパスに変える | 指すページが無い場合は、配布物のビルドの検査で失敗する |
| シナリオと設計書の例 | パスを移動後に合わせる | - |
| MCP のページ | 説明・条件を設計書と突き合わせ、無い内容を移した後に、設計書から生成したページに置き換える | 引数・戻り値・エラーの名前は、PR #982 で設計書にあることを確認済み |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `ae81a958..8ab4c817` | SC-472-15・SC-472-85 のガイドのパス |
| データ設計 | `1953bb26..051b471b` | CFG-472-1・DATA-472-8 |
| インターフェース定義設計 | `051b471b..c3cc2259` | IF-472-4 |

## テスト結果

### 単体

なし

### 結合

なし
