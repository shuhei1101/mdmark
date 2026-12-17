import { beforeEach, expect, test, vi } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { unchecked } from "../../../unchecked.ts";
import {
  createFakeEngine,
  FAKE_ELEMENTS,
  type FakeNode,
  fakeH,
  findNodes,
  installH,
  pressButton,
  textOf,
} from "./fake-engine.ts";

/** 返答を描くモジュール（実装が無い間は各テストが個別に失敗する） */
const loadReply = () => import("../../../../src/mdmark-style/reply.tsx");

/** 共通スタイルの色のモジュール */
const loadTokens = () => import("../../../../src/shared/style-tokens.logic.ts");

/** 設定ファイルの既定のパス */
const CONFIG = "/home/u/.config/mdmark-style/settings.yaml";

/** 全ての部品がオンの設定 */
const ALL_PARTS = {
  table: true,
  heading: true,
  callout: true,
  code: true,
  fold: true,
  terms: true,
  hover_card: true,
  footnote: true,
  row_detail: true,
  steps: true,
  tree: true,
  inline: true,
  stack: true,
  figure: true,
};

/** `next(e)` の代わりに返却する、元の描画の参照 */
const ENGINE_NODE = { type: "engine", ref: 1 };

/** 返答の描画の入力を作る */
const replyEvent = ({
  text,
  requestId = "r1",
}: {
  text: string;
  requestId?: string;
}) => ({
  component: "AssistantMessage" as const,
  props: { text, isFirstOfReply: true },
  surface: "terminal" as const,
  viewport: { columns: 80 },
  requestId,
});

/** ブロックを描く文脈を作る */
const contextOf = ({
  $,
  overrides = {},
}: {
  $: ReturnType<typeof createFakeEngine>;
  overrides?: Record<string, unknown>;
}) => ({
  elements: FAKE_ELEMENTS,
  surface: "terminal" as const,
  columns: 80,
  theme: "dark",
  blockKey: "r1:hash",
  parts: ALL_PARTS,
  marks: [],
  ui: $.ui,
  ...overrides,
});

/** 3 列で 1 行の幅が 60 の表のブロック */
const WIDE_TABLE = {
  kind: "table" as const,
  line: 1,
  table: {
    kind: "default" as const,
    header: ["名前", "説明", "備考"],
    rows: [
      ["a".repeat(10), "word ".repeat(6).trim(), "note ".repeat(4).trim()],
    ],
    align: ["left" as const, "left" as const, "left" as const],
  },
};

beforeEach(() => {
  installH();
});

// 返答を対象にしない設定（正常系）
test("test_render_reply_when_disabled", async () => {
  // 準備
  const { renderReply } = await loadReply();
  const $ = createFakeEngine({
    files: { [CONFIG]: "global:\n  targets: [user]\n" },
  });
  const next = vi.fn(() => Promise.resolve(ENGINE_NODE));
  // 実行
  const node = await renderReply({
    $,
    e: replyEvent({ text: "## 見出し" }),
    next,
  });
  // 検証
  expect(node).toBe(ENGINE_NODE);
});

// 上限を超える木は元の描画に任せる（正常系）
test("test_render_reply_when_over_limit", async () => {
  // 準備
  const { renderReply } = await loadReply();
  const $ = createFakeEngine();
  const next = vi.fn(() => Promise.resolve(ENGINE_NODE));
  const rows = Array.from(
    { length: 10_000 },
    (...[_, i]) => `| ${String(i)} | x |`,
  );
  const text = ["| a | b |", "| --- | --- |", ...rows].join("\n");
  // 実行
  const node = await renderReply({ $, e: replyEvent({ text }), next });
  // 検証
  expect(node).toBe(ENGINE_NODE);
});

// 設定ファイルを読めない（異常系）
test("test_render_reply_when_settings_broken", async () => {
  // 準備
  const { renderReply } = await loadReply();
  const $ = createFakeEngine({ files: { [CONFIG]: "global: [" } });
  const next = vi.fn(() => Promise.resolve(ENGINE_NODE));
  // 実行
  const node = await renderReply({ $, e: replyEvent({ text: "## a" }), next });
  // 検証
  expect(node).toBe(ENGINE_NODE);
  expect($.ui.log).toHaveBeenCalledTimes(1);
  expect($.ui.log).toHaveBeenCalledWith(expect.stringContaining(CONFIG), {
    to: "debug",
  });
});

