# map のグループのボタンと見出しなどの折り返しの不具合 2 件を修正し、コメントと用語の説明を Markdown で描き、CLI の点検の設定と npm の配布物からの CLI の起動を追加する

## 概要

文書の読者が、線の通るグループでもボタンの全体を押せ、装飾やコメントを付けた見出しを文として読め、コメントと用語の説明を Markdown の表示で読めるようにする。
あわせて、利用側が、npm のパッケージを取得するのみで CLI の全てのコマンドを実行でき、map の `id:` のリンク先を `mdmark check` の警告にできるようにする。

## 背景

[#1126](https://github.com/shuhei1101/mdmark/issues/1126) でまとめた、不具合 2 件の報告と、改善・追加の要望 3 件。

- [#1125](https://github.com/shuhei1101/mdmark/issues/1125): 線の押せる範囲がグループの開閉ボタンと中へ入るボタンに重なり、押せる範囲が WCAG 2.2 の 24px を下回る。[#1121](https://github.com/shuhei1101/mdmark/pull/1121) のレビューで見つかった
- [#1122](https://github.com/shuhei1101/mdmark/issues/1122): 見出しの一部にコメントを付けると、マーカーが縦に潰れる。dev-docs の画面で見つかった
- [#1118](https://github.com/shuhei1101/mdmark/issues/1118): コメントと用語の説明が、Markdown の記号のまま表示される。dev-docs の側では変更できない
- [#1124](https://github.com/shuhei1101/mdmark/issues/1124): npm のパッケージが CLI の本体を含むが、依存の宣言が無く起動に失敗する。MindStella は依存を自身で固定して取得している
- [#1123](https://github.com/shuhei1101/mdmark/issues/1123): `resolveIdLink` を指定しない MindStella では、`id:` のリンク先がプレビューの警告になるが、`mdmark check` では検出できない

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 描画・CLI・npm の公開用のパッケージの計画書 |
