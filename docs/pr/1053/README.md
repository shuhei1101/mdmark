# lint の層で design_docs validate を実行し、設計書と実ファイルの不一致の再発を検知する

## 概要

mdmark の開発者とエージェントが、作業 PR ごとの lint で、設計書と実ファイルの不一致を検知できるようになる。

## 背景

[#1049](https://github.com/shuhei1101/mdmark/issues/1049) の要望。
[#1046](https://github.com/shuhei1101/mdmark/pull/1046) で設計書の検証（AI Monitor の `design_docs validate`）の違反を 0 件にしたが、自動で実行する仕組みが無い。
修正前は、フォルダ構成の設計書と実ファイルの不一致が 260 件あった。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理・終了の条件・変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 現状・変更方針・テスト結果 |
