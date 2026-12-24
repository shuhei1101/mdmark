# `<mdmark-table>` に、要素の高さに合わせて表の中で縦横にスクロールさせる指定を追加する

## 概要

アプリの利用者が、行と列の両方がはみ出す `<mdmark-table>` を、最後の行までスクロールせずに横へスクロールできるようにする。

## 背景

[#1087](https://github.com/shuhei1101/mdmark/issues/1087) の要望。
高さを固定した枠に、行と列の両方が枠を超える `<mdmark-table>` を配置すると、横スクロールバーが最終行の下に出て、枠の外になる。

依頼元は [ai-monitor #4185](https://github.com/shuhei1101/ai-monitor/issues/4185) で、計画画面では mdmark の内部のクラスを上書きする CSS で補っている（[ai-monitor #4199](https://github.com/shuhei1101/ai-monitor/pull/4199)）。
先例は `<mdmark-view>` の `fill`（[#993](https://github.com/shuhei1101/mdmark/issues/993)・[#1008](https://github.com/shuhei1101/mdmark/pull/1008)）と、`<mdmark-map>` の `options.fill`（[#876](https://github.com/shuhei1101/mdmark/issues/876)）。
指定しない場合に縦をページのスクロールで参照する動作は、[#119](https://github.com/shuhei1101/mdmark/issues/119) で決定した。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
