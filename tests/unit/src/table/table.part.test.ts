import { expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type { TableOptions } from "../../../../src/table/table.part.ts";
import { unchecked } from "../../../unchecked.ts";
import {
  findTag,
  findTags,
  innerHtml,
  outerHtml,
  plainText,
  startTags,
} from "../../helpers/html.ts";

/** 表の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadTable = () => import("../../../../src/table/table.part.ts");

/** 部品の HTML の `tr` を、現れた順に返却する */
const rowsOf = (html: string): string[] => {
  return html.match(/<tr\b[\s\S]*?<\/tr>/g) ?? [];
};

/** 中身の差し込みインターフェースの処理を読み込む */
const loadOwn = () => import("../../../../src/shared/own.logic.ts");

/** lucide のアイコンの中身（`<svg>` の中）を返却する */
const iconBody = async (
  name: "circle-alert" | "code-xml" | "table" | "check",
): Promise<string> => {
  const { iconSvg } = await import("../../../../src/shared/icons.part.ts");
  return innerHtml({ html: iconSvg(name), needle: "<svg" });
};

// 囲みに種類・機能・絞り込みを属性で持たせる（正常系）
test("test_render_table", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const { SLOT_MARKER } = await loadOwn();
  // 実行
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    filters: [{ column: 0, kind: "select" }],
    body: SLOT_MARKER,
  });
  // 検証
  expect(
    html.startsWith(
      '<div class="mdmark-table" data-kind="data" data-features="sort pin filter" data-filter="0:select">',
    ),
  ).toBe(true);
  expect(innerHtml({ html, needle: 'class="mdmark-table-scroll"' })).toContain(
    SLOT_MARKER,
  );
});

// 閉じた表は折り畳みに入れる（正常系）
test("test_render_table_when_closed", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const { SLOT_MARKER } = await loadOwn();
  // 実行
  const html = renderTable({
    features: [],
    collapse: "closed",
    rowCount: 3,
    body: SLOT_MARKER,
  });
  // 検証
  expect(html).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">表（3 行）</span></p><details class="mdmark-table-details"><summary aria-label="表（3 行）"></summary><div class="mdmark-fold-body">',
  );
  expect(findTag({ html, needle: "<details" })).not.toMatch(/\sopen\b/);
});

// 適用した絞り込みに合わない行を隠し、一致する行が無ければ通知の行を出す（正常系）
test("test_render_table_when_filtered", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const html = renderTable({
    kind: "data",
    features: ["filter"],
    columns: ["名前", "値"],
    rows: [
      ["a", "1"],
      ["b", "2"],
    ],
    filters: [{ column: 1, kind: "text" }],
    filterValues: [{ column: 1, text: "存在しない" }],
  });
  // 検証
  const body = innerHtml({ html, needle: "<tbody" });
  const rows = body.match(/<tr\b[^>]*>/g) ?? [];
  const empty = rows.filter((row) => row.includes("mdmark-table-empty"));
  const dataRows = rows.filter((row) => !row.includes("mdmark-table-empty"));
  expect(dataRows).toHaveLength(2);
  for (const row of dataRows) {
    expect(row).toMatch(/\shidden\b/);
  }
  expect(empty).toHaveLength(1);
  expect(empty[0]).not.toMatch(/\shidden\b/);
  expect(body).toContain("一致する行がありません");
});

// 囲みに隠す列と集計する列を属性で持たせる（正常系）
test("test_render_table_when_feature_attributes", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const { SLOT_MARKER } = await loadOwn();
  // 実行
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter", "columns", "total"],
    hide: [1],
    totals: [{ column: 2, calc: "sum" }],
    body: SLOT_MARKER,
  });
  // 検証
  const wrapper = findTag({ html, needle: 'class="mdmark-table"' });
  expect(wrapper).toContain('data-hide="1"');
  expect(wrapper).toContain('data-total="2:sum"');
  expect(html).not.toContain("mdmark-table-bar");
  expect(html).not.toContain('class="mdmark-table-menu');
  expect(html).not.toContain("mdmark-table-total");
});

// 5 つの機能の状態を描く（正常系）
test("test_render_table_when_all_features", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const html = renderTable({
    kind: "data",
    features: [
      "sort",
      "pin",
      "filter",
      "count",
      "columns",
      "total",
      "copy",
      "rowlink",
    ],
    columns: ["名前", "説明", "数量"],
    rows: [
      ["なつめ", "描画を速くする", "12"],
      ["かりん", "印刷を修正する", "8"],
      ["ざくろ", "描画の崩れを修正する", "5"],
    ],
    hide: [1],
    totals: [{ column: 2, calc: "sum" }],
    rowIds: ["なつめ", "かりん", "ざくろ"],
    targetRow: 1,
  });
  // 検証: 表の上のバーが無く、表のメニューのボタンを横のスクロールの外に配置する
  expect(html).not.toContain("mdmark-table-bar");
  const scroll = outerHtml({ html, needle: 'class="mdmark-table-scroll"' });
  expect(scroll).not.toContain("mdmark-table-menu");
  const button = findTag({ html, needle: 'class="mdmark-table-menu' });
  expect(button).toContain(
    'aria-label="表のメニュー・1 列を非表示（3 / 3 件）"',
  );
  const menu = outerHtml({ html, needle: "mdmark-table-menu-panel" });
  expect(plainText(menu)).toContain("3 / 3 件を表示");
  expect(menu).toContain('data-action="settings"');
  expect(menu).toContain('data-action="copy"');
  // 検証: 最も右の見えている列の見出しのセルにボタンの余白を取る
  const headCells = findTags({
    html: innerHtml({ html, needle: "<thead" }),
    needle: "<th",
  });
  expect(headCells[2]).toContain("mdmark-th-menu-space");
  expect(headCells[0]).not.toContain("mdmark-th-menu-space");
  // 検証: 隠した説明の列の見出し・セル・集計のセル
  const head = innerHtml({ html, needle: "<thead" });
  expect(findTags({ html: head, needle: "<th" })[1]).toMatch(/\shidden\b/);
  const body = innerHtml({ html, needle: "<tbody" });
  const bodyRows = rowsOf(body).filter(
    (row) => !row.includes("mdmark-table-empty"),
  );
  expect(bodyRows).toHaveLength(3);
  for (const row of bodyRows) {
    expect(findTags({ html: row, needle: "<td" })[1]).toMatch(/\shidden\b/);
  }
  const foot = innerHtml({ html, needle: "<tfoot" });
  expect(findTags({ html: foot, needle: "<td" })[1]).toMatch(/\shidden\b/);
  expect(foot).toContain("合計");
  expect(foot).toContain("25");
  // 検証: 各行の id と行へのリンク、2 行目だけ強調
  const ids = bodyRows.map(
    (row) => /\sid="([^"]*)"/.exec(findTag({ html: row, needle: "<tr" }))?.[1],
  );
  expect(ids).toEqual(["なつめ", "かりん", "ざくろ"]);
  for (const [index, row] of bodyRows.entries()) {
    expect(findTag({ html: row, needle: "mdmark-row-anchor" })).toContain(
      `href="#${String(ids[index])}"`,
    );
    const targeted = /\sdata-target\b/.test(
      findTag({ html: row, needle: "<tr" }),
    );
    expect(targeted).toBe(index === 1);
  }
});

// 件数とテーブル設定とコピーの項目を持つ表のメニューを返却する（正常系）
test("test_render_table_menu", async () => {
  // 準備
  const { renderTableMenu } = await loadTable();
  // 実行
  const { button, menus } = renderTableMenu({
    id: "t1",
    features: ["count", "columns", "copy"],
    labels: ["名前", "説明", "更新日"],
    shown: 2,
    total: 3,
    hiddenColumns: [1],
  });
  // 検証: 表のメニューのボタン
  const tag = findTag({ html: button, needle: 'class="mdmark-table-menu' });
  expect(tag).toContain('aria-expanded="false"');
  expect(tag).toContain('title="表のメニュー"');
  expect(tag).toContain('aria-label="表のメニュー・1 列を非表示（2 / 3 件）"');
  expect(tag).toContain('data-state="idle"');
  expect(tag).toContain("is-active");
  expect(tag).not.toContain("aria-haspopup");
  expect(
    plainText(outerHtml({ html: button, needle: "mdmark-table-tool-badge" })),
  ).toBe("1");
  expect(plainText(button).replace("1", "").trim()).toBe("");
  // 検証: 表のメニュー
  const panel = findTag({ html: menus, needle: "mdmark-table-menu-panel" });
  expect(panel).toContain('role="group"');
  expect(panel).toContain('aria-label="表のメニュー"');
  expect(panel).toMatch(/\shidden\b/);
  expect(
    plainText(outerHtml({ html: menus, needle: "mdmark-table-count" })),
  ).toBe("2 / 3 件を表示");
  const items = findTags({ html: menus, needle: "mdmark-table-menu-item" });
  expect(items.map((item) => /data-action="([^"]*)"/.exec(item)?.[1])).toEqual([
    "settings",
    "copy",
  ]);
  // 検証: テーブル設定のパネル
  expect(
    findTag({ html: menus, needle: 'class="mdmark-table-settings"' }),
  ).toMatch(/\shidden\b/);
  const eyes = findTags({ html: menus, needle: "mdmark-table-settings-eye" });
  expect(eyes).toHaveLength(3);
  expect(eyes[0]).toMatch(/\sdisabled\b/);
  expect(eyes[1]).not.toMatch(/\sdisabled\b/);
  // 検証: コピーの形式のメニュー
  expect(findTag({ html: menus, needle: 'aria-label="コピーの形式"' })).toMatch(
    /\shidden\b/,
  );
  const formats = findTags({ html: menus, needle: "data-format=" });
  expect(
    formats.map((item) => /data-format="([^"]*)"/.exec(item)?.[1]),
  ).toEqual(["markdown", "tsv"]);
});

// コピーできなかったボタンを返却する（正常系）
test("test_render_table_menu_when_copy_failed", async () => {
  // 準備
  const { renderTableMenu } = await loadTable();
  // 実行
  const { button, menus } = renderTableMenu({
    id: "t1",
    features: ["copy"],
    labels: ["名前", "説明"],
    shown: 2,
    total: 2,
    hiddenColumns: [],
    copyState: "failed",
  });
  // 検証
  const tag = findTag({ html: button, needle: 'class="mdmark-table-menu' });
  expect(tag).toContain('data-state="failed"');
  expect(tag).toContain('aria-label="表のメニュー"');
  expect(button).toContain(await iconBody("circle-alert"));
  expect(menus).not.toContain("mdmark-table-count");
  expect(menus).not.toContain('data-action="settings"');
  expect(menus).not.toContain('class="mdmark-table-settings"');
});

// 集計の項目とメニューを表のメニューの中に返却し、隠している計算の数をスクリーンリーダー向けの名前に加える（正常系）
test("test_render_table_menu_when_totals", async () => {
  // 準備
  const { renderTableMenu } = await loadTable();
  // 実行
  const { button, menus } = renderTableMenu({
    id: "t1",
    features: ["total"],
    labels: ["名前", "数量", "単価"],
    shown: 3,
    total: 3,
    hiddenColumns: [],
    totals: ["sum", "avg", "count"],
    shownTotals: ["sum"],
    openTotals: true,
  });
  // 検証: 表のメニューのボタンと表のメニュー
  expect(
    findTag({ html: button, needle: 'class="mdmark-table-menu' }),
  ).toContain('aria-expanded="true"');
  const panel = outerHtml({ html: menus, needle: "mdmark-table-menu-panel" });
  expect(
    findTag({ html: panel, needle: "mdmark-table-menu-panel" }),
  ).not.toMatch(/\shidden\b/);
  // 検証: 集計の項目
  const item = findTag({ html: panel, needle: 'data-action="totals"' });
  expect(item).toContain("is-active");
  expect(item).toContain('aria-expanded="true"');
  expect(outerHtml({ html: panel, needle: 'data-action="totals"' })).toContain(
    "（2 件を非表示にしています）",
  );
  // 検証: 集計のメニューは表のメニューの中にある
  const submenu = findTag({ html: panel, needle: 'aria-label="表示する集計"' });
  expect(submenu).toContain("mdmark-table-submenu");
  expect(submenu).not.toMatch(/\shidden\b/);
  const checkboxes = findTags({ html: panel, needle: 'type="checkbox"' });
  expect(checkboxes.map((tag) => /value="([^"]*)"/.exec(tag)?.[1])).toEqual([
    "sum",
    "avg",
    "count",
  ]);
  expect(checkboxes.map((tag) => /\schecked\b/.test(tag))).toEqual([
    true,
    false,
    false,
  ]);
});

