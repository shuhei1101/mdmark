import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { isRecord } from "../../../../src/shared/narrow.logic.ts";
import { checked } from "../../../checked.ts";
import { valueAt } from "../../../value-at.ts";

/** 索引の構造の検査を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadShape = () => import("../../../../src/knowledge/index-shape.ts");

/** 索引の JSON Schema の要素: キーの型と、必須のキーの並び */
type SchemaObject = {
  type?: string;
  additionalProperties?: boolean;
  required?: string[];
  properties?: Record<string, SchemaProperty>;
};

/** JSON Schema のキー 1 つ */
type SchemaProperty = {
  type?: string;
  maxItems?: number;
  items?: SchemaObject & {
    type?: string;
    anyOf?: Array<SchemaObject & { enum?: string[] }>;
  };
};

/** 索引の JSON Schema の最上位 */
type IndexSchema = SchemaObject & {
  properties: {
    docs: { items: SchemaObject };
    terms: { items: SchemaObject };
  };
};

/** 索引の JSON Schema の最上位の構造（文書と用語の行の Schema を持つ）か */
const isIndexSchema = (value: unknown): value is IndexSchema =>
  isRecord(valueAt({ value, path: ["properties", "docs", "items"] })) &&
  isRecord(valueAt({ value, path: ["properties", "terms", "items"] }));

/** JSON Schema のキー 1 つを、`INDEX_SHAPE` と同じ型の記載方法（`string[]` など）にする */
const shapeType = ({
  key,
  property,
}: {
  key: string;
  property: SchemaProperty;
}): string => {
  if (property.type === "array") {
    if (property.items?.anyOf !== undefined) {
      return key === "related" ? "doc_related" : "doc_tags";
    }
    return property.items?.type === "string" ? "string[]" : "array";
  }
  return property.type ?? "";
};

/** JSON Schema の要素を、`INDEX_SHAPE` の 1 要素と同じ構造（キーから型と必須か）にする */
const shapeOf = (
  schema: SchemaObject,
): Record<string, { type: string; required: boolean }> => {
  const required = new Set(schema.required ?? []);
  return Object.fromEntries(
    Object.entries(schema.properties ?? {}).map(([key, property]) => [
      key,
      { type: shapeType({ key, property }), required: required.has(key) },
    ]),
  );
};

// 合う索引はそのまま返却し、合わない場所が無い（正常系）
test("test_normalize_index", async () => {
  // 準備
  const { normalizeIndex } = await loadShape();
  const value = {
    schema: 2,
    docs: [
      {
        id: "arch",
        path: "設計/arch.md",
        title: "アーキテクチャ",
        description: "全体の構成と依存の向き",
        aliases: ["構成図"],
        tags: ["設計", { name: "topic:mcp", main: true }],
        related: ["api"],
      },
      { id: "api", path: "api.md", title: "API" },
    ],
    terms: [
      {
        id: "workspace",
        term: "ワークスペース",
        aliases: ["WS"],
        meaning: "話し合いの記録を配置するフォルダ",
      },
    ],
  };
  // 実行
  const { index, problems } = normalizeIndex(structuredClone(value));
  // 検証
  expect(problems).toEqual([]);
  expect(index).toEqual(value);
});

// 構造の合わない文書・用語を除き、場所を返却する（異常系）
test("test_normalize_index_when_invalid_item", async () => {
  // 準備
  const { normalizeIndex } = await loadShape();
  const value = {
    docs: [
      { id: "a", path: "a.md", title: "A" },
      { id: "b", title: "B" },
      { id: "a", path: "c.md", title: "C" },
    ],
    terms: [{ id: "t", term: "単語" }],
  };
  // 実行
  const { index, problems } = normalizeIndex(value);
  // 検証
  expect(problems.map((problem) => problem.where)).toEqual([
    "schema",
    "docs[1].path",
    "docs[2].id",
    "terms[0].meaning",
  ]);
  expect(index.docs.map((doc) => doc.id)).toEqual(["a"]);
  expect(index.terms ?? []).toEqual([]);
});

