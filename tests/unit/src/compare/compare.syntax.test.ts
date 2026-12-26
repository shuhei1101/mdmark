import { expect, test } from "vitest";
import type * as CompareSyntaxModule from "../../../../src/compare/compare.syntax.ts";
import { resolveConfig } from "../../../../src/config.ts";
import { renderDocument } from "../../../../src/render/index.ts";
import { markOf } from "../../../../src/shared/tokens.syntax.ts";
import { parseWithRules } from "../../helpers/core-rules.ts";
import { findTag, findTags, matches, plainText } from "../../helpers/html.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { jsonMark } from "../../helpers/marks.ts";
import { renderDoc } from "../../helpers/render.ts";

/** 2 つの文を比べる範囲を区切る処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadCompare = () =>
  loadSource(
    import.meta.glob<typeof CompareSyntaxModule>(
      "../../../../src/compare/compare.syntax.ts",
    ),
  );

/** マーカーの開きを `open` にして、見出しごとの箇条書きを囲んだ Markdown */
const compareMarkdown = ({
  open,
  headings,
}: {
  open: string;
  headings: string[];
}): string =>
  [
    open,
    "",
    ...headings.flatMap((heading) => [
      `### ${heading}`,
      "",
      `- ${heading}の項目`,
      "",
    ]),
    "<!-- /compare -->",
    "",
  ].join("\n");

// 見出しで 2 つの文に区切って部品にする（正常系）
test("test_build_compare", () => {
  // 準備
  const markdown = compareMarkdown({
    open: "<!-- compare -->",
    headings: ["変更前", "変更後"],
  });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).toContain('<div class="mdmark-compare" data-mode="tabs">');
  expect(
    matches({ text: html, pattern: /class="mdmark-compare-text"/g }),
  ).toHaveLength(2);
  const names = [
    ...html.matchAll(/<p class="mdmark-compare-name">([^<]*)<\/p>/g),
  ].map((match) => match[1]);
  expect(names).toEqual(["変更前", "変更後"]);
  expect(html).not.toContain("<h3");
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 文が 3 つの範囲は記載の警告を出して中身を残す（異常系）
test("test_build_compare_when_three_texts", () => {
  // 準備
  const markdown = compareMarkdown({
    open: "<!-- compare -->",
    headings: ["現状", "今後", "案"],
  });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const warnings = findTags({ html, needle: 'class="mdmark-syntax-warning"' });
  expect(warnings).toHaveLength(1);
  const warning = html.slice(0, html.indexOf("<h3"));
  expect(plainText(warning)).toContain("3");
  expect(html).not.toContain("mdmark-compare");
  expect(matches({ text: html, pattern: /<h3/g })).toHaveLength(3);
});

// 知らない見せ方は記載の警告を出してタブで描く（異常系）
test("test_build_compare_when_unknown_mode", () => {
  // 準備
  const markdown = compareMarkdown({
    open: '<!-- compare: {"mode": "split"} -->',
    headings: ["現状", "今後"],
  });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(
    findTags({ html, needle: 'class="mdmark-syntax-warning"' }),
  ).toHaveLength(1);
  const warning = plainText(html.slice(0, html.indexOf("mdmark-compare")));
  for (const word of ["split", "tabs", "side-by-side", "inline"]) {
    expect(warning).toContain(word);
  }
  expect(findTag({ html, needle: 'class="mdmark-compare"' })).toContain(
    'data-mode="tabs"',
  );
});

// 閉じた折り畳みに入れ、既定の見出しを 2 つの文の名前にする（正常系）
test("test_build_compare_when_collapsed", () => {
  // 準備
  const markdown = compareMarkdown({
    open: '<!-- compare: {"collapse": {"open": false}} -->',
    headings: ["変更前", "変更後"],
  });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">比較（変更前・変更後）</span></p><details class="mdmark-collapsible"><summary aria-label="比較（変更前・変更後）"></summary><div class="mdmark-fold-body"><div class="mdmark-compare"',
  );
  expect(html).not.toContain("mdmark-syntax-warning");
});

// 文ごとの中身の Markdown と開始の行を部品へ指定する（正常系）
test("test_build_compare_when_sources", () => {
  // 準備
  const markdown = [
    "# タイトル",
    "",
    "<!-- compare -->",
    "### 変更前",
    "A & B",
    "### 変更後",
    "C",
    "<!-- /compare -->",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDocument({
    markdown,
    config: resolveConfig({ config: { features: {} } }),
  });
  // 検証
  const texts = findTags({ html, needle: 'class="mdmark-compare-text"' });
  expect(texts).toHaveLength(2);
  expect(texts[0]).toMatch(/data-source="[^"]*A &amp; B[^"]*"/);
  expect(texts[0]).toContain('data-source-line="4"');
  expect(texts[1]).toContain('data-source-line="6"');
});

// マーカーの見せ方と折り畳みを読み込む（正常系）
test("test_read_compare_options", async () => {
  // 準備
  const { readCompareOptions } = await loadCompare();
  // 実行
  const options = readCompareOptions(
    jsonMark({
      name: "compare",
      options: {
        mode: "inline",
        collapse: { open: true, title: "設定の読み込み" },
      },
    }),
  );
  // 検証
  expect(options).toEqual({
    mode: "inline",
    collapse: "open",
    title: "設定の読み込み",
  });
});

// 引数が無ければタブで、折り畳まない（正常系）
test("test_read_compare_options_when_none", async () => {
  // 準備
  const { readCompareOptions } = await loadCompare();
  // 実行
  const options = readCompareOptions(jsonMark({ name: "compare" }));
  // 検証
  expect(options.mode).toBe("tabs");
  expect(options.collapse).toBe("none");
});

/** Markdown の中の最初の `compare` の範囲の中身の最初の位置と閉じの位置を、トークンと一緒に返却する */
const compareRange = (markdown: string) => {
  const tokens = parseWithRules({ markdown, rules: [] });
  const marks = tokens.flatMap((...[token, index]) =>
    markOf(token)?.name === "compare" ? [index] : [],
  );
  return { tokens, from: (marks[0] ?? -1) + 1, to: marks[1] ?? -1 };
};

// 最初に出る見出しの階層だけで区切る（正常系）
test("test_split_compare_texts", async () => {
  // 準備
  const { splitCompareTexts } = await loadCompare();
  const markdown = [
    "<!-- compare -->",
    "",
    "### 変更前",
    "",
    "#### 補足",
    "",
    "前の段落",
    "",
    "### 変更後",
    "",
    "後の段落",
    "",
    "<!-- /compare -->",
    "",
  ].join("\n");
  const { tokens, from, to } = compareRange(markdown);
  // 実行
  const positions = splitCompareTexts({ tokens, from, to });
  // 検証
  expect(positions).toHaveLength(2);
  expect(positions.map((position) => tokens[position]?.type)).toEqual([
    "heading_open",
    "heading_open",
  ]);
  expect(positions.map((position) => tokens[position + 1]?.content)).toEqual([
    "変更前",
    "変更後",
  ]);
});

// 見出しの無い範囲は空（正常系）
test("test_split_compare_texts_when_no_heading", async () => {
  // 準備
  const { splitCompareTexts } = await loadCompare();
  const { tokens, from, to } = compareRange(
    "<!-- compare -->\n\n段落だけ\n\n<!-- /compare -->\n",
  );
  // 実行
  const positions = splitCompareTexts({ tokens, from, to });
  // 検証
  expect(positions).toEqual([]);
});
