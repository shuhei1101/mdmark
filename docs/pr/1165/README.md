# フローチャートを既定で Mermaid のライブラリで描いて図ごとに mdmark の描画へ切り替えられるようにし、map の往復の線が多い図の配置と線の経路を見やすくする

## 概要

読者が、フローチャートを既定では Mermaid の描画で読み、図ごとに mdmark の描画へ切り替えられるようになる。
mdmark の描画でも、往復の線が多い図を、記載した順と線の向きに沿った配置で読めるようになる。

## 背景

[#1164](https://github.com/shuhei1101/mdmark/issues/1164) がまとめる、フローチャートの描画の改善 2 件。

<!-- table: {"kind": "data"} -->

| Issue | 現状 |
| --- | --- |
| [#1163](https://github.com/shuhei1101/mdmark/issues/1163) | map の `flowchart` で、始めに記載した始点のノードが右端に配置され、線がグループの上下を迂回して交差し、往復の線が離れた 2 本になる |
| [#1162](https://github.com/shuhei1101/mdmark/issues/1162) | `flowchart` は常に map で描かれ、利用者は Mermaid のライブラリの描画を選択できない |

<!-- /table -->

[#738](https://github.com/shuhei1101/mdmark/issues/738) で、Mermaid のコードブロックを描く経路を map に統一した。
この PR は、`flowchart` についてその方針を変更する。利用者が、話し合いの検討事項 D-3 で決めた。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 子 Issue ごとの終了の条件・未確定の論点・変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 描画の振り分け・切り替え・配置と経路・CLI の書き出しの計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | プレビューと HTML の書き出しの計画書 |