// 空の要素を持つ avoid の用語を除き、場所を返却する（異常系）
test("test_normalize_index_when_invalid_avoid", async () => {
  // 準備
  const { normalizeIndex } = await loadShape();
  const value = {
    schema: 2,
    docs: [],
    terms: [
      { id: "a", term: "単語 A", meaning: "意味 A", avoid: [""] },
      { id: "b", term: "単語 B", meaning: "意味 B", avoid: ["作業場"] },
    ],
  };
  // 実行
  const { index, problems } = normalizeIndex(value);
  // 検証
  expect(problems.map((problem) => problem.where)).toEqual(["terms[0].avoid"]);
  expect((index.terms ?? []).map((term) => term.id)).toEqual(["b"]);
});

// オブジェクトでない値でも例外を投げない（異常系）
test("test_normalize_index_when_not_object", async () => {
  // 準備
  const { normalizeIndex } = await loadShape();
  // 実行・検証
  for (const value of [null, "索引", []]) {
    const { index, problems } = normalizeIndex(value);
    expect(index.docs).toEqual([]);
    expect(index.terms ?? []).toEqual([]);
    expect(problems.map((problem) => problem.where)).toEqual([""]);
  }
});

/** 配列のキーの要素の候補（`anyOf`）のうち、指定した番目のオブジェクトが持つキーの並び */
const alternativeKeysOf = ({
  property,
  at,
}: {
  property: SchemaProperty | undefined;
  at: number;
}) => Object.keys(property?.items?.anyOf?.[at]?.properties ?? {});

