# mdmark-style

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-351.tsx.yaml](https://github.com/shuhei1101/mdmark/blob/f4947d25/docs/module/MOD-472-351.tsx.yaml) ほか `docs/module/` の mdmark-style のモジュール構成 | mod の入り口と描く処理 | 入り口は Claude Code が読み込む名前 `register` で公開する |
| 実装 | `src/mdmark-style/` | 返答と発言を描く mod | 6 ファイル・82 件 |
| テスト | `tests/unit/`・`tests/integration/` の mdmark-style のテストと `scripts/test-mdmark-style.ts` | 単体テスト・結合テスト | 11 ファイル・85 件 |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| 違反の修正 | 規則ごとの書き換えはライブラリ本体の計画書の変更方針と同じにする | mod の API が引数を決めるコールバックは残余引数で受けて分割代入する |
| 入り口の `register` | `export const register` に書き換えても、Claude Code が読み込む名前 `register` を保つ | `claude plugin validate` が名前を検査する |
| 挙動 | 変えない | 描く部品の木は変えない |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| モジュール構成設計 | `f0a1539d..65468e02` | - |

## テスト結果

単体テストと結合テストは計画書『ライブラリ本体』の `## テスト結果` と同じ実行に含む（単体は `tests/unit/` の全件、結合は `tests/integration/` と `vscode/tests/integration/` の全件）。
