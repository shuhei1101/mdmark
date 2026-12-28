# MCPサーバーを起動する

MCP の常駐サーバーを起動・停止し、待ち受けているポートを確認する手順

プラグインの MCP サーバー `plugin:mdmark:mdmark` は、`mdmark serve` が常駐させるサーバーへ HTTP でつなぎます。
プラグインを入れた後、MCP のツールを使用する前に、端末で 1 回起動してください。
[セットアップする](./セットアップする.mark.md) の `/mdmark:global-setup` は、systemd --user の unit か tmux のセッションでこの起動をします。
並行して開いたセッションは、同じプロセスのツールを呼びます。

## 前提

- [プラグインを入れる](./プラグインを入れる.mark.md)
- 手元に Node 24 以降がある
- 手元から GitHub と npm のレジストリへ届く

## 手順

### 常駐サーバーを起動する

#### `global-setup` で起動する

```text
/mdmark:global-setup
```

systemd --user が使用できる端末では unit `mdmark-mcp`（端末の設定の `serve.systemdUnit` で変える）を `~/.config/systemd/user/` に作って `enable --now` し、ログを journal に出します。
端末を再起動しても、unit が自動で起動します。
使用できない端末か、端末の設定の `serve.launcher` を `tmux` にした端末では、tmux のセッション `mdmark-mcp`（`serve.tmuxSession` で変える）で `serve` を起動し、ログを `${XDG_STATE_HOME:-~/.local/state}/mdmark/serve.log` に書き込みます。
既に待ち受けていれば、もう一度起動しません。

#### 起動が時間切れになる場合に、待つ時間を延長する

`global-setup` は、待ち受けるまで既定で 240 秒待ちます。
初回の起動は依存を取得するため、ネットワークが遅いと時間切れになる場合があります。
端末の設定（`~/.config/mdmark/settings.yaml`）の `serve.timeouts.startSec` に秒数（1〜3600）を記載し、`/mdmark:global-setup` をもう一度呼んでください。

```yaml
serve:
  timeouts:
    startSec: 360
```

起動のコマンドを待つ Claude Code の上限は 10 分です。
起動のコマンドが待つ最大は、`serve.timeouts` の `startSec` + `portReleaseSec` + `commandSec` × 7 + `responseSec` で、既定は 380 秒です。
この値が 600 秒を超える場合（ほかの値が既定なら、`startSec` が 460 秒を超える場合）は、`~/.claude/settings.json` の `env` の `BASH_MAX_TIMEOUT_MS` も延長してください。
ほかの処理を待つ上限は、[常駐サーバーの待ちの上限](../設定.mark.md#常駐サーバーの待ちの上限) にあります。

#### 端末で `serve` を起動する

systemd --user も tmux も無い端末では、端末を開いたまま `serve` を動かしてください。

```bash
npx github:shuhei1101/mdmark#v{バージョン} serve
```

`{バージョン}` は使用するバージョンの `{MAJOR}.{MINOR}.{PATCH}`です。
初回の起動は依存を取るため、待ってください。
起動のコマンドは、バージョンをまたいで変わりません。

待ち受けると、接続先の URL を標準出力に 1 行出し、端末を開いたまま動き続けます。

```text
MCP サーバーを起動しました: http://127.0.0.1:8782/mcp
```

`127.0.0.1` の `/mcp` だけを待ち受けます。
ほかのパスは 404、`Host` や `Origin` が localhost でないリクエストは 403 で返却します。

### 待ち受けているポートを確認する

#### 出力の URL を読み込む

起動したときの出力の URL のポートが、待ち受けているポートです。
既定は 8782、`MDMARK_PORT` を指定したときはそのポートです。

#### 別の端末から確認する

<!-- tabs: {"group": "os"} -->

##### macOS・Linux

```bash
lsof -iTCP:8782 -sTCP:LISTEN
```

##### Windows

```powershell
Get-NetTCPConnection -LocalPort 8782 -State Listen
```

<!-- /tabs -->

待ち受けているプロセスが 1 つ出ます。

### Claude Code からつなぐ

#### 起動してからセッションを開く

常駐サーバーを起動した後に開いたセッションは、`plugin:mdmark:mdmark` がつながります。

#### 起動していなかったセッションをもう一度つなぐ

常駐サーバーが起動していないと、そのセッションでは MCP サーバー `plugin:mdmark:mdmark` だけが接続に失敗します（`ECONNREFUSED`）。
セッションの開始で、プラグインの SessionStart のフックが、待ち受けていないことと `/mdmark:global-setup` で起動できることを 1 行で伝えます。
ほかの MCP サーバーとセッションは使用できます。

常駐サーバーを起動した後、同じセッションで `/mcp` を開き、`plugin:mdmark:mdmark` を選んでもう一度接続してください（Reconnect）。
セッションをもう一度開かずに、ツールを呼べます。

### ポートを変える

#### `MDMARK_PORT` を両方に設定する

既定のポート 8782 をほかのプロセスが使用しているとき、`serve` は待ち受けずに、理由と修正方法を標準エラーに出して終了コード 1 で終わります。
Claude Code の接続先も同じ環境変数で決定するため、`~/.claude/settings.json` の `env` と、`serve` を起動する環境の両方に同じ `MDMARK_PORT` を設定してください。

```json
{
  "env": {
    "MDMARK_PORT": "18782"
  }
}
```

```bash
MDMARK_PORT=18782 npx github:shuhei1101/mdmark#v{バージョン} serve
```

PowerShell では、先に `$env:MDMARK_PORT = "18782"` を実行してください。
`/mdmark:global-setup` で起動するときは、`settings.json` の `env` だけを変えてセッションをもう一度開き、もう一度呼んでください。
unit と tmux のセッションへは、その値を指定してください。
`~/.claude/settings.json` を変えた後は、セッションをもう一度開いてください。

`MDMARK_PORT` は 1〜65535 の整数です。
整数でない値を指定すると、`serve` は待ち受けずに終了コード 1 で終わります。
`serve` が既に起動しているときは、もう一度起動せずにそのまま使用できます。

### 止める

#### unit を止める

```bash
systemctl --user disable --now mdmark-mcp
```

unit を止め、端末の起動時にも起動しないようにしてください。

#### tmux のセッションを止める

```bash
tmux kill-session -t =mdmark-mcp
```

セッションを閉じると `serve` も終わります。

#### 端末で止める

`serve` を動かしている端末で `Ctrl+C` を押してください。
待ち受けを閉じて、終了コード 0 で終わります。
止めている間、Claude Code では MCP サーバー `plugin:mdmark:mdmark` が接続に失敗します。

## 反映

起動した常駐サーバーに、MCP のツールの呼び出しが届きます。
起動する前に開いたセッションには、`/mcp` でもう一度接続した後から届きます。

## 確認

#### 常駐サーバーが待ち受けている

起動の出力（unit で起動したときは `journalctl --user -u mdmark-mcp`、tmux のセッションで起動したときは `serve.log`）に `http://127.0.0.1:{ポート}/mcp` が出て、そのポートで待ち受けるプロセスがあります。

#### MCP サーバーがつながっている

セッションで `/mcp` を開いてください。
`plugin:mdmark:mdmark` がつながっていて、ツールが並びます（[MCP](../MCP.mark.md)）。

## 元に戻す

`systemctl --user disable --now mdmark-mcp`・`tmux kill-session -t =mdmark-mcp`・`Ctrl+C` のどれかで常駐サーバーを止めてください。
プラグインは入ったまま残ります。
削除するには、[プラグインを入れる](./プラグインを入れる.mark.md) の「元に戻す」を参照してください。
