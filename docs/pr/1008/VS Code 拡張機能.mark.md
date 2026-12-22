# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-369.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-369.ts.yaml?rev=develop) | `dist.ts` の構成。保存済みの配布物を使用する条件が `v{X}.{Y}.{Z}` のまま | 更新対象 |
| ドキュメント | [docs/interface/IF-472-15.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-15.ts.yaml?rev=develop) | HTML への書き出し。制約「バージョンと描く処理」の条件が `v{X}.{Y}.{Z}` のまま | 更新対象 |
| ドキュメント | [docs/screen/SCR-472-1.ts.yaml](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-1.ts.yaml?rev=develop) | 配布物を取得できない通知の条件 | 望む動作と一致しており、変更しない |
| ドキュメント | [docs/guide/VSCodeで確認する/プレビューを開く.md](https://docs.shuhdev.com/mdmark/docs/guide/VSCodeで確認する/プレビューを開く.md?rev=develop)・[docs/guide/VSCodeで確認する/HTMLとPDFにする.md](https://docs.shuhdev.com/mdmark/docs/guide/VSCodeで確認する/HTMLとPDFにする.md?rev=develop)・[vscode/README.md](https://github.com/shuhei1101/mdmark/blob/develop/vscode/README.md) | バージョンを GitHub のタグ一覧で決めると記載している | 更新対象。実装は npm の registry の dist-tags を使用する |
| 実装 | [vscode/src/export/dist.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/export/dist.ts) | `RELEASE_VERSION` が `v` の付いたバージョンのみに一致し、`saveRelease` へ進まない | 更新対象 |
| 実装 | [vscode/src/version.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/src/version.ts) | `decideVersion` が `v` の無い npm のバージョンを返却する | 変更しない |
| 実装 | [vscode/package.json](https://github.com/shuhei1101/mdmark/blob/develop/vscode/package.json) | 拡張機能のバージョンは `0.4.1` | 更新対象 |
| テスト | [tests/unit/vscode/src/export/dist.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/export/dist.test.ts) | `v` の付いた値と文字列 `develop` を渡しており、実際の形式と異なる | 更新対象 |
| テスト | [vscode/tests/integration/commands.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/commands.test.ts) | `test_notify_dist_unavailable_visible_when` に、保存済みのバージョンの確認が無い | 更新対象 |

<!-- /table -->

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| リリースバージョンの判定 | `RELEASE_VERSION` を `{X}.{Y}.{Z}` に一致させる。`{X}.{Y}.{Z}-develop.…` などのプレリリースには一致させない | `develop` は今までどおり呼ぶたびに取得し、取得できないときは保存したものへ戻らない |
| 更新前の `develop` の配布物 | 要件の `未確定` の決定に従う。削除する場合も、リリースバージョンのフォルダは削除しない | - |
| 単体テスト | リリースと `develop` の両方を、`decideVersion` が返却する形式のバージョンで確認する | 修正前の実装で fail することを確認する |
| 結合テスト | 保存済みのバージョンでは、取得できなくても通知を出さずに書き出すことを追加する | - |
| 拡張機能のバージョン | `vscode/package.json` の `version` を `0.4.2` に上げ、.vsix の入れ替えを反映作業で依頼する | 規約『VS Code 拡張機能の配布』 |

<!-- /table -->

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | [d2a05be9..de43b957](https://github.com/shuhei1101/mdmark/compare/d2a05be9ea2b7c19b6e24d91fbb16cbfb116879e...de43b957d15ae5e258a0e99efc717d70ac33f874) | SC-472-6 |

## テスト結果

未実施
