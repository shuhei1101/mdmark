# `<mdmark-table>` で、`rows` の代入後に表の中のフォーカスを保つ

## 概要

アプリの利用者が、アプリが表の行のデータを指定し直した後も、操作していたセル・ボタン・行などからキーボードの操作を続けられるようにする。

## 背景

[#1106](https://github.com/shuhei1101/mdmark/issues/1106) の不具合の報告。
`mdmark-cell-edit` を受けて `rows` を代入し直す画面では、値を確定するたびにフォーカスが `document.body` へ落ち、利用者は Tab キーで表まで戻る必要がある。
[dev-docs の PR #536](https://github.com/shuhei1101/dev-docs/pull/536) のメタデータの画面で見つかった。
フォーカスを戻す処理は [#1074](https://github.com/shuhei1101/mdmark/pull/1074) で追加されたが、対象は `rowProcessing` が `app` の表に限られている。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 表のカスタム要素の計画書 |
