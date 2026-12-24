# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/screen/SCR-472-2.ts.yaml](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-2.ts.yaml?rev=develop) | 「タブのタイトル」の `overflow` が `type: truncate` のみを持つ | 更新対象 |
| 実装 | [vscode/src/preview/manager.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/manager.ts) | ファイル名を含むタイトルでパネルを作成する | 変更しない |
| 実装 | [vscode/src/preview/panel.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/preview/panel.ts) | 文書を切り替えたときに、ファイル名をそのままタイトルに設定する | 変更しない |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| タブのタイトル | `overflow` に `unbounded: true` を追加し、`description` に、テストの文字数（100 文字）と、VS Code がタブのツールチップに全文を出すことを記載する | VS Code のソースの `multiEditorTabsControl.ts` は、タブのホバーのタイトルに `editor.getTitle(Verbosity.LONG)` を使用する。Webview のパネルで全文が出ることは『ドキュメント修正』で確認する |
| テスト | 追加しない | 省略とツールチップは VS Code が描く。mdmark が設定するタイトルの値は、`preview-open.test.ts`・`preview-diff.test.ts` が確認している |

## テスト結果

なし
