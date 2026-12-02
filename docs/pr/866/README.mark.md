# カスタム要素への指定の追加と浮く部品・留まる部品が透ける不具合の修正（コメントの一覧・表・ビュー）

## 概要

アプリの画面が、`<mdmark-comment-list>`・`<mdmark-table>`・`<mdmark-view>` を今のアプリの一覧・表・ボードと同じ機能で使用できるようにする。
背景を透明にした利用側でも、読者がメニュー・ダイアログ・ツールチップ・ピン止めした列を、後ろの本文と重ならずに参照できるようにする。

## 背景

[#865](https://github.com/shuhei1101/mdmark/issues/865) の束の要望で、次の 4 件をまとめる。

| Issue | 背景 |
| --- | --- |
| [#864](https://github.com/shuhei1101/mdmark/issues/864) | mindstella の画面『レビュー中の書き込み』の一覧を `<mdmark-comment-list>` へ置き換えると、修正の入力欄のマイク・箇所の解除のボタン・長い本文の畳み・削除した行の「元に戻す」・返信の行頭が失われる（[shuhei1101/mindstella#742](https://github.com/shuhei1101/mindstella/pull/742)） |
| [#861](https://github.com/shuhei1101/mdmark/issues/861) | dev-docs のメタデータの表を `<mdmark-table>` へ置き換えると、押した位置への入力位置と、行の追加のキーの検査の文言を保てない（[shuhei1101/dev-docs#354](https://github.com/shuhei1101/dev-docs/pull/354)） |
| [#856](https://github.com/shuhei1101/mdmark/issues/856) | MindStella はガイド『テーマを上書きする』のとおり `--mdmark-color-bg` を透明にしているが、`--mdmark-color-bg` で塗る浮く部品が透ける。dev-docs ではピン止めした列の後ろへ回ったセルが透ける |
| [#863](https://github.com/shuhei1101/mdmark/issues/863) | mindstella のボードを `<mdmark-view>` へ置き換えると、状態の順の列の並び・0 件の列の文言・狭い幅の縦の並び・背景のドラッグ・切り替えと絞り込みを出さない指定が失われる（[shuhei1101/mindstella#742](https://github.com/shuhei1101/mindstella/pull/742)） |

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
