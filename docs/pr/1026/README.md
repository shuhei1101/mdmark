# src/files.yaml を YAML として読み取れるように修正し、管理用の YAML の構文を単体テストで検査する

## 概要

開発者とエージェントが、`src/` のファイルのメタデータと設計書への関連を、project-index で参照できる状態に戻す。

## 背景

[#1023](https://github.com/shuhei1101/mdmark/issues/1023) の不具合。
[#1016](https://github.com/shuhei1101/mdmark/pull/1016) が `src/files.yaml` に追加した 2 行の構文の誤りにより、project-index が `src/files.yaml` をファイルごと除外している。

同じ種類の誤りは、`plugin/files.yaml` の [#413](https://github.com/shuhei1101/mdmark/issues/413) に続いて 2 回目になる。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
