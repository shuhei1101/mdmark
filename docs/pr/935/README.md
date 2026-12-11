# 部品設計『図の枠』と tests/files.yaml などから、廃止した flow・sequence を図の種類とする記述を除く

## 概要

部品設計『図の枠』・tests/files.yaml・ガイド・ER 図の、廃止した `flow`・`sequence` を今も描ける図の種類として扱う記述を実装に合わせる。

## 背景

[Issue #934](https://github.com/shuhei1101/mdmark/issues/934) の要望で、[PR #933](https://github.com/shuhei1101/mdmark/pull/933) のレビューで対象外の逸脱として報告された事象。
`flow`・`sequence` を廃止した [PR #534](https://github.com/shuhei1101/mdmark/pull/534)（[6f177600](https://github.com/shuhei1101/mdmark/commit/6f177600)）で、これらの記述の修正が漏れた。
実装の `src/diagram/diagram.part.ts` の `DiagramFrame.kind` は `chart`・`mermaid`・`map` で、`src/diagram/definition.ts` の図の部品は `chart`・`param`、廃止した図の部品は `flow`・`sequence`・`er`。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
