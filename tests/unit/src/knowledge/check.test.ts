import { expect, test } from "vitest";
import { DEFAULT_FEATURES } from "../../../../src/config.ts";
import type { MdmarkIndex } from "../../../../src/knowledge/index-shape.ts";
import { parseDocument } from "../../../../src/knowledge/references.ts";
import {
  AVOID_GLOSSARY_DOCUMENT,
  AVOID_GLOSSARY_GUIDE,
  AVOIDED_GUIDE,
  AVOIDED_TERMS,
  glossaryDocument,
} from "../../helpers/index-fixtures.ts";

/** 索引の点検を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadCheck = () => import("../../../../src/knowledge/check.ts");

/** 文書の本文を、点検が読み込むトークンにする */
const tokensOf = (body: string) =>
  parseDocument({ body, docId: "guide", defaults: { ...DEFAULT_FEATURES } })
    .tokens;

// ずれの無い索引で空を返却する（正常系）
test("test_check_index", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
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

// 消えた文書・索引に無い文書・切れた id・用語の重複 3 種を返却する（正常系）
test("test_check_index_when_drift", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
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
  // 用語集の表の最初の行は 5 行目になる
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
  expect(issues.map((issue) => issue.kind)).toEqual([
    "missing_doc",
    "orphan_doc",
    "broken_ref",
    "duplicate_term",
    "duplicate_term",
    "duplicate_term",
  ]);
  expect(issues[0]).toMatchObject({
    file: "docs/index.yaml",
    where: "docs[1].path",
  });
  expect(issues[1]).toMatchObject({ file: "new.md", where: "" });
  expect(issues[2]).toMatchObject({
    file: "docs/index.yaml",
    where: "docs[0].related[0].to",
  });
  expect(issues[2]?.message).toContain("gone");
  // 用語の重複は、重なった組の後ろの側を指し、message にもう片方の場所を記載する
  expect(issues[3]).toMatchObject({
    file: "docs/index.yaml",
    where: "terms[1].term",
  });
  expect(issues[3]?.message).toContain("terms[0]");
  expect(issues[4]).toMatchObject({ file: "api.md", where: "5 行目" });
  expect(issues[4]?.message).toContain("docs/index.yaml");
  expect(issues[5]).toMatchObject({ file: "guide.md", where: "5 行目" });
  expect(issues[5]?.message).toContain("api.md");
});

// Schema に合わない索引で例外を投げず schema のずれを返却する（異常系）
test("test_check_index_when_invalid_schema", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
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
  // docs[0] の文書について、ほかの種類のずれが無い
  expect(issues.every((issue) => issue.kind === "schema")).toBe(true);
});

// 本文に出たやめた言い方を、行とやめた言い方の組ごとに avoided_term で返却する（正常系）
test("test_check_index_when_avoided_term", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
  const index = {
    schema: 2,
    docs: [{ id: "guide", path: "guide.md", title: "手引き" }],
    terms: AVOIDED_TERMS,
  };
  const documents = { "guide.md": AVOIDED_GUIDE };
  // 実行
  const issues = checkIndex({ index, documents });
  // 検証
  // 見出し（1 行目）と行内のコード（5 行目）、同じ行に 2 回出た 3 行目の 2 回目は件数に入らない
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

// 正規化すると同じになる用語の単語と、表記の違うやめた言い方を返却する（正常系）
test("test_check_index_when_normalized_words", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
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
  // 重なりは後の側に記載した表記と先の側の場所を、やめた言い方は索引に記載した表記と代わりの用語を記載する
  expect(issues[0]?.message).toContain("ｍｃｐ");
  expect(issues[0]?.message).toContain("terms[0].term");
  expect(issues[1]?.message).toContain("workplace");
  expect(issues[1]?.message).toContain("ワークスペース");
});

// 段落・段落の 2 行目・表のセルのやめた言い方をその行で返却する（正常系）
test("test_find_avoided_terms", async () => {
  // 準備
  const { findAvoidedTerms } = await loadCheck();
  const tokens = tokensOf(AVOIDED_GUIDE);
  // 実行
  const issues = findAvoidedTerms({
    file: "guide.md",
    tokens,
    terms: AVOIDED_TERMS,
  });
  // 検証
  expect(issues.map((issue) => issue.where)).toEqual([
    "3 行目",
    "8 行目",
    "12 行目",
  ]);
  for (const issue of issues) {
    expect(issue.file).toBe("guide.md");
    expect(issue.kind).toBe("avoided_term");
    expect(issue.message).toContain("作業場");
    expect(issue.message).toContain("ワークスペース");
  }
});

