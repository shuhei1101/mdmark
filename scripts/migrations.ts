import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { execFileWithin } from "../src/cli/exec-file.ts";
import { MIGRATIONS_DIR, readStepsFile } from "../src/cli/migrations.ts";
import { compareVersions, VERSION_PATTERN } from "../src/cli/versions.ts";
import { isRecord } from "../src/shared/narrow.logic.ts";
import {
  TimeoutError,
  type TimeoutLimit,
} from "../src/shared/timeout.logic.ts";
import { SCRIPT_COMMAND_LIMIT } from "./spawn.ts";

/** 変えたら移行の手順を求める `schemas/` のファイル */
const CHECKED_SCHEMAS = [
  "mdmark.config.schema.json",
  "mdmark.index.schema.json",
  "mdmark.settings.schema.json",
  "mdmark.templates.schema.json",
];

/** 手順なしの一覧の SHA-256 の書式 */
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

/** 手順なしの一覧の行 */
type NoStepsEntry = {
  version: string;
  schema: string;
  sha256: string;
};

/** 行の値が文字列の `version`・`schema`・`sha256` を持てば、その 3 つの行 */
const noStepsEntryOf = (
  item: Record<string, unknown>,
): NoStepsEntry | undefined => {
  const { version, schema, sha256 } = item;
  return typeof version === "string" &&
    typeof schema === "string" &&
    typeof sha256 === "string"
    ? { version, schema, sha256 }
    : undefined;
};

/** ファイルの中身の SHA-256（16 進数） */
const sha256 = (text: string): string => {
  return createHash("sha256").update(text).digest("hex");
};

/** パスがフォルダとして在るか */
const isDirectory = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
};

/** パスがファイルとして在るか */
const isFile = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
};

/** git を作業ツリーの直下で実行し、標準出力を返却する */
const git = async ({
  root,
  args,
  limit,
}: {
  root: string;
  args: string[];
  limit: TimeoutLimit;
}): Promise<string> => {
  const { stdout } = await execFileWithin({
    file: "git",
    args,
    cwd: root,
    limit,
  });
  return stdout;
};

/** `git tag --list v*` のうちバージョンの書式に合うタグを返却する。git の作業ツリーでないときは空、時間切れは `TimeoutError` のまま投げる */
export const versionTags = async ({
  root,
  limit = SCRIPT_COMMAND_LIMIT,
}: {
  root: string;
  /** git の上限（単体テストで短くする） */
  limit?: TimeoutLimit;
}): Promise<string[]> => {
  let output: string;
  try {
    output = await git({ root, args: ["tag", "--list", "v*"], limit });
  } catch (error) {
    if (error instanceof TimeoutError) {
      throw error;
    }
    return [];
  }
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter((tag) => VERSION_PATTERN.test(tag));
};

/** `versionTags` のうち最も新しいバージョンを返却する。git の作業ツリーでないとき・タグが無いときは `undefined` */
export const latestVersionTag = async (
  root: string,
): Promise<string | undefined> => {
  return (await versionTags({ root }))
    .sort((...[a, b]) => compareVersions({ a, b }))
    .at(-1);
};

/** `no-steps.yaml` の 1 行の構造の誤りを、場所と文の組で返却する */
const noStepsEntryProblems = ({
  item,
  where,
}: {
  item: Record<string, unknown>;
  where: string;
}): Array<[string, string]> => {
  const problems: Array<[string, string]> = [];
  const version = item["version"];
  if (
    version !== "next" &&
    !(typeof version === "string" && VERSION_PATTERN.test(version))
  ) {
    problems.push([
      `${where}.version`,
      "version は next か v{MAJOR}.{MINOR}.{PATCH} で記載してください。",
    ]);
  }
  if (
    typeof item["schema"] !== "string" ||
    !CHECKED_SCHEMAS.includes(item["schema"])
  ) {
    problems.push([
      `${where}.schema`,
      `schema は ${CHECKED_SCHEMAS.join(" か ")} で記載してください。`,
    ]);
  }
  if (
    typeof item["sha256"] !== "string" ||
    !SHA256_PATTERN.test(item["sha256"])
  ) {
    problems.push([
      `${where}.sha256`,
      "sha256 は 64 桁の小文字の 16 進数で記載してください。",
    ]);
  }
  if (typeof item["reason"] !== "string" || item["reason"] === "") {
    problems.push([
      `${where}.reason`,
      "reason は手順が要らない理由を空でない文字列で記載してください。",
    ]);
  }
  return problems;
};

/** 読み込んだ `no-steps.yaml` の中身から、構造の誤りと行を取り出す */
const readNoStepsEntries = ({
  raw,
  label,
}: {
  raw: unknown;
  label: string;
}): {
  entries: NoStepsEntry[];
  problems: string[];
} => {
  const problems: string[] = [];
  const problem = ({ where, message }: { where: string; message: string }) => {
    problems.push(`${label}: ${where}: ${message}`);
  };
  if (!isRecord(raw) || !Array.isArray(raw["entries"])) {
    problem({
      where: "entries",
      message: "entries の並びを記載してください。",
    });
    return { entries: [], problems };
  }
  for (const key of Object.keys(raw)) {
    if (key !== "entries") {
      problem({
        where: key,
        message: "entries 以外のキーは記載できません。削除してください。",
      });
    }
  }
  const entries: NoStepsEntry[] = [];
  for (const [index, item] of raw["entries"].entries()) {
    const where = `entries[${String(index)}]`;
    if (!isRecord(item)) {
      problem({ where, message: "行はキーと値で記載してください。" });
      continue;
    }
    const found = noStepsEntryProblems({ item, where });
    for (const [at, message] of found) {
      problem({ where: at, message });
    }
    const entry = noStepsEntryOf(item);
    if (found.length === 0 && entry !== undefined) {
      entries.push(entry);
    }
  }
  return { entries, problems };
};