// 狭い端末ではセルを折り返す（正常系）
test("test_render_block_table", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const { displayWidth } = await import(
    "../../../../src/mdmark-style/table-layout.ts"
  );
  const $ = createFakeEngine();
  // 実行
  const node = renderBlock({
    block: WIDE_TABLE,
    context: contextOf({ $, overrides: { columns: 40 } }),
  });
  // 検証
  const lines = findNodes({ node, match: (n) => n.type === "Text" }).map(
    textOf,
  );
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    expect(displayWidth(line)).toBeLessThanOrEqual(40);
  }
  expect(findNodes({ node, match: (n) => "overflowX" in n.props })).toEqual([]);
});

// デスクトップ版は横にスクロールする（正常系）
test("test_render_block_table_when_desktop", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const $ = createFakeEngine();
  // 実行
  const node = renderBlock({
    block: WIDE_TABLE,
    context: contextOf({ $, overrides: { columns: 40, surface: "desktop" } }),
  });
  // 検証
  const scrolled = findNodes({
    node,
    match: (n) => n.props["overflowX"] === "scroll",
  });
  expect(scrolled).toHaveLength(1);
  const rowLine = findNodes({ node, match: (n) => n.type === "Text" })
    .map(textOf)
    .filter((line) => line.includes("aaaaaaaaaa"))
    .sort((...[a, b]) => b.length - a.length)[0];
  expect(rowLine).toContain("word word word word word word");
  expect(rowLine).toContain("note note note note");
});

// コードブロックを背景の面で描き、コピーボタンを付ける（正常系）
test("test_render_block_code", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const $ = createFakeEngine();
  const block = {
    kind: "code" as const,
    line: 1,
    code: {
      lang: "ts",
      title: "a.ts",
      lineNumbers: false,
      lines: [
        { text: "const a = 1", mark: "++" as const },
        { text: "const b = 2" },
      ],
    },
  };
  // 実行
  const node = renderBlock({ block, context: contextOf({ $ }) });
  // 検証
  expect(
    findNodes({
      node,
      match: (n) => n.type === "Box" && "backgroundColor" in n.props,
    }),
  ).not.toEqual([]);
  expect(textOf(node)).toContain("a.ts");
  expect(textOf(node)).toContain("ts");
  const [button] = findNodes({
    node,
    match: (n) => n.type === "Button" && n.props["label"] === "コピー",
  });
  expect(button).toBeDefined();
  await pressButton(button);
  expect($.ui.copy).toHaveBeenCalledWith(
    expect.objectContaining({ text: "const a = 1\nconst b = 2" }),
  );
});

// 注意書きを縦線とラベルで描く（正常系）
test("test_render_block_callout", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const { styleColor } = await loadTokens();
  const $ = createFakeEngine();
  const block = {
    kind: "callout" as const,
    line: 1,
    callout: {
      type: "WARNING",
      closed: false,
      body: [{ kind: "markdown" as const, line: 2, markdown: "注意の文" }],
    },
  };
  // 実行
  const node = renderBlock({ block, context: contextOf({ $ }) });
  // 検証
  const color = styleColor({ name: "calloutWarning", theme: "dark" });
  const bar = findNodes({
    node,
    match: (n) => n.type === "Text" && textOf(n).includes("┃"),
  });
  expect(bar[0]?.props["color"]).toBe(color);
  const label = findNodes({
    node,
    match: (n) => n.type === "Text" && textOf(n) === "WARNING",
  });
  expect(label[0]?.props).toEqual(
    expect.objectContaining({ bold: true, color }),
  );
});

/** 用語 `WS` の一致を作る */
const wsMark = ({ line, start }: { line: number; start: number }) => ({
  line,
  start,
  end: start + 2,
  title: "WS",
  description: "ワークスペース",
  footnote: 1,
});

/** 下線を付けた Text の文字 */
const underlined = (node: unknown) =>
  findNodes({
    node: unchecked<FakeNode>(node),
    match: (n) => n.type === "Text" && n.props["underline"] === true,
  }).map(textOf);

// 注意書きの中の用語に下線を付ける（正常系）
test("test_render_block_when_term_in_callout", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const { splitBlocks } = await import(
    "../../../../src/mdmark-style/blocks.ts"
  );
  const $ = createFakeEngine();
  const [block] = splitBlocks({
    text: ["> [!NOTE]", "> WS を作る"].join("\n"),
    parts: ALL_PARTS,
  });
  // 実行
  const node = renderBlock({
    block: defined(block) satisfies NonNullable<typeof block>,
    context: contextOf({
      $,
      overrides: { marks: [wsMark({ line: 2, start: 2 })] },
    }),
  });
  // 検証
  expect(underlined(node)).toEqual(["WS"]);
});

