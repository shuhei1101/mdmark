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

## 実装

| 項目 | 内容 |
| --- | --- |
| 索引のエントリの検査 | `rules.yaml` は `rules: []` でエントリが 0 件のため、修正は不要 |
| 検査コマンド | ファイルがある `rule` は `[]`、無い `rule` は違反を返却した |
| エントリの配信 | `rules.yaml` にエントリを 1 件一時的に配置すると、`search_docs`（`kind`: `rule_index`）が `rules.yaml#0` を返却した。確認の後に `rules: []` へ戻した |
| 違反の無い書き込み | `write_docs`（`dry_run`）で `rules.yaml#0` の `rule` を `./CLAUDE.md` にする `update` が通った |
| 違反する書き込み | `write_docs`（`dry_run`）で `rules.yaml#0` の `rule` を存在しない `./docs/rule/not-exist.md` にする `update` が、`rule_index_entry` の違反で断られた |
| 配信元の設定の検証 | `check_project` は設定の違反なし。`develop` との差は、マージのときに行が追加される `docs/pr/977/要件.mark.md` の 1 件のみ |
| 反映作業のスクリプト | [shuhei1101/project-index#401](https://github.com/shuhei1101/project-index/pull/401) の同じ作業のスクリプトを元に、mdmark の型検査の規則に合わせた。代役の API で、適用・503 と 409 の後の再送信・適用済みの省略・切り戻しを確認した |
| 撮った画面の場面 | `CMD-472-1` の一番上とスクロールした後（`1280x800`・`768x1024`・`390x844`）、環境構築（`1280x1400`）、`LAY-472-1` の一番上（`1280x800`）。タブの並びとサイドバーは変わらず、重なりは無い |
| 画面の撮り方 | 作業 PR の設定の一時の配信元（`mdmark-pr977`）の画面は、project-index の高負荷で「45 秒以内に応答がありませんでした」（`ProjectIndexUnreachableError`・503）になり開けなかった。`nav` は変えていないため、稼働中の配信元 `mdmark` で作業ブランチを開いて撮った。`rule_index` の行を含む設定の画面は撮れていない |
| 書いた開発コマンド | `CMD-472-1#categories[環境構築（クローン直後）]` |

書き込みの検査と `check_project` の出力は `テスト結果/20261222124537_26820dd6_検査.log`。

## テスト結果

### 単体

なし（コードを変えず、`project-index.yaml`・`rules.yaml` を参照する単体テストも無い）

### 結合テストの実行範囲

`tests/integration/`・`vscode/tests/` に、変更したファイルを参照するテストは無い。

| 変更したファイル | 結果 | 実行する結合テスト | 結合テストが無いエントリーポイント |
| --- | --- | --- | --- |
| `docs/dev-command/CMD-472-1.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/layout/LAY-472-1.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/README.md` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/requirements.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/tasks.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/テスト結果/20261222130008_04321ec5_lint.log` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/テスト結果/20261222124537_26820dd6_検査.log` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/反映作業/index.yaml` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/反映作業/端末の設定の直コミットの許可の登録/common.py` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/反映作業/端末の設定の直コミットの許可の登録/dry-run.log` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/反映作業/端末の設定の直コミットの許可の登録/切り戻し.py` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/反映作業/端末の設定の直コミットの許可の登録/実行.py` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/反映作業/端末の設定の直コミットの許可の登録/疎通確認.py` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/反映作業/端末の設定の直コミットの許可の登録/確認.py` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/977/要件.mark.md` | R7（参照する結合テストが無い） | - | - |
| `docs/pr/files.yml` | R7（参照する結合テストが無い） | - | - |
| `files.yaml` | R7（参照する結合テストが無い） | - | - |
| `project-index.yaml` | R7（参照する結合テストが無い） | - | - |

### 結合

なし（関係する結合テストが無い）

### lint

全ての検査に合格した（`テスト結果/20261222130008_04321ec5_lint.log`）。
