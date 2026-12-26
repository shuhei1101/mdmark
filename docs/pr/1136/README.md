# `<mdmark-view>` のボードに列の末尾の要素と件数の指定を追加し、印刷の媒体で測定した表の幅と `markdown` のコードブロックのファイルツリー化の不具合 2 件を修正する

## 概要

アプリの開発者が、ビューのボードの列の末尾に自分の要素を配置し、列の見出しに全体の件数を表示できるようにする。
文書の読者が、`markdown` のコードブロックを Markdown として読み、PDF にした表を右端まで読めるようにする。

## 背景

[#1135](https://github.com/shuhei1101/mdmark/issues/1135) でまとめた 3 件。

- [#1133](https://github.com/shuhei1101/mdmark/issues/1133): mindstella のプレビューは、項目の多い列をページに分け、列の下端にページの番号を表示する。今の `<mdmark-view>` には、列へ要素を配置する指定が無い。[mindstella の作業 PR](https://github.com/shuhei1101/mindstella/pull/1076) が、この機能の公開を待っている
- [#1132](https://github.com/shuhei1101/mdmark/issues/1132): [#747](https://github.com/shuhei1101/mdmark/pull/747) で、罫線の行を持つコードブロックを、言語によらずファイルツリーにした。言語 `markdown` のブロックに `tree` の見本を記載すると、ブロック全体がファイルツリーになる
- [#1134](https://github.com/shuhei1101/mdmark/issues/1134): [#1016](https://github.com/shuhei1101/mdmark/pull/1016) で、印刷の前に表の必要な幅を測定する処理を追加した。印刷の媒体に切り替えた後に測定すると、実際より小さい値になる

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
| [mdmark-style](./mdmark-style.mark.md) | mdmark-style の計画書 |
