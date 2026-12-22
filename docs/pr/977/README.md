# project-index.yaml でルール索引を配信し、索引のエントリの検査を validators に追加する

## 概要

配信元の設定（`project-index.yaml`）でルール索引（`rules.yaml`）をエントリごとに配信し、エントリの書き込みを `rule-inject-validate-entry` で検査する。

## 背景

[#794](https://github.com/shuhei1101/mdmark/issues/794) の要望。
[shuhei1101/rule-inject#213](https://github.com/shuhei1101/rule-inject/pull/213) が、エントリ 1 件を検査するコマンド `rule-inject-validate-entry` と索引のスキーマを追加した。
mdmark の `rules.yaml` は `files_top` の行で 1 ファイルの文書として配信しており、エントリの検査は無い。

## 計画書

| ファイル | 中身 |
| --- | --- |
| [要件](./要件.mark.md) | 要望の整理 |
| [反映作業](./反映作業/index.yaml) | 端末の設定への直コミットの許可の登録 |
