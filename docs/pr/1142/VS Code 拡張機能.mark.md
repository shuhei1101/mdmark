# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/scenario/SC-472-10.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-10.yaml?rev=develop) | 単一ユースケース『VSCodeでプレビューを開く』 | 更新対象 |
| ドキュメント | [docs/interface/IF-472-22.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-22.ts.yaml?rev=develop) | インターフェース定義『プレビューを開く』 | 更新対象。dist-tags の待ち |
| ドキュメント | [docs/interface/IF-472-20.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-20.ts.yaml?rev=develop) | インターフェース定義『プレビューをリロードする』 | 更新対象。待つ間の表示 |
| ドキュメント | [docs/interface/IF-472-23.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-23.ts.yaml?rev=develop) | インターフェース定義『拡張機能の配布物を作る』 | 更新対象。ジョブの上限 |
| ドキュメント | [docs/interface/IF-472-16.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-16.ts.yaml?rev=develop) | インターフェース定義『PDFに印刷する』 | 更新対象。印刷の待ち |
| ドキュメント | [docs/interface/IF-472-15.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-15.ts.yaml?rev=develop) | インターフェース定義『HTMLに書き出す』 | 更新対象。dist-tags と配布物の取得の待ち |
| ドキュメント | [docs/screen/SCR-472-2.ts.yaml](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-2.ts.yaml?rev=develop) | 画面設計『VSCodeのプレビュー』 | 更新対象。読み込み中の表示の表示条件 |
| ドキュメント | [docs/screen/SCR-472-1.ts.yaml](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-1.ts.yaml?rev=develop) | 画面設計『VSCodeのコマンドと通知』 | 更新対象。書き出しの進捗の通知 |
| ドキュメント | [docs/config/CFG-472-2.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-2.yaml?rev=develop) | 設定『VS Code 拡張機能』 | 更新対象 |
| ドキュメント | [docs/nonfunctional/NFR-472-1.yaml](https://docs.shuhdev.com/mdmark/docs/nonfunctional/NFR-472-1.yaml?rev=develop) | 非機能要件 | 更新対象。NFR-8・NFR-10 |
| ドキュメント | [docs/module/MOD-472-22.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-22.ts.yaml?rev=develop) | モジュール構成『version.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-90.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-90.ts.yaml?rev=develop) | モジュール構成『panel.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-99.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-99.ts.yaml?rev=develop) | モジュール構成『export.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-100.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-100.ts.yaml?rev=develop) | モジュール構成『html.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-369.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-369.ts.yaml?rev=develop) | モジュール構成『dist.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-103.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-103.ts.yaml?rev=develop) | モジュール構成『settings.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-55.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-55.ts.yaml?rev=develop) | モジュール構成『load-mdmark.ts』 | 更新対象 |
| ドキュメント | [docs/module/MOD-472-60.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-60.ts.yaml?rev=develop) | モジュール構成『use-load-mdmark.ts』 | 更新対象。時間切れの場合に `HEAD` を送信しない分岐 |
| ドキュメント | [docs/module/MOD-472-59.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-59.ts.yaml?rev=develop) | モジュール構成『document-view.ts』 | 更新対象。再生の確認の待ち |
| ドキュメント | [docs/module/MOD-472-86.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-86.ts.yaml?rev=develop) | モジュール構成『index.ts（結合テストの起動）』 | 更新対象。Mocha の `timeout` |
| ドキュメント | [docs/module/MOD-472-84.json.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-84.json.yaml?rev=develop) | モジュール構成『package.json』 | 更新対象。設定のキーとバージョン |
| ドキュメント | `docs/module/MOD-1142-5.ts.yaml` | モジュール構成『loading.ts』 | 新規。待つ間の表示を出すまでの時間 |
| ドキュメント | [docs/module/MOD-472-92.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-92.ts.yaml?rev=develop) | モジュール構成『html.ts（プレビュー）』 | 更新対象。registry の応答を待つ間の HTML |
| ドキュメント | [docs/module/MOD-472-53.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-53.ts.yaml?rev=develop) | モジュール構成『boot.ts』 | 更新対象。待ち始めた時刻と上限の受け取り |
| ドキュメント | [docs/module/MOD-472-52.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-52.ts.yaml?rev=develop) | モジュール構成『messages.ts』 | 更新対象。時間切れの通知 |
| ドキュメント | [docs/module/MOD-472-75.tsx.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-75.tsx.yaml?rev=develop) | モジュール構成『panel-screen.tsx』 | 更新対象。待つ間の表示と時間切れの送信 |
| ドキュメント | [docs/module/MOD-472-106.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-106.ts.yaml?rev=develop) | モジュール構成『extensions-bundle.ts』 | 更新対象。URL の取得の上限 |
| 実装 | [vscode/src/version.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/version.ts) | dist-tags の取得 | 更新対象 |
| 実装 | [vscode/src/preview/panel.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/panel.ts) | プレビューのパネル | 更新対象 |
| 実装 | [vscode/src/export/export.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/export/export.ts) | 書き出し | 更新対象 |
| 実装 | [vscode/src/export/html.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/export/html.ts) | 書き出す HTML | 更新対象 |
| 実装 | [vscode/src/export/dist.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/export/dist.ts) | 配布物の取得 | `fetch` に上限が無い |
| 実装 | [vscode/src/settings.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/settings.ts) | 設定の読み取り | 更新対象 |
| 実装 | [vscode/src/webview/features/preview/panel/load-mdmark.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/load-mdmark.ts) | Webview での配布物の読み込み | `import()` に上限が無い |
| 実装 | [vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.ts) | 配布物の読み込みの結果の通知 | 更新対象 |
| 実装 | [vscode/src/webview/features/preview/panel/document-view.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/document-view.ts) | Webview の検査 | `INSPECT_PLAY_MS` |
| 実装 | [vscode/tests/integration/index.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/index.ts) | 結合テストの起動 | Mocha の `timeout` |
| 実装 | [vscode/package.json](https://github.com/shuhei1101/mdmark/blob/develop/vscode/package.json) | 設定のキーとバージョン | 更新対象 |

<!-- /table -->

## 変更方針

値の「案」は、後の工程で決める論点（[要件](./要件.mark.md)）の推奨の案による。設計の工程で確定した値に書き換える。

<!-- table: {"kind": "data"} -->

| 待機対象 | 箇所 | 変更前 | 変更後の案 | 補足 |
| --- | --- | --- | --- | --- |
| dist-tags の取得（切り替え先あり） | `REGISTRY_TIMEOUT_MS` | 3 秒 | 3 秒 | 設定 `mdmark.timeouts.versionCheckSec`。利用者が画面で待機し、前回のバージョンへ直ちに切り替え可能 |
| dist-tags の取得（切り替え先なし） | 同上 | 3 秒 | 60 秒 | 設定 `mdmark.timeouts.responseSec` |
| 書き出しに使用する配布物の取得 | `vscode/src/export/dist.ts` の `fetchTextByDefault` | なし | 60 秒 | 設定 `mdmark.timeouts.responseSec`。本文を読み終えるまでに適用する |
| Webview での配布物と拡張の読み込み | `load-mdmark.ts` の `importByUrl` | なし | 60 秒 | 設定 `mdmark.timeouts.responseSec`。既存の読み込み失敗の表示へ切り替える |
| 読み込み失敗の理由の照会 | `load-mdmark.ts` の `classifyLoadFailure`（`HEAD`） | なし | 60 秒 | `import()` が時間切れの場合は `HEAD` を送信せず、配布物を読み込めない理由にする。時間切れの後の待ちを加算しないため |
| 書き出した HTML での拡張の読み込み | `html.ts` の `import(url)` | なし | 変えない | `data:` の URL のみを読み込み、通信しないため |
| 保存した配布物の読み込み | `vscode/src/export/dist.ts` の `import(specifier)` | なし | 変えない | 手元のファイルのみを読み込み、通信しないため |
| 動画・音声の再生の確認 | `document-view.ts` の `INSPECT_PLAY_MS` | 1 秒（固定時間の待機） | 再生位置が 0.5 秒以上進むまで（上限 10 秒） | テストのみが使用する。固定時間の待機を条件の確認に置き換える |
| 印刷の前の描画の完了 | `PRINT_WAIT_MS` | 10 秒 | 90 秒 | 内側の待ちは外部ライブラリの `import()` の上限 60 秒。余裕の実測が無いため、規約の仮の値 50% を加えた。実測 5,045 ms の 10 倍（約 50 秒）も上回る。描き終えた時点で印刷する動作は変えない。設定 `mdmark.timeouts.printSec` |
| Webview の検査の応答 | `INSPECT_TIMEOUT_MS`・`INSPECT_LONG_TIMEOUT_MS` | 5 秒 | 5 秒（再生と axe は 15 秒） | 5 秒は、再度送信する外側の条件の待ち 10 秒の半分。15 秒は、内側の再生の確認の上限 10 秒に余裕 50% を加えた値。テストのみが使用するため、ユーザー設定の対象外 |
| テスト 1 件 | `vscode/tests/integration/index.ts` の Mocha の `timeout` | 20 秒 | 120 秒（ビルドや VS Code の取得を実行するテストは 600 秒） | ライブラリ本体のテスト 1 件と同じ値にする |
| .vsix の作成・HTML の描画などのテストの待ち | `vscode/tests/integration` | 5〜180 秒 | 条件の成立は 10 秒、長い処理は 10 分 | - |

<!-- /table -->

### 値以外の変更

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 設定 | 応答の上限と印刷の待ちの上限を VS Code の設定で変更できるようにする | `mdmark.timeouts.responseSec`・`versionCheckSec`・`printSec` |
| 時間切れのエラーとログ | 上限値と設定のキーを含める | `INSPECT_TIMEOUT_MS` のエラーには上限値を含める |
| プレビューの待つ間の表示 | dist-tags の取得の完了を待たずにパネルを開き、開いてから 1 秒を過ぎたら既存の読み込み中の表示を出す。`mdmark.version` が `develop` の場合も同じにする | 表示する要素と文言は変えない |
| 書き出しの待つ間の表示 | dist-tags と配布物の取得を待つ時間が 1 秒を過ぎたら、VS Code の標準の進捗の通知を出す。「HTML に書き出す」「ブラウザで開く」「PDF に印刷」の 3 つのコマンドに適用する | 文言は、プレビューの読み込み中の表示と同じ `mdmark を読み込んでいます` にする |
| 固定時間の待機 | `vscode/tests` の `sleep` を、条件の確認に置き換え可能か 1 件ずつ判定する | 「発生しないこと」を確認する待機は置き換えない |
| バージョン | `vscode/package.json` の `version` を上げる | 規約『VS Code 拡張機能の配布』 |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `20f27257..8b1b0ef4` | SC-472-6・SC-472-9・SC-472-10 |
| 単一ユースケース設計 | `8b1b0ef4..b52641bc` | レビューの指摘の修正（SC-472-9） |
| 単一ユースケース設計 | `b52641bc..0dd26b1a` | レビューの指摘の修正（SC-472-6・SC-472-10） |
| インターフェース定義設計 | `0dd26b1a..134be0e6` | IF-472-15・16・22、CFG-472-2、NFR-472-1。SC-472-6・SC-472-10 の図とセットアップの修正を含む |
| インターフェース定義設計 | `4e22ff1d..9e421c54` | レビューの指摘の修正（IF-472-20・23、NFR-472-1） |
| 画面設計 | `8f24437f..dfbf8ca6` | SCR-472-1・2。CFG-472-2 の設定画面の説明と、IF-472-15 の進捗の通知の条件を含む |
| 画面設計 | `aea69fdd..f6580f59` | レビューの指摘の修正（SCR-472-1、IF-472-15、CFG-472-2） |
| モジュール構成設計 | `f50adb61..b616699f` | MOD-1142-5 の新規作成、`vscode/` のモジュール構成、IF-472-22 の再生の確認の条件 |
| モジュール構成設計 | `536b86d9..95c95793` | レビューの指摘の修正（MOD-472-59） |
| 実装 | `694bb2de..c2c70800` | MOD-472-55 の `LoadFailure`、MOD-472-103 の `responseLimit`、MOD-1142-5 の `ShowProgress` を追加 |
| 実装 | `5ccf9af7..ba9d1d98` | レビューの指摘の修正（IF-472-20 の異常系と例外、MOD-472-90 の失敗時の扱い） |
| 結合テスト作成 | `2eaab779..ec97a81a` | IF-472-22、MOD-472-53・54・55・60・63・90・92（配布物の CSS の読み込み・再表示したプレビューの待ち・`inspect` の上限） |

## テスト結果

単体テスト・lint・結合テストの結果と、結合テストの実行範囲は、[ライブラリ本体の計画書](./ライブラリ本体.mark.md) にまとめて記載する。
