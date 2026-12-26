import { expect, test, vi } from "vitest";
import type { MdmarkIndex } from "../../../../src/knowledge/index-shape.ts";
import { createEnv } from "../../helpers/env.ts";
import { plainText } from "../../helpers/html.ts";

/** 説明を描く処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDescription = () =>
  import("../../../../src/knowledge/description.ts");

/** 描く文書 `guide` と、用語集の表を持つ文書 `glossary` を持つ索引 */
const INDEX: MdmarkIndex = {
  schema: 2,
  docs: [
    { id: "guide", path: "docs/guide.md", title: "手順" },
    { id: "glossary", path: "ref/glossary.md", title: "用語集" },
  ],
};

/** HTML の最初の `href` の値 */
const hrefOf = (html: string): string | undefined =>
  /href="([^"]*)"/.exec(html)?.[1];

// 出所ごとの基準で相対パスを描く文書からの値に変換する（正常系）
test("test_create_description_drawer", async () => {
  // 準備
  const { createDescriptionDrawer } = await loadDescription();
  const draw = createDescriptionDrawer({ index: INDEX, docId: "guide" });
  const text = "[手順](./steps.md)";
  // 実行
  const hrefs = [
    draw({ text, source: { kind: "index" } }),
    draw({
      text: "手順",
      markdown: text,
      source: { kind: "glossary", docId: "glossary" },
    }),
    draw({ text, source: { kind: "alias" } }),
  ].map(hrefOf);
  // 検証
  expect(hrefs).toEqual(["../steps.md", "../ref/steps.md", "./steps.md"]);
});

// 見出しのみのリンク先に、表を持つ文書のパスを補う（正常系）
test("test_create_description_drawer_when_hash_only", async () => {
  // 準備
  const { createDescriptionDrawer } = await loadDescription();
  const draw = createDescriptionDrawer({ index: INDEX, docId: "guide" });
  const markdown = "[書式](#top)";
  const fromTable = (docId: string): string =>
    draw({ text: "書式", markdown, source: { kind: "glossary", docId } });
  // 実行・検証
  expect(hrefOf(draw({ text: markdown, source: { kind: "index" } }))).toBe(
    "#top",
  );
  expect(hrefOf(fromTable("glossary"))).toBe("../ref/glossary.md#top");
  expect(hrefOf(fromTable("guide"))).toBe("#top");
  expect(hrefOf(fromTable("missing"))).toBe("#top");
});

// 記法を保った意味が無い用語集の表の意味を文字のまま出す（正常系）
test("test_create_description_drawer_when_plain_glossary", async () => {
  // 準備
  const { createDescriptionDrawer } = await loadDescription();
  const draw = createDescriptionDrawer({ index: INDEX, docId: "guide" });
  // 実行
  const html = draw({
    text: "- **a** <b>",
    source: { kind: "glossary", docId: "glossary" },
  });
  // 検証
  expect(html).toBe("- **a** &lt;b&gt;");
});

// 同じ出所の同じ値を 1 回のみ描く（正常系）
test("test_create_description_drawer_when_repeated", async () => {
  // 準備
  const { createDescriptionDrawer } = await loadDescription();
  const resolveIdLink = vi.fn(() => "/docs/a");
  const draw = createDescriptionDrawer({
    index: INDEX,
    docId: "guide",
    resolveIdLink,
  });
  const text = "[x](id:A)";
  // 実行
  const outputs = [1, 2, 3].map(() =>
    draw({ text, source: { kind: "index" } }),
  );
  draw({ text, source: { kind: "alias" } });
  // 検証
  expect(new Set(outputs).size).toBe(1);
  expect(resolveIdLink).toHaveBeenCalledTimes(2);
});

// id: のリンク先を利用側の関数で解き、無い場合はリンクにしない（正常系）
test("test_create_description_drawer_when_id_link", async () => {
  // 準備
  const { createDescriptionDrawer } = await loadDescription();
  const options = { index: INDEX, docId: "guide" };
  const withResolver = createDescriptionDrawer({
    ...options,
    resolveIdLink: () => "/docs/a",
  });
  const without = createDescriptionDrawer(options);
  const markdown = "[x](id:A)";
  // 実行・検証
  for (const value of [
    { text: markdown, source: { kind: "index" } as const },
    {
      text: "x",
      markdown,
      source: { kind: "glossary", docId: "glossary" } as const,
    },
    { text: markdown, source: { kind: "alias" } as const },
  ]) {
    expect(hrefOf(withResolver(value))).toBe("/docs/a");
    expect(without(value)).not.toContain("<a ");
    expect(plainText(without(value))).toBe("x");
  }
});

// 同じ環境では同じ関数を返却する（正常系）
test("test_description_drawer_of", async () => {
  // 準備
  const { descriptionDrawerOf } = await loadDescription();
  const env = createEnv();
  // 実行
  const first = descriptionDrawerOf(env);
  // 検証
  expect(descriptionDrawerOf(env)).toBe(first);
  expect(descriptionDrawerOf(createEnv())).not.toBe(first);
});
