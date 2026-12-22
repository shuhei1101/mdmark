# 配布先の反映作業「mdmark の読み込み先の固定」のスクリプトを npm パッケージ名 @shuhei_nishikawa/mdmark に合わせ、追従 Issue へ修正後のスクリプトを案内する

## 概要

配布先のリポジトリの担当エージェントが、反映作業「mdmark の読み込み先の固定」のスクリプトで、mdmark の参照を公開済みの npm パッケージのバージョンへ書き換えられる。

## 背景

[#987](https://github.com/shuhei1101/mdmark/issues/987) の要望。
スクリプトは [#959](https://github.com/shuhei1101/mdmark/pull/959) で追加し、その後 [#962](https://github.com/shuhei1101/mdmark/pull/962) で npm パッケージ名が `mdmark` から `@shuhei_nishikawa/mdmark` に変わった。
スクリプトは改名前の名前を参照しており、v0.16.0 の追従 Issue を受けた 7 リポジトリで前提確認が失敗する。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理と変更箇所の由来 |
| [ライブラリ本体](./ライブラリ本体.mark.md) | ライブラリ本体の計画書 |
| [反映作業](./反映作業/index.yaml) | 追従 Issue への修正後のスクリプトの案内 |
