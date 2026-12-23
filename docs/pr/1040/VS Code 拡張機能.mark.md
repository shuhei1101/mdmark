# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/interface/IF-472-22.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-22.ts.yaml?rev=develop) | 『プレビューを開く』のインターフェース定義 | 変更なし。取得元の基準 |
| ドキュメント | [docs/config/CFG-472-2.yaml](https://docs.shuhdev.com/mdmark/docs/config/CFG-472-2.yaml?rev=develop) | 拡張機能の設定 | 変更なし。取得元の基準 |
| ドキュメント | [docs/scenario/SC-472-48.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-48.yaml?rev=develop)<br>[docs/scenario/SC-472-88.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-88.yaml?rev=develop)<br>[docs/scenario/SC-472-94.yaml](https://docs.shuhdev.com/mdmark/docs/scenario/SC-472-94.yaml?rev=develop) | 差分ビュー・記載から PDF まで・端末の設定のシナリオ | 更新対象。代役と前提が GitHub のタグ一覧のまま |
| ドキュメント | [vscode/README.md](https://docs.shuhdev.com/mdmark/vscode/README.md?rev=develop) | 拡張機能の利用者向けの説明 | 更新対象。本文が常体 |
| ドキュメント | [vscode/files.yaml](https://docs.shuhdev.com/mdmark/vscode/files.yaml?rev=develop)<br>[tests/files.yaml](https://docs.shuhdev.com/mdmark/tests/files.yaml?rev=develop) | ファイルのメタデータ | 更新対象。`description` の 4 件が「タグ一覧」のまま |
| 実装 | [vscode/src/version.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/version.ts) | 読み込むバージョンの決定 | 変更なし。取得元の基準 |
| 実装 | [vscode/src/extension.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/extension.ts) | 拡張機能の入口 | 更新対象。環境変数のコメントのみ |
| テスト | [vscode/tests/integration/00-undecidable.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/00-undecidable.test.ts) | バージョンを決められない場面の結合テスト | 更新対象。コメントのみ |

<!-- /table -->

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| シナリオの代役 | 「GitHub のタグ一覧」を「npm の registry の `dist-tags`」にし、`latest` として返却する値を npm のバージョン（`X.Y.Z`）で記載する | 操作の流れと期待する結果は変更しない |
| SC-472-88 の前提 | 「jsDelivr と npm の registry に届く」にする | - |
| `vscode/files.yaml`・`tests/files.yaml` | `description` の「タグ一覧」を「dist-tags」にする | 40〜120 字の 1 文を保つ（`tests/unit/files-yaml.test.ts` が検査する） |
| コードのコメント 2 件 | 「タグ一覧の取得先」を「dist-tags の取得先」、「タグ一覧から選んだ」を「dist-tags から決めた」にする | 実行するコードは変更しない |
| `vscode/README.md` | 本文の段落を敬体にする | 基準は [要件](./要件.mark.md) の「文体の適用の基準」 |
| 確認 | `docs/pr/`・`docs/mock/`・変更履歴を除いて「タグ一覧」を検索し、取得元の記載が残っていないことを確認する。ガイドの 5 か所を `version.ts` と IF-472-22 に突き合わせる | - |

<!-- /table -->

`vscode/README.md` は次の拡張機能のタグで配布されるため、個別の反映作業は無い。

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| ドキュメント修正 | `4515004ca..0cbfa9551` | シナリオ 3 件。`vscode/README.md` は [ライブラリ本体](./ライブラリ本体.mark.md) の範囲に含む |

## テスト結果

### 取得元の記載の確認

『プレビューを開く』の 5 か所（前提・最新のバージョン・バージョンの固定・develop の最新・「バージョンを決められない」の行）、『HTMLとPDFにする』のエラーの表、`vscode/README.md` の前提は、`vscode/src/version.ts` の `decideVersion` と IF-472-22 に一致する。

### 単体

『ドキュメント修正』では実行していない。
シナリオの代役と前提の説明のみの変更で、関係する単体テストが無い。

### 結合

『ドキュメント修正』では実行していない。
代役の実装（`vscode/tests/integration/stub-server.ts`）は既に registry の `dist-tags` を返却しており、変更しない。
