import { expect, test } from "vitest";
import type * as RowsModule from "../../../../src/compare/rows.ts";
import { resolveConfig } from "../../../../src/config.ts";
import { jsdiffEngine } from "../../../../src/diff/compute.ts";
import { renderDocument } from "../../../../src/render/index.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 2 つの文を向かい合う組にする処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadRows = () =>
  loadSource(
    import.meta.glob<typeof RowsModule>("../../../../src/compare/rows.ts"),
  );

/** 単語の区切り（本番の `mount` と同じ） */
const createSegmenter = (): Intl.Segmenter => {
  return new Intl.Segmenter("ja", { granularity: "word" });
};

/** Markdown を既定の設定で描いた中身を、画面に配置する前の断片として返却する（元の行番号を残す） */
const renderFragment = (markdown: string): DocumentFragment => {
  const config = resolveConfig({ config: { features: {} } });
  const template = document.createElement("template");
  template.innerHTML = renderDocument({ markdown, config }).html;
  return template.content;
};

/** Markdown を描いた中身から、セレクタに該当する最初の要素を返却する */
const renderElement = ({
  markdown,
  selector,
}: {
  markdown: string;
  selector: string;
}): HTMLElement => {
  const element = renderFragment(markdown).querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`要素が無い: ${selector}`);
  }
  return element;
};

/** HTML の文字列を要素の並びにする */
const parse = (html: string | undefined): HTMLElement => {
  const holder = document.createElement("div");
  holder.innerHTML = html ?? "";
  return holder;
};

/** 読み上げない空きの行を除いた行の `data-kind` の並び */
const kindsOf = (lines: Iterable<Element>): Array<string | null> => {
  return [...lines]
    .filter((line) => line.getAttribute("aria-hidden") !== "true")
    .map((line) => line.getAttribute("data-kind"));
};

/** 項目の箇条書きの Markdown */
const list = (items: string[]): string =>
  `${items.map((text) => `- ${text}`).join("\n")}\n`;

/** 変更前は 3 項目、変更後は 2 項目めを書き換え、3 項目めを削除し、末尾に 1 項目を追加した箇条書き */
const LIST_BEFORE = list(["読み込みは 1 回", "書き込みは 2 回", "保存は手動"]);
const LIST_AFTER = list(["読み込みは 1 回", "書き込みは 1 回", "通知を出す"]);

/** 5 行の yaml のコードブロック（3 行めの値を `third` にする） */
const yamlBlock = (third: string): string =>
  ["```yaml", "a: 1", "b: 2", `c: ${third}`, "d: 4", "e: 5", "```", ""].join(
    "\n",
  );

/** 3 行の表（2 行めの値を `second` にする） */
const tableBlock = (second: string): string =>
  [
    "| 列 | 値 |",
    "| --- | --- |",
    "| x | 1 |",
    `| y | ${second} |`,
    "| z | 3 |",
    "",
  ].join("\n");

// 書き換えたリストを項目の組にする（正常系）
test("test_pair_compare_rows", async () => {
  // 準備
  const { pairCompareRows } = await loadRows();
  // 実行
  const rows = pairCompareRows({
    before: { root: renderFragment(LIST_BEFORE), markdown: LIST_BEFORE },
    after: { root: renderFragment(LIST_AFTER), markdown: LIST_AFTER },
    segmenter: createSegmenter(),
  });
  // 検証
  expect(rows.map((row) => row.kind)).toEqual(["same", "change", "del", "add"]);
  expect(rows.every((row) => row.unit === "block")).toBe(true);
});

// 書き換えたコードブロックと表を行の単位にする（正常系）
test("test_pair_compare_rows_when_code_and_table", async () => {
  // 準備
  const { pairCompareRows } = await loadRows();
  const before = `${yamlBlock("3")}\n${tableBlock("2")}`;
  const after = `${yamlBlock("30")}\n${tableBlock("20")}`;
  // 実行
  const rows = pairCompareRows({
    before: { root: renderFragment(before), markdown: before },
    after: { root: renderFragment(after), markdown: after },
    segmenter: createSegmenter(),
  });
  // 検証
  const line = rows.find((row) => row.kind === "change" && row.unit === "line");
  const row = rows.find((row) => row.kind === "change" && row.unit === "row");
  expect(line?.merged).toBeDefined();
  expect(row?.merged).toBeDefined();
});

