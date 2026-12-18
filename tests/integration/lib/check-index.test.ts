import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, inject, test } from "vitest";
import type { MdmarkIndexIssue } from "../../../src/index.ts";
import { unchecked } from "../../unchecked.ts";

type Built = {
  checkIndex: (input: {
    index: unknown;
    documents: Record<string, string>;
    indexFile?: string;
    changedPaths?: string[];
    frontmatter?: Record<string, unknown>;
  }) => MdmarkIndexIssue[];
};

/** ビルドした配布物を Node で読み込む */
const loadBuilt = async (): Promise<Built> => {
  const url = pathToFileURL(join(inject("builtRoot"), "dist", "index.js")).href;
  return unchecked(await import(url));
};

/** 用語集の表を 1 つ持つ本文。`rows` は `[用語, 意味]` の並びで、最初の行が 5 行目になる */
const glossaryDocument = (rows: Array<[string, string]>): string => {
  return [
    '<!-- glossary: {"term": {"column": "用語"}, "meaning": {"column": "意味"}} -->',
    "",
    "| 用語 | 意味 |",
    "| --- | --- |",
    ...rows.map(([term, meaning]) => `| ${term} | ${meaning} |`),
    "",
    "<!-- /glossary -->",
    "",
  ].join("\n");
};

// ずれの無い索引と文書で空の一覧を返却する（正常系）
test("test_normal", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 2,
    docs: [
      { id: "arch", path: "arch.md", title: "アーキテクチャ" },
      {
        id: "api",
        path: "api.md",
        title: "API",
        related: [
          {
            to: "arch",
            type: "requires",
            when: "API の前提の構成を確認するとき",
          },
        ],
      },
    ],
    terms: [
      { id: "ws", term: "ワークスペース", meaning: "記録を配置するフォルダ" },
    ],
  };
  const documents = { "arch.md": "# アーキテクチャ\n", "api.md": "# API\n" };
  // 実行
  const issues = checkIndex({ index, documents });
  // 検証
  expect(issues).toEqual([]);
});

// 正規化すると同じになる用語の単語・別名を用語の重複に、表記の違うやめた言い方を本文のずれにする（正常系）
test("test_normal_when_normalized_words", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 2,
    docs: [{ id: "guide", path: "guide.md", title: "手引き" }],
    terms: [
      { id: "mcp", term: "MCP", meaning: "Model Context Protocol" },
      {
        id: "mcp-kana",
        term: "エムシーピー",
        aliases: ["ｍｃｐ"],
        meaning: "MCP の読み込み",
      },
      {
        id: "ws",
        term: "ワークスペース",
        meaning: "記録を配置するフォルダ",
        avoid: ["workplace"],
      },
    ],
  };
  const documents = { "guide.md": "WorkPlace を開く。\n" };
  // 実行
  const issues = checkIndex({ index, documents, indexFile: "docs/index.yaml" });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([
    {
      file: "docs/index.yaml",
      where: "terms[1].aliases[0]",
      kind: "duplicate_term",
    },
    { file: "guide.md", where: "1 行目", kind: "avoided_term" },
  ]);
  expect(issues[0]?.message).toContain("ｍｃｐ");
  expect(issues[0]?.message).toContain("terms[0].term");
  expect(issues[1]?.message).toContain("workplace");
  expect(issues[1]?.message).toContain("ワークスペース");
});