// コピーの形式のメニューを表のメニューの中に開いて返却する（正常系）
test("test_render_table_menu_when_copy_menu_open", async () => {
  // 準備
  const { renderTableMenu } = await loadTable();
  // 実行
  const { menus } = renderTableMenu({
    id: "t1",
    features: ["copy"],
    labels: ["名前", "説明"],
    shown: 2,
    total: 2,
    hiddenColumns: [],
    openCopy: true,
  });
  // 検証
  const panel = outerHtml({ html: menus, needle: "mdmark-table-menu-panel" });
  expect(findTag({ html: panel, needle: 'data-action="copy"' })).toContain(
    'aria-expanded="true"',
  );
  const submenu = findTag({ html: panel, needle: 'aria-label="コピーの形式"' });
  expect(submenu).toContain("mdmark-table-submenu");
  expect(submenu).not.toMatch(/\shidden\b/);
  const text = plainText(panel);
  expect(text.indexOf("Markdown の表")).toBeGreaterThanOrEqual(0);
  expect(text).toContain("文書に貼るとそのまま表になる");
  expect(text.indexOf("TSV")).toBeGreaterThan(text.indexOf("Markdown の表"));
  expect(text).toContain("表計算ソフトに貼るとセルに分かれる");
});

// 項目の無いメニューはメニューそのものがフォーカスを受ける（正常系）
test("test_render_table_menu_when_count_only", async () => {
  // 準備
  const { renderTableMenu } = await loadTable();
  // 実行
  const { button, menus } = renderTableMenu({
    id: "t1",
    features: ["count"],
    labels: ["名前", "説明"],
    shown: 3,
    total: 3,
    hiddenColumns: [],
    openMenu: true,
  });
  // 検証
  const panel = findTag({ html: menus, needle: "mdmark-table-menu-panel" });
  expect(panel).toContain('tabindex="-1"');
  expect(panel).not.toMatch(/\shidden\b/);
  expect(
    plainText(
      outerHtml({ html: menus, needle: "mdmark-table-menu-panel" }),
    ).trim(),
  ).toBe("3 / 3 件を表示");
  expect(
    findTag({ html: button, needle: 'class="mdmark-table-menu' }),
  ).toContain('aria-label="表のメニュー（3 / 3 件）"');
});

// CSV の表のメニューの最後に「元の CSV を表示」を並べる（正常系）
test("test_render_table_menu_when_raw", async () => {
  // 準備
  const { renderTableMenu } = await loadTable();
  // 実行
  const withCopy = renderTableMenu({
    id: "t1",
    features: ["count", "copy"],
    labels: ["名前", "金額"],
    shown: 2,
    total: 2,
    hiddenColumns: [],
    raw: true,
  });
  const rawOnly = renderTableMenu({
    id: "t2",
    features: [],
    labels: ["名前", "金額"],
    shown: 2,
    total: 2,
    hiddenColumns: [],
    raw: true,
  });
  // 検証
  const items = findTags({
    html: withCopy.menus,
    needle: "mdmark-table-menu-item",
  });
  expect(items.map((item) => /data-action="([^"]*)"/.exec(item)?.[1])).toEqual([
    "copy",
    "raw",
  ]);
  const raw = outerHtml({ html: withCopy.menus, needle: 'data-action="raw"' });
  expect(raw).toContain(await iconBody("code-xml"));
  expect(plainText(raw)).toBe("元の CSV を表示");
  expect(rawOnly.button).toContain('class="mdmark-table-menu');
  expect(rawOnly.menus).toContain('data-action="raw"');
});

// 計算ごとに行を分け、名前と値を出して隠した列のセルを隠す（正常系）
test("test_render_total_rows", async () => {
  // 準備
  const { renderTotalRows } = await loadTable();
  // 実行
  const html = renderTotalRows({
    columns: 3,
    totals: [
      { column: 2, calc: "avg", value: "250" },
      { column: 1, calc: "sum", value: "45" },
      { column: 0, calc: "count", value: "4" },
    ],
    hiddenColumns: [2],
    labels: ["名前", "数量", "単価"],
  });
  // 検証: 行は合計・平均・件数の順
  const rows = rowsOf(html);
  expect(rows.map((row) => /data-total-kind="([^"]*)"/.exec(row)?.[1])).toEqual(
    ["sum", "avg", "count"],
  );
  // 検証: 合計の行は先頭のセルに名前、集計する列のセルに値
  const sumCells = findTags({ html: defined(rows[0]), needle: "<td" });
  expect(sumCells).toHaveLength(3);
  expect(sumCells[0]).not.toContain("data-total=");
  expect(sumCells[1]).toContain('data-total="sum"');
  expect(plainText(defined(rows[0]))).toContain("合計");
  expect(plainText(defined(rows[0]))).toContain("45");
  // 検証: 平均の行の隠した列のセルは hidden
  const avgCells = findTags({ html: defined(rows[1]), needle: "<td" });
  expect(avgCells[2]).toContain('data-total="avg"');
  expect(avgCells[2]).toMatch(/\shidden\b/);
  expect(plainText(defined(rows[1]))).toContain("250");
  // 検証: 先頭の列を集計する件数の行は、名前と値を同じセルに配置する
  const countCells = findTags({ html: defined(rows[2]), needle: "<td" });
  expect(countCells[0]).toContain('data-total="count"');
  expect(plainText(defined(rows[2]))).toContain("件数");
  expect(plainText(defined(rows[2]))).toContain("4");
});

// 出さない計算の行を隠す（正常系）
test("test_render_total_rows_when_shown", async () => {
  // 準備
  const { renderTotalRows } = await loadTable();
  // 実行
  const html = renderTotalRows({
    columns: 2,
    totals: [
      { column: 1, calc: "sum", value: "45" },
      { column: 1, calc: "avg", value: "15" },
    ],
    shown: ["avg"],
    hiddenColumns: [],
    labels: ["名前", "数量"],
  });
  // 検証
  const [sumRow, avgRow] = findTags({ html, needle: "<tr" });
  expect(sumRow).toMatch(/\shidden\b/);
  expect(avgRow).not.toMatch(/\shidden\b/);
});

// タイトル・案内・エスケープした中身を持つパネルを返却する（正常系）
test("test_render_copy_panel", async () => {
  // 準備
  const { renderCopyPanel } = await loadTable();
  // 実行
  const html = renderCopyPanel({
    id: "p1",
    format: "markdown",
    text: "| a<b |\n| --- |",
  });
  // 検証
  expect(html.startsWith('<div class="mdmark-copy-panel"')).toBe(true);
  const panel = findTag({ html, needle: "mdmark-copy-panel" });
  expect(panel).toContain('role="group"');
  const labelledBy = /aria-labelledby="([^"]*)"/.exec(panel)?.[1];
  expect(labelledBy).toBeTruthy();
  expect(html).toContain(`id="${String(labelledBy)}"`);
  expect(plainText(html)).toContain("クリップボードにコピーできませんでした");
  expect(plainText(html)).toContain(
    "「Markdown の表」の中身を選択しています。",
  );
  expect(findTag({ html, needle: "<textarea" })).toMatch(/\sreadonly\b/);
  expect(innerHtml({ html, needle: "<textarea" })).toContain("| a&lt;b |");
  expect(findTag({ html, needle: 'aria-label="閉じる"' })).toContain("<button");
});

// 値を選ぶドロワーとボタンを返却する（正常系）
test("test_render_table_tools", async () => {
  // 準備
  const { renderTableTools } = await loadTable();
  // 実行
  const { header, drawer } = renderTableTools({
    id: "t1",
    column: 0,
    label: "名前",
    features: ["sort", "pin", "filter"],
    filter: { kind: "select", values: ["りんご", "みかん"] },
  });
  // 検証
  expect(header).toContain(
    '<span class="mdmark-th-label is-sortable">名前</span>',
  );
  expect(findTag({ html: header, needle: "mdmark-sort" })).toContain(
    'aria-label="名前"',
  );
  expect(innerHtml({ html: header, needle: "mdmark-sort" })).toBe("");
  expect(
    findTag({ html: header, needle: 'aria-label="「名前」で絞り込む"' }),
  ).toContain("mdmark-filter");
  expect(findTag({ html: header, needle: "mdmark-pin" })).toMatch(/\shidden\b/);
  expect(findTag({ html: drawer, needle: "mdmark-filter-drawer" })).toMatch(
    /\shidden\b/,
  );
  expect(drawer).toContain("候補を検索");
  expect(findTags({ html: drawer, needle: 'type="checkbox"' })).toHaveLength(2);
  expect(drawer).toContain("絞り込みを解除");
});

// ピン止めのボタンの名前をピン止めの動きで切り替える（正常系）
test("test_render_table_tools_when_pin_mode", async () => {
  // 準備
  const { renderTableTools } = await loadTable();
  const options = {
    id: "t1",
    column: 0,
    label: "名前",
    features: ["pin"],
    pinVisible: true,
    pinPressed: true,
  };
  // 実行
  const each = renderTableTools(options);
  const through = renderTableTools({ ...options, pinMode: "through" });
  // 検証
  const eachPin = findTag({ html: each.header, needle: "mdmark-pin" });
  const throughPin = findTag({ html: through.header, needle: "mdmark-pin" });
  expect(eachPin).toContain('aria-label="「名前」の列をピン止め"');
  expect(throughPin).toContain('aria-label="「名前」の列までピン止め"');
  expect(eachPin).toContain('aria-pressed="true"');
  expect(throughPin).toContain('aria-pressed="true"');
});

// 見えている幅に収まらず留まっていない列のボタンに、留まっていないことを付ける（正常系）
test("test_render_table_tools_when_unpinned", async () => {
  // 準備
  const { renderTableTools } = await loadTable();
  const options = {
    id: "t1",
    column: 0,
    label: "名前",
    features: ["pin"],
    pinVisible: true,
    pinPressed: true,
  };
  // 実行
  const unpinned = renderTableTools({ ...options, pinUnpinned: true });
  const pinned = renderTableTools(options);
  // 検証
  const unpinnedPin = findTag({ html: unpinned.header, needle: "mdmark-pin" });
  const pinnedPin = findTag({ html: pinned.header, needle: "mdmark-pin" });
  const label =
    "「名前」の列をピン止め（表の幅に収まらないため留まっていません）";
  expect(unpinnedPin).toMatch(/class="[^"]*\bis-unpinned\b/);
  expect(unpinnedPin).toContain(`aria-label="${label}"`);
  expect(unpinnedPin).toContain(`title="${label}"`);
  expect(unpinnedPin).toContain('aria-pressed="true"');
  expect(pinnedPin).not.toContain("is-unpinned");
  expect(pinnedPin).toContain('aria-label="「名前」の列をピン止め"');
});

// 日付のドロワーは開始日と終了日の欄を持つ（正常系）
test("test_render_table_tools_when_date", async () => {
  // 準備
  const { renderTableTools } = await loadTable();
  // 実行
  const { drawer } = renderTableTools({
    id: "t1",
    column: 2,
    label: "更新日",
    features: ["filter"],
    filter: { kind: "date", values: [] },
  });
  // 検証
  expect(drawer).toContain("開始日");
  expect(drawer).toContain("終了日");
  expect(findTags({ html: drawer, needle: 'type="date"' })).toHaveLength(2);
});

