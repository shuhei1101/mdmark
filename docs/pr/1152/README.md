# VS Code 拡張機能の結合テストを、Git の環境変数を持つ環境でも成功させる

## 概要

環境変数 `GIT_CONFIG_COUNT` などを持つ環境でも、VS Code 拡張機能の結合テストを、環境変数を除外せずに実行できるようにする。

## 背景

[#1150](https://github.com/shuhei1101/mdmark/issues/1150) の要望。
AI Monitor のエージェントのセッションは `GIT_CONFIG_COUNT`・`GIT_CONFIG_KEY_*`・`GIT_CONFIG_VALUE_*` を持ち、差分ビューを扱う 7 件が `missing config value` で失敗する。
Vitest のテストは [#342](https://github.com/shuhei1101/mdmark/pull/342) で追加した `clearGitLocalEnv` が起動時に除外するため、影響を受けない。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理・変更箇所の由来 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | 結合テストの起動処理の計画書 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 環境変数を除外する関数の設計書の計画書 |
