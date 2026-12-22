# 結合テスト後の作業ツリーで失敗する lint:eslint と、高負荷時に間欠的に fail するブラウザの単体テストを修正する

## 概要

開発者が、VS Code 拡張機能の結合テストを実行した作業ツリーでも `npm run lint:eslint` を成功させ、端末の負荷が高いときも単体テストの全件実行を安定して通せる。

## 背景

[#998](https://github.com/shuhei1101/mdmark/issues/998) の要望で、[#996](https://github.com/shuhei1101/mdmark/issues/996) と [#997](https://github.com/shuhei1101/mdmark/issues/997) をまとめて対応する。
どちらも [PR #991](https://github.com/shuhei1101/mdmark/pull/991) の検査とテストの実行で見つかり、変更内容と無関係に失敗する。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ESLint の設定と、カスタム要素の単体テストの計画書 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | Webview の単体テストの計画書 |
