# mdmark init の拡張の雛形の draw を MdmarkExtensionModule の引数の構造に合わせ、雛形の型検査を結合テストで確認する

## 概要

`mdmark init` で雛形を配置した利用側が、拡張の例をそのまま配布物の型定義に対して `tsc --noEmit` で点検し、誤り 0 件で通せるようにする。

## 背景

[Issue #944](https://github.com/shuhei1101/mdmark/issues/944) の要望。
[af115b2d](https://github.com/shuhei1101/mdmark/commit/af115b2d)（[PR #938](https://github.com/shuhei1101/mdmark/pull/938)）で `MdmarkExtensionModule` の `draw` を `({ slot, value })` のオブジェクト 1 つを受ける構造に変えたが、雛形 `templates/extensions/example.ts`・`example.js` は `draw(slot, value)` の 2 引数のまま残っている。
雛形の `tsconfig.json` で `tsc --noEmit` を実行すると、TypeScript の雛形は `TS2322`、JavaScript の雛形は `TS7006` で失敗し、実行時も `slot` に引数のオブジェクトが入ってマーカーの場所に描かない。
インターフェース定義『雛形を配置する』（`IF-472-42`）の `test_normal_when_javascript` は型検査が通ることを期待しているが、結合テストは型検査を実行していないため検知できなかった。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 雛形の拡張の例・インターフェース定義・結合テストの計画書 |
