# map の図の変えた高さを documentKey の状態に保ち、状態の保存先の設計書の記載を今の仕様に合わせる

## 概要

読者がリサイズハンドルで変えた map の図の高さを、利用側のページが `documentKey` を指定した場合に、描き直しと再読み込みの後も保つようにする。
あわせて、図の状態・図の高さ・動画の幅の保存先の設計書の記載を、今の仕様に合わせる。

## 背景

[#1089](https://github.com/shuhei1101/mdmark/issues/1089) の要望。
部品の状態の保存先を `documentKey` の状態に統一した [#909](https://github.com/shuhei1101/mdmark/issues/909)（[#915](https://github.com/shuhei1101/mdmark/pull/915)）で、次の 2 つが漏れた。

- 動画の幅などの保存先を記載した設計書が、統一する前の sessionStorage のキーのまま残った
- map の図の高さが、`documentKey` を指定しても保たれなくなった。[扱いの判断のレビュー](https://github.com/shuhei1101/mdmark/issues/1089#issuecomment-8051162206)で見つかり、同じ Issue の範囲に含めた

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
