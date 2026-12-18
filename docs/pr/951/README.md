# 配布物を npm パッケージ mdmark として公開し、develop のビルドごとにプレリリースを dist-tag develop で出す

## 概要

mdmark を使用する側が、配布物を jsDelivr の npm から完全なバージョンを指定して読み込み、最新のバージョンを npm の registry の `dist-tags` で決められるようになる。

## 背景

[Issue #950](https://github.com/shuhei1101/mdmark/issues/950) の要望。
jsDelivr の gh（`https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@{ref}/dist/...`）は ref のツリー全体の大きさで 50 MB の上限を判定し、約 126 MB ある develop のツリーでは `Package size exceeded the configured limit of 50 MB.` の 403 が時刻によって返る（[shuhei1101/mindstella#896](https://github.com/shuhei1101/mindstella/issues/896)）。
[shuhei1101/mindstella#901](https://github.com/shuhei1101/mindstella/pull/901) の PoC で、配布物のみの npm パッケージを jsDelivr の npm（上限 150 MB）から読み込めることを確認し、ユーザーが npm への公開を選んだ（[shuhei1101/mindstella#900](https://github.com/shuhei1101/mindstella/pull/900)）。
今の配布は、develop への push で [.github/workflows/develop-dist.yml](https://github.com/shuhei1101/mdmark/blob/5a09a027/.github/workflows/develop-dist.yml) が配布物を作り直して jsDelivr の gh のキャッシュを削除するのみで、`package.json` は `"private": true` のまま npm へ公開していない。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と未確定の論点 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書（タグと develop の npm への公開と、配布物の読み込み方） |
