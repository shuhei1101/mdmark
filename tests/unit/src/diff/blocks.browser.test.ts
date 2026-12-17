import { afterEach, expect, test, vi } from "vitest";
import { resolveConfig } from "../../../../src/config.ts";
import type * as BlocksModule from "../../../../src/diff/blocks.ts";
import type { DiffRevision, DiffSource } from "../../../../src/diff/source.ts";
import { renderDocument } from "../../../../src/render/index.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { itemsOf } from "../../../checked.ts";
import { unchecked } from "../../../unchecked.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** ブロックの色分けの処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadBlocks = () =>
  loadSource(
    import.meta.glob<typeof BlocksModule>("../../../../src/diff/blocks.ts"),
  );

/** 差分の計算を読み込む（書き換えの見分けに既定の計算を指定する） */
const loadCompute = () => import("../../../../src/diff/compute.ts");

// 新しい順に並べた、後（変更後）と前（変更前）のリビジョン
const REVISIONS: DiffRevision[] = [
  { id: "modified", at: "2026-10-20T02:05:00Z" },
  { id: "original", at: "2026-10-19T07:40:00Z" },
];

/** `content` が受けた引数 */
type ContentCall = { docId: string; revisionId: string };

/** 呼ばれた引数を記録する取り出し元 */
type RecordingSource = DiffSource & {
  revisionsCalls: string[];
  contentCalls: ContentCall[];
};

/** 呼ばれた引数を記録し、リビジョンごとの全文を返却する取り出し元を作る */
const createSource = ({
  override = {},
  revisions = REVISIONS,
}: {
  override?: Partial<DiffSource>;
  revisions?: DiffRevision[];
} = {}): RecordingSource => {
  const revisionsCalls: string[] = [];
  const contentCalls: ContentCall[] = [];
  const texts: Record<string, string> = {
    modified: "# 手引き\n\n後の段落\n",
    original: "# 手引き\n\n前の段落\n",
  };
  return {
    revisionsCalls,
    contentCalls,
    revisions: (docId) => {
      revisionsCalls.push(docId);
      return Promise.resolve(revisions);
    },
    content: (target) => {
      contentCalls.push(target);
      return Promise.resolve(texts[target.revisionId] ?? "");
    },
    ...override,
  };
};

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

/** 前と後の Markdown を描いて色分けし、色分けした後の断片を返却する */
const colorBlocks = async ({
  before: beforeOption,
  after: afterOption,
}: {
  before: string;
  after: string;
}): Promise<DocumentFragment> => {
  const { colorDiffBlocks } = await loadBlocks();
  const before = renderFragment(beforeOption);
  const after = renderFragment(afterOption);
  colorDiffBlocks({
    before: { root: before, markdown: beforeOption },
    after: { root: after, markdown: afterOption },
    segmenter: createSegmenter(),
  });
  return after;
};

/** 断片の HTML を返却する */
const htmlOf = (fragment: DocumentFragment): string => {
  const holder = document.createElement("div");
  holder.append(fragment.cloneNode(true));
  return holder.innerHTML;
};

/** 要素の中の最初の段落の文字を返却する */
const paragraphText = (element: Element): string => {
  return element.querySelector("p")?.textContent ?? "";
};

afterEach(() => {
  vi.restoreAllMocks();
});

// 2 番目を前、1 番目を後にして取り出す（正常系）
test("test_load_diff_pair", async () => {
  // 準備
  const { loadDiffPair } = await loadBlocks();
  const source = createSource();
  // 実行
  const pair = await loadDiffPair({ source, docId: "guide" });
  // 検証
  expect(source.revisionsCalls).toEqual(["guide"]);
  expect(source.contentCalls.map((call) => call.revisionId).sort()).toEqual([
    "modified",
    "original",
  ]);
  expect(source.contentCalls.every((call) => call.docId === "guide")).toBe(
    true,
  );
  expect(pair).toEqual({
    kind: "pair",
    before: "# 手引き\n\n前の段落\n",
    after: "# 手引き\n\n後の段落\n",
  });
});

