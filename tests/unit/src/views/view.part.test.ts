import { expect, test } from "vitest";
import { findTag, innerHtml, matches } from "../../helpers/html.ts";

/** ビューの部品の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadView = () => import("../../../../src/views/view.part.ts");

/** 部品設計『ビュー』の Board の引数の列名 */
const COLUMNS = ["タイトル", "状態", "担当"];

/** 部品設計『ビュー』の Board の引数の項目（状態は進行中・未着手・未着手・完了・進行中） */
const ITEMS = [
  ["ビューを描く", "進行中", "佐藤"],
  ["コメントを保存する", "未着手", "鈴木"],
  ["表を絞り込む", "未着手", "佐藤"],
  ["アイコンを決める", "完了", "高橋"],
  ["印刷を修正する", "進行中", ""],
];

/** ボードの列を、見出しから次の列の前までの HTML に分けて返却する */
const splitColumns = (html: string): string[] => {
  return html.split('<div class="mdmark-view-column">').slice(1);
};

// ボードの列を値の出た順に並べ、項目の数を出す（正常系）
test("test_render_view", async () => {
  // 準備
  const { renderView } = await loadView();
  // 実行
  const html = renderView({
    columns: COLUMNS,
    items: ITEMS,
    group: "状態",
    id: "story-view",
  });
  // 検証
  expect(html.startsWith('<div class="mdmark-view">')).toBe(true);
  expect(
    matches({ text: html, pattern: /mdmark-view-column-name">[^<]*/g }).map(
      (name) => name.replace('mdmark-view-column-name">', ""),
    ),
  ).toEqual(["進行中", "未着手", "完了"]);
  expect(
    matches({ text: html, pattern: /mdmark-view-column-count">[^<]*/g }).map(
      (count) => count.replace('mdmark-view-column-count">', ""),
    ),
  ).toEqual(["2", "2", "1"]);
  expect(findTag({ html, needle: "mdmark-view-table" })).toMatch(/\shidden\b/);
  expect(findTag({ html, needle: "mdmark-view-board" })).not.toMatch(
    /\shidden\b/,
  );
});

// 列名と値をエスケープする（正常系）
test("test_render_view_when_values_have_html", async () => {
  // 準備
  const { renderView } = await loadView();
  // 実行
  const html = renderView({
    columns: ["タイトル", "状態"],
    items: [["<b>x</b>", "未着手"]],
    group: "状態",
    id: "story-view",
  });
  // 検証
  expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  expect(html).not.toContain("<b>");
});

// group が無ければ切り替えもボードも配置しない（正常系）
test("test_render_view_when_table_only", async () => {
  // 準備
  const { renderView } = await loadView();
  // 実行
  const html = renderView({
    columns: COLUMNS,
    items: ITEMS.slice(0, 2),
    id: "story-view",
  });
  // 検証
  expect(html).not.toContain("mdmark-view-switch");
  expect(html).not.toContain("mdmark-view-board");
  expect(html).toContain("mdmark-view-table");
});

// ボードのボタンを押せなくする（正常系）
test("test_render_view_switch_when_board_disabled", async () => {
  // 準備
  const { renderViewSwitch } = await loadView();
  // 実行
  const html = renderViewSwitch({ mode: "table", boardDisabled: "w1" });
  // 検証
  const board = findTag({ html, needle: 'data-mode="board"' });
  const table = findTag({ html, needle: 'data-mode="table"' });
  expect(board).toMatch(/\sdisabled\b/);
  expect(board).toContain('aria-describedby="w1"');
  expect(table).toContain('aria-pressed="true"');
  expect(board).toContain('aria-pressed="false"');
});

// 既定・上書き・対応に無い値のアイコンを参照する（正常系）
test("test_render_view_board_icons", async () => {
  // 準備
  const { renderViewBoard, VIEW_ICON_PATHS } = await loadView();
  // 実行
  const html = renderViewBoard({
    columns: ["タイトル", "状態"],
    items: [
      ["項目 1", "未着手"],
      ["項目 2", "完了"],
      ["項目 3", "受付"],
    ],
    group: 1,
    icons: { 完了: "archive" },
  });
  // 検証
  const heads = splitColumns(html).map((column) =>
    innerHtml({ html: column, needle: "mdmark-view-column-head" }),
  );
  expect(heads).toHaveLength(3);
  expect(heads[0]).toContain(VIEW_ICON_PATHS["circle-dashed"]);
  expect(heads[0]).not.toContain(VIEW_ICON_PATHS["circle-dot"]);
  expect(heads[1]).toContain(VIEW_ICON_PATHS["archive"]);
  expect(heads[1]).not.toContain(VIEW_ICON_PATHS["circle-check"]);
  expect(heads[2]).toContain(VIEW_ICON_PATHS["circle"]);
  expect(heads[2]).not.toContain(VIEW_ICON_PATHS["circle-dashed"]);
});

// 空の値の列を項目に出さない（正常系）
test("test_render_view_board_when_empty_value", async () => {
  // 準備
  const { renderViewBoard } = await loadView();
  // 実行
  const html = renderViewBoard({
    columns: COLUMNS,
    items: [["印刷を修正する", "進行中", ""]],
    group: 1,
    icons: {},
  });
  // 検証
  const card = innerHtml({ html, needle: "mdmark-view-card" });
  expect(card).toContain("印刷を修正する");
  expect(card).not.toContain("<dt>担当</dt>");
});

/** 状態が未着手・進行中・完了の 3 件 */
const KEYED_ITEMS = [
  ["設計", "未着手", "佐藤"],
  ["実装", "進行中", "鈴木"],
  ["確認", "完了", "田中"],
];

/** カードの `aria-current="true"` と行の `aria-selected="true"` を持つ開始タグの `data-key` を、タグの名前ごとに返却する */
const selectedKeys = (html: string): string[] => {
  return matches({
    text: html,
    pattern: /<(li\b[^>]*aria-current|tr\b[^>]*aria-selected)="true"[^>]*>/g,
  }).map(
    (tag) => `${tag.slice(1, 3)}:${/data-key="([^"]*)"/.exec(tag)?.[1] ?? ""}`,
  );
};

// 選択中の項目をボードのカードと表形式の行で示す（正常系）
test("test_render_view_when_selected", async () => {
  // 準備
  const { renderView } = await loadView();
  // 実行
  const html = renderView({
    columns: COLUMNS,
    items: KEYED_ITEMS,
    group: "状態",
    keys: ["T1", "T2", "T3"],
    selected: "T2",
    id: "story-view",
  } satisfies Parameters<typeof renderView>[0]);
  // 検証
  expect(selectedKeys(html).sort()).toEqual(["li:T2", "tr:T2"]);
});

// keys に無い selected は選択中を出さない（正常系）
test("test_render_view_when_selected_unknown", async () => {
  // 準備
  const { renderView } = await loadView();
  // 実行
  const html = renderView({
    columns: COLUMNS,
    items: KEYED_ITEMS,
    group: "状態",
    keys: ["T1", "T2", "T3"],
    selected: "X",
    id: "story-view",
  } satisfies Parameters<typeof renderView>[0]);
  // 検証
  expect(html).not.toContain("aria-selected");
  expect(html).not.toContain("aria-current");
});

// cardSlots のカードは中身を描かず差し込む場所だけを持つ（正常系）
test("test_render_view_board_when_card_slots", async () => {
  // 準備
  const { renderViewBoard } = await loadView();
  const base = {
    columns: COLUMNS,
    items: KEYED_ITEMS,
    group: 1,
    icons: {},
    keys: ["T1", "T2", "T3"],
  };
  // 実行
  const slots = renderViewBoard({
    ...base,
    cardSlots: true,
  } satisfies Parameters<typeof renderViewBoard>[0]);
  const plain = renderViewBoard(base);
  // 検証
  const cards = matches({ text: slots, pattern: /<li\b[^>]*>[\s\S]*?<\/li>/g });
  expect(cards).toHaveLength(3);
  for (const card of cards) {
    const inner = card.replace(/^<li\b[^>]*>/, "").replace(/<\/li>$/, "");
    expect(inner).toMatch(
      /^<div class="mdmark-view-card-body" data-key="T\d"><\/div>$/,
    );
  }
  expect(slots).not.toContain("mdmark-view-card-title");
  expect(slots).not.toContain("<dl");
  const heads = (html: string) =>
    matches({ text: html, pattern: /mdmark-view-column-(name|count)">[^<]*/g });
  expect(heads(slots)).toEqual(heads(plain));
});

/** ボードの列の名前を並びの順に返却する */
const columnNames = (html: string): string[] => {
  return matches({
    text: html,
    pattern: /mdmark-view-column-name">[^<]*/g,
  }).map((name) => name.replace('mdmark-view-column-name">', ""));
};

/** ボードの列の件数を並びの順に返却する */
const columnCounts = (html: string): string[] => {
  return matches({
    text: html,
    pattern: /mdmark-view-column-count">[^<]*/g,
  }).map((count) => count.replace('mdmark-view-column-count">', ""));
};

// viewSwitch と filterDrawer が false のときは切り替えと絞り込みを出さない（正常系）
test("test_render_view_when_no_controls", async () => {
  // 準備
  const { renderView } = await loadView();
  // 実行
  const html = renderView({
    columns: COLUMNS,
    items: ITEMS,
    group: "状態",
    mode: "board",
    filters: [{ column: 2, kind: "select" }],
    viewSwitch: false,
    filterDrawer: false,
    id: "story-view",
  } satisfies Parameters<typeof renderView>[0]);
  // 検証
  expect(html).not.toContain("mdmark-view-switch");
  expect(html).not.toMatch(/class="mdmark-filter( [^"]*)?"/);
  expect(findTag({ html, needle: "mdmark-view-board" })).not.toMatch(
    /\shidden\b/,
  );
  expect(findTag({ html, needle: "mdmark-view-table" })).toMatch(/\shidden\b/);
});

// sortOrder を列の位置に替えて表の data-sort-order に入れる（正常系）
test("test_render_view_when_sort_order", async () => {
  // 準備: 部品設計『ビュー』の状態 TableSortOrder の引数
  const { renderView } = await loadView();
  // 実行
  const html = renderView({
    columns: COLUMNS,
    items: ITEMS,
    group: "状態",
    mode: "table",
    id: "story-view",
    sortOrder: { 状態: { 未着手: 1, 進行中: 2, 完了: 3 } },
  } satisfies Parameters<typeof renderView>[0]);
  // 検証
  const table = findTag({ html, needle: 'class="mdmark-table"' });
  expect(table).toContain(
    `data-sort-order="${JSON.stringify({ 1: { 未着手: 1, 進行中: 2, 完了: 3 } }).replaceAll('"', "&quot;")}"`,
  );
});

// order の順に列を並べ、0 件の列と文言を出す（正常系）
test("test_render_view_board_when_ordered", async () => {
  // 準備
  const { renderViewBoard } = await loadView();
  const base = { columns: COLUMNS, items: ITEMS, group: 1, icons: {} };
  type Props = Parameters<typeof renderViewBoard>[0];
  // 実行
  const withEmpty = renderViewBoard({
    ...base,
    order: ["未着手", "保留", "進行中", "確認待ち", "完了"],
    columnEmptyText: { 保留: "保留中の項目はありません" },
  } satisfies Props);
  const withExtra = renderViewBoard({
    ...base,
    order: ["完了"],
  } satisfies Props);
  const duplicated = renderViewBoard({
    ...base,
    order: ["完了", "未着手", "完了"],
  } satisfies Props);
  // 検証
  expect(columnNames(withEmpty)).toEqual([
    "未着手",
    "保留",
    "進行中",
    "確認待ち",
    "完了",
  ]);
  expect(columnCounts(withEmpty)).toEqual(["2", "0", "2", "0", "1"]);
  const columns = splitColumns(withEmpty);
  expect(columns[1]).toContain(
    '<p class="mdmark-view-column-empty">保留中の項目はありません</p>',
  );
  expect(columns[3]).toContain('<p class="mdmark-view-column-empty"></p>');
  expect(columns[3]).not.toContain("mdmark-view-card");
  expect(columnNames(withExtra)).toEqual(["完了", "進行中", "未着手"]);
  expect(columnNames(duplicated)).toEqual(["完了", "未着手", "進行中"]);
});

// stacked と dragScroll をボードの属性にする（正常系）
test("test_render_view_board_when_stacked_and_drag_scroll", async () => {
  // 準備
  const { renderViewBoard } = await loadView();
  const base = { columns: COLUMNS, items: ITEMS, group: 1, icons: {} };
  // 実行
  const on = renderViewBoard({
    ...base,
    stacked: true,
    dragScroll: true,
  } satisfies Parameters<typeof renderViewBoard>[0]);
  const off = renderViewBoard(base);
  // 検証
  const board = findTag({ html: on, needle: "mdmark-view-board" });
  expect(board).toMatch(/class="mdmark-view-board[^"]*\bis-stacked\b/);
  expect(board).toMatch(/\sdata-drag-scroll\b/);
  const plain = findTag({ html: off, needle: "mdmark-view-board" });
  expect(plain).not.toContain("is-stacked");
  expect(plain).not.toContain("data-drag-scroll");
});

/** 末尾の要素の差し込む場所の開始タグ */
const footerSlots = (html: string): string[] =>
  matches({
    text: html,
    pattern: /<div class="mdmark-view-column-footer"[^>]*><\/div>/g,
  });

// 指定した件数と、末尾の要素の差し込む場所を列ごとに出す（正常系）
test("test_render_view_board_when_board_columns", async () => {
  // 準備
  const { renderViewBoard } = await loadView();
  const base = {
    columns: COLUMNS,
    items: [
      ["ビューを描く", "進行中", "佐藤"],
      ["コメントを保存する", "未着手", "鈴木"],
      ["表を絞り込む", "未着手", "佐藤"],
    ],
    group: 1,
    icons: {},
    order: ["未着手", "進行中", "保留"],
  };
  type Props = Parameters<typeof renderViewBoard>[0];
  // 実行
  const counts = renderViewBoard({
    ...base,
    boardColumns: { 未着手: { count: 1234 }, 保留: { count: 0 } },
  } satisfies Props);
  const footers = renderViewBoard({
    ...base,
    boardColumns: {
      未着手: { count: 1234, footer: true },
      保留: { footer: true },
      中止: { footer: true },
    },
  } satisfies Props);
  const escaped = renderViewBoard({
    ...base,
    items: [["値の確認", '"<b>', "佐藤"]],
    order: [],
    boardColumns: { '"<b>': { footer: true } },
  } satisfies Props);
  // 検証
  expect(columnCounts(counts)).toEqual(["1,234", "1", "0"]);
  expect(footerSlots(counts)).toEqual([]);
  expect(columnNames(footers)).toEqual(["未着手", "進行中", "保留"]);
  const [todo, doing, hold] = splitColumns(footers);
  expect(todo).toContain(
    '</ul><div class="mdmark-view-column-footer" data-column="未着手"></div></div>',
  );
  expect(footerSlots(doing ?? "")).toEqual([]);
  expect(hold).toContain(
    '</p><div class="mdmark-view-column-footer" data-column="保留"></div></div>',
  );
  expect(footerSlots(escaped)).toEqual([
    '<div class="mdmark-view-column-footer" data-column="&quot;&lt;b&gt;"></div>',
  ]);
});

// boardColumns を省くと、HTML を変えない（正常系）
test("test_render_view_board_when_no_board_columns", async () => {
  // 準備
  const { renderViewBoard } = await loadView();
  const base = {
    columns: COLUMNS,
    items: [...ITEMS, ["名前の確認", "constructor", "佐藤"]],
    group: 1,
    icons: {},
  };
  // 実行
  const omitted = renderViewBoard(base);
  const empty = renderViewBoard({
    ...base,
    boardColumns: {},
  } satisfies Parameters<typeof renderViewBoard>[0]);
  // 検証
  expect(empty).toBe(omitted);
  expect(omitted).not.toContain("mdmark-view-column-footer");
  expect(columnCounts(omitted)).toEqual(["2", "2", "1", "1"]);
});
