# テストの直前のコメントの末尾に正常系・異常系の記載を追加し、ESLint で検査する

## 概要

全てのテストの直前のコメントから正常系か異常系かを読み取れるようにし、記載の無いテストの追加を `npm run check` で検出する。

## 背景

[Issue #1177](https://github.com/shuhei1101/mdmark/issues/1177) の要望。
knowledge の規約『テスト戦略』（`testing-core-strategy`）の `test-function-format-02` は、テストの直前のコメントの末尾に（正常系）/（異常系）を付けることを必須にしている。
[knowledge#838](https://github.com/shuhei1101/knowledge/pull/838) で必須のまま維持すると決定したが、`develop` には記載の無いテストが 1,055 件あり、検査も無い。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理とコメントの書式 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ESLint の規則の追加と、ライブラリのテストのコメントの計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | 拡張機能のテストのコメントの計画書 |
| [mdmark-style](./mdmark-style.mark.md) | mod のテストのコメントの計画書 |