// 表記の違うやめた言い方を取得し、表記の違う用語の別名は取得しない（正常系）
test("test_find_avoided_terms_when_notation_differs", async () => {
  // 準備
  const { findAvoidedTerms } = await loadCheck();
  const terms = [
    {
      id: "ws",
      term: "ワークスペース",
      aliases: ["WS"],
      meaning: "記録を配置するフォルダ",
      avoid: ["workplace"],
    },
  ];
  // 1 行目の `ｗｓ` は用語の別名に該当し、3 行目の `WorkPlace` がやめた言い方に該当する
  const body = ["ｗｓ を開く。", "", "WorkPlace を開く。", ""].join("\n");
  // 実行
  const issues = findAvoidedTerms({
    file: "guide.md",
    tokens: tokensOf(body),
    terms,
  });
  // 検証
  expect(issues.map((issue) => issue.where)).toEqual(["3 行目"]);
  expect(issues[0]?.message).toContain("workplace");
  expect(issues[0]?.message).toContain("ワークスペース");
});

// 見出し・リンクの中・行内のコード・コードブロック・用語集の表の中のやめた言い方を返却しない（正常系）
test("test_find_avoided_terms_ignores_code_links_and_headings", async () => {
  // 準備
  const { findAvoidedTerms } = await loadCheck();
  const body = [
    "# 作業場の手引き",
    "",
    "[作業場の一覧](./list.md)",
    "",
    "`作業場`",
    "",
    "```text",
    "作業場を開く",
    "```",
    "",
    '<!-- glossary: {"term": {"column": "用語"}, "meaning": {"column": "意味"}} -->',
    "",
    "| 用語 | 意味 |",
    "| --- | --- |",
    "| 作業場 | 記録を配置する場所 |",
    "",
    "<!-- /glossary -->",
    "",
  ].join("\n");
  // 実行
  const issues = findAvoidedTerms({
    file: "guide.md",
    tokens: tokensOf(body),
    terms: AVOIDED_TERMS,
  });
  // 検証
  expect(issues).toEqual([]);
});

// やめた言い方が用語の単語の一部として出たところを数えず、同じ行に 2 回出たやめた言い方を 1 件にまとめる（正常系）
test("test_find_avoided_terms_prefers_term_words", async () => {
  // 準備
  const { findAvoidedTerms } = await loadCheck();
  const terms = [
    { id: "ws", term: "ワークスペース", meaning: "記録を配置するフォルダ" },
    { id: "job", term: "仕事", meaning: "取り組むこと", avoid: ["ワーク"] },
  ];
  // 1 行目の ワークスペース は用語の単語に該当し、3 行目の ワーク が 2 回だけやめた言い方に該当する
  const body = ["ワークスペースを開く。", "", "ワークとワーク。", ""].join(
    "\n",
  );
  // 実行
  const issues = findAvoidedTerms({
    file: "guide.md",
    tokens: tokensOf(body),
    terms,
  });
  // 検証
  expect(issues.map((issue) => issue.where)).toEqual(["3 行目"]);
});

// 同じやめた言い方を持つ用語が 2 つあるとき、先の用語を代わりに使用する用語にする（正常系）
test("test_find_avoided_terms_prefers_first_term", async () => {
  // 準備
  const { findAvoidedTerms } = await loadCheck();
  const terms = [
    { term: "ワークスペース", avoid: ["作業場"] },
    { term: "作業スペース", avoid: ["作業場"] },
  ];
  // 実行
  const issues = findAvoidedTerms({
    file: "guide.md",
    tokens: tokensOf("作業場を開く。\n"),
    terms,
  });
  // 検証
  expect(issues).toHaveLength(1);
  expect(issues[0]?.message).toContain("ワークスペース");
  expect(issues[0]?.message).not.toContain("作業スペース");
});

// 用語集の表のやめた言い方を、表を持たない文書の本文から avoided_term で返却する（正常系）
test("test_check_index_when_glossary_avoided_term", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
  const index = {
    schema: 2,
    docs: [
      { id: "glossary", path: "glossary.md", title: "用語集" },
      { id: "guide", path: "guide.md", title: "手引き" },
    ],
  };
  const documents = {
    "glossary.md": AVOID_GLOSSARY_DOCUMENT,
    "guide.md": AVOID_GLOSSARY_GUIDE,
  };
  // 実行
  const issues = checkIndex({ index, documents });
  // 検証
  // glossary.md の表の中の 作業場・ワーク場 と、guide.md の 5 行目の ワークスペース はずれにならない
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

// v0.9.0 までの索引で `schema` のずれを 2 件返す（異常系）
test("test_check_index_when_old_schema", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
  const index = {
    schema: 1,
    docs: [{ id: "a", path: "a.md", title: "A", tags: ["MCP"] }],
    tags: [{ name: "topic:mcp", aliases: ["MCP"] }],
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

/** 索引の値を、関連のずれを取得する処理に指定する索引にする */
const createIndexOf = async (raw: unknown) => {
  const { normalizeIndex } = await import(
    "../../../../src/knowledge/index-shape.ts"
  );
  return normalizeIndex(raw).index;
};

/** 文書 `a`・`b` が互いを `change_together` で記載した索引 */
const CHANGE_TOGETHER_INDEX = {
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
      ],
    },
    {
      id: "b",
      path: "b.md",
      title: "B",
      related: [
        {
          to: "a",
          type: "change_together",
          when: "索引の Schema を変えるとき",
        },
      ],
    },
  ],
};

