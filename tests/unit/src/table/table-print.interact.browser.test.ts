import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { runLayoutSteps } from "../../../../src/shared/layout-steps.logic.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { attachTables } from "../../../../src/table/table.interact.ts";
import type * as TablePrintInteractModule from "../../../../src/table/table-print.interact.ts";
import {
  addStyles,
  createRoot,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { renderDoc } from "../../helpers/render.ts";

/** 印刷の前後で表の幅を決める処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPrint = () =>
  loadSource(
    import.meta.glob<typeof TablePrintInteractModule>(
      "../../../../src/table/table-print.interact.ts",
    ),
  );

const detachers: Array<() => void> = [];
const hosts: HTMLElement[] = [];
const sheets = document.adoptedStyleSheets;

beforeAll(() => {
  addStyles();
});

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  for (const host of hosts.splice(0)) {
    host.remove();
  }
  removeRoots();
  document.adoptedStyleSheets = [...sheets];
  vi.restoreAllMocks();
});

/** 印刷の前のイベントを送信する */
const sendBeforePrint = (): void => {
  window.dispatchEvent(new Event("beforeprint"));
};

/** 印刷の後のイベントを送信する */
const sendAfterPrint = (): void => {
  window.dispatchEvent(new Event("afterprint"));
};

/** 列名とセルの並びから、マーカーで囲んだ表の Markdown を作る */
const tableOf = ({
  columns,
  rows,
  mark = '{"kind": "data"}',
}: {
  columns: string[];
  rows: string[][];
  mark?: string;
}): string =>
  [
    `<!-- table: ${mark} -->`,
    "",
    `| ${columns.join(" | ")} |`,
    `|${" --- |".repeat(columns.length)}`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
    "",
    "<!-- /table -->",
    "",
  ].join("\n");

/** 値の短い、指定した数の列の表 */
const shortTable = (count: number): string => {
  const numbers = Array.from({ length: count }, (...[, index]) => index + 1);
  return tableOf({
    columns: numbers.map((no) => `列${String(no)}`),
    rows: [1, 2].map(() => numbers.map((no) => `v${String(no)}`)),
  });
};

/** 要素の中の表を全て返却する */
const tablesOf = (root: ParentNode): HTMLTableElement[] => [
  ...root.querySelectorAll<HTMLTableElement>(".mdmark-table-scroll > table"),
];

/** 要素の中の最初の表と、表の囲み・表を包む要素を返却する */
const firstTable = (
  root: ParentNode,
): {
  table: HTMLTableElement;
  wrapper: HTMLElement;
  scroller: HTMLElement;
} => {
  const table = defined(tablesOf(root)[0]);
  return {
    table,
    wrapper: defined(table.closest<HTMLElement>(".mdmark-table") ?? undefined),
    scroller: defined(table.parentElement ?? undefined),
  };
};

/** Markdown を描き、表の操作を付ける */
const createOperated = (markdown: string): HTMLElement => {
  const { root } = createRoot(markdown);
  detachers.push(attachTables({ root }));
  return root;
};

/** `adoptedStyleSheets` の全ての規則の文字 */
const ruleTexts = (root: DocumentOrShadowRoot): string[] =>
  root.adoptedStyleSheets.map((sheet) =>
    [...sheet.cssRules].map((rule) => rule.cssText).join("\n"),
  );

/** `CSS.supports` のうち、指定したプロパティだけを対応しないものにする */
const denySupport = (denied: (property: string) => boolean): void => {
  const original = CSS.supports.bind(CSS);
  vi.spyOn(CSS, "supports").mockImplementation(
    (...[property, value]: string[]) =>
      !denied(property ?? "") &&
      (value === undefined
        ? original(property ?? "")
        : original(property ?? "", value)),
  );
};

// 全てに対応するブラウザで真を返却する（正常系）
test("test_supports_print_stack", async () => {
  // 準備
  const { supportsPrintStack } = await loadPrint();
  // 実行
  const result = supportsPrintStack();
  // 検証
  expect(result).toBe(true);
});

// 1 つでも対応しなければ偽を返却する（正常系）
test("test_supports_print_stack_when_unsupported", async () => {
  // 準備
  const { supportsPrintStack } = await loadPrint();
  denySupport((property) => property.includes("contain-intrinsic-inline-size"));
  // 実行
  const result = supportsPrintStack();
  // 検証
  expect(result).toBe(false);
});

// 長文・長い単語・行内のコード・リンクの列を返却する（正常系）
test("test_print_break_columns", async () => {
  // 準備
  const { printBreakColumns } = await loadPrint();
  const word = "a".repeat(40);
  const { root } = createRoot(
    tableOf({
      columns: ["値", "説明", "識別子", "コード", "資料", "見出し"],
      rows: [
        [
          "v",
          "短い説明",
          word,
          `\`${word}\``,
          "[資料](https://example.com/)",
          "[見出し](#a)",
        ],
      ],
    }),
  );
  const { table, wrapper } = firstTable(root);
  wrapper.dataset["long"] = "1";
  // 実行
  const columns = printBreakColumns({ table, wrapper, columnCount: 6 });
  // 検証
  expect([...columns].sort()).toEqual([1, 2, 3, 4]);
});

// 列を並べ替えた表では、今の並びの位置を返却する（正常系）
test("test_print_break_columns_when_reordered", async () => {
  // 準備
  const { printBreakColumns } = await loadPrint();
  const root = createRootFromHtml(
    '<div class="mdmark-table" data-long="0"><div class="mdmark-table-scroll"><table><thead><tr><th data-col="1">状態</th><th data-col="0">説明</th></tr></thead><tbody><tr><td data-col="1">済</td><td data-col="0">長い説明</td></tr></tbody></table></div></div>',
  );
  // 実行
  const columns = printBreakColumns({ ...firstTable(root), columnCount: 2 });
  // 検証
  expect([...columns]).toEqual([1]);
});

// 行の詳細と通知の行は判定に使用しない（正常系）
test("test_print_break_columns_when_row_detail", async () => {
  // 準備
  const { printBreakColumns } = await loadPrint();
  const word = "a".repeat(40);
  const root = createRootFromHtml(
    `<div class="mdmark-table"><div class="mdmark-table-scroll"><table><thead><tr><th>名前</th><th>値</th></tr></thead><tbody><tr><td>a</td><td>1</td></tr><tr class="mdmark-row-detail"><td colspan="2">${word}</td></tr><tr class="mdmark-table-empty"><td colspan="2">${word}</td></tr></tbody></table></div></div>`,
  );
  // 実行
  const columns = printBreakColumns({ ...firstTable(root), columnCount: 2 });
  // 検証
  expect([...columns]).toEqual([]);
});

// 改行とチップで区切った短い単語を、1 つの長い単語として数えない（正常系）
test("test_print_break_columns_when_line_break", async () => {
  // 準備
  const { printBreakColumns } = await loadPrint();
  const chips = ["alpha_one", "beta_two_x", "gamma_three", "delta_four"];
  const root = createRootFromHtml(
    `<div class="mdmark-table"><div class="mdmark-table-scroll"><table><thead><tr><th>改行</th><th>チップ</th><th>長い単語</th></tr></thead><tbody><tr><td>${chips.join("<br>")}</td><td>${chips.map((chip) => `<span class="mdmark-cell-chip">${chip}</span>`).join("")}</td><td>a<br>${"b".repeat(33)}</td></tr></tbody></table></div></div>`,
  );
  // 実行
  const columns = printBreakColumns({ ...firstTable(root), columnCount: 3 });
  // 検証
  expect([...columns]).toEqual([2]);
});

/** 3 列の短い表の列名と行 */
const SMALL_COLUMNS = ["名前", "状態", "更新日"];
const SMALL_ROWS = [["受付", "確認中", "2026-10-01"]];

/** 表の必要な幅を測る処理を最後まで進める */
const measure = async (table: HTMLTableElement): Promise<number> => {
  const { measurePrintWidth } = await loadPrint();
  return defined(runLayoutSteps([measurePrintWidth(table)])[0]);
};

// 印刷で出さない操作の幅と、つまみで変えた幅を含めずに測る（正常系）
test("test_measure_print_width", async () => {
  // 準備
  const markdown = tableOf({ columns: SMALL_COLUMNS, rows: SMALL_ROWS });
  const plain = firstTable(createOperated(markdown)).table;
  const resized = firstTable(createOperated(markdown)).table;
  const head = defined(resized.tHead?.rows[0]?.cells[0]);
  head.classList.add("is-resized");
  head.style.width = "900px";
  head.style.minWidth = "900px";
  const cells = ({ tag, texts }: { tag: string; texts: string[] }): string =>
    `<tr>${texts.map((text) => `<${tag} style="padding:0.35em 0.5em;white-space:nowrap;min-width:0">${text}</${tag}>`).join("")}</tr>`;
  const reference = defined(
    createRootFromHtml(
      `<table style="display:table;box-sizing:border-box;width:min-content;max-width:none">${cells({ tag: "th", texts: SMALL_COLUMNS })}${SMALL_ROWS.map((row) => cells({ tag: "td", texts: row })).join("")}</table>`,
    ).querySelector("table") ?? undefined,
  );
  // 実行
  const widths = [await measure(plain), await measure(resized)];
  // 検証
  expect(widths[0]).toBe(widths[1]);
  expect(
    Math.abs(defined(widths[0]) - reference.getBoundingClientRect().width),
  ).toBeLessThanOrEqual(2);
});

// 折り返す列を 10em として測る（正常系）
test("test_measure_print_width_when_break_column", async () => {
  // 準備
  const tables = ["あ".repeat(120), "短い"].map((text) => {
    const { table } = firstTable(
      createOperated(tableOf({ columns: ["No", "説明"], rows: [["1", text]] })),
    );
    for (const row of table.querySelectorAll(
      "tr:not(.mdmark-table-empty, .mdmark-row-detail)",
    )) {
      row.children[1]?.classList.add("is-print-break");
    }
    return table;
  });
  // 実行
  const widths = [];
  for (const table of tables) {
    widths.push(await measure(table));
  }
  // 検証
  expect(widths[0]).toBe(widths[1]);
});

// 行の詳細の中身を数えない（正常系）
test("test_measure_print_width_when_row_detail", async () => {
  // 準備
  const markdown = tableOf({ columns: SMALL_COLUMNS, rows: SMALL_ROWS });
  const { table } = firstTable(createOperated(markdown));
  const detailed = firstTable(createOperated(markdown)).table;
  const row = defined(detailed.tBodies[0]).insertRow();
  row.className = "mdmark-row-detail";
  const cell = row.insertCell();
  cell.colSpan = 3;
  cell.textContent = "あ".repeat(120);
  // 実行
  const widths = [await measure(table), await measure(detailed)];
  // 検証
  expect(widths[0]).toBe(widths[1]);
});

// 測った後の表の外観と幅を変えない（正常系）
test("test_measure_print_width_when_finished", async () => {
  // 準備
  const { table, scroller } = firstTable(
    createOperated(tableOf({ columns: SMALL_COLUMNS, rows: SMALL_ROWS })),
  );
  const snapshot = () => ({
    className: scroller.className,
    widths: [...table.querySelectorAll("th")].map((th) => th.offsetWidth),
  });
  const before = snapshot();
  // 実行
  await measure(table);
  // 検証
  expect(table.hasAttribute("data-auto-width")).toBe(true);
  expect(snapshot()).toEqual(before);
});

// 規則を加え、取り除く関数で自分のものだけを除く（正常系）
test("test_add_print_stack_rules", async () => {
  // 準備
  const { addPrintStackRules } = await loadPrint();
  const first = new CSSStyleSheet();
  const last = new CSSStyleSheet();
  document.adoptedStyleSheets = [first];
  // 実行
  const remove = addPrintStackRules({ root: document, widths: [923] });
  const added = ruleTexts(document);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, last];
  remove();
  // 検証
  expect(added).toHaveLength(2);
  expect(added[1]).toContain("(width < 923px)");
  expect([...document.adoptedStyleSheets]).toEqual([first, last]);
  expect(document.adoptedStyleSheets[0]).toBe(first);
  expect(document.adoptedStyleSheets[1]).toBe(last);
});

