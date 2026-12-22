# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [VSCode拡張機能](https://docs.shuhdev.com/mdmark/docs/guide/VSCode%E6%8B%A1%E5%BC%B5%E6%A9%9F%E8%83%BD.mark.md?rev=develop) | 手で記載したコマンド・ショートカット・設定の一覧 | 設計書から生成したページに置き換える。コマンドパレットの表示名が、タブ「リファレンス」の設計書に無い |
| テスト | [vscode/tests/integration/helpers.ts](https://github.com/shuhei1101/mdmark/blob/develop/vscode/tests/integration/helpers.ts) | 見本の map と操作できる部品の範囲を取り出す補助 | 移動する `図を描く-見本.mark.md` を読み込む |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| コマンドのインターフェース定義 | 全ての設計書を検索し、無い表示名・ショートカット・ボタンとコマンドパレットに出る条件・差分ビューで呼んだときの動作を、各コマンドの設計書に追加する | 拡張機能のコードは変えない |
| 結合テストの補助 | 見本の文書のパスを `図を描く/見本.mark.md` に変える | - |

## テスト結果

### 単体

なし

### 結合

なし
