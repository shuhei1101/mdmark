import { afterEach, expect, test, vi } from "vitest";
import type * as LayoutStepsLogicModule from "../../../../src/shared/layout-steps.logic.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { renderTableTools } from "../../../../src/table/table.part.ts";
import type * as TableCodeWrapInteractModule from "../../../../src/table/table-code-wrap.interact.ts";
import type * as TableWidthInteractModule from "../../../../src/table/table-width.interact.ts";
import { addStyles, createRoot, removeRoots } from "../../helpers/dom.ts";
import { countLayouts } from "../../helpers/layout-steps.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 1 列の幅の上限が効かない割合（上限を確認しないテストで使用する） */
const NO_CAP_RATIO = 100;

/** 処理を書き込みと読み取りにまとめて進める処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLayoutSteps = () =>
  loadSource(
    import.meta.glob<typeof LayoutStepsLogicModule>(
      "../../../../src/shared/layout-steps.logic.ts",
    ),
  );

/** `attachAutoColumnWidths` の引数。`onApply`・`onDecided` は工程に区切らない関数で指定する */
type AttachParams = {
  table: HTMLTableElement;
  options: Omit<
    TableWidthInteractModule.AutoColumnWidthsOptions,
    "onApply" | "onDecided"
  > & {
    onApply?: () => void;
    onDecided?: () => void;
  };
};

/** 列の幅を自動で決める処理のファイルを読み込む（ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL を組んで読み込む） */
const importTableWidth = (): Promise<typeof TableWidthInteractModule> =>
  import(
    /* @vite-ignore */ new URL(
      "../../../../src/table/table-width.interact.ts",
      import.meta.url,
    ).href
  );

/** 見出しのセルに外側の幅を入れる処理（実装が無い間は、使用するテストのみが失敗する） */
const { writeColumnWidth } = await import(
  "../../../../src/table/table-resize.interact.ts"
);

/** 工程に区切らない関数を、工程に区切った処理を返却する関数にする */
const toSteps = (run: () => void) =>
  function* (): LayoutStepsLogicModule.LayoutSteps<void> {
    yield "write";
    run();
  };

/** 列の幅を自動で決める処理を、工程に区切った処理を最後まで進める関数にして返却する（実装が無い間は各テストが個別に失敗する） */
const loadTableWidth = async () => {
  const { runLayoutSteps } = await loadLayoutSteps();
  const { measureColumns, attachAutoColumnWidths, ...rest } =
    await importTableWidth();
  return {
    ...rest,
    measureColumns: (params: Parameters<typeof measureColumns>[0]) =>
      defined(runLayoutSteps([measureColumns(params)])[0]),
    attachAutoColumnWidths: ({
      table,
      options: { onApply, onDecided, ...options },
    }: AttachParams) => {
      const attached = defined(
        runLayoutSteps([
          attachAutoColumnWidths({
            table,
            options: {
              ...options,
              ...(onApply ? { onApply: toSteps(onApply) } : {}),
              ...(onDecided ? { onDecided: toSteps(onDecided) } : {}),
            },
          }),
        ])[0],
      );
      return {
        ...attached,
        refresh: () => runLayoutSteps([attached.refresh()]),
        columnsChanged: () => runLayoutSteps([attached.columnsChanged()]),
        redistribute: () => runLayoutSteps([attached.redistribute()]),
        remeasure: () => runLayoutSteps([attached.remeasure()]),
      };
    },
  };
};

/** 表の中の長い行内のコードに折り返す位置を入れる処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadCodeWrap = () =>
  loadSource(
    import.meta.glob<typeof TableCodeWrapInteractModule>(
      "../../../../src/table/table-code-wrap.interact.ts",
    ),
  );

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
  vi.restoreAllMocks();
});

/** 全角の文字を指定した数だけ並べる */
const wide = (count: number): string => "あ".repeat(count);

/** インターフェース定義『文書を描く』の「正常系（列の幅を中身から決める）」の 6 列の表 */
const CONTENT_TABLE = [
  '<!-- table: {"kind": "data"} -->',
  "",
  "| No | 状態 | 更新日 | 名前 | 手順 | 説明 |",
  "| --- | --- | --- | --- | --- | --- |",
  ...[1, 2, 3].map(
    (no) =>
      `| ${String(no)} | \`badge:対応中\` | 2026-11-0${String(no)} | ${wide(6)} | ${wide(10)}<br>${wide(8)}<br>${wide(6)} | ${wide(120)} |`,
  ),
  "",
  "<!-- /table -->",
  "",
].join("\n");

/** 描く先の要素の幅を決める */
const setRootWidth = ({
  root,
  width,
}: {
  root: HTMLElement;
  width: number;
}): void => {
  root.style.boxSizing = "border-box";
  root.style.width = `${String(width)}px`;
};

/** 描いた表の囲み・表・包む要素・最下段の見出しのセルを返却する */
const tableParts = (
  root: HTMLElement,
): {
  wrapper: HTMLElement;
  table: HTMLTableElement;
  scroller: HTMLElement;
  headCells: HTMLTableCellElement[];
} => {
  const wrapper = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapper) {
    throw new Error("表が無い");
  }
  const table = wrapper.querySelector("table");
  const scroller = wrapper.querySelector<HTMLElement>(".mdmark-table-scroll");
  const head = table?.tHead?.rows;
  if (!table || !scroller || !head) {
    throw new Error("表が無い");
  }
  return {
    wrapper,
    table,
    scroller,
    headCells: [...(head[head.length - 1]?.cells ?? [])],
  };
};

/** セルの中に文字を折り返さずに置いたときの幅に、余白と罫線と 2px を足して切り上げる */
const expectedWidth = ({
  cell,
  text,
}: {
  cell: HTMLElement;
  text: string;
}): number => {
  const probe = document.createElement("span");
  probe.style.cssText =
    "position:absolute;visibility:hidden;white-space:nowrap";
  probe.textContent = text;
  cell.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  const style = getComputedStyle(cell);
  const padding =
    Number.parseFloat(style.paddingLeft) +
    Number.parseFloat(style.paddingRight) +
    Number.parseFloat(style.borderLeftWidth) +
    Number.parseFloat(style.borderRightWidth);
  return Math.ceil(width + padding + 2);
};

/** 描画の更新を 2 回待つ（`ResizeObserver` の呼び出しが済むまで） */
const nextFrames = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        resolve();
      }),
    );
  });

/** 見出しのセルの `--mdmark-auto-width` を数で返却する（無ければ `NaN`） */
const autoWidthOf = (cell: HTMLElement | undefined): number =>
  Number.parseFloat(cell?.style.getPropertyValue("--mdmark-auto-width") ?? "");

// 改行で分けた行のうち最も長い行と、最も長い半角の単語を測る（正常系）
test("test_measure_columns", async () => {
  // 準備
  addStyles();
  const { measureColumns } = await loadTableWidth();
  const { root } = createRoot(
    [
      "| 短い | 単語 | 隠す |",
      "| --- | --- | --- |",
      "| ab<br>abcdef | x hello-world y | z |",
      "",
    ].join("\n"),
  );
  root.style.font = "14px/1.5 monospace";
  const { table, headCells } = tableParts(root);
  for (const row of table.rows) {
    row.cells[2]?.setAttribute("hidden", "");
  }
  const bodyCells = table.tBodies[0]?.rows[0]?.cells;
  if (!bodyCells?.[0] || !bodyCells[1]) {
    throw new Error("本文のセルが無い");
  }
  const longest = expectedWidth({ cell: bodyCells[0], text: "abcdef" });
  const longestWord = expectedWidth({
    cell: bodyCells[1],
    text: "hello-world",
  });
  // 実行
  const columns = measureColumns({ table, headCells });
  // 検証
  expect(columns.map((column) => column.column)).toEqual([0, 1]);
  expect(columns[0]).toMatchObject({ longest, em: 14 });
  expect(columns[1]).toMatchObject({ longestWord });
  expect(table.querySelector("span[style*='visibility']")).toBeNull();
});

// 先頭から MEASURE_ROWS 行までだけを測る（正常系）
test("test_measure_columns_when_rows_limited", async () => {
  // 準備
  addStyles();
  const { measureColumns, MEASURE_ROWS } = await loadTableWidth();
  const rows = Array.from({ length: MEASURE_ROWS + 1 }, (...[, index]) =>
    index === MEASURE_ROWS ? `| ${wide(60)} |` : "| あ |",
  );
  const { root } = createRoot(["| 列 |", "| --- |", ...rows, ""].join("\n"));
  const { table, headCells } = tableParts(root);
  const lastCell = table.tBodies[0]?.rows.item(MEASURE_ROWS)?.cells[0];
  if (!lastCell) {
    throw new Error("201 行目のセルが無い");
  }
  const longLine = expectedWidth({ cell: lastCell, text: wide(60) });
  // 実行
  const [column] = measureColumns({ table, headCells });
  // 検証
  expect(MEASURE_ROWS).toBe(200);
  expect(column?.longest).toBeLessThan(longLine);
});

/** セルの並びを返却する。足りないセルがあればテストを止める */
const requireCells = (
  cells: Array<HTMLTableCellElement | undefined>,
): HTMLTableCellElement[] => {
  if (cells.some((cell) => !cell)) {
    throw new Error("セルが無い");
  }
  return cells as HTMLTableCellElement[];
};

/** 用語の単語と、その意味を持つツールチップの HTML */
const termHtml = ({
  word,
  meaning,
  open = false,
}: {
  word: string;
  meaning: string;
  open?: boolean;
}): string =>
  `<span class="mdmark-term-wrap"><span class="mdmark-term">${word}</span><span class="mdmark-term-tip${open ? " is-open" : ""}">${meaning}</span></span>`;

// ツールチップとスクリーンリーダー用の文字を測らない（正常系）
test("test_measure_columns_when_hidden_text", async () => {
  // 準備
  addStyles();
  const { measureColumns } = await loadTableWidth();
  const { root } = createRoot(
    ["| 名前 | 列 |", "| --- | --- |", "| ab | cd |", ""].join("\n"),
  );
  root.style.font = "14px/1.5 monospace";
  const { table, headCells } = tableParts(root);
  const [head0, head1, cell0, cell1] = requireCells([
    ...headCells,
    ...(table.tBodies[0]?.rows[0]?.cells ?? []),
  ]);
  const meaning = "a".repeat(40);
  defined(head0).innerHTML =
    `<span class="mdmark-th">${termHtml({ word: "名前", meaning })}</span>`;
  defined(cell0).innerHTML = termHtml({ word: "ab", meaning, open: true });
  defined(cell1).innerHTML =
    `cd<sup class="mdmark-fn-ref"><a class="mdmark-fn-link"><span class="mdmark-visually-hidden">脚注 </span>1</a><span class="mdmark-fn-tip">${meaning}</span></sup>`;
  const head = expectedWidth({ cell: defined(head0), text: "名前" });
  const longest0 = Math.max(
    head,
    expectedWidth({ cell: defined(cell0), text: "ab" }),
  );
  const longest1 = Math.max(
    expectedWidth({ cell: defined(head1), text: "列" }),
    expectedElementWidth({
      cell: defined(cell1),
      html: 'cd<sup class="mdmark-fn-ref"><a class="mdmark-fn-link">1</a></sup>',
    }),
  );
  const meaningWidth = expectedWidth({ cell: defined(cell0), text: meaning });
  // 実行
  const columns = measureColumns({ table, headCells });
  // 検証
  expect(columns.map(({ head, longest }) => ({ head, longest }))).toEqual([
    { head, longest: longest0 },
    expect.objectContaining({ longest: longest1 }),
  ]);
  expect(longest0).toBeLessThan(meaningWidth);
  expect(table.querySelectorAll(".mdmark-term-tip")).toHaveLength(2);
  expect(table.querySelectorAll(".mdmark-fn-tip")).toHaveLength(1);
  expect(table.querySelectorAll(".mdmark-visually-hidden")).toHaveLength(1);
});

