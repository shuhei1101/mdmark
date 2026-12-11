import { expect, test } from "vitest";
import { matches, outerHtml } from "../../helpers/html.ts";
import { ARCH_INDEX } from "../../helpers/index-fixtures.ts";
import { renderDoc } from "../../helpers/render.ts";

// 被参照を末尾の一覧に追加する（正常系）
test("test_backlinks_rule", () => {
  // 準備
  const references = {
    backlinks: { arch: ["api", "guide"] },
    glossary: [],
  };
  // 実行
  const { html } = renderDoc({
    markdown: "# 見出し\n\n本文\n",
    features: {},
    indexOptions: { index: ARCH_INDEX, docId: "arch", references },
  });
  // 検証
  const nav = outerHtml({ html, needle: "mdmark-backlinks" });
  expect(nav).toContain("関連文書");
  expect(matches({ text: nav, pattern: /<a href="[^"]*"/g })).toEqual([
    '<a href="../api.md"',
    '<a href="../使い方/guide.md"',
  ]);
  expect(matches({ text: nav, pattern: />(?:API|使用方法)<\/a>/g })).toEqual([
    ">API</a>",
    ">使用方法</a>",
  ]);
  expect(html.trimEnd().endsWith("</nav>")).toBe(true);
});

// 被参照が無ければ追加しない（正常系）
test("test_backlinks_rule_when_empty", () => {
  // 準備
  const empty = { backlinks: { arch: [] }, glossary: [] };
  const referenced = { backlinks: { arch: ["api"] }, glossary: [] };
  const markdown = "# 見出し\n\n本文\n";
  // 実行
  const withNone = renderDoc({
    markdown,
    features: {},
    indexOptions: { index: ARCH_INDEX, docId: "arch", references: empty },
  });
  const withOne = renderDoc({
    markdown,
    features: {},
    indexOptions: { index: ARCH_INDEX, docId: "arch", references: referenced },
  });
  // 検証
  // 被参照が 1 つあれば一覧を追加する同じ入力で、0 件だと追加しない
  expect(withOne.html).toContain("mdmark-backlinks");
  expect(withNone.html).not.toContain("mdmark-backlinks");
});

// 参照の表が無ければ、文字列とオブジェクトの関連の相手から一覧を作る（正常系）
test("test_backlinks_rule_without_references", () => {
  // 準備
  const index = structuredClone(ARCH_INDEX);
  const api = index.docs.find((doc) => doc.id === "api");
  const guide = index.docs.find((doc) => doc.id === "guide");
  if (api && guide) {
    api.related = [
      { to: "arch", type: "requires", when: "前提を確認するとき" },
    ];
    guide.related = ["arch"];
  }
  // 実行
  const { html } = renderDoc({
    markdown: "# 見出し\n\n本文\n",
    features: {},
    indexOptions: { index, docId: "arch" },
  });
  // 検証
  const nav = outerHtml({ html, needle: "mdmark-backlinks" });
  expect(matches({ text: nav, pattern: />(?:API|使用方法)<\/a>/g })).toEqual([
    ">API</a>",
    ">使用方法</a>",
  ]);
});
