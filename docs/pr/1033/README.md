# 管理用の YAML の description とエージェントフローの設計書の summary を規約に合わせ、単体テストで検査する

## 概要

開発者とエージェントが、管理用の YAML（`files.yaml`・`files.yml`）の `description` とスキルの `description` から、受け持つことと使用する場面を短い 1 文で把握できる状態にする。

## 背景

[#1032](https://github.com/shuhei1101/mdmark/issues/1032) の要望。
子の Issue は [#1031](https://github.com/shuhei1101/mdmark/issues/1031) と [#1030](https://github.com/shuhei1101/mdmark/issues/1030)。

[PR #1029](https://github.com/shuhei1101/mdmark/pull/1029) で `description` を 1 文に統一したが、120 字を超える行と Issue 番号を含む行が残り、knowledge の規約『タグと用語の登録』（`dev-tag-term-registration`）の `description-03` と異なる。
エージェントフローの設計書 2 件の `summary` は 2 文で、テンプレート `template-agent-flow` と異なる。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 管理用の YAML と単体テストの計画書 |
| [Claude Code プラグイン](./Claude%20Code%20プラグイン.mark.md) | エージェントフローの設計書とスキルの計画書 |