/** セルの中に要素を折り返さずに置いたときの幅に、余白と罫線と 2px を足して切り上げる */
const expectedElementWidth = ({
  cell,
  html,
}: {
  cell: HTMLElement;
  html: string;
}): number => {
  const probe = document.createElement("span");
  probe.style.cssText =
    "position:absolute;visibility:hidden;white-space:nowrap";
  probe.innerHTML = html;
  cell.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  const style = getComputedStyle(cell);
  const padding =
    Number.parseFloat(style.paddingLeft) +
    Number.parseFloat(style.paddingRight) +
    Number.parseFloat(style.borderLeftWidth) +
    Number.parseFloat(style.borderRightWidth);
  return Math.ceil(width + padding + 2);
};

/** 行内のコードに書体と左右の余白を当てる規則を、描く先の要素に置く */
const addCodeStyle = (root: HTMLElement): void => {
  const style = document.createElement("style");
  style.textContent =
    ".mdmark-test-code code { font-family: monospace; padding: 0 0.4em; }";
  root.append(style);
  root.classList.add("mdmark-test-code");
};

// 行内のコードを、コードの書体と左右の余白を含めて測る（正常系）
test("test_measure_columns_when_inline_code", async () => {
  // 準備
  addStyles();
  const { measureColumns } = await loadTableWidth();
  const code = "a".repeat(40);
  const { root } = createRoot(
    [
      "| コード | 単語 |",
      "| --- | --- |",
      `| \`${code}\` | x \`long_word_in_code\` y |`,
      "",
    ].join("\n"),
  );
  root.style.font = "14px/1.5 sans-serif";
  addCodeStyle(root);
  const { table, headCells } = tableParts(root);
  const [cell0, cell1] = requireCells([
    ...(table.tBodies[0]?.rows[0]?.cells ?? []),
  ]);
  const longest = expectedElementWidth({
    cell: defined(cell0),
    html: `<code>${code}</code>`,
  });
  const longestWord = expectedElementWidth({
    cell: defined(cell1),
    html: "<code>long_word_in_code</code>",
  });
  // 実行
  const columns = measureColumns({ table, headCells });
  // 検証
  expect(columns[0]?.longest).toBeGreaterThanOrEqual(longest);
  expect(columns[1]?.longestWord).toBeGreaterThanOrEqual(longestWord);
  expect(table.querySelector("span[style*='visibility']")).toBeNull();
});

/** 計測の順の記録の 1 件（計測用の要素の配置・幅の取得・取り除き・見出しの最小幅の書き込み） */
type MeasureCall = "append" | "rect" | "remove" | "head-width";

/** 計測用の要素（`visibility: hidden` で配置する一時的な要素）か */
const isProbe = (node: unknown): boolean =>
  node instanceof HTMLElement && node.style.visibility === "hidden";

/** `append`・`getBoundingClientRect`・`remove`・`setProperty` を元の処理を呼ぶ spy にし、計測に関わる呼び出しの順を読み出す関数を返却する */
const recordMeasureCalls = (): (() => MeasureCall[]) => {
  const append = vi.spyOn(Element.prototype, "append");
  const rect = vi.spyOn(Element.prototype, "getBoundingClientRect");
  const remove = vi.spyOn(Element.prototype, "remove");
  const setProperty = vi.spyOn(CSSStyleDeclaration.prototype, "setProperty");
  /** 条件に合う呼び出しを、呼ばれた順の番号と組にする */
  const picked = ({
    kind,
    orders,
    hits,
  }: {
    kind: MeasureCall;
    orders: number[];
    hits: boolean[];
  }): Array<{ kind: MeasureCall; order: number }> =>
    hits.flatMap((...[hit, index]) =>
      hit ? [{ kind, order: orders[index] ?? 0 }] : [],
    );
  return () =>
    [
      ...picked({
        kind: "append",
        orders: append.mock.invocationCallOrder,
        hits: append.mock.calls.map((nodes) => nodes.some(isProbe)),
      }),
      ...picked({
        kind: "rect",
        orders: rect.mock.invocationCallOrder,
        hits: rect.mock.contexts.map(isProbe),
      }),
      ...picked({
        kind: "remove",
        orders: remove.mock.invocationCallOrder,
        hits: remove.mock.contexts.map(isProbe),
      }),
      ...picked({
        kind: "head-width",
        orders: setProperty.mock.invocationCallOrder,
        hits: setProperty.mock.calls.map(
          (args) => args[0] === "--mdmark-column-head-width",
        ),
      }),
    ]
      .sort((...[a, b]) => a.order - b.order)
      .map((call) => call.kind);
};

/** 記録の中で、最初と最後に `kind` が出た位置 */
const firstAndLast = ({
  calls,
  kind,
}: {
  calls: MeasureCall[];
  kind: MeasureCall;
}): { first: number; last: number } => ({
  first: calls.indexOf(kind),
  last: calls.lastIndexOf(kind),
});

// 計測用の要素の配置と幅の取得を交互にしない（正常系）
test("test_measure_columns_when_batched", async () => {
  // 準備
  addStyles();
  const { measureColumns } = await loadTableWidth();
  const { root } = createRoot(
    [
      "| 短い | 単語 | 隠す |",
      "| --- | --- | --- |",
      "| ab<br>abcdef | x hello-world y | z |",
      "",
    ].join("\n"),
  );
  root.style.font = "14px/1.5 monospace";
  const { table, headCells } = tableParts(root);
  for (const row of table.rows) {
    row.cells[2]?.setAttribute("hidden", "");
  }
  const bodyCells = table.tBodies[0]?.rows[0]?.cells;
  if (!bodyCells?.[0] || !bodyCells[1]) {
    throw new Error("本文のセルが無い");
  }
  const longest = expectedWidth({ cell: bodyCells[0], text: "abcdef" });
  const longestWord = expectedWidth({
    cell: bodyCells[1],
    text: "hello-world",
  });
  const readCalls = recordMeasureCalls();
  // 実行
  const columns = measureColumns({ table, headCells });
  // 検証
  const calls = readCalls();
  const appended = firstAndLast({ calls, kind: "append" });
  const rects = firstAndLast({ calls, kind: "rect" });
  const removed = firstAndLast({ calls, kind: "remove" });
  expect(appended.first).toBeGreaterThanOrEqual(0);
  expect(rects.first).toBeGreaterThanOrEqual(0);
  expect(removed.first).toBeGreaterThanOrEqual(0);
  expect(appended.last).toBeLessThan(rects.first);
  expect(removed.first).toBeGreaterThan(rects.last);
  expect(columns.map((column) => column.column)).toEqual([0, 1]);
  expect(columns[0]).toMatchObject({ longest, em: 14 });
  expect(columns[1]).toMatchObject({ longestWord });
  expect(table.querySelector("span[style*='visibility']")).toBeNull();
});

// 長文の列を残りの幅で広げ、ほかの列を最も長い行の幅にする（正常系）
test("test_attach_auto_column_widths", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(CONTENT_TABLE);
  setRootWidth({ root, width: 1280 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  const body = table.tBodies[0]?.rows[0]?.cells;
  if (!body?.[3] || !body[4]) {
    throw new Error("本文の行が無い");
  }
  const nameWidth = expectedWidth({ cell: body[3], text: wide(6) });
  const stepWidth = expectedWidth({ cell: body[4], text: wide(10) });
  // 実行
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
    },
  });
  detachers.push(handle.detach);
  // 検証
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  const widths = headCells.map((cell) => autoWidthOf(cell));
  expect(widths.every((width) => width > 0)).toBe(true);
  // 長文でない列は最も長い行の幅（手順の列は 3 行のうち最も長い行）
  expect(widths[3]).toBe(nameWidth);
  expect(widths[4]).toBe(stepWidth);
  // 説明の列は 45em 以上で、表の幅は見える幅から枠線と列の数の 1px を引いた幅以下
  expect(widths[5]).toBeGreaterThanOrEqual(45 * 14);
  const tableWidth = Number.parseFloat(
    table.style.getPropertyValue("--mdmark-auto-table-width"),
  );
  expect(tableWidth).toBeLessThanOrEqual(
    scroller.clientWidth -
      (table.offsetWidth - table.clientWidth) -
      headCells.length,
  );
});

// 包む要素の幅が変わったときだけ決め直し、つまみで変えた列の幅を保つ（正常系）
test("test_attach_auto_column_widths_when_resized_container", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(CONTENT_TABLE);
  setRootWidth({ root, width: 1280 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  const onApply = vi.fn();
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
      onApply,
    },
  });
  detachers.push(handle.detach);
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  const [first] = headCells;
  if (!first) {
    throw new Error("見出しのセルが無い");
  }
  // 実行: 1 列目をつまみで変えた状態にして決め直す
  resizeHead({ head: first, width: 200 });
  handle.refresh();
  // 検証
  expect(first.style.getPropertyValue("--mdmark-auto-width")).toBe("");
  const sum = headCells.reduce(
    (...[total, cell]) => total + cell.offsetWidth,
    0,
  );
  expect(
    Number.parseFloat(
      table.style.getPropertyValue("--mdmark-auto-table-width"),
    ),
  ).toBeCloseTo(sum, -1);
  // 実行: 高さだけを変える
  onApply.mockClear();
  scroller.style.minHeight = "900px";
  await nextFrames();
  // 検証: 決め直さない
  expect(onApply).not.toHaveBeenCalled();
  // 実行: 幅を 900px にする
  setRootWidth({ root, width: 900 });
  // 検証: 決め直し、説明の列が 45em になる
  await vi.waitFor(() => {
    expect(onApply).toHaveBeenCalled();
  });
  expect(autoWidthOf(headCells[5])).toBeCloseTo(45 * 14, 0);
});

