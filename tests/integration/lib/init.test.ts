import { execFile, execFileSync } from "node:child_process";
import { existsSync, lstatSync } from "node:fs";
import {
  copyFile,
  cp,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, inject, test } from "vitest";
import { parse } from "yaml";
import { main as buildMain } from "../../../scripts/build.ts";
import { validateConfig } from "../../../src/cli/config.ts";
import { normalizeIndex } from "../../../src/knowledge/index-shape.ts";
import { valueAt } from "../../value-at.ts";
import { linesOf, runCli, useTempDirs, writeFiles } from "../cli.ts";
import { copyPluginInputs, writeRootPackageJson } from "../plugin-inputs.ts";

const createTempDir = useTempDirs();

// TypeScript の雛形を配置する順
const TYPESCRIPT_FILES = [
  "mdmark.config.yaml",
  "theme.css",
  "index.yaml",
  "extensions/example.ts",
  "tsconfig.json",
  "package.json",
];

/** ビルドした `dist/` の `.d.ts` を、`dist/` の中の階層のまま `{dir}/mdmark/` へ複製する */
const copyTypeDefinitions = async (dir: string): Promise<void> => {
  await cp(join(inject("builtRoot"), "dist"), join(dir, "mdmark"), {
    recursive: true,
    filter: (source) =>
      lstatSync(source).isDirectory() || source.endsWith(".d.ts"),
  });
};

/** 失敗した `execFile` が投げる値から、終了コードと出力を取り出す */
const failedRun = (
  error: unknown,
): { code: number | string | null; output: string } => {
  if (typeof error !== "object" || error === null) {
    throw error;
  }
  const code = "code" in error ? error.code : null;
  const stdout = "stdout" in error ? String(error.stdout) : "";
  const stderr = "stderr" in error ? String(error.stderr) : "";
  return {
    code: typeof code === "number" || typeof code === "string" ? code : null,
    output: `${stdout}${stderr}`,
  };
};

/** 配置した `tsconfig.json` で、作業ツリーの `tsc --noEmit` を実行し、終了コードと出力を返却する。テストの時間切れで打ち切れるよう、子プロセスを待つ間はイベントループを止めない */
const runTypecheck = async (
  dir: string,
): Promise<{ code: number | string | null; output: string }> => {
  try {
    const { stdout, stderr } = await promisify(execFile)(
      join(REPO_ROOT, "node_modules", ".bin", "tsc"),
      ["--noEmit", "--project", dir],
      { cwd: dir },
    );
    return { code: 0, output: `${stdout}${stderr}` };
  } catch (error) {
    return failedRun(error);
  }
};

/** 配置した設定と索引が、設定と索引の構造に合うことを確認する */
const expectShapes = async (dir: string): Promise<void> => {
  const config: unknown = parse(
    await readFile(join(dir, "mdmark.config.yaml"), "utf8"),
  );
  expect(
    validateConfig({ raw: config, file: "mdmark.config.yaml" }).issues,
  ).toEqual([]);
  const index: unknown = parse(await readFile(join(dir, "index.yaml"), "utf8"));
  expect(normalizeIndex(index).problems).toEqual([]);
};

// 空のフォルダに TypeScript の雛形を配置する（正常系）
test("test_normal", async () => {
  // 準備
  const dir = await createTempDir();
  // 実行
  const result = await runCli({ args: ["init", dir], cwd: dir });
  // 検証
  expect(result.code).toBe(0);
  for (const path of TYPESCRIPT_FILES) {
    expect(existsSync(join(dir, path))).toBe(true);
  }
  await expectShapes(dir);
  expect(linesOf(result.stdout)).toEqual(
    TYPESCRIPT_FILES.map((path) => `配置した: ${path}`),
  );
  // 配置した設定の version は、ビルドした CLI に埋めたバージョン
  const builtVersion = (
    await readFile(join(inject("builtRoot"), "version.ini"), "utf8")
  ).trim();
  const config: unknown = parse(
    await readFile(join(dir, "mdmark.config.yaml"), "utf8"),
  );
  expect(valueAt({ value: config, path: ["version"] })).toBe(builtVersion);
  // 配布物の型定義を配置すると、拡張の雛形が型検査に通る
  await copyTypeDefinitions(dir);
  expect(await runTypecheck(dir)).toEqual({ code: 0, output: "" });
});

