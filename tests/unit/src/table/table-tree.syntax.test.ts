import { expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { findTag, findTags, innerHtml, plainText } from "../../helpers/html.ts";
import { renderDoc } from "../../helpers/render.ts";

/** 表のマーカーと見出し・行から、マーカーで囲んだ表の Markdown を作る */
const treeTable = ({
  mark,
  rows,
}: {
  mark: Record<string, unknown>;
  rows: string[];
}): string => {
  return [
    `<!-- table: ${JSON.stringify(mark)} -->`,
    "",
    ...rows,
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
};

/** 階層の表の行の開始タグを、並んだ順に返却する */
const treeRows = (html: string): string[] => {
  return findTags({ html, needle: "mdmark-tree-row" }).filter((tag) =>
    tag.startsWith("<tr"),
  );
};

/** 開始タグの属性の値を返却する（無ければ `undefined`） */
const attr = ({
  tag,
  name,
}: {
  tag: string;
  name: string;
}): string | undefined => {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
};

// 表に無い親の行を補い、行にパスと深さを付ける（正常系）
test("test_decorate_tree_table", () => {
  // 準備
  const markdown = treeTable({
    mark: { kind: "data", tree: { key: { column: "キー" } } },
    rows: [
      "| キー | 説明 |",
      "| --- | --- |",
      "| features.table | 表の機能 |",
      "| features.html | 埋め込んだ HTML の機能 |",
      "| aliases[].id | 別名の ID |",
    ],
  });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const rows = treeRows(html);
  expect(rows.map((tag) => attr({ tag, name: "data-path" }))).toEqual([
    "features",
    "features.table",
    "features.html",
    "aliases[]",
    "aliases[].id",
  ]);
  for (const index of [0, 3]) {
    const classes =
      attr({
        tag: defined(rows[index]) satisfies string,
        name: "class",
      })?.split(/\s+/) ?? [];
    expect(classes).toEqual(
      expect.arrayContaining(["mdmark-tree-row", "is-virtual", "has-children"]),
    );
  }
  expect(
    attr({ tag: defined(rows[4]) satisfies string, name: "data-depth" }),
  ).toBe("1");
  expect(
    attr({ tag: defined(rows[4]) satisfies string, name: "data-parent" }),
  ).toBe("aliases[]");
  expect(findTag({ html, needle: 'class="mdmark-table"' })).toMatch(
    /\sdata-tree="0"/,
  );
});

// 型をバッジとチップにし、必須の列を出さず * にし、既定を囲む（正常系）
test("test_decorate_tree_table_when_columns", () => {
  // 準備
  const markdown = treeTable({
    mark: {
      kind: "data",
      tree: {
        key: { column: "キー" },
        type: { column: "型" },
        required: { column: "必須" },
        default: { column: "既定" },
      },
    },
    rows: [
      "| キー | 型 | 必須 | 既定 | 説明 |",
      "| --- | --- | --- | --- | --- |",
      "| features.table | bool | ✓ | true | 表の機能 |",
      "| aliases[].type | ref \\| custom | | | 別名の種類 |",
    ],
  });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  expect(findTag({ html, needle: "mdmark-type-badge" })).toContain(
    'data-type="bool"',
  );
  const chips = findTags({ html, needle: "mdmark-type-chip" });
  expect(chips).toHaveLength(2);
  const head = innerHtml({ html, needle: "<thead" });
  expect(plainText(head)).not.toContain("必須");
  const required = findTags({ html, needle: "mdmark-tree-required" });
  expect(required).toHaveLength(1);
  const tableRow = innerHtml({ html, needle: 'data-path="features.table"' });
  expect(tableRow).toContain("mdmark-tree-required");
  expect(html).toContain('<span class="mdmark-tree-default">true</span>');
});

/** `tree` の `key` が `キー`、`example.heading` が `設定の見本` の表と、見出し `設定の見本` の下の 2 つのタブを持つ文書 */
const EXAMPLE_DOC = [
  treeTable({
    mark: {
      kind: "data",
      tree: { key: { column: "キー" }, example: { heading: "設定の見本" } },
    },
    rows: [
      "| キー | 説明 |",
      "| --- | --- |",
      "| features.table | 表の機能 |",
      "| aliases[].id | 別名の ID |",
    ],
  }),
  "## 設定の見本",
  "",
  "<!-- tabs -->",
  "",
  "### 最小",
  "",
  "```yaml",
  "features:",
  "  table: true",
  "```",
  "",
  "### エイリアス",
  "",
  "```yaml",
  "aliases:",
  "  - id: terms",
  "```",
  "",
  "<!-- /tabs -->",
  "",
].join("\n");

// 見出しの下のタブを表の下へ移し、見本の行にパスを付ける（正常系）
test("test_link_tree_examples", () => {
  // 準備
  const markdown = EXAMPLE_DOC;
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const layout = innerHtml({ html, needle: 'class="mdmark-tree-layout"' });
  const tableAt = layout.indexOf('class="mdmark-table"');
  const exampleAt = layout.indexOf("mdmark-tree-example");
  expect(tableAt).toBeGreaterThanOrEqual(0);
  expect(exampleAt).toBeGreaterThan(tableAt);
  const example = innerHtml({ html: layout, needle: "mdmark-tree-example" });
  expect(findTag({ html: layout, needle: "mdmark-tree-example" })).toContain(
    'aria-label="見本: 設定の見本"',
  );
  expect(plainText(example)).toContain("最小");
  expect(plainText(example)).toContain("エイリアス");
  const heading = findTag({ html, needle: "<h2" });
  expect(html.indexOf(heading)).toBeGreaterThan(html.indexOf(layout));
  const idLine = findTags({ html: example, needle: "mdmark-yaml-line" }).find(
    (tag) => tag.includes('data-path="aliases[].id"'),
  );
  expect(idLine).toBeDefined();
});

// 見出しが無い `example.heading` は記載の警告にし、見本を配置しない（異常系）
test("test_link_tree_examples_when_heading_missing", () => {
  // 準備
  const markdown = treeTable({
    mark: {
      kind: "data",
      tree: { key: { column: "キー" }, example: { heading: "見本" } },
    },
    rows: ["| キー | 説明 |", "| --- | --- |", "| features.table | 表の機能 |"],
  });
  // 実行
  const { html } = renderDoc({ markdown });
  // 検証
  const warningAt = html.indexOf("mdmark-syntax-warning");
  expect(warningAt).toBeGreaterThanOrEqual(0);
  expect(warningAt).toBeLessThan(html.indexOf("<table"));
  expect(html).not.toContain("mdmark-tree-example");
});