// 列の表示を切り替えても、表示している列の幅を変えない（正常系）
test("test_attach_auto_column_widths_when_columns_toggled", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(CONTENT_TABLE);
  setRootWidth({ root, width: 1280 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
    },
  });
  detachers.push(handle.detach);
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  const before = headCells.map((cell) => cell.offsetWidth);
  const stepWidth = autoWidthOf(headCells[4]);
  /** 手順の列の見出しとセルの `hidden` を切り替える */
  const setStepHidden = (hidden: boolean): void => {
    for (const row of table.rows) {
      const cell = row.cells[4];
      if (cell) {
        cell.hidden = hidden;
      }
    }
  };
  // 実行: 手順の列を隠す
  setStepHidden(true);
  handle.columnsChanged();
  // 検証: 残った列の幅は変わらず、表の幅は残った列の幅の合計
  const shown = [0, 1, 2, 3, 5];
  for (const column of shown) {
    expect(
      Math.abs((headCells[column]?.offsetWidth ?? 0) - (before[column] ?? 0)),
    ).toBeLessThanOrEqual(1);
  }
  expect(
    Number.parseFloat(
      table.style.getPropertyValue("--mdmark-auto-table-width"),
    ),
  ).toBe(
    shown.reduce((...[sum, column]) => sum + autoWidthOf(headCells[column]), 0),
  );
  // 実行: 手順の列を出す
  setStepHidden(false);
  handle.columnsChanged();
  // 検証: 手順の列は隠す前の幅で、各列の幅は隠す前と同じ
  expect(autoWidthOf(headCells[4])).toBe(stepWidth);
  headCells.forEach((...[cell, column]) => {
    expect(
      Math.abs(cell.offsetWidth - (before[column] ?? 0)),
    ).toBeLessThanOrEqual(1);
  });
});

// 幅が 0 の表は決めず、見えたときに決める（正常系）
test("test_attach_auto_column_widths_when_hidden", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(CONTENT_TABLE);
  setRootWidth({ root, width: 1280 });
  const panel = document.createElement("div");
  panel.hidden = true;
  root.prepend(panel);
  const wrapperElement = root.querySelector<HTMLElement>(".mdmark-table");
  if (!wrapperElement) {
    throw new Error("表が無い");
  }
  panel.append(wrapperElement);
  const { wrapper, table, scroller, headCells } = tableParts(root);
  // 実行
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
    },
  });
  detachers.push(handle.detach);
  // 検証: 付けた直後は決めない
  expect(table.hasAttribute("data-auto-width")).toBe(false);
  // 実行: 出す
  panel.hidden = false;
  // 検証: 開いた後に決める
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
});

// 取り除く関数で変数と印を外す（正常系）
test("test_attach_auto_column_widths_when_detached", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(CONTENT_TABLE);
  setRootWidth({ root, width: 1280 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  insertHeadTools(headCells);
  const onApply = vi.fn();
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
      onApply,
    },
  });
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  // 実行: 取り除いた後に、包む要素の幅とピン止めのボタンの hidden を変える
  handle.detach();
  onApply.mockClear();
  setRootWidth({ root, width: 900 });
  showPins(root);
  await nextFrames();
  // 検証
  expect(table.hasAttribute("data-auto-width")).toBe(false);
  expect(table.style.getPropertyValue("--mdmark-auto-table-width")).toBe("");
  expect(
    headCells.every(
      (cell) =>
        cell.style.getPropertyValue("--mdmark-auto-width") === "" &&
        cell.style.getPropertyValue("--mdmark-column-head-width") === "",
    ),
  ).toBe(true);
  expect(onApply).not.toHaveBeenCalled();
});

/** 列名が `列 1`〜`列 {count}` で、値が 2 文字のマーカーの無い表 */
const plainTable = (count: number): string => {
  const columns = Array.from(
    { length: count },
    (...[, index]) => `列 ${String(index + 1)}`,
  );
  const line = (cells: string[]): string => `| ${cells.join(" | ")} |`;
  return [
    line(columns),
    line(columns.map(() => "---")),
    line(columns.map(() => "ab")),
    "",
  ].join("\n");
};

/** 見出しのセルの中身（`.mdmark-th`）が収まる外側の幅 */
const headContentWidth = (cell: HTMLElement): number => {
  const content = cell.querySelector<HTMLElement>(":scope > .mdmark-th");
  if (!content) {
    throw new Error("見出しの中身が無い");
  }
  const style = getComputedStyle(cell);
  return (
    content.scrollWidth +
    Number.parseFloat(style.paddingLeft) +
    Number.parseFloat(style.paddingRight) +
    Number.parseFloat(style.borderLeftWidth) +
    Number.parseFloat(style.borderRightWidth)
  );
};

/** 見出しのセルごとに、幅が中身の収まる幅以上で、ピン止めのボタンがセルの右端を越えないことを確かめる */
const expectHeadToolsFit = (headCells: HTMLTableCellElement[]): void => {
  for (const cell of headCells) {
    const width = headContentWidth(cell);
    expect(cell.offsetWidth).toBeGreaterThanOrEqual(Math.floor(width));
    expect(
      Number.parseFloat(
        cell.style.getPropertyValue("--mdmark-column-head-width"),
      ),
    ).toBeGreaterThanOrEqual(Math.floor(width));
    const pin = cell.querySelector<HTMLElement>(".mdmark-pin");
    if (!pin) {
      throw new Error("ピン止めのボタンが無い");
    }
    expect(pin.getBoundingClientRect().right).toBeLessThanOrEqual(
      cell.getBoundingClientRect().right + 0.5,
    );
  }
};

/** 見出しのセルに、描いた後の表と同じ並べ替え・ピン止めのボタンとつまみを入れる（ピン止めのボタンは `hidden`） */
const insertHeadTools = (headCells: HTMLTableCellElement[]): void => {
  headCells.forEach((...[cell, column]) => {
    cell.innerHTML = renderTableTools({
      id: "t",
      column,
      label: cell.textContent.trim(),
      features: ["sort", "pin", "resize"],
    }).header;
  });
};

/** ピン止めのボタンの `hidden` を外す（表がはみ出してボタンを出した状態にする） */
const showPins = (root: HTMLElement): void => {
  for (const pin of root.querySelectorAll<HTMLElement>(".mdmark-pin")) {
    pin.hidden = false;
  }
};

// 見出しの列名・並べ替え・ピン止めのボタンが収まる幅より列を狭くしない（正常系）
test("test_attach_auto_column_widths_when_head_tools_wider", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(plainTable(10));
  setRootWidth({ root, width: 320 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  insertHeadTools(headCells);
  showPins(root);
  // 実行
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
    },
  });
  detachers.push(handle.detach);
  // 検証
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  expectHeadToolsFit(headCells);
});

// ピン止めのボタンが hidden でも最小幅をボタンを含む幅にし、ボタンの出し入れでは測り直さない（正常系）
test("test_attach_auto_column_widths_when_pin_hidden", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(plainTable(3));
  setRootWidth({ root, width: 1200 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  insertHeadTools(headCells);
  expect(
    [...root.querySelectorAll<HTMLElement>(".mdmark-pin")].every(
      (pin) => pin.hidden,
    ),
  ).toBe(true);
  const onApply = vi.fn();
  const onDecided = vi.fn();
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
      onApply,
      onDecided,
    },
  });
  detachers.push(handle.detach);
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  onApply.mockClear();
  setRootWidth({ root, width: 120 });
  await vi.waitFor(() => {
    expect(onApply).toHaveBeenCalled();
  });
  await nextFrames();
  const headWidth = (cell: HTMLElement): string =>
    cell.style.getPropertyValue("--mdmark-column-head-width");
  const before = headCells.map(headWidth);
  const decided = onDecided.mock.calls.length;
  // 実行
  showPins(root);
  await nextFrames();
  // 検証
  expect(headCells.map(headWidth)).toEqual(before);
  expect(onDecided.mock.calls.length).toBe(decided);
  expectHeadToolsFit(headCells);
});

// ピン止めのボタンを含む見出しの幅では収まらず、ボタンを除けば収まる表は、ボタンを除いた幅で収めてボタンを隠す（正常系）
test("test_attach_auto_column_widths_when_fits_without_pin", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths, measureColumns } = await loadTableWidth();
  const { root } = createRoot(plainTable(3));
  const { wrapper, table, scroller, headCells } = tableParts(root);
  insertHeadTools(headCells);
  showPins(root);
  const measures = measureColumns({ table, headCells });
  const sum = (values: number[]): number =>
    values.reduce((...[total, value]) => total + value, 0);
  const withPin = sum(
    measures.map((measure) => Math.max(measure.head, measure.longest)),
  );
  const bare = sum(measures.map((measure) => measure.longest));
  // 包む要素の幅が、表の左右の枠線と列の数の 1px を足した 2 つの合計の間になる幅
  const probeWidth = 1000;
  setRootWidth({ root, width: probeWidth });
  const outside = probeWidth - scroller.clientWidth;
  setRootWidth({
    root,
    width: Math.floor((withPin + bare) / 2) + measures.length + 2 + outside,
  });
  // 実行
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
    },
  });
  detachers.push(handle.detach);
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  await nextFrames();
  // 検証
  expect(table.getBoundingClientRect().width).toBeLessThanOrEqual(
    scroller.clientWidth + 1,
  );
  expect(
    [...root.querySelectorAll<HTMLElement>(".mdmark-pin")].every(
      (pin) => pin.hidden,
    ),
  ).toBe(true);
});

// 描いたときの 1 回の決定で、計測用の要素の配置と幅の取得を交互にしない（正常系）
test("test_attach_auto_column_widths_when_batched", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(plainTable(10));
  setRootWidth({ root, width: 320 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  insertHeadTools(headCells);
  showPins(root);
  const readCalls = recordMeasureCalls();
  // 実行
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
    },
  });
  const recorded = readCalls();
  vi.restoreAllMocks();
  detachers.push(handle.detach);
  // 検証
  expect(table.hasAttribute("data-auto-width")).toBe(true);
  const appended = firstAndLast({ calls: recorded, kind: "append" });
  const rects = firstAndLast({ calls: recorded, kind: "rect" });
  const headWidths = firstAndLast({ calls: recorded, kind: "head-width" });
  expect(appended.first).toBeGreaterThanOrEqual(0);
  expect(rects.first).toBeGreaterThanOrEqual(0);
  expect(headWidths.first).toBeGreaterThanOrEqual(0);
  expect(appended.last).toBeLessThan(rects.first);
  expect(headWidths.first).toBeGreaterThan(rects.last);
  for (const cell of headCells) {
    expect(
      Number.parseFloat(
        cell.style.getPropertyValue("--mdmark-column-head-width"),
      ),
    ).toBeGreaterThanOrEqual(Math.floor(headContentWidth(cell)));
  }
});

