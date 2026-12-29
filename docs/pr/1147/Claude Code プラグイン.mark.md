# Claude Code プラグイン

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/nonfunctional/NFR-472-1.yaml](https://docs.shuhdev.com/mdmark/docs/nonfunctional/NFR-472-1.yaml?rev=develop) | 非機能要件（NFR-22） | 更新対象 |
| ドキュメント | [docs/config/CFG-472-1.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-1.yaml?rev=develop) | 設定『Claude Code プラグイン』 | 更新対象。`mcpServers.mdmark.timeout` の根拠 |
| ドキュメント | [docs/config/CFG-472-3.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-3.yaml?rev=develop) | 設定『ライブラリ本体』の `serve.timeouts` | 更新対象（要件の論点 1） |
| ドキュメント | [docs/interface/IF-472-7.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-7.ts.yaml?rev=develop) | インターフェース定義『常駐サーバーを起動する』 | 値を変更する場合のみ更新 |
| ドキュメント | [docs/interface/IF-472-6.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-6.ts.yaml?rev=develop) | インターフェース定義『常駐サーバーの状態を伝える』 | 値を変更する場合のみ更新 |
| ドキュメント | [docs/interface/IF-472-11.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-11.ts.yaml?rev=develop) | インターフェース定義『端末の状態を調べる』 | 値を変更する場合のみ更新 |
| ドキュメント | [docs/module/MOD-472-7.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-7.ts.yaml?rev=develop) | モジュール構成『paths.ts』 | 値を変更する場合のみ更新 |
| ドキュメント | [docs/module/MOD-472-12.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-12.ts.yaml?rev=develop) | モジュール構成『server.ts』 | 値を変更する場合のみ更新 |
| 実装 | [src/plugin/setup/paths.ts](https://github.com/shuhei1101/mdmark/blob/develop/src/plugin/setup/paths.ts) | `serve.timeouts` の既定 | 値を変更する場合のみ更新 |
| 実装 | [src/plugin/setup/server.ts](https://github.com/shuhei1101/mdmark/blob/develop/src/plugin/setup/server.ts) | 起動と待ち受けの確認 | 計測の対象 |
| 実装 | [plugin/.mcp.json](https://github.com/shuhei1101/mdmark/blob/develop/plugin/.mcp.json) | MCP のツールの応答の上限 | 値を変更する場合のみ更新 |
| 実装 | [schemas/mdmark.settings.schema.json](https://github.com/shuhei1101/mdmark/blob/develop/schemas/mdmark.settings.schema.json) | 端末の設定の JSON Schema | 値を変更する場合のみ更新。`migrations/next/` か `migrations/no-steps.yaml` も更新 |

<!-- /table -->

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 常駐サーバーの待ち受け | 空の npm のキャッシュからの起動と、キャッシュがある起動を繰り返し計測し、待ち受けまでの時間と、コマンドの待ち以外の処理の時間を分けて記録する。上限を 240 秒から 300 秒に変更する（実測の最大 152.1 秒の約 2 倍で、外側の 10 分に収まる） | 一時の端末・テスト専用の unit・空いたポートを使用し、手元の `mdmark-mcp` と 8782 には触れない |
| `serve.timeouts` のほかの 4 キー | 待ち受けの計測と同時に、ポートの解放・接続・`systemctl` と `tmux`・`tools/list` の時間を記録する | 要件の論点 1 |
| MCP のツールの応答 | `check` に `base` を指定した呼び出しのうち、git の待ち以外の処理を、文書の数が多いフォルダで計測する。内側の合計 40 分に、計測した余裕 259 秒を加えた約 44 分を切り上げ、60 分を維持する | `timeouts.commandSec` の値が決定した後に導く |

<!-- /table -->

## テスト結果

[ライブラリ本体の計画書](./ライブラリ本体.mark.md) にまとめて記載する。
