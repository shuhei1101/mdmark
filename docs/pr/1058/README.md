# 1 画面に多数の mdmark-table を並べた際に、要素ごとの計測がスタイル計算とレイアウトを繰り返さないようにする

## 概要

アプリの利用者が、多数の `<mdmark-table>` を並べた画面を開く・行を入れ替える際に、画面の停止を待たずに操作できるようにする。

## 背景

[#1056](https://github.com/shuhei1101/mdmark/issues/1056) の不具合。
ai-monitor の設定画面（表 16 個・合計 141 行）を mdmark v0.16.0 で開くと、ブラウザの処理が 0.77 秒かかり、GitHub Actions のランナーで結合テストを並列実行すると 2.0〜4.6 秒止まる。
要素ごとに描画を予約し、自分の表 1 つのみを計測するため、スタイル計算とレイアウトの回数が要素の数に比例する。

[#1004](https://github.com/shuhei1101/mdmark/issues/1004)（[#1014](https://github.com/shuhei1101/mdmark/pull/1014)）は、`mount` で描く 1 つの文書の中で表をまたぐ計測をまとめた修正で、別々のカスタム要素は対象に含まない。
依存していた [#1041](https://github.com/shuhei1101/mdmark/issues/1041)（[#1050](https://github.com/shuhei1101/mdmark/pull/1050)）は develop へ入っている。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