// つまみの最小幅として、列ごとの最小の幅を見出しのセルに入れる（正常系）
test("test_attach_auto_column_widths_when_content_width", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths, measureColumns } = await loadTableWidth();
  const code = "a".repeat(40);
  const id = "B".repeat(40);
  const { root } = createRoot(
    [
      '<!-- table: {"kind": "data", "columns": {"コード": {"width": {"mode": "nowrap"}}}} -->',
      "",
      "| コード | 説明 |",
      "| --- | --- |",
      `| \`${code}\` | ${wide(30)} ${id} ${wide(30)} |`,
      "",
      "<!-- /table -->",
    ].join("\n"),
  );
  setRootWidth({ root, width: 600 });
  addCodeStyle(root);
  const { wrapper, table, scroller, headCells } = tableParts(root);
  wrapper.setAttribute("data-long", "1");
  const [measure0, measure1] = measureColumns({ table, headCells });
  // 実行
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
    },
  });
  detachers.push(handle.detach);
  // 検証
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  const contentWidth = (cell: HTMLElement | undefined): string =>
    cell?.style.getPropertyValue("--mdmark-column-content-width") ?? "";
  expect(contentWidth(headCells[0])).toBe(`${String(measure0?.longest)}px`);
  expect(Number.parseFloat(contentWidth(headCells[1]))).toBeGreaterThanOrEqual(
    measure1?.longestWord ?? Number.POSITIVE_INFINITY,
  );
  for (const cell of table.querySelectorAll("tbody td")) {
    expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth);
  }
});

// onDecided は列の幅を決めた後だけ呼び、refresh・columnsChanged で表の幅だけを合わせた後には呼ばない（正常系）
test("test_attach_auto_column_widths_when_decided", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(CONTENT_TABLE);
  setRootWidth({ root, width: 1280 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  insertHeadTools(headCells);
  const calls: string[] = [];
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
      onApply: () => calls.push("apply"),
      onDecided: () => calls.push("decided"),
    },
  });
  detachers.push(handle.detach);
  // 検証: 付けた直後に、onApply の後で 1 回呼ぶ
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  expect(calls).toEqual(["apply", "decided"]);
  // 実行・検証: 表の幅だけを合わせた後は onApply だけを呼ぶ
  calls.length = 0;
  handle.refresh();
  handle.columnsChanged();
  expect(calls).toEqual(["apply", "apply"]);
  // 実行・検証: 包む要素の幅を変えた後に 1 回呼ぶ
  calls.length = 0;
  setRootWidth({ root, width: 900 });
  await vi.waitFor(() => {
    expect(calls.filter((call) => call === "decided")).toHaveLength(1);
  });
  // 実行・検証: ピン止めのボタンの hidden を変えた後は呼ばない
  calls.length = 0;
  showPins(root);
  await nextFrames();
  expect(calls.filter((call) => call === "decided")).toHaveLength(0);
});

/** 部品設計の状態 InputCells の 1 行の表（`autoWidths` を除く） */
const INPUT_CELLS_TABLE = [
  '<!-- table: {"kind": "data"} -->',
  "",
  "| 見出し | 読み | 品詞 | 優先度 |",
  "| --- | --- | --- | --- |",
  "| x | x | x | x |",
  "",
  "<!-- /table -->",
  "",
].join("\n");

/** InputCells の行の入力欄・選択欄 */
const INPUT_CELLS = [
  '<input type="text" value="表示" aria-label="見出し">',
  '<input type="text" value="ひょうじ" aria-label="読み">',
  '<select aria-label="品詞"><option>名詞</option><option>動詞</option><option>固有名詞（人名）</option></select>',
  '<input type="text" value="5" aria-label="優先度">',
];

// 入力欄の列は値と選択肢の文字の幅を測る（正常系）
test("test_measure_columns_when_input_cells", async () => {
  // 準備
  addStyles();
  const { measureColumns } = await loadTableWidth();
  const { root } = createRoot(INPUT_CELLS_TABLE);
  const style = document.createElement("style");
  style.textContent = ".mdmark td input, .mdmark td select { width: 400px; }";
  document.head.append(style);
  const { table, headCells } = tableParts(root);
  const cells = table.tBodies[0]?.rows[0]?.cells;
  if (!cells) {
    throw new Error("本文のセルが無い");
  }
  INPUT_CELLS.forEach((...[html, index]) => {
    const cell = cells[index];
    if (cell) {
      cell.innerHTML = html;
    }
  });
  const select = cells[2]?.querySelector("select");
  if (!cells[2] || !select) {
    throw new Error("選択欄が無い");
  }
  const selectStyle = getComputedStyle(select);
  const control =
    Number.parseFloat(selectStyle.paddingLeft) +
    Number.parseFloat(selectStyle.paddingRight) +
    Number.parseFloat(selectStyle.borderLeftWidth) +
    Number.parseFloat(selectStyle.borderRightWidth);
  const expected =
    expectedWidth({ cell: cells[2], text: "固有名詞（人名）" }) + control;
  // 実行
  const columns = measureColumns({ table, headCells });
  style.remove();
  // 検証
  const longest = columns.find((column) => column.column === 2)?.longest ?? 0;
  expect(longest).toBeGreaterThanOrEqual(Math.floor(expected) - 1);
  expect(longest).toBeLessThanOrEqual(Math.ceil(expected) + 1);
  expect(longest).toBeLessThan(400);
});

// ピン止めのボタンが hidden でも見出しの幅にボタンを含める（正常系）
test("test_measure_columns_when_pin_hidden", async () => {
  // 準備
  addStyles();
  const { measureColumns } = await loadTableWidth();
  const hiddenRoot = createRoot(plainTable(3)).root;
  const shownRoot = createRoot(plainTable(3)).root;
  const hiddenParts = tableParts(hiddenRoot);
  const shownParts = tableParts(shownRoot);
  insertHeadTools(hiddenParts.headCells);
  insertHeadTools(shownParts.headCells);
  showPins(shownRoot);
  // 実行
  const hiddenHeads = measureColumns({
    table: hiddenParts.table,
    headCells: hiddenParts.headCells,
  }).map((column) => column.head);
  const shownHeads = measureColumns({
    table: shownParts.table,
    headCells: shownParts.headCells,
  }).map((column) => column.head);
  const bareHeads = measureColumns({
    table: hiddenParts.table,
    headCells: hiddenParts.headCells,
  }).map((column) => column.headBare);
  // 検証
  expect(hiddenHeads).toEqual(shownHeads);
  bareHeads.forEach((...[bare, index]) => {
    expect(bare).toBeLessThan(hiddenHeads[index] ?? 0);
  });
  expect(
    [...hiddenRoot.querySelectorAll<HTMLElement>(".mdmark-pin")].every(
      (pin) => pin.hidden,
    ),
  ).toBe(true);
});

// 表がはみ出すかどうかの境目の幅でも計算を繰り返さない（正常系）
test("test_attach_auto_column_widths_when_boundary_width", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths, measureColumns } = await loadTableWidth();
  const { root } = createRoot(plainTable(6));
  const { wrapper, table, scroller, headCells } = tableParts(root);
  insertHeadTools(headCells);
  const minimum = measureColumns({ table, headCells }).reduce(
    (...[sum, column]) => sum + column.head,
    0,
  );
  // 最小の幅の合計より 1px 狭くし、描いた直後に表がはみ出してピン止めのボタンが出る幅にする
  setRootWidth({ root, width: minimum - 1 });
  const onDecided = vi.fn();
  // 表の操作と同じく、幅を入れた後に表がはみ出すかでピン止めのボタンを出し入れする
  const onApply = vi.fn((): void => {
    const overflow = scroller.scrollWidth > scroller.clientWidth;
    for (const pin of root.querySelectorAll<HTMLElement>(".mdmark-pin")) {
      pin.hidden = !overflow;
    }
  });
  // 実行
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
      onApply,
      onDecided,
    },
  });
  detachers.push(handle.detach);
  await vi.waitFor(() => {
    expect(onDecided).toHaveBeenCalledTimes(1);
  });
  await nextFrames();
  for (const step of [1, 2, 3]) {
    setRootWidth({ root, width: minimum - 1 - step });
    await vi.waitFor(() => {
      expect(onDecided.mock.calls.length).toBeGreaterThanOrEqual(1 + step);
    });
  }
  await nextFrames();
  await nextFrames();
  // 検証
  expect(onDecided).toHaveBeenCalledTimes(4);
  expect(onApply).toHaveBeenCalledTimes(4);
});

// 狭い幅で隠した列を測らない（正常系）
test("test_measure_columns_when_narrow_hidden", async () => {
  // 準備
  addStyles();
  const { measureColumns } = await loadTableWidth();
  const { root } = createRoot(
    ["| 一 | 二 | 三 |", "| --- | --- | --- |", "| a | b | c |", ""].join("\n"),
  );
  const { table, headCells } = tableParts(root);
  for (const row of table.rows) {
    row.cells[1]?.classList.add("is-narrow-hidden");
  }
  // 実行
  const columns = measureColumns({ table, headCells });
  // 検証
  expect(columns.map((column) => column.column)).toEqual([0, 2]);
});

// 隠す列が変わった後に redistribute を呼ぶと、今の見える幅で列の幅を決め直す（正常系）
test("test_attach_auto_column_widths_when_redistributed", async () => {
  // 準備: 幅 1280px で長文の列（説明）を広く取って決める
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(CONTENT_TABLE);
  setRootWidth({ root, width: 1280 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  const handle = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: NO_CAP_RATIO,
    },
  });
  detachers.push(handle.detach);
  await vi.waitFor(() => {
    expect(table.hasAttribute("data-auto-width")).toBe(true);
  });
  // 実行: 説明の列を狭い幅で隠し、見える幅を狭めて、ResizeObserver の通知の前に redistribute を呼ぶ
  for (const row of table.rows) {
    row.cells[5]?.classList.add("is-narrow-hidden");
  }
  setRootWidth({ root, width: 700 });
  handle.redistribute();
  // 検証: 表の幅の合計が見える幅から枠線と列の数の 1px を引いた幅以下
  const tableWidth = Number.parseFloat(
    table.style.getPropertyValue("--mdmark-auto-table-width"),
  );
  expect(tableWidth).toBeLessThanOrEqual(
    scroller.clientWidth - (table.offsetWidth - table.clientWidth) - 5,
  );
});

