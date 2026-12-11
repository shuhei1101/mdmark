# 用語のツールチップの単体テスト test_attach_term_tips_when_no_room_above が全件実行で不安定に fail するのを修正する

## 概要

開発者が、単体テストの全件実行で `test_attach_term_tips_when_no_room_above` を不安定に fail させずに通せる。

## 背景

[#929](https://github.com/shuhei1101/mdmark/issues/929) の要望。
作業 PR [#928](https://github.com/shuhei1101/mdmark/pull/928) の実装の工程の全件実行（`npm run test:unit`）で、`topTerm.blur()` の後の `vi.waitFor` の中で `is-open` が `true` のまま時間切れになった。
このファイルだけを実行すると pass する。
テストと `src/knowledge/term.interact.ts` を最後に変えた commit は [#730](https://github.com/shuhei1101/mdmark/pull/730) の [0be1d025](https://github.com/shuhei1101/mdmark/commit/0be1d025) で、その後の変更は無い。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
