<!-- このページは npm run docs:reference が設計書から生成する。直接編集せず、設計書を修正して再実行する -->

# CLI

コマンド・引数・出力・終了コードの一覧

どのコマンドも `npx github:shuhei1101/mdmark#v{バージョン} {コマンド}` で呼ぶ。
`{バージョン}` は使用するバージョンの `{MAJOR}.{MINOR}.{PATCH}`。
develop の最新を使用するときは、`v{バージョン}` の代わりに `develop` を指定する（`npx github:shuhei1101/mdmark#develop {コマンド}`）。
npm のパッケージを取得してある場合は、`npx --no -- mdmark {コマンド}` でも呼べる（[`npm install` で取得する](./導入/配布物を読み込む.md#npm-install-で取得する)）。
CLI を含まないバージョンの npm のパッケージでは起動しないため、`npx github:shuhei1101/mdmark#v{バージョン}` で呼ぶ。
`npx github:shuhei1101/mdmark#{参照} --version` は、呼んだ CLI に埋めたバージョンを出す（develop のビルドは `v{MAJOR}.{MINOR}.{PATCH}+develop.{短縮 SHA}`）。
Node 24 以降で動く。
`export`・`export-markdown`・`build`・`check` は、端末の設定と、`--config` で指した設定ファイルか今のフォルダから上のフォルダの `mdmark.config.yaml` を重ねて読み込む（[設定を重ねて読み込む仕組み](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)）。
`upgrade` は、`--config` で指した設定ファイルか、今のフォルダから上へ最初に見つかった `mdmark.config.yaml` だけを書き換える。
`--settings` を指定すると端末の設定だけを書き換える。
設定のキーは [設定](./設定.mark.md)。

## 一覧

<!-- table: {"kind": "data"} -->

| 名前 | コマンド | 説明 |
| --- | --- | --- |
| [雛形を配置する](#雛形を配置する) | `mdmark init` | 設定・利用側の CSS・索引・拡張の雛形をフォルダに配置する |
| [文書を HTML に書き出す](#文書を-html-に書き出す) | `mdmark export` | Markdown を 1 つ、CDN を読み込まない 1 枚の HTML に書き出す |
| [文書を Markdown に書き出す](#文書を-markdown-に書き出す) | `mdmark export-markdown` | mdmark の文書を 1 つ、純粋な Markdown（GFM と Mermaid）と、図の SVG に書き出す |
| [複数の文書を 1 枚の HTML にまとめる](#複数の文書を-1-枚の-html-にまとめる) | `mdmark build` | 設定の `build` で決めた文書を、文書を行き来できる 1 枚の HTML にまとめる |
| [設定と索引を点検する](#設定と索引を点検する) | `mdmark check` | 設定の構造・索引と文書のずれ・`build` の対象の有無を点検する |
| [バージョンを上げる](#バージョンを上げる) | `mdmark upgrade` | 手元のバージョンから呼んだ CLI のバージョンまでの移行の手順をバージョンの順に適用し、その範囲の変更履歴を出す |
| [MCP サーバーを起動する](#mcp-サーバーを起動する) | `mdmark serve` | Claude Code のプラグインがつなぐ MCP の常駐サーバーを、127.0.0.1 の HTTP で起動する |

<!-- /table -->

## 雛形を配置する

文書の作成者が、設定・利用側の CSS・索引・拡張の雛形をフォルダに配置する。雛形の原本はリポジトリの `templates/` に配置し、既にあるファイルは上書きしない。

| 名前 | 型 | 説明 |
| --- | --- | --- |
| 標準出力 | `string` | 配置したファイルと、既にあり配置しなかったファイルの行を、雛形の順に出す<br>配置したファイルの行（`配置した: {パス}`）と、既にあって配置しなかったファイルの行（`配置しなかった（既にある）: {パス}`）を、雛形の並びで 1 行ずつ出す。パスは配置先のフォルダからの相対パス |
| 終了コード | `0 \| 1` | 配置できたら（配置しなかったファイルがあっても）0、書き込めなかったら 1 |

```text
配置しなかった（既にある）: mdmark.config.yaml
配置した: theme.css
配置した: index.yaml
配置した: extensions/example.ts
配置した: tsconfig.json
配置した: package.json
```

### 使用方法

```bash
npx github:shuhei1101/mdmark#v{バージョン} init [{配置先のフォルダ}] [--js]
```

### 引数

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| {配置先のフォルダ} | 任意 | `string` | `.`（今のフォルダ） | 雛形を配置するフォルダ<br>無ければ作る |
| `--js` | 任意 | `boolean` | false（TypeScript の拡張の雛形を配置する） | 拡張の雛形を JavaScript で配置する<br>`package.json` を配置せず、`tsconfig.json` は JavaScript を点検するものを配置する |

### 終了コード

| 名前 | 発生条件 |
| --- | --- |
| なし（正常終了） | 無い雛形を全て記載した（既にあるファイルは配置せずに一覧に出す）。終了コード 0 |
| 記載できない（終了コード 1） | 配置先のフォルダを作れない、またはファイルを書き込めない。標準エラーに書き込めなかったパスと修正方法の 1 文を出す。記載できたファイルは残す |

### 決まり

#### 配置する雛形

- `mdmark.config.yaml`（`version`・`index`・`theme`・`build` を記載した設定）・`theme.css`（CSS 変数を上書きする例）・
  `index.yaml`（文書と用語が 0 件の索引）・`extensions/example.ts`（`registerExtension` に指定する拡張を既定の export にする例）・`tsconfig.json`・
  `package.json`（拡張の型の検査と JavaScript への変換のコマンド）。
  `--js` のときは、`extensions/example.js`（先頭に `// @ts-check` を配置し、
  JSDoc の `@type` で `../mdmark/index.js` の `MdmarkExtension` を付けた同じ例）と、
  JavaScript を変換せずに点検する `tsconfig.json`（`allowJs`・`checkJs`・`noEmit`・`strict` で `extensions` を含める）を配置し、
  `package.json` を配置しない

#### 上書き

既にあるファイルは中身を読み込まず、配置せずに一覧に出す。上書きの指定は持たない

#### 配置した設定と索引の構造

配置した `mdmark.config.yaml` と `index.yaml` は、`schemas/mdmark.config.schema.json` と `schemas/mdmark.index.schema.json` に合う

#### 動く Node のバージョン

Node 24 以降

#### 設定のバージョン

- 配置する `mdmark.config.yaml` の `version` は、ビルドが呼んだ CLI に埋めたバージョン
- `templates/mdmark.config.yaml` の `version` の値を配置するときに置き換える
- 埋めたバージョンが `+develop.` を含む develop のビルドのときは `develop` にする

### 副作用

配置先のフォルダに、無い雛形のファイルとフォルダを書き込む

### 関連ページ

- [雛形を配置する](./書き出す/雛形を配置する.md)

## 文書を HTML に書き出す

文書の作成者が Markdown を 1 つ、配布物・利用側の CSS・外部ライブラリのモジュール・拡張・画像を埋めた 1 枚の HTML に書き出す。開いた HTML は `mount` で文書を描き、外へ要求しない。

| 名前 | 型 | 説明 |
| --- | --- | --- |
| 標準出力 | `string` | `書き出した: {出力のパス}` の 1 行 |
| 標準エラー | `string` | 警告 1 つを 1 行（`警告: {ファイル}: {内容}`）で並べる<br>読み込めない画像・動画・音声・モジュール・拡張・`theme`、知らない `colorTheme` の名前、埋めずに残した絶対 URL の画像・動画・音声 |
| 終了コード | `0 \| 1` | 書き出したら（警告があっても）0、書き出せなかったら 1 |
| 出力の HTML | ファイル | 配布物・設定・描いた結果・純粋な Markdown を埋めた、1 枚で完結する HTML<br>・配布物の CSS・`theme` の CSS・配布物の JavaScript・まとめたモジュールと拡張・書き出すときに描いた文書の結果と純粋な Markdown・設定・索引・参照の表を埋めた 1 枚の HTML<br>・元の Markdown と取り込む文書の本文は埋めない<br>・起動の処理と埋めるモジュール・拡張をまとめた 1 つのスクリプトを `script` 要素で直接動かす<br>・開くと、読み込み済みのモジュールを外部ライブラリ・部品・色分けの読み込みに指定し、埋めた拡張を `registerExtension` で登録してから、埋めた描いた結果を `mount` の `rendered`、純粋な Markdown を `pureMarkdown` に指定して文書を描く<br>・`blob:` URL と動的 `import()` を使用しない<br>・`--keep-traces` が無ければ、[mdmark の痕跡](./CLI.mark.md#mdmark-の痕跡)のとおり隠す |

```text
書き出した: docs/使用方法/guide.html
```

```text
警告: docs/使用方法/guide.md: 画像 `img/missing.png` を読み込めません。パスを修正するか画像を配置してください。
```

### 使用方法

```bash
npx github:shuhei1101/mdmark#v{バージョン} export {文書} [--out {出力}] [--config {設定ファイル}] [--keep-traces]
```

### 引数

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 | 例 |
| --- | --- | --- | --- | --- | --- |
| {文書} | 必須 | `string` |  | 書き出す Markdown のパス | docs/使用方法/guide.md |
| `--out` | 任意 | `string` | 文書と同じフォルダの、拡張子を `.html` に替えたパス | 書き出す HTML のパス<br>親のフォルダが無ければ作り、同じパスのファイルがあれば上書きする |  |
| `--config` | 任意 | `string` | なし（端末の設定と、今のフォルダから上のフォルダの `mdmark.config.yaml` を重ねる。[設定を重ねて読み込む](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)を `purpose: export` で呼ぶ） | 使用する設定ファイルのパス<br>指定した場合は上のフォルダを探さず、このファイルと端末の設定のみを重ねる |  |
| `--keep-traces` | 任意 | `boolean` | なし（[mdmark の痕跡](./CLI.mark.md#mdmark-の痕跡)のとおり隠して書き出す） | 開発のときに、mdmark の名前・HTML のコメント・バージョン・mdmark 自身のライセンスの表記を残して書き出す<br>値を取らないフラグ |  |

### 終了コード

| 名前 | 発生条件 |
| --- | --- |
| なし（正常終了） | HTML を書き込んだ（読み込めなかったものは警告に出す）。終了コード 0 |
| 設定ファイルの誤り（終了コード 1） | ・設定ファイルが無い・読み込めない・Schema に合わない（空の設定ファイルを含む）。重ねた設定ファイル（端末の設定を含む）のどれかが読み込めない・Schema に合わないときも同じ<br>・標準エラーに原因と修正方法の 1 文を出す。Schema に合わないときは `mdmark check` でどこが合わないかを確認できることを記載する |
| 文書を読み込めない（終了コード 1） | `{文書}` のファイルが無い・読み込めない。標準エラーにパスと修正方法を出す |
| 出力先へ書き込めない（終了コード 1） | 出力のパスか、動画・音声のコピー先の `_files/` へ書き込めない（親がファイル・同じ名前のファイルがある・権限が無い）。標準エラーに書き込めなかったパスと修正方法を出す。HTML はどこにも記載しない |

### 決まり

#### 外部への要求

開いてから描き終えるまでに、ページ自身・`_files/` の下にコピーした動画と音声と画像の `data:` のほかへ要求しない

#### まとめるスクリプト

- 起動の処理を起点にし、ビューの部品・色分けの本体と言語は静的な `import` で、拡張と外部ライブラリのモジュールはリテラルの動的 `import()` を返却する関数で取り込み、
  分割せずに 1 つの ES モジュールにまとめ（リテラルとパターンの動的 `import()` は同じスクリプトに取り込む）、`src` を持たない `<script type="module">` に入れる
- 文書にマーカーが無い部品・外部ライブラリと、届かない・まとめられないモジュールは取り込まず、開いたときそのマーカーの場所に通知ブロックを出す
- 起動の処理は拡張と外部ライブラリを 1 つずつ `try` で囲んで評価し、評価で例外を投げたものは飛ばして、ほかの拡張の登録と描画を続ける
- まとめた後に動的 `import()` が残る拡張・外部ライブラリ（変数を指定する `import()` を含む）は埋めたうえで警告に出す

#### 埋める外部ライブラリ

- 文書にマーカーがある外部ライブラリだけを、既定の対応表に設定の `libraries` を重ねた URL から読み込む
- そのモジュールが import する先も含めて、[まとめるスクリプト](./CLI.mark.md#まとめるスクリプト)の 1 つのスクリプトにまとめる
- 相対パスの URL は、その値を記載した設定ファイルのフォルダを基準に読み込む
- 届かない・まとめられないものは埋めず警告に出し、開いたときそのマーカーの場所に通知ブロックを出す

#### 埋める拡張

- 設定の `extensions` のモジュールを、`load` の中で動的 `import()` で読み込む先も含めて[まとめるスクリプト](./CLI.mark.md#まとめるスクリプト)
  の 1 つのスクリプトにまとめて埋める（TypeScript は JavaScript に変える）
- 読み込めない・まとめられないものは埋めず警告に出す

#### 埋める画像

- 文書が相対パスで指す画像（GIF・テーマごとの画像・動画の `poster` を含む）を、[アセットのルート](./CLI.mark.md#アセットのルート)のとおりに探して読み込み、`data:` URL に替える（フラグメントは `data:` URL の後ろに残す）
- 読み込めない画像は記載したまま残して警告に出す
- 絶対 URL の画像は読み込まずに記載したまま残し、開いたときに外へ要求することを警告に出す

#### 利用側の CSS

設定の `theme` の CSS を配布物の CSS の後に埋める。読み込めないときは埋めず警告に出す

#### 索引と参照の表

- 設定に `index` があるとき、索引と、索引の `docs` の文書を読み込み、
  それらと書き出す文書の先頭のフロントマターの中身を YAML として解析した値（`frontmatter`。解析できない文書は入れない）も指定して `collectReferences` で作った参照の表を埋め、
  索引に書き出す文書があればその `id` を `mount` の `docId` に指定する
- 読み込めない索引の文書は飛ばして警告に出す

#### 文書間のリンク

記載したままの `href` で残す。警告には出さない

#### スクリプト

- 文書に記載したスクリプトは `mount` のサニタイズで落とし、実行しない（`html-scripts` がオンの文書の範囲の `ts`・`js` は[範囲のスクリプト](./CLI.mark.md#範囲のスクリプト)のとおり動かす）
- 埋める文字列は `</script>` を含んでも HTML の `script` 要素を閉じないように記載する

#### 書き出した HTML のサイズ

- 制限なし

#### 動く Node のバージョン

Node 24 以降

#### 開くブラウザ

Chrome 99・Firefox 98・Safari 16.4 以降

#### ツールチップを出す場所

- 設定の `tooltips.placement` と `tooltips.diagramPlacement` を、`features` と同じく埋める設定にコピーして `mount` の `config` に指定する
- 無いキーは写さず、`mount` の既定（`placement` は `top`、`diagramPlacement` は `bottom`）に任せる
- `top`・`bottom` 以外の値は設定ファイルの誤り（終了コード 1）にする

#### 埋める色分け

- 機能 `syntax` がオンのとき、文書のコードブロックの情報文字列から色分けの対象の言語を取得し（`mount` と同じ対応表で、`dockerfile`・`diff` とその別名を含む。言語は情報文字列の最初の `:` の前。
  文書の `<!-- features: {"syntax": false} -->` の文書は取得しない）、
  設定の `syntax.url`（無ければ既定の jsDelivr の URL）の本体と使用する言語のモジュールだけを[まとめるスクリプト](./CLI.mark.md#まとめるスクリプト)の 1 つのスクリプトにまとめて埋める。
  開いたときは `mount` が埋めたモジュールから色分けし、埋めなかった言語は読み込みに行かず色分けせずに残す。相対パスの `syntax.url` は、その値を記載した設定ファイルのフォルダを基準に読み込む。
  届かないモジュールは埋めず警告に出す（書き出しは止めない）

#### 埋める mermaid

- 機能 `mermaid` がオンで、文書に mermaid のコードブロック（[mermaid のコードブロック](./API.mark.md#mermaid-のコードブロック)。map が描けない種類を含む）があるときだけ、
  設定の `mermaid.url`（無ければ既定の jsDelivr の URL）のモジュールを、それが読み込む chunk ごと[まとめるスクリプト](./CLI.mark.md#まとめるスクリプト)の 1 つのスクリプトにまとめて埋める。
  開いたときは `mount` が埋めたモジュールで図にし、URL を読み込まない。相対パスの `mermaid.url` は、その値を記載した設定ファイルのフォルダを基準に読み込む。
  届かないときは埋めず警告に出す（書き出しは止めない）。設定の `mermaid.theme`・`mermaid.themeVariables` は `features` と同じく埋める設定に写す

#### 右側の目次の出し方

- 設定の `side-toc` を、`features` と同じく埋める設定にコピーして `mount` の `config` に指定する
- 無いときは写さず、`mount` の既定（`hover`）に任せる
- `mode` が `hover`・`fixed` 以外の値は設定ファイルの誤り（終了コード 1）にする

#### エイリアス

- 設定に `aliases` があるとき、[設定と索引を点検する](./CLI.mark.md#設定と索引を点検する)のエイリアスの点検と同じく行の `paths` の YAML を読み込んで `buildAliases` に指定し、
  返った `aliases`（`env` を含まない）を埋めて `mount` の `aliases` に指定する
- 返った `problems` と、該当するファイルが無い行・読み込めないファイルは警告（`警告: {ファイル}:{場所}: {種類}: {内容}`。場所が空の場合は `警告: {ファイル}: {種類}: {内容}`）に出し、
  終了コードは 0 のまま

#### 選ぶテーマ

- 設定の `colorTheme` と `colorScheme` を、`tooltips.placement` と同じく埋める設定にコピーして `mount` の `config` に指定する
- 無いときは写さず、`mount` の既定（`dev-swiss`）に任せる
- 知らないテーマの名前もコピーしたうえで、標準エラーに `警告: {設定ファイル}: 不明なテーマ名 {名前} です。既定の dev-swiss で描画します。` を出す（終了コードは 0 のまま）

#### 部品の文言

- 設定の `labels` を、`tooltips.placement` と同じく埋める設定にコピーして `mount` の `config` に指定する
- 無いときは写さず、`mount` の既定に任せる
- `labels` がマップでない、または `labels.paramCopy` が空でない文字列でないときは設定ファイルの誤り（終了コード 1）にする

#### アセットのルート

文書が相対パスで指す画像・動画・音声・`poster` は、文書のフォルダを基準に探し、無ければ設定の `assets.root` を基準に同じ相対パスで探す。`src` のクエリとフラグメントは探すときに除外し、書き出す値に残す

#### コピーする動画と音声

文書が相対パスで指す動画・音声（拡張子の一覧は[動画と音声](./API.mark.md#動画と音声)）を、出力の HTML と同じフォルダの `{出力のファイル名から拡張子を除いた名前}_files/` へコピーし、
文書の Markdown の `src` をそのコピーへの HTML からの相対パスに替える。
コピー先の中のパスは、設定ファイルのフォルダ（設定ファイルが無ければ文書のフォルダ）からの相対パスにする。
そのフォルダの外にあるファイルは `_files/external/{ファイル名}` にし、名前が重なれば `-1`・`-2` を付ける。
同じファイルは 1 回だけコピーする。
コピーは HTML を書き込む前に行い、`_files/` を作れない・記載できないときは「出力先へ書き込めない」で終え、HTML を書き込まない。
前の書き出しが残した `_files/` の中の、今回コピーしないファイルは削除しない。
読み込めない動画・音声は記載したまま残して警告に出す。
添付のファイルはコピーせず、記載したままのリンクで残す

#### 書き出しの機能のオン・オフ

設定の `features` で `images` か `media` をオフにした文書も、画像の埋め込みと動画・音声のコピーは同じく行う

#### 範囲のスクリプト

- 設定と文書のマーカーで `html-scripts` がオンの文書の、`<!-- html -->` の範囲の `ts`・`js` を esbuild で CommonJS に変え（`ts` は型を削除する）、
  範囲のコードの文字から既定のエクスポートの関数を参照する表として[まとめるスクリプト](./CLI.mark.md#まとめるスクリプト)の 1 つのスクリプトに加える。
  開くと起動の処理がその表を `mount` の範囲のスクリプトの処理に指定し、変換のライブラリ（`html-scripts.url`）を読み込まずに動かす。
  esbuild が変換できない範囲はまとめずに警告に出し、開いたときその範囲の前に記載の警告を出す。`blob:` URL と動的 `import()` は使用しない

#### 埋める取り込み

- 文書の include のマーカーの取り込み先を、[取り込み](./API.mark.md#取り込み)と同じパスの解き方でファイルから読み込み（取り込んだ文書の中のマーカーもたどり、
  同じファイルは 1 回だけ読み込む）、キーを書き出す文書のフォルダからのパスにした取り込む文書の表を、[埋める本文](./CLI.mark.md#埋める本文)の描画と純粋な Markdown への変換の `includes` に指定する（表は埋めない）
- 読み込むのは設定ファイルのフォルダ（設定ファイルが無ければ文書のフォルダ）の中のファイルだけで、その外を指すパスと読み込めないファイルは表に入れず、警告に出す（書き出しは止めない。開いたときはそのマーカーの場所に記載の警告が出る）
- 文書の `<!-- features: {"include": false} -->` の文書は読み込まない

#### 埋めるアイコン

- 文書（取り込む文書を含む）の `icon:` と、map の図のアイコン（flowchart の `@{ icon }`・architecture-beta のアイコンを対応表で Lucide にした名前・分岐のアイコン・
  設定の `map.kinds` のアイコン）のうち配布物にまとめていない名前の IconNode を、依存の lucide から取り出して `icons` として埋め、開いたとき jsDelivr を読み込まない。
  lucide に無い名前は埋めず警告に出し（書き出しは止めない）、開いたときはその場所を行内のコードのままにして記載の警告を配置する。
  `icons` を埋める `script` の直前に、次の HTML の注釈を 1 行置く（埋める名前が無いときは配置しない。隠す書き出しでは、同じ文をまとめたスクリプトの先頭の `/*! … */` に配置する）

  ```html
  <!-- lucide {バージョン} - ISC License (c) Lucide Contributors / MIT License (c) 2013-present Cole Bemis -->
  ```

#### map の設定

- 設定の `map` を、`tooltips.placement` と同じく埋める設定にコピーして `mount` の `config` に指定する
- 無いときは写さず、`mount` の既定に任せる
- `map` がマップでないときは設定ファイルの誤り（終了コード 1）にする
- 記載できる値に無い値（`node_fit` の知らない値・`url_state` が真偽値でない・知らない形・模様・太さ・矢じり・色の名前・`packets` の知らない塗り方と色合い）は書き出しを止めずにコピーし、
  `mount` が無視して既定にする（`mdmark check` が `schema` のずれにする）
- Lucide に無いアイコンの名前はコピーし、`mount` が無視する（`mdmark check` が `map_unknown_icon` にする）

#### mdmark の痕跡

`--keep-traces` が無いとき、組み立てた HTML の全体に次を適用してから書き込む。
(1) 埋め込みの JSON を除く HTML・CSS（配布物と `theme`）・まとめたスクリプト（拡張・範囲のスクリプトを含む）から、HTML のコメントと `:root{--mdmark-version:…}` の宣言を削除する。
まとめたスクリプトの `/*! … */` のライセンスの注釈は残す。
(2) その全体（`<title>` の中身と、まとめたスクリプトの範囲のスクリプトの表の鍵を除く）と、
埋め込みの JSON の利用者が記載した値（`docs[].title`・`docs[].path`・`docs[].rendered.html`・`docs[].pureMarkdown`・`index`・`references`・
`aliases`・`entry`・画像の `data:` URL の `assets`）を除く値で、単語の一部として出る `mdmark` を、
大文字・小文字の形を保って別名 `zq` へ置き換える（`#mdmark-payload` の `id` を含む）。
(3) 埋める本文の HTML（`docs[].rendered.html`）では、
要素名・属性名・`class` と `id` と `data-*` の属性の値・文書の中の `id` を指す `href="#…"`・`aria-*`（`aria-describedby`・`aria-details`・
`aria-controls`・`aria-labelledby`・`aria-owns`・`aria-flowto`・`aria-activedescendant`・`aria-errormessage`。
`aria-label` などの文字の `aria-*` は置き換えない）・`for`・`headers` の属性の値・`style` の属性の CSS 変数の名前・`mdmark-asset:` の `mdmark` と、
テキストのノードのうちコードの例の部品の要素名（`&lt;mdmark-`・`&lt;/mdmark-`）の `mdmark` だけを別名へ置き換え、ほかのテキストのノードと、
それ以外の `href`・`src`・`alt`・`title` の属性の値は置き換えない。HTML のコメントは削除する。純粋な Markdown（`docs[].pureMarkdown`）は置き換えない。
範囲のスクリプトの表の鍵（範囲のコードの文字）は元の文書から取り出し、鍵から変換したコードには (2) を適用する。範囲のスクリプトの `template` の中のテキストは置き換えないため、開いたときに描いた範囲のコードと一致する。
開いた文書の DOM にコメントのノードを残さない。
同梱する第三者のライブラリのライセンスの表記は、HTML のコメントでない形で残す

#### ページのタイトル

`<title>` は、参照の表の `docs` に書き出す文書があればその `title`、
無ければ文書の先頭のフロントマターの使用できる `title`（[フロントマターのメタデータ](./API.mark.md#フロントマターのメタデータ)と同じ判定）、無ければ本文の最初の h1、無ければ拡張子を除いたファイル名

#### 埋める本文

書き出す文書を、開いたときに `mount` に指定する設定・索引・`docId`・参照の表・エイリアス・取り込む文書の表・アイコン・文書のパス（`path`。
設定ファイルのフォルダからの相対パス）と同じ値で `render` と同じ処理にかけ、
本文の HTML・機能のオン・オフ・ページの設定・操作できる部品の定義（`paramDefinitions`）・範囲の拡張のマーカーの部品の定義（`extensionDefinitions`）
を `docs[].rendered` として埋める（記載の警告の一覧と注記の ID は埋めない）。
同じ文書を `toPureMarkdown` に `config`・`index`・`docId`・`includes` を指定して変換した純粋な Markdown を `docs[].pureMarkdown` として埋める。
開いた HTML の「Markdown でコピー」「Markdown でエクスポート」は、この純粋な Markdown を使用する。
元の Markdown（`docs[].markdown`）と取り込む文書の表（`includes`）は埋めない。
描く前に、画像の `data:` URL への置き換えと動画・音声の `src` のコピーへの置き換えを Markdown に適用する。
外部ライブラリと拡張のマーカーは、`render` が描くマーカーの場所の要素（引数を属性に持つ）のまま埋め、開いたときに埋めたモジュールで描く

#### 文書のキー

- 開いたときに、文書のパス（[埋める本文](./CLI.mark.md#埋める本文)の `path` と同じ値）を `mount` の `documentKey` に指定し、
  読者が変えた部品の状態を同じタブで開き直したときに戻す（[文書のキーで状態を保つ](./API.mark.md#文書のキーで状態を保つ)）

#### モジュールの取得を待つ上限

- 埋めるモジュール（外部ライブラリ・色分け・mermaid と、それらと拡張が import する先）を URL から取得する要求は、1 回ごとに重ねた設定の `timeouts.moduleSec`（既定 60 秒）を上限にし、
  本文を読み終えるまでにかける
- 超えたら要求を打ち切り、届かないモジュールと同じく埋めずに警告に出して書き出しを続ける
- 警告の文に、上限の秒数と `timeouts.moduleSec` を含める
- 同じ URL は再度要求しない

### 副作用

- 出力のパスに HTML を書き込む（既にあれば上書きする）
- 文書が指す動画・音声を、出力の隣の `_files/` のフォルダへコピーする（同じ名前のファイルは上書きする）
- 文書が使用する外部ライブラリの設定の `libraries` の URL の先と、そのモジュールが import する先を読み込む
- 色分けの対象のコードブロックがあるとき、`syntax.url` の先の core と、使用する言語のモジュールを読み込む

### 関連ページ

- [文書を書き出す](./書き出す/文書を書き出す.mark.md)

## 文書を Markdown に書き出す

mdmark の文書を、純粋な Markdown と、`chart`・`param`・HTML ごとの SVG に書き出す。書き出したものは、ほかのファイルを参照しない

| 名前 | 型 | 説明 |
| --- | --- | --- |
| 標準出力 | `string` | `書き出した: {Markdown のパス} （SVG {件数} 件）` の 1 行 |
| 標準エラー | `string` | 取り除いた中身の警告を 1 件 1 行で出す。終了コード 1 のときは、原因と修正方法<br>取り除いた中身の警告（`toPureMarkdown` の `warnings` と、`https` の画像・読み込めない画像・読み込めない拡張）を 1 件 1 行（`警告: {内容}`）。終了コード 1 のときは原因と修正方法 |
| 終了コード | `0 \| 1` | 書き出せたら 0、それ以外は 1 |
| 出力の Markdown | ファイル | `{出力のフォルダ}/{名前}.md`。`toPureMarkdown` の `markdown` |
| 出力の SVG | ファイル | `{出力のフォルダ}/images/figure-{番号}.svg`。番号は `figure.index` |

### 使用方法

```bash
npx github:shuhei1101/mdmark#v{バージョン} export-markdown {文書} [--out {出力のフォルダ}] [--config {設定ファイル}]
```

### 引数

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| {文書} | 必須 | `string` |  | 書き出す Markdown のパス |
| `--out` | 任意 | `string` | なし（文書と同じフォルダの `{名前}-markdown/`。`{名前}` は文書のファイル名から `.mark.md`・`.md` を除いたもの） | 書き出すフォルダのパス。無ければ作る |
| `--config` | 任意 | `string` | なし（`mdmark export` と同じく、端末の設定と、今のフォルダから上のフォルダの `mdmark.config.yaml` を重ねる） | 使用する設定ファイルのパス<br>指定した場合は上のフォルダを探さず、このファイルと端末の設定のみを重ねる |

### 終了コード

| 名前 | 発生条件 |
| --- | --- |
| なし（正常終了） | 書き出せた |
| 設定ファイルの誤り（終了コード 1） | 設定ファイルが無い・読み込めない・Schema に合わない。`mdmark export` と同じ文を標準エラーに出す |
| 文書を読み込めない（終了コード 1） | `{文書}` のファイルが無い・読み込めない。標準エラーにパスと修正方法を出す |
| 出力先へ書き込めない（終了コード 1） | 出力のフォルダのパスがファイルを指す、または作れない・書き込めない。標準エラーに書き込めないパスと修正方法（`--out` で別のフォルダを指定する）を出す |

### 決まり

#### 変換

`toPureMarkdown` で変換し、`figure` に SVG を作って画像のリンクを返却する関数を指定する。設定の `extensions` の拡張を登録してから変換する

#### 図の場所の Markdown

- `chart`・`param` は、タイトルの太字の行・画像のリンク・凡例の系列の名前の箇条書き（系列が 2 つ以上のとき）にする
- 埋め込んだ HTML は画像のリンクだけにする
- 画像のリンクは出力の Markdown からの相対パス `images/figure-{番号}.svg`、代替の文字はタイトル（無ければ `図 {番号}`）

#### SVG の作り方

- `figure.html` の図の部品の SVG を取り出し、埋め込んだ HTML は `foreignObject` に包む。
  配布物の CSS のうち図の中のクラスとタグに該当する規則だけを、明るい配色の値で SVG の `style` に埋め、不透明の背景を敷く

#### SVG の参照

- SVG の `href`・`src`・`url(` は `data:` と SVG の中の `#` で始まる参照だけにする
- 埋め込んだ HTML の相対パスの画像は `data:` の URL で埋め、`https` の画像は取り除いて警告に出す

#### 外部への要求

書き出しの間に外へネットワークの要求をしない

#### 書き込みの順

変換と SVG を全て作ってから書き込む。前の書き出しが残した `images/` は、空にしてから書き込む。出力のフォルダへ書き込めないと分かったら、何も書き込まずに終了コード 1 で終える

#### 動く Node のバージョン

`mdmark export` と同じ

#### 取り込み

include のマーカーの取り込み先は、`mdmark export` と同じく設定ファイルのフォルダの中から読み込んで `toPureMarkdown` の `includes` に指定する。取り込めないマーカーは取り除き、警告に出す

### 副作用

出力のフォルダに Markdown と `images/` の SVG を書き込む（同じ名前のファイルは上書きし、`images/` は書き出した SVG だけにする）

### 関連ページ

- [文書を書き出す](./書き出す/文書を書き出す.mark.md#markdown-に書き出す)

## 複数の文書を 1 枚の HTML にまとめる

文書の作成者が設定の `build` で決めた文書を、参照・被参照・用語のツールチップが有効になり、文書を行き来できる 1 枚の HTML にまとめる。埋めるものと外へ要求しないことは[文書をHTMLに書き出す](./CLI.mark.md#文書を-html-に書き出す)と同じ。

| 名前 | 型 | 説明 |
| --- | --- | --- |
| 標準出力 | `string` | `書き出した: {build.out}（文書 {件数} 件）` の 1 行 |
| 標準エラー | `string` | 警告 1 つを 1 行（`警告: {ファイル}: {内容}`）で並べる<br>[文書をHTMLに書き出す](./CLI.mark.md#文書を-html-に書き出す)の警告に、まとめた HTML に含まれない文書へのリンク・`build.glossary` と `build.entry` がまとめる文書に該当しないことを追加する |
| 終了コード | `0 \| 1` | 書き出したら（警告があっても）0、書き出せなかったら 1 |
| 出力の HTML | ファイル | 全ての文書の描いた結果と純粋な Markdown を埋めた、1 枚で完結する HTML<br>・[文書をHTMLに書き出す](./CLI.mark.md#文書を-html-に書き出す)と同じものを埋め、文書はまとめる全ての文書の描いた結果と純粋な Markdown をパスで参照できる構造で埋め、元の Markdown は埋めない<br>・開くと、文書の一覧と、URL が指す文書（指していなければ `build.entry`）を描く |

```text
書き出した: dist/docs.html（文書 3 件）
```

```text
警告: README.md: `下書き/メモ.md` へのリンクはまとめた HTML に含まれません。記載したままのリンクで残します。まとめるなら `build.include` に追加してください。
```

### 使用方法

```bash
npx github:shuhei1101/mdmark#v{バージョン} build [--config {設定ファイル}] [--keep-traces]
```

### 引数

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `--config` | 任意 | `string` | なし（端末の設定と、今のフォルダから上のフォルダの `mdmark.config.yaml` を重ねる。[設定を重ねて読み込む](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)を `purpose: export` で呼ぶ） | 使用する設定ファイルのパス<br>指定した場合は上のフォルダを探さず、このファイルと端末の設定のみを重ねる。まとめる文書と書き出す先は設定の `build` が持つ |
| `--keep-traces` | 任意 | `boolean` | なし（[mdmark の痕跡](./CLI.mark.md#mdmark-の痕跡-1)のとおり隠してまとめる） | 開発のときに、mdmark の名前・HTML のコメント・バージョン・mdmark 自身のライセンスの表記を残してまとめる<br>値を取らないフラグ |

### 終了コード

| 名前 | 発生条件 |
| --- | --- |
| なし（正常終了） | `build.out` に HTML を書き込んだ（読み込めなかったものと 1 枚に含まれない文書へのリンクは警告に出す）。終了コード 0 |
| 設定ファイルの誤り（終了コード 1） | ・設定ファイルが無い・読み込めない・Schema に合わない（空の設定ファイルを含む。重ねた設定ファイルのどれかでも同じ）、または重ねた設定に `build` が無い。`build` の glob と `build.out` は `build` を記載した設定ファイルのフォルダから適用する<br>・標準エラーに原因と修正方法の 1 文を出す |
| 対象の文書が 0 件（終了コード 1） | `build.include` に該当し `build.exclude` に該当しない文書が 0 件。標準エラーに、対象が 0 件であることと `build.include` を修正することを出す。HTML は記載しない |
| 出力先へ書き込めない（終了コード 1） | `build.out` か、動画・音声のコピー先の `_files/` へ書き込めない。標準エラーに書き込めなかったパスと修正方法を出す。HTML は記載しない |

### 決まり

#### まとめる文書

- `build.include` の glob に該当し `build.exclude` に該当しない `.md` のファイル
- 並びは glob の並び、同じ glob の中はパスの順で、重なりは最初の 1 つだけを残す
- 文書のパスは設定ファイルのあるフォルダからの相対パス（区切りは `/`）

#### 文書間のリンク

- まとめる文書への相対リンク（map の図のノードの `click` のリンク先を含む）は、開いたとき 1 枚の中の文書へ移る。それ以外の文書への相対リンクは記載したままの `href` で残し、リンクを持つ文書とリンク先を警告に出す

#### 参照の表

設定に `index` があるとき、索引と、索引の `docs` の文書とまとめる文書と、
それらの文書の先頭のフロントマターの中身を YAML として解析した値（`frontmatter`。解析できない文書は入れない）を `collectReferences` に指定して作った参照の表を埋め、
参照の表の `docs` にある文書（フロントマターで加えた文書を含む）はその `id` を `mount` の `docId` に指定する

#### 用語集の文書

`build.glossary` の文書の用語集の表の用語を、まとめた全ての文書で有効にする（索引が無いときも）。まとめる文書に該当しないパスは飛ばして警告に出す

#### 最初に開く文書

`build.entry`。無いかまとめる文書に該当しないときは、まとめる文書の最初の 1 つ（該当しないときは警告に出す）

#### 埋めるもの

- [文書をHTMLに書き出す](./CLI.mark.md#文書を-html-に書き出す)と同じ
- 外部ライブラリ・部品・色分けの言語はまとめる文書のどれかが使用するものだけを、同じものは 1 つだけ、1 つのスクリプトにまとめて埋める
- 画像・動画・音声はそれぞれの文書のフォルダを基準に探し、無ければ `assets.root` で探す
- 複数の文書が指す同じ画像は 1 回だけ埋め、文書からは同じ埋めた画像を指す
- 動画・音声は `build.out` と同じフォルダの `{build.out のファイル名から拡張子を除いた名前}_files/` へ、同じファイルを 1 回だけ、HTML を書き込む前にコピーする

#### 外部への要求

開いてから、文書を移っても、ページ自身・`_files/` の下にコピーした動画と音声と画像の `data:` のほかへ要求しない

#### 文書の数

制限なし

#### 動く Node のバージョン

Node 24 以降

#### 取り込みとアイコン

- [埋める取り込み](./CLI.mark.md#埋める取り込み)・[埋めるアイコン](./CLI.mark.md#埋めるアイコン)と同じ
- 取り込む文書の表はまとめる文書ごとに、その文書のフォルダからのパスをキーにして作る
- 取り込み先が `build` の対象外のファイルでも、設定ファイルのフォルダの中なら読み込んで描画に使用し、文書の一覧には出さない（取り込む文書の表は埋めない）
- 同じ名前のアイコンの形状は 1 回だけ埋める

#### 文書ごとのページの設定

- 文書の page のマーカーの値は各文書の `docs[].rendered.page` に埋め、開いた文書を `mount` の `rendered` で描くときにその値で明暗・テーマ・右側の目次の出し方をもう一度決める
- マーカーを持たない文書は、埋めた設定の `colorScheme`・`colorTheme`・`side-toc.mode` で描く

#### 埋める mermaid

[埋める mermaid](./CLI.mark.md#埋める-mermaid)と同じ。まとめる文書のどれかに mermaid のコードブロックがあるときだけ、mermaid を 1 回埋める

#### 戻る・進む・再読み込みの表示の状態

- 書き出した HTML は開いたとき `history.scrollRestoration` を `manual` にし、履歴の項目ごとに縦横のスクロール位置を保存する。
  保存するのは `popstate`・文書の一覧と文書間のリンクのクリック・`pagehide`・間引いたスクロールのとき。
  文書は文書のパスを `documentKey` にして `mount` で描き、開閉（行の詳細・表のツリーと見本を含む）・`group` の無いタブで選んだタブ・map の図などの部品の状態は、
  [文書のキーで状態を保つ](./API.mark.md#文書のキーで状態を保つ)で文書ごとに戻す。戻る・進む・再読み込みで保存した位置を持つ項目へ戻ったときは、文書を描いた後に位置を戻す。
  保存した位置を持たない項目（文書の一覧・文書間のリンクで新規に移った項目）は、今どおり見出しか文書の頭から描く

#### 表示の状態の保存先

- sessionStorage
- キーは履歴の項目ごとに振る ID（`history.state` に持たせる）を含む
- sessionStorage を取り出せない・書き込めないときは `console.warn` に出し、保存した状態を持たない項目と同じく描く

#### map のクエリ文字列

文書の一覧と文書間のリンクで別の文書へ移るときは、クエリ文字列から `map-` で始まるキーを削除してから移る。戻る・進む・再読み込みでは削除せず、移った先の文書の map の図は文書のキーの状態で描く

#### map の設定

[map の設定](./CLI.mark.md#map-の設定)と同じ

#### mdmark の痕跡

[mdmark の痕跡](./CLI.mark.md#mdmark-の痕跡)と同じ。まとめる全ての文書の埋める本文の HTML に同じ規則を適用し、文書のパスと文書間のリンクの `href` は置き換えない

#### 文書のタイトル

- 文書の一覧・帯のタイトル・ページのタイトルに出す文書のタイトルは、参照の表の `docs` のその文書の `title`（索引の `title`、無ければフロントマターの `title`）、無ければ本文の最初の h1、
  無ければ拡張子を除いたファイル名
- 設定に `index` が無いときも、文書の先頭のフロントマターの使用できる `title`（[フロントマターのメタデータ](./API.mark.md#フロントマターのメタデータ)と同じ判定）を本文の最初の h1 より先に使用する

#### モジュールの取得を待つ上限

[モジュールの取得を待つ上限](./CLI.mark.md#モジュールの取得を待つ上限)と同じ。複数の文書が使用する同じ URL は 1 回のみ要求し、時間切れの結果も共有する

### 副作用

- `build.out` に HTML を書き込む（既にあれば上書きする）
- 文書が指す動画・音声を、`build.out` の隣の `_files/` のフォルダへコピーする
- 文書が使用する外部ライブラリの URL の先を読み込む
- 書き出した HTML を開いたページでは、`history.scrollRestoration` を `manual` にし、履歴の項目ごとのスクロール位置と、
  文書ごとの部品の状態（[文書のキーで状態を保つ](./API.mark.md#文書のキーで状態を保つ)）を sessionStorage に記載する

### 関連ページ

- [文書を1枚にまとめる](./書き出す/文書を1枚にまとめる.md)

## 設定と索引を点検する

設定・索引・文書を点検し、ずれの一覧を受け取る。`--text` か `--file` と `--key` を指定したときは、その Markdown の記載の警告を受け取る。ファイルは書き換えない

| 名前 | 型 | 説明 |
| --- | --- | --- |
| 標準出力 | `string` | ずれを 1 行に 1 件ずつ並べ、最後に件数の行を出す<br>・ずれ 1 つを 1 行（`{ファイル}:{場所}: {種類}: {内容}`。場所が空のときは `{ファイル}: {種類}: {内容}`）で並べ、最後に `ずれ {件数} 件` の行を出す<br>・ファイルは設定ファイルのあるフォルダからの相対パス（`--text` のときは `-`、設定ファイルが無いときは今のフォルダからの相対パス）。`--text`・`--file` のときの並びは、場所の行の順（同じ行は描いたときの警告の順で、`unknown_mark`・`legacy_mark`・`unknown_mark_arg`・`mark_option_unapplied` は警告の後ろ）。並びは設定の `schema` → `unknown_color_theme` → `unknown_color_scheme` → `no_documents` → `checkIndex` が返却した並び →エイリアスのずれ（`buildAliases` が返却した並び。`alias_no_files`・`alias_unreadable` は読み込んだ行の順にその場所へ配置する）→ `missing_file` → `unknown_mark` → `legacy_mark`・`unknown_mark_arg`・`mark_option_unapplied`・`mark_option_invalid` → `include_target_missing`・`include_circular` → `diagram_invalid`・`retired_diagram` → `map_` で始まる種類と `annotation_undefined` → `compare_text_count` → `plain_md_with_marks` →`glossary_alias_row_missing`（`missing_file` からは、どれも文書のパスの順、同じ文書の中は行の順）。設定の `map.kinds` のアイコンの `map_unknown_icon` は、設定の `schema` と同じ位置に出す |
| 種類 | `'schema' \| 'unknown_color_theme' \| 'unknown_color_scheme' \| 'no_documents' \| 'missing_doc' \| 'orphan_doc' \| 'broken_ref' \| 'untyped_related' \| 'one_sided_change_together' \| 'related_link_overlap' \| 'missed_change_together' \| 'frontmatter_mismatch' \| 'duplicate_term' \| 'avoided_term' \| 'alias_no_files' \| 'alias_unreadable' \| 'duplicate_alias_row_id' \| 'alias_records_missing' \| 'alias_field_missing' \| 'alias_unknown_type' \| 'alias_required_empty' \| 'duplicate_alias_id' \| 'unknown_mark' \| 'missing_file' \| 'include_target_missing' \| 'include_circular' \| 'diagram_invalid' \| 'retired_diagram' \| 'syntax_warning' \| 'unknown_mark_arg' \| 'legacy_mark' \| 'mark_option_unapplied' \| 'mark_option_invalid' \| 'compare_text_count' \| 'plain_md_with_marks' \| 'glossary_alias_row_missing' \| 'annotation_undefined' \| 'annotation_unused' \| 'annotation_duplicate' \| 'map_invalid' \| 'map_unknown_ref' \| 'map_ambiguous_ref' \| 'map_unknown_key' \| 'map_retired_key' \| 'map_invalid_value' \| 'map_unknown_icon' \| 'map_unknown_class' \| 'map_unknown_line'` | ずれの種類。種類ごとの条件は制約に記載する<br>・`schema` は設定か索引が Schema に合わない（`build.glossary`・`build.entry` が `include` に該当しないもの・`aliases` の行の Schema のずれを含む）、`unknown_color_theme` は設定の `colorTheme` が mdmark に入っているテーマの名前のどれでもない、`unknown_color_scheme` は設定の `colorScheme` が `light`・`dark`・`auto` のどれでもない、`no_documents` は `build.include` に該当する文書が 0 件、`alias_no_files` は `aliases` の行の `paths` に該当するファイルが 0 件、`alias_unreadable` は `paths` に該当したファイルを YAML として読み込めない、`unknown_mark` は文書の本文に知っているマーカーのどれにも該当しないマーカーがある、`missing_file` は文書が指す画像・動画・音声・添付のファイルが文書からの相対パスにもアセットのルートにも無い、`include_target_missing` は include のマーカーが指すファイル・見出し・行の範囲が無いか、設定ファイルのフォルダの外を指す、`include_circular` は include の取り込みが循環する、`diagram_invalid` は図の部品の定義を読み込めないか構造が合わない、`retired_diagram` は文書に廃止した `flow`・`sequence`・`er` の範囲がある、`syntax_warning` は `--text`・`--file` で指定した Markdown を描いたときに出る記載の警告のうち `unknown_mark`・`diagram_invalid`・`retired_diagram`・`legacy_mark`・`annotation_undefined`・`annotation_unused`・`annotation_duplicate`・`map_` で始まる種類に該当しないもの（include の取り込み先が無い警告を除く）、`unknown_mark_arg` はマーカーの JSON のオブジェクトに、描くときに警告を配置せずに無視する知らないキーがある、`legacy_mark` はマーカーの引数が今の書き方（JSON のオブジェクトでない）、`mark_option_unapplied` は `enabled` を `false` にした機能の列の設定がある、`mark_option_invalid` は点検する文書のマーカーの引数が JSON として読み取れないか、型・選べる値・必須に合わない、`compare_text_count` は compare の範囲を見出しで区切った文が 2 つでない（`--text`・`--file` のときは `syntax_warning`）、`plain_md_with_marks` は拡張子が純粋な `.md` の文書が mdmark の記法を含む、`glossary_alias_row_missing` は `glossary` のマーカーの `alias_row` が設定の `term` の行に無い<br>・`annotation_undefined` は定義の無い注記の ID を参照している（設定の文書の点検では map の補足からの参照のみ）、`annotation_unused` は注記の定義がどこからも参照されていない、`annotation_duplicate` は同じ ID の注記の定義が 2 つ以上ある（`annotation_unused`・`annotation_duplicate` は `--text`・`--file` の場合のみ）<br>・`map_invalid` は map の範囲の Mermaid を読み取れないか、ブロック・補足の数か図の種類が誤っている、`map_unknown_ref` は補足かマーカーの引数の `focus` が Mermaid に無い ID を指す、`map_ambiguous_ref` は補足のキーか `focus` が同じ文字・名前を持つ 2 つ以上の項目を指す、`map_unknown_key` は補足かマーカーに知らないキーがある、`map_retired_key` はマーカーに廃止した `play`・`interval` がある、`map_invalid_value` は補足かマーカーの値が合わない、`map_unknown_icon` は Lucide のアイコンに対応しない名前がある、`map_unknown_class` はノードのクラスが設定の `map.kinds` に無い、`map_unknown_line` は `layout` の `line` の名前が設定の `map.lines` に無い<br>・`duplicate_alias_row_id`〜`duplicate_alias_id` は[エイリアスを作る](./API.mark.md#エイリアスを作る)の `kind`、ほかは[索引を点検する](./API.mark.md#索引を点検する)の `kind` |
| 終了コード | `0 \| 1` | ずれが 0 件なら 0、ずれがあるか点検できないときは 1 |

```text
docs/index.yaml:docs[1].path: missing_doc: `old.md` が見つかりません。文書を戻すか、索引の `docs[1]` を削除してください。
mdmark.config.yaml:build: schema: `build.out` がありません。書き出す HTML のパスを記載してください。
ずれ 2 件
```

### 使用方法

```bash
npx github:shuhei1101/mdmark#v{バージョン} check [--config {設定ファイル}] [--base {git の ref} | --text {Markdown} | --file {ファイル} --key {YAML のキー}]
```

### 引数

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 | 例 |
| --- | --- | --- | --- | --- | --- |
| `--config` | 任意 | `string` | なし（端末の設定と、今のフォルダから上のフォルダの `mdmark.config.yaml` を重ねる。<br>[設定を重ねて読み込む](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)を `purpose: export` で呼び、重ねた設定ファイルのそれぞれの構造を検めて、ずれの `file` にそのファイルを出す） | 使用する設定ファイルのパス<br>指定した場合は上のフォルダを探さず、このファイルと端末の設定のみを重ねる | `docs/mdmark.config.yaml` |
| `--base` | 任意 | `string` | なし（`change_together` の修正漏れを確認しない） | 修正漏れの検査に比べる基準の git の ref<br>指定したときだけ、基準から変わった文書を `checkIndex` の `changedPaths` に指定する | `origin/develop` |
| `--text` | 任意 | `string` | なし（設定と索引を点検する） | 点検する Markdown の文字列。`-` を指定すると標準入力から読み込む<br>`--base`・`--file`・`--key` と一緒に指定できない | `-` |
| `--file` | 任意 | `string` | なし（設定と索引を点検する） | Markdown をキーの値に持つ YAML のファイルのパス（今のフォルダからの相対パスか絶対パス）<br>`--key` と一緒に指定する。`--base`・`--text` と一緒に指定できない | `records.yaml` |
| `--key` | 任意 | `string` | なし | `--file` の YAML の中で点検する文字列の値のキーのパス。記載方法は索引のずれの場所と同じ（`.` でキーを、`[位置]` で配列の要素をたどる）<br>`--file` と一緒に指定する | `items[0].body` |

### 終了コード

<!-- table: {"kind": "data"} -->

| 名前 | 発生条件 |
| --- | --- |
| なし（正常終了） | ずれが 0 件。終了コード 0 |
| なし（ずれがある・終了コード 1） | ずれが 1 件以上ある。全てのずれを出してから終わる |
| 設定ファイルが無い（終了コード 1） | ・`--config` のファイルが無い、または今のフォルダと上のフォルダに `mdmark.config.yaml` が無い（`--text`・`--file` を指定し、`--config` を指定しないときを除く）<br>・標準エラーに、探した場所と `mdmark init` で配置できることを出す |
| 設定ファイルを読み込めない（終了コード 1） | 設定ファイル（重ねた設定ファイルのどれか。端末の設定を含む）を YAML として読み込めない。標準エラーに、ファイルと読み込めない行と修正方法を出す |
| 比べる基準を参照できない（終了コード 1） | ・`--base` を指定し、git が無い・設定ファイルのフォルダが git のリポジトリの中に無い・その ref と HEAD の merge-base を参照できない<br>・標準エラーに、指定した ref と参照できない理由と、ref を修正するか履歴を取得する（CI の checkout の `fetch-depth`）修正方法を出す。ずれの点検はしない |
| 引数の組が誤り（終了コード 1） | ・`--text` と `--file`・`--base` を一緒に指定した、`--file` と `--key` の片方だけを指定した、または `--file` と `--base` を一緒に指定した<br>・標準エラーに、一緒に指定できない引数か足りない引数と、正しい指定方法を出す。点検はしない |
| 点検するファイルを読み込めない（終了コード 1） | `--file` のファイルが無いか、YAML として読み込めない。標準エラーに、ファイルと、無いことか読み込めない行と修正方法を出す |
| キーが無い（終了コード 1） | `--key` のキーが `--file` の YAML に無いか、その値が文字列でない。標準エラーに、ファイルと指定したキーと、たどれたところまでのキーか値の型と、キーを修正する修正方法を出す |
| git が上限まで終わらない（終了コード 1） | ・`--base` を指定し、git の 1 回の実行が[git の完了を待つ上限](./CLI.mark.md#git-の完了を待つ上限)を超えた<br>・git を強制終了し、標準エラーに、指定した ref・上限の秒数・`timeouts.commandSec` で上限を変更できることを出す。ずれの点検はしない |

<!-- /table -->

### 決まり

#### 設定の点検

- `schemas/mdmark.config.schema.json` に合わないところごとに `schema` のずれにする
- 空の設定ファイル（読み込んだ値がオブジェクトでない）も `schema` のずれにする
- `build.glossary`・`build.entry` がまとめる文書に該当しないものも `schema` のずれにする
- `theme`・`extensions` のファイルが無いものも `schema` のずれにする

#### 索引の点検

- 設定に `index` があるときだけ行う
- 索引のフォルダの下の拡張子 `.md` のファイルのうち `build.exclude` に該当しないものを文書として `checkIndex` に指定し、返ったずれをそのまま出す
- 索引のファイルを読み込めないときは、索引を指す `schema` のずれにする

#### build の対象

設定に `build` があるときだけ行う。`include` に該当し `exclude` に該当しない文書が 0 件なら `no_documents` のずれにする

#### 内容の文

ずれごとに、何が合わないかと修正方法を日本語の 1 文で記載する

#### 動く Node のバージョン

Node 24 以降

#### 知らないマーカーの点検

- 点検する文書ごとに、描く処理と同じ記載方法のマーカー（`<!-- 名前 -->`・`<!-- 名前: {JSON のオブジェクト} -->`・`<!-- /名前 -->`。今の書き方の引数を含む）を、
  描く処理と同じく生の HTML のブロックと行内の HTML からだけ取得する（コードブロックとインラインコードの中は取得しない）
- 名前が知っているマーカーに該当しないマーカーを、1 つにつき 1 件の `unknown_mark` のずれにする
- ファイルは設定ファイルのフォルダからの文書の相対パス、場所はマーカーのある行の番号（1 から）、内容はマーカーの名前と、名前を修正するか、拡張・対応表・`check.ignore` に追加するかの修正方法の 1 文

#### 知っているマーカー

- `features`・記法のマーカー・設定の `libraries` に既定を適用した対応表の名前・設定の `extensions` の拡張が既定の書き出しで持つ `directive`・設定の `check.ignore` の名前
- 拡張は `mdmark export` と同じくまとめ、Node で読み込んで既定の書き出しの `directive` を取る（設定の `extensions` のモジュールは、読み込みの時点でブラウザの API を使用せず、
  使用するのは `load` の中だけにする）
- まとめられない・読み込めない・既定の書き出しが `directive` を持たない拡張は、
  その `extensions[{位置}]` を指す `schema` のずれにし（読み込めないときは、元のエラーと、ブラウザの API を使用する処理を `load` の中へ移す修正方法を内容に記載する）、
  その拡張のマーカーは知っているマーカーに入れない

#### 拡張子の提案

- [点検する文書](./CLI.mark.md#点検する文書)の文書のうち、ファイル名が `.md` で終わり `.mark.md` で終わらない文書（純粋な `.md`）ごとに、[知らないマーカーの点検](./CLI.mark.md#知らないマーカーの点検)と同じ取得の仕方でマーカーを取得し、
  名前が知っているマーカー（`check.ignore` の名前を除く）に該当するマーカーが 1 つ以上あれば、1 文書につき 1 件の `plain_md_with_marks` のずれにする。
  場所は最初のマーカーの行の番号（1 から）、内容は拡張子を `.mark.md` に変える改名先のファイル名と、提案を止める設定 `check.suggestMarkExtension: false` の 1 文。
  設定の `check.suggestMarkExtension` が `false` のときと、`--text`・`--file` のときは点検しない

#### 点検する文書

索引の点検に指定する文書（設定に `index` があるとき）と、`build` の対象の文書（設定に `build` があるとき）を合わせ、同じファイルは 1 回だけ点検する。どちらも無い設定では知らないマーカーを点検しない

#### 変わった文書

- `--base` を指定したときだけ、設定ファイルのフォルダで `--base` と HEAD の merge-base を引き、merge-base から作業ツリーまでに変わったファイルと、
  git が管理していない新規のファイル（無視するファイルを除く）を、索引のファイルからの相対パスにして `checkIndex` の `changedPaths` に指定する
- 設定に `index` が無いときは `--base` を使用しない

#### エイリアスの点検

- 設定に `aliases` があるときだけ行う
- Schema に合う行だけを使用し、行の `paths` を設定ファイルのフォルダから参照して YAML として読み込み、`buildAliases` に指定して返った `problems` をそのまま出す
- `enabled` が `false` の行は読み込まない
- `paths` に該当するファイルが 0 件の行は `alias_no_files`、YAML として読み込めないファイルは `alias_unreadable` のずれにする

#### テーマの名前の点検

- 設定に `colorTheme` があり、その値が `dev-swiss`・`theme-paper`・`theme-slate`・`theme-contrast` のどれでもないとき、
  `unknown_color_theme` のずれを 1 つ出す
- 場所は `colorTheme`、内容には記載した名前と選べるテーマの名前の一覧を入れる
- 文字列でない値は `schema` のずれにする

#### 明暗の値の点検

- 設定に `colorScheme` があり、その値が `light`・`dark`・`auto` のどれでもないとき、`unknown_color_scheme` のずれを 1 つ出す
- 場所は `colorScheme`、内容には記載した値と記載できる値の一覧を入れる
- 文字列でない値は `schema` のずれにする

#### 見つからないファイルの点検

- [点検する文書](./CLI.mark.md#点検する文書)の文書ごとに、相対パスで指す画像（動画の `poster` を含む）・動画・音声と、
  添付のカードにするリンク（[リンクと添付のカード](./API.mark.md#リンクと添付のカード)の添付の拡張子）のファイルを、[アセットのルート](./CLI.mark.md#アセットのルート)と同じ順に探し、
  どちらにも無いものを 1 つにつき 1 件の `missing_file` のずれにする
- ファイルは文書の相対パス、場所は記載した行の番号（1 から）、内容は記載したパスと種類（画像・動画・音声・添付）と、パスを修正するかファイルを配置するか `assets.root` を確認する修正方法の 1 文
- コードブロックとインラインコードの中、絶対 URL、`#` で始まるリンクは点検しない
- 設定の `assets.root` のフォルダが無いときは `assets.root` を指す `schema` のずれにする

#### 図の定義の点検

- [点検する文書](./CLI.mark.md#点検する文書)の文書ごとに、`<!-- chart -->`・`<!-- param -->` の範囲の `json` のコードブロック（[図の部品](./API.mark.md#図の部品)と同じ読み込み方。
  埋め込んだ HTML の中の custom element は点検しない）を読み込む
- 描く処理と同じ確認で読み込めない定義は、1 つの定義につき 1 件の `diagram_invalid` のずれにし、内容は記載の警告と同じ文にする
- 図の配置は点検しない
- ファイルは文書の相対パス、場所は図の部品の開きのマーカーの行の番号（1 から）
- 点検はブラウザを使用しない

#### 廃止した図の範囲の点検

- [点検する文書](./CLI.mark.md#点検する文書)の文書ごとに、`<!-- flow -->`・`<!-- sequence -->`・`<!-- er -->` の範囲（コードブロックとインラインコードの中を除く）
  を 1 つにつき 1 件の `retired_diagram` のずれにする
- 範囲の中の定義は読み込まず、点検しない
- [知っているマーカー](./CLI.mark.md#知っているマーカー)の設定の `extensions` の拡張の `directive` が `flow`・`sequence`・`er` のときは、その名前の範囲を `retired_diagram` にせず、
  拡張のマーカーとして点検する
- ファイルは文書の相対パス、場所は開きのマーカーの行の番号（1 から）、内容は廃止した記載方法であることと、map の範囲で記載することと、`mdmark upgrade` で map の範囲へ変換できる修正方法の 1 文
- `--text`・`--file` のときも同じ種類にする

#### 取り込み先の点検

- [点検する文書](./CLI.mark.md#点検する文書)の文書ごとに、include のマーカー（コードブロックとインラインコードの中を除く）の取り込み先を、[取り込み](./API.mark.md#取り込み)と同じパスの解き方でファイルから読み込み、
  無いファイル・設定ファイルのフォルダの外を指すパス・どの見出しの名前（`{#名前}`）
  にも文字の ID にも一致しない見出しの指定・ファイルの行の数を越える行の範囲を 1 つにつき 1 件の `include_target_missing`、
  循環する取り込みを 1 つにつき 1 件の `include_circular` のずれにする（取り込んだ文書の中のマーカーもたどる）。
  ファイルはマーカーを記載した文書の相対パス、場所はマーカーの行の番号（1 から）、内容は、`include_target_missing` は記載した取り込み先と、
  無いもの（ファイル・フォルダの外・見出し・行。行はファイルの行の数も）と、パス・見出し・行の範囲を修正するかファイルを配置する修正方法の 1 文、
  `include_circular` は循環の順（`a.mark.md → b.mark.md → a.mark.md`）と、循環するマーカーのどれかを取り除く修正方法の 1 文。
  文書の `<!-- features: {"include": false} -->` の文書は点検しない

#### 記法の点検

`--text` か `--file` と `--key` を指定したときは、設定・索引・`build` の対象・エイリアス・テーマの名前・見つからないファイルの点検をしない。
指定した Markdown を `render` と同じ読み取りで読み込み、描いたときに出る記載の警告を 1 つにつき 1 件のずれにする。
内容は警告の本文と同じ文。
知らないマーカーの警告は `unknown_mark`、図の部品の定義の警告は `diagram_invalid`、廃止した図の範囲の警告は `retired_diagram`、
注記の定義の無い参照は `annotation_undefined`、参照されていない注記の定義は `annotation_unused`、同じ ID の 2 つ目以降の注記の定義は `annotation_duplicate`、
そのほかは `syntax_warning` にする。
マーカーの引数は[マーカーの設定の点検](./CLI.mark.md#マーカーの設定の点検)のとおり点検し、JSON として読み取れない引数と型・選べる値・必須に合わない値は、描いたときの記載の警告として `syntax_warning` のずれにする。
include のマーカーの取り込み先が無い警告（ファイル・見出し・行の範囲）は、
取り込み先を読み込まないため出さない（取り込み先は設定の文書の点検の `include_target_missing`・`include_circular` が確認する）。
設定ファイルが見つかれば、`features`・`libraries`・`extensions`（[知っているマーカー](./CLI.mark.md#知っているマーカー)と同じ読み込み方）・`check.ignore` を適用して描くときと同じ警告にし、
見つからなければ既定の設定で点検する（設定ファイルが無いことをエラーにしない）。
点検はブラウザを使用しない

#### マーカーの設定の点検

点検する文書ごと（`--text`・`--file` のときは指定した Markdown）に、記法のマーカー（`map`・`map-data` を除く。map のマーカーは[map の点検](./CLI.mark.md#map-の点検)の種類で点検する）の引数を、
描く処理と同じ読み取り（[マーカーの書式](./API.mark.md#マーカーの書式)）で読み取り、
マーカーごとの JSON Schema（[マーカーの設定の共通の決まり](./書き方/記法.mark.md)から辿るマーカーごとの ER 図と同じ内容）で検証する。
拡張のマーカーと設定の `libraries` のマーカーは、今の書き方の `legacy_mark` だけを点検し、キーと値は検証しない（拡張の検査は `registerExtension` の `schema` で、描くときだけ行う）。
名前の後ろが `{` で始まらない引数のマーカーは、1 つにつき 1 件の `legacy_mark` のずれにし、
内容に引数を JSON のオブジェクトで記載することと `mdmark upgrade` で書き換えられること（記法・機能・ページのマーカーは、描くときに引数を適用しないこと。
拡張と `libraries` のマーカーは、描くときに描かないことと、`mdmark upgrade` が書き換えずに移行の報告に挙げること）を記載する。
描く処理がそのマーカーに配置する記載の警告は、`legacy_mark` と別のずれ（`--text`・`--file` のときの `syntax_warning` を含む）に数えない。
知らないキー（`features` のマーカーと表の `features` の知らない機能名を含む）は 1 つにつき 1 件の `unknown_mark_arg` のずれにし、
内容に無視したキーのパス（`features.unknown` など）と、その場所で使用できるキー、誤記なら修正し新しいバージョンのキーなら mdmark のバージョンを上げる修正方法を記載する。
`enabled` を `false` にした機能の列の設定は 1 つにつき 1 件の `mark_option_unapplied` のずれにし、内容に適用しない列の設定のパスと、機能を削除するか列の設定を削除する修正方法を記載する。
点検する文書の、JSON として読み取れない引数と型・選べる値・必須に合わない値は 1 つにつき 1 件の `mark_option_invalid` のずれにし、
内容は描いたときの記載の警告の本文と同じ文にする（`--text`・`--file` のときは `syntax_warning`）。
ファイル・場所は[知らないマーカーの点検](./CLI.mark.md#知らないマーカーの点検)と同じ（`--text`・`--file` のときは[記法の点検の場所](./CLI.mark.md#記法の点検の場所)）。
点検はブラウザを使用しない

#### 記法の点検の場所

- `--text` のずれの場所は、文字列の中の行の番号（1 から）
- `--file` のずれのファイルは YAML のファイル、場所は YAML のファイルの行の番号（1 から）
- キーの値がブロックスカラー（`|`・`>`）なら、値の中の行を YAML のファイルの行へ置き換え、それ以外の記載方法の値はキーの行にする
- 警告の場所は、警告の元になったマーカー（範囲なら開きのマーカー）の行
- マーカーを持たない警告（読み込めないファイルツリーなど）は、警告を配置した場所の後ろのブロックの開始の行

#### 重ねた設定ファイルの点検

- 索引と文書のずれは、[設定を重ねて読み込む](./コアコンセプト/設定を重ねて読み込む仕組み.mark.md)を `purpose: export` で呼んで重ねた設定で点検する
- 設定の構造は、重ねた設定ファイルのそれぞれと、`config.applyToExport` によらず端末の設定のファイルがあればその構造も検める
- ずれの `file` は今のフォルダからの相対パスか `~` のパスにする

#### map の点検

[点検する文書](./CLI.mark.md#点検する文書)の文書ごとに、map の範囲を[map の範囲](./API.mark.md#map-の範囲)と同じ読み込み方で読み込み、
[map の書き方の誤り](./API.mark.md#map-の書き方の誤り)の項目を 1 つにつき 1 件のずれにする。
Mermaid の読み取れない行・閉じの無いブロック・範囲の中の mermaid のブロックと補足の数の誤り・描けない図の種類は `map_invalid`、
補足が指す Mermaid に無いノード・線・グループの ID（軸と格子の配置の図は、どの項目の ID・表示する文字・commit の記載順の `c{番号}`・section の名前・ブランチ名にも一致しないキー）と、
マインドマップと Git グラフを除く軸と格子の配置の図で、図のどの項目にも一致しないマーカーの引数の `focus`（内容に、名前を修正するか `focus` を削除する修正の方法）は `map_unknown_ref`、
マインドマップと軸と格子の配置の図で ID を持たない 2 つ以上の項目が同じ文字を持つか 2 つ以上の section が同じ名前を持ち、
補足のキーと印の `focus` がその文字・名前のものは `map_ambiguous_ref`（内容に、その項目に ID を記載して ID で指すか、section の名前を分ける修正の方法）、
補足の `notes.{ID}.annotations` が指す定義の無い注記の ID は `annotation_undefined`、
補足の知らないキーと印の JSON のオブジェクトの知らないキーは `map_unknown_key`、
印の廃止したキー `play`・`interval` は `map_retired_key`（内容に廃止したキーと `mdmark upgrade` で削除できる旨）、
補足のスキーマに合わない値・シーケンス図とマインドマップと軸と格子の配置の図の補足の `changes`（内容に使用できる図の種類）・ER 図の列とクラス図のメンバーを指す `changes` のキー・
マインドマップと軸と格子の配置の図に適用しない `layout` のキー（`color`・`collapsed` のほか）・マインドマップの `walkthroughs` の `enter`（内容に、
マインドマップでは中へ入る手順を適用しない旨と手順から `enter` を削除する修正の方法）・
Git グラフの `layout` の `collapsed` と `walkthroughs` の `enter` とマーカーの引数の `focus`（内容に、Git グラフでは適用しない旨とその指定を削除する修正の方法。
`enter` と `focus` は、一致する項目の有無によらずこの 1 件のみにする）・Git グラフで commit を 1 つも持たないブランチを指す補足のキー（内容に、図に描かれない旨と、
commit を記載するかキーを削除する修正の方法）・印の `arrange` の知らない値（内容に選べる値 `tidy`・`radial`）とマインドマップでない図の印の `arrange`（内容に、
マインドマップだけに適用する旨とマーカーから削除する修正の方法）・許可しないノードのリンク先・HTML コメントの中にそのまま記載した `--` を含む値（JSON の Unicode エスケープで記載した `--` は含めない）・
JSON として読み取れない印の引数・型の合わない印の値は `map_invalid_value`、Mermaid のクラスが設定の `map.kinds` に無いノードは `map_unknown_class`、
補足の `layout` の `line` の名前が設定の `map.lines` に無い線は `map_unknown_line`、
flowchart の `@{ icon }` と architecture-beta の service・group のアイコンに記載した外部のアイコン集の名前のうち、
Lucide のアイコンに対応付けられないものは `map_unknown_icon`（内容に、対応表にある名前を記載する修正方法）にする（設定に `map` が無いときも同じ）。
ファイルは文書の相対パス、場所は Mermaid の行は文書の行、補足の箇所は補足の中の行を文書の行へ置き換えた行、そのほかは map の開きのマーカーの行の番号（1 から）。
内容は書き方の警告の項目と同じ文。
flowchart の `click` と classDiagram の `click`・`link` の `id:` で始まるリンク先は、`resolveIdLink` が利用側にあるため、
既定（設定の `check.map.idLinks.mode` が `skip`）ではずれにしない。
`warn` の場合は、`resolveIdLink` を指定しない `mount` が出す記載の警告と同じ文の `map_invalid_value` のずれにする。`--text`・`--file` の点検にも同じ設定を適用する。

配置は点検しない。
文書の `<!-- features: {"map": false} -->` の文書は点検しない。
点検はブラウザを使用しない

#### map の設定の点検

- 設定の `map.node_fit`・`map.url_state`・`map.kinds`・`map.lines`・`map.packets` は、
  `node_fit` の知らない値・`url_state` が真偽値でない値・知らない形・模様・太さ・矢じり・色の名前・`packets` の知らない塗り方（`fill`）と色合い（`palette`）を、
  1 つにつき 1 件の `schema` のずれにし、内容に記載できる値を並べる。`color` は Schema では文字列のままとし、色の名前の一覧との照合はこの点検のみで行う。
  `map.kinds` の `icon` が Lucide に無い名前のものは、1 つにつき 1 件の `map_unknown_icon` のずれにする。
  ファイルは設定ファイル、場所はキーのパス（`map.kinds.store.icon`）、内容は記載した名前と、Lucide のアイコンの名前にする修正方法の 1 文

#### フロントマターのメタデータ

`checkIndex` には、索引のフォルダの各文書の先頭のフロントマターの中身を YAML として解析した値を `frontmatter` に指定する。解析できない文書は指定せず、ずれにもしない

#### 用語集の表のエイリアスの行の点検

- 点検する文書ごと（`--text`・`--file` のときを除く）に、`glossary` のマーカーの `alias_row` が、
  設定の `aliases` の `alias_type` が `term` で `enabled` が `false` でない行の `id` のどれでもないとき、
  1 つのマーカーにつき 1 件の `glossary_alias_row_missing` のずれにする
- ファイルは文書の相対パス、場所はマーカーの行の番号（1 から）、内容は指した行の id と、設定の `aliases` に `term` の行を記載するか `alias_row` を修正する修正方法

#### git の完了を待つ上限

- git の実行 1 回ごとに、重ねた設定の `timeouts.commandSec`（既定 600 秒）を上限にし、超えたら git のプロセスを強制終了して例外「git が上限まで終わらない」にする。
  `timeouts.commandSec` が `schema` のずれになる値の場合は既定を使用する

### 副作用

なし（設定・索引・文書を書き換えない）

### 関連ページ

- [点検する](./書き出す/点検する.mark.md)

## バージョンを上げる

手元のバージョンから CLI のバージョンまでの移行の手順を適用し、点検に合格したら `version` を更新する。失敗したら、コピーから戻す

| 名前 | 型 | 説明 |
| --- | --- | --- |
| 標準出力 | `string` | バージョン・適用する手順・変更履歴・結果の一覧<br>・`手元のバージョン: {バージョン}`・`目標のバージョン: {バージョン}` の後に、適用するバージョンごとに `{バージョン}:` の行と手順 1 つ 1 行（`  {種類}: {説明}`。壊すマーカーのある手順は種類の後ろに `（壊す手順）`）、`変更履歴:` の行と変更履歴の行 1 つ 1 行（`  {バージョン} {PR} {変更}`）を出す。最後に、適用したときは `コピー: {パス}` と `バージョンを {目標のバージョン} にしました`、`--plan` のときは `--plan のため書き換えていません`、適用する手順が無いときは `手元のバージョンが目標のバージョンと同じです。適用する手順はありません` を出す<br>・コピーのパスは設定ファイルのあるフォルダからの相対パス。手順のないバージョンは行を出さない |
| 標準エラー | `string` | 質問の文と、誤りの原因と修正方法の 1 文。点検が通らないときは、`mdmark check` と同じ構造のずれの行を出す |
| 終了コード | `0 \| 1` | 適用したとき・`--plan` で示したとき・適用する手順が無いときは 0、それ以外は 1 |

```text
手元のバージョン: v0.3.0
目標のバージョン: v0.5.0
v0.4.0:
  rename_key: `build.out` を `build.output` に改める
v0.5.0:
  replace_mark（壊す手順）: マーカー `<!-- note -->` を `<!-- callout -->` に書き換える
変更履歴:
  v0.4.0 #40 バージョンを上げるときに移行の手順を適用する mdmark upgrade を作る
  v0.5.0 #45 注意書きのマーカーの名前を統一する
コピー: .mdmark/backup/20261017120000
バージョンを v0.5.0 にしました
```

### 使用方法

```bash
npx github:shuhei1101/mdmark#v{目標のバージョン} upgrade [--plan] [--yes] [--config {設定ファイル} | --settings]
```

### 引数

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 | 例 |
| --- | --- | --- | --- | --- | --- |
| `--plan` | 任意 | `boolean` | `false` | 何も書き換えず、適用するバージョンごとの手順・変更履歴の行・壊す手順の有無を出す |  |
| `--yes` | 任意 | `boolean` | `false` | 壊すマーカーのある手順を、確認せずに適用する。値を聞く手順と手元のバージョンの質問は飛ばさない |  |
| `--config` | 任意 | `string` | なし（今のフォルダから上のフォルダへ順に `mdmark.config.yaml` を探し、最初に見つかったものを使用する。`config.cascade` によらず、上のフォルダの設定と端末の設定は書き換えない） | 使用する設定ファイルのパス | `docs/mdmark.config.yaml` |
| `--settings` | 任意 | `boolean` | `false` | 移行の対象を端末の設定にする。`--config` と一緒には指定できない<br>・移行の対象を端末の設定（`MDMARK_CONFIG`、無ければ `${XDG_CONFIG_HOME:-~/.config}/mdmark/settings.yaml`）にする。`--config` と一緒には指定できない<br>・`file: config` の手順と `files` が `[config]` だけの `call` だけを端末の設定へ当て（`call` のスクリプトの `--config` は端末の設定のパス）、`index`・`documents` の手順は飛ばす。点検は端末の設定の構造だけを確認する |  |
| 標準入力 | 任意 | `string` | なし（質問が無ければ読み込まない） | 質問への回答。質問 1 つに 1 行を読み込む<br>質問は手元のバージョン（設定に `version` が無いとき）→ 値を聞く手順（適用する順）→ 壊す手順の確認（`--yes` が無いとき）の順に出す | `v0.3.0` |

### 終了コード

<!-- table: {"kind": "data"} -->

| 名前 | 発生条件 |
| --- | --- |
| なし（正常終了） | 手順を適用して点検が通り、バージョンを書き換えた。`--plan` で示した。手元のバージョンが目標のバージョンと同じ。終了コード 0 |
| 壊す手順を断った（終了コード 1） | `--yes` が無く、壊す手順の確認に `y` 以外を回答した。何も書き換えず、コピーも取らない。`--yes` で確認せずに適用できることを出す |
| 手順の失敗（終了コード 1） | ・手順を適用する途中で、`call` のスクリプトが 0 以外で終わったか、待ちの上限まで終わらなかったか、ファイルを書き込めなかった<br>・コピーから戻し、失敗したバージョン・手順の説明・理由と、`call` のスクリプトが標準エラーへ書き込んだ行を出す |
| 点検のずれ（終了コード 1） | 全ての手順を適用した後の点検でずれが 1 件以上ある。コピーから戻し、ずれの行を出す |
| 手元のバージョンが新しい（終了コード 1） | ・手元のバージョンが呼んだ CLI のバージョンより新しい<br>・手元のバージョンと目標のバージョンと、`npx github:shuhei1101/mdmark#{手元のバージョン} upgrade` など手元のバージョン以上の CLI でもう一度呼ぶことを出す |
| 手元のバージョンの書式の誤り（終了コード 1） | 設定の `version` か、質問への回答が `v{MAJOR}.{MINOR}.{PATCH}` に合わない。書式を示す |
| 回答が無い（終了コード 1） | 質問に回答する前に標準入力が終わった。何も書き換えない。回答する質問を出す |
| 手順のファイルの誤り（終了コード 1） | ・適用するバージョンの `steps.yaml` が読み込めないか、`schemas/mdmark.steps.schema.json` に合わないか、`call` のスクリプトが無い<br>・何も書き換えない。バージョンと合わないところと、mdmark をもう一度入れることを出す |
| 設定ファイルが無い・読み込めない（終了コード 1） | `--config` のファイルが無い、今のフォルダと上のフォルダに `mdmark.config.yaml` が無い、または YAML として読み込めない。`mdmark check` と同じ文を出す |
| 手元のバージョンが develop（終了コード 1） | ・設定の `version` が `develop`<br>・何も書き換えず、コピーも取らない。設定の `version` に今の文書が合わせてあるバージョンを `v{MAJOR}.{MINOR}.{PATCH}` で記載してからもう一度呼ぶことを出す |
| develop のビルドで出していない手順がある（終了コード 1） | ・develop のビルドの CLI で呼び、パッケージの `migrations/next/steps.yaml` が手順を 1 つ以上持つ<br>・何も書き換えない。ビルドの元のバージョン（`+` より前）のタグの CLI（`npx github:shuhei1101/mdmark#v{ビルドの元のバージョン} upgrade`）で呼ぶことを出す |
| コピーを取れない（終了コード 1） | [文書](./CLI.mark.md#文書)の文書に設定ファイルのフォルダの外のものがあるか、コピーのフォルダへ書き込めない。何も書き換えない。コピーを取れないファイルと理由（設定ファイルのフォルダの外にあることなど）を出す |
| 引数の組が誤り（終了コード 1） | `--config` と `--settings` を一緒に指定した。何も書き換えない。一緒に指定できないことを出す |

<!-- /table -->

### 決まり

#### 目標のバージョン

- ビルドが呼んだ CLI（`dist/cli.js`）に埋めたバージョン（ライブラリ本体の `version()` と同じ出所）。`version.ini` は読み込まない。引数では受けない。
  develop のビルド（埋めたバージョンが `+develop.` を含む）は、`+` より前のビルドの元のバージョンを目標にする

#### 手元のバージョン

- 設定の `version`
- `develop` のときは手順を選ばずに止める
- 無ければ標準エラーに `手元のバージョン（v{MAJOR}.{MINOR}.{PATCH}）を入れてください:` を出し、標準入力の 1 行を手元のバージョンにする（`--plan` のときも聞く）

#### バージョンの比較

`v{MAJOR}.{MINOR}.{PATCH}` の 3 つの数を左から数として比べる

#### 適用するバージョン

パッケージの `migrations/` の直下の `v{バージョン}` のフォルダのうち、手元のバージョンより新しく目標のバージョン以下のものをバージョンの昇順に適用する。`migrations/next/` は読み込まない

#### 手順の検め

適用する全てのバージョンの `steps.yaml` を、質問と書き換えの前に `schemas/mdmark.steps.schema.json` で検める。1 つでも合わなければ何も書き換えない

#### 質問の順

- 手元のバージョン → 値を聞く手順（適用する順。キーが既にある `set_default` は聞かない）→ 壊す手順の確認（`--yes` が無く壊すマーカーの手順が 1 つ以上あるとき 1 回だけ）の順に、全て書き換えの前に聞く
- `--plan` では手元のバージョンだけを聞く
- 確認は `y` だけを承諾とする

#### コピー

- 書き換えの前に、設定ファイルと、手順が書き換えうる全てのファイル（`file`・`files` が指すものと、`replace_mark` の対象の文書）を、
  設定ファイルのあるフォルダの `.mdmark/backup/{yyyymmddHHMMSS}/` へ、そのフォルダからの相対パスを保って写す。`.mdmark/.gitignore`（中身は `*`）が無ければ配置する。
  適用した後も削除しない。写すファイルに設定ファイルのフォルダの外のものがあれば、何も写さずに止める

#### 戻し

手順の失敗か点検のずれで、コピーの全てのファイルを元の場所へ書き込んで戻す。`call` のスクリプトは `files` に挙げたものだけを書き換える

#### 再適用

- `rename_key` は元のキーがあり変更後のキーが無いときだけ名前を変え、他は何もしない。`set_default` はキーが無いときだけ追加する。`map_values` は値が解釈しの表の元の値のときだけ替える。
  `replace_mark` は `from` を `to` に書き換える（`to` は `from` を含まない）。`call` のスクリプトはもう一度適用しても結果が変わらないように記載する

#### YAML の書き換え

設定と索引はコメント・キーの並び・触らないキーの記載方法を残して書き換える

#### 文書

- `replace_mark` と `files` の `documents` が指す文書は、次を合わせたもの（同じ文書は 1 回だけ扱う）
- ① 設定の `build` の対象（`include` に該当し `exclude` に該当しないもの）
- `build` が Schema に合わなくても、設定を Schema で検める前の `build.include`・`build.exclude` の文字の値（文字 1 つか文字の並び。並びの中の文字でない要素は飛ばす）で集める
- ② 索引のフォルダの下の Markdown（`mdmark check` と同じ集め方）
- ③ 索引の `docs[].path` が指す文書（索引のファイルのフォルダからの相対パス。索引のフォルダの外を指すものも含む。`path` が文字でない行は飛ばす）
- ①と③は `call` のスクリプトが書き換える文書の集め方と同じ
- 索引を YAML として読み込めないときは②と③を集めない
- ③は、ファイルがあるものだけを集める（無いファイルを指す行は飛ばし、スクリプトの移行の報告に任せる）
- 集めた文書に設定ファイルのフォルダの外のものがあれば、[コピー](./CLI.mark.md#コピー)のとおりコピーを取る前に止め、何も書き換えない

#### スクリプトの呼び方

- `node {スクリプト} --config {設定ファイルの絶対パス}` を設定ファイルのあるフォルダで実行し、終了コード 0 以外を失敗にする。
  スクリプトが標準出力に書き込んだ行は、適用した手順の行の下に字下げして標準出力へ出し、失敗したときに標準エラーへ書き込んだ行は失敗の理由の後ろに標準エラーへ出す。スクリプトの拡張子は `.js` か `.mjs`。
  待ちの上限は、手順を適用する前に重ねた設定の `timeouts.commandSec`（既定 600 秒。範囲外の値の場合も既定）で、スクリプト 1 つごとにかける。
  超えたらスクリプトのプロセスを強制終了して失敗にし、失敗の理由に、上限の秒数と `timeouts.commandSec` を含める

#### 点検

- 全ての手順を適用した後に、`mdmark check` と同じ点検（呼んだ CLI の構造）を実行する
- 文書の本文の知らないマーカー（`unknown_mark`）と今の書き方のマーカー（`legacy_mark`。書き換えない記載は移行の報告に挙げる）と、
  移行の報告に挙げた廃止した図の範囲（`retired_diagram`）は点検しない
- 設定の `check.map.idLinks.mode` は適用せず、`skip` と同じく map の `id:` のリンク先をずれにしない（移行と関係の無いずれで、バージョンを上げられなくなることを防ぐため）
- 図の定義の点検（`diagram_invalid`）は実行する
- ずれが 0 件のときだけバージョンを書き換える

#### 文書のマーカーの移行

マーカーの設定を JSON のオブジェクトで記載するバージョンの移行の手順は、`files` が `[documents]` の `call` の手順 1 つで、[文書](./CLI.mark.md#文書)の文書のマーカーのうち、
名前の後ろが `{` で始まらない記法のマーカーの引数を、[マーカーの設定の共通の決まり](./書き方/記法.mark.md)の「今の引数との対応」の表で JSON のオブジェクトに書き換える。
書き出すのは移行の前のバージョンが適用していた設定だけで、書き出した JSON のオブジェクトを描いた結果は、移行の前のバージョンで書き換える前の記載を描いた結果から、
書き出さない記載の記載の警告を除いたものと同じになる（書き換えない拡張と `libraries` のマーカーの記載の警告は、前と後の両方に残る）。
引数の無くなるマーカーは `<!-- 名前 -->` にする。
コードブロックと行内のコードの中・閉じのマーカー・引数の無いマーカー・マーカーの外の本文は書き換えない。
移行の前のバージョンが適用していなかった記載（`+total` の無い表の `total=` など）・読み込めない記載（知らない絞り込みの種類など）は書き出さず、
拡張と設定の `libraries` のマーカーは引数をキーへ移す対応を持たないため書き換えない。
どれも移行の報告の行（`{文書の相対パス}:{行}: {マーカーの名前}: {記載}: {書き出さない理由か書き換えない理由}`）を標準出力に 1 つずつ記載し、[スクリプトの呼び方](./CLI.mark.md#スクリプトの呼び方)のとおり手順の行の下に出す。
報告の行が無ければ書き換えた文書の数だけを記載する

#### 廃止した図の範囲の移行

`flow`・`sequence` を廃止したバージョンの移行の手順は、`files` が `[config, documents]` の `call` の手順 1 つで、
[文書](./CLI.mark.md#文書)の文書の `<!-- flow -->`・`<!-- sequence -->` の範囲（コードブロックと行内のコードの中を除く）を、
`<!-- map: {"title": "{題名}"} -->` 〜 `<!-- /map -->` の範囲（Mermaid の `mermaid` のブロック 1 つと補足
`<!-- map-data: {JSON のオブジェクト} -->`）に書き換える。
フロー図は `flowchart` にし、`frame` と `lanes` を `subgraph` の入れ子、ノードと線とラベルを同じ ID と向き、
判定フローチャートの開始・質問・アクション・結果のノードを Mermaid のノードの形、ノードの種類を Mermaid のクラス、`flow` 以外の線の種類を補足の `layout` の `line`、
ノードの `href` を `click` の行、ノードの `sub`・`io`・`hint` と線の `tip` と `frame`・`lanes` の `hint` を補足の `notes` の説明にし、
名前の `{{単語}}` を `単語` にする。
シーケンス図は `sequenceDiagram` にし、参加者を `participant`、メッセージを元の順と向き（`reply` は点線の矢印）、`loop` を最後のメッセージから最初までを囲む `loop` 〜 `end`、
メッセージの `tip` を補足の `notes` の説明にする。
文書が使用していたノードの種類と線の種類は、設定の `map.kinds`・`map.lines` に名前・アイコン・形・模様として追記する（同じ名前の行があれば書き換えない）。
座標と大きさは写さず、報告にも挙げない。
map の読み取りが ID として読み取れない `id`（`-`・`.`・空白などを含むもの）と、Mermaid の予約語（`end` など）の `id` は、
図の中で重ならない ID に置き換え（線・補足・`click` の行も同じ ID にする）、元の `id` と置き換えた ID を報告に挙げる。
タイトルの行の範囲・更新日と `stickyTitles` は書き出さず、範囲の外の本文・コードブロックの中は書き換えない。
部品の定義を読み取れない範囲は書き換えない。
設定の `extensions` の拡張が既定の書き出しで持つ `directive` が `flow`・`sequence` のときは、その名前の範囲を書き換えず、
移行の報告にも挙げない（拡張の `directive` は、スクリプトが[知っているマーカー](./CLI.mark.md#知っているマーカー)と同じ読み込み方で取る）。
写さない値と書き換えない範囲は、移行の報告の行（`{文書の相対パス}:{行}: {マーカーの名前}: {項目}: {理由}`）を標準出力に 1 つずつ記載する

#### バージョンの書き換え

設定の `version` を目標のバージョンにする。無ければ最上位の先頭に追加する

#### 変更履歴

パッケージの変更履歴の表のうち、バージョンの列が手元のバージョンより新しく目標のバージョン以下の行を、表の並びで出す。PR の列はリンクの文字（`#40`）だけを出す。

#### 動く Node のバージョン

Node 24 以降

#### ER 図の部品の範囲の移行

`er` を廃止したバージョンの移行の手順は、`files` が `[documents]` の `call` の手順 1 つで、[文書](./CLI.mark.md#文書)の文書の `<!-- er -->` の範囲（コードブロックと行内のコードの中を除く）を、
`<!-- map: {"title": "{題}"} -->` 〜 `<!-- /map -->` の範囲（`erDiagram` の `mermaid` のブロック 1 つと補足
`<!-- map-data: {JSON のオブジェクト} -->`）に書き換える。

テーブルは物理名 `name`、列は型 `type`・名前 `name` と主キー `pk` を `PK`・外部キー `fk` を `FK`、
関係は元 `from` と先 `to` の `id` が指すテーブルの物理名 `name` と両端の多重度（`fromCard`・`toCard`）とラベルにする。

テーブルの論理名 `label` と概要 `desc` を補足の `notes` のテーブルの説明（論理名を先頭に配置し、概要を続ける）、列の `desc` を `notes` の `{テーブル}.{列}` の説明、
`folded` を補足の `layout` のそのテーブルの `collapsed: true` にする。名前の `{{単語}}` を `単語` にする。

座標と大きさ（テーブルの `x`・`y`・`w` と図の `width`）は写さず、報告にも挙げない。

テーブルの `kind`・`color`、列の `nn`、タイトルの行の `scope`・`updated` は書き出さず、範囲の外の本文・コードブロックの中は書き換えない。

次の範囲は書き換えない。

- 部品の定義を読み取れない（JSON として読み取れない・関係が定義に無いテーブルか列を指す）
- map の ER 図の記法で記載できない値を持つ（テーブルの物理名が空白・`{`・`}`・`:`・`"`・`|` を含む、列の型か名前が空白を含む、列の説明か関係のラベルが `"` を含む）
- 物理名 `name` が重なるテーブルを持つ

設定の `extensions` の拡張が既定の書き出しで持つ `directive` が `er` のときは、その名前の範囲を書き換えず、移行の報告にも挙げない。

写さない値と書き換えない範囲は、移行の報告の行（`{文書の相対パス}:{行}: er: {項目}: {理由}`）を標準出力に 1 つずつ記載する

#### map の印の廃止した引数の移行

- map の印の `play`・`interval` を廃止したバージョンの移行の手順は、`files` が `[documents]` の `call` の手順 1 つ（壊す手順ではない）で、
  [文書](./CLI.mark.md#文書)の文書の `<!-- map: {JSON のオブジェクト} -->`（コードブロックと行内のコードの中を除く）から `play`・`interval` のキーを削除し、ほかのキーの値と並びを変えずに、
  `:` と `,` の後ろに空白を 1 つ配置した 1 行の JSON で書き込む。キーが無くなる印は `<!-- map -->` にする。
  JSON として読み取れない引数の印と、`play`・`interval` を持たない印は書き換えない。報告の行は出さず、書き換えた文書の数を記載する

### 副作用

設定・索引・文書を書き換え、設定ファイルのあるフォルダの `.mdmark/backup/{日時}/` にコピーを配置する。`--plan` は何も書き換えない

### 重ねて実行した場合

排他しない。同じフォルダで同時に実行しないことを前提にする

### 関連ページ

- [バージョンを上げる](./導入/バージョンを上げる.md)
- [バージョンを上げる仕組み](./コアコンセプト/バージョンを上げる仕組み.md)

## MCP サーバーを起動する

Claude Code のプラグインがつなぐ MCP の常駐サーバーを、127.0.0.1 の Streamable HTTP で起動する。Ctrl+C（SIGINT）か SIGTERM で止める。

| 名前 | 型 | 説明 |
| --- | --- | --- |
| 標準出力 | `string` | 待ち受けた際に、接続先の URL を 1 行出す（`MCP サーバーを起動しました: http://127.0.0.1:{ポート}/mcp`）<br>出した後は、SIGINT か SIGTERM を受けるまで動き続ける |
| 終了コード | `0 \| 1` | SIGINT か SIGTERM を受けて待ち受けを閉じたら 0、待ち受けを開始できなければ 1 |

### 使用方法

```bash
npx github:shuhei1101/mdmark#v{バージョン} serve
```

### 引数

| 名前 | 必須 / 任意 | 型 | 既定 | 説明 |
| --- | --- | --- | --- | --- |
| `MDMARK_PORT` | 任意 | `string` | `8782` | 待ち受けるポート。プラグインの `.mcp.json` の url も同じ環境変数で決定する<br>1〜65535 の整数 |
| `MDMARK_LAUNCHER` | 任意 | `"systemd" \| "tmux"` | なし | 常駐サーバーを動かしている方法。`setup.js start-server` が指定し、`instructions` が伝える場所を決める |

### 終了コード

| 名前 | 発生条件 |
| --- | --- |
| なし（正常終了） | SIGINT か SIGTERM を受けて待ち受けを閉じた。終了コード 0 |
| なし（ポートが使用されている・終了コード 1） | ・ポートを別のプロセスが使用している<br>・標準エラー出力に、ポートの番号と、`~/.claude/settings.json` の `env` と `mdmark serve` の環境の両方に同じ `MDMARK_PORT` を設定すれば別のポートで動かせること、`mdmark serve` が既に起動しているならそのまま使用できることを出す |
| なし（MDMARK_PORT が使用できない値・終了コード 1） | `MDMARK_PORT` が 1〜65535 の整数でない。標準エラー出力に、受け取った値と 1〜65535 の整数を設定することを出す |

### 決まり

#### 待ち受けるアドレス

127.0.0.1 だけで待ち受ける

#### パス

`/mcp` だけで MCP を受け、ほかのパスは 404

#### Host・Origin

`Host` が `127.0.0.1` か `localhost`（ポート付き）でないリクエストと、`Origin` があってそれが localhost でないリクエストは 403

#### セッション

セッションを持たない（stateless）。リクエストごとに処理し、呼び出しの間で状態を持ち越さない

#### 配布物

配布物は `mdmark serve` を呼んだパッケージから読み込む

#### ログ

起動したときに待ち受ける URL を標準出力に 1 行出す

### 副作用

127.0.0.1 のポートで待ち受ける

### 関連ページ

- [MCPサーバーを起動する](./ClaudeCodeで使用する/MCPサーバーを起動する.mark.md)
