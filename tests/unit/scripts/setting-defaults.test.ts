import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { valueAt } from "../../value-at.ts";
import { useTempDirs, writeFiles } from "../helpers/cli.ts";

/** 既定値の読み込みを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDefaults = () => import("../../../scripts/setting-defaults.ts");

const createTempDir = useTempDirs();

/** リポジトリの直下 */
const REPOSITORY_ROOT = join(import.meta.dirname, "..", "..", "..");

/** `$ref` を持たないスキーマの参照の解決 */
const NO_REF = (ref: string): never => {
  throw new Error(`参照先がありません: ${ref}`);
};

/** 設定の設計書を作る */
const createConfig = ({ id, keys }: { id: string; keys: string[] }) =>
  [id, { id, settings: keys.map((key) => ({ key })) }] as const;

// キー自身の既定値を返却する（正常系）
test("test_schema_default_of", async () => {
  // 準備
  const { schemaDefaultOf } = await loadDefaults();
  const schema = {
    properties: {
      table: {
        default: { pin: "through" },
        properties: { pin: { default: "each" } },
      },
    },
  };
  // 実行
  const value = schemaDefaultOf({
    schema,
    resolveRef: NO_REF,
    key: "table.pin",
  });
  // 検証
  expect(value).toBe("each");
});

// キー自身に無ければ最も近い親の既定値から取り出す（正常系）
test("test_schema_default_of_when_parent", async () => {
  // 準備
  const { schemaDefaultOf } = await loadDefaults();
  const schema = {
    properties: {
      check: {
        default: { map: { mode: "warn" } },
        properties: {
          map: {
            default: { mode: "skip" },
            properties: { mode: { type: "string" } },
          },
        },
      },
      features: {
        default: { table: true },
        properties: { table: { type: "boolean" } },
      },
    },
  };
  // 実行
  const values = ["features.table", "check.map.mode"].map((key) =>
    schemaDefaultOf({ schema, resolveRef: NO_REF, key }),
  );
  // 検証
  expect(values).toEqual([true, "skip"]);
});

// `allOf` の参照先のキーの既定値を返却する（正常系）
test("test_schema_default_of_when_ref", async () => {
  // 準備
  const { schemaDefaultOf } = await loadDefaults();
  // 実行
  const value = schemaDefaultOf({
    schema: { allOf: [{ $ref: "base.json" }], properties: {} },
    resolveRef: (ref) =>
      ref === "base.json"
        ? { properties: { colorTheme: { default: "dev-swiss" } } }
        : NO_REF(ref),
    key: "colorTheme",
  });
  // 検証
  expect(value).toBe("dev-swiss");
});

// 既定値の無いキーと、スキーマに無いキーは値を返却しない（正常系）
test("test_schema_default_of_when_missing", async () => {
  // 準備
  const { schemaDefaultOf } = await loadDefaults();
  const schema = {
    properties: {
      index: { type: "string" },
      table: { default: {}, properties: { pin: { type: "string" } } },
    },
  };
  // 実行
  const values = ["index", "table.pin", "unknown.key"].map((key) =>
    schemaDefaultOf({ schema, resolveRef: NO_REF, key }),
  );
  // 検証
  expect(values).toEqual([undefined, undefined, undefined]);
});

// 文字列は記載のまま、ほかの値は JSON で行内のコードにする（正常系）
test("test_format_default", async () => {
  // 準備
  const { formatDefault } = await loadDefaults();
  // 実行
  const texts = ["top", "今の値", "", true, 0.8, null, [], {}, ["a", "b"]].map(
    formatDefault,
  );
  // 検証
  expect(texts).toEqual([
    "`top`",
    "`今の値`",
    '`""`',
    "`true`",
    "`0.8`",
    "`null`",
    "`[]`",
    "`{}`",
    '`["a","b"]`',
  ]);
});

// 設計書ごとの原本から読み込み、既定値の無いキーを含めない（正常系）
test("test_load_setting_defaults", async () => {
  // 準備
  const { loadSettingDefaults } = await loadDefaults();
  const root = await createTempDir();
  await writeFiles({
    root,
    files: {
      "schemas/mdmark.settings.schema.json": JSON.stringify({
        allOf: [{ $ref: "mdmark.config.schema.json" }],
        properties: {
          serve: { properties: { launcher: { default: "auto" } } },
        },
      }),
      "schemas/mdmark.config.schema.json": JSON.stringify({
        properties: { index: {}, colorTheme: { default: "dev-swiss" } },
      }),
      "vscode/package.json": JSON.stringify({
        contributes: {
          configuration: {
            properties: { "mdmark.configPath": { default: "" } },
          },
        },
      }),
      "mdmark-style/settings.sample.yaml":
        "global:\n  enabled: true\n  # glossary: a.yaml\n",
    },
  });
  // 実行
  const defaults = await loadSettingDefaults({
    root,
    documents: new Map([
      createConfig({
        id: "CFG-472-3",
        keys: ["index", "colorTheme", "serve.launcher"],
      }),
      createConfig({ id: "CFG-472-2", keys: ["mdmark.configPath", "theme"] }),
      createConfig({
        id: "CFG-472-4",
        keys: ["global.enabled", "global.glossary"],
      }),
      createConfig({ id: "CFG-472-1", keys: ["MDMARK_PORT"] }),
    ]),
  });
  // 検証
  expect(new Map(defaults)).toEqual(
    new Map([
      ["CFG-472-3#colorTheme", "`dev-swiss`"],
      ["CFG-472-3#serve.launcher", "`auto`"],
      ["CFG-472-2#mdmark.configPath", '`""`'],
      ["CFG-472-4#global.enabled", "`true`"],
    ]),
  );
});

// 設計書が無ければ原本を読み込まない（正常系）
test("test_load_setting_defaults_when_no_documents", async () => {
  // 準備
  const { loadSettingDefaults } = await loadDefaults();
  const root = await createTempDir();
  // 実行
  const defaults = await loadSettingDefaults({ root, documents: new Map() });
  // 検証
  expect(defaults.size).toBe(0);
});

// 原本のファイルが無ければ止める（異常系）
test("test_load_setting_defaults_when_source_missing", async () => {
  // 準備
  const { loadSettingDefaults } = await loadDefaults();
  const root = await createTempDir();
  // 実行・検証
  await expect(
    loadSettingDefaults({
      root,
      documents: new Map([
        createConfig({ id: "CFG-472-3", keys: ["colorTheme"] }),
      ]),
    }),
  ).rejects.toThrow("mdmark.settings.schema.json");
});

// JSON Schema の部品の文言とデータの印の既定値が、実装の定数と一致する（正常系）
test("test_schema_defaults_match_constants", async () => {
  // 準備
  const { DEFAULT_LABELS } = await import("../../../src/config.ts");
  const { DEFAULT_PACKET_STYLE } = await import("../../../src/map/packet.ts");
  const schema: unknown = JSON.parse(
    await readFile(
      join(REPOSITORY_ROOT, "schemas/mdmark.config.schema.json"),
      "utf8",
    ),
  );
  // 実行
  const defaultAt = (path: string[]): unknown =>
    valueAt({
      value: schema,
      path: [...path.flatMap((name) => ["properties", name]), "default"],
    });
  // 検証
  expect(defaultAt(["labels", "paramCopy"])).toBe(DEFAULT_LABELS.paramCopy);
  expect(defaultAt(["map", "packets"])).toEqual(DEFAULT_PACKET_STYLE);
  expect(defaultAt(["aliases"])).toEqual([]);
});
