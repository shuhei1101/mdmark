import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import {
  arrayOf,
  isBoolean,
  isRecord,
  isString,
  objectOf,
} from "../../../../src/shared/narrow.logic.ts";
import { checked } from "../../../checked.ts";

/** マーカーの設定の検証を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMarkSchema = () => import("../../../../src/render/mark-schema.ts");

/** マーカーの設定の ER 図のフォルダ */
const ER_DIR = join(import.meta.dirname, "../../../../docs/er");

/** 検証が参照する JSON Schema のキーワード */
const KNOWN_KEYWORDS = new Set([
  "$schema",
  "$id",
  "$defs",
  "$ref",
  "title",
  "description",
  "type",
  "enum",
  "const",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "anyOf",
  "minimum",
  "maximum",
  "minLength",
  "pattern",
  "examples",
]);

/** ER 図の列 */
type ErColumn = {
  name: string;
  type: string;
  not_null?: boolean;
  enum_values?: string;
};

/** ER 図の設計書の、テーブルごとの列を持つ構造か */
const isErDesign = objectOf({
  required: {
    tables: arrayOf(
      objectOf({
        required: {
          name: isString,
          columns: arrayOf(
            objectOf({
              required: { name: isString, type: isString },
              optional: { not_null: isBoolean, enum_values: isString },
            }),
          ),
        },
      }),
    ),
  },
});

/** JSON Schema の節 */
type SchemaNode = Record<string, unknown>;

/** `$ref` をスキーマの `$defs` で解く */
const resolveRef = ({
  node,
  root,
}: {
  node: SchemaNode;
  root: SchemaNode;
}): SchemaNode => {
  const ref = node["$ref"];
  if (typeof ref !== "string") {
    return node;
  }
  const name = ref.replace(/^.*#\/\$defs\//, "");
  const defs = root["$defs"];
  if (!isRecord(defs) || !isRecord(defs[name])) {
    throw new Error(`$ref を解けません: ${ref}`);
  }
  return resolveRef({ node: defs[name], root });
};

/** 節の候補（`anyOf` は各要素）を返却する */
const alternativesOf = ({
  node,
  root,
}: {
  node: SchemaNode;
  root: SchemaNode;
}): SchemaNode[] => {
  const resolved = resolveRef({ node, root });
  return Array.isArray(resolved["anyOf"])
    ? resolved["anyOf"]
        .filter(isRecord)
        .map((item) => resolveRef({ node: item, root }))
    : [resolved];
};

/** キーのパスの区切りの並び（`columns.{列名}.total[].calc` → `columns`・`{列名}`・`total`・`[]`・`calc`） */
const segmentsOf = (path: string): string[] =>
  path.match(/\{[^}]+\}|\[\]|[^.[\]{}]+/g) ?? [];

/** 候補の節から区切り 1 つ分だけ下の節と、名前のキーで辿ったときはそのキーを持つ節を返却する */
const childOf = ({
  candidate,
  segment,
}: {
  candidate: SchemaNode;
  segment: string;
}): { next: SchemaNode | undefined; owner?: SchemaNode } => {
  if (segment === "[]") {
    return {
      next: isRecord(candidate["items"]) ? candidate["items"] : undefined,
    };
  }
  if (segment.startsWith("{")) {
    if (isRecord(candidate["additionalProperties"])) {
      return { next: candidate["additionalProperties"] };
    }
    // 名前を列挙したオブジェクト（表の `features`）は最初の名前の節で照らす
    return {
      next: isRecord(candidate["properties"])
        ? Object.values(candidate["properties"]).find(isRecord)
        : undefined,
    };
  }
  const named = isRecord(candidate["properties"])
    ? candidate["properties"][segment]
    : undefined;
  return isRecord(named)
    ? { next: named, owner: candidate }
    : { next: undefined };
};