// 消えた文書・索引に無い文書・切れた id・用語の重複を返却する（正常系）
test("test_normal_when_drift", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 2,
    docs: [
      {
        id: "api",
        path: "api.md",
        title: "API",
        related: [
          { to: "gone", type: "references", when: "使用方法を確認するとき" },
        ],
      },
      { id: "old", path: "old.md", title: "旧" },
      { id: "guide", path: "guide.md", title: "使用方法" },
    ],
    terms: [
      { id: "ws1", term: "ワークスペース", meaning: "一つ目" },
      { id: "ws2", term: "ワークスペース", meaning: "二つ目" },
    ],
  };
  const documents = {
    "api.md": glossaryDocument([
      ["ワークスペース", "索引と重なる"],
      ["マーカー", "HTML コメントで記載する指定"],
    ]),
    "guide.md": glossaryDocument([["マーカー", "api.md と重なる"]]),
    "new.md": "# 新しい文書\n",
  };
  // 実行
  const issues = checkIndex({
    index,
    documents,
    indexFile: "docs/index.yaml",
  });
  // 検証
  expect(issues).toContainEqual(
    expect.objectContaining({
      file: "docs/index.yaml",
      where: "docs[1].path",
      kind: "missing_doc",
    }),
  );
  expect(issues).toContainEqual(
    expect.objectContaining({ file: "new.md", where: "", kind: "orphan_doc" }),
  );
  const broken = issues.find((issue) => issue.kind === "broken_ref");
  expect(broken).toMatchObject({
    file: "docs/index.yaml",
    where: "docs[0].related[0].to",
  });
  expect(broken?.message).toContain("gone");
  expect(
    issues.filter((issue) => issue.kind === "duplicate_term"),
  ).toHaveLength(3);
  // 種類の並びは missing_doc → orphan_doc → broken_ref → duplicate_term
  const order = ["missing_doc", "orphan_doc", "broken_ref", "duplicate_term"];
  const ranks = issues.map((issue) => order.indexOf(issue.kind));
  expect(ranks).toEqual([...ranks].sort((...[a, b]) => a - b));
});

// 本文に出た用語のやめた言い方を、行とやめた言い方の組ごとに avoided_term で返却する（正常系）
test("test_normal_when_avoided_term", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 2,
    docs: [{ id: "guide", path: "guide.md", title: "手引き" }],
    terms: [
      {
        id: "ws",
        term: "ワークスペース",
        meaning: "話し合いの記録を配置するフォルダ",
        avoid: ["作業場"],
      },
    ],
  };
  // 1 行目が見出し、3 行目の段落に 2 回、5 行目が行内のコード、7・8 行目が 1 つの段落、10〜12 行目が表
  const guide = [
    "# 作業場の手引き",
    "",
    "作業場を開き、作業場に記録を配置する。",
    "",
    "`作業場`",
    "",
    "ワークスペースを閉じる前に",
    "作業場の記録を確認する。",
    "",
    "| 項目 | 内容 |",
    "| --- | --- |",
    "| 共有 | 作業場の共有 |",
    "",
  ].join("\n");
  // 実行
  const issues = checkIndex({ index, documents: { "guide.md": guide } });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([
    { file: "guide.md", where: "3 行目", kind: "avoided_term" },
    { file: "guide.md", where: "8 行目", kind: "avoided_term" },
    { file: "guide.md", where: "12 行目", kind: "avoided_term" },
  ]);
  for (const issue of issues) {
    expect(issue.message).toContain("作業場");
    expect(issue.message).toContain("ワークスペース");
  }
});

// 用語集の表のやめた言い方を、表を持たない文書の本文からも avoided_term で返却する（正常系）
test("test_normal_when_glossary_avoided_term", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 2,
    docs: [
      { id: "glossary", path: "glossary.md", title: "用語集" },
      { id: "guide", path: "guide.md", title: "手引き" },
    ],
  };
  // glossary.md は表の中に 作業場・ワーク場 を持つ。guide.md は 1 行目に 作業場、3 行目に ワーク場、5 行目に ワークスペース
  const glossary = [
    '<!-- glossary: {"term": {"column": "用語"}, "meaning": {"column": "意味"}, "avoid": {"column": "やめた言い方"}} -->',
    "",
    "| 用語 | 意味 | やめた言い方 |",
    "| --- | --- | --- |",
    "| ワークスペース | 作業の配置場所 | 作業場、ワーク場 |",
    "",
    "<!-- /glossary -->",
    "",
  ].join("\n");
  const guide = [
    "作業場を開く。",
    "",
    "ワーク場を閉じる。",
    "",
    "ワークスペースを使用する。",
    "",
  ].join("\n");
  // 実行
  const issues = checkIndex({
    index,
    documents: { "glossary.md": glossary, "guide.md": guide },
  });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([
    { file: "guide.md", where: "1 行目", kind: "avoided_term" },
    { file: "guide.md", where: "3 行目", kind: "avoided_term" },
  ]);
  expect(issues[0]?.message).toContain("作業場");
  expect(issues[0]?.message).toContain("ワークスペース");
  expect(issues[1]?.message).toContain("ワーク場");
  expect(issues[1]?.message).toContain("ワークスペース");
});

