# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| 実装 | [vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.ts) | 読み込みの失敗の後、配布物の URL へ要求を送信して理由を見分け、`onFailed` を呼ぶ | 変更しない |
| 実装 | [vscode/src/webview/features/preview/panel/panel-screen.tsx](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/webview/features/preview/panel/panel-screen.tsx) | 理由の表示の更新（`setStatus`）の直後に `loadFailed` を送信する | 変更しない |
| テスト | [tests/unit/vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.browser.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.browser.test.tsx) | `test_use_load_mdmark_when_failed` が `onFailed` を既定の 1 秒で待つ | 更新対象 |
| テスト | [tests/unit/vscode/src/webview/features/preview/panel/panel-screen.browser.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/features/preview/panel/panel-screen.browser.test.tsx) | `test_panel_screen_when_load_failed`・`test_panel_screen_when_diff_unsupported` が、`loadFailed` の送信のみを待って理由の表示を確認する | 更新対象。後者は確認の結果、変更しない |
| テスト | [tests/unit/vscode/src/webview/msw-test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/msw-test.ts) | 各テストの前に MSW の Service Worker を起動する | 更新対象 |

<!-- /table -->

### ログで確認した fail

[PR #991](https://github.com/shuhei1101/mdmark/pull/991) の単体テストのログの内容（[#997 の受付判断](https://github.com/shuhei1101/mdmark/issues/997#issuecomment-7946595587)）。

| 実行 | テスト | fail した箇所 |
| --- | --- | --- |
| 全件実行 | `test_use_load_mdmark_when_failed` | `onFailed` の待ちの時間切れ（3,213 ms） |
| 全件実行 | `test_panel_screen_when_load_failed` | `loadFailed` の送信の待ちの時間切れ（5,026 ms） |
| 2 ファイルのみの実行 | `test_panel_screen_when_load_failed` | 送信の待ちを通過した直後の `getByRole("status")` で要素が無い（526 ms） |

### 特定した原因

| テスト | 原因 | 根拠 |
| --- | --- | --- |
| `test_use_load_mdmark_when_failed`・`test_panel_screen_when_load_failed`（送信の時間切れ） | 理由を見分ける HEAD の要求が、本物の jsDelivr へ出ている。テストの配布物の URL が `gh/shuhei1101/mdmark@v…` のままで、npm の URL に変わった MSW のハンドラ（[ce98fd79](https://github.com/shuhei1101/mdmark/commit/ce98fd79)）に該当しない | 同じ URL への HEAD の応答が 1.16 秒かかり、1 秒の待ちを超えた。要求を検出すると、2 つの URL が記録された |
| `test_panel_screen_when_load_failed`（表示の確認） | 状態の更新の直後に `loadFailed` を送信するため、画面への反映より先に確認する | React の反映を 150 ms 遅らせると、修正前は同じ箇所で fail し、修正後は pass する |

外部へ出ていた間は、`offline` のテストも、ネットワークのエラーではなく実際の 200 の応答で pass していた。

`test_panel_screen_when_diff_unsupported` は、メッセージの処理が `act()` の中で終わり、確認の前に画面へ反映される。React の反映を遅らせても pass したため、変更しない。

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 時間切れの修正 | 2 ファイルの配布物の URL を、MSW のハンドラが該当する npm の URL にする | 拡張機能の実装とハンドラは変えない |
| 再発の検出 | `msw-test.ts` で、ハンドラに該当せず jsDelivr へ出た要求があればテストを失敗させる | 修正前の URL に戻すと 3 件のテストが fail することを確認した |
| 理由の表示の確認 | `test_panel_screen_when_load_failed` は、`loadFailed` の送信に加えて理由の表示も待ってから中身を確認する | 送信の待ちの時間の延長では解消しない |
| 同じ原因の箇所 | `panel-screen.browser.test.tsx` のほかのテストに、送信のみを待って、後から反映される表示を確認する箇所は無い | URL の修正は `test_panel_screen_when_reload_clicked` にも及ぶ |
| 修正後の確認 | 要件の[負荷をかけた繰り返しの判定基準](./要件.mark.md#負荷をかけた繰り返しの判定基準)のとおり、修正の前後で同じ負荷の全件実行を繰り返して判定する | p と n の値は、修正前の実行の後に `## テスト結果` へ記入する |

<!-- /table -->

## テスト結果

### 単体

[ランナーでの全件実行](https://github.com/shuhei1101/mdmark/actions/runs/51060953946)で 361 ファイル・3,399 テストが pass。ログは `テスト結果/20261222214929_c9c271c7_単体テスト.log`。
テストのみの修正と ESLint の設定の変更のため、実装の前から pass する（Red にならない）。

<!-- table: {"kind": "data"} -->

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [tests/unit/vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.browser.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/features/preview/panel/hooks/use-load-mdmark.browser.test.tsx) | 全実行 | 変更 | ✓ | 配布物の URL |
| [tests/unit/vscode/src/webview/features/preview/panel/panel-screen.browser.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/features/preview/panel/panel-screen.browser.test.tsx) | 全実行 | 変更 | ✓ | 配布物の URL と、理由の表示の待ち |
| [tests/unit/vscode/src/webview/msw-test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/webview/msw-test.ts) | 全実行 | 変更 | ✓ | 外部へ出た要求の検出 |

<!-- /table -->

負荷をかけた繰り返し・結合・lint の結果は、[ライブラリ本体](./ライブラリ本体.mark.md#テスト結果)に記載した。
