# 管理用の YAML の description を 1 文に統一し、単体テストで検査する

## 概要

開発者とエージェントが、管理用の YAML（`files.yaml`・`files.yml`）の `description` から、ファイルが受け持つことと参照する場合を 1 文で把握できる状態にする。

## 背景

[#1027](https://github.com/shuhei1101/mdmark/issues/1027) の要望。
`tests/files.yaml` などの `description` が 2 文以上で記載されており、knowledge の規約『文書のタグと description の記載』（`dev-doc-tag-description`）の `description-01` と異なる。

[#290](https://github.com/shuhei1101/mdmark/issues/290) は `description` を 1 文に統一する作業を含むが、該当の行は 2 文のまま残った。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
