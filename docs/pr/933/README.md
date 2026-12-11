# ガイドと設計書の点検・図の部品の記述を、廃止した er に合わせる

## 概要

ガイドと設計書の、図の部品と廃止した図の範囲の記述を実装に合わせ、`er` を図の部品から除いて廃止した図の範囲に入れる。

## 背景

[Issue #932](https://github.com/shuhei1101/mdmark/issues/932) の要望で、[PR #931](https://github.com/shuhei1101/mdmark/pull/931) のレビューで対象外の逸脱として報告された事象。
`er` を廃止した [#566](https://github.com/shuhei1101/mdmark/issues/566)（[PR #616](https://github.com/shuhei1101/mdmark/pull/616)）で、ガイド『CLI』『点検する』の修正が漏れた。
実装の `src/diagram/definition.ts` は、図の部品を `chart`・`param`、廃止した図の部品（`RETIRED_DIAGRAM_DIRECTIVES`）を `flow`・`sequence`・`er` にしている。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