// sortable が false の列は並べ替えのボタンにせず、ほかのボタンは付ける（正常系）
test("test_render_table_tools_when_not_sortable", async () => {
  // 準備
  const { renderTableTools } = await loadTable();
  // 実行
  const { header } = renderTableTools({
    id: "t1",
    column: 2,
    label: "説明",
    features: ["sort", "pin", "filter"],
    sortable: false,
    filter: { kind: "text", values: [] },
  });
  // 検証
  expect(header).not.toContain("mdmark-sort");
  expect(header).toContain('<span class="mdmark-th-label">説明</span>');
  expect(header).toContain("mdmark-filter");
  expect(header).toContain("mdmark-pin");
});

// 数として読み込めないセルを持つ列の合計と平均を空にし、計算ごとの行を出す（正常系）
test("test_render_table_when_totals_unreadable", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter", "total"],
    columns: ["名前", "数量", "単価"],
    filters: [{ column: 0, kind: "text" }],
    rows: [
      ["りんご", "10", "100"],
      ["みかん", "約 3", "200"],
      ["りんご飴", "33", "300"],
      ["ぶどう", "-", "400"],
    ],
    totals: [
      { column: 1, calc: "sum" },
      { column: 2, calc: "avg" },
    ],
  });
  // 検証: 部品設計の状態『TotalsUnreadable』は合計と平均の 2 行
  const foot = innerHtml({ html, needle: "<tfoot" });
  const rows = rowsOf(foot);
  expect(rows.map((row) => /data-total-kind="([^"]*)"/.exec(row)?.[1])).toEqual(
    ["sum", "avg"],
  );
  // 検証: 合計の行の数量のセルは空、平均の行の単価のセルは 250
  expect(plainText(defined(rows[0])).replace("合計", "").trim()).toBe("");
  expect(plainText(defined(rows[1]))).toContain("250");
});

// 出さない計算の集計の行を隠す（正常系）
test("test_render_table_when_totals_hidden", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter", "total"],
    columns: ["名前", "数量", "単価"],
    rows: [
      ["りんご", "10", "100"],
      ["みかん", "2", "200"],
      ["りんご飴", "33", "300"],
      ["ぶどう", "", "400"],
    ],
    totals: [
      { column: 0, calc: "count" },
      { column: 1, calc: "sum" },
      { column: 2, calc: "avg" },
    ],
    shownTotals: ["sum"],
  });
  // 検証
  const rows = findTags({
    html: innerHtml({ html, needle: "<tfoot" }),
    needle: "<tr",
  });
  expect(rows).toHaveLength(3);
  const hidden: unknown = Object.fromEntries(
    rows.map((row) => [
      /data-total-kind="([^"]*)"/.exec(row)?.[1],
      /\shidden\b/.test(row),
    ]),
  );
  expect(hidden).toEqual({ sum: false, avg: true, count: true });
  expect(findTag({ html, needle: 'data-action="totals"' })).toContain(
    "is-active",
  );
});

// クリップボードに書き込めなかったときのパネルを表を包む要素の前に出す（正常系）
test("test_render_table_when_copy_fallback", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter", "copy"],
    columns: ["名前", "説明", "更新日"],
    rows: [
      ["りんご", "描画を速くする", "2026-10-01"],
      ["みかん", "印刷を修正する", "2026-10-10"],
    ],
    copyState: "failed",
    copyFallback: { format: "tsv", text: "名前\t数量" },
  });
  // 検証
  const scrollAt = html.indexOf('<div class="mdmark-table-scroll"');
  const panelAt = html.indexOf('<div class="mdmark-copy-panel"');
  expect(panelAt).toBeGreaterThanOrEqual(0);
  const afterBar = html.slice(panelAt);
  expect(
    afterBar
      .slice(outerHtml({ html: afterBar, needle: "mdmark-copy-panel" }).length)
      .startsWith('<div class="mdmark-table-scroll"'),
  ).toBe(true);
  expect(panelAt).toBeLessThan(scrollAt);
  expect(findTag({ html: afterBar, needle: "mdmark-copy-panel" })).toContain(
    'role="group"',
  );
  expect(plainText(afterBar)).toContain("「TSV」の中身を選択しています。");
  expect(findTag({ html: afterBar, needle: "<textarea" })).toMatch(
    /\sreadonly\b/,
  );
  expect(innerHtml({ html: afterBar, needle: "<textarea" })).toBe("名前\t数量");
});

// 行の URL をコピーした結果をマーカーの横の通知に出す（正常系）
test("test_render_table_when_row_link_notice", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter", "rowlink"],
    columns: ["名前", "説明", "更新日"],
    rows: [
      ["りんご", "描画を速くする", "2026-10-01"],
      ["みかん", "印刷を修正する", "2026-10-10"],
      ["りんご飴", "描画の崩れを修正する", "2026-10-20"],
    ],
    rowIds: ["りんご", "みかん", "りんご飴"],
    targetRow: 1,
    rowLinkNotice: "copied",
  });
  // 検証
  const rows = rowsOf(innerHtml({ html, needle: "<tbody" })).filter(
    (row) => !row.includes("mdmark-table-empty"),
  );
  expect(rows).toHaveLength(3);
  for (const [index, row] of rows.entries()) {
    const notice = findTag({ html: row, needle: "mdmark-row-link-notice" });
    expect(notice).toContain('role="status"');
    expect(notice.includes('data-state="copied"')).toBe(index === 1);
  }
  expect(
    innerHtml({ html: defined(rows[1]), needle: "mdmark-row-link-notice" }),
  ).toContain("リンクをコピーしました");
});

// 開いた折り畳みの見出しを title にし、エスケープする（正常系）
test("test_render_table_when_title", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const { SLOT_MARKER } = await loadOwn();
  // 実行
  const opened = renderTable({
    features: [],
    collapse: "open",
    title: "リリースの一覧",
    body: SLOT_MARKER,
  });
  const escaped = renderTable({
    features: [],
    collapse: "closed",
    title: "a<b",
    body: SLOT_MARKER,
  });
  // 検証
  expect(opened).toContain(
    '<div class="mdmark-fold"><p class="mdmark-fold-title"><span class="mdmark-label-text">リリースの一覧</span></p><details class="mdmark-table-details" open><summary aria-label="リリースの一覧"></summary><div class="mdmark-fold-body">',
  );
  expect(escaped).toContain('<span class="mdmark-label-text">a&lt;b</span>');
  expect(escaped).toContain('<summary aria-label="a&lt;b"></summary>');
});

// 長文の列と列の幅の範囲を囲みに写し、自動の列の幅を入れる（正常系）
test("test_render_table_when_long_columns", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const { SLOT_MARKER } = await loadOwn();
  const widths = [47, 71, 100, 78, 92, 757];
  // 実行
  const wrapper = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    long: [1, 3],
    widthRanges: [
      { column: 1, min: 20, max: 30 },
      { column: 3, max: 12 },
    ],
    body: SLOT_MARKER,
  });
  const auto = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["No", "状態", "更新日", "名前", "手順", "説明"],
    rows: [["1", "対応中", "2026-11-01", "表の幅", "測る", "描画を速くする"]],
    long: [5],
    autoWidths: widths.map((...[width, column]) => ({ column, width })),
  });
  // 検証: 囲みに長文の列と幅の範囲を写す
  const open = findTag({ html: wrapper, needle: 'class="mdmark-table"' });
  expect(open).toContain('data-long="1 3"');
  expect(open).toContain('data-width="1:20-30 3:-12"');
  // 検証: 自動の列の幅を表と見出しのセルに入れる
  const table = findTag({ html: auto, needle: "<table" });
  expect(table).toContain("data-auto-width");
  expect(table).toContain("--mdmark-auto-table-width:1145px");
  const heads = findTags({
    html: innerHtml({ html: auto, needle: "<thead" }),
    needle: "<th",
  });
  expect(heads).toHaveLength(6);
  heads.forEach((...[head, column]) => {
    expect(head).toContain(`--mdmark-auto-width:${String(widths[column])}px`);
  });
  // 検証: 部品設計の LongColumnNotSortable は並べ替えを付けない列を写し、その列の見出しを文字のままにする
  const notSortable = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["名前", "更新日", "説明"],
    rows: [
      [
        "目次",
        "2026-11-01",
        "比較元から見出しの下のブロックが変わったセクションの項目に、変更のマーカーを付ける。",
      ],
    ],
    long: [2],
    noSort: [2],
  });
  expect(
    findTag({ html: notSortable, needle: 'class="mdmark-table"' }),
  ).toContain('data-no-sort="2"');
  const sortHeads = innerHtml({ html: notSortable, needle: "<thead" });
  expect(findTags({ html: sortHeads, needle: "mdmark-sort" })).toHaveLength(2);
  expect(sortHeads).toContain('<span class="mdmark-th-label">説明</span>');
});

// ツリーのパネルはツリーの案内を出す（正常系）
test("test_render_copy_panel_when_tree", async () => {
  // 準備
  const { renderCopyPanel } = await loadTable();
  // 実行
  const html = renderCopyPanel({
    id: "p1",
    format: "tree",
    text: "src/\n└── index.ts",
  });
  // 検証
  expect(plainText(html)).toContain("ツリーのテキストを選択しています。");
  expect(innerHtml({ html, needle: "<textarea" })).toBe("src/\n└── index.ts");
});

// 強調する列と色を付ける行を属性にする（正常系）
test("test_render_table_when_colors", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行（部品設計の HighlightAndRowColors）
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["案件", "状態", "金額（円）"],
    rows: [
      ["見積もりの作成", "完了", "120000"],
      ["契約書の確認", "保留", "80000"],
      ["請求書の発行", "進行中", "45000"],
      ["納品の確認", "完了", "30000"],
    ],
    highlight: [{ column: 2, color: "blue" }],
    rowColors: [null, "red", null, null],
  });
  // 検証: 強調する列の見出しと各セル
  const highlighted = findTags({ html, needle: "mdmark-col-highlight" });
  expect(highlighted.filter((tag) => tag.startsWith("<th"))).toHaveLength(1);
  expect(highlighted.filter((tag) => tag.startsWith("<td"))).toHaveLength(4);
  for (const tag of highlighted) {
    expect(tag).toContain('data-color="blue"');
  }
  // 検証: 色を付けた行の tr だけが data-color を持つ
  const body = innerHtml({ html, needle: "<tbody" });
  const rows = (body.match(/<tr\b[^>]*>/g) ?? []).filter(
    (row) => !row.includes("mdmark-table-empty"),
  );
  expect(rows.map((row) => /data-color="([a-z]+)"/.exec(row)?.[1])).toEqual([
    undefined,
    "red",
    undefined,
    undefined,
  ]);
});

/** 部品設計『表』の `Merged` の引数 */
const MERGED: TableOptions = {
  kind: "data",
  features: ["sort", "pin", "filter"],
  columns: ["地域", "支店", "売上（万円）", "件数", "売上（万円）", "件数"],
  rows: [
    ["東日本", "札幌", "120", "14", "135", "16"],
    ["東日本", "仙台", "98", "11", "102", "12"],
    ["東日本", "東京", "310", "40", "342", "45"],
    ["西日本", "大阪", "260", "31", "248", "29"],
    ["西日本", "福岡", "140", "17", "151", "19"],
  ],
  headRows: [
    [
      { html: "地域", column: 0, rowspan: 2 },
      { html: "支店", column: 1, rowspan: 2 },
      { html: "上期", column: 2, colspan: 2 },
      { html: "下期", column: 4, colspan: 2 },
    ],
    [
      { html: "売上（万円）", column: 2 },
      { html: "件数", column: 3 },
      { html: "売上（万円）", column: 4 },
      { html: "件数", column: 5 },
    ],
  ],
  rowHeader: 1,
  mergeColumns: [0],
};

/** 本文の各行の 1 列目の `<th scope="row">` の開始タグと文字 */
const rowHeadsOf = (html: string): Array<{ tag: string; text: string }> => {
  return rowsOf(innerHtml({ html, needle: "<tbody" }))
    .filter((row) => row.includes('scope="row"'))
    .map((row) => {
      const tag = findTag({ html: row, needle: 'scope="row"' });
      return {
        tag,
        text: plainText(innerHtml({ html: row, needle: 'scope="row"' })).trim(),
      };
    });
};

