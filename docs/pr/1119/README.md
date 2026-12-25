# 表のストーリーの結合テストで、列の幅の確定を待ってから位置と幅を測定する

## 概要

開発者が、結合テストの全件実行で `table.story.test.ts` の `test_totals` を間欠的に fail させずに通せる。

## 背景

[#1116](https://github.com/shuhei1101/mdmark/issues/1116) の要望。
[Sprint v0.17.3 の区切り（#1105）](https://github.com/shuhei1101/mdmark/issues/1105)の[全件実行](https://github.com/shuhei1101/mdmark/actions/runs/51780752812)で、本文行の右端の線が 0px と測定された。
区切りは、この修正のマージを待っている。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
