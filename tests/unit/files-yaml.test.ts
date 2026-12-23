import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parseDocument } from "yaml";
import { git } from "./helpers/git.ts";

/** リポジトリの直下 */
const REPOSITORY_ROOT = join(import.meta.dirname, "..", "..");

/** Git が追跡する管理用の YAML のパスを、リポジトリの直下からの相対パスで返却する */
const listFilesYaml = async (): Promise<string[]> => {
  const output = await git({
    cwd: REPOSITORY_ROOT,
    args: [
      "ls-files",
      "-z",
      "--",
      ":(glob)**/files.yaml",
      ":(glob)**/files.yml",
    ],
  });
  return output.split("\0").filter((path) => path !== "");
};

/** 管理用の YAML 1 件の構文の誤りを、パスと位置を付けて返却する */
const findSyntaxErrors = async (path: string): Promise<string[]> => {
  const document = parseDocument(
    await readFile(join(REPOSITORY_ROOT, path), "utf8"),
  );
  return document.errors.map((error) => `${path}: ${error.message}`);
};

// Git が追跡する全ての管理用の YAML に、構文の誤りが無い（正常系）
test("test_files_yaml_syntax", async () => {
  // 準備
  const paths = await listFilesYaml();
  expect(paths).toContain("files.yaml");
  expect(paths).toContain("docs/pr/files.yml");
  // 実行
  const errors = await Promise.all(paths.map(findSyntaxErrors));
  // 検証
  expect(errors.flat()).toEqual([]);
});
