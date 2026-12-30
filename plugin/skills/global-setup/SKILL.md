---
name: global-setup
description: 端末ごとに 1 回、再インストール・端末移行・プラグイン更新の後、または常駐サーバーが待ち受けていない場合に、mdmark が使用する端末の設定を作成・移行し、MCP の常駐サーバーを起動して接続を確認する
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/bin/setup.js *), Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/session-start.js), Bash(npx -y github:shuhei1101/mdmark*)
---

# mdmark の端末のセットアップ

## 手順

1. 端末の設定のパス・バージョン・起動の方法（`launcher.resolved`）・unit の名前か tmux のセッション名・待ち受けているかを利用者に示す。
   `setup.js` の結果は標準出力の JSON の 1 行、誤りは標準エラーの文で返る。
   コマンド: `node ${CLAUDE_PLUGIN_ROOT}/bin/setup.js status`
2. 端末の設定があり、`settings.version` が `settings.target_version` より前のバージョンのとき: `--plan` で適用する手順を示し、利用者が認めたら `--plan` を削除して実行する。
   どちらの実行も、Bash の `timeout` に 600000（10 分。環境変数 `BASH_MAX_TIMEOUT_MS` があればその値）を指定する。
   コマンドがバックグラウンドへ移った場合は、完了の通知を待って結果を示す（再実行しない）。
   コマンド: `npx -y github:shuhei1101/mdmark#{target_version} upgrade --settings --plan`
3. キーを 1 つずつ、今の値と既定と説明を示して、そのままにするか変えるかを利用者に聞く。
   コマンド: `node ${CLAUDE_PLUGIN_ROOT}/bin/setup.js keys --target settings`
4. 変えるキーと値を示し、書き込んでよいかを利用者に聞く。
   認めたら実行する（変えるキーが無く、端末の設定が無いときも、認めたら `--set` 無しで実行して雛形から作る）。
   断ったら書き込まずに次へ進む。端末の設定が無いまま断ったときは、次の工程で `--launcher tmux` を付ける（unit のファイルを作らない）。
   コマンド: `node ${CLAUDE_PLUGIN_ROOT}/bin/setup.js write-settings --set {キー}={値} ...`
5. 常駐サーバーを起動する。
   コマンド: `node ${CLAUDE_PLUGIN_ROOT}/bin/setup.js start-server`
   - 待ちの上限: Bash の `timeout` に 600000（10 分。環境変数 `BASH_MAX_TIMEOUT_MS` があればその値）を指定する
   - 終了コード 2: 使用する起動の方法（systemd --user・tmux）が使えない。標準エラーのコマンドを、端末を開いたまま動かすよう利用者に示す
   - 終了コード 1・3: 標準エラーの理由と修正方法を利用者に示す
6. 標準出力が空で終了コード 0 なら、フックが動き常駐サーバーが待ち受けていると示す。1 行が出たら、その文を利用者に示す。
   コマンド: `node ${CLAUDE_PLUGIN_ROOT}/scripts/session-start.js`
7. 常駐サーバーが待ち受けているとき: `/mcp` で `plugin:mdmark:mdmark` をもう一度接続するよう利用者に示す。
8. 作った・書き込んだファイル、`settings.json` に書き込んだキー、常駐サーバーが動いている方法（`launcher`）と unit の名前かセッション名、行った変更（`changes`）、ログの確認方法（`log`）、
   止める操作（`stop`）を示す。
   `settings.json` の `env` を書き込んだときは、セッションをもう一度開くと次のセッションから有効になると示す。
