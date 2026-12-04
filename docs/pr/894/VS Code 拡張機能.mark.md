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