// 折り返す行内のコードを最も長い部分の幅で測る（正常系）
test("test_measure_columns_when_code_wrapped", async () => {
  // 準備
  addStyles();
  const { measureColumns } = await loadTableWidth();
  const { wrapTableCodes } = await loadCodeWrap();
  const code = Array.from(
    { length: 120 },
    (...[, i]) => "abcdefghij0123456789"[i % 20],
  ).join("");
  const { root } = createRoot(
    ["| コード |", "| --- |", `| \`${code}\` |`, ""].join("\n"),
  );
  root.style.font = "14px/1.5 monospace";
  wrapTableCodes(root);
  const { table, headCells } = tableParts(root);
  const [cell0] = requireCells([table.tBodies[0]?.rows[0]?.cells[0]]);
  const part = expectedElementWidth({
    cell: defined(cell0),
    html: `<code>${code.slice(0, 32)}</code>`,
  });
  const whole = expectedElementWidth({
    cell: defined(cell0),
    html: `<code>${code}</code>`,
  });
  // 実行
  const columns = measureColumns({ table, headCells });
  // 検証
  expect(
    defined(cell0).querySelectorAll(".mdmark-code-wrap-part"),
  ).toHaveLength(4);
  expect(columns[0]?.longest).toBe(part);
  expect(columns[0]?.longestWord).toBe(part);
  expect(part).toBeLessThan(whole);
});

/** 名前・説明（長文）・状態・参照先（半角 80 文字の URL）・備考（折り返さない）の 5 列の表 */
const CAPPED_TABLE = [
  '<!-- table: {"kind": "data", "columns": {"備考": {"width": {"mode": "nowrap"}}}} -->',
  "",
  "| 名前 | 説明 | 状態 | 参照先 | 備考 |",
  "| --- | --- | --- | --- | --- |",
  `| 表の幅 | ${wide(120)} | 完了 | \`https://e.co/${"a".repeat(67)}\` | ${wide(18)} |`,
  "",
  "<!-- /table -->",
  "",
].join("\n");

/** 名前・説明（長文）の 2 列の表 */
const FITTING_TABLE = [
  '<!-- table: {"kind": "data"} -->',
  "",
  "| 名前 | 説明 |",
  "| --- | --- |",
  `| 表の幅 | ${wide(120)} |`,
  "",
  "<!-- /table -->",
  "",
].join("\n");

/** 表を包む要素の `clientWidth` が `width` になるように、描く先の要素の幅を決める */
const setScrollerWidth = ({
  root,
  scroller,
  width,
}: {
  root: HTMLElement;
  scroller: HTMLElement;
  width: number;
}): void => {
  setRootWidth({ root, width });
  setRootWidth({ root, width: width * 2 - scroller.clientWidth });
};

/** 表を描き、包む要素の幅を決めて、上限の割合 0.8 で列の幅を決める処理を付ける */
const attachCapped = async ({
  markdown,
  width,
  onDecided,
}: {
  markdown: string;
  width: number;
  onDecided?: () => void;
}) => {
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(markdown);
  const parts = tableParts(root);
  setScrollerWidth({ root, scroller: parts.scroller, width });
  const attached = attachAutoColumnWidths({
    table: parts.table,
    options: {
      wrapper: parts.wrapper,
      scroller: parts.scroller,
      headCells: parts.headCells,
      longColumnMin: 45,
      columnMaxRatio: 0.8,
      ...(onDecided ? { onDecided } : {}),
    },
  });
  detachers.push(attached.detach);
  return { root, ...parts, attached };
};

/** 列の全てのセルが `is-capped` を持つか、どのセルも持たないか（混ざっていれば `undefined`） */
const isCappedColumn = ({
  table,
  column,
}: {
  table: HTMLTableElement;
  column: number;
}): boolean | undefined => {
  const states = [...table.rows].map(
    (row) => row.cells[column]?.classList.contains("is-capped") === true,
  );
  return new Set(states).size === 1 ? states[0] : undefined;
};

/** 見出しのセルに、つまみで変えた幅（外側の幅）を入れる */
const resizeHead = ({
  head,
  width,
}: {
  head: HTMLElement;
  width: number;
}): void => {
  head.classList.add("is-resized");
  writeColumnWidth({ cell: head, width });
};

// 見える幅を超える表で、上限を超える列のみを上限まで狭めて is-capped を付ける（正常系）
test("test_attach_auto_column_widths_when_capped", async () => {
  // 準備: 狭める前の幅として、測った最も長い行の幅を使用する
  const { measureColumns } = await loadTableWidth();
  // 実行
  const { table, headCells, attached } = await attachCapped({
    markdown: CAPPED_TABLE,
    width: 360,
  });
  // 検証
  const measured = measureColumns({ table, headCells });
  for (const column of [1, 3]) {
    expect(Math.abs(autoWidthOf(headCells[column]) - 288)).toBeLessThanOrEqual(
      2,
    );
    expect(isCappedColumn({ table, column })).toBe(true);
    expect(
      headCells[column]?.style.getPropertyValue(
        "--mdmark-column-content-width",
      ),
    ).toBe("");
  }
  for (const column of [0, 2, 4]) {
    const measure = defined(measured[column]);
    expect(isCappedColumn({ table, column })).toBe(false);
    expect(autoWidthOf(headCells[column])).toBe(
      Math.max(measure.longest, measure.head),
    );
  }
  expect(attached.uncappedWidth(1)).toBeCloseTo(
    45 * defined(measured[1]).em,
    0,
  );
  expect(attached.uncappedWidth(0)).toBeUndefined();
  expect(attached.naturalWidth(1)).toBe(defined(measured[1]).longest);
});

// 狭めると収まる表は、余った幅を狭めた列へ戻して本文の幅に合わせる（正常系）
test("test_attach_auto_column_widths_when_capped_fits", async () => {
  // 実行
  const { table, scroller } = await attachCapped({
    markdown: FITTING_TABLE,
    width: 680,
  });
  // 検証
  const style = getComputedStyle(table);
  const available =
    680 -
    Number.parseFloat(style.borderLeftWidth) -
    Number.parseFloat(style.borderRightWidth) -
    2;
  const total = Number.parseFloat(
    table.style.getPropertyValue("--mdmark-auto-table-width"),
  );
  expect(Math.abs(total - available)).toBeLessThanOrEqual(2);
  expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
  expect(isCappedColumn({ table, column: 1 })).toBe(true);
});

// つまみで幅を変えた狭める列は、変えた幅のまま is-capped を持ち続ける（正常系）
test("test_attach_auto_column_widths_when_capped_resized", async () => {
  // 準備
  const { root, table, scroller, headCells, attached } = await attachCapped({
    markdown: CAPPED_TABLE,
    width: 360,
  });
  const head = defined(headCells[1]);
  resizeHead({ head, width: 480 });
  attached.refresh();
  const resized = head.offsetWidth;
  // 実行
  setScrollerWidth({ root, scroller, width: 340 });
  await nextFrames();
  // 検証
  expect(resized).toBeGreaterThanOrEqual(480);
  expect(head.offsetWidth).toBe(resized);
  expect(isCappedColumn({ table, column: 1 })).toBe(true);
  expect(Math.abs(autoWidthOf(headCells[3]) - 272)).toBeLessThanOrEqual(2);
});

// 上限を適用する前と後の境目の幅でも計算を繰り返さない（正常系）
test("test_attach_auto_column_widths_when_capped_boundary", async () => {
  // 準備
  const onDecided = vi.fn();
  const { root, table, scroller, headCells, attached } = await attachCapped({
    markdown: FITTING_TABLE,
    width: 300,
    onDecided,
  });
  const style = getComputedStyle(table);
  const outside =
    Number.parseFloat(style.borderLeftWidth) +
    Number.parseFloat(style.borderRightWidth) +
    2;
  const name = autoWidthOf(headCells[0]);
  // 狭める前の最小の幅の合計が収まる幅と、狭めた後の合計が収まる幅
  const before = Math.round(
    name + defined(attached.uncappedWidth(1)) + outside,
  );
  const after = Math.round((name + outside) / 0.2);
  const widths = [after, before].flatMap((width) => [
    width - 1,
    width,
    width + 1,
  ]);
  for (const width of widths) {
    onDecided.mockClear();
    // 実行
    setScrollerWidth({ root, scroller, width });
    await nextFrames();
    const decided = onDecided.mock.calls.length;
    await nextFrames();
    // 検証
    expect({ width, decided }).toEqual({ width, decided: 1 });
    expect(onDecided).toHaveBeenCalledTimes(1);
  }
});

// つまみで広げた列の幅の指定を、見える幅が変わった後に解除すると、今の見える幅で決めた幅になる（正常系）
test("test_attach_auto_column_widths_when_reset_after_resize", async () => {
  // 準備
  const { root, scroller, headCells, attached } = await attachCapped({
    markdown: CAPPED_TABLE,
    width: 390,
  });
  const head = defined(headCells[1]);
  const first = head.offsetWidth;
  resizeHead({ head, width: 480 });
  attached.refresh();
  setScrollerWidth({ root, scroller, width: 360 });
  await nextFrames();
  // 実行
  head.classList.remove("is-resized");
  head.style.removeProperty("width");
  head.style.removeProperty("min-width");
  attached.refresh();
  // 検証
  expect(Math.abs(first - 312)).toBeLessThanOrEqual(2);
  expect(Math.abs(head.offsetWidth - 288)).toBeLessThanOrEqual(2);
});

// 行を置き換えた後の remeasure で、新規の行の中身から幅を決め直す（正常系）
test("test_attach_auto_column_widths_when_remeasured", async () => {
  // 準備
  const markdown = [
    '<!-- table: {"kind": "data"} -->',
    "",
    "| 名前 | 値 |",
    "| --- | --- |",
    "| あ | い |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  const replaceRow = (table: HTMLTableElement): void => {
    defined(table.tBodies[0]).innerHTML =
      `<tr><td>あ</td><td>${wide(16)}</td></tr>`;
  };
  const plain = await attachCapped({ markdown, width: 700 });
  const before = autoWidthOf(plain.headCells[1]);
  // 実行
  replaceRow(plain.table);
  plain.attached.redistribute();
  const redistributed = autoWidthOf(plain.headCells[1]);
  plain.attached.remeasure();
  // 検証
  expect(redistributed).toBe(before);
  expect(autoWidthOf(plain.headCells[1])).toBeGreaterThan(before + 50);
  // 実行: 1 列目の幅をつまみで変えた表
  const resized = await attachCapped({ markdown, width: 700 });
  const head = defined(resized.headCells[0]);
  resizeHead({ head, width: 200 });
  resized.attached.refresh();
  const width = head.offsetWidth;
  replaceRow(resized.table);
  resized.attached.remeasure();
  // 検証
  expect(head.offsetWidth).toBe(width);
  expect(head.style.width).toBe("200px");
});

// 隠していた上限を超える列を表示すると、上限まで狭めて is-capped を付け、ほかの列の幅を変えない（正常系）
test("test_attach_auto_column_widths_when_capped_column_shown", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(CAPPED_TABLE);
  const { wrapper, table, scroller, headCells } = tableParts(root);
  setScrollerWidth({ root, scroller, width: 360 });
  /** 参照先の列の見出しとセルの `hidden` を切り替える */
  const setUrlHidden = (hidden: boolean): void => {
    for (const row of table.rows) {
      defined(row.cells[3]).hidden = hidden;
    }
  };
  setUrlHidden(true);
  const attached = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: 0.8,
    },
  });
  detachers.push(attached.detach);
  const others = [0, 1, 2, 4];
  const before = others.map((column) => autoWidthOf(headCells[column]));
  // 実行
  setUrlHidden(false);
  attached.columnsChanged();
  // 検証
  expect(autoWidthOf(headCells[3])).toBe(Math.ceil(scroller.clientWidth * 0.8));
  expect(isCappedColumn({ table, column: 3 })).toBe(true);
  expect(others.map((column) => autoWidthOf(headCells[column]))).toEqual(
    before,
  );
});