/** 印刷の前後の受け取りを付け、後始末のために削除する関数を記録する */
const attachPrintTo = async (root: HTMLElement): Promise<() => void> => {
  const { attachTablePrint } = await loadPrint();
  const detach = attachTablePrint(root);
  detachers.push(detach);
  return detach;
};

// 印刷の前に属性・class・規則を付け、印刷の後に全て取り除く（正常系）
test("test_attach_table_print", async () => {
  // 準備
  const root = createOperated(`${shortTable(24)}\n${shortTable(3)}`);
  await attachPrintTo(root);
  const html = root.innerHTML;
  const count = document.adoptedStyleSheets.length;
  // 実行
  sendBeforePrint();
  // 検証
  const tables = tablesOf(root);
  expect(tables).toHaveLength(2);
  for (const table of tables) {
    const width = Number(table.dataset["printWidth"]);
    const scroller = defined(table.parentElement ?? undefined);
    expect(width).toBeGreaterThan(0);
    expect(scroller.classList.contains("is-print-container")).toBe(true);
    expect(scroller.style.getPropertyValue("--mdmark-print-width")).toBe(
      `${String(width)}px`,
    );
  }
  expect(document.adoptedStyleSheets).toHaveLength(count + 1);
  // 実行
  sendAfterPrint();
  // 検証
  expect(root.innerHTML).toBe(html);
  expect(document.adoptedStyleSheets).toHaveLength(count);
});

