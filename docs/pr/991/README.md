# VS Code 拡張機能の結合テスト test_normal_when_diff_modified_side がまれに fail する原因を特定して修正する

## 概要

VS Code 拡張機能の結合テスト `test_normal_when_diff_modified_side` がまれに fail する原因が、テストと拡張機能のどちらにあるかを特定して修正する。

## 背景

[Issue #988](https://github.com/shuhei1101/mdmark/issues/988) の不具合。
Sprint v0.16.0 の区切り（[#981](https://github.com/shuhei1101/mdmark/issues/981)）の[全件実行](https://github.com/shuhei1101/mdmark/actions/runs/50991511147)で、差分ビューを開いた後に上限の 15 秒を待っても、変更後の文書の `render` が送信されなかった。
プレビューの追従とこのテストは [PR #900](https://github.com/shuhei1101/mdmark/pull/900) で追加した。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [VS Code 拡張機能](./VSCode拡張機能.mark.md) | VS Code 拡張機能の計画書 |
| [反映作業](./反映作業/index.yaml) | 反映作業の一覧 |
