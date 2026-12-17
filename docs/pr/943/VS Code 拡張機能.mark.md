# VS Code 拡張機能

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| 実装 | [vscode/tsconfig.json](https://github.com/shuhei1101/mdmark/blob/89083773/vscode/tsconfig.json) | 拡張機能と Webview の tsconfig | `strict: true` まで |
| 実装 | [tools/eslint/eslint.config.js](https://github.com/shuhei1101/mdmark/blob/89083773/tools/eslint/eslint.config.js) | ESLint の設定（ライブラリ本体の計画書で扱う） | `vscode/src/webview/` だけが `recommendedTypeChecked` |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| tsconfig | `compilerOptions` に要件の 8 つのオプションを追加する | - |
| tsc の違反 | 抑止せずに修正し、`npm --prefix vscode run typecheck` が 0 件で終わる | 件数は[ライブラリ本体の計画書](./ライブラリ本体.mark.md)の `## 違反の件数` |
| ESLint | `vscode/src/`・`vscode/scripts/`・`vscode/tests/` にも `strictTypeChecked` を適用し、既存の違反は除外の一覧に記録する | 設定はライブラリ本体の計画書で変える |

## テスト結果

`tsc --noEmit -p vscode` は 0 件（[ライブラリ本体の計画書](./ライブラリ本体.mark.md)の lint のログ）。拡張機能の単体テストはルートの `unit` プロジェクト（`tests/unit/vscode/`）に含まれ、全件 pass した。拡張機能ホストの結合テスト（`vscode/tests/integration/`）は、`release.test.ts` の型の記載だけを変えたため回していない