// 多段の見出しと行見出しと結合したセルを描き、ボタンを最下段に配置する（正常系）
test("test_render_table_when_merged", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const html = renderTable({ ...MERGED });
  // 検証: 見出し
  const headRows = rowsOf(innerHtml({ html, needle: "<thead" }));
  expect(headRows).toHaveLength(2);
  const upper = outerHtml({ html: headRows[0] ?? "", needle: 'colspan="2"' });
  expect(findTag({ html: upper, needle: 'colspan="2"' })).toContain(
    'scope="colgroup"',
  );
  expect(upper).toContain("上期");
  expect(upper).not.toContain("mdmark-sort");
  expect(
    findTags({ html: headRows[1] ?? "", needle: "mdmark-sort" }).length,
  ).toBeGreaterThan(0);
  // 検証: 行見出しと結合
  const heads = rowHeadsOf(html);
  expect(heads).toHaveLength(5);
  expect(heads[0]?.text).toBe("東日本");
  expect(heads[0]?.tag).toContain('rowspan="3"');
  expect(heads[0]?.tag).toContain("is-merged");
  for (const head of heads.slice(1, 3)) {
    expect(head.tag).toMatch(/\shidden\b/);
  }
});

// 結合した見出しの下の列を隠すと、表示している列の数で描く（正常系）
test("test_render_table_when_merged_header_hidden", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const headsOf = (hiddenColumns: number[]) => {
    const rows = rowsOf(
      innerHtml({
        html: renderTable({
          ...MERGED,
          features: ["sort", "pin", "filter", "columns"],
          hiddenColumns,
        }),
        needle: "<thead",
      }),
    ).map((row) => row.match(/<th\b[\s\S]*?<\/th>/g) ?? []);
    const groupOf = (text: string): string =>
      rows[0]?.find((cell) => cell.includes(text)) ?? "";
    return {
      groups: ["上期", "下期"].map(groupOf),
      bottom: rows[1] ?? [],
    };
  };
  // 実行
  const partly = headsOf([3, 4]);
  const whole = headsOf([2, 3]);
  // 検証: 1 列ずつ隠すと、どちらも 1 列にまたがる
  for (const group of partly.groups) {
    const [tag = ""] = group.match(/^<th\b[^>]*>/) ?? [];
    expect(tag).toContain('data-colspan="2"');
    expect(tag).not.toContain(' colspan="2"');
    expect(tag).not.toMatch(/\shidden\b/);
    expect(group).not.toContain("mdmark-sort");
  }
  // 検証: 上期の 2 列を隠すと、上期の見出しも隠す
  expect(whole.groups[0]).toMatch(/^<th\b[^>]*\shidden\b/);
  expect(whole.groups[1]).toContain(' colspan="2"');
  // 検証: 2 行目の表示しているセルは並べ替えのボタンを持つ
  for (const { bottom } of [partly, whole]) {
    const shown = bottom.filter((cell) => !/^<th\b[^>]*\shidden\b/.test(cell));
    expect(shown).toHaveLength(2);
    expect(shown.every((cell) => cell.includes("mdmark-sort"))).toBe(true);
  }
});

// 並べ替えた順で隣り合う同じ値だけを結合する（正常系）
test("test_render_table_when_merged_sorted", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const html = renderTable({
    ...MERGED,
    sort: { column: 4, direction: "descending" },
  });
  // 検証: 東京・大阪・福岡・札幌・仙台の順で、地域は 東・西・西・東・東
  const heads = rowHeadsOf(html);
  expect(heads.map((head) => head.text)).toEqual([
    "東日本",
    "西日本",
    "西日本",
    "東日本",
    "東日本",
  ]);
  expect(heads[0]?.tag).not.toContain("rowspan");
  expect(heads[1]?.tag).toContain('rowspan="2"');
  expect(heads[2]?.tag).toMatch(/\shidden\b/);
  expect(heads[3]?.tag).toContain('rowspan="2"');
  expect(heads[4]?.tag).toMatch(/\shidden\b/);
  expect(heads.filter((head) => /\shidden\b/.test(head.tag))).toHaveLength(2);
});

// 留める列と真偽値の列を属性に持たせ、広く取る列と真偽値のセルを描く（正常系）
test("test_render_table_when_columns_specified", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行（部品設計の PinAndWide と Check）
  const pinAndWide = renderTable({
    features: ["pin"],
    columns: ["ID", "担当", "概要", "状態", "期限"],
    rows: [
      [
        "#245",
        "表",
        "はみ出す表で先頭の列を既定でピン止めし、pin= と wide= と check= を使用できるようにする",
        "未着手",
        "2026-11-21",
      ],
      [
        "#249",
        "コード",
        "tree を除く全てのコードブロックでインデントによる畳む・開くと縦線を付ける",
        "未着手",
        "2026-11-28",
      ],
    ],
    overflow: true,
    pin: [1],
    pinned: [1],
    wide: [2],
  });
  const check = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["キー", "型", "必須", "既定"],
    rows: [
      ["version", "string", "true", "-"],
      ["features", "object", "false", "全てオン"],
      ["libraries", "object", "false", "jsDelivr"],
      ["build", "array", "true", "-"],
    ],
    check: [2],
  });
  // 検証: 留める列と広く取る列
  expect(
    findTag({ html: pinAndWide, needle: 'class="mdmark-table' }),
  ).toContain('data-pin="1"');
  const wide = findTags({ html: pinAndWide, needle: "mdmark-wide" });
  expect(wide.filter((tag) => tag.startsWith("<th"))).toHaveLength(1);
  expect(wide.filter((tag) => tag.startsWith("<td"))).toHaveLength(2);
  for (const row of rowsOf(pinAndWide).filter((tr) => tr.includes("<td"))) {
    const cells = row.match(/<td\b[^>]*>/g) ?? [];
    if (cells.length < 5) {
      continue;
    }
    expect(cells[0]).not.toContain("is-pinned-col");
    expect(cells[1]).toContain("is-pinned-col");
    expect(cells[2]).not.toContain("is-pinned-col");
  }
  const pins = findTags({ html: pinAndWide, needle: "mdmark-pin" });
  expect(pins.map((tag) => /aria-pressed="true"/.test(tag))).toEqual([
    false,
    true,
    false,
    false,
    false,
  ]);
  // 検証: 真偽値の列
  expect(findTag({ html: check, needle: 'class="mdmark-table' })).toContain(
    'data-check="2"',
  );
  const body = innerHtml({ html: check, needle: "<tbody" });
  const checkCells =
    body.match(/<td\b[^>]*mdmark-align-center[^>]*>[\s\S]*?<\/td>/g) ?? [];
  expect(checkCells).toHaveLength(4);
  const [yes = "", no = ""] = checkCells;
  expect(yes).toContain('data-value="true"');
  expect(yes).toContain('class="mdmark-check"');
  expect(no).toContain('data-value="false"');
  expect(plainText(no)).toBe("いいえ");
  // 検証: 既定の列は文字のまま
  const defaults = body.match(/<td\b[^>]*data-label="既定"[^>]*>[^<]*/g) ?? [];
  expect(defaults.map((cell) => cell.replace(/^<td\b[^>]*>/, ""))).toEqual([
    "-",
    "全てオン",
    "jsDelivr",
    "-",
  ]);
});

// true を ✓、false をスクリーンリーダー向けのいいえにする（正常系）
test("test_render_check_cell", async () => {
  // 準備
  const { renderCheckCell } = await loadTable();
  // 実行
  const yes = renderCheckCell("true");
  const no = renderCheckCell("false");
  // 検証
  const mark = findTag({ html: yes, needle: "mdmark-check" });
  expect(mark).toContain('role="img"');
  expect(mark).toContain('aria-label="はい"');
  expect(yes).toContain("<svg");
  expect(findTag({ html: no, needle: "<span" })).toContain(
    'class="mdmark-visually-hidden"',
  );
  expect(plainText(no)).toBe("いいえ");
});

// つまみと目のアイコンを持つ一覧を今の列の順で返却する（正常系）
test("test_render_table_settings", async () => {
  // 準備
  const { renderTableSettings } = await loadTable();
  // 実行
  const html = renderTableSettings({
    id: "t1",
    columns: ["名前", "型", "既定", "説明"],
    order: [3, 0, 2, 1],
    hidden: [3],
    features: ["columns", "reorder"],
    groups: [undefined, undefined, undefined, undefined],
    pinned: 0,
  });
  // 検証
  expect(
    plainText(outerHtml({ html, needle: "mdmark-table-settings-title" })),
  ).toBe("表示と並び順");
  const items = findTags({ html, needle: "mdmark-table-settings-item" });
  expect(items.map((tag) => /data-column="(\d+)"/.exec(tag)?.[1])).toEqual([
    "3",
    "0",
    "2",
    "1",
  ]);
  expect(findTags({ html, needle: "mdmark-table-settings-grip" })).toHaveLength(
    4,
  );
  const eyes = findTags({ html, needle: "mdmark-table-settings-eye" });
  expect(eyes).toHaveLength(4);
  expect(eyes[0]).toContain('aria-pressed="true"');
  expect(eyes[0]).toContain('aria-label="「説明」を表示"');
  expect(eyes[1]).toMatch(/\sdisabled\b/);
  expect(eyes[2]).toContain('aria-label="「既定」を隠す"');
  expect(html).not.toMatch(/<div class="mdmark-table-settings"[^>]*\shidden\b/);
});

// `reorder` だけのときはタイトルが `並び順` で目のアイコンを配置しない（正常系）
test("test_render_table_settings_when_reorder_only", async () => {
  // 準備
  const { renderTableSettings } = await loadTable();
  // 実行
  const html = renderTableSettings({
    id: "t1",
    columns: ["名前", "型", "既定", "説明"],
    order: [0, 1, 2, 3],
    hidden: [],
    features: ["reorder"],
    groups: [undefined, undefined, undefined, undefined],
    pinned: 0,
  });
  // 検証
  expect(
    plainText(outerHtml({ html, needle: "mdmark-table-settings-title" })),
  ).toBe("並び順");
  expect(html).not.toContain("mdmark-table-settings-eye");
  expect(findTags({ html, needle: "mdmark-table-settings-grip" })).toHaveLength(
    4,
  );
});

// ピン止めと結合した見出しの範囲で一覧を分け、動かせないつまみを `disabled` にする（正常系）
test("test_render_table_settings_when_groups", async () => {
  // 準備
  const { renderTableSettings } = await loadTable();
  // 実行
  const html = renderTableSettings({
    id: "t1",
    columns: ["名前", "型", "既定", "必須", "備考"],
    order: [0, 1, 2, 3, 4],
    hidden: [],
    features: ["reorder"],
    groups: [undefined, "0:1", "0:1", "0:1", undefined],
    pinned: 1,
  });
  // 検証
  expect(
    findTags({ html, needle: "mdmark-table-settings-group" }),
  ).toHaveLength(3);
  const grips = findTags({ html, needle: "mdmark-table-settings-grip" });
  expect(grips).toHaveLength(5);
  expect(grips.map((tag) => /\sdisabled\b/.test(tag))).toEqual([
    true,
    false,
    false,
    false,
    true,
  ]);
});

// つまみに列の移動のメニューを付けない（正常系）
test("test_render_table_settings_without_move_menu", async () => {
  // 準備
  const { renderTableSettings } = await loadTable();
  // 実行
  const html = renderTableSettings({
    id: "t1",
    columns: ["名前", "型", "既定", "説明"],
    order: [0, 1, 2, 3],
    hidden: [],
    features: ["reorder" as const],
    groups: [undefined, undefined, undefined, undefined],
    pinned: 0,
  });
  // 検証
  for (const tag of findTags({ html, needle: "mdmark-table-settings-grip" })) {
    expect(tag).not.toContain("aria-expanded");
    expect(tag).not.toContain("aria-controls");
  }
  expect(html).not.toContain("mdmark-table-move-menu");
  const list = innerHtml({
    html,
    needle: 'class="mdmark-table-settings-list"',
  });
  expect(list.replace(/<li\b[\s\S]*?<\/li>/g, "")).toBe("");
});

