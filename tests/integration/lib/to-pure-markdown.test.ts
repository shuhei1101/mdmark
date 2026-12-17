import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, inject, test, vi } from "vitest";
import type * as IndexModule from "../../../src/index.ts";
import type { MdmarkFigure } from "../../../src/index.ts";
import { defined } from "../../../src/shared/narrow.logic.ts";
import { chartDefinitionOf, paramDefinitionOf } from "../../definitions.ts";
import { unchecked } from "../../unchecked.ts";
import { INQUIRY_COUNT_TEXT, wrapHtml } from "../../unit/helpers/charts.ts";
import { STRENGTH_TEXT, wrapDirective } from "../../unit/helpers/diagrams.ts";

type Built = Pick<typeof IndexModule, "toPureMarkdown" | "registerExtension">;

/** ビルドした配布物を Node で読み込む */
const loadBuilt = async (): Promise<Built> => {
  const url = pathToFileURL(join(inject("builtRoot"), "dist", "index.js")).href;
  return unchecked(await import(url));
};

/** 目次・番号を付けた表・map の範囲・chart・param・埋め込んだ HTML・script と div の生の HTML を持つ文書 */
const DOCUMENT = [
  "# 手引き",
  "",
  "<!-- toc -->",
  "",
  "## 件数",
  "",
  "窓口ごとの件数は [](#fig-count) のとおり。",
  "",
  '<!-- fig: {"id": "count"} -->',
  "",
  "| 窓口 | 件数 |",
  "| --- | --- |",
  "| メール | 3 |",
  "",
  "## 流れ",
  "",
  "<!-- map -->",
  "",
  "```mermaid",
  "flowchart LR",
  "  a --> b",
  "```",
  "",
  '<!-- map-data: {"version": 1, "notes": {"a": {"annotations": ["n1"]}}} -->',
  "",
  "<!-- /map -->",
  "",
  "## 図",
  "",
  wrapDirective({ directive: "chart", json: INQUIRY_COUNT_TEXT }),
  wrapDirective({ directive: "param", json: STRENGTH_TEXT }),
  wrapHtml({ html: '<div class="box">枠</div>' }),
  "<script>window.__ran = true</script>",
  "",
  '<div class="note">生の HTML</div>',
  "",
].join("\n");

// 記法を持つ文書を純粋な Markdown にし、図を取り除く（正常系）
test("test_normal", async () => {
  // 準備
  const { toPureMarkdown } = await loadBuilt();
  // 実行
  const { markdown, warnings } = await toPureMarkdown({ markdown: DOCUMENT });
  // 検証
  expect(markdown).not.toContain("<!--");
  expect(markdown).not.toMatch(/<script|<div/);
  expect(markdown).toContain("- [件数](#件数)");
  expect(markdown).toContain("- [流れ](#流れ)");
  expect(markdown).toContain("[表 1](#fig-count)");
  expect(markdown).toContain("```mermaid\nflowchart LR\n  a --> b\n```");
  expect(markdown).not.toContain("annotations");
  expect(markdown).not.toContain("images/");
  expect(markdown).not.toContain('"series"');
  expect(markdown).not.toContain('"knob"');
  expect(markdown).not.toContain("枠");
  expect(warnings).toEqual([]);
});

// opts.figure が返す Markdown を図の場所に入れる（正常系（図を置き換える関数を指定する））
test("test_normal_when_figure_given", async () => {
  // 準備
  const { toPureMarkdown } = await loadBuilt();
  const figure = vi.fn(
    (f: MdmarkFigure) => `![${f.kind}](images/figure-${String(f.index)}.svg)`,
  );
  const chart = chartDefinitionOf(INQUIRY_COUNT_TEXT);
  const param = paramDefinitionOf(STRENGTH_TEXT);
  // 実行
  const { markdown } = await toPureMarkdown({
    markdown: DOCUMENT,
    figure,
  });
  // 検証
  expect(figure.mock.calls.map(([f]) => [f.kind, f.index])).toEqual([
    ["chart", 1],
    ["param", 2],
    ["html", 3],
  ]);
  const [chartFigure, paramFigure] = figure.mock.calls.map(([f]) => f);
  expect(chartFigure?.title).toBe(chart.title);
  expect(chartFigure?.legend).toEqual(
    defined(chart.series).map((item) => item.name),
  );
  expect(paramFigure?.title).toBe(param.title);
  expect(paramFigure?.legend).toEqual([
    `今の値（${String(param.knob.value)}）`,
    `既定の値（${String(param.knob.value)}）`,
  ]);
  for (const index of [1, 2, 3]) {
    expect(markdown).toContain(`(images/figure-${String(index)}.svg)`);
  }
});

