# project-index.yaml が指す設計書の Schema のバージョンを統一し、design_docs の publish・validate をそのまま実行できる状態にする

## 概要

mdmark の開発者とエージェントが、`project-index.yaml` を一時的に変更せずに、設計書の検証（`design_docs validate`）と公開サイトの生成（`design_docs publish`）を実行できるようになる。

## 背景

[#1005](https://github.com/shuhei1101/mdmark/issues/1005) の修正。
公開サイトの上タブを生成した [#1000](https://github.com/shuhei1101/mdmark/pull/1000) で見つけた。

`project-index.yaml` の `documents[].schema.ref` で、knowledge の Schema のバージョンが混在している。
混在したままでは `publish` が終了コード 2、`validate` が終了コード 1 で終わる。
[#887](https://github.com/shuhei1101/mdmark/pull/887) は、画面設計書と部品設計書のみを新しいバージョンへ移行した。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理・終了の条件・変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 現状の実測・移行の方針・テスト結果 |