// リビジョンが 1 つなら本文を取り出さない（正常系）
test("test_load_diff_pair_when_single", async () => {
  // 準備
  const { loadDiffPair } = await loadBlocks();
  const source = createSource({
    override: {},
    revisions: [defined(REVISIONS[0]) satisfies DiffRevision],
  });
  // 実行
  const pair = await loadDiffPair({ source, docId: "guide" });
  // 検証
  expect(pair).toEqual({ kind: "single" });
  expect(source.contentCalls).toEqual([]);
});

// 本文を取り出せなければ failed を返却する（異常系）
test("test_load_diff_pair_when_content_rejected", async () => {
  // 準備
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const { loadDiffPair } = await loadBlocks();
  const error = new Error("本文を返却できない");
  const source = createSource({
    override: {
      content: ({ revisionId }) => {
        if (revisionId === "original") {
          return Promise.reject(error);
        }
        return Promise.resolve("# 手引き\n");
      },
    },
  });
  // 実行
  const pair = await loadDiffPair({ source, docId: "guide" });
  // 検証
  expect(pair).toEqual({ kind: "failed" });
  const args = consoleError.mock.calls.flat();
  expect(args).toContain(error);
  for (const word of ["content", "guide", "original"]) {
    expect(args.some((arg) => String(arg).includes(word))).toBe(true);
  }
});

// 一覧の構造が合わなければ failed を返却する（異常系）
test("test_load_diff_pair_when_revisions_invalid", async () => {
  // 準備
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { loadDiffPair } = await loadBlocks();
  const source = createSource({
    override: {
      revisions: () => Promise.resolve(unchecked<DiffRevision[]>({})),
    },
  });
  // 実行
  const pair = await loadDiffPair({ source, docId: "guide" });
  // 検証
  expect(pair).toEqual({ kind: "failed" });
  expect(source.contentCalls).toEqual([]);
});

// セクションの中身の中のブロックと、リストの項目・表の行を分ける（正常系）
test("test_collect_block_ranges", async () => {
  // 準備
  const { collectBlockRanges } = await loadBlocks();
  const markdown = [
    "# タイトル", // 0
    "", // 1
    "## セクション", // 2
    "", // 3
    "段落", // 4
    "", // 5
    "1. 項目一", // 6
    "1. 項目二", // 7
    "1. 項目三", // 8
    "", // 9
    "| 名前 | 値 |", // 10
    "| --- | --- |", // 11
    "| 行一 | 1 |", // 12
    "| 行二 | 2 |", // 13
  ].join("\n");
  const root = renderFragment(markdown);
  // 実行
  const ranges = collectBlockRanges({ root, lineCount: 14 });
  // 検証
  expect(
    ranges.map((range) => ({
      unit: range.unit,
      start: range.start,
      end: range.end,
    })),
  ).toEqual([
    { unit: "block", start: 0, end: 1 },
    { unit: "block", start: 2, end: 3 },
    { unit: "block", start: 4, end: 5 },
    { unit: "item", start: 6, end: 6 },
    { unit: "item", start: 7, end: 7 },
    { unit: "item", start: 8, end: 9 },
    { unit: "block", start: 10, end: 11 },
    { unit: "row", start: 12, end: 12 },
    { unit: "row", start: 13, end: 13 },
  ]);
  const tags = ranges.map((range) => range.element.tagName.toLowerCase());
  expect(tags.slice(0, 6)).toEqual(["h1", "h2", "p", "li", "li", "li"]);
  expect(tags.slice(7)).toEqual(["tr", "tr"]);
  expect(ranges[6]?.element.matches("table, .mdmark-table")).toBe(true);
  expect(
    ranges.some((range) => range.element.matches(".mdmark-section-body")),
  ).toBe(false);
});

