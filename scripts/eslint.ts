import { existsSync } from "node:fs";
import { join } from "node:path";
import type { TimeoutLimit } from "../src/shared/timeout.logic.ts";
import { runInherited } from "./spawn.ts";

/** 子プロセスを `cwd` で起動し、終了コードを返却する */
export type RunCommand = (args: {
  command: string;
  args: string[];
  cwd: string;
  limit: TimeoutLimit;
}) => Promise<number>;

/** 依存の導入と ESLint の実行の、それぞれの完了を待つ上限。ハングの検知のみに使用する。実測の最大（全件の実行の 320 秒）の約 4 倍 */
const ESLINT_COMMAND_LIMIT: TimeoutLimit = {
  sec: 1200,
  key: "scripts/eslint.ts の ESLINT_COMMAND_LIMIT",
};

// 直下の TypeScript は typescript-eslint が対応するバージョンより新しいため、ESLint の実行に要るものを `tools/eslint/` に分ける
// GitHub の参照からの導入でも実行される `prepare` には配置せず、無い場合のみここで入れる
/** `tools/eslint/` の ESLint が入っているかを確認するファイル（作業ツリーの直下から） */
const ESLINT_PACKAGE = "tools/eslint/node_modules/eslint/package.json";

/** `tools/eslint/` の ESLint 9 の実行ファイル（作業ツリーの直下から） */
const ESLINT_BIN = "tools/eslint/node_modules/eslint/bin/eslint.js";

/** ESLint の設定（作業ツリーの直下から） */
const ESLINT_CONFIG = "tools/eslint/eslint.config.js";

/** 既存の違反を件数で固定する ESLint の除外の一覧（作業ツリーの直下から） */
const ESLINT_SUPPRESSIONS = "tools/eslint/eslint-suppressions.json";

/** `tools/eslint/` の ESLint が無ければ入れてから起動し、終了コードを返却する */
export const runEslint = async ({
  argv,
  options = {
    root: process.cwd(),
    run: runInherited,
  },
}: {
  argv: string[];
  options?: { root: string; run: RunCommand };
}): Promise<number> => {
  const { root, run } = options;
  if (!existsSync(join(root, ESLINT_PACKAGE))) {
    const installed = await run({
      command: "npm",
      args: ["ci", "--prefix", "tools/eslint"],
      cwd: root,
      limit: ESLINT_COMMAND_LIMIT,
    });
    if (installed !== 0) {
      return installed;
    }
  }
  return run({
    command: process.execPath,
    args: [
      ESLINT_BIN,
      "-c",
      ESLINT_CONFIG,
      "--suppressions-location",
      ESLINT_SUPPRESSIONS,
      "--max-warnings",
      "0",
      ...argv,
    ],
    cwd: root,
    limit: ESLINT_COMMAND_LIMIT,
  });
};

// `node scripts/eslint.ts` で入口として実行されたときだけ実行する
if (import.meta.main) {
  process.exitCode = await runEslint({ argv: process.argv.slice(2) });
}
