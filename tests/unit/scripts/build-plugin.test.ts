import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Metafile } from "esbuild";
import { expect, test } from "vitest";
import { unchecked } from "../../unchecked.ts";
import { useTempDirs, writeFiles } from "../helpers/cli.ts";

/** プラグインのビルドを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadBuildPlugin = () => import("../../../scripts/build-plugin.ts");

const createTempDir = useTempDirs();

/** ガイドの索引の行を作る（`page` は `docs/{名前}.md`） */
const createEntry = ({
  name,
  page = `docs/${name}.md`,
}: {
  name: string;
  page?: string;
}) => {
  return {
    name,
    when: `${name} を記載するとき`,
    summary: `${name} の概要`,
    page,
  };
};

/** 行を `plugin/guide-index.yaml` の中身にする */
const guideYaml = (entries: ReturnType<typeof createEntry>[]): string => {
  return [
    "schema: 1",
    "guides:",
    ...entries.flatMap((entry) => [
      `  - name: ${entry.name}`,
      `    when: ${entry.when}`,
      `    summary: ${entry.summary}`,
      `    page: ${entry.page}`,
    ]),
    "",
  ].join("\n");
};

/** 入力のパスだけを持つ esbuild の出力を作る */
const createMetafile = (inputs: string[]): Metafile => {
  return {
    inputs: Object.fromEntries(
      inputs.map((path) => [path, { bytes: 1, imports: [] }]),
    ),
    outputs: {},
  };
};

// 合う索引は問題が無い（正常系）
test("test_check_guide_source", async () => {
  // 準備
  const { checkGuideSource } = await loadBuildPlugin();
  const root = await createTempDir();
  const entries = [createEntry({ name: "a" }), createEntry({ name: "b" })];
  await writeFiles({
    root,
    files: {
      "plugin/guide-index.yaml": guideYaml(entries),
      "docs/a.md": "# A\n",
      "docs/b.md": "# B\n",
    },
  });
  // 実行
  const result = await checkGuideSource({ root });
  // 検証
  expect(result.entries).toEqual(entries);
  expect(result.problems).toEqual([]);
});

// 無いページを指す（正常系）
test("test_check_guide_source_when_page_missing", async () => {
  // 準備
  const { checkGuideSource } = await loadBuildPlugin();
  const root = await createTempDir();
  await writeFiles({
    root,
    files: {
      "plugin/guide-index.yaml": guideYaml([
        createEntry({ name: "a" }),
        createEntry({ name: "b" }),
      ]),
      "docs/a.md": "# A\n",
    },
  });
  // 実行
  const result = await checkGuideSource({ root });
  // 検証
  expect(result.problems.some((line) => line.includes("guides[1].page"))).toBe(
    true,
  );
});

// 構造に合わない索引（正常系）
test("test_check_guide_source_when_invalid", async () => {
  // 準備
  const { checkGuideSource } = await loadBuildPlugin();
  const root = await createTempDir();
  await writeFiles({
    root,
    files: {
      "plugin/guide-index.yaml": [
        "schema: 1",
        "guides:",
        "  - name: a",
        "    summary: a の概要",
        "    page: docs/a.md",
        "",
      ].join("\n"),
      "docs/a.md": "# A\n",
    },
  });
  // 実行
  const result = await checkGuideSource({ root });
  // 検証
  expect(
    result.problems.some((line) =>
      line.startsWith("plugin/guide-index.yaml:guides[0].when"),
    ),
  ).toBe(true);
});

// 索引が無い（正常系）
test("test_check_guide_source_when_unreadable", async () => {
  // 準備
  const { checkGuideSource } = await loadBuildPlugin();
  const root = await createTempDir();
  // 実行
  const result = await checkGuideSource({ root });
  // 検証
  expect(
    result.problems.some((line) => line.includes("plugin/guide-index.yaml")),
  ).toBe(true);
});

// ソースマップの sources から取り込まれたパッケージの名前を参照する（正常系）
test("test_list_embedded_packages", async () => {
  // 準備
  const { listEmbeddedPackages } = await loadBuildPlugin();
  const root = await createTempDir();
  await writeFiles({
    root,
    files: {
      "node_modules/pkg/dist/a.mjs": "export {};\n",
      "node_modules/pkg/dist/a.mjs.map": JSON.stringify({
        version: 3,
        sources: [
          "../../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv/dist/x.js",
          "../src/y.ts",
        ],
      }),
    },
  });
  const metafile = createMetafile(["node_modules/pkg/dist/a.mjs"]);
  // 実行
  const result = listEmbeddedPackages({ metafile, root });
  // 検証
  expect(result).toEqual(["ajv"]);
});

