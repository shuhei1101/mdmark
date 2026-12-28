# Claude Code プラグイン

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/scenario/SC-472-69.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-69.yaml?rev=develop) | 単一ユースケース『端末にmdmarkをセットアップする』 | 更新対象 |
| ドキュメント | [docs/interface/IF-472-7.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-7.ts.yaml?rev=develop) | インターフェース定義『常駐サーバーを起動する』 | 更新対象。制約「待ち」「移し替え」 |
| ドキュメント | [docs/interface/IF-472-6.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-6.ts.yaml?rev=develop) | インターフェース定義（SessionStart のフック） | 更新対象。接続の待ち |
| ドキュメント | [docs/interface/IF-472-10.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-10.ts.yaml?rev=develop) | インターフェース定義『点検する』 | 更新対象。git の時間切れのエラー |
| ドキュメント | [docs/interface/IF-472-11.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-11.ts.yaml?rev=develop) | インターフェース定義（セットアップの状態の取得） | 更新対象。接続の待ち |
| ドキュメント | [docs/agent-flow/global-setup.yaml](https://docs.shuhdev.com/mdmark/docs/agent-flow/global-setup.yaml?rev=develop) | エージェントフロー『global-setup』 | 更新対象。起動のコマンドの待ち |
| ドキュメント | [docs/config/CFG-472-1.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-1.yaml?rev=develop) | 設定『Claude Code プラグイン』 | 更新対象。`MDMARK_START_TIMEOUT_SEC` |
| ドキュメント | [docs/module/MOD-472-12.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-12.ts.yaml?rev=develop) | モジュール構成『server.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-15.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-15.ts.yaml?rev=develop) | モジュール構成『port.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-3.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-3.ts.yaml?rev=develop) | モジュール構成『session-start.ts』 | 更新対象。接続の待ち |
| ドキュメント | [docs/module/MOD-472-11.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-11.ts.yaml?rev=develop) | モジュール構成『status.ts』 | 更新対象。接続の待ち |
| ドキュメント | [docs/module/MOD-472-8.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-8.ts.yaml?rev=develop) | モジュール構成『main.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-7.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-7.ts.yaml?rev=develop) | モジュール構成『paths.ts』 | 更新対象。`serve.timeouts` の読み取り |
| ドキュメント | [docs/module/MOD-472-5.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-5.ts.yaml?rev=develop) | モジュール構成『systemd.ts』 | 更新対象。上限の読み取り |
| ドキュメント | [docs/module/MOD-472-9.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-9.yaml?rev=develop) | モジュール構成『全体』 | 変えない。待ちの上限の記載が無い |
| ドキュメント | [docs/library/LIB-472-1.yaml](https://docs.shuhdev.com/mdmark/docs/library/LIB-472-1.yaml?rev=develop) | 外部ライブラリ『ClaudeCode』 | 更新対象。MCP のツールと Bash の待ちの上限 |
| 実装 | [plugin/.mcp.json](https://github.com/shuhei1101/mdmark/blob/develop/plugin/.mcp.json) | MCP サーバーの接続先 | 更新対象。`timeout` |
| 実装 | [src/plugin/setup/server.ts](https://github.com/shuhei1101/mdmark/blob/develop/src/plugin/setup/server.ts) | 起動と待ち受けの確認 | 更新対象 |
| 実装 | [src/plugin/port.ts](https://github.com/shuhei1101/mdmark/blob/develop/src/plugin/port.ts) | ポートへの接続 | 更新対象 |
| 実装 | [src/plugin/setup/main.ts](https://github.com/shuhei1101/mdmark/blob/develop/src/plugin/setup/main.ts) | 外部のコマンドの実行 | 上限が無い |
| 実装 | [src/plugin/session-start.ts](https://github.com/shuhei1101/mdmark/blob/develop/src/plugin/session-start.ts) | セッションの開始のフック | 影響を確認する |
| 実装 | [src/plugin/setup/status.ts](https://github.com/shuhei1101/mdmark/blob/develop/src/plugin/setup/status.ts) | 状態の取得 | 影響を確認する |
| 実装 | [plugin/skills/global-setup/SKILL.md](https://github.com/shuhei1101/mdmark/blob/develop/plugin/skills/global-setup/SKILL.md) | セットアップのスキル | 更新対象。起動のコマンドの待ち |

<!-- /table -->

## 変更方針

値の「案」は、後の工程で決める論点（[要件](./要件.mark.md)）の推奨の案による。設計の工程で確定した値に書き換える。

<!-- table: {"kind": "data"} -->

| 待機対象 | 箇所 | 変更前 | 変更後の案 | 補足 |
| --- | --- | --- | --- | --- |
| 常駐サーバーの待ち受け | `START_TIMEOUT_SEC` | 120 秒 | 240 秒 | 実測は空のキャッシュで 53 秒、GitHub へつながらない場合で約 2 分半。外側の Claude Code の Bash の上限（最大 10 分）から、ほかの待ち 140 秒と余裕 50% を引いて導く（非機能要件 NFR-22） |
| 停止した常駐サーバーのポートの解放 | `PORT_RELEASE_TIMEOUT_SEC` | 10 秒 | 10 秒 | 下限値以上のため変えない |
| ポートへの接続 1 回 | `CONNECT_TIMEOUT_MS` | 1 秒 | 10 秒 | 外側の待ちの残り時間を超えない |
| systemctl・tmux の完了 | `src/plugin/setup/main.ts` の `runExternal` | なし | 10 秒 | 起動・停止・状態の取得という条件の成立を待つ待機の下限値。外側の待ちの中で呼ぶ場合は、残り時間を超えない |
| `tools/list` の応答 | `src/plugin/setup/server.ts` の MCP のクライアント | SDK の既定値 | 60 秒 | SDK の既定値に頼らず明示する |
| MCP のツールの応答（Claude Code 側） | `plugin/.mcp.json` | Claude Code の既定値（要求 1 回 60 秒、応答の無い時間 5 分） | 60 分 | 内側の `timeouts.moduleSec`（60 秒）と `timeouts.commandSec`（10 分 × git 4 回）を下回るため、サーバーごとの `timeout` を追加する。呼び出し全体の上限は、既定の約 28 時間から 60 分に短縮される。`commandSec` を 900 秒より長くして合計が 60 分を超える場合は、CLI の `mdmark check --base` を使用する。動作は公式ドキュメントで確認し、実機では未確認 |

<!-- /table -->

### 値以外の変更

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 外側の待ち | スキルの起動の手順と端末の設定の移行の手順に、Bash の待ちの上限を 10 分（環境変数 `BASH_MAX_TIMEOUT_MS` があればその値）にする指定を加える | Bash の既定の上限は 2 分で、変更前の 120 秒も収まらない。移行の手順も `npx` で GitHub から取得するため、GitHub へつながらない場合の約 2 分半を下回る |
| 時間切れのエラー | 待ち受けとポートの解放の時間切れの文に、上限値と設定のキーを含める | 終了コードは変えない |
| 設定 | 端末の設定の `serve.timeouts`（`startSec`・`portReleaseSec`・`connectSec`・`commandSec`・`responseSec`）で変更できるようにし、`MDMARK_START_TIMEOUT_SEC` を `startSec` より優先する | - |
| 生成物 | `plugin/bin`・`plugin/scripts/session-start.js` は、マージの後に `develop-dist.yml` が再作成する | 手で編集しない |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `20f27257..8b1b0ef4` | SC-472-69 |
| インターフェース定義設計 | `0dd26b1a..134be0e6` | IF-472-6・7・11、CFG-472-1・CFG-472-3、NFR-472-1、LIB-472-1 |
| インターフェース定義設計 | `4e22ff1d..9e421c54` | レビューの指摘の修正（LIB-472-1、CFG-472-1・3、IF-472-10） |
| エージェントフロー・LLM 呼び出し設計 | `0900d727..1de1f427` | エージェントフロー『global-setup』 |
| エージェントフロー・LLM 呼び出し設計 | `8f24437f..dfbf8ca6` | レビューの提案の反映（移行の工程がバックグラウンドへ移った場合の扱い） |
| モジュール構成設計 | `f50adb61..b616699f` | MOD-472-3・5・7・8・11・12・15 |
| モジュール構成設計 | `536b86d9..95c95793` | レビューの指摘の修正（MOD-472-12） |
| 実装 | `694bb2de..c2c70800` | MOD-472-15 の `probePort` を追加し、MOD-472-12 のポートの解放の判定を修正 |

## テスト結果

単体テストと lint の結果、結合テストの実行範囲は、[ライブラリ本体の計画書](./ライブラリ本体.mark.md) にまとめて記載する。
