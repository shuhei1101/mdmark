# mdmark-style の結合テストが claude plugin validate と claude plugin test で fail する不具合を修正する

## 概要

mod のプラグイン mdmark-style の結合テスト（`npm run test:mdmark-style`）が、`claude plugin validate` と `claude plugin test` で全件 pass する状態に戻す。

## 背景

[Issue #948](https://github.com/shuhei1101/mdmark/issues/948) の不具合。
[#938](https://github.com/shuhei1101/mdmark/pull/938)（af115b2d）の ESLint の `func-style` の修正で `register` とフックがアロー関数になり、`claude plugin validate` が `register` を最上位の関数として認めなくなった。
同じ commit と [#947](https://github.com/shuhei1101/mdmark/pull/947) で、結合テストがプラグインのフォルダの外（`tests/checked.ts`・`tests/unchecked.ts`・`tests/value-at.ts`）を import するようになり、一時フォルダへ並べたテストを `claude plugin test` が読み込めない。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [mdmark-style](./mdmark-style.mark.md) | mdmark-style の計画書 |
