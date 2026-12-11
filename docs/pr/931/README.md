# 記法・機能の一覧と既定値を 1 か所の定義にまとめ、定義と実装のずれをテストで検知する

## 概要

記法・機能を 1 件追加するときに触る場所を、記法・機能の定義 1 か所と、その記法の実装だけにする。
定義と、実装・設計書・利用者向けの一覧のずれを、実行時の値で比べるテストで検知する。

## 背景

[Issue #906](https://github.com/shuhei1101/mdmark/issues/906) の要望で、[#904](https://github.com/shuhei1101/mdmark/issues/904) の点検で分かった事象。
記法・機能の名前と既定を、`DEFAULT_FEATURES`・設定の JSON Schema の `features`・`SYNTAX_MARKS`・`LEGACY_EXAMPLES`・`RESERVED_DIRECTIVES`・`MARK_SCHEMAS`・mdmark-style の処理の表・設計書・利用者向けの一覧に別々に持っている。
そのため、schema の `features` の欠け、既定の食い違い、`RESERVED_DIRECTIVES` と設計書 MOD-472-201 の要約の食い違い、描く処理の中での既定の直書きが起きている。
拡張に使用できないマーカーの名前は、起点 Issue の[確認事項](https://github.com/shuhei1101/mdmark/issues/906#issuecomment-7512280362)でユーザーが案 A（図の部品のマーカーは拡張で上書きできるままにし、ほかの記法のマーカーは予約にする）を選んだ。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
| [mdmark-style](./mdmark-style.mark.md) | mdmark-style の計画書 |
