# 表の 1 列を画面の幅に収め、変えた列の幅を保ち、表のカスタム要素が 1 ページ分の行のみを受け取れるようにする（移行スクリプトのパスの修正を含む）

## 概要

読者が、画面の幅を超える列を画面の幅に折り返された状態で読み、変えた列の幅を同じセッションの間保てるようにする。
アプリの画面が、並べ替え・絞り込み・ページ分けを済ませた 1 ページ分の行のみを `<mdmark-table>` に指定して描けるようにする。
あわせて、移動した移行スクリプトを指す設計書とテストの関連のパスを修正する。

## 背景

[#978](https://github.com/shuhei1101/mdmark/issues/978) は、次の 4 件をまとめた親 Issue。

<!-- table: {"kind": "data"} -->

| Issue | 必要になった理由 |
| --- | --- |
| [#972](https://github.com/shuhei1101/mdmark/issues/972) | スマホなどの狭い画面で、文章の列 1 つが画面の幅を超え、横に動かさないと文を読めない |
| [#974](https://github.com/shuhei1101/mdmark/issues/974) | 変えた列の幅が、ページを開き直すたびに既定の幅へ戻る |
| [#975](https://github.com/shuhei1101/mdmark/issues/975) | `<mdmark-table>` が全ての行を受け取って DOM に配置するため、行が増え続ける一覧では取得と描画が件数に比例して重くなる（起点は [shuhei1101/ai-monitor#4023](https://github.com/shuhei1101/ai-monitor/pull/4023)） |
| [#976](https://github.com/shuhei1101/mdmark/issues/976) | `migrations/next/` のスクリプトをバージョンのフォルダへ移した際に、テストの関連と設計書のパスが移動前のまま残った |

<!-- /table -->

表の列の幅の自動計算は [#505](https://github.com/shuhei1101/mdmark/pull/505)、文書のキーで状態を保つ仕組みは [#870](https://github.com/shuhei1101/mdmark/pull/870)、`<mdmark-table>` のページ分けは [#940](https://github.com/shuhei1101/mdmark/pull/940) で追加した。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
