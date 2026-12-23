import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { isMap, isSeq, parseDocument } from "yaml";
import { git } from "./helpers/git.ts";

/** リポジトリの直下 */
const REPOSITORY_ROOT = join(import.meta.dirname, "..", "..");

/** 行内のコード */
const INLINE_CODE = /`[^`]*`/g;

/** 中に括弧を含まない、丸括弧とかぎ括弧の範囲 */
const INNERMOST_BRACKETS = /（[^（）]*）|\([^()]*\)|「[^「」]*」|『[^『』]*』/g;

/** `description` の字数の下限 */
const DESCRIPTION_MIN_LENGTH = 40;

/** `description` の字数の上限 */
const DESCRIPTION_MAX_LENGTH = 120;

/** Issue・PR の番号 */
const ISSUE_NUMBER = /#\d+/;

/** `フォルダ/ファイル名.拡張子` のファイルのパス */
const FILE_PATH = /[\w.\-*{}]+\/[\w.\-/*{}]*\.[A-Za-z]\w*/;

/** AI Monitor のツールが PR の番号とタイトルから行を作成する管理用の YAML */
const GENERATED_FILES_YAML = "docs/pr/files.yml";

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

/** ツールが行を作成するものを除いた、管理用の YAML のパスを返却する */
const listHandwrittenFilesYaml = async (): Promise<string[]> =>
  (await listFilesYaml()).filter((path) => path !== GENERATED_FILES_YAML);

/** 管理用の YAML 1 件を読み取る */
const readFilesYaml = async (path: string) =>
  parseDocument(await readFile(join(REPOSITORY_ROOT, path), "utf8"));

/** 管理用の YAML 1 件の構文の誤りを、パスと位置を付けて返却する */
const findSyntaxErrors = async (path: string): Promise<string[]> => {
  const document = await readFilesYaml(path);
  return document.errors.map((error) => `${path}: ${error.message}`);
};

/** 丸括弧とかぎ括弧の範囲を、入れ子の内側から順に全て除く */
const removeBrackets = (text: string): string => {
  const removed = text.replace(INNERMOST_BRACKETS, "");
  return removed === text ? text : removeBrackets(removed);
};

/** 句点と改行で区切った文の数を返却する（行内のコードと括弧の中の句点は区切りに数えない） */
const countSentences = (text: string): number =>
  removeBrackets(text.replace(INLINE_CODE, ""))
    .split(/[。\n]/)
    .filter((sentence) => sentence.trim() !== "").length;

/** 管理用の YAML 1 件の行の `path` と `description`（文字列でなければ空の文字列）を返却する */
const readDescriptions = async (path: string) => {
  const files = (await readFilesYaml(path)).get("files");
  if (!isSeq(files)) {
    throw new Error(`${path}: files の配列がありません`);
  }
  return files.items.map((row) => {
    if (!isMap(row)) {
      throw new Error(`${path}: files にオブジェクトでない行があります`);
    }
    const description = row.get("description");
    return {
      rowPath: String(row.get("path")),
      description: typeof description === "string" ? description : "",
    };
  });
};

/** 管理用の YAML 1 件の `description` が 1 文でない行を、YAML のパスと行の `path` と文の数で返却する */
const findNonSingleSentenceRows = async (path: string): Promise<string[]> => {
  const rows = await readDescriptions(path);
  return rows.flatMap(({ rowPath, description }) => {
    const count = countSentences(description);
    return count === 1 ? [] : [`${path}: ${rowPath}（${String(count)} 文）`];
  });
};

/** 管理用の YAML 1 件の `description` の字数が範囲の外の行を、YAML のパスと行の `path` と字数で返却する */
const findLengthViolations = async (path: string): Promise<string[]> => {
  const rows = await readDescriptions(path);
  return rows.flatMap(({ rowPath, description }) => {
    const { length } = Array.from(description);
    return length >= DESCRIPTION_MIN_LENGTH && length <= DESCRIPTION_MAX_LENGTH
      ? []
      : [`${path}: ${rowPath}（${String(length)} 字）`];
  });
};

/** 管理用の YAML 1 件の `description` のうちパターンに一致する行を、YAML のパスと行の `path` と一致した文字列で返却する */
const findPatternRows = async ({
  path,
  pattern,
}: {
  path: string;
  pattern: RegExp;
}): Promise<string[]> => {
  const rows = await readDescriptions(path);
  return rows.flatMap(({ rowPath, description }) => {
    const matched = pattern.exec(description)?.[0];
    return matched === undefined ? [] : [`${path}: ${rowPath}（${matched}）`];
  });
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

// Git が追跡する全ての管理用の YAML で、行の description が 1 文である（正常系）
test("test_files_yaml_description_single_sentence", async () => {
  // 準備
  const paths = await listFilesYaml();
  // 実行
  const rows = await Promise.all(paths.map(findNonSingleSentenceRows));
  // 検証
  expect(rows.flat()).toEqual([]);
});

// ツールが行を作成するものを除く管理用の YAML で、行の description が 40〜120 字である（正常系）
test("test_files_yaml_description_length", async () => {
  // 準備
  const paths = await listHandwrittenFilesYaml();
  // 実行
  const rows = await Promise.all(paths.map(findLengthViolations));
  // 検証
  expect(rows.flat()).toEqual([]);
});

// ツールが行を作成するものを除く管理用の YAML で、行の description が Issue 番号を含まない（正常系）
test("test_files_yaml_description_without_issue_number", async () => {
  // 準備
  const paths = await listHandwrittenFilesYaml();
  // 実行
  const rows = await Promise.all(
    paths.map((path) => findPatternRows({ path, pattern: ISSUE_NUMBER })),
  );
  // 検証
  expect(rows.flat()).toEqual([]);
});

// ツールが行を作成するものを除く管理用の YAML で、行の description がファイルのパスを含まない（正常系）
test("test_files_yaml_description_without_file_path", async () => {
  // 準備
  const paths = await listHandwrittenFilesYaml();
  // 実行
  const rows = await Promise.all(
    paths.map((path) => findPatternRows({ path, pattern: FILE_PATH })),
  );
  // 検証
  expect(rows.flat()).toEqual([]);
});
