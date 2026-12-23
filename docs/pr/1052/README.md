# map の図の表示とコメントの入力欄の不具合 6 件と、設計書・管理用の YAML・誤字 4 件を修正する

## 概要

読者が、map の図の線・名前・件数・色を作成者の記載どおりに読み取れ、コメントの入力中の内容を確認なしに失わなくなる。
開発者が、設計書と管理用の YAML から、実装の状況とファイルを正しく検索できる。

## 背景

[#1051](https://github.com/shuhei1101/mdmark/issues/1051) がまとめる、map の図とコメントの不具合 6 件と、設計書・管理用の YAML の不備 4 件の修正。
作業 PR [#1050](https://github.com/shuhei1101/mdmark/pull/1050) が `src/map`・`src/shared` の計測の処理と `IF-472-35` を変更中のため、競合に注意する。

<!-- table: {"kind": "data"} -->

| Issue | 事象 |
| --- | --- |
| [#1009](https://github.com/shuhei1101/mdmark/issues/1009) | map で、矢じりの無い線（`---`）が矢印付きで表示される |
| [#1038](https://github.com/shuhei1101/mdmark/issues/1038) | map の図で、名前を囲む引用符が文字のまま表示される |
| [#1043](https://github.com/shuhei1101/mdmark/issues/1043) | map の図で、改行を持たない長い文字の表示が崩れる |
| [#1044](https://github.com/shuhei1101/mdmark/issues/1044) | map の ER 図で、`subgraph` のグループを閉じると「テーブル 0 件」と表示される |
| [#1045](https://github.com/shuhei1101/mdmark/issues/1045) | map のマインドマップで、色を指定した項目の面に色が付かない |
| [#1048](https://github.com/shuhei1101/mdmark/issues/1048) | コメントの入力欄の閉じ方が、規約『表示の安定』と異なる |
| [#1013](https://github.com/shuhei1101/mdmark/issues/1013) | 実装済みの設計書の行に `status: planned` が残っている |
| [#1028](https://github.com/shuhei1101/mdmark/issues/1028) | 単体テスト 2 件が、モジュール構成の `test_files` に記載されていない |
| [#1042](https://github.com/shuhei1101/mdmark/issues/1042) | 語の一括置き換えで入った誤字が、設計書・ガイド・Schema・コメントに残っている |
| [#1047](https://github.com/shuhei1101/mdmark/issues/1047) | 管理用の YAML に行の無いファイルがあり、追加漏れを検知できない |

<!-- /table -->

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 子 Issue ごとの終了の条件と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | map の図・コメント・設計書・管理用の YAML の計画書 |
