import { access } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { errorOf } from "../../../checked.ts";
import { useTempDirs, writeFiles } from "../../helpers/cli.ts";
import { BASE_TAG, commitAll, git, initRepository } from "../../helpers/git.ts";
import { LONG_LIMIT } from "../../helpers/limits.ts";
import { useStubbornGit } from "../../helpers/stalled.ts";

/** 比べる基準から変わったファイルの引き出しを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadGit = () => import("../../../../src/cli/git.ts");

/** CLI の誤りを読み込む */
const loadErrors = () => import("../../../../src/cli/errors.ts");

const createTempDir = useTempDirs();

/**
 * `docs/a.md`・`docs/b.md`・`docs/c.md` と `.gitignore`（`*.log`）をコミットしてタグ `base` を付け、
 * `docs/a.md` を書き換えてコミットし、`docs/b.md` をコミットせずに書き換え、
 * `docs/d.md` と `docs/x.log` を新しく配置した git のフォルダを作る
 */
const createChangedRepository = async (): Promise<string> => {
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      ".gitignore": "*.log\n",
      "docs/a.md": "# A\n",
      "docs/b.md": "# B\n",
      "docs/c.md": "# C\n",
    },
  });
  await initRepository(dir);
  await commitAll({ dir, message: "最初のコミット" });
  await git({ cwd: dir, args: ["tag", BASE_TAG] });
  await writeFiles({
    root: dir,
    files: { "docs/a.md": "# A\n\n書き換えた。\n" },
  });
  await commitAll({ dir, message: "a を書き換える" });
  await writeFiles({
    root: dir,
    files: {
      "docs/b.md": "# B\n\nコミットしていない。\n",
      "docs/d.md": "# D\n",
      "docs/x.log": "ログ\n",
    },
  });
  return dir;
};

// merge-base からのコミット済み・未コミットの変更と新しいファイルを、索引のフォルダからのパスで返却する（正常系）
test("test_changed_paths_since", async () => {
  // 準備
  const { changedPathsSince } = await loadGit();
  const dir = await createChangedRepository();
  // 実行
  const paths = await changedPathsSince({
    limit: LONG_LIMIT,
    cwd: dir,
    base: BASE_TAG,
    indexDir: join(dir, "docs"),
  });
  // 検証
  expect([...paths].sort()).toEqual(["a.md", "b.md", "d.md"]);
});

// merge-base を参照できない ref は、ref と履歴の取得を案内して CliError にする（異常系）
test("test_changed_paths_since_when_ref_unknown", async () => {
  // 準備
  const { changedPathsSince } = await loadGit();
  const { CliError } = await loadErrors();
  const dir = await createChangedRepository();
  // 実行
  const error = await changedPathsSince({
    limit: LONG_LIMIT,
    cwd: dir,
    base: "no-such-ref",
    indexDir: join(dir, "docs"),
  }).catch((caught: unknown) => caught);
  // 検証
  expect(error).toBeInstanceOf(CliError);
  expect(errorOf(error).message).toContain("no-such-ref");
  expect(errorOf(error).message).toContain("fetch-depth");
});

// git のリポジトリの中に無いフォルダは CliError にする（異常系）
test("test_changed_paths_since_when_not_repository", async () => {
  // 準備
  const { changedPathsSince } = await loadGit();
  const { CliError } = await loadErrors();
  const dir = await createTempDir();
  // 実行
  const error = await changedPathsSince({
    limit: LONG_LIMIT,
    cwd: dir,
    base: "main",
    indexDir: dir,
  }).catch((caught: unknown) => caught);
  // 検証
  expect(error).toBeInstanceOf(CliError);
  expect(errorOf(error).message).toContain("main");
});

// `-` で始まる ref を git の引数に指定しない（異常系）
test("test_changed_paths_since_when_ref_starts_with_dash", async () => {
  // 準備
  const { changedPathsSince } = await loadGit();
  const { CliError } = await loadErrors();
  const dir = await createChangedRepository();
  // 実行
  const error = await changedPathsSince({
    limit: LONG_LIMIT,
    cwd: dir,
    base: "--output=x",
    indexDir: join(dir, "docs"),
  }).catch((caught: unknown) => caught);
  // 検証
  expect(error).toBeInstanceOf(CliError);
  await expect(access(join(dir, "x"))).rejects.toThrow();
});

// 終わらない git を強制終了し、上限と設定のキーを返却する（異常系）
test("test_changed_paths_since_when_timed_out", async () => {
  // 準備
  const { changedPathsSince } = await loadGit();
  const { CliError } = await loadErrors();
  const dir = await createTempDir();
  const command = await useStubbornGit();
  // 実行
  const error = await changedPathsSince({
    cwd: dir,
    base: BASE_TAG,
    indexDir: dir,
    limit: { sec: 1, key: "設定 timeouts.commandSec" },
  }).catch((caught: unknown) => caught);
  // 検証
  expect(error).toBeInstanceOf(CliError);
  for (const expected of [BASE_TAG, "1 秒", "timeouts.commandSec"]) {
    expect(errorOf(error).message).toContain(expected);
  }
  await command.waitGone();
});
