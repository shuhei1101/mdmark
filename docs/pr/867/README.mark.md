# コメントの一覧のカスタム要素で、コメントごとの場所と引用を切る行数を指定できるようにする

## 概要

アプリの画面が、`<mdmark-comment-list>` でコメントごとに文書と見出しの場所を出し、長い引用を指定した行数で切って出せるようにする。

## 背景

[#862](https://github.com/shuhei1101/mdmark/issues/862) の要望。
dev-docs の文書の画面のコメントのパネルを `<mdmark-comment-list>` に置き換えるとき（[shuhei1101/dev-docs#354](https://github.com/shuhei1101/dev-docs/pull/354)）、今のパネルが持つコメントごとの場所（`{文書の名前} › {見出し} › {見出し}`）の表示と、長い引用を 2 行で切る表示を保てない（[確認事項](https://github.com/shuhei1101/dev-docs/pull/354#discussion_r4756937513)）。
`<mdmark-comment-list>` は文書ごとのまとまりの見出しに `docTitle` を出すだけで、引用は全文で出す。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