// 列を並べ替えた行でも、元の列の位置のセルを返却する（正常系）
test("test_cell_of_column", async () => {
  // 準備
  const { cellOfColumn } = await loadTableWidth();
  const table = document.createElement("table");
  table.innerHTML =
    '<tbody><tr><td>A</td><td>B</td></tr><tr><td data-col="1">B</td><td data-col="0">A</td></tr></tbody>';
  const [plain, reordered] = [...table.rows];
  // 実行・検証
  expect(cellOfColumn({ row: defined(plain), column: 1 })?.textContent).toBe(
    "B",
  );
  expect(
    cellOfColumn({ row: defined(reordered), column: 1 })?.textContent,
  ).toBe("B");
  expect(cellOfColumn({ row: defined(reordered), column: 2 })).toBeUndefined();
});

/** 名前・区分・説明（長文）の 3 列の表 */
const LONG_COLUMN_TABLE = [
  '<!-- table: {"kind": "data"} -->',
  "",
  "| 名前 | 区分 | 説明 |",
  "| --- | --- | --- |",
  `| 表の幅 | 仕様 | ${wide(120)} |`,
  "",
  "<!-- /table -->",
  "",
].join("\n");

// つまみで広げた後に見える幅を変えて戻しても、ほかの列の幅を変えない（正常系）
test("test_attach_auto_column_widths_when_width_restored", async () => {
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  for (const markdown of [plainTable(3), LONG_COLUMN_TABLE]) {
    // 準備
    const { root } = createRoot(markdown);
    setRootWidth({ root, width: 1280 });
    const { wrapper, table, scroller, headCells } = tableParts(root);
    insertHeadTools(headCells);
    const attached = attachAutoColumnWidths({
      table,
      options: {
        wrapper,
        scroller,
        headCells,
        longColumnMin: 45,
        columnMaxRatio: 0.8,
      },
    });
    detachers.push(attached.detach);
    const head = defined(headCells[0]);
    const others = headCells.slice(1);
    const rest = others.reduce((...[sum, cell]) => sum + autoWidthOf(cell), 0);
    // 短い値の表は、ピン止めのボタンを含む幅の合計が見える幅を 10px 超える幅にする
    const outer =
      markdown === LONG_COLUMN_TABLE
        ? head.offsetWidth + 100
        : scroller.clientWidth - rest + 10;
    resizeHead({ head, width: outer });
    attached.refresh();
    showPins(root);
    const widths = () => others.map((cell) => cell.offsetWidth);
    const autoWidths = () => others.map(autoWidthOf);
    const before = { widths: widths(), autoWidths: autoWidths() };
    // 実行
    for (const width of [1279, 1280, 980, 1280]) {
      setRootWidth({ root, width });
      await nextFrames();
    }
    // 検証
    others.forEach((...[, index]) => {
      expect(
        Math.abs((widths()[index] ?? 0) - (before.widths[index] ?? 0)),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs((autoWidths()[index] ?? 0) - (before.autoWidths[index] ?? 0)),
      ).toBeLessThanOrEqual(1);
    });
  }
});

// つまみで狭めた列があっても、ほかの列の上限の適用を変えない（正常系）
test("test_attach_auto_column_widths_when_resized_narrower", async () => {
  // 準備
  const { root, table, scroller, headCells, attached } = await attachCapped({
    markdown: FITTING_TABLE,
    width: 680,
  });
  const name = autoWidthOf(headCells[0]);
  const head = defined(headCells[1]);
  resizeHead({ head, width: 200 });
  attached.refresh();
  const resized = head.offsetWidth;
  // 実行
  for (const width of [679, 680]) {
    setScrollerWidth({ root, scroller, width });
    await nextFrames();
  }
  // 検証
  expect(head.offsetWidth).toBe(resized);
  expect(isCappedColumn({ table, column: 1 })).toBe(true);
  expect(Math.abs(autoWidthOf(headCells[0]) - name)).toBeLessThanOrEqual(1);
});

// 付ける途中で例外が起きたら、付けた監視と、入れた幅を取り除いて投げる（異常系）
test("test_attach_auto_column_widths_when_failed", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  const { root } = createRoot(CONTENT_TABLE);
  setRootWidth({ root, width: 1280 });
  const { wrapper, table, scroller, headCells } = tableParts(root);
  insertHeadTools(headCells);
  const observe = vi.spyOn(ResizeObserver.prototype, "observe");
  const unobserve = vi.spyOn(ResizeObserver.prototype, "unobserve");
  const error = new Error("幅を入れた後の失敗");
  let applied = false;
  // 実行・検証
  expect(() =>
    attachAutoColumnWidths({
      table,
      options: {
        wrapper,
        scroller,
        headCells,
        longColumnMin: 45,
        columnMaxRatio: NO_CAP_RATIO,
        onApply: () => {
          applied = table.hasAttribute("data-auto-width");
          throw error;
        },
      },
    }),
  ).toThrow(error);
  expect(applied).toBe(true);
  expect(observe).toHaveBeenCalledWith(wrapper);
  expect(unobserve).toHaveBeenCalledWith(wrapper);
  expect(unobserve.mock.contexts).toContain(observe.mock.contexts[0]);
  expect(table.hasAttribute("data-auto-width")).toBe(false);
  expect(table.style.getPropertyValue("--mdmark-auto-table-width")).toBe("");
  for (const head of headCells) {
    expect(head.style.getPropertyValue("--mdmark-auto-width")).toBe("");
    expect(head.style.getPropertyValue("--mdmark-column-head-width")).toBe("");
  }
});

// 多数の表の見える幅が同時に変わっても、レイアウトの計算の回数を同じにする（正常系）
test("test_attach_auto_column_widths_when_many_resized", async () => {
  // 準備
  addStyles();
  const { attachAutoColumnWidths } = await loadTableWidth();
  /** 表を 1 つずつ持つ要素を、幅 1280px の要素に並べて付け、700px へ変えた間に増えた回数と、変えた後の列の幅を返却する */
  const resizeMany = async (count: number) => {
    const container = document.createElement("div");
    document.body.append(container);
    setRootWidth({ root: container, width: 1280 });
    const heads = Array.from({ length: count }, () => {
      const { root } = createRoot(CONTENT_TABLE);
      container.append(root);
      const { wrapper, table, scroller, headCells } = tableParts(root);
      const { detach } = attachAutoColumnWidths({
        table,
        options: {
          wrapper,
          scroller,
          headCells,
          longColumnMin: 45,
          columnMaxRatio: NO_CAP_RATIO,
        },
      });
      detachers.push(detach);
      return headCells;
    });
    await nextFrames();
    const { layouts } = await countLayouts(async () => {
      setRootWidth({ root: container, width: 700 });
      await nextFrames();
    });
    const widths = heads.map((cells) => cells.map((cell) => cell.offsetWidth));
    for (const detach of detachers.splice(0)) {
      detach();
    }
    removeRoots();
    container.remove();
    return { layouts, widths };
  };
  // 実行
  const one = await resizeMany(1);
  const two = await resizeMany(2);
  const six = await resizeMany(6);
  // 検証
  expect(six.layouts).toBe(two.layouts);
  expect(six.widths).toEqual(
    Array.from({ length: 6 }, () => defined(one.widths[0])),
  );
});

/** 表のメニューのボタンの場所の幅（px） */
const MENU_SPACE = 32;

/** 要素の左右の余白と罫線の幅（px） */
const horizontalInset = (element: Element): number => {
  const style = getComputedStyle(element);
  return [
    style.paddingLeft,
    style.paddingRight,
    style.borderLeftWidth,
    style.borderRightWidth,
  ].reduce((...[sum, value]) => sum + (Number.parseFloat(value) || 0), 0);
};

/** 表の左右の罫線の幅（px） */
const tableBorder = (table: HTMLTableElement): number => {
  const style = getComputedStyle(table);
  return (
    Number.parseFloat(style.borderLeftWidth) +
    Number.parseFloat(style.borderRightWidth)
  );
};

/** 見出しのセルに表のメニューのボタンの余白を付けたときに増える幅（px） */
const menuPaddingOf = (cell: HTMLElement): number => {
  const had = cell.classList.contains("mdmark-th-menu-space");
  cell.classList.add("mdmark-th-menu-space");
  const spaced = horizontalInset(cell);
  cell.classList.remove("mdmark-th-menu-space");
  const bare = horizontalInset(cell);
  cell.classList.toggle("mdmark-th-menu-space", had);
  return spaced - bare;
};

/** ボタンの余白を付けた見出しのセルの位置 */
const spacedColumns = (headCells: HTMLElement[]): number[] =>
  headCells.flatMap((...[cell, column]) =>
    cell.classList.contains("mdmark-th-menu-space") ? [column] : [],
  );

/** 列の全てのセルを隠すか、表示する */
const setColumnHidden = ({
  table,
  column,
  hidden,
}: {
  table: HTMLTableElement;
  column: number;
  hidden: boolean;
}): void => {
  for (const row of table.rows) {
    const cell = row.cells[column];
    if (cell) {
      cell.hidden = hidden;
    }
  }
};

/** 表のメニューのボタンを持つ表として、列の幅を決める処理を付ける（`menu` が偽なら、ボタンの無い表にする） */
const attachMenu = async ({
  markdown,
  width,
  menu = true,
  onApply,
  onDecided,
}: {
  markdown: string;
  /** 描く先の要素の内側の幅。`measured` は列ごとの見出しの幅 */
  width: (measured: {
    heads: number[];
    border: number;
    padding: number;
  }) => number;
  menu?: boolean;
  onApply?: () => void;
  onDecided?: () => void;
}) => {
  addStyles();
  const { attachAutoColumnWidths, measureColumns } = await loadTableWidth();
  const { root } = createRoot(markdown);
  const parts = tableParts(root);
  const { wrapper, table, scroller, headCells } = parts;
  insertHeadTools(headCells);
  const padding = menuPaddingOf(defined(headCells.at(-1)));
  const heads = measureColumns({ table, headCells }).map((column) =>
    Math.max(column.headBare, column.longestWord),
  );
  const setWidth = (inner: number): void => {
    setRootWidth({ root, width: inner + horizontalInset(root) });
  };
  setWidth(width({ heads, border: tableBorder(table), padding }));
  const state = { column: headCells.length - 1, fixed: false };
  const attached = attachAutoColumnWidths({
    table,
    options: {
      wrapper,
      scroller,
      headCells,
      longColumnMin: 45,
      columnMaxRatio: 0.8,
      ...(menu
        ? {
            menuColumn: () => state.column,
            menuSpaceFixed: () => state.fixed,
          }
        : {}),
      ...(onApply ? { onApply } : {}),
      ...(onDecided ? { onDecided } : {}),
    },
  });
  detachers.push(attached.detach);
  const spaced = (): boolean => wrapper.hasAttribute("data-menu-space");
  return { root, ...parts, attached, state, heads, padding, setWidth, spaced };
};

