import { expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { markOf } from "../../../../src/shared/tokens.syntax.ts";
import { parseWithRules } from "../../helpers/core-rules.ts";
import { findTag, findTags, innerHtml } from "../../helpers/html.ts";
import { renderDoc } from "../../helpers/render.ts";

/** ギャラリーの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadGallery = () => import("../../../../src/media/gallery.syntax.ts");

/** 文書の最初のギャラリーのマーカーを返却する */
const galleryMark = (markdown: string) => {
  const mark = parseWithRules({ markdown, rules: [] }).find(
    (token) =>
      token.type === "mdmark_mark" && token.meta?.["name"] === "gallery",
  );
  if (mark === undefined) {
    throw new Error("ギャラリーのマーカーが無い");
  }
  return defined(markOf(mark));
};

/** `count` 枚の画像だけの段落を並べた Markdown を返却する */
const imageParagraphs = (count: number): string[] => {
  return Array.from({ length: count }, (...[, index]) => [
    `![画像 ${String(index + 1)}](img-${String(index + 1)}.png "画像 ${String(index + 1)}")`,
    "",
  ]).flat();
};

// 列の数を読み込み、省けば既定にする（正常系）
test("test_read_gallery_options", async () => {
  // 準備
  const { readGalleryOptions } = await loadGallery();
  const withCols = galleryMark('<!-- gallery: {"columns": 3} -->\n');
  const plain = galleryMark("<!-- gallery -->\n");
  // 実行
  const first = readGalleryOptions(withCols);
  const second = readGalleryOptions(plain);
  // 検証
  expect(first).toEqual({ cols: 3 });
  expect(second).toEqual({ cols: 2 });
});

// 範囲の画像を格子に並べる（正常系）
test("test_build_gallery", () => {
  // 準備
  const markdown = [
    '<!-- gallery: {"columns": 3} -->',
    "",
    '![開く](open.png "開く")',
    "",
    '![記載する](write.png "記載する")',
    "",
    "範囲の中の文",
    "",
    "<!-- /gallery -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).toContain(
    '<div class="mdmark-gallery" style="--mdmark-gallery-cols: 3"><div class="mdmark-gallery-grid">',
  );
  const grid = innerHtml({ html, needle: 'class="mdmark-gallery-grid"' });
  expect(findTags({ html: grid, needle: "mdmark-image" })).toHaveLength(2);
  expect(html).not.toContain("範囲の中の文");
});

// 番号を付けたギャラリーの画像にサブ図の番号を付ける（正常系）
test("test_build_gallery_when_numbered", () => {
  // 準備（fig のマーカーが開きのマーカーに { id: "shots", number: 1 } を配置する）
  const markdown = [
    '<!-- fig: {"id": "shots"} -->',
    "",
    "<!-- gallery -->",
    "",
    '![開く](open.png "開く")',
    "",
    '![記載する](write.png "記載する")',
    "",
    "<!-- /gallery -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const outer = findTag({ html, needle: 'id="fig-shots"' });
  expect(outer).toMatch(/^<figure class="mdmark-figure"/);
  expect(html).toContain("<b>図 1</b>");
  expect(findTag({ html, needle: 'id="fig-shots-a"' })).toMatch(/^<figure/);
  expect(findTag({ html, needle: 'id="fig-shots-b"' })).toMatch(/^<figure/);
  expect(html).toContain("<b>図 1a</b>開く");
  expect(html).toContain("<b>図 1b</b>記載する");
});

// 画像が 0 枚と 27 枚以上を警告にする（異常系）
test("test_build_gallery_when_empty_or_too_many", () => {
  // 準備
  const empty = ["<!-- gallery -->", "", "文だけ", "", "<!-- /gallery -->", ""];
  const many = [
    '<!-- fig: {"id": "many"} -->',
    "",
    "<!-- gallery -->",
    "",
    ...imageParagraphs(27),
    "<!-- /gallery -->",
    "",
  ];
  // 実行
  const emptyHtml = renderDoc({ markdown: empty.join("\n") }).html;
  const manyHtml = renderDoc({ markdown: many.join("\n") }).html;
  // 検証: 範囲の前の警告
  expect(emptyHtml).toContain('class="mdmark-syntax-warning"');
  expect(manyHtml.indexOf('class="mdmark-syntax-warning"')).toBeLessThan(
    manyHtml.indexOf("mdmark-gallery"),
  );
  // 検証: 27 枚目は id とサブ図の番号を持たない
  const figures = findTags({ html: manyHtml, needle: "mdmark-image" });
  expect(figures).toHaveLength(27);
  expect(figures[25]).toContain('id="fig-many-z"');
  expect(figures[26]).not.toContain("id=");
  expect(manyHtml).not.toMatch(/<b>図 1[a-z]{2}<\/b>/);
  expect(manyHtml).toContain(
    '<figcaption class="mdmark-figure-caption">画像 27</figcaption>',
  );
});

// ギャラリーの画像の max-height を適用せず警告にする（異常系）
test("test_build_gallery_when_max_height", () => {
  // 準備
  const markdown = [
    "<!-- gallery -->",
    "",
    "![a](a.png){max-height=40%}",
    "",
    "![b](b.png)",
    "",
    "<!-- /gallery -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  for (const figure of findTags({ html, needle: "mdmark-image" })) {
    expect(figure).not.toContain("--mdmark-media-max-height");
  }
  const warning = html.indexOf('class="mdmark-syntax-warning"');
  expect(warning).toBeGreaterThanOrEqual(0);
  expect(warning).toBeLessThan(html.indexOf("mdmark-gallery"));
  expect(html.slice(warning, html.indexOf("mdmark-gallery"))).toContain(
    "max-height=40%",
  );
});
