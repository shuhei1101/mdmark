# `<mdmark-map>` に、要素の高さいっぱいに図の枠を広げ、図の全体を幅と高さの両方で収める倍率で描くオプション fill を追加する

## 概要

アプリの画面が、`<mdmark-map>` を窓の高さいっぱいに配置したとき、図の全体を要素の幅と高さの両方に収めた倍率で描けるようにする。

## 背景

[#876](https://github.com/shuhei1101/mdmark/issues/876) の要望。
mindstella のプレビューは、図の拡大のモーダルの図を `<mdmark-map>` へ置き換えている（[shuhei1101/mindstella#742](https://github.com/shuhei1101/mindstella/pull/742)）。
今の `<mdmark-map>` は文書の中の図と同じく、表示する枠の高さを幅で全体が収まる倍率の図の高さと `--mdmark-diagram-max-height` の小さいほうにし、全体が収まる倍率を幅だけで決める。
そのため要素を窓の高さいっぱいに配置しても下に空きが残り、縦長の図は縦にスクロールしないと全体を表示できない。
置き換えで機能が失われるときは mdmark にオプションを追加する（利用者の決定: [discussion_r4757339789](https://github.com/shuhei1101/mindstella/pull/742#discussion_r4757339789)・[discussion_r4757455839](https://github.com/shuhei1101/mindstella/pull/742#discussion_r4757455839)）。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
