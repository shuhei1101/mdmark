# ESLint の除外の一覧・basedpyright のベースライン・ruff の per-file-ignores に記録した既存の違反を修正し、記録の件数を減らす

## 概要

ESLint の除外の一覧・basedpyright のベースライン・ruff の `per-file-ignores` に記録した既存の型と lint の違反をコードの修正で解消し、記録を空にする。

## 背景

[Issue #945](https://github.com/shuhei1101/mdmark/issues/945) の要望。
[Issue #941](https://github.com/shuhei1101/mdmark/issues/941) の作業 [PR #943](https://github.com/shuhei1101/mdmark/pull/943) で、型検査の設定を knowledge の規約（`typescript-core-style`・`python-core-style`）にそろえ、その時点の既存の違反を記録に入れて固定した。
記録は違反を許したままにするもので、規約の目的（Any の流入・値の閉じた分岐の漏れ・理由の無い抑止を止める）は記録が空になって初めて満たされる。
同じ除外の一覧のスタイルの規則の違反を修正した前例は [PR #938](https://github.com/shuhei1101/mdmark/pull/938)。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | `src/`・`scripts/`・`tests/` の TypeScript と `docs/pr/` の Python の違反の修正の計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | `vscode/` の違反の修正の計画書 |
| [Claude Code プラグイン](./Claude%20Code%20プラグイン.mark.md) | `src/plugin/` の違反の修正の計画書 |
| [mdmark-style](./mdmark-style.mark.md) | `src/mdmark-style/` の違反の修正の計画書 |