/** キーのパスの節と、その節を持つ親の節を辿る */
const nodeAt = ({
  schema,
  path,
}: {
  schema: SchemaNode;
  path: string;
}): { node: SchemaNode; parent: SchemaNode; key: string } | undefined => {
  let node: SchemaNode = schema;
  let parent: SchemaNode = schema;
  let key = "";
  for (const segment of segmentsOf(path)) {
    const step = alternativesOf({ node, root: schema })
      .map((candidate) => childOf({ candidate, segment }))
      .find((child) => child.next !== undefined);
    if (!step?.next) {
      return undefined;
    }
    parent = step.owner ?? parent;
    key = segment;
    node = step.next;
  }
  return { node, parent, key };
};

/** 節が持つ型の並び */
const typesOf = ({
  node,
  root,
}: {
  node: SchemaNode;
  root: SchemaNode;
}): string[] =>
  alternativesOf({ node, root })
    .map((item) => item["type"])
    .filter((type): type is string => typeof type === "string")
    .sort();

/** 節が持つ選べる値の並び */
const enumOf = ({
  node,
  root,
}: {
  node: SchemaNode;
  root: SchemaNode;
}): string[] =>
  alternativesOf({ node, root })
    .flatMap((item): unknown[] => {
      const values: unknown = item["enum"];
      return Array.isArray(values) ? values : [];
    })
    .map(String)
    .sort();

/** スキーマの中の、検証が参照しないキーワードを集める */
const unknownKeywordsOf = ({
  node,
  path = "",
}: {
  node: unknown;
  path?: string;
}): string[] => {
  if (Array.isArray(node)) {
    return node.flatMap((...[item, index]) =>
      unknownKeywordsOf({ node: item, path: `${path}[${String(index)}]` }),
    );
  }
  if (!isRecord(node)) {
    return [];
  }
  return Object.entries(node).flatMap(([key, value]) => {
    const isNameMap = key === "properties" || key === "$defs";
    const own = isNameMap || KNOWN_KEYWORDS.has(key) ? [] : [`${path}/${key}`];
    const children =
      isNameMap && isRecord(value)
        ? Object.entries(value).flatMap(([name, child]) =>
            unknownKeywordsOf({ node: child, path: `${path}/${key}/${name}` }),
          )
        : unknownKeywordsOf({ node: value, path: `${path}/${key}` });
    return [...own, ...children];
  });
};

// スキーマに合う設定はそのまま返却する（正常系）
test("test_validate_mark_options", async () => {
  // 準備
  const { validateMarkOptions } = await loadMarkSchema();
  const options = {
    kind: "data",
    columns: { 数量: { total: [{ calc: "sum" }] } },
    collapse: { open: false },
  };
  // 実行
  const result = validateMarkOptions({ name: "table", options });
  // 検証
  expect(result.options).toEqual(options);
  expect(result.problems).toEqual([]);
  expect(result.unknownKeys).toEqual([]);
});

// 型と選べる値の誤りを除いて問題にする（異常系）
test("test_validate_mark_options_when_invalid", async () => {
  // 準備
  const { validateMarkOptions } = await loadMarkSchema();
  // 実行
  const result = validateMarkOptions({
    name: "table",
    options: {
      kind: "unknown",
      columns: { 数量: { total: [{ calc: "max" }] } },
      collapse: "closed",
    },
  });
  // 検証
  expect(result.options).toEqual({ columns: { 数量: { total: [] } } });
  expect(result.problems.map((problem) => problem.path)).toEqual([
    "kind",
    "columns.数量.total[0].calc",
    "collapse",
  ]);
});

// 知らないキーを除いてパスを返却する（正常系）
test("test_validate_mark_options_when_unknown_key", async () => {
  // 準備
  const { validateMarkOptions } = await loadMarkSchema();
  // 実行
  const result = validateMarkOptions({
    name: "table",
    options: { kind: "data", features: { foo: {} }, size: 2 },
  });
  // 検証
  expect(result.options).toEqual({ kind: "data", features: {} });
  expect(result.unknownKeys).toEqual(["features.foo", "size"]);
  expect(result.problems).toEqual([]);
});

