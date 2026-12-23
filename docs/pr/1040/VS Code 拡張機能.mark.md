# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/interface/IF-472-22.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-22.ts.yaml?rev=develop) | 『プレビューを開く』のインターフェース定義 | 変更なし。取得元の基準 |
| ドキュメント | [docs/config/CFG-472-2.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-2.yaml?rev=develop) | 拡張機能の設定 | 変更なし。取得元の基準 |
| ドキュメント | [docs/component/CMP-472-29.ts.yaml](https://docs.shuhdev.com/mdmark/docs/component/CMP-472-29.ts.yaml?rev=develop) | 『プレビューの状態の表示』の部品設計 | 更新対象。`VersionUndecidable` の文面が GitHub を取得元としている |
| ドキュメント | [docs/screen/SCR-472-1.ts.yaml](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-1.ts.yaml?rev=develop) | 拡張機能の画面設計 | 書き出しの通知の文面は取得元を記載しておらず、表示条件は `latest` と `develop` の両方を記載している |
| ドキュメント | [docs/screen/SCR-472-2.ts.yaml](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-2.ts.yaml?rev=develop) | プレビューの画面設計 | 変更なし。「描けない理由」は部品へ状態（`versionUndecidable`）のみを指定し、文面を持たない |
| ドキュメント | [docs/scenario/SC-472-48.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-48.yaml?rev=develop)<br>[docs/scenario/SC-472-88.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-88.yaml?rev=develop)<br>[docs/scenario/SC-472-94.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-94.yaml?rev=develop) | 差分ビュー・記載から PDF まで・端末の設定のシナリオ | 更新対象。代役と前提が GitHub のタグ一覧のまま |
| ドキュメント | [vscode/README.md](https://docs.shuhdev.com/mdmark/vscode/README.md?rev=develop) | 拡張機能の利用者向けの説明 | 更新対象。本文が常体 |
| ドキュメント | [vscode/files.yaml](https://docs.shuhdev.com/mdmark/vscode/files.yaml?rev=develop)<br>[tests/files.yaml](https://docs.shuhdev.com/mdmark/tests/files.yaml?rev=develop) | ファイルのメタデータ | 更新対象。`description` の 4 件が「タグ一覧」のまま |
| 実装 | [vscode/src/version.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/version.ts) | 読み込むバージョンの決定 | 変更なし。取得元の基準 |
| 実装 | [vscode/src/extension.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/extension.ts) | 拡張機能の入口 | 更新対象。環境変数のコメントのみ |
| 実装 | [vscode/src/webview/shared/components/preview-status.tsx](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/shared/components/preview-status.tsx) | 描けない理由の表示 | 更新対象。`versionUndecidable` の文面 |
| テスト | [vscode/tests/integration/00-undecidable.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/00-undecidable.test.ts) | バージョンを決められない場面の結合テスト | 更新対象。コメントのみ |
| テスト | [tests/integration/vscode/preview-status.story.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/vscode/preview-status.story.test.ts) | `VersionUndecidable` のストーリーの結合テスト | 更新対象。文面の期待値 |

<!-- /table -->

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| シナリオの代役 | 「GitHub のタグ一覧」を「npm の registry の `dist-tags`」にし、`latest` として返却する値を npm のバージョン（`X.Y.Z`）で記載する | 操作の流れと期待する結果は変更しない |
| SC-472-88 の前提 | 「jsDelivr と npm の registry に届く」にする | - |
| `vscode/files.yaml`・`tests/files.yaml` | `description` の「タグ一覧」を「dist-tags」にする | 40〜120 字の 1 文を保つ（`tests/unit/files-yaml.test.ts` が検査する） |
| コードのコメント 2 件 | 「タグ一覧の取得先」を「dist-tags の取得先」、「タグ一覧から選んだ」を「dist-tags から決めた」にする | 実行するコードは変更しない |
| `vscode/package.json`・`vscode/package-lock.json` | 拡張機能のコードの変更に合わせて、`version` を `0.4.3` に上げる | knowledge の規約『VS Code 拡張機能の配布』（`dev-vscode-extension-distribution`）の `version-01` |
| `vscode/README.md` | 本文の段落を敬体にする | 基準は [要件](./要件.mark.md) の「文体の適用の基準」 |
| 「バージョンを決められない」の文面 | CMP-472-29・`preview-status.tsx`・`preview-status.story.test.ts` の期待値を、`latest` と `develop` の両方に合う同じ文面にする | 文面は [要件](./要件.mark.md) のとおり（ユーザーの確認で決定） |
| 確認 | `docs/pr/`・`docs/mock/`・変更履歴を除いて「タグ一覧」「GitHub から」「前回のバージョンも」を検索し、取得元の記載が残っていないことを確認する。ガイドの 5 か所を `version.ts` と IF-472-22 に突き合わせる | - |

<!-- /table -->

文面の変更は拡張機能のコードに及ぶため、拡張機能の入れ替えの反映作業を『実装』で `反映作業/index.yaml` に記載する。

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| ドキュメント修正 | `4515004ca..0cbfa9551` | シナリオ 3 件。`vscode/README.md` は [ライブラリ本体](./ライブラリ本体.mark.md) の範囲に含む |
| 部品設計 | `8b71ae386..e046f72f1` | CMP-472-29 の `VersionUndecidable` の文面。文面の案 A。ユーザーの確認で決定した |
| 部品設計 | `a4a53700a..b08ac0f16` | レビューの提案の修正（文面の文末） |

## 実装

| 項目 | 内容 |
| --- | --- |
| 確認したストーリー | `vscode-previewstatus--version-undecidable`。引数で状態を指定するのみのため、ストーリーは変更していない |
| 撮った画面の場面 | `vscode-previewstatus--version-undecidable`（`1280x800`・`768x1024`・`390x844`）。文面は枠の中で折り返し、検出された崩れは 0 件 |
| 基準の画像との比較 | 実施していない。画面設計の `screen` の実装ファイル（`panel-screen.tsx`）を変更しておらず、基準の画像も無い |
| 書いた開発コマンド | なし（`vscode/package.json` はバージョンの値のみの変更で、コマンドは変わらない） |

## テスト結果

### 取得元の記載の確認

『プレビューを開く』の 5 か所（前提・最新のバージョン・バージョンの固定・develop の最新・「バージョンを決められない」の行）、『HTMLとPDFにする』のエラーの表、`vscode/README.md` の前提は、`vscode/src/version.ts` の `decideVersion` と IF-472-22 に一致する。

### 単体

<!-- table: {"kind": "data"} -->

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [tests/unit/files-yaml.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/files-yaml.test.ts) | 全実行 | 実行のみ | ✓ | `description` の字数・文の数を含む<br>`テスト結果/20261223222034_dc56e173_単体テスト.log` |
| [tests/unit/vscode/src/webview/shared/components/preview-status.browser.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/shared/components/preview-status.browser.test.tsx) | 全実行 | 実行のみ | ✓ | 状態の表示の部品<br>`テスト結果/20261223222034_dc56e173_単体テスト.log` |
| `tests/unit/` のほかのファイル | 全実行 | 実行のみ | ✓ | `テスト結果/20261223222034_dc56e173_単体テスト.log` |

<!-- /table -->

ランナーの全件実行で、367 ファイル・3564 テストが全て pass した。
文面の値を確認する単体テストは無く、文面は結合テスト（`preview-status.story.test.ts`）で確認する。
lint 層の全件実行は、全て成功した（`テスト結果/20261223222034_dc56e173_lint.log`）。

### 結合テストの実行範囲

[ライブラリ本体](./ライブラリ本体.mark.md)の表に、拡張機能のファイルを含めて記載する。

### 結合

<!-- table: {"kind": "data"} -->

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [tests/integration/vscode/preview-status.story.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/vscode/preview-status.story.test.ts) | 全実行 | 変更 | ✓ | 9 テスト pass。`test_version_undecidable` の文面の期待値を変更（CMP-472-29 の `VersionUndecidable`）<br>`テスト結果/20261223223704_18018cec_結合テスト.log` |
| [vscode/tests/integration/release.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/release.test.ts) | 全実行 | 変更 | ✓ | バージョンの期待値を `0.4.3` に変更（IF-472-23 の正常系・異常系）<br>`テスト結果/20261223223704_18018cec_結合テスト.log` |
| [vscode/tests/integration/00-undecidable.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/00-undecidable.test.ts) | 全実行 | 変更 | ✓ | コメントのみの変更（IF-472-22 の異常系）<br>`テスト結果/20261223223704_18018cec_結合テスト.log` |
| `vscode/tests/integration/` のほかのファイル | 全実行 | 実行のみ | ✓ | `テスト結果/20261223223704_18018cec_結合テスト.log` |

<!-- /table -->

VS Code 拡張機能の結合テストは、VS Code 1.141.0 と stable のそれぞれで 114 件が全て pass した。
テストコードの変更の後の lint 層の全件実行も、全て成功した（`テスト結果/20261223223704_18018cec_lint.log`）。
