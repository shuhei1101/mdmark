# mdmark-style

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-353.ts.yaml](https://github.com/shuhei1101/mdmark/blob/6b0f9796/docs/module/MOD-472-353.ts.yaml)・[MOD-472-358.ts.yaml](https://github.com/shuhei1101/mdmark/blob/6b0f9796/docs/module/MOD-472-358.ts.yaml) | blocks.ts・marker-guide.ts | 新規の記法の扱い（#918） |
| 実装 | [src/mdmark-style/blocks.ts](https://github.com/shuhei1101/mdmark/blob/6b0f9796/src/mdmark-style/blocks.ts) | 扱う記法の一覧（43 行目）と記法ごとの描き方（333 行目の `tabs` の分岐） | 2 つの文を比べる記法を持たない（#918） |
| 実装 | [src/mdmark-style/marker-guide.ts](https://github.com/shuhei1101/mdmark/blob/6b0f9796/src/mdmark-style/marker-guide.ts) | SessionStart でマーカーの記載方法をモデルへ送信する | 新規の記法を案内するかを決める（#918） |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 2 つの文を比べる記法の描き方 | ターミナルでは切り替えられないため、既定の見せ方によらず、2 つの文を名前の見出しつきで順に描く | 色分けを付けるかはモジュール構成設計で決める |
| マーカーの記載方法の案内 | 新規の記法を案内の文に追加するかを、今の案内の対象の決め方に合わせて決める | - |
