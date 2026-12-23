# VS Code 拡張機能

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-369.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-369.ts.yaml?rev=develop) | `dist.ts` の構成。保存済みの配布物を使用する条件が `v{X}.{Y}.{Z}` のまま | 更新対象 |
| ドキュメント | [docs/module/MOD-472-99.ts.yaml](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-99.ts.yaml?rev=develop) | `export.ts` の構成 | 更新対象（`loadDistRenderer` へのログの出力先の指定） |
| ドキュメント | [docs/interface/IF-472-15.ts.yaml](https://docs.shuhdev.com/mdmark/docs/interface/IF-472-15.ts.yaml?rev=develop) | HTML への書き出し。制約「バージョンと描く処理」の条件が `v{X}.{Y}.{Z}` のまま | 更新対象 |
| ドキュメント | [docs/screen/SCR-472-1.ts.yaml](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-1.ts.yaml?rev=develop) | 配布物を取得できない通知の条件 | 更新対象。保存先にも無い場合に限る条件が、`develop` の動作と合わない |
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
| 更新前の `develop` の配布物 | プレリリースの取得と保存に成功した後、`dist/` のほかのフォルダのうち、名前がリリースバージョンでないものを削除する | 削除に失敗したフォルダごとに警告をログに出し、書き出しを続ける |
| 単体テスト | リリースと `develop` の両方を、`decideVersion` が返却する形式のバージョンで確認する | 修正前の実装で fail することを確認する |
| 結合テスト | `commands.test.ts` に、保存済みのリリースバージョンでは通知を出さず、保存済みでも `develop` では出すことを、`export.test.ts` に `IF-472-15` の 3 つのフロー（保存済みの配布物・更新前の `develop` の削除・`develop` を取得できない）を追加する | - |
| 拡張機能のバージョン | `vscode/package.json` の `version` を `0.4.2` に上げ、.vsix の入れ替えを反映作業で依頼する | 規約『VS Code 拡張機能の配布』 |

<!-- /table -->

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| 単一ユースケース設計 | [d2a05be9..de43b957](https://github.com/shuhei1101/mdmark/compare/d2a05be9ea2b7c19b6e24d91fbb16cbfb116879e...de43b957d15ae5e258a0e99efc717d70ac33f874) | SC-472-6 |
| インターフェース定義設計 | [de43b957..34e4214a](https://github.com/shuhei1101/mdmark/compare/de43b957d15ae5e258a0e99efc717d70ac33f874...34e4214a8149a9383f2c5310b68b3a9ff559b0b2) | IF-472-15 |
| インターフェース定義設計・画面設計 | [34e4214a..cd6df07f](https://github.com/shuhei1101/mdmark/compare/34e4214a8149a9383f2c5310b68b3a9ff559b0b2...cd6df07fe0c2af0b0b220f8efb6192eb52caea61) | レビューの指摘の修正（IF-472-15・SCR-472-1） |
| モジュール構成設計 | [cd6df07f..ac846c04](https://github.com/shuhei1101/mdmark/compare/cd6df07fe0c2af0b0b220f8efb6192eb52caea61...ac846c042cfb0d085f2343e08087b1facc63656c) | MOD-472-369 |
| モジュール構成設計 | [ac846c04..36f3108f](https://github.com/shuhei1101/mdmark/compare/ac846c042cfb0d085f2343e08087b1facc63656c...36f3108f339e483ee42571ee7bd3184a21bebe89) | レビューの指摘の修正（MOD-472-369・MOD-472-99） |
| インターフェース定義設計 | [36f3108f..e9f9089a](https://github.com/shuhei1101/mdmark/compare/36f3108f339e483ee42571ee7bd3184a21bebe89...e9f9089a060919011e95cc1024da5adc96f7b4cd) | リファレンスの生成で検出した記載の修正（IF-472-15。意味は変えない） |

## 実装

| 項目 | 内容 |
| --- | --- |
| 拡張機能の入れ替え | バージョンを `0.4.2` に上げ、反映作業のスクリプトを `反映作業/VS Code 拡張機能の入れ替え/` に追加した |
| 結合テストで見つけた不具合の修正 | `mdmark.exportHtml` が、`IF-472-15` の定める戻り値（書き出した HTML のファイル）を返却していなかった。`vscode/src/extension.ts` で、`mdmark.exportHtml` のときのみ `exportMarkdown` の戻り値を返却するように修正した。`mdmark.openInBrowser`・`mdmark.printToPdf` は、`IF-472-18`・`IF-472-16` のとおり値を返却しない。この作業 PR より前からの食い違い |

## テスト結果

### 単体

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [tests/unit/vscode/src/export/dist.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/tests/unit/vscode/src/export/dist.test.ts) | 全実行 | 変更 | ✓ | 全件実行に含む（[ライブラリ本体](./ライブラリ本体.mark.md)の `## テスト結果`）<br>`テスト結果/20261223083629_413635af_単体テスト.log` |

### 結合テストの実行範囲

[ライブラリ本体](./ライブラリ本体.mark.md)の表に、拡張機能のファイルを含めて記載する。

### 結合

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [vscode/tests/integration/export.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/export.test.ts) | 全実行 | 変更 | ✓ | 保存済みの配布物・更新前の `develop` の削除・`develop` を取得できない場合の 3 件を新規追加 |
| [vscode/tests/integration/commands.test.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/commands.test.ts) | 全実行 | 変更 | ✓ | `test_notify_dist_unavailable_visible_when` に、保存済みのバージョンの確認を追加 |
| `vscode/tests/integration/` のほかのファイル | 全実行 | 実行のみ | ✓ | `release.test.ts` はバージョンの値のみを変更 |

VS Code 1.141.0 と stable のそれぞれで、114 件が全 pass した（`テスト結果/20261223093346_f7e8fd7f_結合テスト.log`）。
1 回目の実行では `test_normal_when_saved_release_offline` が、コマンドの戻り値が `undefined` のため fail した。`## 実装` の修正の後に、範囲の全てを再実行した（1 回目の fail は `テスト結果/20261223092102_80f3b4a1_結合テスト.log`）。
レビューの指摘で `extension.ts` を修正した後も、範囲の全てを再実行した。
