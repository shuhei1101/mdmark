# 見出しに名前を付けて取り込みで指定し、マインドマップを左起点の配置にして中へ入るを除き、テストの全件実行のキャッシュとコメントの選んだ箇所のボタンの単体テストを修正する

## 概要

文書の作成者が、見出しに文字と別の名前を付けて、取り込みでその名前の見出しを指定できる。
読者は、マインドマップを根から右へ記載した順に並んだ配置で読み取り、開閉のボタンを項目の中で押せる。
開発者は、テストの全件実行を依存とブラウザのキャッシュで速く回し、コメントの選んだ箇所のボタンの単体テストが安定して pass する。

## 背景

束の親 [#923](https://github.com/shuhei1101/mdmark/issues/923) の子 Issue の要望。

<!-- table: {"kind": "data"} -->

| Issue | 背景 |
| --- | --- |
| [#922](https://github.com/shuhei1101/mdmark/issues/922) | 単体テスト `test_attach_now_when_selection_actions_invalid` が手元の Chromium で毎回、ランナーで不安定に fail する。テストを追加した [PR #898](https://github.com/shuhei1101/mdmark/pull/898) のマージの日から develop の test.yml の失敗が続いている |
| [#920](https://github.com/shuhei1101/mdmark/issues/920) | `.github/workflows/test.yml` が lockfile の変わらない実行でも依存と Chromium を毎回入れ直す。作業ブランチで作ったキャッシュは別の作業ブランチから使用できない。決まりは [shuhei1101/knowledge#657](https://github.com/shuhei1101/knowledge/issues/657)（closed）で入った |
| [#917](https://github.com/shuhei1101/mdmark/issues/917) | 取り込みの `heading` は見出しの文字から作った ID でしか指定できず、同じ文字の見出しを並び順の ID（`メモ-2`）で指定するしかない。aituber の動画の資料を取り込みの構成に置き換える作業が待っている |
| [#919](https://github.com/shuhei1101/mdmark/issues/919) | マインドマップの見本を確認した利用者から、根を中央に配置する配置は並び順が読み取りにくい・中へ入るは要らない・開閉のボタンが項目の外にあって押しにくい、と指摘を受けた |

<!-- /table -->

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
