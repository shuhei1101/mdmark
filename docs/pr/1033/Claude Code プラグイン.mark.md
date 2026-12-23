# Claude Code プラグイン

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/agent-flow/global-setup.yaml](https://docs.shuhdev.com/mdmark/docs/agent-flow/global-setup.yaml?rev=develop) | 端末のセットアップのエージェントフロー | 更新対象。`summary` は 2 文・151 字 |
| ドキュメント | [docs/agent-flow/setup.yaml](https://docs.shuhdev.com/mdmark/docs/agent-flow/setup.yaml?rev=develop) | 文書のフォルダのセットアップのエージェントフロー | 更新対象。`summary` は 2 文・108 字 |
| ドキュメント | [docs/module/MOD-775-2.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-775-2.ts.yaml?rev=develop) | 設計書から `SKILL.md` を作成する処理 | 変更なし。`summary` を front matter の `description` にする |
| 実装 | [plugin/skills/global-setup/SKILL.md](https://github.com/shuhei1101/mdmark/blob/develop/plugin/skills/global-setup/SKILL.md) | 端末のセットアップのスキル | 生成物 |
| 実装 | [plugin/skills/setup/SKILL.md](https://github.com/shuhei1101/mdmark/blob/develop/plugin/skills/setup/SKILL.md) | 文書のフォルダのセットアップのスキル | 生成物 |
| テスト | [tests/unit/scripts/skill-md.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/scripts/skill-md.test.ts) | 設計書と `SKILL.md` の一致を検査する | 変更なし |

<!-- /table -->

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| `global-setup.yaml` の `summary` | 起動の手段（systemd --user の unit か tmux のセッション）の記載を削り、120 字以内の 1 文にする | 手段は手順の本文に残る |
| `setup.yaml` の `summary` | 2 文を 1 文にまとめる | - |
| 使用する場面 | 全て残す。`global-setup` は端末ごとに 1 回、再インストール・端末の移行・プラグインの更新の後、常駐サーバーが待ち受けていない場合。`setup` は文書のフォルダで初めて使用する場合と、設定を見直す場合 | Claude Code がスキルを呼ぶ場面の判定に使用するため |
| `SKILL.md` 2 件 | `npm run build` で再生成し、手で編集しない | commit は `SKILL.md` 2 件の差分のみを含め、`dist/` と `plugin/` のほかの生成物の差分は戻す |

<!-- /table -->

スキルの文言はプラグインの配布で届くため、個別の反映作業は無い。

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| ドキュメント修正 | `f9dcd708..ad4c6bc8` | - |
| ドキュメント修正 | `ad4c6bc8..7f6c5359` | レビューの指摘の修正 |

## テスト結果

### 単体

<!-- table: {"kind": "data"} -->

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [tests/unit/scripts/skill-md.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/scripts/skill-md.test.ts) | 全実行 | 実行のみ | ✓ | 5 テスト pass。`test_skill_md_matches_repository` を含む<br>`テスト結果/20261223193202_7f6c5359_単体テスト.log` |

<!-- /table -->

`summary` は `global-setup` が 103 字、`setup` が 93 字の 1 文になった。
『実装』の全件実行（3546 テスト）も全て pass した（`テスト結果/20261223194736_3ab3661a_単体テスト.log`）。

### 結合

なし。
変更は設計書の `summary` とスキルの `description` の文言のみで、関係する結合テストが無い。