// 行内のマーカーの後ろの用語に下線を付ける（正常系）
test("test_render_block_when_term_after_inline_marker", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const { splitBlocks } = await import(
    "../../../../src/mdmark-style/blocks.ts"
  );
  const $ = createFakeEngine();
  const [block] = splitBlocks({ text: "a <!-- x --> WS", parts: ALL_PARTS });
  // 実行
  const node = renderBlock({
    block: defined(block) satisfies NonNullable<typeof block>,
    context: contextOf({
      $,
      overrides: { marks: [wsMark({ line: 1, start: 13 })] },
    }),
  });
  // 検証
  expect(underlined(node)).toEqual(["WS"]);
});

// 閉じた範囲を押すと開く（正常系）
test("test_render_fold", async () => {
  // 準備
  const { renderFold } = await loadReply();
  const $ = createFakeEngine();
  const context = contextOf({ $ });
  const body = () => fakeH("Text", null, "中身");
  const draw = () =>
    renderFold({ key: "fold-test-1", title: "用語", body, context });
  // 実行
  const closed = unchecked<FakeNode>(draw());
  const [button] = findNodes({
    node: closed,
    match: (n) => n.type === "Button",
  });
  await pressButton(button);
  const opened = unchecked<FakeNode>(draw());
  // 検証
  expect(button?.props["label"]).toBe("▸ 用語");
  expect(textOf(closed)).not.toContain("中身");
  expect(
    findNodes({ node: opened, match: (n) => n.type === "Button" })[0]?.props[
      "label"
    ],
  ).toBe("▾ 用語");
  expect(textOf(opened)).toContain("中身");
  expect($.ui.invalidate).toHaveBeenCalledTimes(1);
  expect($.ui.invalidate).toHaveBeenCalledWith("ui.render");
});

// 同じ返答の別のブロックの範囲は状態を共有しない（正常系）
test("test_render_fold_when_other_block", async () => {
  // 準備
  const { renderReply } = await loadReply();
  const $ = createFakeEngine();
  const next = vi.fn(() => Promise.resolve(ENGINE_NODE));
  const blockOf = (word: string) =>
    [
      `<!-- details: ${word} -->`,
      "",
      `${word}の中身`,
      "",
      "<!-- /details -->",
    ].join("\n");
  const first = replyEvent({ text: blockOf("一つ目"), requestId: "same" });
  const second = replyEvent({ text: blockOf("二つ目"), requestId: "same" });
  // 実行
  const drawnFirst = await renderReply({ $, e: first, next });
  const [button] = findNodes({
    node: drawnFirst,
    match: (n) => n.type === "Button",
  });
  await pressButton(button);
  const againFirst = await renderReply({ $, e: first, next });
  const againSecond = await renderReply({ $, e: second, next });
  // 検証
  expect(textOf(againFirst)).toContain("一つ目の中身");
  expect(textOf(againSecond)).not.toContain("二つ目の中身");
});

// 大きさを数える（正常系）
test("test_count_tree", async () => {
  // 準備
  const { countTree } = await loadReply();
  const node = fakeH(
    "Box",
    null,
    fakeH("Text", null, "ab"),
    fakeH("Text", null, "c"),
  );
  // 実行・検証
  expect(countTree(node)).toEqual({
    nodes: 3,
    depth: 2,
    chars: 3,
    over: false,
  });
});

// 深さの上限を超える（正常系）
test("test_count_tree_when_deep", async () => {
  // 準備
  const { countTree } = await loadReply();
  let node: FakeNode = fakeH("Text", null, "x");
  for (let i = 0; i < 33; i += 1) {
    node = fakeH("Box", null, node);
  }
  // 実行・検証
  expect(countTree(node).over).toBe(true);
});

/** 2 列の表のブロック */
const tableOf = ({
  rows,
  extra = {},
}: {
  rows: string[][];
  extra?: Record<string, unknown>;
}) => ({
  kind: "table" as const,
  line: 1,
  table: {
    kind: "default" as const,
    header: ["名前", "値"],
    rows,
    align: ["left" as const, "left" as const],
    ...extra,
  },
});