/** 数の合計 */
const sumOf = (values: number[]): number =>
  values.reduce((...[sum, value]) => sum + value, 0);

// 表のメニューのボタンの余白を見出しの幅に含めない（正常系）
test("test_measure_columns_when_menu_padding", async () => {
  // 準備
  addStyles();
  const { measureColumns } = await loadTableWidth();
  const { table, headCells } = tableParts(createRoot(plainTable(3)).root);
  insertHeadTools(headCells);
  const last = defined(headCells[2]);
  const width = menuPaddingOf(last);
  const bare = measureColumns({ table, headCells });
  last.classList.add("mdmark-th-menu-space");
  // 実行
  const spaced = measureColumns({
    table,
    headCells,
    menuPadding: { column: 2, width },
  });
  // 検証
  expect(width).toBeGreaterThan(0);
  expect(spaced).toEqual(bare);
});

// はみ出す表のみ、表のメニューのボタンの場所を取る（正常系）
test("test_attach_auto_column_widths_when_menu_space", async () => {
  // 実行
  const over = await attachMenu({
    markdown: plainTable(6),
    width: ({ heads }) => sumOf(heads) - 100,
  });
  const fits = await attachMenu({
    markdown: plainTable(6),
    width: ({ heads, padding }) => sumOf(heads) * 2 + padding,
  });
  // 検証: はみ出す表
  expect(over.spaced()).toBe(true);
  expect(spacedColumns(over.headCells)).toEqual([]);
  expect(over.wrapper.clientWidth - over.scroller.clientWidth).toBe(MENU_SPACE);
  expect(autoWidthOf(over.headCells[5])).toBe(autoWidthOf(over.headCells[4]));
  // 検証: はみ出さない表
  expect(fits.spaced()).toBe(false);
  expect(spacedColumns(fits.headCells)).toEqual([5]);
  expect(fits.scroller.clientWidth).toBe(fits.wrapper.clientWidth);
  expect(fits.scroller.scrollWidth).toBeLessThanOrEqual(
    fits.scroller.clientWidth,
  );
});

/** 説明（長文）・区分の 2 列の表 */
const MENU_FITTING_TABLE = [
  '<!-- table: {"kind": "data"} -->',
  "",
  "| 説明 | 区分 |",
  "| --- | --- |",
  `| ${wide(120)} | ${wide(2)} |`,
  "",
  "<!-- /table -->",
  "",
].join("\n");

/** 場所を取らずに収まる最も狭い幅（`before`）と、場所を取って収まる最も狭い幅（`after`）。1 列の幅の上限の割合は 0.8 */
const menuBoundaries = ({
  head,
  padding,
  border,
}: {
  head: number;
  padding: number;
  border: number;
}): { before: number; after: number } => ({
  before: (head + padding + border + 2) / 0.2,
  after: (head + border + 2) / 0.2 + MENU_SPACE,
});

/** 説明・区分の 2 列の表を、場所を取る狭い幅で付け、場所の有無が変わる境目の幅を求める */
const attachMenuFitting = async (onDecided?: () => void) => {
  const parts = await attachMenu({
    markdown: MENU_FITTING_TABLE,
    width: () => 200,
    ...(onDecided ? { onDecided } : {}),
  });
  return {
    ...parts,
    boundaries: menuBoundaries({
      head: defined(parts.heads[1]),
      padding: parts.padding,
      border: tableBorder(parts.table),
    }),
  };
};

// 場所を取って決め直した表が収まっても、場所を取ったままにする（正常系）
test("test_attach_auto_column_widths_when_menu_space_fits", async () => {
  // 準備
  const { table, scroller, wrapper, setWidth, spaced, boundaries } =
    await attachMenuFitting();
  // 実行
  setWidth(Math.round((boundaries.before + boundaries.after) / 2));
  await nextFrames();
  // 検証
  expect(boundaries.after).toBeLessThan(boundaries.before);
  expect(spaced()).toBe(true);
  expect(wrapper.clientWidth - scroller.clientWidth).toBe(MENU_SPACE);
  const total = Number.parseFloat(
    table.style.getPropertyValue("--mdmark-auto-table-width"),
  );
  expect(
    Math.abs(total - (scroller.clientWidth - tableBorder(table) - 2)),
  ).toBeLessThanOrEqual(2);
  expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
  expect(isCappedColumn({ table, column: 0 })).toBe(true);
});

// 場所の有無が変わる境目の幅でも計算を繰り返さない（正常系）
test("test_attach_auto_column_widths_when_menu_space_boundary", async () => {
  // 準備
  const onDecided = vi.fn();
  const { setWidth, spaced, boundaries } = await attachMenuFitting(onDecided);
  const states: boolean[] = [];
  const widths = [boundaries.after, boundaries.before].flatMap((boundary) =>
    [-1, 0, 1].map((step) => Math.round(boundary) + step),
  );
  for (const width of widths) {
    onDecided.mockClear();
    // 実行
    setWidth(width);
    await nextFrames();
    const decided = onDecided.mock.calls.length;
    await nextFrames();
    // 検証
    expect({ width, decided }).toEqual({ width, decided: 1 });
    expect(onDecided).toHaveBeenCalledTimes(1);
    states.push(spaced());
  }
  expect(states[0]).toBe(true);
  expect(states.at(-1)).toBe(false);
});

// つまみの操作の後に場所の有無を決め、ほかの列の幅を変えない（正常系）
test("test_attach_auto_column_widths_when_menu_space_resized", async () => {
  // 準備
  const { headCells, attached, state, spaced, wrapper } = await attachMenu({
    markdown: plainTable(4),
    width: ({ heads, padding }) => sumOf(heads) + padding + 60,
  });
  const head = defined(headCells[0]);
  const others = () => headCells.slice(1).map(autoWidthOf);
  const before = others();
  const outer = head.offsetWidth;
  const resizeTo = (width: number): void => {
    resizeHead({ head, width });
    attached.refresh();
  };
  expect(spaced()).toBe(false);
  // 実行・検証: 場所の有無を変えない間
  state.fixed = true;
  resizeTo(wrapper.clientWidth);
  expect(spaced()).toBe(false);
  expect(others()).toEqual(before);
  // 実行・検証: 場所の有無を変えてよくなった後
  state.fixed = false;
  attached.refresh();
  expect(spaced()).toBe(true);
  expect(spacedColumns(headCells)).toEqual([]);
  expect(others()).toEqual(before);
  // 実行・検証: 元の幅へ戻す
  resizeTo(outer);
  expect(spaced()).toBe(false);
  expect(spacedColumns(headCells)).toEqual([3]);
  expect(others()).toEqual(before);
});

// 利用側が余白を幅に含める指定をしても、つまみで変えた列の外側の幅を、メニューのボタンの余白の有無によらず保つ（正常系）
test.each([
  { page: "指定なし", css: "" },
  { page: "border-box", css: "* { box-sizing: border-box }" },
])(
  "test_attach_auto_column_widths_when_resized_border_box ($page)",
  async ({ css }) => {
    // 準備
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    detachers.push(() => {
      style.remove();
    });
    const { table, wrapper, headCells, attached, spaced } = await attachMenu({
      markdown: plainTable(4),
      width: ({ heads, padding }) => sumOf(heads) + padding + 240,
    });
    const last = defined(headCells.at(-1));
    const total = () =>
      Number.parseFloat(
        table.style.getPropertyValue("--mdmark-auto-table-width"),
      );
    const drawn = () => sumOf(headCells.map((cell) => cell.offsetWidth));
    // 実行・検証: 余白が付いている間
    resizeHead({ head: last, width: 240 });
    attached.refresh();
    expect(spacedColumns(headCells)).toEqual([3]);
    expect(last.offsetWidth).toBe(240);
    expect(Math.abs(total() - drawn())).toBeLessThanOrEqual(1);
    // 実行・検証: 表がはみ出して余白が外れた後
    resizeHead({ head: defined(headCells[0]), width: wrapper.clientWidth });
    attached.refresh();
    expect(spaced()).toBe(true);
    expect(spacedColumns(headCells)).toEqual([]);
    expect(last.offsetWidth).toBe(240);
    expect(Math.abs(total() - drawn())).toBeLessThanOrEqual(1);
  },
);

// 列の表示と並びの変更で、場所と余白の列を決め直す（正常系）
test("test_attach_auto_column_widths_when_menu_space_columns_changed", async () => {
  // 準備
  const { table, headCells, attached, state, spaced } = await attachMenu({
    markdown: plainTable(4),
    width: ({ heads }) => sumOf(heads) - 5,
  });
  expect(spaced()).toBe(true);
  // 実行・検証: 最後の列を隠す
  setColumnHidden({ table, column: 3, hidden: true });
  state.column = 2;
  attached.columnsChanged();
  expect(spaced()).toBe(false);
  expect(spacedColumns(headCells)).toEqual([2]);
  // 実行・検証: 最も右の列を替える
  state.column = 1;
  attached.columnsChanged();
  expect(spacedColumns(headCells)).toEqual([1]);
  // 実行・検証: 隠した列を表示する
  setColumnHidden({ table, column: 3, hidden: false });
  state.column = 3;
  attached.columnsChanged();
  expect(spaced()).toBe(true);
  expect(spacedColumns(headCells)).toEqual([]);
});

// 場所を取らなくなった表の最も右の列を、見出しとボタンが収まる幅にする（正常系）
test("test_attach_auto_column_widths_when_menu_column_narrow", async () => {
  const markdown = plainTable(3).replace("| ab |", `| ${"a".repeat(40)} |`);
  for (const lastResized of [false, true]) {
    // 準備
    const { headCells, attached, spaced, padding, heads } = await attachMenu({
      markdown,
      width: ({ heads: widths, padding: space }) => sumOf(widths) + space - 5,
    });
    const [first, middle, last] = headCells.map((cell) => defined(cell));
    if (!first || !middle || !last) {
      throw new Error("見出しのセルが無い");
    }
    expect(spaced()).toBe(true);
    const middleWidth = middle.offsetWidth;
    if (lastResized) {
      resizeHead({ head: last, width: defined(heads[2]) });
    }
    // 実行
    resizeHead({ head: first, width: defined(heads[0]) - 100 });
    attached.refresh();
    // 検証
    expect(spaced()).toBe(false);
    expect(spacedColumns(headCells)).toEqual([2]);
    expect(last.offsetWidth).toBeGreaterThanOrEqual(headContentWidth(last) - 1);
    expect(last.offsetWidth).toBeGreaterThanOrEqual(
      defined(heads[2]) + padding - 3,
    );
    const content = defined(last.querySelector<HTMLElement>(".mdmark-th"));
    expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth);
    expect(middle.offsetWidth).toBe(middleWidth);
  }
});