// 深さの数の縦線と、配列の `[]`・必須の * を配置する（正常系）
test("test_render_tree_key_cell", async () => {
  // 準備
  const { renderTreeKeyCell } = await loadTable();
  // 実行
  const html = renderTreeKeyCell({
    name: "aliases[]",
    depth: 1,
    required: true,
  });
  // 検証
  expect(findTag({ html, needle: "<span" })).toContain("mdmark-tree-cell");
  expect(findTags({ html, needle: "mdmark-tree-guide" })).toHaveLength(1);
  expect(plainText(outerHtml({ html, needle: "mdmark-tree-name" }))).toBe(
    "aliases",
  );
  expect(plainText(outerHtml({ html, needle: "mdmark-tree-array" }))).toBe(
    "[]",
  );
  expect(findTags({ html, needle: "mdmark-tree-required" })).toHaveLength(1);
  expect(html).not.toContain("mdmark-tree-toggle");
  expect(html).not.toContain("mdmark-tree-copy");
});

// 列挙はチップ、それ以外はバッジにする（正常系）
test("test_render_type_cell", async () => {
  // 準備
  const { renderTypeCell } = await loadTable();
  // 実行
  const badge = renderTypeCell("bool");
  const chips = renderTypeCell("ref | custom");
  const empty = renderTypeCell("");
  // 検証
  expect(badge).toBe(
    '<span class="mdmark-type-badge" data-type="bool">bool</span>',
  );
  const chipTags = findTags({ html: chips, needle: "mdmark-type-chip" });
  expect(chipTags).toHaveLength(2);
  expect(plainText(chips).replace(/\s+/g, "")).toBe("refcustom");
  expect(empty).toBe("");
});

// 開閉・コピー・見本のボタンを返却する（正常系）
test("test_render_tree_tools", async () => {
  // 準備
  const { renderTreeTools } = await loadTable();
  // 実行
  const toggle = renderTreeTools({
    kind: "toggle",
    path: "aliases[]",
    expanded: false,
  });
  const copy = renderTreeTools({ kind: "copy" });
  const example = renderTreeTools({
    kind: "example",
    expanded: true,
    controls: "t-example",
  });
  // 検証
  const toggleTag = findTag({ html: toggle, needle: "<button" });
  expect(toggleTag).toContain('aria-expanded="false"');
  expect(toggleTag).toContain('aria-label="aliases[] を開く"');
  expect(toggleTag).toContain('title="aliases[] を開く"');
  expect(findTag({ html: copy, needle: "<button" })).toContain(
    'aria-label="全体のパスをコピー"',
  );
  expect(findTag({ html: copy, needle: "<button" })).toContain(
    'title="全体のパスをコピー"',
  );
  expect(findTag({ html: example, needle: "<button" })).toContain(
    'aria-controls="t-example"',
  );
  expect(plainText(example).trim()).toBe("見本を隠す");
});

// 元の CSV を出している間だけボタンを出す（正常系）
test("test_render_raw_toggle", async () => {
  // 準備
  const { renderRawToggle } = await loadTable();
  // 実行
  const hidden = renderRawToggle(false);
  const shown = renderRawToggle(true);
  // 検証
  for (const html of [hidden, shown]) {
    const tag = findTag({ html, needle: "<button" });
    expect(tag).toContain('class="mdmark-raw-toggle"');
    expect(tag).toContain('type="button"');
    expect(tag).toContain('aria-label="表で表示"');
    expect(tag).toContain('title="表で表示"');
    expect(tag).not.toContain("aria-pressed");
    expect(html).toContain(await iconBody("table"));
    expect(plainText(html).trim()).toBe("");
  }
  expect(findTag({ html: hidden, needle: "<button" })).toMatch(/\shidden\b/);
  expect(findTag({ html: shown, needle: "<button" })).not.toMatch(/\shidden\b/);
});

// 元の CSV を出している間は表と表のメニューのボタンを隠し、表で表示のボタンを出す（正常系）
test("test_render_table_when_raw_shown", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const options: TableOptions = {
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["名前", "拠点", "金額"],
    rows: [
      ["北山", "東京, 本社", "1200"],
      ["南田", "大阪", "800"],
    ],
    rawCsv: '名前,拠点,金額\n北山,"東京, 本社",1200\n南田,大阪,800',
  };
  // 実行
  const table = renderTable(options);
  const raw = renderTable({ ...options, rawShown: true });
  // 検証: 表を出している
  expect(table).not.toContain("mdmark-table-bar");
  expect(table).toContain('data-action="raw"');
  expect(findTag({ html: table, needle: 'class="mdmark-raw"' })).toMatch(
    /\shidden\b/,
  );
  expect(findTag({ html: table, needle: "mdmark-raw-toggle" })).toMatch(
    /\shidden\b/,
  );
  // 検証: 元の CSV を出している
  expect(findTag({ html: raw, needle: 'class="mdmark-table-scroll"' })).toMatch(
    /\shidden\b/,
  );
  expect(findTag({ html: raw, needle: 'class="mdmark-table-menu"' })).toMatch(
    /\shidden\b/,
  );
  expect(findTag({ html: raw, needle: 'class="mdmark-raw"' })).not.toMatch(
    /\shidden\b/,
  );
  expect(findTag({ html: raw, needle: "mdmark-raw-toggle" })).not.toMatch(
    /\shidden\b/,
  );
});

// キーの階層の表の件数を表のメニューに出し、補った行を数えない（正常系）
test("test_render_table_when_tree_counted", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter", "count"],
    columns: ["キー", "型", "必須", "既定", "説明"],
    rows: [
      ["features.table", "bool", "✓", "true", "表の機能"],
      ["aliases[].id", "string", "", "", "別名の ID"],
    ],
    tree: 0,
    treeType: 1,
    treeRequired: 2,
    treeDefault: 3,
  });
  // 検証
  expect(html).not.toContain("mdmark-table-bar");
  expect(findTag({ html, needle: 'class="mdmark-table-menu"' })).toContain(
    'aria-label="表のメニュー（2 / 2 件）"',
  );
  expect(plainText(outerHtml({ html, needle: "mdmark-table-count" }))).toBe(
    "2 / 2 件を表示",
  );
  const headCells = findTags({
    html: innerHtml({ html, needle: "<thead" }),
    needle: "<th",
  }).filter((cell) => !/\shidden\b/.test(cell));
  expect(headCells.at(-1)).toContain("mdmark-th-menu-space");
});

// resize の機能を持つ列の見出しに、列の幅のつまみを出す（正常系）
test("test_render_table_tools_when_resize", async () => {
  // 準備
  const { renderTableTools } = await loadTable();
  const options = { id: "t1", column: 0, label: "名前" };
  // 実行
  const withResize = renderTableTools({
    ...options,
    features: ["sort", "resize"],
  });
  const withoutResize = renderTableTools({ ...options, features: ["sort"] });
  // 検証
  expect(withResize.header).toMatch(
    /<\/span><span class="mdmark-col-resize" role="separator" aria-orientation="vertical" tabindex="0" aria-label="「名前」の列の幅"[^>]*><\/span>$/,
  );
  expect(withoutResize.header).not.toContain("mdmark-col-resize");
});

// つまみが描いた時点から値の属性を持つ（正常系）
test("test_render_table_tools_when_resize_values", async () => {
  // 準備
  const { renderTableTools } = await loadTable();
  const options = { id: "t1", column: 0, label: "名前", features: ["resize"] };
  // 実行
  const auto = renderTableTools(options).header;
  const sized = renderTableTools({ ...options, width: 160 }).header;
  // 検証
  for (const [name, value] of [
    ["aria-valuenow", "0"],
    ["aria-valuemin", "0"],
    ["aria-valuemax", "0"],
    ["aria-valuetext", "自動"],
  ]) {
    expect(auto).toContain(`${String(name)}="${String(value)}"`);
  }
  for (const [name, value] of [
    ["aria-valuenow", "160"],
    ["aria-valuemin", "160"],
    ["aria-valuemax", "160"],
    ["aria-valuetext", "160px"],
  ]) {
    expect(sized).toContain(`${String(name)}="${String(value)}"`);
  }
});

// 指定した列の幅を見出しのセルに入れ、ドラッグ中の列のつまみに印を付ける（正常系）
test("test_render_table_when_resized", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行（部品設計の ColumnResized と ResizeDragging）
  const html = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter", "resize"],
    columns: ["名前", "説明", "更新日"],
    rows: [["りんご", "描画を速くする", "2026-10-01"]],
    widths: [{ column: 0, width: 200 }],
    resizing: 0,
  });
  // 検証
  const [firstHead] = findTags({ html, needle: "<th " });
  if (firstHead === undefined) {
    throw new Error("見出しのセルが無い");
  }
  expect(firstHead).toContain("box-sizing:border-box");
  expect(firstHead).toContain("width:200px");
  expect(firstHead).toContain("min-width:200px");
  expect(firstHead).toContain("--mdmark-column-min-width:200px");
  expect(firstHead).toContain("is-resized");
  const handles = html.match(/<span class="mdmark-col-resize[^"]*"/g) ?? [];
  expect(handles).toHaveLength(3);
  expect(handles[0]).toContain("is-dragging");
  expect(handles[1]).not.toContain("is-dragging");
});

// 文書の Markdown のパネルのタイトルに理由を添える（正常系）
test("test_render_copy_panel_when_document_with_reason", async () => {
  // 準備
  const { renderCopyPanel } = await loadTable();
  // 実行
  const html = renderCopyPanel({
    id: "p1",
    format: "document",
    reason: "許可されていません",
    text: "# a",
  });
  // 検証
  expect(plainText(html)).toContain(
    "クリップボードにコピーできませんでした（許可されていません）",
  );
  expect(plainText(html)).toContain("Markdown を選択しています。");
  expect(innerHtml({ html, needle: "<textarea" })).toBe("# a");
});

// 値と名前をエスケープした入力欄と案内を返却する（正常系）
test("test_render_cell_editor", async () => {
  // 準備
  const { renderCellEditor } = await loadTable();
  // 実行
  const html = renderCellEditor({
    value: "<b>鈴木",
    label: "担当（2 行目）を編集する",
    hintId: "h1",
  });
  // 検証
  expect(html).toContain('value="&lt;b&gt;鈴木"');
  expect(html).toContain('aria-describedby="h1"');
  expect(html).toContain('aria-label="担当（2 行目）を編集する"');
  expect(plainText(html)).toContain("Enter で確定・Esc で取り消す");
});

// 文字を持つボタンを返却する（正常系）
test("test_render_add_row", async () => {
  // 準備
  const { renderAddRow } = await loadTable();
  // 実行
  const html = renderAddRow();
  // 検証
  expect(html).toContain('class="mdmark-table-add-button"');
  expect(plainText(html)).toContain("行追加");
  expect(html).toContain('aria-hidden="true"');
});

/** 部品設計の状態 RowOptions の引数 */
const rowOptionsArgs = () =>
  unchecked<TableOptions>({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態", "担当", "更新日"],
    rows: [
      ["設計", "未着手", "佐藤", "2026-11-20"],
      ["実装", "進行中", "鈴木", "2026-11-22"],
      ["取り下げた案", "完了", "佐藤", "2026-11-18"],
      ["ピン止め", "完了", "田中", "2026-11-15"],
    ],
    rowKeys: ["t-1", "t-2", "t-3", "t-4"],
    pressable: true,
    editable: [2],
    lockedRows: [1],
    rowClasses: ["", "", "is-withdrawn", ""],
    cellClasses: [{ row: 3, column: 2, className: "is-dirty" }],
  });

/** 部品設計の状態 AddInput の `addInput` */
const addInputArgs = ({ key, error }: { key: string; error: string }) => ({
  id: "story-add",
  keyTitle: "行のキー",
  key,
  fields: [
    { label: "タイトル", value: "列の幅を見積もる" },
    { label: "状態", value: "未着手" },
    { label: "担当", value: "田中" },
    { label: "更新日", value: "" },
  ],
  error,
});

