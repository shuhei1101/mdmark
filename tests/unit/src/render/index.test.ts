import { expect, test } from "vitest";
import type { ResolvedConfig } from "../../../../src/config.ts";
import type { MdmarkAlias } from "../../../../src/knowledge/aliases.ts";
import type { MdmarkIndex } from "../../../../src/knowledge/index-shape.ts";
import {
  REPLY_TIME_TEXT,
  STRENGTH_TEXT,
  WARNINGS_MARKDOWN,
  wrapDirective,
} from "../../helpers/diagrams.ts";
import { innerHtml, outerHtml, plainText } from "../../helpers/html.ts";

/** 描画の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadRender = () => import("../../../../src/render/index.ts");

/** 既定を適用した設定を作る */
const resolvedConfig = (
  libraries: ResolvedConfig["libraries"] = {},
): ResolvedConfig => {
  return {
    timeouts: { moduleSec: undefined },
    features: { print: true },
    libraries,
    tooltips: { placement: "top", diagramPlacement: "bottom" },
    syntax: { url: "https://example.test/hl/" },
    htmlScripts: { url: "https://example.test/babel.mjs" },
    mermaid: {
      url: "https://example.test/mermaid.mjs",
      theme: "mdmark",
      themeVariables: {},
    },
    sideToc: { mode: "hover" },
    media: { width: undefined, maxHeight: undefined },
    code: { wrap: false },
    colorTheme: "dev-swiss",
    colorScheme: "auto",
    labels: { paramCopy: "今の値をコピーする" },
    table: {
      pin: "each",
      pinDefault: false,
      longColumnMin: 45,
      columnMaxRatio: 0.8,
    },
    map: {
      node_fit: "height",
      url_state: true,
      kinds: {},
      lines: {},
      packets: { fill: "tinted", palette: "accent" },
    },
  };
};

// 設定を指定しなくても本文の HTML を返却する（正常系）
test("test_render", async () => {
  // 準備
  const { render } = await loadRender();
  // 実行
  const html = render({ markdown: "# 見出し" });
  // 検証
  expect(html).toMatch(/<h1[^>]*>見出し/);
});

// 機能のマーカーを重ねたオン・オフを返却し、マーカーは本文に残さない（正常系）
test("test_render_document", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  // 実行
  const rendered = renderDocument({
    markdown: '<!-- features: {"print": false} -->\n\n段落\n',
    config: resolvedConfig(),
  });
  // 検証
  expect(rendered.features).toEqual({ print: false });
  expect(rendered.html).not.toContain("<!--");
});

// 説明は検査の後に戻し、文書と索引に記載した保留のマーカーの文字は説明に置き換えない（正常系）
test("test_render_document_when_descriptions_held", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const forged = "\u0000mdmark-held-0\u00000\u0000mdmark-held-0\u0000";
  // 実行
  const { html } = renderDocument({
    markdown: `用語と${forged}<script>alert(1)</script>\n`,
    config: { ...resolvedConfig(), features: { glossary: true } },
    index: {
      schema: 2,
      docs: [],
      terms: [
        {
          id: "term",
          term: "用語",
          meaning: `**強調** ${forged} <img src=x onerror=alert(1)> [悪い例](javascript:alert(1))`,
        },
      ],
    },
  });
  // 検証
  expect(html.match(/<strong>強調<\/strong>/g)).toHaveLength(1);
  expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  expect(html).not.toMatch(/<script|<img|href="javascript:|data-mdmark-own/);
  expect(html.match(/mdmark-held-0/g)).toHaveLength(4);
});

// 同じ入力には同じ文字列を返却する（解析器を使い回しても前の呼び出しのマーカーが残らない）（正常系）
test("test_render_document_when_same_input", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const options = {
    markdown:
      '<!-- features: {"print": false} -->\n\n<!-- test-lib: {"items": ["a"]} -->\n\n段落\n',
    config: resolvedConfig({
      "test-lib": { url: "/fixtures/test-lib.js", figure: true },
    }),
  };
  // 実行
  const first = renderDocument(options);
  const second = renderDocument(options);
  // 検証
  expect(second.html).toBe(first.html);
  expect(second.features).toEqual(first.features);
});