// 書き出しのフックを持つ拡張はその戻り値に、持たない拡張は取り除く（正常系（拡張のマーカー））
test("test_normal_when_extension_marks", async () => {
  // 準備
  const { toPureMarkdown, registerExtension } = await loadBuilt();
  const load = vi.fn(() => Promise.resolve({ draw: () => {} }));
  registerExtension({
    name: "太字の拡張",
    directive: "pure-bold",
    load,
    toMarkdown: (value) => `**${String(value.options["target"])}**`,
  });
  registerExtension({
    name: "フックの無い拡張",
    directive: "pure-silent",
    load,
  });
  const markdown = [
    "前の段落。",
    "",
    '<!-- pure-bold: {"target": "world"} -->',
    "",
    "<!-- pure-silent -->",
    "",
    "```json",
    '{"hidden": true}',
    "```",
    "",
    "<!-- /pure-silent -->",
    "",
    "後の段落。",
    "",
  ].join("\n");
  // 実行
  const result = await toPureMarkdown({ markdown });
  // 検証
  expect(result.markdown).toContain("**world**");
  expect(result.markdown).not.toContain("hidden");
  expect(result.markdown).not.toContain("<!--");
  expect(result.markdown).toContain("前の段落。");
  expect(result.markdown).toContain("後の段落。");
  expect(result.warnings).toHaveLength(1);
  expect(result.warnings[0]).toContain("フックの無い拡張");
  expect(result.warnings[0]).toContain("5 行目");
  expect(load).not.toHaveBeenCalled();
});

// 範囲のスクリプトを除いた HTML を figure に渡し、警告に入れる（正常系（書き出せない中身を持つ埋め込んだ HTML））
test("test_normal_when_unexportable_contents", async () => {
  // 準備
  const { toPureMarkdown } = await loadBuilt();
  const htmls: string[] = [];
  const markdown = [
    "<!-- html -->",
    "",
    "```html",
    '<div class="box">中身</div>',
    "```",
    "",
    "```ts",
    'export default (el: HTMLElement) => { el.textContent = "書き換え"; };',
    "```",
    "",
    "<!-- /html -->",
    "",
  ].join("\n");
  // 実行
  const result = await toPureMarkdown({
    markdown,
    config: { features: { "html-scripts": true } },
    figure: (f) => {
      htmls.push(f.html);
      return undefined;
    },
  });
  // 検証
  expect(htmls).toHaveLength(1);
  expect(htmls[0]).not.toContain("<script");
  expect(htmls[0]).not.toContain("書き換え");
  expect(htmls[0]).toContain("中身");
  expect(result.warnings).toHaveLength(1);
  expect(result.warnings[0]).toContain("1 行目");
});

// 文字列でない文書は変換せずに TypeError を送出する（異常系）
test("test_error_when_markdown_not_string", async () => {
  // 準備
  const { toPureMarkdown } = await loadBuilt();
  // 実行・検証
  await expect(
    toPureMarkdown({ markdown: unchecked<string>(null) }),
  ).rejects.toBeInstanceOf(TypeError);
});

// 見出しの {#名前} を取り除き、目次のリンク先を名前にする（正常系（見出しの名前））
test("test_normal_when_heading_named", async () => {
  // 準備
  const { toPureMarkdown } = await loadBuilt();
  const document = [
    "<!-- toc -->",
    "",
    "## メモ {#memo-a}",
    "",
    "本文",
    "",
    "## 使用方法",
    "",
  ].join("\n");
  // 実行
  const { markdown } = await toPureMarkdown({ markdown: document });
  // 検証
  const headings = markdown
    .split("\n")
    .filter((line) => line.startsWith("## "));
  expect(headings).toEqual(["## メモ", "## 使用方法"]);
  expect(markdown).not.toContain("{#");
  expect(markdown).toContain("- [メモ](#memo-a)");
  expect(markdown).toContain("- [使用方法](#使用方法)");
});

// compare の範囲のマーカーを取り除き、2 つの名前の見出しと中身を記載した順に残す（正常系（2 つの文を比べる範囲））
test("test_normal_when_compare", async () => {
  // 準備
  const { toPureMarkdown } = await loadBuilt();
  const document = [
    '<!-- compare: {"mode": "side-by-side"} -->',
    "",
    "### 現状",
    "",
    "- 読み込みは 1 回",
    "- 書き込みは 2 回",
    "",
    "### 今後",
    "",
    "- 読み込みは 1 回",
    "- 書き込みは 1 回",
    "",
    "<!-- /compare -->",
    "",
  ].join("\n");
  // 実行
  const { markdown, warnings } = await toPureMarkdown({ markdown: document });
  // 検証
  expect(markdown).not.toContain("<!--");
  const kept = markdown
    .split("\n")
    .filter((line) => line.startsWith("### ") || line.startsWith("- "));
  expect(kept).toEqual([
    "### 現状",
    "- 読み込みは 1 回",
    "- 書き込みは 2 回",
    "### 今後",
    "- 読み込みは 1 回",
    "- 書き込みは 1 回",
  ]);
  expect(warnings).toEqual([]);
});