// 表の番号と行の詳細の Button（正常系）
test("test_render_block_table_when_figure_and_detail", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const $ = createFakeEngine();
  const block = tableOf({
    rows: [
      ["りんご", "10"],
      ["みかん", "2"],
    ],
    extra: {
      figure: 1,
      details: [
        {
          row: 0,
          body: [
            { kind: "markdown" as const, line: 6, markdown: "青森県から届く" },
          ],
        },
      ],
    },
  });
  // 実行
  const node = renderBlock({ block, context: contextOf({ $ }) });
  // 検証
  const text = textOf(node);
  expect(text).toContain("表 1");
  expect(text.indexOf("表 1")).toBeLessThan(text.indexOf("名前"));
  const [button] = findNodes({
    node,
    match: (n) => n.type === "Button" && textOf(n).includes("[ ▸ ]"),
  });
  expect(button).toBeDefined();
  const toggleAt = text.indexOf("[ ▸ ]");
  expect(toggleAt).toBeGreaterThan(text.indexOf("名前"));
  expect(toggleAt).toBeLessThan(text.indexOf("りんご"));
  expect(text).not.toContain("青森県から届く");
});

// 行内の記法を含む段落は Text で描く（正常系）
test("test_render_block_when_inline_marks", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const { styleColor } = await loadTokens();
  const $ = createFakeEngine();
  const block = {
    kind: "markdown" as const,
    line: 1,
    markdown: "状態は `badge:green:完了` です",
  };
  // 実行
  const node = renderBlock({ block, context: contextOf({ $ }) });
  // 検証
  expect(findNodes({ node, match: (n) => n.type === "Markdown" })).toEqual([]);
  const badges = findNodes({
    node,
    match: (n) =>
      n.type === "Text" &&
      n.props["backgroundColor"] ===
        styleColor({ name: "accentGreenBg", theme: "dark" }),
  });
  expect(badges.map((badge) => textOf(badge).trim())).toEqual(["完了"]);
  expect(textOf(node)).not.toContain("badge:");
});

// 表のセルと見出しの行内の記法を描く（正常系）
test("test_render_block_table_when_inline_marks", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const { styleColor } = await loadTokens();
  const $ = createFakeEngine();
  const borders = (node: unknown) =>
    findNodes({
      node: unchecked<FakeNode>(node),
      match: (n) => n.type === "Text" && textOf(n).includes("─"),
    }).map(textOf);
  // 実行
  const node = renderBlock({
    block: tableOf({ rows: [["a", "`badge:green:完了`"]] }),
    context: contextOf({ $ }),
  });
  const plain = renderBlock({
    block: tableOf({ rows: [["a", "abcdef"]] }),
    context: contextOf({ $ }),
  });
  const heading = renderBlock({
    block: {
      kind: "heading" as const,
      line: 1,
      heading: { level: 2 as const, text: "`kbd:Ctrl+C` で止める" },
    },
    context: contextOf({ $ }),
  });
  // 検証
  const badges = findNodes({
    node,
    match: (n) =>
      n.type === "Text" &&
      n.props["backgroundColor"] ===
        styleColor({ name: "accentGreenBg", theme: "dark" }),
  });
  expect(badges.map(textOf)).toEqual([" 完了 "]);
  expect(textOf(node)).not.toContain("badge:");
  expect(borders(node)).toEqual(borders(plain));
  const keys = findNodes({
    node: heading,
    match: (n) =>
      n.type === "Text" && n.props["bold"] === true && textOf(n) === "[Ctrl]",
  });
  expect(keys).toHaveLength(1);
});

// 折り返した行にも行の詳細の Button を描く（正常系）
test("test_render_block_table_when_detail_row_wrapped", async () => {
  // 準備
  const { renderBlock } = await loadReply();
  const $ = createFakeEngine();
  const block = tableOf({
    rows: [["word ".repeat(8).trim(), "10"]],
    extra: {
      details: [
        {
          row: 0,
          body: [
            { kind: "markdown" as const, line: 5, markdown: "折り返しの詳細" },
          ],
        },
      ],
    },
  });
  const context = contextOf({
    $,
    overrides: { columns: 24, blockKey: "r1:wrapped" },
  });
  // 実行
  const closed = renderBlock({ block, context });
  const [button] = findNodes({
    node: closed,
    match: (n) => n.type === "Button" && textOf(n).includes("[ ▸ ]"),
  });
  await pressButton(button);
  const opened = renderBlock({ block, context });
  // 検証
  expect(
    findNodes({ node: closed, match: (n) => n.type === "Text" }).filter((n) =>
      textOf(n).includes("word"),
    ).length,
  ).toBeGreaterThan(1);
  expect(button).toBeDefined();
  expect(textOf(closed)).not.toContain("折り返しの詳細");
  expect(textOf(opened)).toContain("折り返しの詳細");
});
