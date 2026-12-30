# モジュール構成の設計書を廃止し、設計書のスキーマを design-schemas/v17.0.0 へ変更する

## 概要

設計・実装・レビューの担当が、モジュール構成の設計書を作成・参照せずに、変更後の工程で開発できるようになる。

## 背景

[#1156](https://github.com/shuhei1101/mdmark/issues/1156) の要望。
実装ファイルと 1 対 1 のモジュール構成は、作成・レビュー・参照の無駄が大きいと利用者が指摘している。

[rule-inject#293](https://github.com/shuhei1101/rule-inject/issues/293) の試行で品質の低下は確認されず、利用者が全リポジトリへの展開を[承認した](https://github.com/shuhei1101/rule-inject/pull/300#discussion_r5093966264)。

機能単位の設計書も、利用者の判断（[knowledge#819](https://github.com/shuhei1101/knowledge/issues/819)）により廃止する。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | リポジトリ全体の設計書の移行と、公開リファレンスの生成の計画書 |
