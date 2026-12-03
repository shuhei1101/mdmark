# コメントのカスタム要素・mountComments に、空白と指定した文字を除外してから箇所を比べるオプション matchIgnore を追加する

## 概要

アプリの画面が、空白と記号を除外した前後の文字で保存したコメントにも、`<mdmark-comments>`・`mountComments` で正しい箇所のマーカーを付けられるようにする。

## 背景

[#871](https://github.com/shuhei1101/mdmark/issues/871) の要望。
mindstella のプレビューは選んだ箇所へのコメントを `<mdmark-comments>` で描こうとしている（[shuhei1101/mindstella#742](https://github.com/shuhei1101/mindstella/pull/742)）。
mindstella は前のバージョンのコメントの箇所を Markdown のソースから移し替えるため、`prefix`・`suffix` は記号と空白を除外した文字になる。
mdmark は描いた本文の文字で `prefix + quote + suffix` を完全一致で探すため、移し替えた箇所は前後の文字で一致せず、同じ文が複数ある箇所は見つからないコメントになる（[レビューの指摘](https://github.com/shuhei1101/mindstella/pull/742#discussion_r4786546104)）。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
