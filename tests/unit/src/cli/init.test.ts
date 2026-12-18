import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { valueAt } from "../../../value-at.ts";
import { createIo, useTempDirs, writeFiles } from "../../helpers/cli.ts";

/** 雛形を配置する処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadInit = () => import("../../../../src/cli/init.ts");

// 雛形の原本は作業ツリーの templates/
const TEMPLATES_DIR = join(process.cwd(), "templates");

const createTempDir = useTempDirs();

// 空のフォルダに 6 つの雛形を配置する（正常系）
test("test_run_init", async () => {
  // 準備
  const { runInit } = await loadInit();
  const dir = await createTempDir();
  const { io, stdout } = createIo(dir);
  // 実行
  const code = await runInit({
    options: { dir, js: false, templatesDir: TEMPLATES_DIR, version: "v0.5.0" },
    io,
  });
  // 検証
  expect(code).toBe(0);
  const placed = [
    "mdmark.config.yaml",
    "theme.css",
    "index.yaml",
    "extensions/example.ts",
    "tsconfig.json",
    "package.json",
  ];
  for (const path of placed) {
    expect(existsSync(join(dir, path))).toBe(true);
  }
  expect(stdout).toEqual(placed.map((path) => `配置した: ${path}`));
});

// --js では JavaScript の拡張と、JavaScript を点検する tsconfig.json を配置する（正常系）
test("test_run_init_when_javascript", async () => {
  // 準備
  const { runInit } = await loadInit();
  const dir = await createTempDir();
  const { io } = createIo(dir);
  // 実行
  await runInit({
    options: { dir, js: true, templatesDir: TEMPLATES_DIR, version: "v0.5.0" },
    io,
  });
  // 検証
  expect(existsSync(join(dir, "extensions", "example.js"))).toBe(true);
  expect(existsSync(join(dir, "extensions", "example.ts"))).toBe(false);
  expect(await readFile(join(dir, "tsconfig.json"), "utf8")).toBe(
    await readFile(join(TEMPLATES_DIR, "js", "tsconfig.json"), "utf8"),
  );
  expect(existsSync(join(dir, "package.json"))).toBe(false);
});

// 既にあるファイルを上書きしない（正常系）
test("test_run_init_when_file_exists", async () => {
  // 準備
  const { runInit } = await loadInit();
  const dir = await createTempDir();
  await writeFiles({ root: dir, files: { "mdmark.config.yaml": "x: 1\n" } });
  const { io, stdout } = createIo(dir);
  // 実行
  await runInit({
    options: { dir, js: false, templatesDir: TEMPLATES_DIR, version: "v0.5.0" },
    io,
  });
  // 検証
  expect(await readFile(join(dir, "mdmark.config.yaml"), "utf8")).toBe(
    "x: 1\n",
  );
  expect(stdout).toContain("配置しなかった（既にある）: mdmark.config.yaml");
});

// 配置する設定の version を呼んだ CLI のバージョンにする（正常系）
test("test_run_init_writes_version", async () => {
  // 準備
  const { runInit } = await loadInit();
  const dir = await createTempDir();
  const { io } = createIo(dir);
  const template = await readFile(
    join(TEMPLATES_DIR, "mdmark.config.yaml"),
    "utf8",
  );
  // 実行
  await runInit({
    options: { dir, js: false, templatesDir: TEMPLATES_DIR, version: "v0.5.0" },
    io,
  });
  // 検証
  const placed = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  expect(valueAt({ value: parse(placed), path: ["version"] })).toBe("v0.5.0");
  expect(placed).toBe(template.replace(/^version: .*$/m, "version: v0.5.0"));
});

// 配置する設定の先頭のコメントで、端末の設定に重ねて読み込むことと切り替えの場所を示す（正常系）
test("test_run_init_config_comment_on_cascade", async () => {
  // 準備
  const { runInit } = await loadInit();
  const dir = await createTempDir();
  const { io } = createIo(dir);
  // 実行
  await runInit({
    options: { dir, js: false, templatesDir: TEMPLATES_DIR, version: "v0.5.0" },
    io,
  });
  // 検証
  const placed = await readFile(join(dir, "mdmark.config.yaml"), "utf8");
  expect(placed.split("\n").slice(0, 2)).toEqual([
    "# mdmark の設定。パスと glob は、このファイルのあるフォルダからの相対パスで記載する",
    "# 端末の設定（~/.config/mdmark/settings.yaml）に重ねて読み込む。端末の設定の config.cascade を true にすると、上のフォルダの mdmark.config.yaml も重ねる",
  ]);
});
