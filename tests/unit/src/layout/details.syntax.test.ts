import { expect, test } from "vitest";
import { innerHtml } from "../../helpers/html.ts";
import { renderDoc } from "../../helpers/render.ts";

/** details の範囲の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDetails = () => import("../../../../src/layout/details.syntax.ts");

// タイトルと開閉を適用する（正常系）
test("test_build_details_ranges", () => {
  // 準備
  const markdown = [
    '<!-- details: {"title": "補足"} -->',
    "",
    "中身 A",
    "",
    "<!-- /details -->",
    "",
    '<!-- details: {"title": "実行の例", "open": true} -->',
    "",
    "中身 B",
    "",
    "<!-- /details -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">補足</span></p><details class="mdmark-collapsible"><summary aria-label="補足"></summary><div class="mdmark-fold-body">',
  );
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">実行の例</span></p><details class="mdmark-collapsible" open><summary aria-label="実行の例"></summary><div class="mdmark-fold-body">',
  );
  const [first, second] = html.split('<div class="mdmark-fold">').slice(1);
  expect(
    innerHtml({ html: first ?? "", needle: "mdmark-fold-body" }),
  ).toContain("中身 A");
  expect(
    innerHtml({ html: second ?? "", needle: "mdmark-fold-body" }),
  ).toContain("中身 B");
});

// 閉じのマーカーが無いと囲まずに警告する（異常系）
test("test_build_details_ranges_when_unclosed", () => {
  // 準備
  const markdown = '<!-- details: {"title": "補足"} -->\n\n段落\n';
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).not.toContain("<details");
  expect(innerHtml({ html, needle: "mdmark-syntax-warning" })).toContain(
    "&lt;!-- /details --&gt;",
  );
  expect(html).toContain("段落");
});

// タイトルと開閉を読み込む（正常系）
test("test_read_details_options", async () => {
  // 準備
  const { readDetailsOptions } = await loadDetails();
  // 実行
  const results = [
    { title: "補足" },
    { title: "実行の例", open: true },
    {},
  ].map((options) => readDetailsOptions(options));
  // 検証
  expect(results).toEqual([
    { title: "補足", open: false },
    { title: "実行の例", open: true },
    { title: "詳細", open: false },
  ]);
});