// 結合で隠したセルにのみ印刷で出す class を付ける（正常系）
test("test_attach_table_print_when_merged", async () => {
  // 準備
  const columns = ["地域", "支店", "件数", "備考"];
  const { root } = createRoot(
    [
      tableOf({
        columns,
        rows: [
          ["東日本", "札幌", "14", "あり"],
          ["^^", "仙台", "<<", "なし"],
        ],
      }),
      tableOf({
        columns,
        rows: [
          ["東日本", "札幌", "14", "あり"],
          ["^^", "仙台", "11", "なし"],
        ],
        mark: '{"kind": "data", "columns": {"備考": {"hidden": true}}}',
      }),
      tableOf({ columns, rows: [["東日本", "札幌", "14", "あり"]] }),
    ].join("\n"),
  );
  detachers.push(attachTables({ root }));
  for (const row of defined(tablesOf(root)[2]).rows) {
    row.cells[3]?.classList.add("is-narrow-hidden");
  }
  await attachPrintTo(root);
  // 実行
  sendBeforePrint();
  // 検証
  const marked = tablesOf(root).map((table) =>
    [...table.rows].map((row) =>
      [...row.cells].flatMap((...[cell, index]) =>
        cell.classList.contains("is-print-merged") ? [index] : [],
      ),
    ),
  );
  expect(marked.map((rows) => rows.filter((row) => row.length > 0))).toEqual([
    [[0, 2]],
    [[0]],
    [],
  ]);
});