// 文字列の関連・片側だけの change_together・本文のリンクと重なる関連を返却する（正常系）
test("test_check_index_when_related_drift", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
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
  const oneSided = issues.find(
    (issue) => issue.kind === "one_sided_change_together",
  );
  expect(oneSided?.message).toContain("b");
  expect(oneSided?.message).toContain("a");
  const untyped = issues.find((issue) => issue.kind === "untyped_related");
  expect(untyped?.message).toContain("to");
  expect(untyped?.message).toContain("type");
  expect(untyped?.message).toContain("when");
});

// `changedPaths` で組の片方だけが変わったときだけ missed_change_together を返却する（正常系）
test("test_check_index_when_change_together_missed", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
  const index = {
    ...CHANGE_TOGETHER_INDEX,
    docs: [
      ...CHANGE_TOGETHER_INDEX.docs,
      {
        id: "c",
        path: "c.md",
        title: "C",
        related: [{ to: "a", type: "references", when: "前提を確認するとき" }],
      },
    ],
  };
  const documents = {
    "a.md": "# A\n",
    "b.md": "# B\n",
    "c.md": "# C\n",
  };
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

// 索引に無い `to` のオブジェクトの関連を、`to` を指す broken_ref にする（正常系）
test("test_check_index_when_broken_related_object", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
  const index = {
    schema: 2,
    docs: [
      {
        id: "api",
        path: "api.md",
        title: "API",
        related: [
          { to: "zzz", type: "references", when: "使用方法を確認するとき" },
        ],
      },
      { id: "arch", path: "arch.md", title: "アーキテクチャ" },
    ],
  };
  const documents = { "api.md": "# API\n", "arch.md": "# アーキテクチャ\n" };
  // 実行
  const issues = checkIndex({ index, documents });
  // 検証
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({
    file: "index.yaml",
    where: "docs[0].related[0].to",
    kind: "broken_ref",
  });
  expect(issues[0]?.message).toContain("zzz");
});

// 文字列の関連・片側だけの change_together・本文のリンクと重なる関連を種類の順に返却する（正常系）
test("test_find_related_issues", async () => {
  // 準備
  const { findRelatedIssues } = await loadCheck();
  const index = await createIndexOf({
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
  });
  // 実行
  const issues = findRelatedIssues({
    index,
    links: { a: ["c.md"], b: [], c: [] },
    indexFile: "index.yaml",
  });
  // 検証
  expect(issues.map(({ where, kind }) => ({ where, kind }))).toEqual([
    { where: "docs[2].related[0]", kind: "untyped_related" },
    { where: "docs[0].related[0]", kind: "one_sided_change_together" },
    { where: "docs[0].related[1]", kind: "related_link_overlap" },
  ]);
  expect(issues.every((issue) => issue.file === "index.yaml")).toBe(true);
});

// 両側に記載した change_together は、本文のリンクがあってもずれにしない（正常系）
test("test_find_related_issues_when_change_together_both_sides", async () => {
  // 準備
  const { findRelatedIssues } = await loadCheck();
  const index = await createIndexOf(CHANGE_TOGETHER_INDEX);
  // 実行
  const issues = findRelatedIssues({
    index,
    links: { a: ["b.md"], b: ["./a.md"] },
    indexFile: "index.yaml",
  });
  // 検証
  expect(issues).toEqual([]);
});

// 索引に無い相手への関連は、片側だけの change_together にもリンクの重なりにもしない（正常系）
test("test_find_related_issues_when_target_missing", async () => {
  // 準備
  const { findRelatedIssues } = await loadCheck();
  const index = await createIndexOf({
    schema: 2,
    docs: [
      {
        id: "a",
        path: "a.md",
        title: "A",
        related: [
          { to: "zzz", type: "change_together", when: "索引を変えるとき" },
          { to: "yyy", type: "references", when: "使用方法を確認するとき" },
        ],
      },
    ],
  });
  // 実行
  const issues = findRelatedIssues({
    index,
    links: { a: ["yyy.md"] },
    indexFile: "index.yaml",
  });
  // 検証
  expect(issues).toEqual([]);
});

