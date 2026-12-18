# npm への最初の公開を 2FA を回避できるトークンで行い、develop と既存のタグを公開して trusted publishing へ移す

## 概要

mdmark の配布物を npm パッケージ `mdmark` として公開できるようにし、develop のプレリリースと既存のタグ v0.1.0〜v0.15.0 を npm へ公開する。

## 背景

[Issue #958](https://github.com/shuhei1101/mdmark/issues/958) の要望。
[失敗した実行](https://github.com/shuhei1101/mdmark/actions/runs/50261131593) の step「npm へ公開する」が `npm error 403 403 Forbidden - PUT https://registry.npmjs.org/mdmark - Two-factor authentication or granular access token with bypass 2fa enabled is required to publish packages.` で失敗し、`https://registry.npmjs.org/mdmark` は `Not found` のまま 1 件も公開されていない。
[PR #951](https://github.com/shuhei1101/mdmark/pull/951) の確認事項で登録した secret `NPM_TOKEN` は Granular Access Token（Read and write・All packages・有効期限 30 日）で、2FA の回避（Bypass two-factor authentication）を指定していない。
[インターフェース定義『配布物をnpmへ公開する』](https://github.com/shuhei1101/mdmark/blob/5531d282/docs/interface/IF-950-1.yaml) は最初の公開をトークンで行うと定めるが、トークンの種類の条件を持たない。
PR #951 の反映作業「既存のタグの公開」「npm の trusted publishing の登録」は未実施のまま。
[#956](https://github.com/shuhei1101/mdmark/issues/956)・[#957](https://github.com/shuhei1101/mdmark/issues/957) は npm への公開を着手の前提にしている。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書（npm への公開の認証の制約と反映作業） |
