# コメントを、コード・複数のブロック・コメント済みの文字にも付けられるようにし、`<mdmark-comments>` に id を指定してマーカーへ移る操作を追加する

## 概要

文書の読者が、コード・複数のブロック・コメント済みの文字を選択してコメントを付けられ、アプリの画面が、コメントの `id` を指定して本文のマーカーへ移れるようにする。

## 背景

[#1139](https://github.com/shuhei1101/mdmark/issues/1139) の要望。AI Monitor の資料画面のコメント機能を `<mdmark-comments>` と `<mdmark-comment-list>` に置き換える作業（[ai-monitor#4244](https://github.com/shuhei1101/ai-monitor/pull/4244)）で、現在の画面でできる操作の一部が、v0.17.2 の部品ではできないと分かった。

- 選択の制限: [#55](https://github.com/shuhei1101/mdmark/pull/55) でコメントの部品を追加したときから、コードの中・複数のブロック・マーカーの中の選択を対象外にしている
- マーカーへの移動: [#280](https://github.com/shuhei1101/mdmark/pull/280) で `mount` に `focusComment(id)` を追加したが、`<mdmark-comments>` には公開していない

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
