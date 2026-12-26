import { expect, test } from "vitest";
import { findTag, findTags, innerHtml } from "../../helpers/html.ts";
import { renderDoc } from "../../helpers/render.ts";

// h2 と h3 のセクションを入れ子に囲み、closed のセクションも中身を隠さない（正常系）
test("test_wrap_sections", () => {
  // 準備
  const markdown = [
    "## A",
    "",
    "本文A",
    "",
    "### B",
    "",
    "本文B",
    "",
    "## C",
    "",
    '<!-- section: {"open": false} -->',
    "",
    "本文C",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(innerHtml({ html, needle: 'id="section-a"' })).toContain(
    'id="section-b"',
  );
  expect(innerHtml({ html, needle: 'id="section-a"' })).not.toContain(
    'id="section-c"',
  );
  const closed = findTag({ html, needle: 'id="section-c"' });
  expect(closed).toContain('data-section="closed"');
  expect(closed).not.toMatch(/\shidden\b/);
});

// h1 のセクションも囲み、h2 のセクションをその入れ子にする（正常系）
test("test_wrap_sections_when_h1", () => {
  // 準備
  const markdown = [
    "# 手引き",
    "",
    "手引きの段落",
    "",
    "## 導入",
    "",
    "導入の段落",
    "",
    "# 付録",
    "",
    "付録の段落",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(findTag({ html, needle: '<h1 class="mdmark-heading"' })).toContain(
    'id="手引き"',
  );
  expect(innerHtml({ html, needle: 'id="section-手引き"' })).toContain(
    'id="section-導入"',
  );
  expect(innerHtml({ html, needle: 'id="section-手引き"' })).not.toContain(
    'id="section-付録"',
  );
  expect(html).toContain('id="section-付録"');
});

// sections がオフなら見出しに class を付けず、囲まない（正常系）
test("test_wrap_sections_when_feature_off", () => {
  // 準備
  const markdown = "## A\n\n本文A\n";
  // 実行
  const { html } = renderDoc({ markdown, features: { sections: false } });
  // 検証
  expect(html).not.toContain("mdmark-heading");
  expect(html).not.toContain("mdmark-section-body");
  expect(html).toContain('id="a"');
});

// タブの中身の中で開いたセクションを、その中身の終わりで閉じる（正常系）
test("test_wrap_sections_when_in_tab", () => {
  // 準備
  const markdown = [
    "## 導入",
    "",
    "<!-- tabs -->",
    "",
    "### macOS",
    "",
    "#### macOS の注意",
    "",
    "macOS の段落",
    "",
    "### Windows",
    "",
    "#### Windows の注意",
    "",
    "Windows の段落",
    "",
    "<!-- /tabs -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const tabs = innerHtml({ html, needle: 'class="mdmark-tabs"' });
  const panels = findTags({ html: tabs, needle: 'class="mdmark-tab-panel"' });
  expect(panels).toHaveLength(2);
  expect(tabs.indexOf('id="section-windows-の注意"')).toBeGreaterThan(
    tabs.lastIndexOf('class="mdmark-tab-panel"'),
  );
  expect(
    innerHtml({ html: tabs, needle: 'class="mdmark-tab-panel"' }),
  ).toContain('id="section-macos-の注意"');
  expect(
    innerHtml({ html: tabs, needle: 'class="mdmark-tab-panel"' }),
  ).not.toContain('id="section-windows-の注意"');
  expect(innerHtml({ html, needle: 'id="section-導入"' })).toContain(
    'class="mdmark-tabs"',
  );
});

// 知らないキーは無視し、開いたセクションにする（正常系）
test("test_wrap_sections_when_unknown_key", () => {
  // 準備
  const markdown = '## A\n\n<!-- section: {"state": "hidden"} -->\n\n本文A\n';
  // 実行
  const { html, warnings } = renderDoc({ markdown });
  // 検証
  expect(findTag({ html, needle: 'id="section-a"' })).toContain(
    'data-section="open"',
  );
  expect(html).not.toContain("mdmark-syntax-warning");
  expect(warnings.map((warning) => warning.kind)).toEqual(["unknown_mark_arg"]);
  expect(warnings[0]?.message).toContain("state");
});

// 見出しの ID の代わりに、セクションの鍵を出す（正常系）
test("test_wrap_sections_when_heading_ids_off", () => {
  // 準備・実行
  const { html } = renderDoc({
    markdown: "## A\n\n本文A\n\n### B\n\n本文B\n",
    headingIds: false,
  });
  // 検証
  for (const name of ["h2", "h3"])
    expect(html).toMatch(new RegExp(`<${name} class="mdmark-heading"[^>]*>`));
  expect(html).not.toMatch(/<h[23][^>]* id=/);
  const bodies = findTags({ html, needle: "mdmark-section-body" });
  expect(
    bodies.map((tag) => /data-section-key="([^"]*)"/.exec(tag)?.[1]),
  ).toEqual(["section-a", "section-b"]);
  for (const tag of bodies) expect(tag).not.toMatch(/ id=/);
});
