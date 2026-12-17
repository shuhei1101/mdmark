# 型検査の設定を knowledge の規約（Any の禁止・ベースラインの lock・Literal の網羅）にそろえる

## 概要

TypeScript と Python の型検査を knowledge の規約の設定で動かし、Any の流入・理由の無い抑止・値の閉じた分岐の漏れを lint の層で止める。
既存の違反は減る方向にしか動かない記録に入れ、新規の違反だけで失敗させる。

## 背景

[Issue #941](https://github.com/shuhei1101/mdmark/issues/941) の要望。
knowledge の規約『TypeScript のスタイル』（`typescript-core-style`）・『スタイル』（`python-core-style`）・『型ヒント』（`python-core-type-hint`）・『pyproject.toml 標準テンプレート』（`python-packaging-pyproject`）が、2026-12-16 に型検査の設定を決めた（[a777d2a](https://github.com/shuhei1101/knowledge/commit/a777d2ac850c9031a552cefba6325c6bc4e1116b)）。
このリポジトリの tsconfig は `strict: true` までで、ESLint の型の情報を使用する規則は Webview の `recommendedTypeChecked` だけ、Python（`docs/pr/` の反映作業のスクリプト）には型検査も ruff の設定も無い。
ESLint の除外の一覧は [Issue #908](https://github.com/shuhei1101/mdmark/issues/908)（[PR #936](https://github.com/shuhei1101/mdmark/pull/936)）で作ったもので、今回はそこへ型検査の規則の違反を加える。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ルートと雛形の tsconfig・ESLint の設定・Python の型検査・lint の層の計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | `vscode/tsconfig.json` の計画書 |
