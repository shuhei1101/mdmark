# `gh run watch` が途中で停止しても、テスト実行方法の `run_runner` が実行の終了まで待機を再開してから結果を取得する

## 概要

開発者が `run_runner` でテストを実行すると、`gh run watch` が途中で停止しても、実行の終了後のログと正しい終了コードを取得できる状態にする。

## 背景

[#1010](https://github.com/shuhei1101/mdmark/issues/1010) の要望。
`gh run watch` は、GitHub API の一時的なエラーで実行の終了前に停止することがある。
`run_runner` は実行の終了を確認しないため、workflow が正常でも終了コード 1 で終わる。
テスト実行方法のスキーマの記載例と記載ルールは、[shuhei1101/knowledge#760](https://github.com/shuhei1101/knowledge/pull/760) で同じ修正が済んでいる。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | サブシステム「ライブラリ本体」の計画書 |
