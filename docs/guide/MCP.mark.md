<!-- このページは npm run docs:reference が設計書から生成する。直接編集せず、設計書を修正して再実行する -->

# MCP

MCP のツールの名前・引数・戻り値・エラーの一覧

Claude Code のプラグイン `mdmark` の MCP サーバー（`plugin:mdmark:mdmark`）が出すツールの一覧。
入れ方は [プラグインを入れる](./ClaudeCodeで使用する/プラグインを入れる.mark.md)、使用方法は [MCP のツールを使用する](./ClaudeCodeで使用する/MCPのツールを使用する.md)。
ツールの結果のテキストは JSON の文字列 1 つ。
`config` を省くと、端末の設定と、Claude Code のセッションのフォルダから上のフォルダの `mdmark.config.yaml` を重ねて読み込む（[設定を重ねて読み込む仕組み](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)）。
端末の設定の場所は、`mdmark serve` のプロセスの環境変数 `MDMARK_CONFIG` で決定する。
相対パスの引数は、セッションのフォルダからの相対パス。
設定のキーは [設定](./設定.mark.md)、索引のキーは [索引](./書き方/索引.mark.md)。

## 一覧

<!-- table: {"kind": "data"} -->

| 名前 | ツール | 説明 |
| --- | --- | --- |
| [接続先](#接続先) | - | MCP サーバーが待ち受けるアドレスとパス |
| [instructions](#instructions) | - | 接続したときにエージェントへ伝える、使用する場面と順序 |
| [作業のフォルダ](#作業のフォルダ) | - | ツールが相対パスの基準にするフォルダの決まり方 |
| [文書を HTML に書き出す](#文書を-html-に書き出す) | `export_html` | `mdmark export` と同じ処理で、Markdown を 1 つ、1 枚の HTML に書き出す |
| [文書を Markdown に書き出す](#文書を-markdown-に書き出す) | `export_markdown` | `mdmark export-markdown` と同じ処理で、mdmark の文書を 1 つ、純粋な Markdown と図の SVG に書き出す |
| [複数の文書を 1 枚の HTML にまとめる](#複数の文書を-1-枚の-html-にまとめる) | `build_site` | `mdmark build` と同じ処理で、設定の `build` の文書を 1 枚にまとめる |
| [設定と索引を点検する](#設定と索引を点検する) | `check` | `mdmark check` と同じ点検をして、ずれの一覧を返却する |
| [CSS のテンプレートの一覧を返却する](#css-のテンプレートの一覧を返却する) | `list_templates` | 端末の設定のフォルダの CSS のテンプレートを、名前・説明・タグ・パスつきで返却する |
| [CSS のテンプレートを登録する](#css-のテンプレートを登録する) | `add_template` | 作業のフォルダの CSS をテンプレートにコピーし、名前・説明・タグを索引に記載する |
| [CSS のテンプレートを配置する](#css-のテンプレートを配置する) | `apply_template` | テンプレートの CSS を配置先へコピーし、設定の `theme` に記載する値を返却する |

<!-- /table -->

## 接続先

MCP サーバーは、`mdmark serve` が起動する常駐サーバー。
プラグインの `.mcp.json` は、種類 `http`・URL `http://127.0.0.1:${MDMARK_PORT:-8782}/mcp` で、Streamable HTTP でつなぐ。
起動と停止は [MCPサーバーを起動する](./ClaudeCodeで使用する/MCPサーバーを起動する.mark.md)、`serve` の引数と終了コードは [CLI](./CLI.mark.md#mcp-サーバーを起動する)、`MDMARK_PORT` は [設定](./設定.mark.md#mcp-サーバーのポート)。

127.0.0.1 だけで待ち受ける

`/mcp` だけで MCP を受け、ほかのパスは 404

`Host` が `127.0.0.1` か `localhost`（ポート付き）でないリクエストと、`Origin` があってそれが localhost でないリクエストは 403

セッションを持たない（stateless）。リクエストごとに処理し、呼び出しの間で状態を持ち越さない

配布物は `mdmark serve` を呼んだパッケージから読み込む

## instructions

`initialize` の `instructions` に、使用する場面と順序を事実の文で記載する。
mdmark の記法・部品・図の記載方法はガイドとして dev-docs の配信元 `mdmark` にあり、文書を記載する前に dev-docs の `search_docs` で `source: "mdmark"` の `kind` が `docs` の文書をタグ `topic:ガイド` で絞って一覧を引き、当てはまるページを `view: "full"` で読み込むこと（作業場所が mdmark の外なら `outside_scope: true`）。
dev-docs が無い、または配信元 `mdmark` が登録されていないときは「dev-docs が無いので見つかりません」であること。
記載した後は `check` で点検し、図はガイドの『描いた図を確認する』の手順で確認すること。
書き出しは `export_html`、まとめは `build_site` であること。
利用側の CSS を探すときは `list_templates` で一覧を引き、選んだテンプレートを `apply_template` で配置して、返った値を設定の `theme` に記載すること。
作った CSS を使い回すときは `add_template` で登録すること。
記法を使用しない Markdown の編集とコードの調査には要らないこと。
mdmark の記法で記載する文書の拡張子は `.mark.md` で、利用者の指示が無い限り純粋な `.md` には記法を使用しないこと。
常駐サーバーが動いている場所（`MDMARK_LAUNCHER` が `systemd` なら systemd --user の unit の名前（端末の設定の `serve.systemdUnit`、無ければ `mdmark-mcp`）とログを確認する `journalctl --user -u {unit の名前}`、ほかは tmux のセッション名（端末の設定の `serve.tmuxSession`、無ければ `mdmark-mcp`））と、止まったときは `/mdmark:global-setup` でもう一度起動できること

### 関連ページ

- [ClaudeCodeに使用方法を提供する仕組み](./コアコンセプト/ClaudeCodeに使用方法を提供する仕組み.md)

## 作業のフォルダ

ツールの作業のフォルダは引数の `project_dir` から取る。サーバーのカレントディレクトリは使用しない。`project_dir` は、プラグインの PreToolUse のフックが呼び出しのたびにセッションの作業のフォルダ（`CLAUDE_PROJECT_DIR`）へ置き換えるため、エージェントは記載しない

## 文書を HTML に書き出す

`mdmark export` と同じ処理で、Markdown を 1 つ、外へ要求しない 1 枚の HTML に書き出し、書き出したパスを返却する。

### リクエスト

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `file` | 必須 | `string` |  | 書き出す Markdown のパス（`project_dir` からの相対パスか絶対パス） |
| `out` | 任意 | `string` | なし（`mdmark export` と同じく、文書と同じフォルダの拡張子を `.html` にしたパス） | 書き出す HTML のパス |
| `config` | 任意 | `string` | なし（端末の設定と、`project_dir` から上のフォルダの `mdmark.config.yaml` を重ねる。端末の設定は `mdmark serve` のプロセスの環境変数で決定する） | 使用する設定ファイルのパス |
| `keep_traces` | 任意 | `boolean` | なし（`false`。`mdmark export` と同じく mdmark の痕跡を隠す） | `true` のとき、`mdmark export --keep-traces` と同じく、mdmark の名前・HTML のコメント・バージョン・mdmark 自身のライセンスの表記を残して書き出す<br>開発のときだけ使用する |
| `project_dir` | 必須 | `string` |  | 作業のフォルダの絶対パス。プラグインの PreToolUse のフックが `CLAUDE_PROJECT_DIR` の値を入れる<br>絶対パスで、そのフォルダがある<br>`tools/list` の `inputSchema` には出さず、サーバーの引数の検査だけが必須にする |

```json
{"file": "docs/guide.md"}
```

### レスポンス

| 名前 | 型 | 説明 |
| --- | --- | --- |
| `out` | `string` | 書き出した HTML の絶対パス |
| `warnings` | `string[]` | `mdmark export` が標準エラーに出す警告の文 |

```json
{"out": "/home/user/docs/guide.html", "warnings": []}
```

### エラー

| 名前 | 発生条件 | 内容 |
| --- | --- | --- |
| なし（正常終了） | 書き出せた |  |
| ツールのエラー（文書が無い） | `file` のファイルが無い | 設定ファイルが無い・読み込めないときと書き出せないときも、`mdmark export` が終了コード 1 で終わるときと同じ文でエラーにする |
| ツールのエラー（作業のフォルダが無い） | `project_dir` が無い、絶対パスでない、またはそのフォルダが無い | 内容の文に、`project_dir` が無いか違うことと、プラグインを入れたセッションから呼ぶことを記載する |

ツールの結果を `isError: true` にし、内容のテキストに `mdmark export` が標準エラーに出すのと同じ文を書き込む。

### 決まり

#### CLI との一致

同じ文書・設定では、`mdmark export` と同じ中身の HTML を書き込む

#### 書き出す中身

プラグインに同梱した配布物を埋める。配布物のバージョンはプラグインのビルドで埋めた mdmark のバージョンと同じ

### 副作用

書き出す先の HTML を書き込む（あれば上書きする）

### 関連ページ

- [文書を書き出す](./書き出す/文書を書き出す.mark.md)

## 文書を Markdown に書き出す

`mdmark export-markdown` と同じ処理で、mdmark の文書を 1 つ、純粋な Markdown と SVG のファイルに書き出し、書き出したパスを返却する。

### リクエスト

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `file` | 必須 | `string` |  | 書き出す Markdown のパス（`project_dir` からの相対パスか絶対パス） |
| `out` | 任意 | `string` | なし（`mdmark export-markdown` と同じく、文書と同じフォルダの `{名前}-markdown/`） | 書き出すフォルダのパス |
| `config` | 任意 | `string` | なし（`export_html` と同じく重ねた設定） | 使用する設定ファイルのパス |
| `project_dir` | 必須 | `string` |  | 作業のフォルダの絶対パス。プラグインの PreToolUse のフックが `CLAUDE_PROJECT_DIR` の値を入れる<br>絶対パスで、そのフォルダがある<br>`tools/list` の `inputSchema` には出さず、サーバーの引数の検査だけが必須にする |

```json
{"file": "docs/guide.mark.md"}
```

### レスポンス

| 名前 | 型 | 説明 |
| --- | --- | --- |
| `out` | `string` | 書き出した Markdown の絶対パス |
| `images` | `string[]` | 書き出した SVG の絶対パスの並び（文書の中の順） |
| `warnings` | `string[]` | `mdmark export-markdown` が標準エラーに出す警告の文 |

```json
{"out": "/home/user/docs/guide-markdown/guide.md", "images": ["/home/user/docs/guide-markdown/images/figure-1.svg"], "warnings": []}
```

### エラー

| 名前 | 発生条件 | 内容 |
| --- | --- | --- |
| なし（正常終了） | 書き出せた |  |
| ツールのエラー（文書が無い） | `file` のファイルが無い | 設定ファイルの誤りと出力先へ書き込めないときも、`mdmark export-markdown` が終了コード 1 で終わるときと同じ文でエラーにする |
| ツールのエラー（作業のフォルダが無い） | `project_dir` が無い、絶対パスでない、またはそのフォルダが無い | `export_html` と同じ文でエラーにする |

ツールの結果を `isError: true` にし、内容のテキストに `mdmark export-markdown` が標準エラーに出すのと同じ文を書き込む。

### 決まり

#### CLI との一致

同じ文書・設定では、`mdmark export-markdown` と同じ中身の Markdown と SVG を書き込む

### 副作用

出力のフォルダに Markdown と `images/` の SVG を書き込む（`mdmark export-markdown` と同じ）

### 関連ページ

- [文書を書き出す](./書き出す/文書を書き出す.mark.md#markdown-に書き出す)

## 複数の文書を 1 枚の HTML にまとめる

`mdmark build` と同じ処理で、設定の `build` の文書を行き来できる 1 枚の HTML にまとめ、書き出したパス・入れた文書の数・警告を返却する。

### リクエスト

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `config` | 任意 | `string` | なし（端末の設定と、`project_dir` から上のフォルダの `mdmark.config.yaml` を重ねる。端末の設定は `mdmark serve` のプロセスの環境変数で決定する） | 使用する設定ファイルのパス |
| `keep_traces` | 任意 | `boolean` | なし（`false`。`mdmark build` と同じく mdmark の痕跡を隠す） | `true` のとき、`mdmark build --keep-traces` と同じく、mdmark の名前・HTML のコメント・バージョン・mdmark 自身のライセンスの表記を残して書き出す<br>開発のときだけ使用する |
| `project_dir` | 必須 | `string` |  | 作業のフォルダの絶対パス。プラグインの PreToolUse のフックが `CLAUDE_PROJECT_DIR` の値を入れる<br>絶対パスで、そのフォルダがある<br>`tools/list` の `inputSchema` には出さず、サーバーの引数の検査だけが必須にする |

```json
{}
```

### レスポンス

| 名前 | 型 | 説明 |
| --- | --- | --- |
| `out` | `string` | 書き出した HTML の絶対パス |
| `docs` | `number` | 入れた文書の数 |
| `warnings` | `string[]` | `mdmark build` が標準エラーに出す警告の文（切れた参照など） |

```json
{"out": "/home/user/docs/dist/docs.html", "docs": 2, "warnings": []}
```

### エラー

| 名前 | 発生条件 | 内容 |
| --- | --- | --- |
| なし（正常終了） | まとめられた |  |
| ツールのエラー（設定に build が無い） | 設定に `build` が無い | 設定ファイルが無い・読み込めないとき、`include` に該当する文書が 0 件のとき、書き出せないときも、`mdmark build` が終了コード 1 で終わるときと同じ文でエラーにする |
| ツールのエラー（作業のフォルダが無い） | `project_dir` が無い、絶対パスでない、またはそのフォルダが無い | 内容の文に、`project_dir` が無いか違うことと、プラグインを入れたセッションから呼ぶことを記載する |

ツールの結果を `isError: true` にし、内容のテキストに `mdmark build` が標準エラーに出すのと同じ文を書き込む。

### 決まり

#### CLI との一致

同じ設定・索引・文書では、`mdmark build` と同じ中身の HTML を書き込む

#### 書き出す中身

プラグインに同梱した配布物を埋める。配布物のバージョンはプラグインのビルドで埋めた mdmark のバージョンと同じ

### 副作用

`build.out` の HTML を書き込む（あれば上書きする）

### 関連ページ

- [文書を1枚にまとめる](./書き出す/文書を1枚にまとめる.md)

## 設定と索引を点検する

`mdmark check` と同じ処理で、設定の構造・索引と文書のずれ・`build` の対象の有無・知らないマーカー・見つからないファイル・include のマーカーの取り込み先・図の部品の定義を点検し、ずれの一覧を返却する。`text` か `file` と `key` を指定したときは、`mdmark check --text`・`--file --key` と同じく、指定した Markdown を描いたときの記載の警告と図の定義のずれを返却する。

### リクエスト

<!-- table: {"kind": "data"} -->

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `config` | 任意 | `string` | なし（端末の設定と、`project_dir` から上のフォルダの `mdmark.config.yaml` を重ねる。端末の設定は `mdmark serve` のプロセスの環境変数で決定する） | 使用する設定ファイルのパス |
| `base` | 任意 | `string` | なし（`change_together` の修正漏れを確認しない） | 修正漏れの検査に比べる基準の git の ref。`mdmark check` の `--base` と同じ |
| `project_dir` | 必須 | `string` |  | 作業のフォルダの絶対パス。プラグインの PreToolUse のフックが `CLAUDE_PROJECT_DIR` の値を入れる<br>絶対パスで、そのフォルダがある<br>`tools/list` の `inputSchema` には出さず、サーバーの引数の検査だけが必須にする |
| `text` | 任意 | `string` | なし（設定と索引を点検する） | 点検する Markdown の文字列。`mdmark check` の `--text` と同じ<br>`base`・`file`・`key` と一緒に指定できない |
| `file` | 任意 | `string` | なし（設定と索引を点検する） | Markdown をキーの値に持つ YAML のファイルのパス（`project_dir` からの相対パスか絶対パス）。`mdmark check` の `--file` と同じ<br>`key` と一緒に指定する。`base`・`text` と一緒に指定できない |
| `key` | 任意 | `string` | なし | `file` の YAML の中で点検する文字列の値のキーのパス。`mdmark check` の `--key` と同じ<br>`file` と一緒に指定する |

<!-- /table -->

```json
{}
```

### レスポンス

| 名前 | 型 | 説明 |
| --- | --- | --- |
| `issues[].file` | `string` | ずれのあるファイル（設定ファイルのあるフォルダからの相対パス。`text` のときは `-`、設定ファイルが無いときは `project_dir` からの相対パス） |
| `issues[].where` | `string` | 行かキーのパス。無いときは空の文字列 |
| `issues[].kind` | [設定と索引を点検する](./CLI.mark.md#設定と索引を点検する)の「種類」の型 | ずれの種類。意味は『設定と索引を点検する』の「種類」 |
| `issues[].message` | `string` | 何が合わないかと修正方法の 1 文 |

```json
{"issues": [{"file": "index.yaml", "where": "docs[1].path", "kind": "missing_doc", "message": "`old.md` が見つかりません。文書を戻すか、索引の `docs[1]` を削除してください。"}]}
```

ずれがあることはツールのエラーにしない（`isError` を起動せず、`issues` に並べる）。並びは `mdmark check` の出力の行の並びと同じ。

### エラー

<!-- table: {"kind": "data"} -->

| 名前 | 発生条件 | 内容 |
| --- | --- | --- |
| なし（正常終了） | 点検できた。ずれの有無を問わない |  |
| ツールのエラー（設定ファイルが無い） | `config` のファイルが無いか、作業のフォルダと上のフォルダに `mdmark.config.yaml` が無い（`text`・`file` を指定し、`config` を指定しないときを除く） | 探した場所と `mdmark init` で配置できることを記載する。設定ファイルを YAML として読み込めないときも同じくエラーにし、読み込めない行を記載する |
| ツールのエラー（比べる基準を参照できない） | `base` を指定し、`mdmark check --base` が比べる基準を参照できないときと同じ条件 | `mdmark check` が標準エラーに出すのと同じ文を書き込む |
| ツールのエラー（作業のフォルダが無い） | `project_dir` が無い、絶対パスでない、またはそのフォルダが無い | 内容の文に、`project_dir` が無いか違うことと、プラグインを入れたセッションから呼ぶことを記載する |
| ツールのエラー（引数の組が誤り・ファイルを読み込めない・キーが無い） | `mdmark check` が引数の組の誤り・点検するファイルを読み込めない・キーが無いで終わるときと同じ条件 | `mdmark check` が標準エラーに出すのと同じ文を書き込む |
| ツールのエラー（git が上限まで終わらない） | `base` を指定し、git の 1 回の実行が設定の `timeouts.commandSec` を超えた | `mdmark check` が標準エラーに出すのと同じ文を書き込む |

<!-- /table -->

ツールの結果を `isError: true` にし、内容のテキストに `mdmark check` が標準エラーに出すのと同じ文を書き込む。

### 決まり

#### CLI との一致

同じ設定・索引・文書では、`issues` が `mdmark check` の出力の行と 1 対 1 に一致する

### 副作用

なし（設定・索引・文書を書き換えない）

### 関連ページ

- [点検する](./書き出す/点検する.mark.md)

## CSS のテンプレートの一覧を返却する

端末の設定のフォルダの CSS のテンプレートの索引を読み込み、テンプレートごとの名前・説明・タグ・CSS の絶対パスを返却する。

### リクエスト

| 名前 | 必須 / 任意 | 型 | 説明 |
| --- | --- | --- | --- |
| `project_dir` | 必須 | `string` | 作業のフォルダの絶対パス。プラグインの PreToolUse のフックが `CLAUDE_PROJECT_DIR` の値を入れる<br>絶対パスで、そのフォルダがある<br>`tools/list` の `inputSchema` には出さず、サーバーの引数の検査だけが必須にする |

```json
{}
```

### レスポンス

| 名前 | 型 | 説明 |
| --- | --- | --- |
| `templates` | `{ name: string; description: string; tags: string[]; path: string }[]` | 索引の行を索引の順に並べたもの。`path` は CSS の絶対パス。フォルダか索引が無ければ空の並び |

```json
{"templates": [{"name": "brand", "description": "見出しを社の色にする", "tags": ["見出し", "色"], "path": "/home/user/.config/mdmark/templates/css/brand.css"}]}
```

### エラー

| 名前 | 発生条件 | 内容 |
| --- | --- | --- |
| なし（正常終了） | 索引を読み込めた、またはテンプレートのフォルダか索引が無い |  |
| ツールのエラー（索引を読み込めない） | 索引が YAML として読み込めない、または索引のスキーマに合わない | 内容の文に、索引のパスと、読み込めない行か合わないキーと、修正方法を記載する |
| ツールのエラー（作業のフォルダが無い） | `project_dir` が無い、絶対パスでない、またはそのフォルダが無い | ほかのツールと同じ文 |

ツールの結果を `isError: true` にし、内容のテキストに、何が合わないかと修正方法を日本語の 1 文で記載する。

### 決まり

#### テンプレートのフォルダ

端末の設定のファイル（`MDMARK_CONFIG`、無ければ `${XDG_CONFIG_HOME:-~/.config}/mdmark/settings.yaml`）と同じフォルダの `templates/css/`。端末の設定のファイルが無くても、このフォルダを読み込む

#### 索引

テンプレートのフォルダの `templates.yaml`

### 副作用

なし（テンプレートのフォルダと索引を作らず、書き換えない）

### 関連ページ

- [MCPのツールを使用する](./ClaudeCodeで使用する/MCPのツールを使用する.md#css-のテンプレートを使用する)

## CSS のテンプレートを登録する

作業のフォルダの CSS を端末の設定のフォルダのテンプレートにコピーし、名前・説明・タグを索引に記載する。

### リクエスト

<!-- table: {"kind": "data"} -->

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `file` | 必須 | `string` |  | 登録する CSS のパス（`project_dir` からの相対パスか絶対パス）<br>拡張子が `.css` で、ファイルがある |
| `name` | 必須 | `string` |  | テンプレートの名前。索引の中で一意<br>英小文字・数字・`-` の 1〜64 文字で、英小文字か数字で始まる |
| `description` | 必須 | `string` |  | どんな外観にする CSS か・どんな文書に向くかの説明<br>空でない |
| `tags` | 任意 | `string[]` | `[]` | 探すときの単語<br>要素は空でない文字列 |
| `overwrite` | 任意 | `boolean` | `false` | 同じ名前のテンプレートがあるとき、CSS と索引の行を置き換えるか |
| `project_dir` | 必須 | `string` |  | 作業のフォルダの絶対パス。プラグインの PreToolUse のフックが `CLAUDE_PROJECT_DIR` の値を入れる<br>絶対パスで、そのフォルダがある<br>`tools/list` の `inputSchema` には出さず、サーバーの引数の検査だけが必須にする |

<!-- /table -->

```json
{"file": "brand.css", "name": "brand", "description": "見出しを社の色にする", "tags": ["見出し", "色"]}
```

### レスポンス

| 名前 | 型 | 説明 |
| --- | --- | --- |
| `name` | `string` | 登録した名前 |
| `path` | `string` | テンプレートのフォルダの CSS の絶対パス |
| `replaced` | `boolean` | 同じ名前のテンプレートを置き換えたか |

```json
{"name": "brand", "path": "/home/user/.config/mdmark/templates/css/brand.css", "replaced": false}
```

### エラー

<!-- table: {"kind": "data"} -->

| 名前 | 発生条件 | 内容 |
| --- | --- | --- |
| なし（正常終了） | 登録できた |  |
| ツールのエラー（同じ名前のテンプレートがある） | 索引に同じ `name` の行があり、`overwrite` が `true` でない | 内容の文に、同じ名前があることと、`overwrite` を `true` にすれば置き換えられることを記載する。CSS と索引を書き換えない |
| ツールのエラー（CSS が無い） | `file` のファイルが無い、または拡張子が `.css` でない | 内容の文に、無いパスか拡張子を記載する。何も書き換えない |
| ツールのエラー（引数が合わない） | `name` の文字・`description`・`tags` が制約に合わない | 内容の文に、合わない引数の名前と許可する値を記載する。索引を読み込まず、何も書き換えない |
| ツールのエラー（索引を読み込めない） | 既にある索引が YAML として読み込めない、またはスキーマに合わない | `list_templates` と同じ文。何も書き換えない |
| ツールのエラー（作業のフォルダが無い） | `project_dir` が無い、絶対パスでない、またはそのフォルダが無い | ほかのツールと同じ文 |

<!-- /table -->

ツールの結果を `isError: true` にし、内容のテキストに、何が合わないかと修正方法を日本語の 1 文で記載する。

### 決まり

#### テンプレートのフォルダと索引

`list_templates` と同じ

#### CSS のファイル名

テンプレートのフォルダの CSS は `{name}.css`。索引の `file` にこの名前を記載する

#### 書き込みの順

書き込む索引をスキーマで検査してから、CSS を書き込み、索引を書き込む。検査に通らなければ何も書き込まない。索引は同じフォルダの一時ファイルに書き込んでから rename で置き換える。索引の書き込みに失敗したら、記載した CSS を削除し（`overwrite` のときは元の中身に戻し）、エラーにする

#### 索引の並び

新規の名前は末尾に追加する。`overwrite` で置き換える行は元の位置のまま

### 副作用

テンプレートのフォルダに CSS を書き込み、索引に行を追加する（`overwrite` のときは同じ名前の CSS と行を置き換える）。フォルダと索引が無ければ作る

## CSS のテンプレートを配置する

選んだテンプレートの CSS を配置先のフォルダへコピーし、配置したパスと、設定の `theme` に記載する値を返却する。

### リクエスト

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `name` | 必須 | `string` |  | 配置するテンプレートの名前 |
| `dir` | 任意 | `string` | なし（`project_dir` から上へ探して最も近い `mdmark.config.yaml` のフォルダ） | 配置先のフォルダ（`project_dir` からの相対パスか絶対パス）<br>フォルダがある |
| `overwrite` | 任意 | `boolean` | `false` | 配置先に同じ名前のファイルがあるとき、置き換えるか |
| `project_dir` | 必須 | `string` |  | 作業のフォルダの絶対パス。プラグインの PreToolUse のフックが `CLAUDE_PROJECT_DIR` の値を入れる<br>絶対パスで、そのフォルダがある<br>`tools/list` の `inputSchema` には出さず、サーバーの引数の検査だけが必須にする |

```json
{"name": "brand"}
```

### レスポンス

| 名前 | 型 | 説明 |
| --- | --- | --- |
| `path` | `string` | 配置した CSS の絶対パス（`{配置先}/{name}.css`） |
| `theme` | `string \| undefined` | 設定の `theme` に記載する値。基準の設定ファイル（[基準の設定ファイル](./MCP.mark.md#基準の設定ファイル)）のフォルダから `path` への相対パスで、`./` で始まる（基準の設定ファイルは配置先か、その上のフォルダにある）。基準の設定ファイルが無ければ返却しない |
| `replaced` | `boolean` | 配置先の同じ名前のファイルを置き換えたか |

```json
{"path": "/home/user/repo/brand.css", "theme": "./brand.css", "replaced": false}
```

### エラー

<!-- table: {"kind": "data"} -->

| 名前 | 発生条件 | 内容 |
| --- | --- | --- |
| なし（正常終了） | 配置できた |  |
| ツールのエラー（テンプレートが無い） | 索引に `name` の行が無い（フォルダか索引が無いときを含む） | 内容の文に、名前と、`list_templates` で名前を確認できることを記載する |
| ツールのエラー（テンプレートの CSS が無い） | 索引に `name` の行があり、テンプレートのフォルダに行の `file` の CSS が無い | 内容の文に、テンプレートの名前と CSS のパスと、`add_template` でもう一度登録するか索引の行を削除することを記載する。配置先を書き換えない |
| ツールのエラー（配置先に同じ名前の CSS がある） | 配置先に `{name}.css` があり、中身がテンプレートと違い、`overwrite` が `true` でない | 内容の文に、配置先のパスと、`overwrite` を `true` にすれば置き換えられることを記載する。配置先を書き換えない |
| ツールのエラー（配置先の設定ファイルが無い） | `dir` を省き、`project_dir` とその上のフォルダに `mdmark.config.yaml` が無い（`dir` を指定したときは、基準の設定ファイルが無くても配置し、`theme` を返却しない） | 内容の文に、設定ファイルが無いことと、`dir` を指定するか `mdmark init` で設定ファイルを配置できることを記載する |
| ツールのエラー（配置先が無い） | `dir` のフォルダが無い | 内容の文に、無いパスを記載する |
| ツールのエラー（索引を読み込めない） | 索引が YAML として読み込めない、またはスキーマに合わない | `list_templates` と同じ文 |
| ツールのエラー（作業のフォルダが無い） | `project_dir` が無い、絶対パスでない、またはそのフォルダが無い | ほかのツールと同じ文 |

<!-- /table -->

ツールの結果を `isError: true` にし、内容のテキストに、何が合わないかと修正方法を日本語の 1 文で記載する。

### 決まり

#### テンプレートのフォルダと索引

`list_templates` と同じ

#### 基準の設定ファイル

`dir` を指定したときは `dir` から、省いたときは `project_dir` から上へ探して最初に見つかった `mdmark.config.yaml`（`loadLayeredConfig` の `nearest` と同じ探し方）。`dir` を省いたときの配置先はこのファイルのフォルダ

#### 設定ファイル

設定の `theme` を書き換えない。`theme` に記載するのは呼んだ側

#### 同じ中身

配置先に同じ名前で同じ中身のファイルがあるときは、エラーにせず書き換えずに返却する（`replaced` は `false`）

### 副作用

配置先のフォルダに CSS を書き込む（`overwrite` のときは同じ名前の CSS を置き換える）。設定ファイルとテンプレートのフォルダは書き換えない
