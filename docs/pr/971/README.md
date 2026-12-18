# develop の配布物の再作成の結果を確認する反映作業が、対象 commit の run と Pages ビルドの完了を上限つきで待ってから確認するようにする

## 概要

マージの後の develop の配布物の再作成（`develop-dist.yml`）の結果を確認する反映作業が、対象 commit の run の完了と Pages ビルドの完了を上限つきで待ってから判定できるようにする。

## 背景

[#970](https://github.com/shuhei1101/mdmark/issues/970) の要望。
[#968](https://github.com/shuhei1101/mdmark/issues/968) の作業 PR [#969](https://github.com/shuhei1101/mdmark/pull/969) のマージの後の反映作業『公開ドキュメントのサイトの読み込み先の確認』で、`develop-dist.yml`（run 50329668927）が npm 照会への反映を待つ途中（`wait-visible`）で読み込み先の commit をまだ push しておらず、Pages の最新ビルドを 1 回のみ参照する確認スクリプトが生成物の commit 6a453541 を参照して `failed` で停止した。
run の完了後は develop の先頭が読み込み先の commit 6520b10f になり、Pages のビルドが起動した。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 開発コマンドの develop への push の手順の計画書 |
