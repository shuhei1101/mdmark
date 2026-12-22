import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import {
  arrayOf,
  isString,
  objectOf,
} from "../../../src/shared/narrow.logic.ts";
import { checked } from "../../checked.ts";
import { recordAt, textAt, valueAt } from "../../value-at.ts";

/** 記法・機能の定義を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDefinitions = () => import("../../../src/syntax-definitions.ts");

/** リポジトリの直下 */
const ROOT = join(import.meta.dirname, "../../..");

/** リポジトリの直下からのパスのファイルを文字列で読み込む */
const readRepoFile = (path: string) => readFile(join(ROOT, path), "utf8");

/** 設計書の YAML を読み込む */
const readYaml = async (path: string): Promise<Record<string, unknown>> =>
  recordAt({ value: parse(await readRepoFile(path)), path: [] });

/** 設計書の行 */
type DesignRow = { key: string; default?: unknown; description?: unknown };

/** 設計書の行の並びか */
const isDesignRows = (value: unknown): value is DesignRow[] =>
  arrayOf(objectOf({ required: { key: isString } }))(value);

/** 設計書の `省くと` の後ろの固定の値。固定の値でなければ `undefined` */
const omittedValue = (description: string): unknown => {
  const rest = description.split("省くと")[1]?.trimStart();
  if (rest === undefined) {
    return undefined;
  }
  const quoted = rest.match(/^`([^`]+)`/);
  const literal = quoted?.[1] ?? rest.match(/^(\d+)/)?.[1];
  if (literal === undefined) {
    return undefined;
  }
  try {
    return JSON.parse(literal);
  } catch {
    return literal;
  }
};

/** ガイド『記法』の見出し `## {title}` の節の「機能の名前は `…`」の機能。無ければ `undefined` */
const guideSectionFeature = ({
  lines,
  title,
}: {
  lines: string[];
  title: string;
}): string | undefined => {
  for (let i = lines.indexOf(`## ${title}`) + 1; i < lines.length; i++) {
    if (lines[i]?.startsWith("## ")) {
      return undefined;
    }
    const match = lines[i]?.match(/^機能の名前は `([^`]+)`/);
    if (match) {
      return match[1];
    }
  }
  return undefined;
};

/** ガイド『記法』の一覧の表の記載方法にあるマーカーの名前から、その行の節の機能を参照する表 */
const guideMarkFeatures = (lines: string[]): Record<string, string> => {
  const features: Record<string, string> = {};
  const start = lines.indexOf("## 一覧");
  const end = lines.findIndex(
    (...[line, index]) => index > start && line.startsWith("<!-- /table"),
  );
  for (const line of lines.slice(start, end)) {
    const row = line.match(/^\| \[([^\]]+)\]\(#[^)]+\) \| (.*?) \| /);
    const feature = row
      ? guideSectionFeature({ lines, title: row[1] ?? "" })
      : undefined;
    for (const mark of (row?.[2] ?? "").matchAll(/<!-- ([a-z][a-z0-9-]*)/g)) {
      if (mark[1] !== undefined && feature !== undefined) {
        features[mark[1]] ??= feature;
      }
    }
  }
  return features;
};

/** マーカーの設定のデータ設計の、最上位のキーのうち `省くと` の後ろに固定の値を持つキーから、その値を参照する表 */
const fixedOmittedValues = (fields: DesignRow[]): Record<string, unknown> =>
  Object.fromEntries(
    fields.flatMap((field) => {
      const value = omittedValue(String(field.description));
      return value === undefined || field.key.includes(".")
        ? []
        : [[field.key, value]];
    }),
  );

// 機能の既定が設定の設計書と一致する（正常系）
test("test_feature_defaults_match_config_design", async () => {
  // 準備
  const { featureDefaults } = await loadDefinitions();
  const design = await readYaml("docs/config/CFG-472-3.yaml");
  const rows = checked({ value: design["settings"], is: isDesignRows }).filter(
    (row) => /^features\.[^.]+$/.test(row.key),
  );
  const expected = Object.fromEntries(
    rows.map((row) => [
      row.key.slice("features.".length),
      String(row.default) === "true",
    ]),
  );
  // 実行
  const defaults = featureDefaults();
  // 検証
  expect(defaults).toEqual(expected);
});

// 機能の既定がコミットした設定の JSON Schema と一致する（正常系）
test("test_feature_defaults_match_config_schema", async () => {
  // 準備
  const { featureDefaults, FEATURE_DEFINITIONS } = await loadDefinitions();
  const schema: unknown = JSON.parse(
    await readRepoFile("schemas/mdmark.config.schema.json"),
  );
  const features: unknown = valueAt({
    value: schema,
    path: ["properties", "features"],
  });
  // 実行
  const defaults = featureDefaults();
  // 検証
  expect(
    Object.keys(recordAt({ value: features, path: ["properties"] })),
  ).toEqual(Object.keys(defaults));
  expect(valueAt({ value: features, path: ["default"] })).toEqual(defaults);
  for (const [name, definition] of Object.entries(FEATURE_DEFINITIONS)) {
    expect(
      valueAt({ value: features, path: ["properties", name, "description"] }),
    ).toBe(definition.description);
  }
});

// 機能の既定がガイド『設定』の機能の一覧と一致する（正常系）
test("test_feature_defaults_match_guide", async () => {
  // 準備
  const { featureDefaults } = await loadDefinitions();
  const guide = await readRepoFile("docs/guide/設定.mark.md");
  const expected: Record<string, boolean> = {};
  for (const line of guide.split("\n")) {
    const match = line.match(
      /^\| (?:\[[^\]]+\]\(#[^)]+\) \| `features\.([a-z-]+)`|features\.([a-z-]+)) \|/,
    );
    const name = match?.[1] ?? match?.[2];
    if (name !== undefined) {
      expected[name] = !line.includes("既定はオフ");
    }
  }
  // 実行
  const defaults = featureDefaults();
  // 検証
  expect(defaults).toEqual(expected);
});

// マーカーの機能が全て機能の定義にある（正常系）
test("test_syntax_mark_features_known", async () => {
  // 準備
  const { syntaxMarkFeatures, FEATURE_DEFINITIONS } = await loadDefinitions();
  // 実行
  const features = syntaxMarkFeatures();
  // 検証
  for (const feature of Object.values(features)) {
    expect(Object.keys(FEATURE_DEFINITIONS)).toContain(feature);
  }
});

// 引数のスキーマを持つマーカーが MARK_SCHEMAS と一致する（正常系）
test("test_syntax_mark_features_match_schemas", async () => {
  // 準備
  const { MARK_DEFINITIONS } = await loadDefinitions();
  const { MARK_SCHEMAS } = await import("../../../src/render/mark-schema.ts");
  // 実行
  const names = Object.entries(MARK_DEFINITIONS)
    .filter(([, definition]) => "schema" in definition)
    .map(([name]) => name);
  // 検証
  expect(new Set(names)).toEqual(new Set(Object.keys(MARK_SCHEMAS)));
});

// mdmark-style の処理の表のマーカーが定義にある（正常系）
test("test_syntax_mark_features_match_style_handlers", async () => {
  // 準備
  const { MARK_DEFINITIONS } = await loadDefinitions();
  const { STACK_MARKERS } = await import("../../../src/mdmark-style/blocks.ts");
  const source = await readRepoFile("src/mdmark-style/blocks.ts");
  const start = source.indexOf("const MARKER_HANDLERS");
  const body = source.slice(start, source.indexOf("\n]);", start));
  const handlerNames = [
    ...body.matchAll(/^ {2}\[\n {4}"([^"]+)",$/gm),
    ...body.matchAll(/^ {2}\["([^"]+)",/gm),
  ].map((match) => (match[1] ?? "").replace(/^\//, ""));
  // 実行
  const names = new Set([...handlerNames, ...STACK_MARKERS]);
  // 検証
  expect(handlerNames.length).toBeGreaterThan(0);
  for (const name of names) {
    expect(Object.keys(MARK_DEFINITIONS)).toContain(name);
  }
});

// マーカーの機能がガイド『記法』のマーカーの一覧と一致する（正常系）
test("test_syntax_mark_features_match_guide", async () => {
  // 準備
  const { syntaxMarkFeatures } = await loadDefinitions();
  const { RETIRED_DIAGRAM_DIRECTIVES } = await import(
    "../../../src/diagram/definition.ts"
  );
  const lines = (await readRepoFile("docs/guide/書き方/記法.mark.md")).split(
    "\n",
  );
  const expected = guideMarkFeatures(lines);
  // 実行
  const features = syntaxMarkFeatures();
  // 検証
  const listed = Object.fromEntries(
    Object.entries(features).filter(
      ([name]) =>
        !RETIRED_DIAGRAM_DIRECTIVES.some((directive) => directive === name),
    ),
  );
  expect(listed).toEqual(expected);
});

// 今の書き方の例が引数のスキーマに合う（正常系）
test("test_legacy_examples_valid", async () => {
  // 準備
  const { legacyExamples } = await loadDefinitions();
  const { validateMarkOptions } = await import(
    "../../../src/render/mark-schema.ts"
  );
  // 実行
  const examples = legacyExamples();
  // 検証
  expect(Object.keys(examples).length).toBeGreaterThan(0);
  for (const [name, example] of Object.entries(examples)) {
    const json = example.match(/^<!-- [a-z][a-z0-9-]*: (\{.*\}) -->$/)?.[1];
    expect(json, name).toBeDefined();
    const result = validateMarkOptions({
      name,
      options: recordAt({ value: JSON.parse(json ?? "{}"), path: [] }),
    });
    expect(result.problems, name).toEqual([]);
    expect(result.unknownKeys, name).toEqual([]);
  }
});

// 図の部品を除く記法のマーカーと features・page を予約する（正常系）
test("test_reserved_directives", async () => {
  // 準備
  const { reservedDirectives } = await loadDefinitions();
  // 実行
  const reserved = reservedDirectives();
  // 検証
  for (const name of ["features", "page", "table", "tree", "view", "map"]) {
    expect(reserved.has(name), name).toBe(true);
  }
  for (const name of ["flow", "sequence", "chart", "param", "er"]) {
    expect(reserved.has(name), name).toBe(false);
  }
});

// 既定のキーが引数のスキーマにある（正常系）
test("test_mark_defaults_keys_in_schema", async () => {
  // 準備
  const { MARK_DEFINITIONS, markDefaults } = await loadDefinitions();
  // 実行・検証
  for (const [name, definition] of Object.entries(MARK_DEFINITIONS)) {
    if (!("schema" in definition)) {
      continue;
    }
    const properties = Object.keys(
      (definition.schema satisfies { properties?: object }).properties,
    );
    for (const key of Object.keys(
      markDefaults(
        checked({
          value: name,
          is: (value: unknown): value is keyof typeof MARK_DEFINITIONS =>
            isString(value) && Object.hasOwn(MARK_DEFINITIONS, value),
        }),
      ),
    )) {
      expect(properties, `${name}.${key}`).toContain(key);
    }
  }
});

// 既定がマーカーの設定のデータ設計と一致する（正常系）
test("test_mark_defaults_match_data_design", async () => {
  // 準備
  const { MARK_DEFINITIONS, markDefaults } = await loadDefinitions();
  const confirmed: string[] = [];
  // 実行・検証
  for (let number = 13; number <= 32; number++) {
    const data = await readYaml(`docs/data/DATA-472-${String(number)}.yaml`);
    if (!String(data["lead"]).includes("マーカー 1 つの設定")) {
      continue;
    }
    const table = textAt({ value: data, path: ["refs", 0] }).match(
      /#tables\[([^\]]+)\]/,
    )?.[1];
    const name = (table ?? "").replaceAll("_", "-");
    expect(Object.keys(MARK_DEFINITIONS), name).toContain(name);
    const defaults = markDefaults(
      checked({
        value: name,
        is: (value: unknown): value is keyof typeof MARK_DEFINITIONS =>
          isString(value) && Object.hasOwn(MARK_DEFINITIONS, value),
      }),
    );
    const fixed = fixedOmittedValues(
      checked({ value: data["fields"], is: isDesignRows }),
    );
    for (const [key, value] of Object.entries(fixed)) {
      expect(defaults[key], `${name}.${key}`).toEqual(value);
    }
    confirmed.push(name);
  }
  expect(confirmed.length).toBeGreaterThan(0);
});

// 図の部品のマーカーだけを上書きできる（正常系）
test("test_overridable_marks", async () => {
  // 準備
  const { overridableMarks } = await loadDefinitions();
  // 実行
  const marks = overridableMarks();
  // 検証
  expect(marks).toEqual(new Set(["flow", "sequence", "chart", "param", "er"]));
});

// 上書きできる名前と予約した名前が重ならない（正常系）
test("test_overridable_marks_disjoint_reserved", async () => {
  // 準備
  const { overridableMarks, reservedDirectives, MARK_DEFINITIONS } =
    await loadDefinitions();
  // 実行
  const overridable = overridableMarks();
  const reserved = reservedDirectives();
  // 検証
  expect([...overridable].filter((name) => reserved.has(name))).toEqual([]);
  expect(new Set([...overridable, ...reserved])).toEqual(
    new Set(Object.keys(MARK_DEFINITIONS)),
  );
});
