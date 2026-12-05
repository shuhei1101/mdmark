# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| シナリオ | VSCodeでプレビューを開く（SC-472-10） | Markdown の横にプレビューを開く | 1 つのパネルを開く・既に開いているときの流れに変える |
| シナリオ | 記載した内容をプレビューに映す（SC-472-77） | 書き換え・背面から戻す・リロードで再描画する | エディタを切り替えたときの描き直しを追加する |
| シナリオ | エディタとプレビューのスクロールを合わせる（SC-472-14） | 元の行番号でエディタとプレビューを合わせる | 文書の切り替えと倍率の変更の後の追従を追加する |
| シナリオ | 差分ビューの変更をプレビューで確認する（SC-472-48） | 差分のパネル | 差分のパネルとの関係に合わせて追随する |
| シナリオ | VSCodeで記載しながら確認してPDFにする（SC-472-88） | 複合ユースケース | 流れは変わらず、単一ユースケースの変更に追随する |
| インターフェース定義 | プレビューを開く（IF-472-22） | パネルを開く入出力 | 文書ごとのパネルを 1 つのパネルに変える |
| インターフェース定義 | プレビューを再描画する（IF-472-21） | 再描画 | 文書ごとのパネル・背面のパネルを前提にしたフローを変える |
| インターフェース定義 | プレビューをリロードする（IF-472-20） | リロード | パネルは 1 つのままの前提を合わせる |
| インターフェース定義 | スクロールを合わせる（IF-472-17） | スクロールの同期 | 文書の切り替えと倍率に合わせる |
| 画面設計 | VSCodeのプレビュー（SCR-472-2） | プレビューのパネル | タブのタイトル `preview-title` を切り替えた文書に合わせ、拡大・縮小の操作を追加する |
| 画面設計 | VSCodeのコマンドと通知（SCR-472-1） | コマンドパレットのコマンド | 拡大・縮小・倍率を戻すのコマンドを追加する |
| 設定 | 設定: VS Code 拡張機能（CFG-472-2） | `mdmark.*` の設定 | 倍率の保持で設定のキーを持つときだけ追加する |
| モジュール構成 | VS Code 拡張機能 / プレビュー（MOD-472-18）・manager.ts（MOD-472-89）・panel.ts（MOD-472-90）・scroll-guard.ts（MOD-472-91） | パネルの管理・1 つのパネルの処理 | 文書ごとの `panels` を 1 つのパネルと描く文書の切り替えに変える |
| モジュール構成 | VS Code 拡張機能 / Webview（MOD-472-16）・messages.ts（MOD-472-52）・scroll.ts（MOD-472-56）・use-scroll-sync.ts（MOD-472-66）・panel-screen.tsx（MOD-472-75）・panel.css（MOD-472-80） | Webview の描画とスクロール | 倍率の適用と、倍率を考えた行と位置の変換を追加する |
| モジュール構成 | VS Code 拡張機能 / 拡張機能の入口（MOD-472-19）・extension.ts（MOD-472-96）・package.json（MOD-472-84） | コマンド・ショートカットの登録 | 拡大・縮小のコマンドとショートカットを追加する |
| 実装 | [vscode/src/preview/manager.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/manager.ts) | 文書のキーごとに `createWebviewPanel` でパネルを作る | 1 つのパネルに変える |
| 実装 | [vscode/src/preview/panel.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/panel.ts) | 1 つのパネルの HTML・メッセージ・再描画 | 描く文書を差し替えられるようにする |
| 実装 | [vscode/src/webview/](https://github.com/shuhei1101/mdmark/tree/develop/vscode/src/webview) | Webview の React の画面 | 倍率の適用とスクロールの変換 |
| 実装 | [vscode/package.json](https://github.com/shuhei1101/mdmark/blob/develop/vscode/package.json) | `contributes` のコマンド・ショートカット | 拡大・縮小のコマンドとショートカットを追加する |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| パネルの数 | 差分でないプレビューのパネルは VS Code の中で 1 つにする。開くコマンドを実行したときに既にパネルがあれば、そのパネルにアクティブな文書を描いて表に出す。パネルはコマンドが指す列（`mdmark.openPreviewToSide` は横の列、`mdmark.openPreview` はエディタと同じ列）へ移す | 差分のパネルは変更前と変更後の組ごとに分けたまま、追従の対象にしない（要件で A に確定） |
| エディタへの追従 | アクティブなエディタが Markdown に変わったら、パネルにその文書を描き直し、タブのタイトルをその文書の名前にする | Markdown でないエディタへ移ったときは、最後に描いた Markdown を出し続ける（要件で A に確定）。差分ビューの変更後の側は Markdown のエディタとして扱う。プレビューのリンクで開いた Markdown にも同じく追従する |
| スクロールの追従 | 描き直した後は、切り替えた先のエディタの見えている行へプレビューを合わせる | - |
| 拡大・縮小の操作 | 拡大・縮小・倍率を戻すの 3 つのコマンドと、プレビューにフォーカスがあるときの `Ctrl` + `=`・`Ctrl` + `-`・`Ctrl` + `0`（macOS は `Cmd`）のショートカットを追加する | 拡大・縮小と `Ctrl` + テンキーの `0` は VS Code の画面の拡大・縮小と同じキー（`Ctrl` + `Shift` + `=`・テンキーの `+`・`-` も含む）。`Ctrl` + `0` は、プレビューにフォーカスがある間だけ既定の「サイドバーにフォーカス」（`workbench.action.focusSideBar`）を上書きする。倍率は `0.5` から `3` までの 13 段階で、既定は `1` |
| 倍率の適用 | 描いた文書の要素に倍率を適用し、VS Code 本体のズームとは独立させる | 倍率は `globalState` の `mdmark.previewZoom` に保存し、全てのパネルで共有して再起動しても保つ（要件で C に確定） |
| 倍率とスクロール | 行と位置の変換（`scroll.ts`）を倍率を適用した後の位置で計算し、倍率を変えたときは変える前に見えていた行を保つ | `scroll-guard.ts` の捨てる判定も倍率の変更で誤らないようにする |
| 既存機能への影響 | リロード・設定を開く・リンクを開く・テーマの切り替え・背面から戻したときのスクロールの復元を、1 つのパネルの前提で動かす | 結合テストの既存のケースを 1 つのパネルの前提に合わせる |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | [99aeed9..deea6b1](https://github.com/shuhei1101/mdmark/compare/99aeed907b9654d6ac38bd33241af6454c731619...deea6b162e305ccfccde8a4e7df9b619e39a5785) | レビュー指摘の反映を含む |
| インターフェース定義設計 | [a601633..b74a725](https://github.com/shuhei1101/mdmark/compare/a601633c...b74a7258ef19fe82444b85b04e39d32fcd438d90) | 倍率の保持を要件で C に確定 |
| インターフェース定義設計 | [25d15f7..155697f](https://github.com/shuhei1101/mdmark/compare/25d15f7...155697fecf006636eb856cc79bc60cf5d6235498) | レビュー指摘の反映（リロードの対象・保持した倍率で開くフロー・`ctrl+0` の上書き） |
| 画面設計 | [1c6c891..e4eb0dd](https://github.com/shuhei1101/mdmark/compare/1c6c891c...e4eb0ddda106119e67c0e3613f8fcda07a81e887) | 細部の IF-472-21 の参照先の修正を含む |
| モジュール構成設計 | [e4eb0dd..b46266f](https://github.com/shuhei1101/mdmark/compare/e4eb0ddda106119e67c0e3613f8fcda07a81e887...b46266f69cec81336a6ae8be14d2bef6c29a154e) | 描く Markdown を替えたときの `<base>` の扱いで IF-472-22 の制約「パネル」を修正 |
| モジュール構成設計 | [3b41d52..0a4cadc](https://github.com/shuhei1101/mdmark/compare/3b41d527...0a4cadca411a26f454cc6aca3e0df21afeb52c76) | レビュー指摘の反映（別のフォルダへ替えたときの HTML の入れ直しを IF-472-21・SC-472-77 に記載） |
| モジュール構成設計 | [d1b6f43..d5c0bcb](https://github.com/shuhei1101/mdmark/compare/d1b6f43cad4757a32358d18dd1c9728d85be3680...d5c0bcbee8d9ae2b6a85d1654a247599e2a54b42) | 実装のレビューの提案の反映（`rendered` に描いた `render` の `uri` を持たせ、替えた先の `uri` の `rendered` でだけエディタの行へ合わせる） |
| モジュール構成設計 | [999c7f4..eab6623](https://github.com/shuhei1101/mdmark/compare/999c7f4...eab6623ff2fa5f9ba90f93ace07fd7f470616177) | 結合テストの作成で、テストのときの戻り値に `mdmark.previewZoom` の参照・記載（`readPreviewZoom`・`writePreviewZoom`）と `mdmark.previewOpen` の参照（`isPreviewOpen`）を追加（MOD-472-96・IF-472-22・IF-900-1） |
| モジュール構成設計 | [aed9372..55f433d](https://github.com/shuhei1101/mdmark/compare/aed93727dacc3d0d29b88e131251e1a3ea26eb26...55f433de18207d207cee8631e1dffdf4acd7755b) | 結合テストの作成で見つけた実装の修正を反映（`openPreview` の列をアクティブなタブグループの列に解決する・倍率の中の `getBoundingClientRect` を `scrollTop` の単位に換算する。IF-472-22・IF-472-17・MOD-472-56・MOD-472-59） |
| モジュール構成設計 | [d75a2bd..b61ba10](https://github.com/shuhei1101/mdmark/compare/d75a2bd3f8812b0a97420987e0e463ebe5db80be...b61ba109ffb714a497f9c260333235381f9d78ff) | 結合テストの作成で見つけた実装の修正を反映（倍率を `PreviewManager` に持ち、`globalState` は保存先にだけ使う。MOD-472-89・MOD-472-90・MOD-472-96・IF-472-22） |

## テスト結果

| 工程 | 結果 | 理由 |
| --- | --- | --- |
| ドキュメント修正 | 実行しない | 変えたのは利用者向けのガイド（`docs/guide/`）と用語集だけで、対応する単体・結合テストが無い。Markdown の記法は `mdmark check`（`--base origin/develop`）でずれが無いことを確認した |

### 単体

ランナーで全件を実行し、全て pass した（`テスト結果/20261205165122_d75a2bd_単体テスト.log`）。
表は変えたファイルの行だけを並べる。
lint は `テスト結果/20261205165122_bf111bf_lint.log` で、違反は無い。

<!-- table: {"kind": "data"} -->

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| `tests/unit/vscode/src/preview/zoom.test.ts` | 全実行 | 新規 | ✅ | `テスト結果/20261205165122_d75a2bd_単体テスト.log` |
| `tests/unit/vscode/src/preview/follow.test.ts` | 全実行 | 新規 | ✅ | `テスト結果/20261205165122_d75a2bd_単体テスト.log` |
| [tests/unit/vscode/src/preview/diff-target.test.ts](https://github.com/shuhei1101/mdmark/blob/c4cd177119ba750e89eb8ecb50cd79cacb6afbfe/tests/unit/vscode/src/preview/diff-target.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_単体テスト.log` |
| [tests/unit/vscode/src/webview/features/preview/panel/boot.browser.test.ts](https://github.com/shuhei1101/mdmark/blob/c4cd177119ba750e89eb8ecb50cd79cacb6afbfe/tests/unit/vscode/src/webview/features/preview/panel/boot.browser.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_単体テスト.log` |
| [tests/unit/vscode/src/webview/features/preview/panel/document-view.browser.test.ts](https://github.com/shuhei1101/mdmark/blob/c4cd177119ba750e89eb8ecb50cd79cacb6afbfe/tests/unit/vscode/src/webview/features/preview/panel/document-view.browser.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_単体テスト.log` |
| [tests/unit/vscode/src/webview/features/preview/panel/hooks/use-scroll-sync.browser.test.tsx](https://github.com/shuhei1101/mdmark/blob/c4cd177119ba750e89eb8ecb50cd79cacb6afbfe/tests/unit/vscode/src/webview/features/preview/panel/hooks/use-scroll-sync.browser.test.tsx) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_単体テスト.log` |
| [tests/unit/vscode/src/webview/features/preview/panel/panel-screen.browser.test.tsx](https://github.com/shuhei1101/mdmark/blob/c4cd177119ba750e89eb8ecb50cd79cacb6afbfe/tests/unit/vscode/src/webview/features/preview/panel/panel-screen.browser.test.tsx) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_単体テスト.log`。実装のレビューの提案で、`test_panel_screen_when_rendered` に `rendered` が `render` の `uri` を持つことの確認を追加した |
| [tests/unit/vscode/src/webview/features/preview/panel/scroll.browser.test.ts](https://github.com/shuhei1101/mdmark/blob/c4cd177119ba750e89eb8ecb50cd79cacb6afbfe/tests/unit/vscode/src/webview/features/preview/panel/scroll.browser.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_単体テスト.log`。結合テストの作成で、倍率の中の `getBoundingClientRect` の換算の倍率の `test_collect_anchors_when_scaled`・`test_top_inset_when_scaled` を追加した |

<!-- /table -->

### 結合

ランナーで `vscode/tests/integration` の全てを実行し、98 件全て pass した（`テスト結果/20261205165122_d75a2bd_結合テスト.log`）。
表は変えたファイルの行だけを並べる。
補助関数の [vscode/tests/integration/helpers.ts](https://github.com/shuhei1101/mdmark/blob/bf111bfb/vscode/tests/integration/helpers.ts) は、どのファイルも使用するため全て実行した。

<!-- table: {"kind": "data"} -->

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [vscode/tests/integration/preview-zoom.test.ts](https://github.com/shuhei1101/mdmark/blob/bf111bfb/vscode/tests/integration/preview-zoom.test.ts) | 全実行 | 新規 | ✅ | `テスト結果/20261205165122_d75a2bd_結合テスト.log`。プレビューを拡大・縮小する.ts の全てのフロー |
| [vscode/tests/integration/preview-rerender.test.ts](https://github.com/shuhei1101/mdmark/blob/bf111bfb/vscode/tests/integration/preview-rerender.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_結合テスト.log`。アクティブなエディタへの追従（Markdown・Markdown でないエディタ・差分ビューの変更後の側・隠れている間の切り替え・同じフォルダの切り替え）を追加した |
| [vscode/tests/integration/preview-open.test.ts](https://github.com/shuhei1101/mdmark/blob/bf111bfb/vscode/tests/integration/preview-open.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_結合テスト.log`。差分でないパネルがあれば作らずに対象の Markdown を描いて表に出すフローと、横の列のパネルをエディタの列へ移すフローを追加した |
| [vscode/tests/integration/scroll-sync.test.ts](https://github.com/shuhei1101/mdmark/blob/bf111bfb/vscode/tests/integration/scroll-sync.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_結合テスト.log`。倍率を変えたときのスクロールの合わせ方を追加した |
| [vscode/tests/integration/preview-link.test.ts](https://github.com/shuhei1101/mdmark/blob/bf111bfb/vscode/tests/integration/preview-link.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_結合テスト.log`。外部の URL を開いてもプレビューの文書が変わらないことの確認を追加した |
| [vscode/tests/integration/commands.test.ts](https://github.com/shuhei1101/mdmark/blob/bf111bfb/vscode/tests/integration/commands.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_結合テスト.log`。倍率のコマンド・ショートカット・コマンドパレットの条件を追加した |
| [vscode/tests/integration/release.test.ts](https://github.com/shuhei1101/mdmark/blob/bf111bfb/vscode/tests/integration/release.test.ts) | 全実行 | 変更 | ✅ | `テスト結果/20261205165122_d75a2bd_結合テスト.log`。拡張機能のバージョンを 0.3.0 に合わせた |

<!-- /table -->

### 結合テストの実行範囲

層の一覧と対応表を持たないため、全てのファイルを R7 で判定した。
VS Code 拡張機能の結合テストは `vscode/tests/integration` の全てのファイルがプレビューを開いて通るため、フォルダの全てを実行する。

<!-- table: {"kind": "data"} -->

| 変更したファイル | 結果 | 実行する結合テスト | 結合テストが無いエントリーポイント |
| --- | --- | --- | --- |
| `docs/guide/VSCodeで確認する-プレビューを開く.md` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/guide/VSCodeで確認する-差分をプレビューで確認する.md` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/guide/VSCode拡張機能.mark.md` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/guide/用語集.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/interface/IF-472-17.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/interface/IF-472-19.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/interface/IF-472-20.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/interface/IF-472-21.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/interface/IF-472-22.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/interface/IF-900-1.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/interface/index.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-18.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-52.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-53.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-54.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-56.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-59.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-63.tsx.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-64.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-66.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-74.tsx.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-75.tsx.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-84.json.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-89.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-90.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-93.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-96.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-472-98.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-900-1.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/MOD-900-2.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/module/index.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/README.mark.md` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/VS Code 拡張機能.mark.md` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/confirmations.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/requirements.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/tasks.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/テスト結果/20261205151844_3074ca7_単体テスト.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/テスト結果/20261205152205_28769ae_単体テスト.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/テスト結果/20261205152929_af48e12_単体テスト.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/テスト結果/20261205153400_af48e12_lint.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/テスト結果/20261205153800_ca349b2_lint.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/テスト結果/20261205153931_ca349b2_単体テスト.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/テスト結果/20261205165122_bf111bf_lint.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/テスト結果/20261205165122_d75a2bd_単体テスト.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/テスト結果/20261205165122_d75a2bd_結合テスト.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/反映作業/VS Code 拡張機能の入れ替え/dry-run.log` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/反映作業/VS Code 拡張機能の入れ替え/実行.sh` | R7（反映作業のスクリプト。結合テストが参照しない） | - | - |
| `docs/pr/900/反映作業/VS Code 拡張機能の入れ替え/疎通確認.sh` | R7（反映作業のスクリプト。結合テストが参照しない） | - | - |
| `docs/pr/900/反映作業/VS Code 拡張機能の入れ替え/確認.sh` | R7（反映作業のスクリプト。結合テストが参照しない） | - | - |
| `docs/pr/900/反映作業/index.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/900/要件.mark.md` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/pr/files.yml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/scenario/SC-472-10.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/scenario/SC-472-14.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/scenario/SC-472-31.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/scenario/SC-472-48.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/scenario/SC-472-77.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/scenario/SC-900-1.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/scenario/index.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/screen/SCR-472-1.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `docs/screen/SCR-472-2.ts.yaml` | R7（設計書・文書。結合テストが参照しない） | - | - |
| `tests/files.yaml` | R7（管理用の YAML。結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/preview/diff-target.test.ts` | R7（単体テスト。結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/preview/follow.test.ts` | R7（単体テスト。結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/preview/zoom.test.ts` | R7（単体テスト。結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/webview/features/preview/panel/boot.browser.test.ts` | R7（単体テスト。結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/webview/features/preview/panel/document-view.browser.test.ts` | R7（単体テスト。結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/webview/features/preview/panel/hooks/use-scroll-sync.browser.test.tsx` | R7（単体テスト。結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/webview/features/preview/panel/panel-screen.browser.test.tsx` | R7（単体テスト。結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/webview/features/preview/panel/scroll.browser.test.ts` | R7（単体テスト。結合テストが参照しない） | - | - |
| `tests/unit/vscode/src/webview/webview-helpers.ts` | R7（単体テスト。結合テストが参照しない） | - | - |
| `vscode/files.yaml` | R7（管理用の YAML。結合テストが参照しない） | - | - |
| `vscode/package-lock.json` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/package.json` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/deps.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/extension.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/messages.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/preview/diff-target.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/preview/follow.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/preview/manager.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/preview/panel.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/preview/zoom.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/webview/app/app.tsx` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/webview/features/preview/panel/boot.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/webview/features/preview/panel/document-view.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/webview/features/preview/panel/hooks/use-document-view.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/webview/features/preview/panel/hooks/use-scroll-sync.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/webview/features/preview/panel/scroll.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/webview/features/preview/panel/panel-screen.stories.tsx` | R7（ストーリーだけの変更。VS Code 拡張機能の結合テストは参照しない） | - | - |
| `vscode/src/webview/features/preview/panel/panel-screen.tsx` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/webview/main.tsx` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/src/webview/shared/adapters/vscode-api.ts` | R7（拡張機能のコード。パネル・コマンド・Webview はどの VS Code 拡張機能の結合テストもプレビューを開いて通る） | `vscode/tests/integration` | - |
| `vscode/tests/integration/commands.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/commands.test.ts` | - |
| `vscode/tests/integration/helpers.ts` | R7（結合テストの補助関数。どの VS Code 拡張機能の結合テストも使用する） | `vscode/tests/integration` | - |
| `vscode/tests/integration/preview-link.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/preview-link.test.ts` | - |
| `vscode/tests/integration/preview-open.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/preview-open.test.ts` | - |
| `vscode/tests/integration/preview-rerender.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/preview-rerender.test.ts` | - |
| `vscode/tests/integration/preview-zoom.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/preview-zoom.test.ts` | - |
| `vscode/tests/integration/release.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/release.test.ts` | - |
| `vscode/tests/integration/scroll-sync.test.ts` | R2（結合テストのファイル） | `vscode/tests/integration/scroll-sync.test.ts` | - |

<!-- /table -->
