# ESLint の除外の一覧に固定した TypeScript のスタイルの既存の違反を修正し、一覧の件数を減らす

## 概要

除外の一覧 `tools/eslint/eslint-suppressions.json` に固定した規約『TypeScript のスタイル』の既存の違反を修正し、`npm run lint:eslint -- --prune-suppressions` で一覧の件数を減らす。

## 背景

[Issue #937](https://github.com/shuhei1101/mdmark/issues/937) の要望。
[Issue #908](https://github.com/shuhei1101/mdmark/issues/908) の作業 [PR #936](https://github.com/shuhei1101/mdmark/pull/936) で、規約『TypeScript のスタイル』（`typescript-core-style`）の機械で判定できる項目を全ての TypeScript に ESLint で適用し、既存の違反を除外の一覧にファイルと規則ごとの件数で固定した（696 ファイル・8642 件）。
PR #936 は違反の修正をスコープ外にしてこの Issue へ回した。
既存の TypeScript 全体の lint の違反を修正した前例は [PR #569](https://github.com/shuhei1101/mdmark/pull/569)（複雑さの規則）。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と未確定の論点 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | `src/`・`scripts/`・`tests/` の違反の修正の計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | `vscode/` の違反の修正の計画書 |
| [Claude Code プラグイン](./Claude%20Code%20プラグイン.mark.md) | `src/plugin/` の違反の修正の計画書 |
| [mdmark-style](./mdmark-style.mark.md) | `src/mdmark-style/` の違反の修正の計画書 |