// 合わないところごとに schema のずれを返却し、例外を投げない（異常系）
test("test_normal_when_invalid_schema", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    docs: [
      { id: "a", path: "a.md", title: "A" },
      { id: "b", title: "B" },
    ],
  };
  const documents = { "a.md": "# A\n" };
  // 実行
  const issues = checkIndex({ index, documents });
  // 検証
  expect(issues).toContainEqual(
    expect.objectContaining({
      file: "index.yaml",
      where: "schema",
      kind: "schema",
    }),
  );
  expect(issues).toContainEqual(
    expect.objectContaining({
      file: "index.yaml",
      where: "docs[1].path",
      kind: "schema",
    }),
  );
  expect(issues.every((issue) => issue.kind === "schema")).toBe(true);
});

// `schema` が `1` で最上位にタグの語彙 `tags` を持つ索引で、`schema` のずれを返却する（正常系（v0.9.0 までの索引））
test("test_normal_when_old_schema", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 1,
    tags: [{ name: "topic:mcp", aliases: ["MCP"] }],
    docs: [{ id: "a", path: "a.md", title: "A", tags: ["MCP"] }],
  };
  const documents = { "a.md": "# A\n" };
  // 実行
  const issues = checkIndex({ index, documents });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([
    { file: "index.yaml", where: "schema", kind: "schema" },
    { file: "index.yaml", where: "tags", kind: "schema" },
  ]);
  expect(issues[0]?.message).toContain("mdmark upgrade");
});

// 片側だけの change_together・本文のリンクと重なる関連・文字列の関連を、関連の場所ごとに返却する（正常系（関連がずれる））
test("test_normal_when_related_drift", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 2,
    docs: [
      {
        id: "a",
        path: "a.md",
        title: "A",
        related: [
          {
            to: "b",
            type: "change_together",
            when: "索引の Schema を変えるとき",
          },
          { to: "c", type: "references", when: "使用方法を確認するとき" },
        ],
      },
      { id: "b", path: "b.md", title: "B" },
      { id: "c", path: "c.md", title: "C", related: ["a"] },
    ],
  };
  // `a.md` の本文が `c.md` へリンクする
  const documents = {
    "a.md": "# A\n\n[C](c.md)\n",
    "b.md": "# B\n",
    "c.md": "# C\n",
  };
  // 実行
  const issues = checkIndex({ index, documents });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([
    {
      file: "index.yaml",
      where: "docs[2].related[0]",
      kind: "untyped_related",
    },
    {
      file: "index.yaml",
      where: "docs[0].related[0]",
      kind: "one_sided_change_together",
    },
    {
      file: "index.yaml",
      where: "docs[0].related[1]",
      kind: "related_link_overlap",
    },
  ]);
  expect(issues[1]?.message).toContain("b");
  expect(issues[1]?.message).toContain("a");
  expect(issues[0]?.message).toContain("to");
  expect(issues[0]?.message).toContain("type");
  expect(issues[0]?.message).toContain("when");
});

