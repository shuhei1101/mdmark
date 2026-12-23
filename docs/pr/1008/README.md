# VS Code 拡張機能のオフラインの書き出し・設定の点検の漏れ・単体テストの間欠的な fail・SVG の data: URL の画像を修正し、ビューのボードを要素の高さに収める指定を追加する

## 概要

文書の作成者が、一度書き出したリリースバージョンをオフラインでも書き出せ、設定の図の色と流れる点の誤りを点検で見つけられ、SVG の画像を書き出した HTML で表示できる。
アプリの画面は、ビューのボードを要素の高さに収めて中でスクロールさせられ、開発者は、端末の負荷が高いときも単体テストの全件実行を安定して通せる。

## 背景

[#1007](https://github.com/shuhei1101/mdmark/issues/1007) の要望で、[#994](https://github.com/shuhei1101/mdmark/issues/994)・[#1001](https://github.com/shuhei1101/mdmark/issues/1001)・[#1002](https://github.com/shuhei1101/mdmark/issues/1002)・[#1003](https://github.com/shuhei1101/mdmark/issues/1003)・[#993](https://github.com/shuhei1101/mdmark/issues/993) をまとめて対応する。

- [#994](https://github.com/shuhei1101/mdmark/issues/994): [PR #969](https://github.com/shuhei1101/mdmark/pull/969) でバージョンの形式が変わった後、書き出しの保存済みの配布物が使用されなくなった
- [#1001](https://github.com/shuhei1101/mdmark/issues/1001): [PR #1000](https://github.com/shuhei1101/mdmark/pull/1000) のレビューで、点検が検査しない値が見つかった
- [#1002](https://github.com/shuhei1101/mdmark/issues/1002): [PR #999](https://github.com/shuhei1101/mdmark/pull/999) の負荷をかけた全件実行で、別の原因の fail が見つかった
- [#1003](https://github.com/shuhei1101/mdmark/issues/1003): [mindstella#962](https://github.com/shuhei1101/mindstella/issues/962) の原因で、mindstella がこの修正を含む配布物を待っている
- [#993](https://github.com/shuhei1101/mdmark/issues/993): [mindstella#951](https://github.com/shuhei1101/mindstella/pull/951) のレビューの提案で、mindstella は中の class 名に依存する CSS で補っている

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 設定の点検・SVG の画像・ビューの指定・単体テストの計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | 書き出しの配布物の保存の計画書 |
