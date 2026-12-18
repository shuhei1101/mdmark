# VS Code 拡張機能

## 配布物の読み込み先とバージョンの解決（#957）

### 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/interface/IF-472-22.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/interface/IF-472-22.ts.yaml) | インターフェース定義『プレビューを開く』 | 読み込み先の制約が `cdn.jsdelivr.net/gh/shuhei1101/mdmark@{バージョン}` |
| ドキュメント | [docs/module/MOD-472-22.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-22.ts.yaml) | `version.ts` | GitHub のタグ一覧（`TAGS_URL`）で `latest` を解決する |
| ドキュメント | [docs/module/MOD-472-92.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-92.ts.yaml)・[docs/module/MOD-472-96.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-96.ts.yaml)・[docs/module/MOD-472-98.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-98.ts.yaml)・[docs/module/MOD-472-73.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-73.ts.yaml) | `html.ts`・`extension.ts`・`deps.ts`・`handlers.ts` | `DIST_BASE`・`tagsUrl` の既定値と MSW のハンドラ |
| ドキュメント | [docs/config/CFG-472-2.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/config/CFG-472-2.yaml) | 設定『VS Code 拡張機能』 | `MDMARK_VSCODE_DIST_BASE`・`MDMARK_VSCODE_TAGS_URL` |
| 実装 | [vscode/src/preview/html.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/html.ts) | Webview の HTML | `DIST_BASE = "https://cdn.jsdelivr.net/gh/shuhei1101/mdmark"` |
| 実装 | [vscode/src/version.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/version.ts) | 読み込むバージョンの決定 | `TAGS_URL`・`fetchLatestVersion`・`pickLatestVersion`・`decideVersion` |
| 実装 | [vscode/src/extension.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/extension.ts)・[vscode/src/deps.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/deps.ts) | 既定値とテストの差し替え | - |
| 実装 | [vscode/src/webview/testing/msw/handlers.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/testing/msw/handlers.ts)・[vscode/src/webview/features/preview/panel/panel-screen.stories.tsx](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/panel-screen.stories.tsx) | Storybook のモック | gh の URL を捕まえる |
| ドキュメント | [docs/external-api/API-472-1.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/external-api/API-472-1.yaml) | 外部 API『GitHub』 | GitHub のタグ一覧を使用しなくなるため、モジュール構成設計で `MOD-472-22` の参照を外した後に設計書（API-472-1）を削除する。アーキテクチャ図の外部システム連携の行はインターフェース定義設計で削除済み |
| テスト | [tests/unit/vscode/src/version.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/version.test.ts)・[tests/unit/vscode/src/preview/html.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/preview/html.test.ts)・[vscode/tests/integration/preview-open.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/preview-open.test.ts) | 単体・結合テスト | タグ一覧に届かないときの結合テストを持つ |

### 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 読み込み先 | `DIST_BASE` を `https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark` にし、`distUrl` が `@{X.Y.Z}/dist/{file}` を組み立てる | 設定 `mdmark.version` の `v{X.Y.Z}` は `{X.Y.Z}` に対応させ、設定の書式は変えない |
| バージョンの解決 | `latest`・`develop` を registry（`https://registry.npmjs.org/@shuhei_nishikawa/mdmark` の短いメタデータ）の `dist-tags.latest`・`dist-tags.develop` で解決する | 待ちの上限は 3 秒のまま（非機能要件『registry の dist-tags を取る待ちの上限』）。取れない場合、`latest` は前回のバージョンを使用し、`develop` は代用せずにバージョンを決められない理由を出す |
| テストの差し替え | `MDMARK_VSCODE_TAGS_URL` を `MDMARK_VSCODE_REGISTRY_URL`（registry の `GET /@shuhei_nishikawa/mdmark` の取得先）に置き換え、結合テストの代役の配信が短いメタデータの `dist-tags` を返却する | インターフェース定義『プレビューを開く』の「テストのときの差し替え」 |
| Storybook のモック | MSW のハンドラとストーリーの URL を npm の URL にする | - |
| バージョン | `vscode/package.json` の `version` を上げる | knowledge の規約『VS Code 拡張機能の配布』。`vscode-v*` のタグで CI が公開する |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `ec3a8b3c..0d697782` | - |
| インターフェース定義設計 | `9c187363..dfe5ce01` | 非機能要件・アーキテクチャ図の追随を含む |
| インターフェース定義設計 | `e1a5476e..6e5d83f9` | レビューの指摘の修正 |
| モジュール構成設計 | `85204716..1e56bc59` | `version.ts` ほか拡張機能のモジュールと設定・テスト手順の追随を含む |
| モジュール構成設計 | `5aab8798..54d4175e` | 結合テスト作成で、描けない理由に出すバージョンが設計（インターフェース定義の `v9.9.9`・`v0.8.0` を含む理由）と食い違うのを見つけ、panel.ts の手順に出し方を追加 |

## テスト結果

単体テスト・lint の結果と結合テストの実行範囲の表は、ライブラリ本体の計画書の `## テスト結果` にまとめて記載する（同じ単体テストの全件と lint の実行で確認したため）。

- `tests/unit/vscode/src/version.test.ts`・`tests/unit/vscode/src/preview/html.test.ts`: ✓（`テスト結果/20261218233940_b04ce960_単体テスト.log`）
- `vscode/tests/integration/` の代役（`stub-server.ts`・`run.ts`・`helpers.ts`）と結合テストは、結合テスト作成で registry の dist-tags と npm の URL に合わせる