// `links` にキーを持たない文書は、リンクの重なりを確認しない（正常系）
test("test_find_related_issues_without_body", async () => {
  // 準備
  const { findRelatedIssues } = await loadCheck();
  const index = await createIndexOf({
    schema: 2,
    docs: [
      {
        id: "a",
        path: "a.md",
        title: "A",
        related: [
          { to: "b", type: "references", when: "使用方法を確認するとき" },
        ],
      },
      { id: "b", path: "b.md", title: "B" },
    ],
  });
  // 実行
  const issues = findRelatedIssues({
    index,
    links: {},
    indexFile: "index.yaml",
  });
  // 検証
  expect(issues).toEqual([]);
});

// 片側だけに記載した組でも、片方だけが変わったら変わっていない側を返却する（正常系）
test("test_find_missed_change_together", async () => {
  // 準備
  const { findMissedChangeTogether } = await loadCheck();
  const index = await createIndexOf({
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
        ],
      },
      { id: "b", path: "b.md", title: "B" },
    ],
  });
  // 実行
  const issues = findMissedChangeTogether({ index, changedPaths: ["b.md"] });
  // 検証
  expect(issues).toHaveLength(1);
  expect(issues[0]).toMatchObject({
    file: "a.md",
    where: "",
    kind: "missed_change_together",
  });
  expect(issues[0]?.message).toContain("b.md");
});

// 両側に記載した組を 1 つだけ返却する（正常系）
test("test_find_missed_change_together_when_both_sides_written", async () => {
  // 準備
  const { findMissedChangeTogether } = await loadCheck();
  const index = await createIndexOf(CHANGE_TOGETHER_INDEX);
  // 実行
  const issues = findMissedChangeTogether({ index, changedPaths: ["./a.md"] });
  // 検証
  expect(issues).toHaveLength(1);
  expect(issues[0]?.file).toBe("b.md");
});

// 両方が変わった組と、どちらも変わっていない組は返却しない（正常系）
test("test_find_missed_change_together_when_both_or_none_changed", async () => {
  // 準備
  const { findMissedChangeTogether } = await loadCheck();
  const index = await createIndexOf(CHANGE_TOGETHER_INDEX);
  // 実行
  const bothChanged = findMissedChangeTogether({
    index,
    changedPaths: ["a.md", "b.md"],
  });
  const noneChanged = findMissedChangeTogether({
    index,
    changedPaths: ["other.md"],
  });
  // 検証
  expect(bothChanged).toEqual([]);
  expect(noneChanged).toEqual([]);
});

// change_together でない関連と、索引に無い相手の組は数えない（正常系）
test("test_find_missed_change_together_ignores_other_types", async () => {
  // 準備
  const { findMissedChangeTogether } = await loadCheck();
  const index = await createIndexOf({
    schema: 2,
    docs: [
      { id: "a", path: "a.md", title: "A" },
      {
        id: "c",
        path: "c.md",
        title: "C",
        related: [
          { to: "a", type: "references", when: "前提を確認するとき" },
          { to: "zzz", type: "change_together", when: "索引を変えるとき" },
        ],
      },
    ],
  });
  // 実行
  const issues = findMissedChangeTogether({ index, changedPaths: ["a.md"] });
  // 検証
  expect(issues).toEqual([]);
});

// 索引に無いキーをフロントマターで補い、title の無い索引の文書を schema のずれにしない（正常系）
test("test_check_index_when_frontmatter_metadata", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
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

// title を持つ索引に無い文書を orphan_doc にしない（正常系）
test("test_check_index_when_frontmatter_unindexed_document", async () => {
  // 準備
  const { checkIndex } = await loadCheck();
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

// 値の違うキーだけを返却する（正常系）
test("test_find_frontmatter_mismatches", async () => {
  // 準備
  const { findFrontmatterMismatches } = await loadCheck();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      { id: "guide", path: "guide.md", title: "使用方法", tags: ["手順"] },
    ],
  };
  const metadata = new Map([["guide.md", { title: "使い方", tags: ["手順"] }]]);
  // 実行
  const issues = findFrontmatterMismatches({
    index,
    metadata,
    indexFile: "index.yaml",
  });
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

// aliases・tags は並びの違いを違いにしない（正常系）
test("test_find_frontmatter_mismatches_when_order_differs", async () => {
  // 準備
  const { findFrontmatterMismatches } = await loadCheck();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      {
        id: "guide",
        path: "guide.md",
        title: "使用方法",
        aliases: ["a", "b"],
        tags: ["x"],
      },
    ],
  };
  const metadata = new Map([
    ["guide.md", { aliases: ["b", "a"], tags: [{ name: "x", main: false }] }],
  ]);
  // 実行
  const issues = findFrontmatterMismatches({
    index,
    metadata,
    indexFile: "index.yaml",
  });
  // 検証
  expect(issues).toEqual([]);
});