// JSON Schema が INDEX_SHAPE と同じキー・型・必須を持つ（正常系）
test("test_normalize_index_matches_json_schema", async () => {
  // 準備
  const { INDEX_SHAPE } = await loadShape();
  const schema = checked({
    is: isIndexSchema,
    value: JSON.parse(
      readFileSync(
        new URL(
          "../../../../schemas/mdmark.index.schema.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  });
  // 実行
  const root = shapeOf(schema);
  const doc = shapeOf(schema.properties.docs.items);
  const term = shapeOf(schema.properties.terms.items);
  const docProperties = schema.properties.docs.items.properties ?? {};
  // 検証
  expect(root).toEqual(INDEX_SHAPE.root);
  expect(doc).toEqual(INDEX_SHAPE.doc);
  expect(term).toEqual(INDEX_SHAPE.term);
  for (const object of [
    schema,
    schema.properties.docs.items,
    schema.properties.terms.items,
  ]) {
    expect(object.additionalProperties).toBe(false);
  }
  // 文書のタグの要素は、文字列か `name` が必須で `main` を持つオブジェクト
  expect(docProperties["tags"]?.items).toMatchObject({
    anyOf: [
      { type: "string" },
      { type: "object", required: ["name"], additionalProperties: false },
    ],
  });
  expect(alternativeKeysOf({ property: docProperties["tags"], at: 1 })).toEqual(
    ["name", "main"],
  );
  // 文書の関連の要素は、文字列か `to`・`type`・`when` が必須で `paths` を持つオブジェクトで、件数の上限を配置しない
  expect(docProperties["related"]?.items).toMatchObject({
    anyOf: [
      { type: "string" },
      {
        type: "object",
        required: ["to", "type", "when"],
        additionalProperties: false,
        properties: {
          type: {
            enum: [
              "requires",
              "references",
              "replaces",
              "part_of",
              "change_together",
            ],
          },
        },
      },
    ],
  });
  expect(
    alternativeKeysOf({ property: docProperties["related"], at: 1 }),
  ).toEqual(["to", "type", "when", "paths"]);
  expect(docProperties["related"]?.maxItems).toBeUndefined();
});

// 文字列・オブジェクトの文書のタグをそのまま返却する（正常系）
test("test_normalize_index_when_doc_tags", async () => {
  // 準備
  const { normalizeIndex } = await loadShape();
  const docTags = ["設計", { name: "topic:mcp", main: true }];
  const value = {
    schema: 2,
    docs: [{ id: "a", path: "a.md", title: "A", tags: docTags }],
  };
  // 実行
  const { index, problems } = normalizeIndex(structuredClone(value));
  // 検証
  expect(problems).toEqual([]);
  expect(index.docs[0]?.tags).toEqual(docTags);
});

// 構造の合わない文書のタグを持つ文書を、場所を返却して除く（異常系）
test("test_normalize_index_when_invalid_doc_tags", async () => {
  // 準備
  const { normalizeIndex } = await loadShape();
  const value = {
    schema: 2,
    docs: [{ id: "a", path: "a.md", title: "A", tags: [{ main: true }] }],
  };
  // 実行
  const { index, problems } = normalizeIndex(value);
  // 検証
  expect(problems.map((problem) => problem.where)).toEqual([
    "docs[0].tags[0].name",
  ]);
  expect(index.docs).toEqual([]);
});

// v0.9.0 までの `schema: 1` と最上位の `tags` を合わない場所にし、文書・用語は使用する（異常系）
test("test_normalize_index_when_old_schema", async () => {
  // 準備
  const { normalizeIndex } = await loadShape();
  const doc = { id: "a", path: "a.md", title: "A", tags: ["MCP"] };
  const value = {
    schema: 1,
    docs: [doc],
    tags: [{ name: "topic:mcp" }],
  };
  // 実行
  const { index, problems } = normalizeIndex(structuredClone(value));
  // 検証
  expect(problems.map((problem) => problem.where)).toEqual(["schema", "tags"]);
  expect(problems[0]?.message).toContain("mdmark upgrade");
  expect(index.docs).toEqual([doc]);
  expect("tags" in index).toBe(false);
});

// 文字列とオブジェクトの関連をそのまま返却する（正常系）
test("test_normalize_index_when_related", async () => {
  // 準備
  const { normalizeIndex } = await loadShape();
  const manyRelated = Array.from({ length: 9 }, (...[, i]) => ({
    to: `doc${String(i)}`,
    type: "references",
    when: "使用方法を確認するとき",
  }));
  const value = {
    schema: 2,
    docs: [
      {
        id: "a",
        path: "a.md",
        title: "A",
        related: [
          "b",
          {
            to: "b",
            type: "change_together",
            when: "公開関数を変えるとき",
            paths: ["src/**"],
          },
        ],
      },
      { id: "b", path: "b.md", title: "B", related: manyRelated },
    ],
  };
  // 実行
  const { index, problems } = normalizeIndex(structuredClone(value));
  // 検証
  expect(problems).toEqual([]);
  expect(index.docs).toEqual(value.docs);
});

// 構造の合わない関連を持つ文書を、場所を返却して除く（異常系）
test("test_normalize_index_when_invalid_related", async () => {
  // 準備
  const { normalizeIndex } = await loadShape();
  const value = {
    schema: 2,
    docs: [
      {
        id: "a",
        path: "a.md",
        title: "A",
        related: [{ to: "b", type: "requires" }],
      },
      {
        id: "b",
        path: "b.md",
        title: "B",
        related: [{ to: "a", type: "depends_on", when: "前提を確認するとき" }],
      },
      {
        id: "c",
        path: "c.md",
        title: "C",
        related: [
          { to: "a", type: "requires", when: "前提を確認するとき", note: "x" },
        ],
      },
      {
        id: "d",
        path: "d.md",
        title: "D",
        related: [{ to: "a", type: "requires", when: "" }],
      },
    ],
  };
  // 実行
  const { index, problems } = normalizeIndex(value);
  // 検証
  expect(problems.map((problem) => problem.where)).toEqual([
    "docs[0].related[0].when",
    "docs[1].related[0].type",
    "docs[2].related[0].note",
    "docs[3].related[0].when",
  ]);
  const typeProblem = problems.find(
    (problem) => problem.where === "docs[1].related[0].type",
  );
  for (const type of [
    "requires",
    "references",
    "replaces",
    "part_of",
    "change_together",
  ]) {
    expect(typeProblem?.message).toContain(type);
  }
  expect(index.docs).toEqual([]);
});

// 文字列の要素を `type` と `when` が null のオブジェクトにする（正常系）
test("test_read_related", async () => {
  // 準備
  const { readRelated } = await loadShape();
  // 実行
  const related = readRelated("arch");
  // 検証
  expect(related).toEqual({ to: "arch", type: null, when: null });
  expect("paths" in related).toBe(false);
});

// オブジェクトの要素をそのままのキーで返却する（正常系）
test("test_read_related_when_object", async () => {
  // 準備
  const { readRelated } = await loadShape();
  const item = {
    to: "arch",
    type: "requires" as const,
    when: "前提を確認するとき",
    paths: ["src/**"],
  };
  // 実行
  const related = readRelated(item);
  // 検証
  expect(related).toEqual(item);
});
