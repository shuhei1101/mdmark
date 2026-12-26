import { expect, test } from "vitest";
import { findTag, innerHtml } from "../../helpers/html.ts";

/** 折り畳みの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadCollapsible = () =>
  import("../../../../src/shared/collapsible.part.ts");

// 閉じた折り畳みのタイトルを summary の外に配置する（正常系）
test("test_render_collapsible", async () => {
  // 準備
  const { renderCollapsible } = await loadCollapsible();
  // 実行
  const html = renderCollapsible({
    title: "a&lt;b",
    open: false,
    body: "<ol></ol>",
  });
  // 検証
  expect(html).toBe(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">a&lt;b</span></p><details class="mdmark-collapsible"><summary aria-label="a&lt;b"></summary><div class="mdmark-fold-body"><ol></ol></div></details></div>',
  );
});

// 開いた折り畳みは open を持つ（正常系）
test("test_render_collapsible_when_open", async () => {
  // 準備
  const { renderCollapsible } = await loadCollapsible();
  // 実行
  const html = renderCollapsible({ title: "準備", open: true, body: "" });
  // 検証
  expect(html).toContain(
    '<details class="mdmark-collapsible" open><summary aria-label="準備">',
  );
});

// 要素ごとの class を付ける（正常系）
test("test_render_collapsible_when_class_name", async () => {
  // 準備
  const { renderCollapsible } = await loadCollapsible();
  // 実行
  const html = renderCollapsible({
    title: "補足",
    open: false,
    body: "<p>本文</p>",
    detailsClass: "mdmark-alert-details",
    boxClass: "markdown-alert",
    titleClass: "markdown-alert-title",
  });
  // 検証
  expect(
    html.startsWith(
      '<div class="markdown-alert mdmark-fold"><p class="markdown-alert-title mdmark-fold-title">',
    ),
  ).toBe(true);
  expect(html).toContain('<details class="mdmark-alert-details">');
});

// summary の名前を、タグを除いた文字か、指定した文字にする（正常系）
test("test_render_collapsible_when_inline_markup", async () => {
  // 準備
  const { renderCollapsible } = await loadCollapsible();
  const props = {
    title: '前の<a href="a.md">リンク</a>',
    open: false,
    body: "",
  };
  // 実行
  const stripped = renderCollapsible(props);
  const labeled = renderCollapsible({ ...props, label: 'a"b' });
  // 検証
  expect(findTag({ html: stripped, needle: "<summary" })).toBe(
    '<summary aria-label="前のリンク">',
  );
  expect(findTag({ html: labeled, needle: "<summary" })).toBe(
    '<summary aria-label="a&quot;b">',
  );
  for (const html of [stripped, labeled]) {
    expect(innerHtml({ html, needle: "mdmark-label-text" })).toBe(props.title);
  }
});

// 画像の alt を summary の名前に含める（正常系）
test("test_render_collapsible_when_image_title", async () => {
  // 準備
  const { renderCollapsible } = await loadCollapsible();
  const image = '<img src="x.png" alt="重要">';
  // 実行
  const tags = [image, `設定 ${image}`].map((title) =>
    findTag({
      html: renderCollapsible({ title, open: false, body: "" }),
      needle: "<summary",
    }),
  );
  // 検証
  expect(tags).toEqual([
    '<summary aria-label="重要">',
    '<summary aria-label="設定 重要">',
  ]);
});