// 追加した・書き換えた段落に追加の色、削除した段落を前の位置に削除の色で差し込む（正常系）
test("test_color_diff_blocks", async () => {
  // 準備
  const before = [
    "# タイトル",
    "",
    "差分を確認する手順です。",
    "",
    "## セクション",
    "",
    "古い注意書きを削除します。",
    "",
    "配布物が届くまで数分かかります。",
    "",
  ].join("\n");
  const after = [
    "# タイトル",
    "",
    "変更を確認する手順です。",
    "",
    "## セクション",
    "",
    "表の列を増やす案をまとめました。",
    "",
  ].join("\n");
  // 実行
  const colored = await colorBlocks({ before, after });
  // 検証: 段落 A と E が追加の色に包まれる
  const adds = [
    ...colored.querySelectorAll('div.mdmark-diff-block[data-kind="add"]'),
  ];
  expect(adds.map(paragraphText)).toEqual([
    "変更を確認する手順です。",
    "表の列を増やす案をまとめました。",
  ]);
  // 検証: 段落 C がセクションの中身の先頭、段落 D が E の直前に削除のブロックで入る
  const dels = [...colored.querySelectorAll('[data-kind="del"]')];
  expect(dels.map(paragraphText)).toEqual([
    "古い注意書きを削除します。",
    "配布物が届くまで数分かかります。",
  ]);
  expect(colored.querySelector("#section-セクション")?.firstElementChild).toBe(
    dels[0],
  );
  expect(adds[1]?.previousElementSibling).toBe(dels[1]);
  // 検証: 書き換えた段落 A の削除は無い
  expect(dels.some((del) => del.textContent.includes("差分を確認する"))).toBe(
    false,
  );
  // 検証: 削除のブロックの中に元の行番号と id が無い
  for (const del of dels) {
    expect(del.hasAttribute("id")).toBe(false);
    expect(del.hasAttribute("data-source-line")).toBe(false);
    expect(del.querySelector("[data-source-line], [id]")).toBeNull();
  }
});

/** 指定した番目の要素が、指定した文字を含み、差分のブロックの class を持つことを確かめる */
const expectDiffBlocks = ({
  elements,
  expected,
}: {
  elements: Element[];
  expected: Array<[number, string]>;
}) => {
  for (const [at, text] of expected) {
    const element = elements[at];
    expect(element?.textContent).toContain(text);
    expect(element?.classList.contains("mdmark-diff-block")).toBe(true);
  }
};

// リストの項目と表の行の単位で色を適用する（正常系）
test("test_color_diff_blocks_when_list_and_table", async () => {
  // 準備: 番号付きリストの番号は全て 1 にして、行の違いを項目の文字だけにする
  const list = (items: string[]) =>
    items.map((item) => `1. ${item}`).join("\n");
  const table = (rows: string[]) =>
    ["| 名前 | 値 |", "| --- | --- |", ...rows].join("\n");
  const before = [
    list(["項目一", "項目二", "項目三", "項目四", "項目五"]),
    "",
    table(["| 行一 | 1 |", "| 行二 | 2 |", "| 行三 | 3 |"]),
    "",
  ].join("\n");
  const after = [
    list(["項目一", "項目二", "項目三", "項目五", "項目六"]),
    "",
    table(["| 行一 | 1 |", "| 更新 | 22 |", "| 行三 | 3 |"]),
    "",
  ].join("\n");
  // 実行
  const colored = await colorBlocks({ before, after });
  // 検証: リストと表そのものは包まれない
  const ol = colored.querySelector("ol");
  const tableElement = colored.querySelector("table");
  expect(ol?.closest(".mdmark-diff-block")).toBeNull();
  expect(tableElement?.closest(".mdmark-diff-block")).toBeNull();
  // 検証: 削除した項目が 3 番目の項目の後ろに削除、追加した項目が追加で、どちらも li に class を持つ
  const items = [...(ol?.querySelectorAll(":scope > li") ?? [])];
  expect(items.map((item) => item.getAttribute("data-kind"))).toEqual([
    null,
    null,
    null,
    "del",
    null,
    "add",
  ]);
  expectDiffBlocks({
    elements: items,
    expected: [
      [3, "項目四"],
      [5, "項目六"],
    ],
  });
  // 検証: 表の 2 行目は削除の行と追加の行がこの順
  const rows = [...(tableElement?.querySelectorAll("tbody > tr") ?? [])];
  expect(rows.map((row) => row.getAttribute("data-kind"))).toEqual([
    null,
    "del",
    "add",
    null,
  ]);
  expectDiffBlocks({
    elements: rows,
    expected: [
      [1, "行二"],
      [2, "更新"],
    ],
  });
});

