import { expect, test } from "vitest";
import { renderDoc } from "../../helpers/render.ts";

/** 見出しの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadHeadings = () => import("../../../../src/section/heading.syntax.ts");

// 小文字にし、記号を落とし、空白を - にする（正常系）
test("test_slugify", async () => {
  // 準備
  const { slugify } = await loadHeadings();
  const used = new Map<string, number>();
  // 実行
  const english = slugify({ text: "Hello, World!", used });
  const japanese = slugify({ text: "使用方法", used });
  // 検証
  expect(english).toBe("hello-world");
  expect(japanese).toBe("使用方法");
});

// 同じ ID の 2 つ目から番号を付ける（正常系）
test("test_slugify_when_duplicated", async () => {
  // 準備
  const { slugify } = await loadHeadings();
  const used = new Map<string, number>();
  // 実行
  const ids = [
    slugify({ text: "使用方法", used }),
    slugify({ text: "使用方法", used }),
    slugify({ text: "使用方法", used }),
  ];
  // 検証
  expect(ids).toEqual(["使用方法", "使用方法-1", "使用方法-2"]);
});

// 見出しと同じ規則で ID の元にする（正常系）
test("test_slug_base", async () => {
  // 準備
  const { slugBase } = await loadHeadings();
  // 実行
  const english = slugBase("Hello, World!");
  const japanese = slugBase("使用方法");
  const symbols = slugBase("!!!");
  // 検証
  expect(english).toBe("hello-world");
  expect(japanese).toBe("使用方法");
  expect(symbols).toBe("");
});

// 見出しに ID とアンカーを付ける（正常系）
test("test_assign_heading_ids", () => {
  // 準備
  const markdown = "# Hello, World!\n\n## 使用方法\n\n## 使用方法\n";
  // 実行
  const { html } = renderDoc({ markdown, features: { sections: false } });
  // 検証
  for (const [id, text] of [
    ["hello-world", "Hello, World!"],
    ["使用方法", "使用方法"],
    ["使用方法-1", "使用方法"],
  ]) {
    expect(html).toContain(`id="${String(id)}"`);
    expect(html).toContain(
      `<a class="mdmark-anchor" href="#${String(id)}" aria-label="「${String(text)}」へのリンク">`,
    );
  }
});

// anchors がオフでも ID は付け、アンカーは付けない（正常系）
test("test_assign_heading_ids_when_anchors_off", () => {
  // 準備
  const markdown = "## 使用方法\n";
  // 実行
  const { html } = renderDoc({
    markdown,
    features: { sections: false, anchors: false },
  });
  // 検証
  expect(html).toContain('id="使用方法"');
  expect(html).not.toContain("mdmark-anchor");
});

// `{#名前}` の名前を ID にし、名前と重なる文字の ID に `-1` を付ける（正常系）
test("test_assign_heading_ids_when_named", () => {
  // 準備
  const markdown = "<!-- toc -->\n\n## メモ\n\n## 案 A {#メモ}\n\n## 空 {#}\n";
  // 実行
  const { html } = renderDoc({ markdown, features: { sections: false } });
  // 検証
  expect(html).toContain('id="メモ-1"');
  expect(html).toContain('id="メモ"');
  expect(html).toContain('id="空-"');
  expect(html).toContain('<a href="#メモ-1">メモ</a>');
  expect(html).toContain('<a href="#メモ">案 A</a>');
  expect(html).toContain('<a href="#空-">空 {#}</a>');
  expect(html).toContain(
    '<a class="mdmark-anchor" href="#メモ" aria-label="「案 A」へのリンク">',
  );
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 同じ名前の 2 つ目は文字の ID にし、直前に記載の警告を差し込む（異常系）
test("test_assign_heading_ids_when_name_duplicated", () => {
  // 準備
  const markdown = "## メモ {#memo-c}\n\n## 案 B {#memo-c}\n";
  // 実行
  const { html } = renderDoc({ markdown, features: { sections: false } });
  // 検証
  expect(html).toContain('id="memo-c"');
  expect(html).toContain('id="案-b"');
  const warningAt = html.indexOf('class="mdmark-syntax-warning"');
  expect(warningAt).toBeGreaterThan(html.indexOf('id="memo-c"'));
  expect(warningAt).toBeLessThan(html.indexOf('id="案-b"'));
  expect(html.split('class="mdmark-syntax-warning"')).toHaveLength(2);
  expect(html.slice(warningAt, html.indexOf('id="案-b"'))).toContain("memo-c");
  expect(html).not.toMatch(/<h2[^>]*>[^<]*\{#/u);
});

// 末尾の `{#名前}` を分ける（正常系）
test("test_split_heading_name", async () => {
  // 準備
  const { splitHeadingName } = await loadHeadings();
  // 実行
  const named = splitHeadingName("メモ {#ketsu-c-memo}");
  const plain = splitHeadingName("使用方法");
  // 検証
  expect(named).toEqual({ text: "メモ", name: "ketsu-c-memo" });
  expect(plain).toEqual({ text: "使用方法" });
});

// 名前にならない記載は文字のまま残す（異常系）
test("test_split_heading_name_when_unreadable", async () => {
  // 準備
  const { splitHeadingName } = await loadHeadings();
  // 実行
  const results = ["空 {#}", "A {#a b}", "A{#a}"].map((text) =>
    splitHeadingName(text),
  );
  // 検証
  expect(results).toEqual([
    { text: "空 {#}" },
    { text: "A {#a b}" },
    { text: "A{#a}" },
  ]);
});
