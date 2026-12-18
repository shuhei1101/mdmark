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
| `register` とフック | 最上位の `function` 宣言に戻し、フックは `$`・`e`・`next` の 3 つの引数で受ける | 描く部品の木と登録するフックは変えない |
| `$` を受け取る関数 | `function` 宣言にし、`$` を先頭の引数、残りをオブジェクトで受ける | `settings.ts`・`terms.ts`・`user-message.tsx` |
| ESLint | `src/mdmark-style/**` は `func-style` を off、`max-params` を 3 にする | 他のフォルダの規則は変えない |
| 結合テストの import | `stagePluginTests` がテストごとに esbuild でまとめて一時フォルダへ書き込む | JSX はそのまま残し、`claude-code`・`claude-code/*` は外部にする |
| 確認 | `npm run build && npm run test:mdmark-style` が全件 pass する | 単体テスト・lint も全件 pass |

## 設計書の確定コミット

| 工程 | 範囲 | 補足 |
| --- | --- | --- |
| モジュール構成設計 | `03004748..216b76c7` | - |
| モジュール構成設計 | `574624e1..a2a88dc0` | レビューの指摘の修正（LIB-472-1 の制限の測定記録） |
| モジュール構成設計 | `a88931d4..dbac28b7` | 実装で判明した ESLint の例外の対象の誤り（`.tsx` は複雑さと記載方法のまとまりの対象外でパーサーが当たらない）の修正 |

## テスト結果

### 単体

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| `tests/unit/src/mdmark-style/reply.test.ts` | 全実行 | 変更 | ✓ | `renderReply` を `($, e, next)` で呼ぶ<br>`テスト結果/20261218133258_a88931d4_単体テスト.log` |
| `tests/unit/src/mdmark-style/user-message.test.ts` | 全実行 | 変更 | ✓ | `renderUserMessage` を `($, e, next)` で呼ぶ |
| `tests/unit/src/mdmark-style/terms.test.ts` | 全実行 | 変更 | ✓ | `loadGlossary` を `($, options)` で呼ぶ |
| `tests/unit/scripts/test-mdmark-style.test.ts` | 全実行 | 変更 | ✓ | `test_stage_plugin_tests` に、フォルダの外部の import 先をまとめることの確認を追加 |
| 単体テストの全件（ランナー） | 全実行 | 実行のみ | ✓ | 359 ファイル・3372 件 pass（[実行](https://github.com/shuhei1101/mdmark/actions/runs/50225016369)）<br>Red のログ: `テスト結果/20261218132746_ebd78da5_単体テスト.log` |

### 結合テストの実行範囲

<!-- table: {"kind": "data"} -->

| 変更したファイル | 結果 | 実行する結合テスト | 結合テストが無いエントリーポイント |
| --- | --- | --- | --- |
| `docs/library/LIB-472-1.yaml` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/module/MOD-472-250.js.yaml` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/module/MOD-472-351.tsx.yaml` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/module/MOD-472-356.ts.yaml` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/module/MOD-472-357.tsx.yaml` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/module/MOD-472-360.ts.yaml` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/module/MOD-472-41.yaml` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/README.md` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/mdmark-style.mark.md` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/requirements.yaml` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/tasks.yaml` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/テスト結果/20261218132132_574624e1_validate.log` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/テスト結果/20261218132132_574624e1_まとめたテスト.log` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/テスト結果/20261218132132_574624e1_外部のimport.log` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/テスト結果/20261218132746_ebd78da5_単体テスト.log` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/テスト結果/20261218133258_07551cd7_lint.log` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/テスト結果/20261218133258_a88931d4_単体テスト.log` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/テスト結果/20261218133258_a88931d4_結合テスト.log` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/949/要件.mark.md` | R7（文書のみ。実行に影響しない） | - | - |
| `docs/pr/files.yml` | R7（文書のみ。実行に影響しない） | - | - |
| `scripts/test-mdmark-style.ts` | R7（mod の結合テストを並べて実行するコマンド） | `tests/integration/ClaudeCodeプラグイン/mdmark-style/`（`npm run test:mdmark-style`） | - |
| `src/mdmark-style/marker-guide.ts` | R7（ビルドした `mdmark-style/hooks/mod/mod.js` を読み込むのは mod の結合テストのみ。Vitest の結合テストは `src/mdmark-style/` を参照しない） | `tests/integration/ClaudeCodeプラグイン/mdmark-style/`（`npm run test:mdmark-style`） | - |
| `src/mdmark-style/mod.tsx` | R7（ビルドした `mdmark-style/hooks/mod/mod.js` を読み込むのは mod の結合テストのみ。Vitest の結合テストは `src/mdmark-style/` を参照しない） | `tests/integration/ClaudeCodeプラグイン/mdmark-style/`（`npm run test:mdmark-style`） | - |
| `src/mdmark-style/reply.tsx` | R7（ビルドした `mdmark-style/hooks/mod/mod.js` を読み込むのは mod の結合テストのみ。Vitest の結合テストは `src/mdmark-style/` を参照しない） | `tests/integration/ClaudeCodeプラグイン/mdmark-style/`（`npm run test:mdmark-style`） | - |
| `src/mdmark-style/settings.ts` | R7（ビルドした `mdmark-style/hooks/mod/mod.js` を読み込むのは mod の結合テストのみ。Vitest の結合テストは `src/mdmark-style/` を参照しない） | `tests/integration/ClaudeCodeプラグイン/mdmark-style/`（`npm run test:mdmark-style`） | - |
| `src/mdmark-style/terms.ts` | R7（ビルドした `mdmark-style/hooks/mod/mod.js` を読み込むのは mod の結合テストのみ。Vitest の結合テストは `src/mdmark-style/` を参照しない） | `tests/integration/ClaudeCodeプラグイン/mdmark-style/`（`npm run test:mdmark-style`） | - |
| `src/mdmark-style/user-message.tsx` | R7（ビルドした `mdmark-style/hooks/mod/mod.js` を読み込むのは mod の結合テストのみ。Vitest の結合テストは `src/mdmark-style/` を参照しない） | `tests/integration/ClaudeCodeプラグイン/mdmark-style/`（`npm run test:mdmark-style`） | - |
| `tests/unit/scripts/test-mdmark-style.test.ts` | R7（単体テストのみ） | - | - |
| `tests/unit/src/mdmark-style/reply.test.ts` | R7（単体テストのみ） | - | - |
| `tests/unit/src/mdmark-style/terms.test.ts` | R7（単体テストのみ） | - | - |
| `tests/unit/src/mdmark-style/user-message.test.ts` | R7（単体テストのみ） | - | - |
| `tools/eslint/eslint.config.js` | R7（lint の設定のみ） | - | - |

<!-- /table -->

### 結合

| ファイル | メソッド | 変更種別 | 結果 | 補足 |
| --- | --- | --- | --- | --- |
| `tests/integration/ClaudeCodeプラグイン/mdmark-style/` | 全実行 | 実行のみ | ✓ | `claude plugin validate` が通り（plugin directory の提出の検査の 2 件は対象外の注意で、終了コード 0）、4 ファイル・31 件 pass<br>`テスト結果/20261218133258_a88931d4_結合テスト.log` |

### lint

全件 pass（`テスト結果/20261218133258_07551cd7_lint.log`）。Biome の info 1 件は作業 PR が変えていない `tests/unit/src/map/band.browser.test.ts`。
