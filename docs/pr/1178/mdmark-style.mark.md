# mdmark-style

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| テスト | [tests/integration/ClaudeCodeプラグイン/mdmark-style/screen.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/mdmark-style/screen.test.tsx) | mod の画面の結合テスト | `（表示条件）`・`（表示文言）`・`（アクション）` などの 33 件 |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 既存のコメント | `（表示条件）` を `（正常系（表示条件））` にするなど、項目の名前を括弧の中に残す | 画面設計の項目との対応を保つ |
| 正常系・異常系の判定 | テストの中身を 1 件ずつ確認して決定する。エラー・警告・読み込めない入力・失敗の応答を確認するテストを異常系、それ以外を正常系にする | 一括の置換で全件を正常系にしない |

## テスト結果

単体テスト・lint の結果と結合テストの実行範囲は、[ライブラリ本体](./ライブラリ本体.mark.md) の計画書にまとめて記載した。

### 結合

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| [screen.test.tsx](https://github.com/shuhei1101/mdmark/blob/develop/tests/integration/ClaudeCode%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3/mdmark-style/screen.test.tsx) | 全実行 | 変更（コメントのみ） | ✓ | 33 テスト pass（手元）<br>`テスト結果/20270101234328_7957e4893_結合テスト.log` |
