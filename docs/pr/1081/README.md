# 多数の表の大きさが同時に変わる際に、列の幅とはみ出しの再計測がレイアウトの計算を表の数に比例して増やさないようにする

## 概要

読者とアプリの利用者が、多数の表を並べた画面で、幅の変更と再表示の後に、画面の停止を待たずに操作できるようにする。

## 背景

[#1080](https://github.com/shuhei1101/mdmark/issues/1080) の不具合。
描いた後に全ての表の大きさが同時に変わると、レイアウトの計算の回数が表の数に比例して増える。
表 72 個の文書で幅を変えると、次の描画までに 391〜838 ミリ秒かかる。

[#1004](https://github.com/shuhei1101/mdmark/issues/1004)（[#1014](https://github.com/shuhei1101/mdmark/pull/1014)）は `mount` で描く際の計測、[#1056](https://github.com/shuhei1101/mdmark/issues/1056)（[#1058](https://github.com/shuhei1101/mdmark/pull/1058)）は `<mdmark-table>` の描画と見出し行の固定の計測をまとめた修正で、描いた後の列の幅とはみ出しの再計測は対象に含まない。
依存していた [#1077](https://github.com/shuhei1101/mdmark/issues/1077)（[#1079](https://github.com/shuhei1101/mdmark/pull/1079)）は develop へ入っている。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
