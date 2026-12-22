# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| 実装 | [vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.ts) | 読み込みの失敗の後、配布物の URL へ要求を送信して理由を見分け、`onFailed` を呼ぶ | 変更しない |
| 実装 | [vscode/src/webview/features/preview/panel/panel-screen.tsx](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/panel-screen.tsx) | 理由の表示の更新（`setStatus`）の直後に `loadFailed` を送信する | 変更しない |
| テスト | [tests/unit/vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.browser.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.browser.test.tsx) | `test_use_load_mdmark_when_failed` が `onFailed` を既定の 1 秒で待つ | 更新対象 |
| テスト | [tests/unit/vscode/src/webview/features/preview/panel/panel-screen.browser.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/features/preview/panel/panel-screen.browser.test.tsx) | `test_panel_screen_when_load_failed`・`test_panel_screen_when_diff_unsupported` が、`loadFailed` の送信のみを待って理由の表示を確認する | 更新対象 |
| テスト | [tests/unit/vscode/src/webview/msw-test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/msw-test.ts) | 各テストの前に MSW の Service Worker を起動する | 原因の切り分けの対象 |

<!-- /table -->

### ログで確認した fail

[PR #991](https://github.com/shuhei1101/mdmark/pull/991) の単体テストのログの内容（[#997 の受付判断](https://github.com/shuhei1101/mdmark/issues/997#issuecomment-7946595587)）。

| 実行 | テスト | fail した箇所 |
| --- | --- | --- |
| 全件実行 | `test_use_load_mdmark_when_failed` | `onFailed` の待ちの時間切れ（3,213 ms） |
| 全件実行 | `test_panel_screen_when_load_failed` | `loadFailed` の送信の待ちの時間切れ（5,026 ms） |
| 2 ファイルのみの実行 | `test_panel_screen_when_load_failed` | 送信の待ちを通過した直後の `getByRole("status")` で要素が無い（526 ms） |

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 時間切れの原因の特定 | 修正の前に、CPU に負荷をかけて再現し、待ちの不足か準備の不足（MSW の起動・モジュールの初回の読み込み）かを切り分ける | 原因は未確定 |
| 時間切れの修正 | 準備の不足が原因の場合は、[PR #985](https://github.com/shuhei1101/mdmark/pull/985) と同じく準備で先に済ませる。それ以外の場合は、特定した原因に合わせて待ち方を修正する | 拡張機能の実装は変えない |
| 理由の表示の確認 | `test_panel_screen_when_load_failed` と `test_panel_screen_when_diff_unsupported` は、`loadFailed` の送信に加えて理由の表示も待ってから中身を確認する | 送信の待ちの時間の延長では解消しない |
| 同じ原因の箇所 | `panel-screen.browser.test.tsx` のほかのテストで、送信のみを待って画面を確認する箇所を確認し、該当する箇所を修正する | - |
| 修正後の確認 | 要件の[負荷をかけた繰り返しの判定基準](./要件.mark.md#負荷をかけた繰り返しの判定基準)のとおり、修正の前後で同じ負荷の全件実行を繰り返して判定する | p と n の値は、修正前の実行の後に `## テスト結果` へ記入する |

<!-- /table -->

## テスト結果

なし