// 隠した表が同じ幅で再び見えたら、列の幅を変えずに onDecided のみを呼ぶ（正常系）
test("test_attach_auto_column_widths_when_revealed", async () => {
  // 準備
  const onApply = vi.fn();
  const onDecided = vi.fn();
  const { root, headCells } = await attachMenu({
    markdown: plainTable(4),
    width: () => 800,
    onApply,
    onDecided,
  });
  await nextFrames();
  const widths = () => headCells.map((cell) => cell.offsetWidth);
  const before = widths();
  onApply.mockClear();
  onDecided.mockClear();
  // 実行
  root.style.display = "none";
  await nextFrames();
  const concealed = onDecided.mock.calls.length;
  root.style.display = "";
  await nextFrames();
  // 検証
  expect(concealed).toBe(0);
  expect(onDecided).toHaveBeenCalledTimes(1);
  expect(onApply).not.toHaveBeenCalled();
  expect(widths()).toEqual(before);
});

// 取り除く関数で場所と余白を解除する（正常系）
test("test_attach_auto_column_widths_when_menu_detached", async () => {
  for (const extra of [-100, 200]) {
    // 準備
    const { wrapper, headCells, attached } = await attachMenu({
      markdown: plainTable(4),
      width: ({ heads, padding }) => sumOf(heads) + padding + extra,
    });
    expect(
      wrapper.hasAttribute("data-menu-space") ||
        spacedColumns(headCells).length > 0,
    ).toBe(true);
    // 実行
    attached.detach();
    // 検証
    expect(wrapper.hasAttribute("data-menu-space")).toBe(false);
    expect(spacedColumns(headCells)).toEqual([]);
  }
});

/** 表の 1 行 */
const rowLine = (cells: string[]): string => `| ${cells.join(" | ")} |`;

/** 列の値を指定した、折りたたむか折りたたまない表 */
const collapseTable = ({
  values,
  open,
}: {
  values: string[];
  open?: boolean;
}): string =>
  [
    `<!-- table: ${JSON.stringify({
      kind: "data",
      ...(open === undefined ? {} : { collapse: { open } }),
    })} -->`,
    "",
    rowLine(values.map((...[, index]) => `列 ${String(index + 1)}`)),
    rowLine(values.map(() => "---")),
    rowLine(values),
    "",
    "<!-- /table -->",
    "",
  ].join("\n");

/** はみ出す表は見える幅が内側の幅（ボタンの場所を除く）と一致し、収まる表は横にスクロールしない */
const expectVisibleWidth = ({
  scroller,
  overflows,
  inner,
  menu,
}: {
  scroller: HTMLElement;
  overflows: boolean;
  inner: number;
  menu: boolean;
}): void => {
  if (!overflows) {
    expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
    return;
  }
  expect(
    Math.abs(inner - (menu ? MENU_SPACE : 0) - scroller.clientWidth),
  ).toBeLessThanOrEqual(1);
};

// 折りたたむ表は、折り畳みの枠線と、中身の余白を除いた幅で列の幅と場所を決める（正常系）
test("test_attach_auto_column_widths_when_collapse", async () => {
  const samples = [
    { values: Array.from({ length: 12 }, () => "ab"), overflows: true },
    { values: ["ab", "cd"], overflows: false },
    { values: ["ab", wide(120)], overflows: false },
  ];
  for (const { values, overflows, menu } of samples.flatMap((sample) =>
    [true, false].map((shown) => ({ ...sample, menu: shown })),
  )) {
    // 準備
    const onApply = vi.fn();
    const onDecided = vi.fn();
    const width = () => 600;
    const opened = await attachMenu({
      markdown: collapseTable({ values, open: true }),
      width,
      menu,
    });
    const closed = await attachMenu({
      markdown: collapseTable({ values, open: false }),
      width,
      menu,
      onApply,
      onDecided,
    });
    const box = defined(closed.wrapper.querySelector(":scope > .mdmark-fold"));
    const details = defined(
      box.querySelector<HTMLDetailsElement>(
        ":scope > details.mdmark-table-details",
      ),
    );
    const body = defined(details.querySelector(":scope > .mdmark-fold-body"));
    const inner = 600 - horizontalInset(box) - horizontalInset(body);
    const plain = await attachMenu({
      markdown: collapseTable({ values }),
      width: () => inner,
      menu,
    });
    await nextFrames();
    const widthsOf = ({ headCells }: { headCells: HTMLElement[] }) =>
      headCells.map(autoWidthOf);
    const before = widthsOf(closed);
    onApply.mockClear();
    onDecided.mockClear();
    // 実行
    details.open = true;
    await vi.waitFor(() => {
      expect(onDecided).toHaveBeenCalledTimes(1);
    });
    await nextFrames();
    // 検証
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onDecided).toHaveBeenCalledTimes(1);
    expect(widthsOf(closed)).toEqual(before);
    expect(widthsOf(opened)).toEqual(before);
    widthsOf(plain).forEach((...[expected, index]) => {
      expect(Math.abs((before[index] ?? 0) - expected)).toBeLessThanOrEqual(1);
    });
    for (const { scroller, spaced } of [opened, closed]) {
      expect(spaced()).toBe(menu && overflows);
      expectVisibleWidth({ scroller, overflows, inner, menu });
    }
  }
});

/** 利用側の CSS をページに加える。テストの後に取り除く */
const addPageCss = (css: string): void => {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  detachers.push(() => {
    style.remove();
  });
};

/** 描いた折りたたむ表の、折り畳みの枠・`details`・中身を返却する */
const foldPartsOf = (wrapper: HTMLElement) => {
  const box = defined(
    wrapper.querySelector<HTMLElement>(":scope > .mdmark-fold"),
  );
  const details = defined(
    box.querySelector<HTMLDetailsElement>(":scope > details"),
  );
  const body = defined(
    details.querySelector<HTMLElement>(":scope > .mdmark-fold-body"),
  );
  return { box, details, body };
};

/** 要素を隠し、同じ幅で再び表示する */
const hideAndReveal = async ({
  root,
  whileHidden,
}: {
  root: HTMLElement;
  whileHidden?: () => void;
}): Promise<void> => {
  root.style.display = "none";
  await nextFrames();
  whileHidden?.();
  root.style.display = "";
  await nextFrames();
};

const WIDE_INSET_CSS = ".mdmark-fold-body { padding-inline: 40px }";
const LARGE_TEXT_CSS = ".mdmark { font-size: 20px }";

// 折りたたむ表は、利用側の CSS で中身の余白と文字の大きさを変えても、折り畳みの内側の幅で列の幅を決める（正常系）
test.each([
  { when: "開いて付ける前に余白を変える", open: true, before: WIDE_INSET_CSS },
  {
    when: "閉じて付ける前に余白を変える",
    open: false,
    before: WIDE_INSET_CSS,
  },
  {
    when: "開いて付ける前に文字の大きさを変える",
    open: true,
    before: LARGE_TEXT_CSS,
  },
  {
    when: "閉じて付ける前に文字の大きさを変える",
    open: false,
    before: LARGE_TEXT_CSS,
  },
  {
    when: "開いて付けた後に文字の大きさを変える",
    open: true,
    after: LARGE_TEXT_CSS,
  },
  {
    when: "閉じて付けた後に文字の大きさを変える",
    open: false,
    after: LARGE_TEXT_CSS,
  },
  {
    when: "開いた表を隠している間に余白を変える",
    open: true,
    hidden: WIDE_INSET_CSS,
  },
  {
    when: "閉じた表の余白を変え、再び表示してから開く",
    open: false,
    after: WIDE_INSET_CSS,
    openAfter: true,
  },
])(
  "test_attach_auto_column_widths_when_collapse_inset_changed ($when)",
  async ({ open, before, after, hidden, openAfter }) => {
    // 準備
    if (before) {
      addPageCss(before);
    }
    const { root, wrapper, table, headCells } = await attachMenu({
      markdown: collapseTable({ values: [wide(120)], open }),
      width: () => 600,
      menu: false,
    });
    await nextFrames();
    const { box, details, body } = foldPartsOf(wrapper);
    // 実行
    if (after) {
      addPageCss(after);
      await nextFrames();
    }
    if (hidden) {
      await hideAndReveal({
        root,
        whileHidden: () => {
          addPageCss(hidden);
        },
      });
    }
    if (openAfter) {
      await hideAndReveal({ root });
      details.open = true;
      await nextFrames();
    }
    // 検証
    const inner =
      wrapper.clientWidth - horizontalInset(box) - horizontalInset(body);
    const total = Number.parseFloat(
      table.style.getPropertyValue("--mdmark-auto-table-width"),
    );
    expect(
      Math.abs(total - (inner - tableBorder(table) - headCells.length)),
    ).toBeLessThanOrEqual(2);
  },
);

// 閉じた折りたたみの表を同じ幅で再び表示しても、折り畳みの中身の余白を読み取らない（正常系）
test.each([
  { page: "既定の余白", css: "" },
  {
    page: "固定の余白で文字の大きさを変えた後",
    css: ".mdmark-fold-body { padding-inline: 20px }",
    after: LARGE_TEXT_CSS,
  },
])(
  "test_attach_auto_column_widths_when_collapse_revealed ($page)",
  async ({ css, after }) => {
    // 準備
    addPageCss(css);
    const onApply = vi.fn();
    const onDecided = vi.fn();
    const markdown = collapseTable({ values: ["ab", wide(120)], open: false });
    const { root, wrapper, headCells, setWidth } = await attachMenu({
      markdown,
      width: () => 600,
      onApply,
      onDecided,
    });
    await nextFrames();
    if (after) {
      addPageCss(after);
      await nextFrames();
    }
    const { body } = foldPartsOf(wrapper);
    const before = headCells.map(autoWidthOf);
    const read = vi.spyOn(window, "getComputedStyle");
    const bodyReads = () =>
      read.mock.calls.filter(([element]) => element === body).length;
    onApply.mockClear();
    onDecided.mockClear();
    // 実行
    await hideAndReveal({ root });
    // 検証
    expect(bodyReads()).toBe(0);
    expect(onDecided).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
    expect(headCells.map(autoWidthOf)).toEqual(before);
    if (after) {
      return;
    }
    // 実行・検証: 幅を変える
    setWidth(500);
    await nextFrames();
    expect(bodyReads()).toBeGreaterThan(0);
    const fresh = await attachMenu({ markdown, width: () => 500 });
    expect(headCells.map(autoWidthOf)).toEqual(
      fresh.headCells.map(autoWidthOf),
    );
  },
);
