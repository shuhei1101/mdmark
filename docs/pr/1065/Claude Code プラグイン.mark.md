# Claude Code プラグイン

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [MOD-472-14 build-plugin.ts](https://docs.shuhdev.com/mdmark/docs/module/MOD-472-14.ts.yaml?rev=develop) | 定数 `EMBEDDED_LICENSES_DIR` の行を持つが、定義は `scripts/bundle.ts` にある | 更新対象（[#1060](https://github.com/shuhei1101/mdmark/issues/1060)） |
| 実装 | [scripts/build-plugin.ts](https://github.com/shuhei1101/mdmark/blob/develop/scripts/build-plugin.ts)・[scripts/bundle.ts](https://github.com/shuhei1101/mdmark/blob/develop/scripts/bundle.ts) | `build-plugin.ts` は、ライセンスの読み取りを `bundle.ts` の関数で実行する | 変更しない |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| `EMBEDDED_LICENSES_DIR` の行（[#1060](https://github.com/shuhei1101/mdmark/issues/1060)） | MOD-472-14 から除き、MOD-472-167 へ移す。外部ライブラリ『MCP-SDK』の制限への参照も一緒に移す | 移す先の変更は [ライブラリ本体](./ライブラリ本体.mark.md) に記載する |
| 処理の説明（[#1060](https://github.com/shuhei1101/mdmark/issues/1060)） | `writePluginLicenses` の手順と例外の `EMBEDDED_LICENSES_DIR` の記載は、`bundle.ts` の関数を呼ぶ実装に合わせる | - |

## テスト結果

### 単体

なし（未実行）

### 結合テストの実行範囲

なし（未判定）

### 結合

なし（未実行）