// 生の HTML で記載した記法の class・data-*・id を落とし、記法が出したものは残す（正常系）
test("test_render_document_when_raw_html_imitates_syntax", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const markdown = [
    '<div class="mdmark-tabs" data-kind="data"><p id="fig-x">偽り</p></div>',
    "",
    "> [!NOTE]",
    "> 本物",
    "",
  ].join("\n");
  // 実行
  const { html } = renderDocument({ markdown, config: resolveConfig({}) });
  // 検証
  expect(html).toContain("<p>偽り</p>");
  expect(html).not.toContain("mdmark-tabs");
  expect(html).not.toContain("data-kind");
  expect(html).not.toContain('id="fig-x"');
  expect(html).toContain("markdown-alert-note");
  expect(html).not.toContain("data-mdmark-own");
});

// 指定したエイリアスに下線と種類のツールチップを付けた文字列を返却する（正常系）
test("test_render_when_aliases", async () => {
  // 準備
  const { render } = await loadRender();
  const aliases: MdmarkAlias[] = [
    {
      alias_type: "term",
      id: "ws",
      name: "ワークスペース",
      aliases: [],
      description: "話し合いの記録を配置するフォルダ",
    },
    {
      alias_type: "command",
      id: "unit-test",
      name: "単体テスト",
      aliases: [],
      description: "ライブラリ本体の単体テストを実行する",
      command: "npm run test:unit",
    },
  ];
  // 実行
  const html = render({
    markdown: "ワークスペースと単体テストを実行する。\n",
    aliases,
  });
  // 検証
  // 下線の単語の隣に、種類の区分と内容を持つツールチップがある
  expect(html).toMatch(/<span class="mdmark-term"[^>]*>ワークスペース<\/span>/);
  expect(html).toMatch(/<span class="mdmark-term"[^>]*>単体テスト<\/span>/);
  const [, term, command] = html.split('class="mdmark-term-wrap"');
  expect(term).toContain(">用語<");
  expect(term).toContain("話し合いの記録を配置するフォルダ");
  expect(command).toContain(">コマンド<");
  expect(command).toMatch(/<code[^>]*>npm run test:unit<\/code>/);
  expect(command).toMatch(/<button[^>]*type="button"[^>]*>[\s\S]*?コピー/);
  // スクリプトもマーカーの文字も残らない
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<!--");
});

// 設定の部品の文言で操作できる部品のボタンを描く（正常系）
test("test_render_document_when_labels_given", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const markdown = wrapDirective({ directive: "param", json: STRENGTH_TEXT });
  const config = { ...resolveConfig({}), labels: { paramCopy: "コピー" } };
  // 実行
  const { html } = renderDocument({ markdown, config });
  // 検証
  expect(plainText(innerHtml({ html, needle: "mdmark-param-copy" }))).toBe(
    "コピー",
  );
  expect(html).not.toContain("今の値をコピーする");
});

// 記載の警告を場所と種類つきで返却する（正常系）
test("test_collect_warnings", async () => {
  // 準備
  const { collectWarnings, render } = await loadRender();
  const lines = WARNINGS_MARKDOWN.split("\n");
  expect(lines[0]).toBe("<!-- flow -->");
  expect(lines[19]).toBe("<!-- tabz -->");
  expect(lines[21]).toBe('<!-- code: {"highlight": [9]} -->');
  // 実行
  const warnings = collectWarnings({ markdown: WARNINGS_MARKDOWN });
  // 検証
  expect(warnings.map(({ line, kind }) => ({ line, kind }))).toEqual([
    { line: 1, kind: "retired_diagram" },
    { line: 22, kind: "syntax_warning" },
  ]);
  // 本文と項目をつなぐ空白は画面の文字に無いため、空白を除いて比べる
  const text = plainText(render({ markdown: WARNINGS_MARKDOWN })).replace(
    /\s+/g,
    "",
  );
  for (const warning of warnings) {
    expect(text).toContain(warning.message.replace(/\s+/g, ""));
  }
});

