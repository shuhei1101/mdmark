# lint の層に、workflow の uses のバージョンが GitHub に実在するかの検査を追加する

## 概要

mdmark の開発者とエージェントが、作業 PR ごとの lint で、workflow の `uses:` に記載した action のバージョンが GitHub に無いことを検知できるようになる。

## 背景

[#1054](https://github.com/shuhei1101/mdmark/issues/1054) の要望。
knowledge の設計書『テスト実行方法』のスキーマは、workflow を持つリポジトリの lint の層に、この検査を含めると定めている。
lint の層で workflow を対象にする検査は、[#648](https://github.com/shuhei1101/mdmark/pull/648) で追加した actionlint のみ。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理・終了の条件・変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | 現状・変更方針・テスト結果 |
