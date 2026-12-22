# 設計書の行に対応していない結合テストのテスト関数を、設計書の行に対応させる

## 概要

開発者が、結合テストのテスト関数から、確認内容を定めた設計書の行をたどれる。

## 背景

[#986](https://github.com/shuhei1101/mdmark/issues/986) の要望。
[PR #985](https://github.com/shuhei1101/mdmark/pull/985) のレビューで、`mount.browser.test.ts` の 3 つのテスト関数の名前が設計書に無いことが見つかった。
[#875](https://github.com/shuhei1101/mdmark/issues/875) は逆向きのずれ（設計書の行にあるテスト関数がテストファイルに無い）を扱い、完了している。

## 計画書

<!-- table: {"kind": "data"} -->

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | `render`・`registerExtension` の結合テストの計画書 |
| [ClaudeCodeプラグイン](./ClaudeCodeプラグイン.mark.md) | MCP ツールの annotations の結合テストの計画書 |
| [VSCode拡張機能](./VSCode拡張機能.mark.md) | コマンド・書き出し・プレビューの結合テストの計画書 |
| [mdmark-style](./mdmark-style.mark.md) | 画面設計と結合テストの突き合わせの計画書 |

<!-- /table -->