// 警告の無い Markdown は空の配列を返却する（正常系）
test("test_collect_warnings_when_clean", async () => {
  // 準備
  const { collectWarnings } = await loadRender();
  const markdown = [
    wrapDirective({ directive: "chart", json: REPLY_TIME_TEXT }),
    '<!-- table: {"kind": "data"} -->',
    "",
    "| 列 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "",
    "<!-- /table -->",
  ].join("\n");
  // 実行
  const warnings = collectWarnings({ markdown });
  // 検証
  expect(warnings).toEqual([]);
});

// 先頭のフロントマターを本文に出さず、後ろのブロックの元の行番号を保つ（正常系）
test("test_render_document_when_frontmatter", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const markdown = "---\ntitle: a\n---\n\n# 見出し";
  // 実行
  const { html } = renderDocument({ markdown, config: resolveConfig({}) });
  // 検証
  expect(html).not.toContain("title: a");
  expect(html).not.toContain("<hr");
  expect(html).not.toContain("<h2");
  expect(html).not.toContain("mdmark-frontmatter");
  expect(html).toMatch(/<h1[^>]* data-source-line="4"/);
});

// 機能がオンなら、本文の先頭に閉じた折りたたみの yaml のコードブロックを配置する（正常系）
test("test_render_document_when_frontmatter_enabled", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const config = resolveConfig({ config: { features: { frontmatter: true } } });
  const markdown = "---\ntitle: a\n---\n\n# 見出し";
  const fenced = "---\nnote: |\n  ```\n  code\n  ```\n---\n\n本文";
  // 実行
  const { html } = renderDocument({ markdown, config });
  const { html: fencedHtml } = renderDocument({ markdown: fenced, config });
  // 検証
  expect(
    html.startsWith('<details class="mdmark-collapsible mdmark-frontmatter"'),
  ).toBe(true);
  const details = html.slice(0, html.indexOf("</details>"));
  expect(details).not.toContain(" open");
  expect(details).toContain("<summary>フロントマター</summary>");
  expect(details).toContain("language-yaml");
  expect(details).toContain("title: a");
  const fencedDetails = fencedHtml.slice(0, fencedHtml.indexOf("</details>"));
  expect(fencedDetails).toContain("code");
  expect(fencedHtml.slice(fencedHtml.indexOf("</details>"))).not.toContain(
    "code",
  );
});

// 参照の表の docs で関連文書の一覧のタイトルを出す（正常系）
test("test_render_document_when_references_docs", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      { id: "arch", path: "arch.md", title: "アーキテクチャ" },
      { id: "api", path: "api.md" },
    ],
  };
  const references = {
    backlinks: { arch: ["api"] },
    glossary: [],
    docs: [
      { id: "arch", path: "arch.md", title: "アーキテクチャ" },
      { id: "api", path: "api.md", title: "公開関数の一覧" },
    ],
  };
  // 実行
  const { html } = renderDocument({
    markdown: "# アーキテクチャ\n\n本文\n",
    config: resolveConfig({}),
    index,
    docId: "arch",
    references,
  });
  // 検証
  expect(outerHtml({ html, needle: "mdmark-backlinks" })).toContain(
    ">公開関数の一覧</a>",
  );
});

