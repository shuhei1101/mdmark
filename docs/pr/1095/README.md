# `<mdmark-table>` で、`state.hidden` と描き直す前の列の表示を、列の定義の `hidden: true` より優先する

## 概要

アプリの画面が、列の定義で最初から隠した列を、保存した表の状態で表示した状態に戻せるようにする。
利用者が表示した列は、アプリが行のデータや列の定義を指定し直しても表示したままにする。

## 背景

[#1094](https://github.com/shuhei1101/mdmark/issues/1094) の不具合の報告。
`columns` で `hidden: true` を指定した列は、`state` の `hidden` から除いても隠れたままになり、利用者がテーブル設定で表示した列を次回に復元できない。
[aituber の PR #769](https://github.com/shuhei1101/aituber/pull/769) の結合テストで見つかった。
同じ型の不具合は、ピン止めの列では [#883](https://github.com/shuhei1101/mdmark/issues/883) で修正済み。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 表のカスタム要素の計画書 |