/** HTML の本文の `tr`（見出しの行と `一致する行がありません` の行を除く） */
const bodyRowsOf = (html: string): string[] =>
  rowsOf(innerHtml({ html, needle: "<tbody" })).filter(
    (row) => !row.includes("mdmark-table-empty"),
  );

/** `tr` の n 番目の `td` の開始タグ */
const cellTagOf = ({ row, column }: { row: string; column: number }): string =>
  row.match(/<td\b[^>]*>/g)?.[column] ?? "";

// 行とセルの class・編集できない行・選択中の行を描く（正常系）
test("test_render_table_when_row_options", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const selectedArgs = unchecked<TableOptions>({
    ...rowOptionsArgs(),
    rows: rowOptionsArgs().rows?.slice(0, 3),
    rowKeys: ["t-1", "t-2", "t-3"],
    selectedRow: 1,
  });
  // 実行
  const rows = bodyRowsOf(renderTable(rowOptionsArgs()));
  const selected = bodyRowsOf(renderTable(selectedArgs));
  // 検証
  expect(rows[2]?.match(/<tr\b[^>]*>/)?.[0]).toContain("is-withdrawn");
  expect(cellTagOf({ row: rows[3] ?? "", column: 2 })).toContain("is-dirty");
  expect(cellTagOf({ row: rows[1] ?? "", column: 2 })).not.toContain(
    "mdmark-cell-editable",
  );
  expect(cellTagOf({ row: rows[0] ?? "", column: 2 })).toContain(
    "mdmark-cell-editable",
  );
  expect(
    selected.map((row) =>
      row.match(/<tr\b[^>]*>/)?.[0].includes('aria-selected="true"'),
    ),
  ).toEqual([false, true, false]);
});

// 配列の値の列を囲む要素に写し、ドロワーに絞り込みの方法を出す（正常系）
test("test_render_table_when_array_columns", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const chips = (values: string[]) =>
    values
      .map((value) => `<span class="mdmark-cell-chip">${value}</span>`)
      .join("");
  const args = unchecked<TableOptions>({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態", "担当", "更新日", "タグ"],
    rows: [
      ["設計", "未着手", "佐藤", "2026-11-20", chips(["設計", "表"])],
      ["実装", "進行中", "鈴木", "2026-11-22", chips(["表"])],
      ["取り下げた案", "完了", "佐藤", "2026-11-18", chips(["設計"])],
      ["ピン止め", "完了", "田中", "2026-11-15", ""],
      ["行を押す", "未着手", "鈴木", "2026-11-21", chips(["設計", "表", "図"])],
    ],
    filters: [{ column: 4, kind: "select", match: "any" }],
    filterValues: [{ column: 4, values: ["設計", "表"], match: "all" }],
    openFilter: 4,
    arrayColumns: [4],
  });
  // 実行
  const html = renderTable(args);
  // 検証
  expect(findTag({ html, needle: 'class="mdmark-table"' })).toContain(
    'data-array-columns="4"',
  );
  const match = outerHtml({ html, needle: "mdmark-filter-match" });
  expect(findTag({ html: match, needle: 'data-match="all"' })).toContain(
    'aria-pressed="true"',
  );
  const drawer = outerHtml({ html, needle: "mdmark-filter-drawer" });
  const options = findTags({ html: drawer, needle: 'type="checkbox"' }).map(
    (tag) => tag.match(/value="([^"]*)"/)?.[1],
  );
  expect(options).toEqual(["設計", "表", "図"]);
});

// 行の追加の入力行を開いた表は行追加のボタンを出さない（正常系）
test("test_render_table_when_add_input", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const args = unchecked<TableOptions>({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態", "担当", "更新日"],
    rows: [
      ["設計", "未着手", "佐藤", "2026-11-20"],
      ["実装", "進行中", "鈴木", "2026-11-22"],
    ],
    rowKeys: ["t-1", "t-2"],
    addRow: true,
    addInput: addInputArgs({ key: "t-6", error: "" }),
  });
  // 実行
  const html = renderTable(args);
  // 検証
  expect(html).toContain('class="mdmark-table-add-input"');
  expect(html).not.toContain('class="mdmark-table-add-button"');
});

// 誤りが無いときは誤りの要素と aria-invalid を持たない（正常系）
test("test_render_add_input", async () => {
  // 準備
  const { renderAddInput } = await loadTable();
  // 実行
  const html = renderAddInput(addInputArgs({ key: "t-6", error: "" }));
  // 検証
  const labels = (html.match(/<label\b[\s\S]*?<\/label>/g) ?? []).map((label) =>
    plainText(label.replace(/<input\b[^>]*>/g, "")).trim(),
  );
  expect(labels).toEqual(["行のキー", "タイトル", "状態", "担当", "更新日"]);
  expect(findTag({ html, needle: 'class="mdmark-table-add-key"' })).toContain(
    'value="t-6"',
  );
  expect(html).not.toContain("aria-invalid");
  expect(html).not.toContain("mdmark-table-add-error");
});

// 誤りを行のキーの入力欄の下に出し、入力欄から指す（異常系）
test("test_render_add_input_when_error", async () => {
  // 準備
  const { renderAddInput } = await loadTable();
  const error =
    "行のキー <b>t-2</b> は既にあるため追加できませんでした。別のキーを入力してください。";
  // 実行
  const html = renderAddInput(addInputArgs({ key: "t-2", error }));
  // 検証
  const key = findTag({ html, needle: 'class="mdmark-table-add-key"' });
  expect(key).toContain('aria-invalid="true"');
  expect(key).toContain('aria-describedby="story-add-error"');
  const message = outerHtml({ html, needle: 'id="story-add-error"' });
  expect(plainText(message)).toBe(error);
  expect(message).not.toContain("<b>");
});

// 押した方法のボタンだけが押した状態（正常系）
test("test_render_filter_match", async () => {
  // 準備
  const { renderFilterMatch } = await loadTable();
  // 実行
  const html = renderFilterMatch({ label: "タグ", match: "all" });
  // 検証
  expect(findTag({ html, needle: 'class="mdmark-filter-match"' })).toContain(
    'aria-label="タグの絞り込みの方法"',
  );
  expect(findTag({ html, needle: 'data-match="all"' })).toContain(
    'aria-pressed="true"',
  );
  expect(findTag({ html, needle: 'data-match="any"' })).toContain(
    'aria-pressed="false"',
  );
});

// 狭い幅で隠す列と上揃えの列を属性と class にする（正常系）
test("test_render_table_when_column_display_options", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const columns = ["タイトル", "状態", "担当", "更新日"];
  const narrow = unchecked<TableOptions>({
    kind: "data",
    features: ["sort", "pin", "filter", "columns"],
    columns,
    rows: [
      ["列の幅を広げる", "進行中", "佐藤", "2026-11-20"],
      ["狭い幅で列を隠す", "未着手", "鈴木", "2026-11-28"],
    ],
    narrowHide: [
      { column: 2, maxWidth: 767 },
      { column: 3, maxWidth: 767 },
    ],
    narrowHidden: [2, 3],
  });
  const top = unchecked<TableOptions>({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns,
    rows: [
      ["列の幅を広げる", "進行中", "佐藤", "2026-11-20"],
      [
        "管理画面の台本の一覧を表のカスタム要素へ置き換え、狭い幅では今の工程・文字数・更新日時の列を隠し、操作の列を並べ替えないようにする",
        "未着手",
        "鈴木",
        "2026-11-28",
      ],
    ],
    valignTop: [0, 1, 2, 3],
  });
  // 実行
  const narrowHtml = renderTable(narrow);
  const topHtml = renderTable(top);
  // 検証
  expect(
    findTag({ html: narrowHtml, needle: 'class="mdmark-table"' }),
  ).toContain('data-narrow-hide="2:767 3:767"');
  const narrowCells = startTags(narrowHtml).filter(
    (tag) => /^<t[hd]\b/.test(tag) && tag.includes("is-narrow-hidden"),
  );
  expect(narrowCells).toHaveLength(6);
  for (const cell of narrowCells) {
    expect(cell).not.toMatch(/\shidden\b/);
  }
  expect(
    findTag({ html: narrowHtml, needle: 'class="mdmark-table-menu"' }),
  ).not.toContain("非表示");
  expect(findTag({ html: topHtml, needle: 'class="mdmark-table"' })).toContain(
    'data-valign-top="0 1 2 3"',
  );
  const cells = startTags(topHtml).filter((tag) => /^<t[hd]\b/.test(tag));
  // 本文の行のセル（`data-label` を持つ。一致なしの行のセルを除く）
  const bodyCells = cells.filter(
    (tag) => tag.startsWith("<td") && tag.includes("data-label="),
  );
  expect(bodyCells).toHaveLength(8);
  for (const cell of bodyCells) {
    expect(cell).toContain("mdmark-cell-top");
  }
  for (const cell of cells.filter((tag) => tag.startsWith("<th"))) {
    expect(cell).not.toContain("mdmark-cell-top");
  }
});

// 狭い幅で隠した列の目のアイコンを押せなくし、案内を加える（正常系）
test("test_render_table_settings_when_narrow_hidden", async () => {
  // 準備
  const { renderTableSettings } = await loadTable();
  const options = unchecked<Parameters<typeof renderTableSettings>[0]>({
    id: "t1",
    columns: ["タイトル", "状態", "担当", "更新日"],
    order: [0, 1, 2, 3],
    hidden: [],
    features: ["columns"],
    groups: [undefined, undefined, undefined, undefined],
    pinned: 0,
  });
  // 実行
  const html = renderTableSettings({
    ...options,
    narrowHidden: [2, 3],
  } satisfies Parameters<typeof renderTableSettings>[0]);
  const plain = renderTableSettings(options);
  // 検証
  const items = findTags({ html, needle: "mdmark-table-settings-item" });
  expect(items.map((tag) => /data-column="(\d+)"/.exec(tag)?.[1])).toEqual([
    "0",
    "1",
    "2",
    "3",
  ]);
  const eyes = findTags({ html, needle: "mdmark-table-settings-eye" });
  expect(eyes[1]).not.toMatch(/\sdisabled\b/);
  expect(eyes[1]).toContain('aria-label="「状態」を隠す"');
  expect(eyes[2]).toMatch(/\sdisabled\b/);
  expect(eyes[2]).toContain('aria-label="「担当」は幅が狭いため隠れています"');
  expect(eyes[3]).toMatch(/\sdisabled\b/);
  expect(eyes[3]).toContain(
    'aria-label="「更新日」は幅が狭いため隠れています"',
  );
  const note = plainText(
    outerHtml({ html, needle: "mdmark-table-settings-note" }),
  );
  expect(note).toContain("先頭の列は隠せません");
  expect(note).toContain(
    "幅が狭いため隠れている列は、表示を切り替えられません",
  );
  expect(
    plainText(outerHtml({ html: plain, needle: "mdmark-table-settings-note" })),
  ).not.toContain("幅が狭いため隠れている列");
});

// 上揃えの列の本文の td だけに mdmark-cell-top を付ける（正常系）
test("test_render_plain_table_when_valign_top", async () => {
  // 準備
  const { renderPlainTable } = await loadTable();
  // 実行
  const html = renderPlainTable(
    unchecked<TableOptions>({
      kind: "data",
      features: ["sort"],
      columns: ["タイトル", "状態", "担当"],
      rows: [
        ["設計", "未着手", "佐藤"],
        ["実装", "進行中", "鈴木"],
      ],
      valignTop: [0, 2],
    }),
  );
  // 検証
  const tds = startTags(html).filter((tag) => tag.startsWith("<td"));
  expect(tds).toHaveLength(6);
  expect(tds.map((tag) => tag.includes("mdmark-cell-top"))).toEqual([
    true,
    false,
    true,
    true,
    false,
    true,
  ]);
  for (const tag of startTags(html).filter((tag) => tag.startsWith("<th"))) {
    expect(tag).not.toContain("mdmark-cell-top");
  }
});

/** 属性の値の文字参照を元の文字に戻す */
const decodeAttribute = (value: string): string => {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
};

