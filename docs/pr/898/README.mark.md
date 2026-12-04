# mdmark-style のマーカーの JSON の記載・結合テストの部分実行の範囲・コメントの選択のボタンの追加・表の中の行内のコードの折り返し・狭い幅のコメントの余白の列

## 概要

束の親 [Issue #897](https://github.com/shuhei1101/mdmark/issues/897) の子 5 件を 1 つの作業 PR で行う。
mdmark-style がライブラリ本体と同じ JSON の記載でマーカーを案内・読み取り、作業 PR の結合テストの部分実行で VS Code 拡張機能の結合テストを実行でき、利用側がコメントの選択のボタンを追加でき、表の中の長い行内のコードが折り返し、狭い幅でコメントの余白の列が本文の列を削らなくなる。

## 背景

| Issue | 背景 |
| --- | --- |
| [#896](https://github.com/shuhei1101/mdmark/issues/896) | [#831](https://github.com/shuhei1101/mdmark/pull/831) 以降、ライブラリ本体は今の書き方のマーカーの引数を適用せず記載の警告を出す。mdmark-style のヒントの文・ガイドは `code`・`details`・`section` を今の書き方で案内し、パーサーも今の書き方で読む |
| [#895](https://github.com/shuhei1101/mdmark/issues/895) | `.github/workflows/test.yml` の結合テストの層で `paths` を指定すると、VS Code 拡張機能の結合テストの step が skipped になる。#831 の作業 PR では検出できず、develop の全件実行で 5 件が fail した（[#893](https://github.com/shuhei1101/mdmark/issues/893)） |
| [#888](https://github.com/shuhei1101/mdmark/issues/888) | mindstella（[shuhei1101/mindstella#795](https://github.com/shuhei1101/mindstella/pull/795)）は、Markdown の本文と項目の値を `<mdmark-comments>` のボタンで受けるため、選んだ文字列で検索するボタンを並べられない |
| [#889](https://github.com/shuhei1101/mdmark/issues/889) | 表のセルの中の行内のコードは、表の中の `code` の `white-space: nowrap` で折り返さず、設定ファイルや DB 定義の長い値で列が際限なく広がる |
| [#892](https://github.com/shuhei1101/mdmark/issues/892) | コメントを付けた文書は余白の列の幅と間隔を画面の幅によらず取り、390px の幅で本文の列と表の横スクロールの範囲が 50px 削られる（[shuhei1101/dev-docs#376](https://github.com/shuhei1101/dev-docs/issues/376)） |

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と子 Issue ごとの終了の条件 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | #888・#889・#892 の計画書 |
| [mdmark-style](./mdmark-style.mark.md) | #896 の計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | #895 の計画書 |