// changedPaths で組の片方だけが変わったときだけ、変わっていない側の文書を指す missed_change_together を返却する（正常系（change_together の修正漏れ））
test("test_normal_when_change_together_missed", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const together = (to: string) => [
    { to, type: "change_together", when: "索引の Schema を変えるとき" },
  ];
  const index = {
    schema: 2,
    docs: [
      { id: "a", path: "a.md", title: "A", related: together("b") },
      { id: "b", path: "b.md", title: "B", related: together("a") },
      {
        id: "c",
        path: "c.md",
        title: "C",
        related: [{ to: "a", type: "references", when: "前提を確認するとき" }],
      },
    ],
  };
  const documents = { "a.md": "# A\n", "b.md": "# B\n", "c.md": "# C\n" };
  // 実行
  const unchecked = checkIndex({ index, documents });
  const missed = checkIndex({ index, documents, changedPaths: ["a.md"] });
  const bothChanged = checkIndex({
    index,
    documents,
    changedPaths: ["a.md", "b.md"],
  });
  // 検証
  expect(unchecked).toEqual([]);
  expect(missed).toHaveLength(1);
  expect(missed[0]).toMatchObject({
    file: "b.md",
    where: "",
    kind: "missed_change_together",
  });
  expect(missed[0]?.message).toContain("a.md");
  expect(bothChanged).toEqual([]);
});

// 索引に無いキーをフロントマターで補い、ずれを返却しない（正常系）
test("test_normal_when_frontmatter_metadata", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 2,
    docs: [
      { id: "arch", path: "arch.md" },
      { id: "api", path: "api.md", title: "API" },
    ],
  };
  const documents = {
    "arch.md": "---\ntitle: アーキテクチャ\ntags: [設計]\n---\n\n本文\n",
    "api.md": "---\ntitle: API\n---\n\n本文\n",
  };
  const frontmatter = {
    "arch.md": { title: "アーキテクチャ", tags: ["設計"] },
    "api.md": { title: "API" },
  };
  // 実行
  const issues = checkIndex({ index, documents, frontmatter });
  // 検証
  expect(issues).toEqual([]);
});

// フロントマターに title を持つ索引に無い文書を orphan_doc にしない（正常系）
test("test_normal_when_frontmatter_unindexed_document", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 2,
    docs: [{ id: "arch", path: "arch.md", title: "アーキテクチャ" }],
  };
  const documents = {
    "arch.md": "# アーキテクチャ\n",
    "note.md": "---\ntitle: メモ\n---\n\n本文\n",
    "draft.md": "下書き\n",
  };
  const frontmatter = { "note.md": { title: "メモ" } };
  // 実行
  const issues = checkIndex({ index, documents, frontmatter });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([{ file: "draft.md", where: "", kind: "orphan_doc" }]);
});

// 両方にあって値の違うキーを frontmatter_mismatch にする（正常系）
test("test_normal_when_frontmatter_mismatch", async () => {
  // 準備
  const { checkIndex } = await loadBuilt();
  const index = {
    schema: 2,
    docs: [
      { id: "guide", path: "guide.md", title: "使用方法", tags: ["手順"] },
      { id: "faq", path: "faq.md", title: "よくある質問" },
    ],
  };
  const documents = {
    "guide.md": "---\ntitle: 使い方\ntags: [手順]\n---\n\n本文\n",
    "faq.md": "---\ntitle: [\n---\n\n本文\n",
  };
  // `faq.md` のフロントマターは YAML として解析できず、値を持たない
  const frontmatter = { "guide.md": { title: "使い方", tags: ["手順"] } };
  // 実行
  const issues = checkIndex({ index, documents, frontmatter });
  // 検証
  expect(
    issues.map(({ file, where, kind }) => ({ file, where, kind })),
  ).toEqual([
    {
      file: "index.yaml",
      where: "docs[0].title",
      kind: "frontmatter_mismatch",
    },
  ]);
  expect(issues[0]?.message).toContain("使用方法");
  expect(issues[0]?.message).toContain("使い方");
});
