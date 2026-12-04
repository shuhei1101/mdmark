# 表の列の値ごとに並べ替えの順の番号を指定できるようにする（カスタム要素と Markdown の表）

## 概要

アプリの画面と文書の作成者が、`<mdmark-table>` の列の定義と表のマーカーの列の設定に列の値ごとの並べ替えの順の番号を指定でき、その列で並べ替えると番号の順に行が並ぶようにする。

## 背景

[#872](https://github.com/shuhei1101/mdmark/issues/872) の要望。
AI Monitor の計画の画面の表を `<mdmark-table>` に置き換える作業（[shuhei1101/ai-monitor#3907](https://github.com/shuhei1101/ai-monitor/pull/3907)）で、状態の列（未着手・停止中・進行中・完了）を作業の進み順で並べ替えたい。
今の並べ替えは `src/table/table.logic.ts` の `compareCells` で 2 つのセルの文字を数か辞書の順で比べるだけで、値ごとの順を指定できない。
利用者の決定（[r4788436982](https://github.com/shuhei1101/ai-monitor/pull/3907#discussion_r4788436982)）で、カスタム要素だけでなく Markdown の表でも同じ指定ができるようにする。
shuhei1101/ai-monitor#3907 は、この変更を含むバージョンがリリースされるまでマージしない。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