/** ドロワーの候補の `value` を、並んだ順に返却する */
const drawerOptions = (html: string): (string | undefined)[] => {
  const drawer = outerHtml({ html, needle: "mdmark-filter-drawer" });
  return findTags({ html: drawer, needle: 'type="checkbox"' }).map(
    (tag) => tag.match(/value="([^"]*)"/)?.[1],
  );
};

// チップの無い値の配列の列を、`arrayValues` の値で候補と照合を作る（正常系）
test("test_render_table_when_array_values_rendered", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const args = unchecked<TableOptions>({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態", "担当", "更新日", "タグ"],
    rows: [
      [
        "設計",
        "未着手",
        "佐藤",
        "2026-11-20",
        '<span class="app-tags">設計 / 表</span>',
      ],
      [
        "実装",
        "進行中",
        "鈴木",
        "2026-11-22",
        '<span class="app-tags">表</span>',
      ],
      [
        "取り下げた案",
        "完了",
        "佐藤",
        "2026-11-18",
        '<span class="app-tags">設計</span>',
      ],
      ["ピン止め", "完了", "田中", "2026-11-15", ""],
      [
        "行を押す",
        "未着手",
        "鈴木",
        "2026-11-21",
        '<span class="app-tags">設計 / 表 / 図</span>',
      ],
    ],
    filters: [{ column: 4, kind: "select", match: "any" }],
    filterValues: [{ column: 4, values: ["設計", "表"], match: "all" }],
    openFilter: 4,
    arrayColumns: [4],
    arrayValues: [
      { 4: ["設計", "表"] },
      { 4: ["表"] },
      { 4: ["設計"] },
      { 4: [] },
      { 4: ["設計", "表", "図"] },
    ],
  });
  // 実行
  const html = renderTable(args);
  // 検証
  const rows = rowsOf(innerHtml({ html, needle: "<tbody" })).filter(
    (row) => !row.includes("mdmark-table-empty"),
  );
  expect(rows).toHaveLength(5);
  const firstTag = findTags({ html: rows[0] ?? "", needle: "<td" })[4] ?? "";
  const values = firstTag.match(/data-values="([^"]*)"/)?.[1];
  expect(JSON.parse(decodeAttribute(values ?? ""))).toEqual(["設計", "表"]);
  expect(drawerOptions(html)).toEqual(["設計", "表", "図"]);
  expect(
    rows.map((row) => /\shidden\b/.test(row.match(/<tr\b[^>]*>/)?.[0] ?? "")),
  ).toEqual([false, true, true, true, false]);
});

// `filters[].options` を囲む要素に写し、ドロワーの候補をその順に並べる（正常系）
test("test_render_table_when_filter_options", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const args = unchecked<TableOptions>({
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["タイトル", "状態"],
    rows: [
      ["設計", "完了"],
      ["実装", "blocked"],
      ["取り下げた案", "未着手"],
      ["ピン止め", "archived"],
      ["行を押す", "進行中"],
    ],
    filters: [
      {
        column: 1,
        kind: "select",
        options: ["未着手", "停止中", "進行中", "完了"],
      },
    ],
    openFilter: 1,
  });
  // 実行
  const html = renderTable(args);
  // 検証
  const wrapper = findTag({ html, needle: 'class="mdmark-table"' });
  const options = wrapper.match(/data-filter-options="([^"]*)"/)?.[1];
  expect(JSON.parse(decodeAttribute(options ?? ""))).toEqual({
    1: ["未着手", "停止中", "進行中", "完了"],
  });
  expect(drawerOptions(html)).toEqual([
    "未着手",
    "進行中",
    "完了",
    "archived",
    "blocked",
  ]);
});

// `options` にある値をその順で先に、無い値を昇順で後ろに並べる（正常系）
test("test_order_filter_candidates", async () => {
  // 準備
  const { orderFilterCandidates } = await loadTable();
  const values = ["完了", "blocked", "未着手", "archived", "進行中"];
  // 実行
  const ordered = orderFilterCandidates({
    values,
    options: ["未着手", "停止中", "進行中", "完了"],
  });
  // 検証
  expect(ordered).toEqual(["未着手", "進行中", "完了", "archived", "blocked"]);
  expect(values).toEqual(["完了", "blocked", "未着手", "archived", "進行中"]);
});

// 数値を文字にした値を `options` の文字と照合し、残りを数の大きさの順に並べる（正常系）
test("test_order_filter_candidates_when_numbers", async () => {
  // 準備
  const { orderFilterCandidates } = await loadTable();
  // 実行
  const ordered = orderFilterCandidates({
    values: ["10", "2", "3", "1"],
    options: ["3", "1"],
  });
  // 検証
  expect(ordered).toEqual(["3", "1", "2", "10"]);
});

// `options` が無いときは先に出た順のまま（正常系）
test("test_order_filter_candidates_when_no_options", async () => {
  // 準備
  const { orderFilterCandidates } = await loadTable();
  // 実行
  const ordered = orderFilterCandidates({ values: ["b", "a"] });
  // 検証
  expect(ordered).toEqual(["b", "a"]);
});

// 候補を並びの順に描き、選んでいる値のみに checked を付ける（正常系）
test("test_render_filter_options", async () => {
  // 準備
  const { renderFilterOptions } = await loadTable();
  // 実行
  const html = renderFilterOptions({
    candidates: ["未着手", "<b>", "完了"],
    checked: ["完了", "保留"],
  });
  // 検証
  const items = html.match(/<li>[\s\S]*?<\/li>/g) ?? [];
  expect(items.map((item) => plainText(item))).toEqual([
    "未着手",
    "<b>",
    "完了",
  ]);
  expect(items.map((item) => /value="([^"]*)"/.exec(item)?.[1])).toEqual([
    "未着手",
    "&lt;b&gt;",
    "完了",
  ]);
  expect(items.map((item) => item.includes(" checked"))).toEqual([
    false,
    false,
    true,
  ]);
});

// 値ごとの並べ替えの順を囲みに写し、描いた直後の並びを番号の順にする（正常系）
test("test_render_table_when_sort_order", async () => {
  // 準備: 部品設計の SortOrderDescending・SortOrderAscending
  const { renderTable } = await loadTable();
  const base = {
    kind: "data",
    features: ["sort", "pin", "filter"],
    columns: ["名前", "状態", "更新日"],
    rows: [
      ["R1", "完了", "2026-11-01"],
      ["R2", "保留", "2026-11-02"],
      ["R3", "未着手", "2026-11-03"],
      ["R4", "進行中", "2026-11-04"],
      ["R5", "停止中", "2026-11-05"],
      ["R6", "未着手", "2026-11-06"],
    ],
    sortOrder: { 1: { 未着手: 1, 停止中: 2, 進行中: 3, 完了: 4 } },
  };
  const render = (extra: Record<string, unknown>) =>
    renderTable(unchecked<TableOptions>({ ...base, ...extra }));
  // 実行
  const descending = render({
    sort: { column: 1, direction: "descending" },
  });
  const ascending = render({ sort: { column: 1, direction: "ascending" } });
  const noSort = render({
    sort: { column: 1, direction: "descending" },
    noSort: [1],
  });
  const withoutSort = render({ features: ["pin", "filter"] });
  // 検証
  const sortOrderOf = (html: string) =>
    findTag({ html, needle: 'class="mdmark-table"' }).match(
      /data-sort-order="([^"]*)"/,
    )?.[1];
  const namesOf = (html: string) =>
    rowsOf(html)
      .filter((row) => !row.includes("mdmark-table-empty"))
      .map((row) => row.match(/<td\b[^>]*>([\s\S]*?)<\/td>/)?.[1])
      .filter((cell) => cell !== undefined)
      .map((cell) => plainText(cell).trim());
  for (const html of [descending, ascending]) {
    expect(JSON.parse(decodeAttribute(sortOrderOf(html) ?? ""))).toEqual({
      1: { 未着手: 1, 停止中: 2, 進行中: 3, 完了: 4 },
    });
  }
  expect(namesOf(descending)).toEqual(["R1", "R4", "R5", "R3", "R6", "R2"]);
  expect(namesOf(ascending)).toEqual(["R3", "R6", "R5", "R4", "R1", "R2"]);
  expect(sortOrderOf(noSort)).toBeUndefined();
  expect(sortOrderOf(withoutSort)).toBeUndefined();
});

// ページの操作を表を囲む要素の末尾に配置する（正常系）
test("test_render_table_when_pager", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const base = {
    kind: "data",
    features: ["sort"],
    columns: ["タイトル", "状態"],
    rows: [
      ["R1", "未着手"],
      ["R2", "進行中"],
    ],
    addRow: true,
  };
  // 実行
  const paged = renderTable(
    unchecked<TableOptions>({
      ...base,
      pager: { page: 2, pageSize: 2, total: 5 },
    }),
  );
  const plain = renderTable(unchecked<TableOptions>(base));
  // 検証
  const pager = outerHtml({
    html: paged,
    needle: 'class="mdmark-table-pager"',
  });
  expect(
    findTag({ html: paged, needle: 'class="mdmark-table-pager"' }),
  ).toContain('data-page="2"');
  expect(paged.endsWith(`${pager}</div>`)).toBe(true);
  expect(paged.indexOf(pager)).toBeGreaterThan(
    paged.indexOf('<div class="mdmark-table-scroll"'),
  );
  expect(paged.indexOf(pager)).toBeGreaterThan(
    paged.indexOf('<div class="mdmark-table-add"'),
  );
  expect(plain).not.toContain("mdmark-table-pager");
});

/** ページの操作の前へ・次へのボタンの開始タグ */
const pagerButtonTag = ({
  html,
  action,
}: {
  html: string;
  action: "prev" | "next";
}): string => findTag({ html, needle: `data-action="${action}"` });

/** ページの操作の範囲・番号・視覚的に隠した文字 */
const pagerTexts = (
  html: string,
): { range: string; page: string; hidden: string } => ({
  range: plainText(
    outerHtml({ html, needle: 'class="mdmark-table-pager-range"' }),
  ).trim(),
  page: plainText(
    outerHtml({
      html: outerHtml({ html, needle: 'class="mdmark-table-pager-page"' }),
      needle: 'aria-hidden="true"',
    }),
  ).trim(),
  hidden: plainText(
    outerHtml({
      html: outerHtml({ html, needle: 'class="mdmark-table-pager-page"' }),
      needle: 'class="mdmark-visually-hidden"',
    }),
  ).trim(),
});

// 件数と範囲・ページの番号・押せない前へを描く（正常系）
test("test_render_table_pager", async () => {
  // 準備
  const { renderTablePager } = await loadTable();
  // 実行
  const html = renderTablePager({ page: 1, pageSize: 50, total: 500 });
  // 検証
  const root = findTag({ html, needle: 'class="mdmark-table-pager"' });
  expect(root).toContain('role="group"');
  expect(root).toContain('aria-label="表のページ"');
  expect(root).toContain('data-page="1"');
  expect(root).toContain('data-page-size="50"');
  expect(pagerTexts(html)).toEqual({
    range: "500 件中 1〜50 件",
    page: "1 / 10",
    hidden: "10 ページ中 1 ページ目",
  });
  expect(pagerButtonTag({ html, action: "prev" })).toContain(
    'aria-disabled="true"',
  );
  expect(pagerButtonTag({ html, action: "next" })).toContain(
    'aria-disabled="false"',
  );
});

// 0 行は範囲を 0 件にし、前へ・次へを押せなくする（正常系）
test("test_render_table_pager_when_empty", async () => {
  // 準備
  const { renderTablePager } = await loadTable();
  // 実行
  const html = renderTablePager({ page: 1, pageSize: 2, total: 0 });
  // 検証
  const texts = pagerTexts(html);
  expect(texts.range).toBe("0 件");
  expect(texts.page).toBe("1 / 1");
  expect(pagerButtonTag({ html, action: "prev" })).toContain(
    'aria-disabled="true"',
  );
  expect(pagerButtonTag({ html, action: "next" })).toContain(
    'aria-disabled="true"',
  );
});

