import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, inject, test } from "vitest";
import type * as IndexModule from "../../../src/index.ts";
import type { MdmarkIndex, MdmarkReferences } from "../../../src/index.ts";
import { itemsOf } from "../../checked.ts";
import { unchecked } from "../../unchecked.ts";
import { innerHtml, plainText } from "../../unit/helpers/html.ts";

type Built = Pick<typeof IndexModule, "render"> & {
  collectReferences: (input: {
    index: MdmarkIndex;
    documents: Record<string, string>;
    frontmatter?: Record<string, unknown>;
  }) => MdmarkReferences;
};

/** ビルドした配布物を Node で読み込む */
const loadBuilt = async (): Promise<Built> => {
  const url = pathToFileURL(join(inject("builtRoot"), "dist", "index.js")).href;
  return unchecked(await import(url));
};

/** 3 つの文書を持つ索引（`api` の `related` が `arch`、`api` の別名が `公開関数`） */
const INDEX: MdmarkIndex = {
  schema: 2,
  docs: [
    { id: "arch", path: "設計/arch.md", title: "アーキテクチャ" },
    {
      id: "api",
      path: "api.md",
      title: "API",
      aliases: ["公開関数"],
      related: ["arch"],
    },
    { id: "guide", path: "使い方/guide.md", title: "使用方法" },
  ],
  terms: [
    {
      id: "ws",
      term: "ワークスペース",
      aliases: ["WS"],
      meaning: "話し合いの記録を配置するフォルダ",
    },
  ],
};

/** `INDEX` の文書の本文（`arch` に `api` の別名、`guide` に `arch` へのリンク） */
const DOCUMENTS: Record<string, string> = {
  "設計/arch.md": "# アーキテクチャ\n\n公開関数を使用する。",
  "api.md": "# API\n",
  "使い方/guide.md": "# 使用方法\n\n[構成](../設計/arch.md)",
};

// related・本文のリンク・文書の別名から被参照を作る（正常系）
test("test_normal", async () => {
  // 準備
  const { collectReferences } = await loadBuilt();
  const index = structuredClone(INDEX);
  const documents = structuredClone(DOCUMENTS);
  // 実行
  const references = collectReferences({ index, documents });
  // 検証
  expect(references.backlinks["arch"]).toEqual(["api", "guide"]);
  expect(references.backlinks["api"]).toEqual(["arch"]);
  expect(references.backlinks["guide"]).toEqual([]);
  expect(references.glossary).toEqual([]);
  expect(index).toEqual(INDEX);
  expect(documents).toEqual(DOCUMENTS);
});

// 全角と半角・大文字と小文字だけが違う別名の出現も被参照にする（正常系）
test("test_normal_when_alias_notation_differs", async () => {
  // 準備
  const { collectReferences } = await loadBuilt();
  const index: MdmarkIndex = {
    ...INDEX,
    docs: INDEX.docs.map((doc) =>
      doc.id === "api"
        ? {
            id: doc.id,
            path: doc.path,
            ...(doc.title === undefined ? {} : { title: doc.title }),
            aliases: ["MCP"],
          }
        : doc,
    ),
  };
  // どちらの本文も `api` を指すリンクを持たず、別名の出現の表記だけが違う
  const documents = {
    "設計/arch.md": "# アーキテクチャ\n\nmcp を使用する。",
    "api.md": "# API\n",
    "使い方/guide.md": "# 使用方法\n\nＭＣＰ を使用する。",
  };
  // 実行
  const references = collectReferences({ index, documents });
  // 検証
  expect(references.backlinks["api"]).toEqual(["arch", "guide"]);
});

// 各文書の用語集の表から用語を集める（正常系）
test("test_normal_when_glossary_table", async () => {
  // 準備
  const { collectReferences } = await loadBuilt();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      { id: "glossary", path: "用語集.md", title: "用語集" },
      { id: "guide", path: "使い方/guide.md", title: "使用方法" },
    ],
  };
  const documents = {
    "用語集.md": [
      '<!-- glossary: {"term": {"column": "用語"}, "aliases": {"column": "別名"}, "meaning": {"column": "意味"}, "avoid": {"column": "やめた言い方"}} -->',
      "",
      "| 用語 | 別名 | 意味 | やめた言い方 |",
      "| --- | --- | --- | --- |",
      "| マーカー | マーク、オン・オフのマーカー | HTML コメントで記載する指定 | しるし |",
      "",
      "<!-- /glossary -->",
      "",
    ].join("\n"),
    "使い方/guide.md": "# 使用方法\n",
  };
  // 実行
  const references = collectReferences({ index, documents });
  // 検証
  expect(references.glossary).toEqual([
    {
      term: "マーカー",
      aliases: ["マーク", "オン・オフのマーカー"],
      meaning: "HTML コメントで記載する指定",
      docId: "glossary",
      avoid: ["しるし"],
    },
  ]);
});

// Schema に合わない文書を除いて作り、例外を投げない（正常系）
test("test_normal_when_invalid_index", async () => {
  // 準備
  const { collectReferences } = await loadBuilt();
  const index = unchecked<MdmarkIndex>({
    ...INDEX,
    docs: [
      ...INDEX.docs,
      { id: "broken", title: "壊れた文書", related: ["arch"] },
    ],
  });
  // 実行
  const references = collectReferences({ index, documents: DOCUMENTS });
  // 検証
  expect(references.backlinks["arch"]).toEqual(["api", "guide"]);
  expect(Object.keys(references.backlinks)).not.toContain("broken");
});

