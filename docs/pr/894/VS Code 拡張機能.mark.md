# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/interface/IF-472-19.ts.yaml](https://github.com/shuhei1101/mdmark/blob/b04b9d11/docs/interface/IF-472-19.ts.yaml)・[IF-472-22](https://github.com/shuhei1101/mdmark/blob/b04b9d11/docs/interface/IF-472-22.ts.yaml)・[IF-472-21](https://github.com/shuhei1101/mdmark/blob/b04b9d11/docs/interface/IF-472-21.ts.yaml)・[IF-472-17](https://github.com/shuhei1101/mdmark/blob/b04b9d11/docs/interface/IF-472-17.ts.yaml) | プレビューのリンクを開く・プレビューを開く・プレビューを再描画する・スクロールを合わせる | 振る舞いは変えない |
| テスト | [vscode/tests/integration/preview-link.test.ts](https://github.com/shuhei1101/mdmark/blob/b04b9d11/vscode/tests/integration/preview-link.test.ts) | `test_normal_when_side_toc_link` | `<!-- section: closed -->` を修正する |
| テスト | [vscode/tests/integration/preview-open.test.ts](https://github.com/shuhei1101/mdmark/blob/b04b9d11/vscode/tests/integration/preview-open.test.ts) | `test_normal_when_includes`・`test_normal_when_color_scheme` | `<!-- include: … -->`・`<!-- page: scheme=dark -->` を修正する |
| テスト | [vscode/tests/integration/preview-rerender.test.ts](https://github.com/shuhei1101/mdmark/blob/b04b9d11/vscode/tests/integration/preview-rerender.test.ts) | `test_normal_when_include_target_saved` | `<!-- include: … -->` を修正する |
| テスト | [vscode/tests/integration/scroll-sync.test.ts](https://github.com/shuhei1101/mdmark/blob/b04b9d11/vscode/tests/integration/scroll-sync.test.ts) | `test_normal_when_in_closed_section` | `<!-- section: closed -->` を修正する |

<!-- /table -->

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 結合テストの文書のマーカー | 5 件のテストが作る文書の今の書き方のマーカーを、`要件.mark.md` の表の修正後のマーカーへ置き換える。テストの検証（期待する振る舞い）は変えない | - |
| 結合テストの実行 | VS Code 拡張機能の結合テストを全件実行し、85 件が pass することを確認する | 修正後も fail が残れば、原因を調べて `実装` の工程を `todo` に戻す |

## テスト結果

### 結合テストの実行範囲（TL-3 結合テスト（フロント））

判定フローチャート『結合テストの実行範囲』と `judge_integration_scope`（`base`: `origin/develop`・`tests`: `vscode/tests/integration`）で判定した。

<!-- table: {"kind": "data"} -->

| 変更したファイル | 結果 | 実行する結合テスト | 結合テストが無いエントリーポイント |
| --- | --- | --- | --- |
| `docs/config/CFG-472-3.yaml` | R7 | なし（`tests/integration/`・`vscode/tests/integration/` に参照する結合テストが無い） | - |
| `docs/pr/894/README.mark.md` | R7 | なし（同上） | - |
| `docs/pr/894/VS Code 拡張機能.mark.md` | R7 | なし（同上） | - |
| `docs/pr/894/requirements.yaml` | R7 | なし（同上） | - |
| `docs/pr/894/tasks.yaml` | R7 | なし（同上） | - |
| `docs/pr/894/ライブラリ本体.mark.md` | R7 | なし（同上） | - |
| `docs/pr/894/要件.mark.md` | R7 | なし（同上） | - |
| `docs/pr/files.yml` | R7 | なし（同上） | - |
| `vscode/tests/integration/preview-link.test.ts` | R2 | `vscode/tests/integration/preview-link.test.ts` | - |
| `vscode/tests/integration/preview-open.test.ts` | R2 | `vscode/tests/integration/preview-open.test.ts` | - |
| `vscode/tests/integration/preview-rerender.test.ts` | R2 | `vscode/tests/integration/preview-rerender.test.ts` | - |
| `vscode/tests/integration/scroll-sync.test.ts` | R2 | `vscode/tests/integration/scroll-sync.test.ts` | - |

<!-- /table -->

実行するコマンド: VS Code 拡張機能の結合テストはファイルを選んで実行するコマンドを持たず（TP-472-1 の補足「VS Code 拡張機能」）、`run_runner` に `paths` を指定すると VS Code 拡張機能の結合テストを回さない（#895）。そのため、手元で補足のコマンド `xvfb-run -a npm --prefix vscode run test:integration` を実行し、VS Code 拡張機能の結合テストの全件（85 件）で上の 4 ファイルを確認する。Vitest の結合テストは実行しない。

### 結合

| 実行 | commit | 結果 | ログ |
| --- | --- | --- | --- |
| 手元の VS Code 拡張機能の結合テスト（2 回） | ec8d15f7 | 対象の 5 件は 2 回とも pass。2 回とも 81 pass・4 fail で、fail は回ごとに顔ぶれが変わる描画の待ちの時間切れ（端末の負荷平均 7〜8） | [結合テスト](./テスト結果/20261204185856_ec8d15f7_結合テスト.log) |
| ランナーの全件（`run_runner` の `paths` を空、[47309093370](https://github.com/shuhei1101/mdmark/actions/runs/47309093370)） | ec8d15f7 | 全 pass。Vitest の結合テスト 119 ファイル、VS Code 拡張機能の結合テスト 85 件（VS Code 1.141.0 と stable） | 同上 |

手元の揺らぎを受けて、負荷の無いランナーで Vitest の結合テストと合わせた全件を回した。

### lint

| commit | 結果 | ログ |
| --- | --- | --- |
| 812e1eed | 全 pass（ec8d15f7 で出た `preview-open.test.ts` の Biome の整形の違反を 812e1eed で修正した） | [lint](./テスト結果/20261204185902_812e1eed_lint.log) |