// 参照の表が無く索引の文書に title が無いときはファイル名で出す（正常系）
test("test_render_document_when_index_title_missing", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const index: MdmarkIndex = {
    schema: 2,
    docs: [
      { id: "arch", path: "arch.md", title: "アーキテクチャ" },
      { id: "api", path: "api.md", related: ["arch"] },
    ],
  };
  // 実行
  const { html } = renderDocument({
    markdown: "# アーキテクチャ\n\n本文\n",
    config: resolveConfig({}),
    index,
    docId: "arch",
  });
  // 検証
  expect(outerHtml({ html, needle: "mdmark-backlinks" })).toContain(">api</a>");
});

// path を env.path に入れ、エイリアスの行から描く用語集の表のリンク先を描く文書からの相対パスにする（正常系）
test("test_render_document_with_path", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const aliases: MdmarkAlias[] = [
    {
      alias_type: "term",
      row: "terms",
      id: "marker",
      name: "マーカー",
      aliases: [],
      description: "HTML コメントで記載する指定",
      details: [{ title: "a", href: "docs/guide/a.md" }],
    },
  ];
  // 実行
  const { html } = renderDocument({
    markdown: '<!-- glossary: {"alias_row": "terms"} -->\n',
    config: resolvedConfig(),
    aliases,
    path: "docs/guide/用語集.mark.md",
  });
  // 検証
  expect(html).toContain("<table");
  expect(html).toContain('href="a.md"');
});

// 見出しの ID・アンカー・目次を出さず、セクションの鍵を出す（正常系）
test("test_render_document_when_heading_ids_off", async () => {
  // 準備
  const { renderDocument } = await loadRender();
  const { resolveConfig } = await import("../../../../src/config.ts");
  const markdown = [
    "<!-- toc -->",
    "",
    "# 手引き",
    "",
    "## 詳細 {#detail}",
    "",
    "##### 細目",
    "",
    "> ## 引用の見出し",
    "",
    "<!-- tabs -->",
    "",
    "### macOS",
    "",
    "a",
    "",
    "### Windows",
    "",
    "b",
    "",
    "<!-- /tabs -->",
    "",
  ].join("\n");
  const htmlOf = ({
    sections = true,
    ...options
  }: {
    sections?: boolean;
    headingIds?: boolean;
  }) =>
    renderDocument({
      markdown,
      config: resolveConfig({ config: { features: { sections } } }),
      ...options,
    }).html;
  // 実行
  const hidden = htmlOf({ headingIds: false });
  const flat = htmlOf({ headingIds: false, sections: false });
  // 検証
  for (const html of [hidden, flat]) {
    expect(html).not.toMatch(/<h[1-6][^>]* id=/);
    expect(html).not.toContain("mdmark-anchor");
    expect(html).not.toContain("mdmark-toc");
    expect(html).not.toContain("{#detail}");
    expect(html).toContain("mdmark-tabs");
  }
  expect(hidden).toContain('data-section-key="section-手引き"');
  expect(hidden).toContain('data-section-key="section-detail"');
  expect(hidden).not.toMatch(/mdmark-section-body"[^>]* id=/);
  // 実行・検証（指定しない場合と同じ HTML）
  const stable = (html: string) => html.replace(/ data-source-line="\d+"/g, "");
  expect(stable(htmlOf({ headingIds: true }))).toBe(stable(htmlOf({})));
  expect(htmlOf({})).toContain('id="section-detail"');
});

// 真偽値でない指定で投げる（異常系）
test.each([
  { name: "breaks", options: { breaks: "true" } },
  { name: "headingIds", options: { headingIds: 0 } },
  { name: "headingIds", options: { headingIds: null } },
])("test_check_render_flags ($name)", async ({ name, options }) => {
  // 準備
  const { checkRenderFlags } = await loadRender();
  // 実行・検証
  const check = () => {
    checkRenderFlags(options);
  };
  expect(check).toThrow(TypeError);
  expect(check).toThrow(name);
  expect(() => {
    checkRenderFlags({ breaks: undefined, headingIds: false });
    checkRenderFlags({ breaks: true });
  }).not.toThrow();
});
