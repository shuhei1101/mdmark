# mdmark-style

## 現状

| 分類 | ページ / ファイル | 概要 | 補足 |
| --- | --- | --- | --- |
| ドキュメント | [docs/module/MOD-472-351.tsx.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-351.tsx.yaml) | mod のエントリーポイント `register` | `function` 宣言にすると記載済み。実装が逸脱している |
| ドキュメント | [docs/module/MOD-472-360.ts.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/module/MOD-472-360.ts.yaml) | 結合テストを並べて実行する `stagePluginTests`・`main` | 外を import するテストの扱いが無い |
| ドキュメント | [docs/library/LIB-472-1.yaml](https://github.com/shuhei1101/mdmark/blob/develop/docs/library/LIB-472-1.yaml) | 外部ライブラリ Claude Code の mod の制限「mod の `$` の渡り先」 | 参照のみ |
| 実装 | [src/mdmark-style/mod.tsx](https://github.com/shuhei1101/mdmark/blob/develop/src/mdmark-style/mod.tsx) | `register` | アロー関数 |
| 実装 | [src/mdmark-style/](https://github.com/shuhei1101/mdmark/tree/develop/src/mdmark-style) | `renderReply`・`renderUserMessage`・`injectMarkerGuide` と `$` を受け取る関数 | アロー関数 |
| 実装 | [scripts/test-mdmark-style.ts](https://github.com/shuhei1101/mdmark/blob/develop/scripts/test-mdmark-style.ts) | 結合テストを一時フォルダへコピーする | ファイルをそのままコピーする |
| 実装 | [tools/eslint/eslint.config.js](https://github.com/shuhei1101/mdmark/blob/develop/tools/eslint/eslint.config.js) | `func-style: ["error", "expression"]` | `COMPLEXITY_FILES` の全てに当たる |
| テスト | [tests/integration/ClaudeCodeプラグイン/mdmark-style/](https://github.com/shuhei1101/mdmark/tree/develop/tests/integration/ClaudeCodeプラグイン/mdmark-style) | 結合テスト 4 ファイルと `world.ts` | `checked.ts`・`unchecked.ts`・`value-at.ts` を import する |

## 変更方針

| 対象 | 方針 | 補足 |
| --- | --- | --- |
| `register` とフック | 最上位の `function` 宣言に戻す。`$` を受け取る関数も同じ | 描く部品の木と登録するフックは変えない |
| ESLint | `func-style` と両立させる | `未確定`（要件の案と推奨） |
| 結合テストの import | 並べたプラグインのフォルダの中で読み込める状態にする | `未確定`（要件の案と推奨） |
| 確認 | `npm run build && npm run test:mdmark-style` が全件 pass する | 単体テスト・lint も全件 pass |