// 必須のキーが欠けたオブジェクトを除く（異常系）
test("test_validate_mark_options_when_required_missing", async () => {
  // 準備
  const { validateMarkOptions } = await loadMarkSchema();
  // 実行
  const table = validateMarkOptions({
    name: "table",
    options: { tree: { type: { column: "型" } } },
  });
  const glossary = validateMarkOptions({
    name: "glossary",
    options: { term: { column: "用語" } },
  });
  // 検証
  expect(table.options).toEqual({});
  expect(table.problems.map((problem) => problem.path)).toEqual(["tree.key"]);
  // 用語集の表の term・meaning は alias_row が無いときだけ必須で、スキーマでは必須にせず表の読み取りが確かめる（ER 図『用語集の表のマーカーの設定』）
  expect(glossary.problems).toEqual([]);
});

// 正規表現に合わない文字を除いて問題にし、合う文字はそのまま返却する（異常系）
test("test_validate_mark_options_when_pattern", async () => {
  // 準備
  const { validateMarkOptions } = await loadMarkSchema();
  // 実行
  const invalid = validateMarkOptions({
    name: "page",
    options: { media: { width: "150%" } },
  });
  const valid = validateMarkOptions({
    name: "page",
    options: { media: { width: "80%" } },
  });
  // 検証
  expect(invalid.options).toEqual({ media: {} });
  expect(invalid.problems.map((problem) => problem.path)).toEqual([
    "media.width",
  ]);
  expect(invalid.problems[0]?.message).toContain("80%");
  expect(valid.options).toEqual({ media: { width: "80%" } });
  expect(valid.problems).toEqual([]);
});

// スキーマの無い名前は確かめない（正常系）
test("test_validate_mark_options_when_no_schema", async () => {
  // 準備
  const { validateMarkOptions } = await loadMarkSchema();
  // 実行
  const result = validateMarkOptions({ name: "greet", options: { target: 1 } });
  // 検証
  expect(result.options).toEqual({ target: 1 });
  expect(result.problems).toEqual([]);
  expect(result.unknownKeys).toEqual([]);
});