// 同じ 2 つの文は全て same にする（正常系）
test("test_pair_compare_rows_when_identical", async () => {
  // 準備
  const { pairCompareRows } = await loadRows();
  const markdown = "同じ段落です。\n";
  // 実行
  const rows = pairCompareRows({
    before: { root: renderFragment(markdown), markdown },
    after: { root: renderFragment(markdown), markdown },
    segmenter: createSegmenter(),
  });
  // 検証
  expect(rows).toHaveLength(1);
  expect(rows[0]?.kind).toBe("same");
});

// 書き換え・削除・追加の項目を組にする（正常系）
test("test_pair_list_items", async () => {
  // 準備
  const { pairListItems } = await loadRows();
  // 実行
  const rows = pairListItems({
    before: renderElement({ markdown: LIST_BEFORE, selector: "ul" }),
    after: renderElement({ markdown: LIST_AFTER, selector: "ul" }),
    segmenter: createSegmenter(),
    engine: jsdiffEngine,
  });
  // 検証
  expect(rows.map((row) => row.kind)).toEqual(["same", "change", "del", "add"]);
  const texts = rows.map((row) => [
    parse(row.before).textContent?.trim(),
    parse(row.after).textContent?.trim(),
  ]);
  expect(texts).toEqual([
    ["読み込みは 1 回", "読み込みは 1 回"],
    ["書き込みは 2 回", "書き込みは 1 回"],
    ["保存は手動", ""],
    ["", "通知を出す"],
  ]);
  for (const html of rows.flatMap((row) => [row.before, row.after])) {
    if (html === undefined) {
      continue;
    }
    const holder = parse(html);
    expect(holder.children).toHaveLength(1);
    expect(holder.firstElementChild?.tagName).toBe("UL");
    expect(holder.querySelectorAll("li")).toHaveLength(1);
  }
});

// コードブロックは変えた行だけに data-kind を付ける（正常系）
test("test_pair_code_lines", async () => {
  // 準備
  const { pairCodeLines } = await loadRows();
  // 実行
  const row = pairCodeLines({
    before: renderElement({ markdown: yamlBlock("3"), selector: "pre" }),
    after: renderElement({ markdown: yamlBlock("30"), selector: "pre" }),
    engine: jsdiffEngine,
  });
  // 検証
  expect(row.kind).toBe("change");
  expect(row.unit).toBe("line");
  const before = parse(row.before);
  const after = parse(row.after);
  const merged = parse(row.merged);
  const linesOf = (holder: HTMLElement) =>
    holder.querySelectorAll(".mdmark-code-line");
  const blanksOf = (holder: HTMLElement) =>
    holder.querySelectorAll('.mdmark-code-line[aria-hidden="true"]');
  expect(kindsOf(linesOf(before))).toEqual([null, null, "del", null, null]);
  expect(blanksOf(before)).toHaveLength(1);
  expect(kindsOf(linesOf(after))).toEqual([null, null, "add", null, null]);
  expect(blanksOf(after)).toHaveLength(1);
  const mergedKinds = [...linesOf(merged)].map((line) =>
    line.getAttribute("data-kind"),
  );
  expect(mergedKinds).toHaveLength(6);
  expect(mergedKinds.indexOf("del")).toBeGreaterThanOrEqual(0);
  expect(mergedKinds.indexOf("del")).toBeLessThan(mergedKinds.indexOf("add"));
  expect(blanksOf(merged)).toHaveLength(0);
  for (const holder of [before, after, merged]) {
    const pre = holder.querySelector("pre");
    expect(pre?.classList.contains("mdmark-code-lines")).toBe(true);
    expect(pre?.classList.contains("mdmark-code-signs")).toBe(true);
  }
});

// 表は変えた行だけに data-kind を付ける（正常系）
test("test_pair_table_rows", async () => {
  // 準備
  const { pairTableRows } = await loadRows();
  // 実行
  const row = pairTableRows({
    before: renderElement({ markdown: tableBlock("2"), selector: "table" }),
    after: renderElement({ markdown: tableBlock("20"), selector: "table" }),
    engine: jsdiffEngine,
  });
  // 検証
  expect(row.kind).toBe("change");
  expect(row.unit).toBe("row");
  const rowsOf = (html: string | undefined) =>
    parse(html).querySelectorAll("tbody > tr");
  expect(kindsOf(rowsOf(row.before))).toEqual([null, "del", null]);
  expect(kindsOf(rowsOf(row.after))).toEqual([null, "add", null]);
  const mergedKinds = [...rowsOf(row.merged)].map((tr) =>
    tr.getAttribute("data-kind"),
  );
  expect(mergedKinds).toHaveLength(4);
  expect(mergedKinds.indexOf("del")).toBeGreaterThanOrEqual(0);
  expect(mergedKinds.indexOf("del")).toBeLessThan(mergedKinds.indexOf("add"));
});
