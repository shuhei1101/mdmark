# mdmark-style

## 現状

<!-- table: {"kind": "data"} -->

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [ClaudeCodeの返答と発言](https://docs.shuhdev.com/mdmark/docs/screen/SCR-472-5.tsx.yaml?rev=docs%2Fintegration-test%2Fdesign-row-mapping) | 返答と発言の UI 項目の定義。`test_file` は `screen.test.tsx` | 画面設計はテスト関数の名前を記載する項目を持たない |
| テスト | [tests/integration/ClaudeCodeプラグイン/mdmark-style/screen.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/mdmark-style/screen.test.tsx) | 7 つのテスト関数が、複数の UI 項目の確認をまとめて実行する | 突き合わせの対象 |
| テスト | [tests/integration/ClaudeCodeプラグイン/mdmark-style/render-reply.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/mdmark-style/render-reply.test.tsx) | 『返答を共通スタイルで描く』の結合テスト | ボタンを押したときの確認の有無を調べる |

<!-- /table -->

## 変更方針

<!-- table: {"kind": "data"} -->

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| `screen.test.tsx` の 7 つのテスト関数 | `elements` の確認項目（`label`・`visible_when`・`initial_value`・`action`）1 つにテスト関数 1 つが対応するように分割し、欠けている確認を追加する | 結合テスト作成の工程で実施する |
| 設計書に無い確認 | 見つかった場合は、画面設計の工程を `todo` に戻して `elements` を修正する | 現状では、画面設計を変更する根拠は無い |

<!-- /table -->

## テスト結果

### 単体

なし（`src/mdmark-style/` と単体テストを変えない）

### 結合テストの実行範囲

計画書[ライブラリ本体](./ライブラリ本体.mark.md)の表に、全ての変更したファイルをまとめて記載した。

### 結合

未実行
