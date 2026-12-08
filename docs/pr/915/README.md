# Mermaid の図のアイコンと分岐のノードを描き、目次の固定ボタンのずれを修正し、部品の状態を保つ仕組みを 1 つにまとめる

## 概要

文書の作成者が、map で描く Mermaid の図にデータベースなどのアイコンと、ほかのノードと見分けられる分岐のノードを描ける。
読者は、右側の目次をピン止めしても目次が同じ位置に留まり、変えた部品の状態が `documentKey` の指定どおりに全ての部品で保たれる。

## 背景

束の親 [#914](https://github.com/shuhei1101/mdmark/issues/914) の子 Issue の要望。

- [#911](https://github.com/shuhei1101/mdmark/issues/911): flowchart の `@{ icon }`・`@{ img }` と円柱のノードを四角で描いており、Mermaid のアイコンの表現をほとんど使用できない
- [#910](https://github.com/shuhei1101/mdmark/issues/910): flowchart の分岐（`{ }`）のノードを四角で描いており、ほかのノードと見分けられない。部品設計『mapの構成図』の `layout.nodes[].shape` は `rhombus` を形状で描くとしていて、実装と食い違う
- [#912](https://github.com/shuhei1101/mdmark/issues/912): 右側の目次の hover の出し方で、ピン止めの前と後で配置の基準（画面の右端と描く先の要素の右の列）が切り替わり、目次が左へずれる
- [#909](https://github.com/shuhei1101/mdmark/issues/909): 読者が変えた部品の状態を保つ入れ物が部品ごとに分かれ、map の図・図の高さ・動画の幅は `documentKey` を省いても保つ。[#904](https://github.com/shuhei1101/mdmark/issues/904) の点検（[PR #905](https://github.com/shuhei1101/mdmark/pull/905)）で見つかった

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
| [VSCode拡張機能](./VSCode拡張機能.mark.md) | VS Code 拡張機能の計画書 |
