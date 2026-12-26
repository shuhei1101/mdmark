import { expect, test } from "vitest";
import { outerHtml } from "../../helpers/html.ts";
import { renderDoc } from "../../helpers/render.ts";

// h2 と h3 を入れ子にし、h4 は記載しない（正常系）
test("test_build_toc", () => {
  // 準備
  const markdown = [
    "<!-- toc -->",
    "",
    "## 導入",
    "",
    "### 前提",
    "",
    "#### 細目",
    "",
    "## 使用方法",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const toc = outerHtml({ html, needle: "mdmark-toc" });
  expect(toc).toContain(
    '<li><a href="#導入">導入</a><ul><li><a href="#前提">前提</a></li></ul></li>',
  );
  expect(toc).toContain('<a href="#使用方法">使用方法</a>');
  expect(toc).not.toContain("細目");
  expect(html.indexOf("mdmark-toc")).toBeLessThan(html.indexOf('id="導入"'));
});

// 見出しの ID を出さない文書では目次を出さない（正常系）
test("test_build_toc_when_heading_ids_off", () => {
  // 準備・実行
  const { html } = renderDoc({
    markdown: "<!-- toc -->\n\n## 導入\n\n本文\n",
    headingIds: false,
  });
  // 検証
  expect(html).not.toContain("mdmark-toc");
  expect(html).not.toContain("<!--");
  expect(html).toContain("導入");
});
