# 表・コメントのカスタム要素の修正と追加 3 件（ピン止めのボタンと列の幅の往復による応答なし・行の追加の入力欄を出す列の指定・入力欄を出さずに選んだ箇所を送信するオプション）

## 概要

アプリの画面が、`<mdmark-table>` をどの幅でも応答する状態で描き、行の追加の入力行で入力欄を出す列を選べ、`<mdmark-comments>` で入力欄を出さずに選んだ箇所を受け取れるようになる。

## 背景

束の親 Issue [#853](https://github.com/shuhei1101/mdmark/issues/853) で、次の 3 件をまとめて対応する。

| Issue | 背景 |
| --- | --- |
| [#849](https://github.com/shuhei1101/mdmark/issues/849) | `<mdmark-table>` が、ピン止めのボタンの `hidden` の切り替えと列の幅の計算を往復し、表が横にはみ出すかどうかの境目の幅でページが応答しなくなる（[#835](https://github.com/shuhei1101/mdmark/issues/835) の修正後も再現）。[gui-support#204](https://github.com/shuhei1101/gui-support/issues/204) の表の置き換えが待っている |
| [#848](https://github.com/shuhei1101/mdmark/issues/848) | 行の追加の入力行が表示している全ての列に入力欄を出すため、操作の列を持つ dev-docs のメタデータの表（[dev-docs#354](https://github.com/shuhei1101/dev-docs/pull/354)）を置き換えられない |
| [#850](https://github.com/shuhei1101/mdmark/issues/850) | `<mdmark-comments>` は自分の入力欄で本文を受けるため、置き換えると mindstella のプレビュー（[mindstella#742](https://github.com/shuhei1101/mindstella/pull/742)）の入力欄が持つ音声入力・下書きの保存などが失われる |

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