// 見出しごと削除したセクションを 1 つの削除のブロックにする（正常系）
test("test_color_diff_blocks_when_section_deleted", async () => {
  // 準備
  const before = [
    "## 一",
    "",
    "段落一",
    "",
    "## 二",
    "",
    "段落二の一",
    "",
    "段落二の二",
    "",
    "## 三",
    "",
    "段落三",
    "",
  ].join("\n");
  const after = ["## 一", "", "段落一", "", "## 三", "", "段落三", ""].join(
    "\n",
  );
  // 実行
  const colored = await colorBlocks({ before, after });
  // 検証
  const dels = [...colored.querySelectorAll('[data-kind="del"]')];
  expect(dels).toHaveLength(1);
  const [del] = itemsOf({ list: dels, count: 1 });
  expect(del.querySelector("h2")).not.toBeNull();
  expect(del.querySelectorAll("p")).toHaveLength(2);
  expect(del.querySelector("h2")?.hasAttribute("id")).toBe(false);
  expect(colored.querySelector("#section-一")?.nextElementSibling).toBe(del);
});

// 見出し行を変えて行を削除した表でも、削除した行を差し込む（正常系）
test("test_color_diff_blocks_when_table_header_changed", async () => {
  // 準備
  const table = ({ header, rows }: { header: string; rows: string[] }) =>
    [header, "| --- | --- |", ...rows, ""].join("\n");
  const before = table({
    header: "| 名前 | 値 |",
    rows: ["| a | 1 |", "| b | 2 |", "| c | 3 |"],
  });
  const after = table({
    header: "| 名前 | 数 |",
    rows: ["| a | 1 |", "| c | 3 |"],
  });
  // 実行
  const colored = await colorBlocks({ before, after });
  // 検証: 表が追加のブロックに包まれ、行 a の後ろに行 b が削除の行である
  expect(
    colored.querySelectorAll('div.mdmark-diff-block[data-kind="add"] table'),
  ).toHaveLength(1);
  const rows = [...colored.querySelectorAll("tbody > tr")];
  expect(rows.map((row) => row.getAttribute("data-kind"))).toEqual([
    null,
    "del",
    null,
  ]);
  expect(rows[1]?.textContent).toContain("b");
});

// 1 行の段落だけの文書で、空行の一致に参照されず変えていない段落に色を適用しない（正常系）
test("test_color_diff_blocks_when_one_line_paragraphs", async () => {
  // 準備: 空行どうしが一致する並びと段落 C が一致する並びが同じ長さになる組
  const paragraphs = (texts: string[]) =>
    texts.map((text) => `${text}\n`).join("\n");
  const before = paragraphs(["段落 A", "段落 C", "段落 D"]);
  const after = paragraphs(["段落 A", "段落 B", "段落 C"]);
  // 実行
  const colored = await colorBlocks({ before, after });
  // 検証: 段落 B だけが追加の色に包まれる
  const adds = [
    ...colored.querySelectorAll('div.mdmark-diff-block[data-kind="add"]'),
  ];
  expect(adds.map(paragraphText)).toEqual(["段落 B"]);
  // 検証: 段落 C の後ろに段落 D が削除のブロックで入る
  const dels = [...colored.querySelectorAll('[data-kind="del"]')];
  expect(dels.map(paragraphText)).toEqual(["段落 D"]);
  const paragraphOf = (text: string) =>
    [...colored.querySelectorAll("p")].find(
      (p) => p.textContent === text && p.closest('[data-kind="del"]') === null,
    );
  expect(paragraphOf("段落 C")?.nextElementSibling).toBe(dels[0]);
  // 検証: 段落 A と C は包まれない
  for (const text of ["段落 A", "段落 C"]) {
    expect(paragraphOf(text)?.closest(".mdmark-diff-block")).toBeNull();
  }
});