// 数を 3 桁ごとに区切り、最後のページの次へを押せなくする（正常系）
test("test_render_table_pager_when_large", async () => {
  // 準備
  const { renderTablePager } = await loadTable();
  // 実行
  const html = renderTablePager({ page: 13, pageSize: 1000, total: 12345 });
  // 検証
  const texts = pagerTexts(html);
  expect(texts.range).toBe("12,345 件中 12,001〜12,345 件");
  expect(texts.page).toBe("13 / 13");
  expect(pagerButtonTag({ html, action: "next" })).toContain(
    'aria-disabled="true"',
  );
});

/** 部品設計の CappedColumns・CappedWidened の 5 列の表の指定 */
const cappedOptions = {
  kind: "data" as const,
  features: ["sort", "pin", "filter", "resize"],
  columns: ["名前", "説明", "状態", "参照先", "補足"],
  rows: [["表の幅", "描画を速くする", "完了", "https://example.com/a", "幅"]],
  long: [1, 4],
  widthRanges: [{ column: 4, min: 40 }],
  overflow: true,
  capped: [1, 3, 4],
};

// 上限まで狭めた列の全てのセルに is-capped を付け、幅を変えた列にも残す（正常系）
test("test_render_table_when_capped", async () => {
  // 準備
  const { renderTable } = await loadTable();
  /** 見出しと本文のセルごとに、class を持つか */
  const marks = ({ html, name }: { html: string; name: string }): boolean[][] =>
    [/<th(?=[ >])[^>]*>/g, /<td(?=[ >])[^>]*>/g].map((pattern) =>
      (
        html.split('<tr class="mdmark-table-empty"')[0]?.match(pattern) ?? []
      ).map((tag) => tag.includes(name)),
    );
  // 実行
  const capped = renderTable(cappedOptions);
  const widened = renderTable({
    ...cappedOptions,
    widths: [{ column: 1, width: 480 }],
  });
  // 検証
  const expected = [false, true, false, true, true];
  expect(marks({ html: capped, name: "is-capped" })).toEqual([
    expected,
    expected,
  ]);
  expect(marks({ html: widened, name: "is-capped" })).toEqual([
    expected,
    expected,
  ]);
  expect(marks({ html: widened, name: "is-resized" })).toEqual([
    [false, true, false, false, false],
    [false, true, false, false, false],
  ]);
});

/** 部品設計の PrintStackedMixed の表の指定 */
const printMixedOptions = {
  kind: "data" as const,
  features: ["sort", "filter", "columns", "total"],
  columns: ["地域", "支店", "件数", "説明", "備考"],
  rows: [
    ["東日本", "札幌", "14", "受付で本人の確認を済ませる", "控えあり"],
    ["東日本", "仙台", "11", "必要な書類と控えを持参する", "控えなし"],
    ["東日本", "東京", "40", "窓口で控えを受け取る", "控えあり"],
  ],
  rowHeader: 1,
  mergeColumns: [0],
  long: [3],
  hiddenColumns: [4],
  totals: [{ column: 2, calc: "sum" as const }],
  printWidth: 900,
  printBreak: [3],
  filters: [{ column: 1, kind: "select" as const }],
  filterValues: [{ column: 1, values: ["札幌", "仙台"] }],
};

/** 行ごとの、class を持つセルの位置 */
const markedCells = ({
  html,
  name,
}: {
  html: string;
  name: string;
}): number[][] =>
  rowsOf(html)
    .filter((row) => !/^<tr class="mdmark-table-(?:empty|total)/.test(row))
    .map((row) =>
      (row.match(/<t[hd](?=[ >])[^>]*>/g) ?? []).flatMap((...[tag, index]) =>
        tag.includes(name) ? [index] : [],
      ),
    );

// 印刷に必要な幅と、折り返す列・結合で隠したセルの class を付ける（正常系）
test("test_render_table_when_print_width", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const fits = renderTable({
    kind: "data",
    features: ["sort", "pin", "filter", "resize"],
    columns: ["名前", "状態", "識別子", "資料"],
    rows: [["表の幅", "確認中", "example_identifier", "https://example.com/"]],
    widths: [{ column: 0, width: 900 }],
    printWidth: 420,
    printBreak: [2, 3],
  });
  const mixed = renderTable(printMixedOptions);
  // 検証
  expect(findTag({ html: fits, needle: "<table" })).toContain(
    'data-print-width="420"',
  );
  expect(findTag({ html: fits, needle: "is-print-container" })).toContain(
    'style="--mdmark-print-width:420px"',
  );
  expect(markedCells({ html: fits, name: "is-print-break" })).toEqual([
    [2, 3],
    [2, 3],
  ]);
  expect(markedCells({ html: mixed, name: "is-print-merged" })[2]).toEqual([0]);
  expect(mixed.split("is-print-merged")).toHaveLength(2);
});

// printWidth を省くと、印刷の属性と class を付けない（正常系）
test("test_render_table_when_print_width_omitted", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const options = {
    kind: "data" as const,
    features: ["sort"],
    columns: ["名前", "説明", "状態"],
    rows: [["表の幅", "受付で本人の確認を済ませる", "確認中"]],
    wide: [1],
  };
  // 実行
  const htmls = [
    renderTable(options),
    renderTable({ ...options, printBreak: [1] }),
  ];
  // 検証
  for (const html of htmls) {
    expect(html).not.toMatch(
      /data-print-width|is-print-container|is-print-break/,
    );
  }
});

// 表のメニューのボタンの場所を取る表（正常系）
test("test_render_table_when_menu_space", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const render = (options: Partial<TableOptions>) => {
    const html = renderTable({
      kind: "data",
      features: ["count", "pin"],
      columns: ["名前", "説明"],
      rows: [["なつめ", "描画を速くする"]],
      ...options,
    });
    const heads = findTags({
      html: innerHtml({ html, needle: "<thead" }),
      needle: "<th",
    }).filter((tag) => /^<th[ >]/.test(tag));
    const pins = findTags({ html, needle: "mdmark-pin" }).filter((tag) =>
      tag.startsWith("<button"),
    );
    return {
      space: findTag({ html, needle: 'class="mdmark-table"' }).includes(
        "data-menu-space",
      ),
      padded: heads.map((tag) => tag.includes("mdmark-th-menu-space")),
      pinned: pins.some((tag) => !/\shidden\b/.test(tag)),
    };
  };
  // 実行・検証
  expect(render({ overflow: true })).toEqual({
    space: true,
    padded: [false, false],
    pinned: true,
  });
  expect(render({ overflow: true, menuSpace: false })).toEqual({
    space: false,
    padded: [false, true],
    pinned: true,
  });
  expect(render({ menuSpace: true })).toEqual({
    space: true,
    padded: [false, false],
    pinned: false,
  });
  expect(render({})).toEqual({
    space: false,
    padded: [false, true],
    pinned: false,
  });
  expect(render({ features: ["pin"], overflow: true })).toEqual({
    space: false,
    padded: [false, false],
    pinned: true,
  });
});

/** 状態と担当の列を編集でき、3 行目を編集できない、行を押せない表の引数 */
const focusCellArgs = (extra: Record<string, unknown>) =>
  unchecked<TableOptions>({
    ...rowOptionsArgs(),
    pressable: undefined,
    editable: [1, 2],
    lockedRows: [2],
    rowClasses: undefined,
    cellClasses: undefined,
    ...extra,
  });

/** 本文の行ごとの `td` の開始タグ */
const bodyCellTags = (html: string): string[][] =>
  bodyRowsOf(html).map((row) =>
    startTags(row).filter((tag) => tag.startsWith("<td")),
  );

/** 指定した属性を持つセルの位置（`{行}-{列}`。0 始まり） */
const cellsWith = ({
  html,
  attribute,
}: {
  html: string;
  attribute: string;
}): string[] =>
  bodyCellTags(html).flatMap((...[tags, row]) =>
    tags.flatMap((...[tag, column]) =>
      tag.includes(attribute) ? [`${String(row)}-${String(column)}`] : [],
    ),
  );

// 行を押せない表は grid の役割を持ち、指定したセルのみを tabindex=0 にする（正常系）
test("test_render_table_when_focus_cell", async () => {
  // 準備
  const { renderTable } = await loadTable();
  const cases = [
    { focusCell: { row: 1, column: 2 } },
    {},
    { hiddenColumns: [1], features: ["sort", "columns"] },
  ];
  // 実行
  const htmls = cases.map((extra) => renderTable(focusCellArgs(extra)));
  // 検証
  expect(
    htmls.map((html) =>
      findTag({ html, needle: "<table" }).includes('role="grid"'),
    ),
  ).toEqual([true, true, true]);
  expect(
    htmls.flatMap((html) =>
      bodyRowsOf(html).filter((row) => /^<tr[^>]*tabindex/.test(row)),
    ),
  ).toEqual([]);
  expect(
    htmls.map((html) => cellsWith({ html, attribute: 'tabindex="0"' })),
  ).toEqual([["1-2"], ["0-1"], ["0-2"]]);
  const readonlyCells = [
    "0-0",
    "0-3",
    "1-0",
    "1-3",
    "2-0",
    "2-1",
    "2-2",
    "2-3",
    "3-0",
    "3-3",
  ];
  expect(
    htmls.map((html) => cellsWith({ html, attribute: 'aria-readonly="true"' })),
  ).toEqual([readonlyCells, readonlyCells, readonlyCells]);
});

// 行を押せる表と編集できる列の無い表には grid の役割を付けない（正常系）
test("test_render_table_when_pressable_or_not_editable", async () => {
  // 準備
  const { renderTable } = await loadTable();
  // 実行
  const htmls = [
    renderTable(focusCellArgs({ pressable: true, editable: [1] })),
    renderTable(focusCellArgs({ editable: undefined })),
  ];
  // 検証
  for (const html of htmls) {
    expect(html).not.toContain('role="grid"');
    expect(html).not.toContain("aria-readonly");
    expect(cellsWith({ html, attribute: "tabindex" })).toEqual([]);
  }
});

// 行を押せない表の役割とセルの属性を付ける（正常系）
test("test_render_plain_table_when_unpressable", async () => {
  // 準備
  const { renderPlainTable } = await loadTable();
  // 実行
  const html = renderPlainTable(
    unchecked<TableOptions>({
      kind: "data",
      features: ["sort"],
      columns: ["タイトル", "状態", "担当"],
      rows: [
        ["設計", "未着手", "佐藤"],
        ["実装", "進行中", "鈴木"],
      ],
      rowKeys: ["R1", "R2"],
      pressable: false,
      editable: [1],
      lockedRows: [0],
    }),
  );
  // 検証
  expect(findTag({ html, needle: "<table" })).toContain('role="grid"');
  expect(html).not.toContain("mdmark-row-pressable");
  expect(findTags({ html, needle: "<tr" }).join("")).not.toContain("tabindex");
  expect(cellsWith({ html, attribute: 'tabindex="0"' })).toEqual(["1-1"]);
  expect(cellsWith({ html, attribute: 'aria-readonly="true"' })).toEqual([
    "0-0",
    "0-1",
    "0-2",
    "1-0",
    "1-2",
  ]);
});

// 中身を 1 つの要素で包み、リンクと通知を後ろに並べる（正常系）
test("test_render_row_link", async () => {
  // 準備
  const { renderRowLink } = await loadTable();
  const { SLOT_MARKER } = await loadOwn();
  const content = "前の<strong>太字</strong>";
  // 実行
  const html = renderRowLink({ content, id: "r1", label: "前の太字" });
  const [head = ""] = renderRowLink({
    content: SLOT_MARKER,
    id: "r1",
    label: "前の太字",
  }).split(SLOT_MARKER);
  // 検証
  expect(innerHtml({ html, needle: "mdmark-row-link-cell" })).toMatch(
    /^<span class="mdmark-label-text">前の<strong>太字<\/strong><\/span><a class="mdmark-row-anchor"[\s\S]*<\/a><span class="mdmark-row-link-notice"[^>]*><\/span>$/,
  );
  expect(head.endsWith('<span class="mdmark-label-text">')).toBe(true);
});
