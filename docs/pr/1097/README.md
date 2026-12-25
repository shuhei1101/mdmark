# `<mdmark-table>` で、`state.hidden` のみで隠した列を全て表示した後に描き直しても、テーブル設定を保つ

## 概要

保存した表の状態で隠した列を利用者が全て表示した後も、アプリの画面で列を再び隠せるようにする。

## 背景

[#1096](https://github.com/shuhei1101/mdmark/issues/1096) の不具合の報告。
列の定義に `hidden` が無く `features.columns` も無い表は、`state.hidden` で列を隠した場合にテーブル設定が付く。
利用者が全ての列を表示した後に `rows` などを代入し直すと、テーブル設定が消える。
列の定義に `hidden: true` を持つ表の列の表示は [#1094](https://github.com/shuhei1101/mdmark/issues/1094)（[PR #1095](https://github.com/shuhei1101/mdmark/pull/1095)）で修正済みで、この PR は残りの表を対象にする。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 表のカスタム要素の計画書 |
