# VS Code 拡張機能が mount に指定する設定の型とキーを MdmarkConfig から導き、プレビューと書き出しで code・media の設定を有効にする

## 概要

文書を記載する人が `mdmark.config.yaml` に `code.wrap`・`media.width`・`media.max-height` を記載すると、VS Code 拡張機能のプレビューと書き出した HTML でもその値が有効になる。
ライブラリ本体へ設定のキーを追加したときに、拡張機能が `mount` に指定するキーと型が手で合わせずに追従する。

## 背景

[VS Code 拡張機能が mount に指定する設定のキーをライブラリ本体の設定の型から導き、プレビューと書き出しで code・media の設定を有効にする](https://github.com/shuhei1101/mdmark/issues/907) の要望。
[拡張しにくい構造・設計書と実装のずれ・規約の違反を点検し、改善の Issue を起票する](https://github.com/shuhei1101/mdmark/issues/904)（[PR #905](https://github.com/shuhei1101/mdmark/pull/905)）で見つかった。
拡張機能は `mount` に指定するキーを `vscode/src/config.ts` の `PREVIEW_MAP_KEYS` に手で並べ、値を `Record<string, unknown>` で扱っているため、ライブラリ本体に後から追加した `code`・`media` がプレビューと書き出しで有効にならない。
同じ型の取りこぼしは [PR #381](https://github.com/shuhei1101/mdmark/pull/381)（`labels`）と [PR #484](https://github.com/shuhei1101/mdmark/pull/484)（`tooltips`・`syntax.url`）でも修正している。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [VSCode拡張機能](./VSCode拡張機能.mark.md) | VS Code 拡張機能の計画書 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
