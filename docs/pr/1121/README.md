# map の図とカスタム要素の不具合 4 件（線のラベルの重なり・グループの開閉の保持・グループへの所属・描き直しでのスクロール位置）を修正し、`mount` に改行と見出しの指定を追加する

## 概要

map の図を読む利用者が、線のラベルとグループの所属を正しく読み取れ、データや本文が更新された後も、開閉したグループと読んでいる位置から続きを読めるようにする。
あわせて、利用側のページが `mount` ごとに、1 つの改行を改行として描く指定と、見出しに `id` を付けず URL の `#` へ移動しない指定を使用できるようにする。

## 背景

[#1120](https://github.com/shuhei1101/mdmark/issues/1120) でまとめた、不具合 4 件の報告と、指定の追加の要望 1 件。

- [#1112](https://github.com/shuhei1101/mdmark/issues/1112): 線のラベルが隣のノードの文字に重なり、ノードの名前を読み取れない。クラス図の同じ事象は [#622](https://github.com/shuhei1101/mdmark/issues/622) で修正済み
- [#1113](https://github.com/shuhei1101/mdmark/issues/1113): `<mdmark-map>` のデータを代入し直すと、利用者が閉じたグループが開く。IF-797-5 の制約「描き直し」と実装が食い違う
- [#1114](https://github.com/shuhei1101/mdmark/issues/1114): 線の文で先に出たノードを後の `subgraph` に記載すると、mermaid 本体と異なり、グループの外に描かれる
- [#1115](https://github.com/shuhei1101/mdmark/issues/1115): WebKit で、画面より上にある図を描き直すと、読んでいる箇所がずれる
- [#1117](https://github.com/shuhei1101/mdmark/issues/1117): dev-docs のコメントのパネルが、多数のコメントを別々に `mount` する。[dev-docs の PR #543](https://github.com/shuhei1101/dev-docs/pull/543) の実装が、2 つの指定を含むリリースを待っている

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | map の図・カスタム要素・`mount` の計画書 |