// 空行だけを追加して段落を 2 つに分けた変更で、分けた後の段落に追加の色を適用する（正常系）
test("test_color_diff_blocks_when_paragraph_split", async () => {
  // 準備
  const before = "段落 X\n段落 Y\n";
  const after = "段落 X\n\n段落 Y\n";
  // 実行
  const colored = await colorBlocks({ before, after });
  // 検証: 分けた後の 2 つの段落が追加の色に包まれる
  const adds = [
    ...colored.querySelectorAll('div.mdmark-diff-block[data-kind="add"]'),
  ];
  expect(adds.map(paragraphText)).toEqual(["段落 X", "段落 Y"]);
  // 検証: 削除のブロックは無い
  expect(colored.querySelectorAll('[data-kind="del"]')).toHaveLength(0);
});

// 空行だけを削除して 2 つの段落を 1 つにつないだ変更で、つないだ段落に追加の色を適用する（正常系）
test("test_color_diff_blocks_when_paragraphs_joined", async () => {
  // 準備
  const before = "段落 X\n\n段落 Y\n";
  const after = "段落 X\n段落 Y\n";
  // 実行
  const colored = await colorBlocks({ before, after });
  // 検証: つないだ段落が追加の色に包まれる
  const adds = [
    ...colored.querySelectorAll('div.mdmark-diff-block[data-kind="add"]'),
  ];
  expect(adds.map(paragraphText)).toEqual(["段落 X\n段落 Y"]);
  // 検証: 削除のブロックは無い
  expect(colored.querySelectorAll('[data-kind="del"]')).toHaveLength(0);
});

// 描いた結果に要素を出さない行が範囲の末尾にあっても、手前に追加した段落だけに色を適用する（正常系）
test("test_color_diff_blocks_when_unrendered_line_follows", async () => {
  // 準備: リンクの参照の定義は描いた結果に要素を出さず、直前のブロックの範囲に入る
  const before = "段落 P\n\n[ref]: https://example.com\n";
  const after = "段落 P\n\n段落 N\n\n[ref]: https://example.com\n";
  // 実行
  const colored = await colorBlocks({ before, after });
  // 検証: 段落 N だけが追加の色に包まれる
  const adds = [
    ...colored.querySelectorAll('div.mdmark-diff-block[data-kind="add"]'),
  ];
  expect(adds.map(paragraphText)).toEqual(["段落 N"]);
  // 検証: 段落 P は包まれない
  const p = [...colored.querySelectorAll("p")].find(
    (element) => element.textContent === "段落 P",
  );
  expect(p?.closest(".mdmark-diff-block")).toBeNull();
});

// 段落の間の空行の数だけを変えた変更では、色を適用しない（正常系）
test("test_color_diff_blocks_when_blank_lines_only", async () => {
  // 準備
  const before = "段落 A\n\n段落 B\n";
  const after = "段落 A\n\n\n段落 B\n";
  const { colorDiffBlocks } = await loadBlocks();
  const beforeRoot = renderFragment(before);
  const afterRoot = renderFragment(after);
  const htmlBefore = htmlOf(afterRoot);
  // 実行
  colorDiffBlocks({
    before: { root: beforeRoot, markdown: before },
    after: { root: afterRoot, markdown: after },
    segmenter: createSegmenter(),
  });
  // 検証
  expect(htmlOf(afterRoot)).toBe(htmlBefore);
});

// 同じ本文なら何も変えない（正常系）
test("test_color_diff_blocks_when_same", async () => {
  // 準備
  const markdown = "# タイトル\n\n段落\n\n## セクション\n\n段落二\n";
  const { colorDiffBlocks } = await loadBlocks();
  const before = renderFragment(markdown);
  const after = renderFragment(markdown);
  const htmlBefore = htmlOf(after);
  // 実行
  colorDiffBlocks({
    before: { root: before, markdown },
    after: { root: after, markdown },
    segmenter: createSegmenter(),
  });
  // 検証
  expect(htmlOf(after)).toBe(htmlBefore);
});