// 配置の無い表は測らない（正常系）
test("test_attach_table_print_when_not_rendered", async () => {
  // 準備
  const { root } = createRoot(shortTable(3));
  const section = document.createElement("div");
  section.style.display = "none";
  section.append(...root.childNodes);
  root.append(section);
  await attachPrintTo(root);
  const count = document.adoptedStyleSheets.length;
  // 実行
  sendBeforePrint();
  // 検証
  expect(tablesOf(root)).toHaveLength(1);
  expect(firstTable(root).table.hasAttribute("data-print-width")).toBe(false);
  expect(document.adoptedStyleSheets).toHaveLength(count);
});

// 内側の要素が先に測った表を、外側が測り直さず取り除かない（正常系）
test("test_attach_table_print_when_nested", async () => {
  // 準備
  const inner = createOperated(shortTable(3));
  const outer = createRootFromHtml("");
  outer.append(inner);
  await attachPrintTo(inner);
  const detachOuter = await attachPrintTo(outer);
  const count = document.adoptedStyleSheets.length;
  // 実行
  sendBeforePrint();
  detachOuter();
  // 検証
  expect(firstTable(inner).table.hasAttribute("data-print-width")).toBe(true);
  expect(document.adoptedStyleSheets).toHaveLength(count + 1);
});

