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
| テスト | [tests/unit/vscode/src/version.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/version.test.ts)・[tests/unit/vscode/src/preview/html.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/preview/html.test.ts)・[vscode/tests/integration/preview-open.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/preview-open.test.ts) | 単体・結合テスト | タグ一覧に届かないときの結合テストを持つ |

### 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 読み込み先 | `DIST_BASE` を `https://cdn.jsdelivr.net/npm/@shuhei_nishikawa/mdmark` にし、`distUrl` が `@{X.Y.Z}/dist/{file}` を組み立てる | 設定 `mdmark.version` の `v{X.Y.Z}` は `{X.Y.Z}` に対応させ、設定の書式は変えない |
| バージョンの解決 | `latest`・`develop` を registry（`https://registry.npmjs.org/@shuhei_nishikawa/mdmark` の短いメタデータ）の `dist-tags.latest`・`dist-tags.develop` で解決する | 取得の待ちの上限・取得できないときの前回のバージョンへの退避は今の `TAGS_TIMEOUT_MS` の扱いを引き継ぐ |
| テストの差し替え | `MDMARK_VSCODE_TAGS_URL` を registry の取得先の差し替えに置き換え、結合テストの代役の配信が `dist-tags` を返却する | 環境変数の名前はインターフェース定義設計で決める |
| Storybook のモック | MSW のハンドラとストーリーの URL を npm の URL にする | - |
| バージョン | `vscode/package.json` の `version` を上げる | knowledge の規約『VS Code 拡張機能の配布』。`vscode-v*` のタグで CI が公開する |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | `ec3a8b3c..0d697782` | - |

## テスト結果

未実施