/** Markdown を機能 frontmatter をオンにした設定で描いた中身を、画面に配置する前の断片として返却する */
const renderFrontmatterFragment = (markdown: string): DocumentFragment => {
  const config = resolveConfig({ config: { features: { frontmatter: true } } });
  const template = document.createElement("template");
  template.innerHTML = renderDocument({ markdown, config }).html;
  return template.content;
};

/** 機能 frontmatter をオンにして前と後を描き、元の機能のオン・オフを指定して色分けした後の断片を返却する */
const colorFrontmatterBlocks = async ({
  before: beforeOption,
  after: afterOption,
  frontmatter,
}: {
  before: string;
  after: string;
  frontmatter: boolean;
}): Promise<DocumentFragment> => {
  const { colorDiffBlocks } = await loadBlocks();
  const before = renderFrontmatterFragment(beforeOption);
  const after = renderFrontmatterFragment(afterOption);
  colorDiffBlocks({
    before: { root: before, markdown: beforeOption },
    after: { root: after, markdown: afterOption },
    segmenter: createSegmenter(),
    frontmatter,
  });
  return after;
};

/** 差分のブロックが 1 つだけで、文字を持つ段落が差分のブロックに包まれていないことを確かめる */
const expectParagraphNotColored = ({
  root,
  text,
}: {
  root: DocumentFragment;
  text: string;
}): void => {
  expect(root.querySelectorAll(".mdmark-diff-block")).toHaveLength(1);
  const paragraph = [...root.querySelectorAll("p")].find((p) =>
    p.textContent.includes(text),
  );
  expect(paragraph).toBeDefined();
  expect(paragraph?.closest(".mdmark-diff-block")).toBeNull();
};

// 機能 frontmatter がオフのとき、書き換えたフロントマターを開いた折りたたみで追加の色にして本文の先頭に配置し、削除したフロントマターは削除の色で差し込む（正常系）
test("test_color_diff_blocks_when_frontmatter_changed", async () => {
  // 準備
  const original = "---\ntitle: A\n---\n\n段落 P\n";
  const rewritten = "---\ntitle: B\n---\n\n段落 P\n";
  const removed = "段落 P\n";
  // 実行
  const changed = await colorFrontmatterBlocks({
    before: original,
    after: rewritten,
    frontmatter: false,
  });
  const deleted = await colorFrontmatterBlocks({
    before: original,
    after: removed,
    frontmatter: false,
  });
  // 検証
  const changedFirst = changed.firstElementChild;
  expect(changedFirst?.classList.contains("mdmark-diff-block")).toBe(true);
  expect(changedFirst?.getAttribute("data-kind")).toBe("add");
  const changedDetails = changedFirst?.querySelector(
    "details.mdmark-frontmatter",
  );
  expect(changedDetails?.hasAttribute("open")).toBe(true);
  expect(changedFirst?.textContent).not.toContain("段落 P");
  const deletedFirst = deleted.firstElementChild;
  expect(deletedFirst?.classList.contains("mdmark-diff-block")).toBe(true);
  expect(deletedFirst?.getAttribute("data-kind")).toBe("del");
  expect(deletedFirst?.textContent).toContain("title: A");
  expect(deletedFirst?.textContent).not.toContain("段落 P");
  expectParagraphNotColored({ root: changed, text: "段落 P" });
  expectParagraphNotColored({ root: deleted, text: "段落 P" });
});

// フロントマターが同じとき、機能 frontmatter がオフなら折りたたみを取り除き、オンなら色を適用せずに残す（正常系）
test("test_color_diff_blocks_when_frontmatter_same", async () => {
  // 準備
  const before = "---\ntitle: A\n---\n\n前の段落\n";
  const after = "---\ntitle: A\n---\n\n後の段落\n";
  // 実行
  const hidden = await colorFrontmatterBlocks({
    before,
    after,
    frontmatter: false,
  });
  const shown = await colorFrontmatterBlocks({
    before,
    after,
    frontmatter: true,
  });
  // 検証
  expect(hidden.querySelector("details.mdmark-frontmatter")).toBeNull();
  const shownFirst = shown.firstElementChild;
  expect(shownFirst?.matches("details.mdmark-frontmatter")).toBe(true);
  expect(shownFirst?.closest(".mdmark-diff-block")).toBeNull();
});

