# VSCode拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-104.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-104.ts.yaml?rev=develop) | 設定 / config.ts（`PreviewConfig`・`pickPreviewConfig`・`loadConfig`・`resolveLibraries`・`resolveHtmlScripts`・`resolveMermaid`・`resolveSyntax`・`libraryOrigins`） | `PreviewConfig` を `MdmarkConfig` から導く型にし、除くキーの一覧と取り出し方・各関数の型を合わせる。`loadConfig` の戻り値の説明（8 件のキー）を修正する |
| ドキュメント | [docs/module/MOD-472-102.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-102.ts.yaml?rev=develop) | 書き出し / embed.ts（`embedLocalLibraries`・`embedLocalSyntax`） | `args`・`returns` の型を `MdmarkConfig` の該当するキーの型にする |
| ドキュメント | [docs/module/MOD-472-99.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-99.ts.yaml?rev=develop) / [docs/module/MOD-472-90.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-90.ts.yaml?rev=develop) | 書き出し / export.ts・プレビュー / panel.ts | `PreviewConfig` を受ける型の追従を確認する |
| ドキュメント | [docs/interface/IF-472-21.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-21.ts.yaml?rev=develop) | プレビューを再描画する（制約「設定の取り出し方」） | 取り出すキーを「`MdmarkConfig` のキーのうち `assets` を除くもの」にする |
| ドキュメント | [docs/interface/IF-472-22.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-22.ts.yaml?rev=develop) | プレビューを開く（`render` の `config` の構造） | `config` の構造に `code`・`media` を追加する。`code.wrap`・`media.*` が有効になる正常系を追加する |
| ドキュメント | [docs/interface/IF-472-15.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-15.ts.yaml?rev=develop) | HTMLに書き出す | 書き出した HTML の `config` に `code`・`media` が入る正常系を追加する |
| ドキュメント | [docs/scenario/SC-472-10.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-10.yaml?rev=develop) / [docs/scenario/SC-472-6.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-6.yaml?rev=develop) | VSCodeでプレビューを開く・HTMLに書き出す | `code.wrap`・`media.width`・`media.max-height` を記載した設定でプレビュー・書き出した HTML がその値で描かれるシナリオを追加する |
| ドキュメント | [docs/config/CFG-472-2.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-2.yaml?rev=develop) | 設定: VS Code 拡張機能 | `map`・`code`・`media` の行を追加する |
| ドキュメント | [docs/guide/VSCode拡張機能.mark.md](https://docs.shuhdev.com/mdmark/docs/guide/VSCode%E6%8B%A1%E5%BC%B5%E6%A9%9F%E8%83%BD.mark.md?rev=develop) | 公開ドキュメント『VSCode拡張機能』の「設定ファイルのキー」 | `mermaid`・`map`・`code`・`media` の行を追加する |
| 実装 | [vscode/src/config.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/src/config.ts) | `PreviewConfig`・`PREVIEW_MAP_KEYS`・`PREVIEW_STRING_KEYS`・`pickPreviewConfig` と URL を修正する関数 | 型とキーを `MdmarkConfig` から導く |
| 実装 | [vscode/src/export/embed.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/src/export/embed.ts) / [vscode/src/export/export.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/src/export/export.ts) | 書き出す HTML の `config` と相対パスの値の埋め方 | 型を `MdmarkConfig` から導く |
| テスト | [tests/unit/vscode/src/config.test.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/tests/unit/vscode/src/config.test.ts) / [tests/unit/vscode/src/export/embed.test.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/tests/unit/vscode/src/export/embed.test.ts) | 設定の取り出し・埋め方の単体テスト | キーの一致と `code`・`media` の取り出しのケースを追加する |
| テスト | [vscode/tests/integration/preview-open.test.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/tests/integration/preview-open.test.ts) / [vscode/tests/integration/export.test.ts](https://github.com/shuhei1101/mdmark/blob/356e7d27/vscode/tests/integration/export.test.ts) | プレビューと書き出しの結合テスト | `code.wrap`・`media.width`・`media.max-height` が描いた結果に出るケースを追加する |

<!-- /table -->

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| `PreviewConfig` | `MdmarkConfig` から `mount` に指定しないキー（`assets`）を除いた型にする | 除くキーは 1 つの配列で持ち、型もその配列から導く |
| 取り出すキー | ライブラリ本体の `MdmarkConfig` のキーの一覧から除くキーを除外して導く。値がマップのキーはマップのときだけ、`colorTheme`・`colorScheme` は文字列のときだけ取り出す（今の取り出し方を保つ） | 値の種類（マップ・文字列）の分け方は設計の工程で決める |
| URL を修正する関数・書き出しで埋める関数 | 引数・戻り値の型を `MdmarkConfig["libraries"]`・`MdmarkConfig["html-scripts"]`・`MdmarkConfig["mermaid"]`・`MdmarkConfig["syntax"]` にする | 記載した値に知らない型の値があっても今と同じく mdmark が無視する |
| `code`・`media` | 記載した値のまま `mount` に指定する | 相対パスの解決と CSP の変更は要らない |
| 単体テスト | 実行時の値で `MdmarkConfig` のキーの一覧と、取り出すキーと除くキーの和が一致することを確認する。`code`・`media` の取り出しのケースを追加する | - |
| 結合テスト | プレビューと書き出した HTML で、`code.wrap: true` のコードブロックの折り返しと、`media.width` の動画の幅と `media.max-height` の高さの上限を確認する | 不具合は拡張機能の画面で有効にならないことなので、描いた結果で確認する |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `74c61acf..5ecb1b5d` | VSCodeでプレビューを開く・HTMLに書き出すに、`code.wrap`・`media` が有効になる正常シナリオを追加 |
| インターフェース定義設計 | `5ecb1b5d..362f5c64` | プレビューを再描画する（制約「設定の取り出し方」）・プレビューを開く（`render` の `config` を制約「設定の取り出し方」の参照にし、正常系を追加）・HTMLに書き出す（正常系を追加） |
| モジュール構成設計 | `362f5c64..5c8bf758` | 設定と機能 / config.ts に `MDMARK_CONFIG_KEYS` を追加し、設定 / config.ts の `PreviewConfig` を `MdmarkConfig` から導く型にした。URL を修正する関数・書き出しで埋める関数・パネルの値の型を `MdmarkConfig` の該当するキーの型にした |
| モジュール構成設計 | `bb274f0a..cbe3f21b` | `test_load_config_when_all_keys` の値を、各キーの検めに通る値にした |
| モジュール構成設計 | `833fbe73..ad22fda3` | `test_library_origins` の条件から文字列でない値 `d: 1` を除いた |
| モジュール構成設計 | `b307934a..8ddb19f0` | Webview / messages.ts の `InspectedElement` に `width`・`clientWidth`・`clientHeight`・`scrollWidth`・`maxHeight` を追加し、document-view.ts の `test_inspect` とプレビューを開くの制約「Webview とのメッセージ」を合わせた |

## テスト結果

### 単体

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| `tests/unit/vscode/src/config.test.ts` | 全実行 | 変更 | ✅ | `test_load_config_when_code_and_media`・`test_load_config_when_all_keys` を追加し、`test_library_origins` の値から文字列でない値を除いた<br>Red: `テスト結果/20261208192319_833fbe73_単体テスト.log`<br>全 pass: `テスト結果/20261208192554_00bf0f78_単体テスト.log` |
| `tests/unit/vscode/src/webview/features/preview/panel/document-view.browser.test.ts` | `test_inspect` | 変更 | ✅ | 調べた要素の `width`・`clientWidth`・`clientHeight`・`scrollWidth`・`maxHeight` を確認する<br>Red: `テスト結果/20261208193557_4284e273_単体テスト.log` |
| 単体テスト（フロント）の全件 | 全実行 | 実行のみ | ✅ | 3250 テスト pass（ランナー）<br>`テスト結果/20261208192554_00bf0f78_単体テスト.log` |
| 単体テスト（フロント）の全件（`InspectedElement` の追加の後） | 全実行 | 実行のみ | ✅ | 3250 テスト pass（ランナー）<br>`テスト結果/20261208193835_e05bab0a_単体テスト.log` |

`test_library_origins` は、`libraryOrigins` の `libraries` の型を `MdmarkConfig["libraries"]`（値が文字列）にしたため、条件の `d: 1` が型の検査を通らなくなった。設定の検めが文字列でない値を落とすため、設計書（MOD-472-104）と合わせて `d: 1` を除いた。

lint: `テスト結果/20261208192322_00bf0f78_lint.log`・`テスト結果/20261208193835_e05bab0a_lint.log`（`tests/unit/src/tree/tree.syntax.test.ts` の info は base ブランチからあるもの）

### 結合テストの実行範囲

#### 結合テスト（フロント）（TL-3）

| 変更したファイル | 結果 | 実行する結合テスト | 結合テストが無いエントリーポイント |
| --- | --- | --- | --- |
| `docs/config/CFG-472-2.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/guide/VSCode拡張機能.mark.md` | R7（実行に影響しない文書） | - | - |
| `docs/interface/IF-472-15.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/interface/IF-472-21.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/interface/IF-472-22.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/module/MOD-472-102.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/module/MOD-472-104.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/module/MOD-472-116.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/module/MOD-472-304.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/module/MOD-472-52.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/module/MOD-472-59.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/module/MOD-472-90.ts.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/README.md` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/VSCode拡張機能.mark.md` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/requirements.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/tasks.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/テスト結果/20261208192319_833fbe73_単体テスト.log` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/テスト結果/20261208192322_00bf0f78_lint.log` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/テスト結果/20261208192554_00bf0f78_単体テスト.log` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/テスト結果/20261208193557_4284e273_単体テスト.log` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/テスト結果/20261208193835_e05bab0a_lint.log` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/テスト結果/20261208193835_e05bab0a_単体テスト.log` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/テスト結果/20261208200124_7586364c_lint.log` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/テスト結果/20261208200801_7586364c_結合テスト.log` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/ライブラリ本体.mark.md` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/反映作業/VS Code 拡張機能の入れ替え/dry-run.log` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/反映作業/VS Code 拡張機能の入れ替え/実行.sh` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/反映作業/VS Code 拡張機能の入れ替え/疎通確認.sh` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/反映作業/VS Code 拡張機能の入れ替え/確認.sh` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/反映作業/index.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/pr/913/要件.mark.md` | R7（実行に影響しない文書） | - | - |
| `docs/pr/files.yml` | R7（実行に影響しない文書） | - | - |
| `docs/scenario/SC-472-10.yaml` | R7（実行に影響しない文書） | - | - |
| `docs/scenario/SC-472-6.yaml` | R7（実行に影響しない文書） | - | - |
| `src/config-files.ts` | R7（`validateConfig` が `code` を検める。`mdmark check` が設定の誤りを返す） | `tests/integration/lib/check-config.test.ts` | - |
| `src/config.ts` | R7（定数 `MDMARK_CONFIG_KEYS` を追加しただけで、描画は変えない） | - | - |
| `tests/unit/src/config-files.test.ts` | R7（単体テスト） | - | - |
| `tests/unit/vscode/src/config.test.ts` | R7（単体テスト） | - | - |
| `tests/unit/vscode/src/webview/features/preview/panel/document-view.browser.test.ts` | R7（単体テスト） | - | - |
| `vscode/package-lock.json` | R7（VS Code 拡張機能のプレビューと書き出しの設定） | `vscode/tests/integration`（補足「VS Code 拡張機能」のコマンドは全てのファイルを回す） | - |
| `vscode/package.json` | R7（VS Code 拡張機能のプレビューと書き出しの設定） | `vscode/tests/integration`（補足「VS Code 拡張機能」のコマンドは全てのファイルを回す） | - |
| `vscode/src/config.ts` | R7（VS Code 拡張機能のプレビューと書き出しの設定） | `vscode/tests/integration`（補足「VS Code 拡張機能」のコマンドは全てのファイルを回す） | - |
| `vscode/src/export/embed.ts` | R7（VS Code 拡張機能のプレビューと書き出しの設定） | `vscode/tests/integration`（補足「VS Code 拡張機能」のコマンドは全てのファイルを回す） | - |
| `vscode/src/messages.ts` | R7（VS Code 拡張機能のプレビューの Webview と、その結合テストの共通の処理） | `vscode/tests/integration`（補足「VS Code 拡張機能」のコマンドは全てのファイルを回す） | - |
| `vscode/src/preview/panel.ts` | R7（VS Code 拡張機能のプレビューと書き出しの設定） | `vscode/tests/integration`（補足「VS Code 拡張機能」のコマンドは全てのファイルを回す） | - |
| `vscode/src/webview/features/preview/panel/document-view.ts` | R7（VS Code 拡張機能のプレビューの Webview と、その結合テストの共通の処理） | `vscode/tests/integration`（補足「VS Code 拡張機能」のコマンドは全てのファイルを回す） | - |
| `vscode/tests/integration/export.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/export.test.ts` | - |
| `vscode/tests/integration/helpers.ts` | R7（VS Code 拡張機能のプレビューの Webview と、その結合テストの共通の処理） | `vscode/tests/integration`（補足「VS Code 拡張機能」のコマンドは全てのファイルを回す） | - |
| `vscode/tests/integration/preview-open.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/preview-open.test.ts` | - |
| `vscode/tests/integration/release.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/release.test.ts` | - |

### 結合

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| `vscode/tests/integration/preview-open.test.ts` | `test_normal_when_code_wrap_and_media` | 変更 | ✅ | IF-472-22 の正常系（コードブロックの既定の折り返しと動画の大きさ）<br>`テスト結果/20261208200801_7586364c_結合テスト.log` |
| `vscode/tests/integration/export.test.ts` | `test_normal_when_code_wrap_and_media` | 変更 | ✅ | IF-472-15 の正常系（コードブロックの既定の折り返しと動画の大きさ）<br>`テスト結果/20261208200801_7586364c_結合テスト.log` |
| `vscode/tests/integration/release.test.ts` | `test_normal`・`test_error_when_version_mismatch` | 変更 | ✅ | 拡張機能のバージョンを 0.3.1 に上げたため、期待するバージョンを 0.3.1 にした<br>`テスト結果/20261208200801_7586364c_結合テスト.log` |
| `vscode/tests/integration` の全件 | 全実行 | 実行のみ | ✅ | 100 テスト pass（ランナー）<br>`テスト結果/20261208200801_7586364c_結合テスト.log` |
| [tests/integration/lib/check-config.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/lib/check-config.test.ts) | 全実行 | 実行のみ | ✅ | 41 テスト pass（ランナー）<br>`テスト結果/20261208200801_7586364c_結合テスト.log` |

`vscode/tests/integration/helpers.ts` は、`InspectedElement` の型を `vscode/src/messages.ts` から読み込むようにし、見本の Markdown と設定をプレビューと書き出しのテストで共有した。
VS Code 拡張機能の結合テストのファイルは、インターフェース定義の `test_file` のスキーマ（`tests/` で始まる）に合わないため、既存のインターフェース定義と同じく `flows[].test` だけを記入している。

lint: `テスト結果/20261208200124_7586364c_lint.log`
