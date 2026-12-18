# mdmark を配布元にしてバージョンアップのたびに使用するリポジトリへ追従 Issue を届け、初回で読み込み先をタグのバージョンへ移す

## 概要

mdmark のバージョンのタグを打つたびに、mdmark を使用するリポジトリへ AI Monitor の追従 Issue が届き、使用するリポジトリが mdmark を develop ではなくタグのバージョンで読み込むようになる。

## 背景

[Issue #942](https://github.com/shuhei1101/mdmark/issues/942) の要望。
[#938](https://github.com/shuhei1101/mdmark/pull/938) で `mount`・`mountView` などの公開関数の引数がオブジェクト 1 つに変わったが、mdmark を使用するリポジトリ（ai-monitor・aituber・dev-docs・gui-support・knowledge・mindstella・project-index）へ通知する手段が無い。
dev-docs は mdmark を jsDelivr の `@develop` から読み込むため、全ての文書の本文が出なくなった（[shuhei1101/dev-docs#429](https://github.com/shuhei1101/dev-docs/issues/429)）。
[shuhei1101/ai-monitor#4001](https://github.com/shuhei1101/ai-monitor/pull/4001) で、AI Monitor 以外のプロジェクトも設定 `projects[].distribution` と配布物リスト `config/distribution.yaml` でバージョンアップの配布の配布元にできるようになった。
[#951](https://github.com/shuhei1101/mdmark/pull/951) で、配布物を npm パッケージ `mdmark` として公開し、jsDelivr の npm から完全なバージョンで読み込めるようになった。
最後のタグは `v0.15.0` で、#938 はまだどのタグにも含まれていない。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と未確定の論点 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書（配布物リストと配布先の反映作業） |
