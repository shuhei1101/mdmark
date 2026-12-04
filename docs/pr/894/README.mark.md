# VS Code 拡張機能の結合テスト 5 件の文書のマーカーを JSON の記載へ修正して pass させる

## 概要

develop で fail する VS Code 拡張機能の結合テスト 5 件を pass させる。

## 背景

[Issue #893](https://github.com/shuhei1101/mdmark/issues/893) の要望。develop の結合テストの全件実行（[47299161373](https://github.com/shuhei1101/mdmark/actions/runs/47299161373)）で、VS Code 拡張機能の結合テストのうち 5 件が fail し、80 件が pass した。

5 件はどれも、テストが作る文書に今の書き方のマーカー（`<!-- section: closed -->`・`<!-- include: 共通/手順.md#実行 -->`・`<!-- page: scheme=dark -->`）を持つ。
[#831](https://github.com/shuhei1101/mdmark/pull/831)（11-28）で、ライブラリ本体は今の書き方のマーカーの引数を適用せずに記載の警告を出すようになった。
VS Code 拡張機能の結合テストは作業ブランチの `src/` をビルドした配布物で描くため、#831 の後はこの 5 件の文書のセクションが閉じず、取り込みと配色の明暗が適用されない。
VS Code 拡張機能の結合テストが最後に pass した develop の実行は [45879750083](https://github.com/shuhei1101/mdmark/actions/runs/45879750083)（11-26、#831 より前）。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [VS Code 拡張機能](./VS%20Code%20拡張機能.mark.md) | 結合テストの文書のマーカーの修正 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 設定の機能の説明のマーカーの修正 |
