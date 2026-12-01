# 表のカスタム要素をブロックにし、動画と画像を画面の高さに収める既定を持たせ、ドラッグの代わりのボタンとメニューを削除する

## 概要

アプリの画面に配置した `<mdmark-table>` で、狭い幅のときに `hideMaxWidth` の列が隠れるようにする。
読者が、縦の動画・縦長の画像を画面の高さに収まる大きさで見られるようにする。
読者が map の図・図と動画のリサイズハンドル・ライトボックス・表の列を、ドラッグの代わりのボタンとメニューが重ならない状態で操作できるようにする。

## 背景

[#859](https://github.com/shuhei1101/mdmark/issues/859) の束の要望で、次の 3 件をまとめる。

| Issue | 背景 |
| --- | --- |
| [#858](https://github.com/shuhei1101/mdmark/issues/858) | `mdmark-table { display: block; }` が `.mdmark { … }` の入れ子にあり、`.mdmark` の外に配置した `<mdmark-table>` はインラインの要素のまま幅 0 で測られ、列を隠す判定が毎回飛ばされる。[#847](https://github.com/shuhei1101/mdmark/pull/847) で入った不具合で、aituber の管理画面の表の置き換え（shuhei1101/aituber#336）で見つかった |
| [#855](https://github.com/shuhei1101/mdmark/issues/855) | `{width=…}` の無い動画は設定の `media.width`（既定 100%）の幅で出るため、縦の動画は画面より高く出て、読者がリサイズハンドルで毎回小さくしている |
| [#857](https://github.com/shuhei1101/mdmark/issues/857) | WCAG 2.2 の 2.5.7 に合わせて [#805](https://github.com/shuhei1101/mdmark/pull/805)・[#811](https://github.com/shuhei1101/mdmark/pull/811)・[#820](https://github.com/shuhei1101/mdmark/pull/820) などで追加したドラッグの代わりのボタンとメニューが、要素を押すたびに出て操作の邪魔になる。knowledge の規約『操作とアクセシビリティ』は、代わりのボタン・メニューを追加しない決まりに修正された（[17b891a](https://github.com/shuhei1101/knowledge/commit/17b891aba71485b6a397713a7e4d27baba926062)） |

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