/** `no-steps.yaml` を読み込み、構造の誤りと行を返却する。ファイルが無ければ空 */
const readNoSteps = async (
  root: string,
): Promise<{ entries: NoStepsEntry[]; problems: string[] }> => {
  const label = `${MIGRATIONS_DIR.root}/${MIGRATIONS_DIR.noSteps}`;
  const path = join(root, MIGRATIONS_DIR.root, MIGRATIONS_DIR.noSteps);
  if (!(await isFile(path))) {
    return { entries: [], problems: [] };
  }
  let raw: unknown;
  try {
    raw = parse(await readFile(path, "utf8"));
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0] : "";
    return {
      entries: [],
      problems: [`${label}: YAML として読み込めません（${String(reason)}）`],
    };
  }
  return readNoStepsEntries({ raw, label });
};

/** 全てのバージョンの手順の構造の誤りを返却する */
const stepsFileProblems = async (migrations: string): Promise<string[]> => {
  if (!(await isDirectory(migrations))) {
    return [];
  }
  const problems: string[] = [];
  for (const entry of await readdir(migrations, { withFileTypes: true })) {
    const versioned =
      entry.name === MIGRATIONS_DIR.next || VERSION_PATTERN.test(entry.name);
    if (entry.isDirectory() && versioned) {
      const result = await readStepsFile({
        dir: join(migrations, entry.name),
        label: `${MIGRATIONS_DIR.root}/${entry.name}/${MIGRATIONS_DIR.steps}`,
      });
      problems.push(...result.problems);
    }
  }
  return problems;
};

/** Schema 1 つをタグの時点と比べ、変えたのに移行の手順も手順なしの一覧の合う行も無ければ修正方法つきの文を返却する */
const schemaChangeProblem = async ({
  root,
  tag,
  name,
  watched,
  noSteps,
}: {
  root: string;
  tag: string;
  name: string;
  watched: string;
  noSteps: NoStepsEntry[];
}): Promise<string | undefined> => {
  const currentPath = join(root, "schemas", name);
  // 作業ツリーに無い Schema は比べない
  if (!(await isFile(currentPath))) {
    return undefined;
  }
  const current = await readFile(currentPath, "utf8");
  let released: string;
  try {
    released = await git({
      root,
      args: ["show", `${tag}:schemas/${name}`],
      limit: SCRIPT_COMMAND_LIMIT,
    });
  } catch (error) {
    if (error instanceof TimeoutError) {
      throw error;
    }
    // タグに無い Schema は比べない
    return undefined;
  }
  if (current === released) {
    return undefined;
  }
  const hash = sha256(current);
  const listed = noSteps.some(
    (entry) =>
      entry.version === watched &&
      entry.schema === name &&
      entry.sha256 === hash,
  );
  const watchedSteps = join(
    root,
    MIGRATIONS_DIR.root,
    watched,
    MIGRATIONS_DIR.steps,
  );
  if (listed || (await isFile(watchedSteps))) {
    return undefined;
  }
  return `schemas/${name} をタグ ${tag} から変えましたが、移行の手順がありません。${MIGRATIONS_DIR.root}/${watched}/${MIGRATIONS_DIR.steps} に手順を配置するか、広げるだけの変更なら ${MIGRATIONS_DIR.root}/${MIGRATIONS_DIR.noSteps} に version: ${watched}・schema: ${name}・sha256: ${hash}・reason の行を配置してください。`;
};

/** スキーマを最新のバージョンのタグから変えたのに移行の手順も手順なしの一覧の合う行も無いこと・release のビルドで出していないバージョンの手順が残ること・手順の構造の誤りを、修正方法つきの文で返却する */
export const checkMigrations = async ({
  root,
  version,
}: {
  root: string;
  version: string;
}): Promise<string[]> => {
  const migrations = join(root, MIGRATIONS_DIR.root);
  // 全てのバージョンの手順の構造を検める
  const problems = await stepsFileProblems(migrations);
  const noSteps = await readNoSteps(root);
  problems.push(...noSteps.problems);
  const tag = await latestVersionTag(root);
  if (tag === undefined) {
    return problems;
  }
  const order = compareVersions({ a: version, b: tag });
  // 比べるバージョンがタグより古ければ、スキーマは比べない
  if (order < 0) {
    return problems;
  }
  // タグと同じバージョンは出していないバージョンの手順（next）、新しいバージョンは release のビルドなので v{バージョン} を確認する
  const watched = order === 0 ? MIGRATIONS_DIR.next : version;
  const nextLeft =
    order > 0 &&
    ((await isDirectory(join(migrations, MIGRATIONS_DIR.next))) ||
      noSteps.entries.some((entry) => entry.version === MIGRATIONS_DIR.next));
  if (nextLeft) {
    problems.push(
      `${version} はタグ ${tag} より新しいバージョンのビルドですが、出していないバージョンの手順が残っています。${MIGRATIONS_DIR.root}/${MIGRATIONS_DIR.next}/ を ${MIGRATIONS_DIR.root}/${version}/ へ移し、${MIGRATIONS_DIR.root}/${MIGRATIONS_DIR.noSteps} の version: next を version: ${version} に書き換えてください。`,
    );
  }
  for (const name of CHECKED_SCHEMAS) {
    const problem = await schemaChangeProblem({
      root,
      tag,
      name,
      watched,
      noSteps: noSteps.entries,
    });
    if (problem !== undefined) {
      problems.push(problem);
    }
  }
  return problems;
};
