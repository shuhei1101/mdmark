# 表と図の表示の不具合 5 件を修正する（印刷に残る表のメニューのボタン・map のノードのラベルの改行・列を隠した表の結合したセル・階層の表の印刷・つまみで広げた表の列の幅）

## 概要

読者が mdmark の描いた文書を画面と印刷・PDF で参照したときに、表と map の図が、記載と操作のとおりに表示される。

## 背景

[#1022](https://github.com/shuhei1101/mdmark/issues/1022) がまとめる、表と図の表示の不具合 5 件の修正。
5 件とも変更箇所が `src/index.css`・`src/table/` と同じ設計書に集中するため、1 つの作業 PR で対応する。
印刷の規則と表の幅の処理を変更した [#1016](https://github.com/shuhei1101/mdmark/pull/1016) は、develop へマージ済み。

| Issue | 事象 |
| --- | --- |
| [#1017](https://github.com/shuhei1101/mdmark/issues/1017) | 印刷・PDF で、表のメニューのボタンが紙に残る |
| [#1018](https://github.com/shuhei1101/mdmark/issues/1018) | map の `flowchart` で、ノードのラベルの `<br>` が改行にならない |
| [#1019](https://github.com/shuhei1101/mdmark/issues/1019) | 列を隠した表で、`<<` で左と結合したセルが再び表示され、行のセルが 1 つ多くなる |
| [#1020](https://github.com/shuhei1101/mdmark/issues/1020) | 階層の表を絞り込んで印刷すると、一致せずに隠した行が紙に出る |
| [#1021](https://github.com/shuhei1101/mdmark/issues/1021) | つまみで列を広げた表で、画面の幅を変えて戻すと、ほかの列の幅が元に戻らない |

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 子 Issue ごとの終了の条件と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 表・map・印刷の CSS とテストの計画書 |