// 機能 frontmatter がオンのとき、書き換えたフロントマターは既にある折りたたみを 1 つだけ追加の色で包む（正常系）
test("test_color_diff_blocks_when_frontmatter_shown_and_changed", async () => {
  // 準備
  const before = "---\ntitle: A\n---\n\n段落 P\n";
  const after = "---\ntitle: B\n---\n\n段落 P\n";
  // 実行
  const result = await colorFrontmatterBlocks({
    before,
    after,
    frontmatter: true,
  });
  // 検証
  const details = result.querySelectorAll("details.mdmark-frontmatter");
  expect(details).toHaveLength(1);
  const block = details[0]?.closest(".mdmark-diff-block");
  expect(block?.getAttribute("data-kind")).toBe("add");
  expect(details[0]?.hasAttribute("open")).toBe(false);
});

// 単語を 1 つ書き換えた文は書き換え（正常系）
test("test_is_rewrite", async () => {
  // 準備
  const { isRewrite } = await loadBlocks();
  const { jsdiffEngine } = await loadCompute();
  // 実行
  const rewrite = isRewrite({
    before: "差分を確認する手順です。",
    after: "変更を確認する手順です。",
    segmenter: createSegmenter(),
    engine: jsdiffEngine,
  });
  // 検証
  expect(rewrite).toBe(true);
});

// 別の文は入れ替え（正常系）
test("test_is_rewrite_when_replaced", async () => {
  // 準備
  const { isRewrite } = await loadBlocks();
  const { jsdiffEngine } = await loadCompute();
  // 実行: 共通する単語が句点だけの 2 つの文
  const rewrite = isRewrite({
    before: "配布物が届く。",
    after: "表を増やす。",
    segmenter: createSegmenter(),
    engine: jsdiffEngine,
  });
  // 検証
  expect(rewrite).toBe(false);
});

// 同じ文字がちょうど半分なら書き換え（正常系）
test("test_is_rewrite_when_half", async () => {
  // 準備
  const { isRewrite } = await loadBlocks();
  const { jsdiffEngine } = await loadCompute();
  // 実行: 単語の区切りが無く、1 文字ずつ比べる
  const rewrite = isRewrite({
    before: "abcd",
    after: "abxy",
    segmenter: undefined,
    engine: jsdiffEngine,
  });
  // 検証
  expect(rewrite).toBe(true);
});

// 変えていない・書き換えた・追加した・削除したブロックを行にする（正常系）
test("test_pair_side_by_side", async () => {
  // 準備
  const { pairSideBySide } = await loadBlocks();
  const before = [
    "# 手順",
    "",
    "配布物を読み込んでから文書を描きます。",
    "",
    "古い設定の説明を残します。",
    "",
    "| 列 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "",
  ].join("\n");
  const after = [
    "# 手順",
    "",
    "配布物を読み込んでから差分を描きます。",
    "",
    "| 列 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "",
    "新しい段落を足しました。",
    "",
  ].join("\n");
  // 実行
  const rows = pairSideBySide({
    before: { root: renderFragment(before), markdown: before },
    after: { root: renderFragment(after), markdown: after },
    segmenter: createSegmenter(),
  });
  // 検証
  expect(rows.map((row) => row.kind)).toEqual([
    "same",
    "change",
    "del",
    "same",
    "add",
  ]);
  const text = (html: string | undefined) => {
    const holder = document.createElement("div");
    holder.innerHTML = html ?? "";
    return holder.textContent;
  };
  expect(text(rows[1]?.before)).toContain("文書を描きます");
  expect(text(rows[1]?.after)).toContain("差分を描きます");
  expect(text(rows[2]?.before)).toContain("古い設定の説明");
  expect(rows[2]?.after).toBeUndefined();
  expect(text(rows[4]?.after)).toContain("新しい段落");
  expect(rows[4]?.before).toBeUndefined();
});
