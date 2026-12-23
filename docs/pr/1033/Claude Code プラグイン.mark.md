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
| 使用する場面 | 全て残す。`global-setup` は端末ごとに 1 回、再インストール・端末の移行・プラグインの更新の後、常駐サーバーが待ち受けていない場合。`setup` は新しい文書のフォルダで使用し始める場合と、設定を見直す場合 | Claude Code がスキルを呼ぶ場面の判定に使用するため |
| `SKILL.md` 2 件 | `npm run build` で再生成し、手で編集しない | commit は `SKILL.md` 2 件の差分のみを含め、`dist/` と `plugin/` のほかの生成物の差分は戻す |

<!-- /table -->

スキルの文言はプラグインの配布で届くため、個別の反映作業は無い。

## テスト結果

なし（『実装』で記入する）。
