# 結合テストが、部品のモジュールの初回の読み込みを含む待ちで時間切れにならないようにする

## 概要

開発者が、結合テストの全件実行で `mdmark-map.browser.test.ts` の `test_normal` を時間切れで fail させずに通せる。

## 背景

[#984](https://github.com/shuhei1101/mdmark/issues/984) の要望。
develop の[全件実行](https://github.com/shuhei1101/mdmark/actions/runs/50976407256)で、図の表示を待つ `settled` が時間切れになった。
[Sprint v0.16.0 の区切り（#981）](https://github.com/shuhei1101/mdmark/issues/981)がこの修正を待っている。公開の期限は 2026-12-24 12:33 JST。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