// --js で JavaScript の拡張の雛形を配置する（正常系）
test("test_normal_when_javascript", async () => {
  // 準備
  const typescript = await createTempDir();
  await runCli({ args: ["init", typescript], cwd: typescript });
  const dir = await createTempDir();
  // 実行
  const result = await runCli({ args: ["init", dir, "--js"], cwd: dir });
  // 検証
  expect(result.code).toBe(0);
  for (const path of ["extensions/example.js", "tsconfig.json"]) {
    expect(existsSync(join(dir, path))).toBe(true);
  }
  for (const path of ["extensions/example.ts", "package.json"]) {
    expect(existsSync(join(dir, path))).toBe(false);
  }
  for (const path of ["mdmark.config.yaml", "theme.css", "index.yaml"]) {
    expect(await readFile(join(dir, path), "utf8")).toBe(
      await readFile(join(typescript, path), "utf8"),
    );
  }
  expect(linesOf(result.stdout)).toHaveLength(5);
  const example = await readFile(join(dir, "extensions", "example.js"), "utf8");
  expect(example.split("\n")[0]).toBe("// @ts-check");
  expect(example).toContain(
    '@type {import("../mdmark/index.js").MdmarkExtension}',
  );
  const tsconfig: unknown = JSON.parse(
    await readFile(join(dir, "tsconfig.json"), "utf8"),
  );
  expect(tsconfig).toMatchObject({
    compilerOptions: { allowJs: true, checkJs: true, noEmit: true },
  });
  // 配布物の型定義を配置すると、拡張の雛形が型検査に通る
  await copyTypeDefinitions(dir);
  expect(await runTypecheck(dir)).toEqual({ code: 0, output: "" });
  // draw に型に合わない行を足すと、そのファイルと行を出して失敗する
  const lines = example.split("\n");
  const drawLine = lines.findIndex((line) => line.includes("slot.textContent"));
  lines.splice(drawLine + 1, 0, "      slot.textContent = value.args.length;");
  await writeFile(join(dir, "extensions", "example.js"), lines.join("\n"));
  const mismatch = await runTypecheck(dir);
  expect(mismatch.code).not.toBe(0);
  expect(mismatch.output).toContain(
    `extensions/example.js(${String(drawLine + 2)},`,
  );
});

// 既にあるファイルを上書きせず、無いものだけを配置する（正常系）
test("test_normal_when_file_exists", async () => {
  // 準備
  const dir = await createTempDir();
  await writeFiles({
    root: dir,
    files: {
      "mdmark.config.yaml": "features:\n  print: false\n",
    },
  });
  // 実行
  const result = await runCli({ args: ["init", dir], cwd: dir });
  // 検証
  expect(result.code).toBe(0);
  expect(await readFile(join(dir, "mdmark.config.yaml"), "utf8")).toBe(
    "features:\n  print: false\n",
  );
  const lines = linesOf(result.stdout);
  expect(lines[0]).toBe("配置しなかった（既にある）: mdmark.config.yaml");
  expect(lines.filter((line) => line.startsWith("配置した:"))).toHaveLength(5);
});

// 配置先のフォルダを作れないと、書き込めないパスと修正方法を示して終わる（異常系）
test("test_error_when_unwritable", async () => {
  // 準備
  const dir = await createTempDir();
  const target = join(dir, "target");
  await writeFiles({ root: dir, files: { target: "ファイル\n" } });
  // 実行
  const result = await runCli({ args: ["init", target], cwd: dir });
  // 検証
  expect(result.code).toBe(1);
  expect(result.stderr).toContain(target);
  expect(result.stderr).toContain("確認して");
  expect(await readFile(target, "utf8")).toBe("ファイル\n");
});

// リポジトリの直下
const REPO_ROOT = resolve(import.meta.dirname, "../../..");

// develop のビルドを待つ上限（ミリ秒。upgrade の結合テストのビルドの上限と同じ）
const DEVELOP_BUILD_TIMEOUT_MS = 180_000;

/** 作業ツリーを git の一時フォルダへ写して commit し、`--develop` でビルドしたパッケージの直下を返却する */
const buildDevelopPackage = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "mdmark-integration-init-"));
  for (const name of ["src", "schemas", "templates"]) {
    await cp(join(REPO_ROOT, name), join(root, name), { recursive: true });
  }
  await writeRootPackageJson(root);
  await copyPluginInputs(root);
  await writeFile(join(root, "version.ini"), "v0.5.0\n");
  for (const name of ["tsconfig.json", "tsconfig.dist.json"]) {
    await copyFile(join(REPO_ROOT, name), join(root, name));
  }
  await symlink(
    join(REPO_ROOT, "node_modules"),
    join(root, "node_modules"),
    "dir",
  );
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: root, stdio: "ignore" });
  git(["init", "-q"]);
  git(["add", "--all", ":!node_modules"]);
  git([
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-q",
    "-m",
    "develop",
  ]);
  if (
    (await buildMain({
      argv: ["--develop"],
      options: { root, maxBytes: 20 * 1024 * 1024 },
    })) !== 0
  ) {
    throw new Error("develop のビルドができなかった");
  }
  return root;
};

// develop のビルドの CLI は、設定の version を develop にして配置する（正常系（develop のビルドの CLI））
test("test_normal_when_cli_built_from_develop", {
  timeout: DEVELOP_BUILD_TIMEOUT_MS,
}, async () => {
  // 準備
  const pkg = await buildDevelopPackage();
  const dir = await createTempDir();
  try {
    // 実行
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [join(pkg, "dist", "cli.js"), "init", dir],
      { cwd: dir },
    );
    // 検証
    expect(linesOf(stdout)).toHaveLength(6);
    const config: unknown = parse(
      await readFile(join(dir, "mdmark.config.yaml"), "utf8"),
    );
    expect(valueAt({ value: config, path: ["version"] })).toBe("develop");
    await expectShapes(dir);
  } finally {
    await rm(pkg, { recursive: true, force: true });
  }
});
