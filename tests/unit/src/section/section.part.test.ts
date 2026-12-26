import { expect, test } from "vitest";
import { findTag, innerHtml } from "../../helpers/html.ts";

/** セクションの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSection = () => import("../../../../src/section/section.part.ts");

// 閉じたセクションはボタンを aria-expanded=false にし、中身を hidden=until-found にする（正常系）
test("test_render_section", async () => {
  // 準備
  const { renderSection } = await loadSection();
  // 実行
  const html = renderSection({
    level: 2,
    id: "補足",
    title: "補足",
    open: false,
    toggle: true,
    body: "<p>中身</p>",
  });
  // 検証
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain('data-section="closed" hidden="until-found"');
});

// toggle が false なら中身を隠さず data-section だけに写す（正常系）
test("test_render_section_when_unmounted", async () => {
  // 準備
  const { renderSection } = await loadSection();
  // 実行
  const html = renderSection({
    level: 2,
    id: "補足",
    title: "補足",
    open: false,
    toggle: false,
    body: "<p>中身</p>",
  });
  // 検証
  expect(html).not.toContain("<button");
  expect(html).toContain('data-section="closed"');
  expect(html).not.toMatch(/\shidden\b/);
});

// h1 のセクションも見出しと開閉のボタンを描く（正常系）
test("test_render_section_when_h1", async () => {
  // 準備
  const { renderSection } = await loadSection();
  // 実行
  const html = renderSection({
    level: 1,
    id: "手引き",
    title: "手引き",
    open: true,
    toggle: true,
    body: "<p>中身</p>",
  });
  // 検証
  expect(findTag({ html, needle: "<h1" })).toContain('id="手引き"');
  const heading = innerHtml({ html, needle: "<h1" });
  expect(heading).toContain("mdmark-section-toggle");
  expect(findTag({ html: heading, needle: "mdmark-section-toggle" })).toContain(
    'aria-expanded="true"',
  );
  expect(findTag({ html, needle: 'id="section-手引き"' })).toContain(
    'data-section="open"',
  );
});

// 見出しの ID とアンカーを出さず、中身に鍵を出す（正常系）
test("test_render_section_when_without_heading_id", async () => {
  // 準備
  const { renderSection } = await loadSection();
  const args = {
    level: 2,
    id: "概要",
    title: "概要",
    headingIds: false,
    body: "<p>中身</p>",
  } as const;
  // 実行
  const attached = renderSection({ ...args, bodyId: "mdmark-section-1" });
  const unmounted = renderSection({ ...args, toggle: false });
  // 検証
  for (const html of [attached, unmounted]) {
    expect(findTag({ html, needle: "mdmark-heading" })).not.toContain(" id=");
    expect(html).not.toContain("mdmark-anchor");
    expect(findTag({ html, needle: "mdmark-section-body" })).toContain(
      'data-section-key="section-概要"',
    );
  }
  expect(findTag({ html: attached, needle: "mdmark-section-body" })).toContain(
    ' id="mdmark-section-1"',
  );
  expect(attached).toContain('aria-controls="mdmark-section-1"');
  expect(
    findTag({ html: unmounted, needle: "mdmark-section-body" }),
  ).not.toContain(" id=");
});

// 装飾を持つ見出しの中身を 1 つの要素で包む（正常系）
test("test_render_section_when_inline_markup", async () => {
  // 準備
  const { renderSection } = await loadSection();
  const title = "前の<strong>太字</strong>と<code>code</code>の後";
  const props = { level: 2, id: "s", title, body: "<p>中身</p>" } as const;
  // 実行
  const toggled = renderSection(props);
  const plain = renderSection({ ...props, toggle: false });
  // 検証
  const label = findTag({ html: toggled, needle: "mdmark-label-text" });
  const labelId = /\sid="([^"]+)"/.exec(label)?.[1] ?? "";
  expect(labelId).not.toBe("");
  expect(innerHtml({ html: toggled, needle: "mdmark-label-text" })).toBe(title);
  const heading = findTag({ html: toggled, needle: "<h2" });
  const button = findTag({ html: toggled, needle: "mdmark-section-toggle" });
  for (const tag of [heading, button]) {
    expect(tag).toContain(`aria-labelledby="${labelId}"`);
  }
  const content = innerHtml({ html: toggled, needle: "<h2" });
  expect(
    content.startsWith(
      `${label}${title}</span>${button}</button><a class="mdmark-anchor"`,
    ),
  ).toBe(true);
  expect(plain).not.toContain("mdmark-label-text");
  expect(plain).not.toContain("aria-labelledby");
  expect(plain).toContain(title);
});