/** ER 図の 1 列とスキーマの節の、型・選べる値・必須の食い違い */
const columnMismatches = ({
  name,
  schema,
  column,
}: {
  name: string;
  schema: SchemaNode;
  column: ErColumn;
}): string[] => {
  const found = nodeAt({ schema, path: column.name });
  if (!found) {
    return [`${name}: ${column.name} がスキーマにありません`];
  }
  const mismatches: string[] = [];
  const erTypes = column.type
    .split("/")
    .map((type) => type.trim())
    .sort();
  const types = typesOf({ node: found.node, root: schema });
  if (types.join(",") !== erTypes.join(",")) {
    mismatches.push(
      `${name}: ${column.name} の型 ${String(types)} と ER 図の ${String(erTypes)}`,
    );
  }
  const erEnum = [...(column.enum_values ?? "").matchAll(/`([^`]+)`/g)]
    .map((match) => match[1] ?? "")
    .sort();
  const values = enumOf({ node: found.node, root: schema });
  if (erEnum.length > 0 && values.join(",") !== erEnum.join(",")) {
    mismatches.push(
      `${name}: ${column.name} の選べる値 ${String(values)} と ER 図の ${String(erEnum)}`,
    );
  }
  const required = Array.isArray(found.parent["required"])
    ? found.parent["required"].includes(found.key)
    : false;
  const isNamedKey = !found.key.startsWith("{") && found.key !== "[]";
  if (isNamedKey && required !== Boolean(column.not_null)) {
    mismatches.push(
      `${name}: ${column.name} の必須 ${String(required)} と ER 図の ${String(Boolean(column.not_null))}`,
    );
  }
  return mismatches;
};

// 全てのマーカーのスキーマが ER 図と一致し、読まないキーワードを持たない（正常系）
test("test_mark_schemas_match_er", async () => {
  // 準備
  const { MARK_SCHEMAS } = await loadMarkSchema();
  const schemas: Record<string, SchemaNode> = MARK_SCHEMAS;
  const files = readdirSync(ER_DIR).filter((file) =>
    /^ER-477-\d+\.yaml$/.test(file),
  );
  // 実行
  const mismatches = files.flatMap((file) => {
    const er = checked({
      value: parse(readFileSync(join(ER_DIR, file), "utf8")),
      is: isErDesign,
    });
    return er.tables.flatMap((table) => {
      const name = table.name.replaceAll("_", "-");
      const schema = schemas[name];
      return schema
        ? table.columns.flatMap((column) =>
            columnMismatches({ name, schema, column }),
          )
        : [];
    });
  });
  const unknownKeywords = Object.entries(schemas).flatMap(([name, schema]) =>
    unknownKeywordsOf({ node: schema }).map((path) => `${name}${path}`),
  );
  // 検証
  expect(Object.keys(schemas).length).toBeGreaterThan(0);
  expect(mismatches).toEqual([]);
  expect(unknownKeywords).toEqual([]);
});

// 知らないキーと適用しない列の設定を注記にする（正常系）
test("test_mark_option_notes", async () => {
  // 準備
  const { markOptionNotes } = await loadMarkSchema();
  // 実行
  const notes = markOptionNotes({
    name: "table",
    source: "json",
    options: {
      features: { total: { enabled: false } },
      columns: { 数量: { total: [{ calc: "sum" }] } },
      rows: { colors: [{ column: "状態", color: "green" }] },
    },
    unknownKeys: ["size"],
    isExtension: false,
  });
  // 検証
  expect(notes.map((note) => note.kind)).toEqual([
    "unknown_mark_arg",
    "mark_option_unapplied",
    "mark_option_unapplied",
  ]);
  expect(notes[0]?.message).toContain("size");
  expect(notes[0]?.message).toContain("columns");
  expect(notes[1]?.message).toContain("columns.数量.total");
  expect(notes[2]?.message).toContain("rows.colors[0]");
});

// 今の書き方の引数を 1 つの legacy_mark にする（正常系）
test("test_mark_option_notes_when_legacy", async () => {
  // 準備
  const { markOptionNotes } = await loadMarkSchema();
  // 実行
  const tabs = markOptionNotes({
    name: "tabs",
    source: "legacy",
    options: { group: "os" },
    unknownKeys: [],
    isExtension: false,
  });
  const greet = markOptionNotes({
    name: "greet",
    source: "legacy",
    options: {},
    unknownKeys: [],
    isExtension: true,
  });
  // 検証
  expect(tabs.map((note) => note.kind)).toEqual(["legacy_mark"]);
  expect(tabs[0]?.message).toContain("mdmark upgrade");
  expect(tabs[0]?.message).toContain("描くときに引数を適用しません");
  expect(greet.map((note) => note.kind)).toEqual(["legacy_mark"]);
  expect(greet[0]?.message).toMatch(/描かない|描きません|描いていません/);
  expect(greet[0]?.message).toContain("移行の報告");
});

// 整数でない番号を持つ並べ替えの順の組を組ごと除き、正しい組はそのまま返却する（異常系）
test("test_validate_mark_options_when_sort_order", async () => {
  // 準備
  const { validateMarkOptions } = await loadMarkSchema();
  // 実行
  const result = validateMarkOptions({
    name: "table",
    options: {
      columns: {
        状態: { sort_order: { 未着手: 1, 完了: "4" } },
        担当: { sort_order: ["佐藤"] },
        優先度: { sort_order: { 高: 1, 低: 2 } },
      },
    },
  });
  // 検証
  expect(result.options).toEqual({
    columns: { 状態: {}, 担当: {}, 優先度: { sort_order: { 高: 1, 低: 2 } } },
  });
  expect(result.problems.map((problem) => problem.path)).toEqual([
    "columns.状態.sort_order.完了",
    "columns.担当.sort_order",
  ]);
});
