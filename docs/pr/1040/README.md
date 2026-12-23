# ガイドの本文を敬体に統一し、VS Code 拡張機能のバージョンの取得元の記載を npm の registry の dist-tags に修正する

## 概要

利用者が、ガイドの本文を統一した敬体で参照でき、開発者が、VS Code 拡張機能の読み込む mdmark のバージョンの取得元を、設計書・コメント・管理用の YAML のどこでも同じ内容で把握できる状態にする。

## 背景

[#1039](https://github.com/shuhei1101/mdmark/issues/1039) の要望。
子の Issue は [#1006](https://github.com/shuhei1101/mdmark/issues/1006) と [#1012](https://github.com/shuhei1101/mdmark/issues/1012)。

バージョンの取得元は [PR #969](https://github.com/shuhei1101/mdmark/pull/969) で GitHub のタグ一覧から npm の registry の `dist-tags` へ変わったが、シナリオ・管理用の YAML・コードのコメントに変更前の記載が残っている。
ガイドの本文は常体で記載されており、knowledge の規約『文章の書き方』（`convention-writing-style`）の「ユーザー向け文書の文体」と異なる。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ガイドの文体の計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | バージョンの取得元の記載と `vscode/README.md` の計画書 |
