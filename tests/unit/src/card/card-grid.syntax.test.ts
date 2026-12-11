import { expect, test } from "vitest";
import { findTag, findTags } from "../../helpers/html.ts";
import { renderDoc } from "../../helpers/render.ts";

/** cards の範囲で 4 項目のリストを囲んだ Markdown */
const CARDS_MARKDOWN = [
  "<!-- cards -->",
  "- `icon:book` [使用方法](a.md)",
  "  導入の手順",
  "- [参照](b.md) 名前の一覧",
  "- https://example.com/docs",
  "- 準備中",
  "<!-- /cards -->",
  "",
].join("\n");

// 項目をカードの引数に分ける（正常系）
test("test_build_card_grid", () => {
  // 準備
  const markdown = CARDS_MARKDOWN;
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(findTags({ html, needle: 'class="mdmark-card-grid"' })).toHaveLength(
    1,
  );
  const links = findTags({ html, needle: "mdmark-card-grid-item" });
  expect(links).toHaveLength(4);
  expect(links[0]).toContain('href="a.md"');
  expect(links[1]).toContain('href="b.md"');
  expect(links[2]).toContain('href="https://example.com/docs"');
  expect(links[3]?.startsWith("<div")).toBe(true);
  expect(findTag({ html, needle: "mdmark-card-grid-icon" })).toContain(
    'data-icon="book"',
  );
  expect(findTags({ html, needle: "mdmark-card-grid-icon" })).toHaveLength(1);
  const titles = [
    ...html.matchAll(/<span class="mdmark-card-grid-title">(.*?)<\/span>/g),
  ].map((match) => match[1]);
  expect(titles).toEqual(["使用方法", "参照", "example.com/docs", "準備中"]);
  const descriptions = [
    ...html.matchAll(/<p class="mdmark-card-grid-desc">(.*?)<\/p>/g),
  ].map((match) => match[1]);
  expect(descriptions).toEqual(["導入の手順", "名前の一覧"]);
  expect(html).not.toContain('class="mdmark-card"');
  expect(html).not.toContain("<!--");
});

// リスト 1 つでない範囲は囲まずに警告する（異常系）
test("test_build_card_grid_when_not_list", () => {
  // 準備
  const markdown = [
    "<!-- cards -->",
    "入口のページです。",
    "",
    "- [使用方法](a.md)",
    "<!-- /cards -->",
    "",
  ].join("\n");
  // 実行
  const { html, warnings } = renderDoc({ markdown });
  // 検証
  expect(warnings).toHaveLength(1);
  expect(warnings[0]?.message).toContain("リスト");
  expect(html.indexOf("mdmark-syntax-warning")).toBeLessThan(
    html.indexOf("入口のページです。"),
  );
  expect(html).not.toContain("mdmark-card-grid");
  expect(html).toContain('<a href="a.md">使用方法</a>');
});

// オフのときはマーカーだけを取り除く（正常系）
test("test_build_card_grid_when_disabled", () => {
  // 準備
  const markdown = CARDS_MARKDOWN;
  // 実行
  const { html, warnings } = renderDoc({
    markdown,
    features: { "card-grid": false },
  });
  // 検証
  expect(html).not.toContain("mdmark-card-grid");
  expect(html).not.toContain("<!--");
  expect(warnings).toEqual([]);
  expect(findTags({ html, needle: "<li" })).toHaveLength(4);
});

// 項目に記載した HTML は mdmark が出した要素にせず、サニタイズで落とす（異常系）
test("test_build_card_grid_when_item_has_html", () => {
  // 準備
  const markdown = [
    "<!-- cards -->",
    "- [使用方法](a.md) <style>body{display:none}</style>説明",
    "<!-- /cards -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(findTags({ html, needle: "mdmark-card-grid-item" })).toHaveLength(1);
  expect(html).not.toContain("<style");
  expect(html).not.toContain("display:none");
});

// リンクのカードの説明のリンクは文字だけにする（正常系）
test("test_build_card_grid_when_description_has_link", () => {
  // 準備
  const markdown = [
    "<!-- cards -->",
    "- [使用方法](a.md) 詳しくは [参照](b.md)",
    "<!-- /cards -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const descriptions = [
    ...html.matchAll(/<p class="mdmark-card-grid-desc">(.*?)<\/p>/g),
  ].map((match) => match[1]);
  expect(descriptions).toEqual(["詳しくは 参照"]);
  expect(html).not.toContain('href="b.md"');
});