// ソースマップが無い入力は飛ばす（正常系）
test("test_list_embedded_packages_when_no_map", async () => {
  // 準備
  const { listEmbeddedPackages } = await loadBuildPlugin();
  const root = await createTempDir();
  await writeFiles({
    root,
    files: { "node_modules/pkg/dist/a.mjs": "export {};\n" },
  });
  const metafile = createMetafile(["node_modules/pkg/dist/a.mjs"]);
  // 実行
  const result = listEmbeddedPackages({ metafile, root });
  // 検証
  expect(result).toEqual([]);
});

/** まとめたパッケージ `pkg`（ソースマップが `ajv` を指す）を一時フォルダに配置する */
const writeBundledPackage = async (root: string): Promise<Metafile> => {
  await writeFiles({
    root,
    files: {
      "node_modules/pkg/package.json": JSON.stringify({
        name: "pkg",
        version: "1.2.3",
        license: "MIT",
      }),
      "node_modules/pkg/LICENSE": "PKG LICENSE TEXT",
      "node_modules/pkg/dist/a.mjs": "export {};\n",
      "node_modules/pkg/dist/a.mjs.map": JSON.stringify({
        version: 3,
        sources: ["../../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv/x.js"],
      }),
    },
  });
  await mkdir(join(root, "plugin"), { recursive: true });
  return createMetafile(["node_modules/pkg/dist/a.mjs"]);
};

// まとめたパッケージと取り込まれたパッケージの本文を記載する（正常系）
test("test_write_plugin_licenses", async () => {
  // 準備
  const { writePluginLicenses } = await loadBuildPlugin();
  const root = await createTempDir();
  const metafile = await writeBundledPackage(root);
  await writeFiles({
    root,
    files: { "scripts/licenses/ajv.txt": "AJV LICENSE TEXT" },
  });
  // 実行
  await writePluginLicenses({ metafile, root });
  // 検証
  const text = await readFile(
    join(root, "plugin", "THIRD_PARTY_LICENSES.txt"),
    "utf8",
  );
  for (const expected of [
    "pkg",
    "1.2.3",
    "PKG LICENSE TEXT",
    "AJV LICENSE TEXT",
  ]) {
    expect(text).toContain(expected);
  }
});

// 取り込まれたパッケージの本文が無ければ拒む（異常系）
test("test_write_plugin_licenses_when_embedded_license_missing", async () => {
  // 準備
  const { writePluginLicenses } = await loadBuildPlugin();
  const root = await createTempDir();
  const metafile = await writeBundledPackage(root);
  // 実行
  const error = await writePluginLicenses({ metafile, root }).catch(
    (e: unknown) => e,
  );
  // 検証
  expect(error).toBeInstanceOf(Error);
  expect(unchecked<Error>(error).message).toContain("ajv");
  expect(unchecked<Error>(error).message).toContain("scripts/licenses/ajv.txt");
});

// 生成物だけを削除する（正常系）
test("test_remove_plugin_outputs", async () => {
  // 準備
  const { removePluginOutputs } = await loadBuildPlugin();
  const root = await createTempDir();
  await writeFiles({
    root,
    files: {
      "plugin/scripts/pre-tool-use.js": "export {};\n",
      "plugin/.mcp.json": "{}\n",
    },
  });
  // 実行
  removePluginOutputs(root);
  // 検証
  expect(existsSync(join(root, "plugin", "scripts"))).toBe(false);
  expect(existsSync(join(root, "plugin", ".mcp.json"))).toBe(true);
});

// プラグインのソースが無ければ何も書き込まない（正常系）
test("test_build_plugin_when_source_missing", async () => {
  // 準備
  const { buildPlugin } = await loadBuildPlugin();
  const root = await createTempDir();
  // 実行
  const problems = await buildPlugin({
    version: "v0.0.0",
    root,
  });
  // 検証
  expect(problems).toEqual([]);
  expect(existsSync(join(root, "plugin", "scripts"))).toBe(false);
});

// 索引に問題があれば記載せずに問題を返却する（正常系）
test("test_build_plugin_when_guide_invalid", async () => {
  // 準備
  const { buildPlugin } = await loadBuildPlugin();
  const root = await createTempDir();
  await writeFiles({
    root,
    files: {
      "src/plugin/pre-tool-use.ts": "export {};\n",
      "plugin/guide-index.yaml": guideYaml([createEntry({ name: "a" })]),
    },
  });
  // 実行
  const problems = await buildPlugin({
    version: "v0.0.0",
    root,
  });
  // 検証
  expect(problems.some((line) => line.includes("guides[0].page"))).toBe(true);
  expect(existsSync(join(root, "plugin", "scripts"))).toBe(false);
});