// 対応しないブラウザでは何も付けない（正常系）
test("test_attach_table_print_when_unsupported", async () => {
  // 準備
  const root = createOperated(shortTable(24));
  await attachPrintTo(root);
  const html = root.innerHTML;
  const count = document.adoptedStyleSheets.length;
  denySupport(() => true);
  // 実行
  sendBeforePrint();
  // 検証
  expect(root.innerHTML).toBe(html);
  expect(document.adoptedStyleSheets).toHaveLength(count);
});

// 印刷の途中で削除すると、付けたものも取り除く（正常系）
test("test_attach_table_print_when_detached", async () => {
  // 準備
  const root = createOperated(shortTable(24));
  const detach = await attachPrintTo(root);
  const count = document.adoptedStyleSheets.length;
  sendBeforePrint();
  const printed = firstTable(root).table.hasAttribute("data-print-width");
  // 実行
  detach();
  sendBeforePrint();
  // 検証
  expect(printed).toBe(true);
  expect(firstTable(root).table.hasAttribute("data-print-width")).toBe(false);
  expect(document.adoptedStyleSheets).toHaveLength(count);
});

// `afterprint` が届かずに 2 回目の印刷を始めても、規則を重ねない（正常系）
test("test_attach_table_print_when_printed_twice", async () => {
  // 準備
  const root = createOperated(shortTable(24));
  await attachPrintTo(root);
  const html = root.innerHTML;
  const count = document.adoptedStyleSheets.length;
  // 実行
  sendBeforePrint();
  sendBeforePrint();
  const printing = document.adoptedStyleSheets.length;
  sendAfterPrint();
  // 検証
  expect(printing).toBe(count + 1);
  expect(document.adoptedStyleSheets).toHaveLength(count);
  expect(root.innerHTML).toBe(html);
});

// shadow root の中の表の規則を、その shadow root に加える（正常系）
test("test_attach_table_print_when_shadow_root", async () => {
  // 準備
  const host = document.createElement("div");
  document.body.append(host);
  hosts.push(host);
  const shadow = host.attachShadow({ mode: "open" });
  const root = document.createElement("div");
  root.className = "mdmark";
  root.innerHTML = renderDoc({ markdown: shortTable(24) }).html;
  shadow.append(root);
  await attachPrintTo(root);
  const count = document.adoptedStyleSheets.length;
  // 実行
  sendBeforePrint();
  // 検証
  expect(shadow.adoptedStyleSheets).toHaveLength(1);
  expect(document.adoptedStyleSheets).toHaveLength(count);
});

