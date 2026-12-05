# 列を隠した表のメニューのボタンの axe の label-content-name-mismatch の違反を修正する

## 概要

列を隠した表で、表のメニューのボタンが axe の `label-content-name-mismatch`（WCAG 2.5.3 Label in Name）の違反にならず、読み上げる名前で隠した列の数が分かるようにする。

## 背景

[Issue #901](https://github.com/shuhei1101/mdmark/issues/901) の不具合。
`features.columns` の表で列を隠すと、表のメニューのボタン（`.mdmark-table-menu`）に隠した列の数のバッジ（`.mdmark-table-tool-badge`、例「3」）が出て、ボタンの `aria-label` は「表のメニュー（5 / 5 件・3 列を非表示）」になる。
[shuhei1101/aituber#430](https://github.com/shuhei1101/aituber/issues/430) の Storybook（`@storybook/addon-a11y` の `test: "error"`）で axe 4.14 の `label-content-name-mismatch` の違反になり、aituber 側はこのボタンだけをルールの検査から除外して回避している。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 表のメニューのボタンの読み上げ名とバッジの計画書 |
