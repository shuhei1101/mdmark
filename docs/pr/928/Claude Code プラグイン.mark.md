# Claude Code プラグイン

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-9.yaml](https://github.com/shuhei1101/mdmark/blob/6b0f9796/docs/module/MOD-472-9.yaml) | セットアップ | 機能の一覧と既定を設定のスキーマから作る（#918） |
| 実装 | [plugin/bin/setup.js](https://github.com/shuhei1101/mdmark/blob/6b0f9796/plugin/bin/setup.js) | 機能の一覧と既定（`tabs` を含む） | ビルドで作る生成物 |
| 実装 | [plugin/guide-index.yaml](https://github.com/shuhei1101/mdmark/blob/6b0f9796/plugin/guide-index.yaml) | ガイドの索引 | 記法のガイドのページを追加したときだけ合わせる（#918） |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 機能の一覧と既定 | 設定のスキーマに新規の機能を追加した後、配布物のビルドで `plugin/bin/setup.js` を再作成する | 手で編集しない |
| ガイドの索引 | 記法のガイドを既存のページ（記法・本文を部品で組む）へ追加するなら変えない。ページを新規作成したときだけ行を追加する | - |