// 絞り込みで隠した階層の表の行を、「列名: 値」の並びに出さない（正常系）
test("test_attach_table_print_when_tree_filtered", async () => {
  // 準備
  const names = Array.from(
    { length: 23 },
    (...[, index]) => `列${String(index + 1)}`,
  );
  const root = createOperated(
    tableOf({
      columns: ["キー", ...names],
      rows: ["a", "a.b", "c", "d"].map((key) => [
        key,
        ...names.map(() => `v_${key}`),
      ]),
      mark: '{"kind": "data", "tree": {"key": {"column": "キー"}}, "columns": {"列1": {"filter": {"type": "text"}}}}',
    }),
  );
  const size = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(718, 800);
  root.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const input = defined(
    root.querySelector<HTMLInputElement>(".mdmark-filter-drawer input") ??
      undefined,
  );
  input.value = "v_c";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await attachPrintTo(root);
  // 実行
  sendBeforePrint();
  await cdp().send("Emulation.setEmulatedMedia", { media: "print" });
  const displays = [
    ...root.querySelectorAll<HTMLTableRowElement>("tr.mdmark-tree-row"),
  ].map((row) => [row.hidden, getComputedStyle(row).display]);
  await cdp().send("Emulation.setEmulatedMedia", { media: "" });
  await page.viewport(size.width, size.height);
  // 検証
  expect(displays).toEqual([
    [true, "none"],
    [true, "none"],
    [false, "grid"],
    [true, "none"],
  ]);
});

/** 印刷の媒体での測定を確認する表（短い値・9 列・飾りを持つ値・集計の行・長文の列） */
const MEDIA_TABLES = [
  tableOf({ columns: SMALL_COLUMNS, rows: SMALL_ROWS }),
  tableOf({
    columns: Array.from({ length: 9 }, () => "列の名前"),
    rows: [Array.from({ length: 9 }, () => "値の文字の列")],
  }),
  tableOf({
    columns: ["飾り", "リンク", "バッジ"],
    rows: [
      [
        "**強い文字** と `code-value`",
        "[資料](https://example.com/a)",
        "`badge:新規の機能` の値",
      ],
    ],
  }),
  tableOf({
    columns: ["名前の列", "数", "状態の列"],
    rows: [
      ["項目の名前", "1200", "進行中の値"],
      ["項目 2", "3400", "完了"],
    ],
    mark: '{"kind": "data", "header": {"columns": 1}, "columns": {"数": {"total": [{"calc": "sum"}]}}}',
  }),
  tableOf({
    columns: ["No", "説明"],
    rows: [["1 番目の値", "とても長い文".repeat(20)]],
  }),
];

// 印刷の媒体で測っても、画面の媒体で測った幅と同じにする（正常系）
test("test_measure_print_width_when_print_media", async () => {
  // 準備
  const tables = MEDIA_TABLES.map((markdown) =>
    firstTable(createOperated(markdown)),
  );
  // 折り返す列には、印刷の前の処理と同じ判定で class を付ける
  const { printBreakColumns } = await loadPrint();
  for (const { table, wrapper } of tables) {
    const columnCount = defined(table.tHead?.rows[0]).cells.length;
    const breaks = printBreakColumns({ table, wrapper, columnCount });
    for (const row of table.rows) {
      for (const index of breaks) {
        row.cells[index]?.classList.add("is-print-break");
      }
    }
  }
  const size = { width: window.innerWidth, height: window.innerHeight };
  /** 指定した媒体で全ての表を測る */
  const measureIn = async (media: "" | "print"): Promise<number[]> => {
    await cdp().send("Emulation.setEmulatedMedia", { media });
    const widths = [];
    for (const { table } of tables) {
      widths.push(await measure(table));
    }
    return widths;
  };
  // 実行
  const results = [];
  for (const width of [1280, 390]) {
    await page.viewport(width, 800);
    results.push({
      screen: await measureIn(""),
      print: await measureIn("print"),
    });
  }
  await cdp().send("Emulation.setEmulatedMedia", { media: "" });
  await page.viewport(size.width, size.height);
  // 検証
  for (const { screen, print } of results) {
    expect(print).toEqual(screen);
  }
});
