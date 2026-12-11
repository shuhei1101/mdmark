# TypeScript のスタイルの規約（関数の記載方法・型の断定・クラス・引数）を ESLint で全ての TypeScript に適用し、既存の違反を除外の一覧で固定する

## 概要

knowledge の規約『TypeScript のスタイル』のうち機械で判定できる項目（関数の記載方法・型の断定・クラス・引数）を、ESLint で全ての TypeScript に適用し、新規の違反を `npm run check` で止める。
既存の違反は除外の一覧に入れ、触ったファイルから順に修正して除外を減らす。

## 背景

[Issue #908](https://github.com/shuhei1101/mdmark/issues/908) の要望。
規約『TypeScript のスタイル』は「機械で判定できる規則は ESLint（typescript-eslint）で止める」と定めるが、`tools/eslint/eslint.config.js` は全ての TypeScript に複雑さの規則だけを適用し、`func-style` などの記載方法の規則は `vscode/src/webview/` にだけ適用している。
そのため `function` 宣言・`as` の断定・クラスの違反が lint で止まらず増え続けている（[Issue #904](https://github.com/shuhei1101/mdmark/issues/904) の点検。記録は [PR #905](https://github.com/shuhei1101/mdmark/pull/905) の `docs/pr/905/点検結果.mark.md`）。
複雑さの規則は [PR #569](https://github.com/shuhei1101/mdmark/pull/569)・[PR #619](https://github.com/shuhei1101/mdmark/pull/619)・[PR #641](https://github.com/shuhei1101/mdmark/pull/641) で全ての TypeScript に広げ、違反をその場で修正した。今回の規則は違反が多いため、除外の一覧で固定する。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ESLint の設定・起動と除外の一覧の計画書 |