// 符号化して記載したリンクと ?・# を持つリンクも、同じ文書への参照にする（正常系）
test("test_normal_when_encoded_link", async () => {
  // 準備
  const { collectReferences } = await loadBuilt();
  const documents = {
    ...DOCUMENTS,
    "使い方/guide.md":
      "# 使用方法\n\n[構成](../%E8%A8%AD%E8%A8%88/arch.md?v=1#top)",
  };
  // 実行
  const references = collectReferences({ index: INDEX, documents });
  // 検証
  expect(references.backlinks["arch"]).toEqual(["api", "guide"]);
});

// 本文の先頭のフロントマターにだけ出る文書の別名とリンクは、被参照に数えない（正常系（フロントマターの別名とリンク））
test("test_normal_when_frontmatter", async () => {
  // 準備
  const { collectReferences } = await loadBuilt();
  const documents = {
    ...DOCUMENTS,
    "設計/arch.md": "# アーキテクチャ\n",
    "使い方/guide.md": [
      "---",
      "summary: 公開関数の使い方",
      'see: "[設計](../設計/arch.md)"',
      "---",
      "",
      "# 使用方法",
      "",
    ].join("\n"),
  };
  // 実行
  const references = collectReferences({ index: INDEX, documents });
  // 検証
  expect(references.backlinks["api"]).not.toContain("guide");
  expect(references.backlinks["arch"]).toEqual(["api"]);
});

// 索引に無いキーをフロントマターの値で補い、索引に無くフロントマターに title を持つ文書を加える（正常系）
test("test_normal_when_frontmatter_metadata", async () => {
  // 準備
  const { collectReferences } = await loadBuilt();
  const index: MdmarkIndex = {
    ...INDEX,
    docs: [
      { id: "arch", path: "設計/arch.md" },
      ...INDEX.docs.filter((doc) => doc.id !== "arch"),
    ],
  };
  const documents: Record<string, string> = {
    "設計/arch.md": [
      "---",
      "title: アーキテクチャ",
      "aliases: [構成図]",
      "---",
      "",
      "公開関数を使用する。",
    ].join("\n"),
    "api.md": "# API\n",
    "使い方/guide.md": [
      "---",
      "aliases: 使い方",
      "---",
      "",
      "構成図を参照する。",
    ].join("\n"),
    "note.md": ["---", "title: メモ", "---", "", "[構成](設計/arch.md)"].join(
      "\n",
    ),
    "draft.md": "[構成](設計/arch.md)",
  };
  const frontmatter = {
    "設計/arch.md": { title: "アーキテクチャ", aliases: ["構成図"] },
    "使い方/guide.md": { aliases: "使い方" },
    "note.md": { title: "メモ" },
  };
  const indexBefore = structuredClone(index);
  const documentsBefore = structuredClone(documents);
  // 実行
  const references = collectReferences({ index, documents, frontmatter });
  // 検証
  expect(references.docs?.[0]).toEqual({
    id: "arch",
    path: "設計/arch.md",
    title: "アーキテクチャ",
    aliases: ["構成図"],
  });
  expect(
    references.docs?.find((doc) => doc.id === "guide")?.aliases,
  ).toBeUndefined();
  expect(references.docs?.at(-1)).toEqual({
    id: "note.md",
    path: "note.md",
    title: "メモ",
  });
  expect(references.docs?.some((doc) => doc.id === "draft.md")).toBe(false);
  expect(references.backlinks["arch"]).toEqual(["api", "guide", "note.md"]);
  expect(Object.keys(references.backlinks)).not.toContain("draft.md");
  expect(index).toEqual(indexBefore);
  expect(documents).toEqual(documentsBefore);
});

// 文字のみの意味を変えずに、記法を保った意味を別のキーに入れる（正常系（意味の列に記法を持つ用語集の表））
test("test_normal_when_glossary_meaning_markup", async () => {
  // 準備
  const { collectReferences, render } = await loadBuilt();
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      ...INDEX.docs,
      { id: "glossary", path: "用語集.md", title: "用語集" },
    ],
  };
  const documents = {
    ...DOCUMENTS,
    "用語集.md": [
      '<!-- glossary: {"term": {"column": "用語"}, "meaning": {"column": "意味"}} -->',
      "",
      "| 用語 | 意味 |",
      "| --- | --- |",
      "| マーカー | **HTML**で記載する `a \\| b`<br>2 行目の <b>補足</b> |",
      "| 範囲 | - &lt;name&gt; の文 |",
      "| 引数 | - &lt;name&gt; は **指定** ~~前~~<br>1. 次<br> |",
      "",
      "<!-- /glossary -->",
      "",
    ].join("\n"),
  };
  // 実行
  const references = collectReferences({ index, documents });
  // 検証
  const [marker, range, argument] = itemsOf({
    list: references.glossary,
    count: 3,
  });
  expect(marker.meaning).toBe("HTMLで記載する a | b2 行目の 補足");
  expect(marker.meaningMarkdown).toBe(
    "**HTML**で記載する `a | b`\\\n2 行目の 補足",
  );
  expect(range.meaning).toBe("- <name> の文");
  expect(Object.keys(range)).not.toContain("meaningMarkdown");
  // 検証: 記法を保った意味を描くと、打ち消した記号が文字のまま出る
  expect(argument.meaningMarkdown).toBeDefined();
  const html = render({
    markdown: "引数を指定する。\n",
    index,
    docId: "guide",
    references,
  });
  const shown = innerHtml({ html, needle: 'class="mdmark-term-tip-meaning"' });
  const lines = shown
    .split(/<br\s*\/?>/)
    .map((line) => plainText(line).trim().replace(/\s+/g, " "));
  expect(lines).toEqual(["- <name> は 指定 前", "1. 次"]);
  expect(shown.match(/<strong>[^<]*<\/strong>/g)).toEqual([
    "<strong>指定</strong>",
  ]);
  expect(shown).not.toContain('role="list"');
  expect(shown).not.toContain("\\");
});
