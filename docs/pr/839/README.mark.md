# 表・ビュー・map・コメントのカスタム要素を改善する（表の応答なしと列の幅の見積もり・表の行の単位の指定・状態と見た目の外からの指定・文書をまたいだコメントの一覧）

## 概要

アプリの画面が `<mdmark-table>`・`<mdmark-view>`・`<mdmark-map>` に状態と見た目を外から指定して受け取り、表の行ごとの指定と行のキーの入力を使用し、文書をまたいだコメントの一覧を部品のカスタム要素で描けるようになる。
表はどの幅で開いても応答し、入力欄を返却する列が列の幅に収まる。

## 背景

束の親 [#838](https://github.com/shuhei1101/mdmark/issues/838) の子 Issue を 1 つの作業 PR で実行する。

| Issue | 背景 | 待っている作業 |
| --- | --- | --- |
| [#835](https://github.com/shuhei1101/mdmark/issues/835) | v0.15.0 の `<mdmark-table>` が 900px 付近の幅でページを応答しなくさせ、列の幅の見積もりが `render` が返却する入力欄の中身を数えない | [shuhei1101/gui-support#204](https://github.com/shuhei1101/gui-support/issues/204) |
| [#833](https://github.com/shuhei1101/mdmark/issues/833) | `<mdmark-table>` の指定が列の単位だけで、行・セルの単位の指定と行のキーの入力を持たない | [shuhei1101/dev-docs#354](https://github.com/shuhei1101/dev-docs/pull/354) |
| [#834](https://github.com/shuhei1101/mdmark/issues/834) | `<mdmark-comments>` は要素の中の本文へコメントを付ける要素で、文書をまたいだ一覧を持たない | [shuhei1101/dev-docs#354](https://github.com/shuhei1101/dev-docs/pull/354) |
| [#836](https://github.com/shuhei1101/mdmark/issues/836) | 表・ビュー・map のカスタム要素に、状態のイベントとプロパティ・配列の値の列・カードの中身の差し替え・map の差分と Raw などの指定が無い | [shuhei1101/mindstella#742](https://github.com/shuhei1101/mindstella/pull/742)・[shuhei1101/claude-balancer#377](https://github.com/shuhei1101/claude-balancer/issues/377)（統合した #837 の依頼元） |

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
