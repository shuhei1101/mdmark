import { expect, test } from "vitest";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import type {
  MdmarkTableFeatures,
  MdmarkTableRow,
} from "../../../../src/table/mdmark-table.logic.ts";
import type { TableState } from "../../../../src/table/table.interact.ts";
import { unchecked } from "../../../unchecked.ts";
import { valueAt } from "../../../value-at.ts";

/** 表のカスタム要素の指定の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadLogic = () => import("../../../../src/table/mdmark-table.logic.ts");

/** 4 列の列の定義 */
const columns = () => [
  { key: "title", title: "タイトル" },
  { key: "state", title: "状態" },
  { key: "owner", title: "担当" },
  { key: "updated", title: "更新日" },
];

/** 2 行の行のデータ（文字列・数値・null を含む） */
const rows = (): Array<{
  key: string;
  values: Record<string, string | number | null>;
}> => [
  {
    key: "R1",
    values: { title: "設計", state: "未着手", owner: "佐藤", updated: null },
  },
  {
    key: "R2",
    values: { title: "列の幅", state: "進行中", owner: "鈴木", updated: 12 },
  },
];

// 正しい指定は誤りが無い（正常系）
test("test_check_table_spec", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  // 実行
  const issue = checkTableSpec({
    columns: columns(),
    rows: rows(),
    features: { count: {}, add: {} },
  });
  // 検証
  expect(issue).toBeUndefined();
});

// 行のデータが配列でない（異常系）
test("test_check_table_spec_when_rows_not_array", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  // 実行
  const issue = checkTableSpec({
    columns: columns(),
    rows: "R1",
    features: undefined,
  });
  // 検証
  expect(issue?.path).toBe("rows");
});

// 列名が重なる（異常系）
test("test_check_table_spec_when_title_duplicated", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const duplicated = [
    { key: "a", title: "担当" },
    { key: "b", title: "担当" },
  ];
  // 実行
  const issue = checkTableSpec({
    columns: duplicated,
    rows: [],
    features: undefined,
  });
  // 検証
  expect(issue?.path).toBe("columns[1].title");
});

// 受け付けない機能（異常系）
test("test_check_table_spec_when_feature_unknown", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  // 実行
  const issue = checkTableSpec({
    columns: columns(),
    rows: rows(),
    features: { total: {} },
  });
  // 検証
  expect(issue?.path).toBe("features.total");
});

// 機能の enabled が真偽値でない（異常系）
test("test_check_table_spec_when_feature_enabled_invalid", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  // 実行
  const issue = checkTableSpec({
    columns: columns(),
    rows: rows(),
    features: { resize: { enabled: "no" } },
  });
  // 検証
  expect(issue?.path).toBe("features.resize.enabled");
});

// rowpress を受け付け、真偽値でない enabled を誤りにする（異常系）
test("test_check_table_spec_when_rowpress", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const cases = [
    { rowpress: { enabled: false } },
    { rowpress: {} },
    { rowpress: { enabled: "false" } },
    { rowpress: false },
  ];
  // 実行
  const paths = cases.map(
    (features) =>
      checkTableSpec({ columns: columns(), rows: rows(), features })?.path,
  );
  // 検証
  expect(paths).toEqual([
    undefined,
    undefined,
    "features.rowpress.enabled",
    "features.rowpress",
  ]);
});

// 値が文字列・有限の数値・null でない（異常系）
test("test_check_table_spec_when_value_invalid", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const withObject = rows();
  withObject[0] = {
    key: "R1",
    values: { ...defined(withObject[0]).values, owner: unchecked<string>({}) },
  };
  const withNaN = rows();
  withNaN[0] = {
    key: "R1",
    values: {
      ...defined(withNaN[0]).values,
      owner: unchecked<string>(Number.NaN),
    },
  };
  // 実行
  const objectIssue = checkTableSpec({
    columns: columns(),
    rows: withObject,
    features: undefined,
  });
  const nanIssue = checkTableSpec({
    columns: columns(),
    rows: withNaN,
    features: undefined,
  });
  // 検証
  expect(objectIssue?.path).toBe("rows[0].values.owner");
  expect(nanIssue?.path).toBe("rows[0].values.owner");
});

// 先頭の列を隠す指定（異常系）
test("test_check_table_spec_when_first_column_hidden", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const hidden = columns();
  hidden[0] = unchecked<(typeof hidden)[0]>({ ...hidden[0], hidden: true });
  // 実行
  const issue = checkTableSpec({
    columns: hidden,
    rows: rows(),
    features: undefined,
  });
  // 検証
  expect(issue?.path).toBe("columns[0].hidden");
});

// 行のキーが重なる（異常系）
test("test_check_table_spec_when_row_key_duplicated", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const duplicated = rows();
  duplicated[1] = { ...defined(duplicated[1]), key: "R1" };
  // 実行
  const issue = checkTableSpec({
    columns: columns(),
    rows: duplicated,
    features: undefined,
  });
  // 検証
  expect(issue?.path).toBe("rows[1].key");
});

// 列の定義の機能と位置を引数に写す（正常系）
test("test_to_table_options", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const spec = {
    columns: [
      { key: "title", title: "タイトル", pinned: true },
      { key: "state", title: "状態", filter: {} },
      { key: "owner", title: "担当", editable: true },
      { key: "updated", title: "更新日", hidden: true },
    ],
    rows: rows(),
    features: { count: {}, reorder: {}, add: {} },
  };
  // 実行
  const options = toTableOptions({ spec });
  // 検証
  expect(options.kind).toBe("data");
  expect(options.features).toEqual(
    expect.arrayContaining([
      "sort",
      "pin",
      "filter",
      "resize",
      "count",
      "reorder",
      "columns",
    ]),
  );
  expect(options.features).not.toContain("add");
  expect(options.pin).toEqual([0]);
  expect(options.filters).toEqual([{ column: 1, kind: "select" }]);
  expect(options.editable).toEqual([2]);
  expect(options.hide).toEqual([3]);
  expect(options.addRow).toBe(true);
  expect(options.pressable).toBe(true);
  expect(options.rowKeys).toEqual(["R1", "R2"]);
  expect(options.columnKeys).toEqual(["title", "state", "owner", "updated"]);
});

// 列名と値をエスケープし、数値と null を文字にする（正常系）
test("test_to_table_options_when_html", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const spec = {
    columns: [
      { key: "a", title: "<b>" },
      { key: "b", title: "数" },
      { key: "c", title: "空" },
    ],
    rows: [
      {
        key: "R1",
        values: { a: "<script>alert(1)</script>", b: 12, c: null },
      },
    ],
    features: undefined,
  };
  // 実行
  const options = toTableOptions({ spec });
  // 検証
  expect(options.columns?.[0]).toBe("&lt;b&gt;");
  expect(options.rows?.[0]).toEqual([
    "&lt;script&gt;alert(1)&lt;/script&gt;",
    "12",
    "",
  ]);
});

// enabled が false の機能を既定から削除する（正常系）
test("test_to_table_options_when_feature_removed", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  // 実行
  const options = toTableOptions({
    spec: {
      columns: columns(),
      rows: rows(),
      features: { resize: { enabled: false } },
    },
  });
  // 検証
  expect(options.features).not.toContain("resize");
});

// rowpress の enabled が false の場合のみ行を押せなくし、表の部品の機能の名前に含めない（正常系）
test("test_to_table_options_when_rowpress", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const cases: Array<MdmarkTableFeatures | undefined> = [
    undefined,
    { rowpress: {} },
    { rowpress: { enabled: true } },
    { rowpress: { enabled: false } },
  ];
  // 実行
  const results = cases.map((features) =>
    toTableOptions({
      spec: {
        columns: columns(),
        rows: rows(),
        features,
      },
    }),
  );
  // 検証
  expect(results.map((options) => options.pressable)).toEqual([
    true,
    true,
    true,
    false,
  ]);
  expect(
    results.map((options) => options.features).filter(Array.isArray),
  ).toHaveLength(4);
  expect(results.flatMap((options) => options.features)).not.toContain(
    "rowpress",
  );
});

// 文字列・数値・null を文字にする（正常系）
test("test_cell_text", async () => {
  // 準備
  const { cellText } = await loadLogic();
  // 実行
  const texts = [
    cellText("佐藤"),
    cellText(12.5),
    cellText(null),
    cellText(undefined),
  ];
  // 検証
  expect(texts).toEqual(["佐藤", "12.5", "", ""]);
});

/** 配列の値・行ごとの指定・行の追加の指定・状態を持つ指定 */
const rowOptionsSpec = () => ({
  columns: [
    ...columns(),
    { key: "tags", title: "タグ", filter: { type: "select", match: "all" } },
  ],
  rows: [
    {
      key: "R1",
      values: { title: "設計", state: "未着手", owner: "佐藤", tags: ["表"] },
      editable: false,
      className: "is-withdrawn",
      cellClassNames: { owner: "is-dirty" },
    },
    {
      key: "R2",
      values: { title: "列の幅", state: "進行中", owner: "鈴木", tags: [] },
    },
  ],
  features: {
    add: { keyTitle: "行のキー", validateKey: () => null },
  },
  state: { sort: { key: "title", direction: "asc" }, pinned: ["title"] },
});

// 配列の値・行ごとの指定・行の追加の指定・状態を受け付ける（正常系）
test("test_check_table_spec_when_row_options", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  // 実行
  const issue = checkTableSpec(rowOptionsSpec());
  // 検証
  expect(issue).toBeUndefined();
});

// 行ごとの指定と行の追加の指定の型の誤り（異常系）
test("test_check_table_spec_when_row_options_invalid", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const editable = rowOptionsSpec();
  Reflect.set(defined(editable.rows[1]), "editable", "no");
  const numbers = rowOptionsSpec();
  Reflect.set(defined(numbers.rows[0]).values, "tags", [1, 2]);
  const validate = rowOptionsSpec();
  Reflect.set(defined(validate.features.add), "validateKey", "T-");
  // 実行
  const paths = [editable, numbers, validate].map(
    (spec) => checkTableSpec(spec)?.path,
  );
  // 検証
  expect(paths).toEqual([
    "rows[1].editable",
    "rows[0].values.tags",
    "features.add.validateKey",
  ]);
});

// 配列の値・行ごとの指定を表の部品の引数にする（正常系）
test("test_to_table_options_when_row_options", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const spec = {
    columns: [
      ...columns(),
      {
        key: "tags",
        title: "タグ",
        filter: { type: "select" as const },
        editable: true,
      },
    ],
    rows: unchecked<MdmarkTableRow[]>([
      { key: "R1", values: { title: "a", tags: ["設計"] } },
      { key: "R2", values: { title: "b", tags: [] }, editable: false },
      { key: "R3", values: { title: "c" }, className: "is-withdrawn" },
      {
        key: "R4",
        values: { title: "d" },
        cellClassNames: { owner: "is-dirty", gone: "x" },
      },
    ]),
    features: undefined,
  };
  // 実行
  const options = toTableOptions({ spec });
  // 検証
  expect(options.arrayColumns).toEqual([4]);
  expect(options.editable).not.toContain(4);
  expect(options.filters).toContainEqual({
    column: 4,
    kind: "select",
    match: "any",
  });
  expect(options.lockedRows).toEqual([1]);
  expect(options.rowClasses?.[2]).toBe("is-withdrawn");
  expect(options.cellClasses).toEqual([
    { row: 3, column: 2, className: "is-dirty" },
  ]);
});

// 全てのキーを持つ状態と無い列のキーは誤りにしない（正常系）
test("test_check_table_state", async () => {
  // 準備
  const { checkTableState } = await loadLogic();
  const state = {
    sort: { key: "updated", direction: "desc" },
    filters: {
      state: ["進行中"],
      title: "設計",
      updated: { from: "2026-11-01", to: "2026-11-30" },
      tags: { values: ["表"], match: "all" },
    },
    pinned: ["title", "gone"],
    hidden: ["updated"],
    order: ["title", "owner", "state", "updated"],
    widths: { owner: 10 },
  };
  // 実行
  const issue = checkTableState(state);
  // 検証
  expect(issue).toBeUndefined();
});

// 向きと幅の誤りを入れたパスで返却する（異常系）
test("test_check_table_state_when_invalid", async () => {
  // 準備
  const { checkTableState } = await loadLogic();
  // 実行
  const paths = [
    checkTableState({ sort: { key: "title", direction: "up" } })?.path,
    ...[-1, Number.NaN, Number.POSITIVE_INFINITY, "10"].map(
      (title) => checkTableState({ widths: { title } })?.path,
    ),
  ];
  // 検証
  expect(paths).toEqual([
    "state.sort.direction",
    ...Array.from({ length: 4 }, () => "state.widths.title"),
  ]);
});

// 幅の 0 は誤りにしない（正常系）
test("test_check_table_state_when_zero_width", async () => {
  // 準備
  const { checkTableState } = await loadLogic();
  // 実行
  const issue = checkTableState({ widths: { title: 0, owner: 10 } });
  // 検証
  expect(issue).toBeUndefined();
});

/** 絞り込みを持つ 4 列の列の定義 */
const stateColumns = () => [
  { key: "title", title: "タイトル", pinned: true },
  { key: "state", title: "状態", filter: { type: "select" as const } },
  { key: "owner", title: "担当" },
  { key: "updated", title: "更新日" },
];

/** test_to_internal_state の状態 */
const publicState = () => ({
  sort: { key: "updated", direction: "desc" as const },
  filters: { state: ["進行中"], owner: ["佐藤"] },
  pinned: ["title", "gone"],
  hidden: ["updated"],
  order: ["owner", "title"],
  widths: { owner: 10 },
});

// 向き・幅・絞り込みを変換し、無い列のキーを除く（正常系）
test("test_to_internal_state", async () => {
  // 準備
  const { toInternalState } = await loadLogic();
  // 実行
  const state = toInternalState({
    state: publicState(),
    columns: stateColumns(),
    emPx: 16,
  });
  // 検証
  expect(state.sort).toEqual({ key: "updated", direction: "descending" });
  expect(state.widths).toEqual([{ key: "owner", width: 160 }]);
  expect(state.pinned).not.toContain("gone");
  expect(state.filters).toEqual([
    { key: "state", value: { values: ["進行中"] } },
  ]);
  expect(state.order).toEqual(["owner", "title", "state", "updated"]);
});

// 幅が 0 の列を、幅の指定が無い列にする（正常系）
test("test_to_internal_state_when_zero_width", async () => {
  // 準備
  const { toInternalState } = await loadLogic();
  // 実行
  const state = toInternalState({
    state: { widths: { title: 0, owner: 10 } },
    columns: stateColumns(),
    emPx: 16,
  });
  // 検証
  expect(state.widths).toEqual([{ key: "owner", width: 160 }]);
});

// toInternalState と往復して同じ値になる（正常系）
test("test_to_public_state", async () => {
  // 準備
  const { toInternalState, toPublicState } = await loadLogic();
  const internal = toInternalState({
    state: publicState(),
    columns: stateColumns(),
    emPx: 16,
  });
  // 実行
  const state = toPublicState({ state: internal, emPx: 16 });
  // 検証
  expect(state).toEqual({
    sort: { key: "updated", direction: "desc" },
    filters: { state: ["進行中"] },
    pinned: ["title"],
    hidden: ["updated"],
    order: ["owner", "title", "state", "updated"],
    widths: { owner: 10 },
    page: 1,
  });
});

/** T-1〜T-5 の行のデータ */
const keyedRows = () =>
  [1, 2, 3, 4, 5].map((index) => ({
    key: `T-${String(index)}`,
    values: { title: `項目 ${String(index)}` },
  }));

/** T- で始まらないキーを誤りにする検査 */
const validateKey = ({ key }: { key: string }): string | null =>
  key.startsWith("T-") ? null : "T- で始めてください。";

// 誤りが無ければ null（正常系）
test("test_check_new_row_key", async () => {
  // 準備
  const { checkNewRowKey } = await loadLogic();
  // 実行
  const message = checkNewRowKey({
    key: "T-6",
    values: { title: "追加" },
    rows: keyedRows(),
    validateKey,
  });
  // 検証
  expect(message).toBeNull();
});

// 空・既にある・検査の誤りの文言を順に返却する（異常系）
test("test_check_new_row_key_when_invalid", async () => {
  // 準備
  const { checkNewRowKey } = await loadLogic();
  // 実行
  const messages = ["", "T-3", "X-1"].map((key) =>
    checkNewRowKey({ key, values: {}, rows: keyedRows(), validateKey }),
  );
  // 検証
  expect(messages).toEqual([
    "行のキーが空のため追加できませんでした。行のキーを入力してください。",
    "行のキー T-3 は既にあるため追加できませんでした。別のキーを入力してください。",
    "T- で始めてください。",
  ]);
});

// 配列はチップ、文字はエスケープする（正常系）
test("test_cell_html", async () => {
  // 準備
  const { cellHtml } = await loadLogic();
  // 実行
  const htmls = [
    cellHtml(["設計", "<b>"]),
    cellHtml([]),
    cellHtml("<i>"),
    cellHtml(3),
  ];
  // 検証
  expect(htmls).toEqual([
    '<span class="mdmark-cell-chip">設計</span><span class="mdmark-cell-chip">&lt;b&gt;</span>',
    "",
    "&lt;i&gt;",
    "3",
  ]);
});

// 狭い幅で隠すしきい値・並べ替えのオフ・縦の位置を受け付ける（正常系）
test("test_check_table_spec_when_column_display_options", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const [title, state, owner, updated] = columns();
  // 実行
  const issue = checkTableSpec({
    columns: [
      { ...title, verticalAlign: "top" },
      { ...state, verticalAlign: "middle" },
      { ...owner, hideMaxWidth: 767 },
      { ...updated, sortable: false },
    ],
    rows: rows(),
    features: undefined,
  });
  // 検証
  expect(issue).toBeUndefined();
});

// 3 つの指定の型・値の誤りと先頭の列のしきい値を返却する（異常系）
test("test_check_table_spec_when_column_display_options_invalid", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const withColumn = ({
    index,
    extra,
  }: {
    index: number;
    extra: Record<string, unknown>;
  }) =>
    columns().map((...[column, position]) =>
      position === index ? { ...column, ...extra } : column,
    );
  const cases: Array<[Record<string, unknown>[], string]> = [
    [
      withColumn({ index: 1, extra: { hideMaxWidth: 0 } }),
      "columns[1].hideMaxWidth",
    ],
    [
      withColumn({ index: 1, extra: { hideMaxWidth: 1.5 } }),
      "columns[1].hideMaxWidth",
    ],
    [
      withColumn({ index: 1, extra: { hideMaxWidth: "767" } }),
      "columns[1].hideMaxWidth",
    ],
    [
      withColumn({ index: 0, extra: { hideMaxWidth: 767 } }),
      "columns[0].hideMaxWidth",
    ],
    [
      withColumn({ index: 1, extra: { sortable: "no" } }),
      "columns[1].sortable",
    ],
    [
      withColumn({ index: 1, extra: { verticalAlign: "bottom" } }),
      "columns[1].verticalAlign",
    ],
  ];
  for (const [specColumns, path] of cases) {
    // 実行
    const issue = checkTableSpec({
      columns: specColumns,
      rows: rows(),
      features: undefined,
    });
    // 検証
    expect(issue?.path).toBe(path);
  }
});

// 狭い幅で隠す列・並べ替えない列・上揃えの列を表の部品の引数に写す（正常系）
test("test_to_table_options_when_column_display_options", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const [title, state, owner, updated] = columns();
  const specColumns: Parameters<typeof toTableOptions>[0]["spec"]["columns"] = [
    { ...defined(title), verticalAlign: "top" },
    { ...defined(state), hideMaxWidth: 767, verticalAlign: "top" },
    { ...defined(owner), hideMaxWidth: 767, verticalAlign: "middle" },
    defined(updated),
    { key: "actions", title: "操作", sortable: false },
  ];
  // 実行
  const options = toTableOptions({
    spec: {
      columns: specColumns,
      rows: rows(),
      features: undefined,
    },
  });
  const withoutSort = toTableOptions({
    spec: {
      columns: specColumns,
      rows: rows(),
      features: { sort: { enabled: false } },
    },
  });
  // 検証
  expect(options.narrowHide).toEqual([
    { column: 1, maxWidth: 767 },
    { column: 2, maxWidth: 767 },
  ]);
  expect(options.noSort).toEqual([4]);
  expect(options.valignTop).toEqual([0, 1]);
  expect(withoutSort.noSort).toEqual([]);
});

// 真偽値でない addInput を誤りにする（異常系）
test("test_check_table_spec_when_add_input_invalid", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const specColumns = columns().map((...[column, position]) =>
    position === 1 ? { ...column, addInput: "no" } : column,
  );
  // 実行
  const issue = checkTableSpec({
    columns: specColumns,
    rows: rows(),
    features: undefined,
  });
  // 検証
  expect(issue?.path).toBe("columns[1].addInput");
});

// 入力位置とキーの文言の指定を受け付け、誤った値を誤りにする（正常系）
test("test_check_table_spec_when_edit_caret", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  type Spec = Parameters<typeof checkTableSpec>[0];
  const caretColumns = (caret: unknown) => {
    const list: Array<Record<string, unknown>> = columns();
    list[1] = { ...list[1], editable: true, editCaret: caret };
    return list;
  };
  const messages = {
    keyTitle: "ID",
    emptyKeyMessage: "ID を入力してください",
    duplicateKeyMessage: "{key} はすでにあります",
  };
  // 実行
  const valid = checkTableSpec(
    unchecked<Spec>({
      columns: caretColumns("select"),
      rows: rows(),
      features: { add: messages },
      editCaret: "pointer",
    }),
  );
  const paths = [
    {
      columns: columns(),
      rows: rows(),
      features: undefined,
      editCaret: "caret",
    },
    { columns: caretColumns(1), rows: rows(), features: undefined },
    {
      columns: columns(),
      rows: rows(),
      features: { add: { ...messages, duplicateKeyMessage: "" } },
    },
  ].map((spec) => checkTableSpec(unchecked<Spec>(spec))?.path);
  // 検証
  expect(valid).toBeUndefined();
  expect(paths).toEqual([
    "editCaret",
    "columns[1].editCaret",
    "features.add.duplicateKeyMessage",
  ]);
});

// 指定した文言を部品の文言の代わりに返却し、{key} を入力したキーにする（正常系）
test("test_check_new_row_key_when_messages_given", async () => {
  // 準備
  const { checkNewRowKey } = await loadLogic();
  type Options = Parameters<typeof checkNewRowKey>[0];
  const existing: MdmarkTableRow[] = [
    { key: "T-3", values: { title: "設計" } },
    { key: "$&", values: { title: "記号" } },
  ];
  // 実行
  const messages = ["", "T-3", "$&"].map((key) =>
    checkNewRowKey(
      unchecked<Options>({
        key,
        values: {},
        rows: existing,
        emptyKeyMessage: "ID を入力してください",
        duplicateKeyMessage: "{key} はすでにあります（{key}）",
      }),
    ),
  );
  // 検証
  expect(messages).toEqual([
    "ID を入力してください",
    "T-3 はすでにあります（T-3）",
    "$& はすでにあります（$&）",
  ]);
});

// `filter.options` が文字列の配列でない（異常系）
test("test_check_table_spec_when_filter_options_invalid", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const invalid = [
    { key: "title", title: "タイトル" },
    { key: "state", title: "状態", filter: { options: ["未着手", 1] } },
  ];
  // 実行
  const issue = checkTableSpec({
    columns: invalid,
    rows: [],
    features: undefined,
  });
  // 検証
  expect(issue?.path).toBe("columns[1].filter.options");
});

// `filter.options` を select の列の `filters` に入れ、配列の値を `arrayValues` にする（正常系）
test("test_to_table_options_when_filter_options", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const spec = {
    columns: [
      { key: "state", title: "状態", filter: { options: ["未着手", "完了"] } },
      {
        key: "memo",
        title: "メモ",
        filter: { type: "text" as const, options: ["a"] },
      },
      {
        key: "tags",
        title: "タグ",
        filter: { options: ["表"] },
        render: ({ value }: { value: unknown }) => String(value),
      },
    ],
    rows: unchecked<MdmarkTableRow[]>([
      {
        key: "R1",
        values: { state: "未着手", memo: "x", tags: ["設計", "表"] },
      },
      { key: "R2", values: { state: "完了", memo: "y", tags: null } },
    ]),
    features: undefined,
  };
  // 実行
  const options = toTableOptions({ spec });
  // 検証
  expect(options.filters).toEqual([
    { column: 0, kind: "select", options: ["未着手", "完了"] },
    { column: 1, kind: "text" },
    { column: 2, kind: "select", match: "any", options: ["表"] },
  ]);
  expect(options.arrayValues).toEqual([{ 2: ["設計", "表"] }, { 2: [] }]);
});

// 値ごとの並べ替えの順を受け付け、整数の番号の組でない値を誤りにする（異常系）
test("test_check_table_spec_when_sort_order", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const withSortOrder = (sortOrder: unknown) =>
    columns().map((...[column, position]) =>
      position === 1 ? { ...column, sortOrder } : column,
    );
  const values: unknown[] = [
    { 未着手: 1, 完了: 4 },
    { 完了: "4" },
    ["完了"],
    { 完了: 1.5 },
  ];
  // 実行
  const issues = values.map((sortOrder) =>
    checkTableSpec({
      columns: withSortOrder(sortOrder),
      rows: rows(),
      features: undefined,
    }),
  );
  // 検証
  expect(issues[0]).toBeUndefined();
  expect(issues.slice(1).map((issue) => issue?.path)).toEqual([
    "columns[1].sortOrder",
    "columns[1].sortOrder",
    "columns[1].sortOrder",
  ]);
});

// 値ごとの並べ替えの順を列の位置の組にする（正常系）
test("test_to_table_options_when_sort_order", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const [title, state, owner, updated] = columns();
  const specColumns: Parameters<typeof toTableOptions>[0]["spec"]["columns"] = [
    defined(title),
    { ...defined(state), sortOrder: { 未着手: 1, 完了: 4 } },
    defined(owner),
    defined(updated),
  ];
  // 実行
  const options = toTableOptions({
    spec: {
      columns: specColumns,
      rows: rows(),
      features: undefined,
    },
  });
  const withoutSort = toTableOptions({
    spec: {
      columns: specColumns,
      rows: rows(),
      features: { sort: { enabled: false } },
    },
  });
  // 検証
  expect(options.sortOrder).toEqual({ 1: { 未着手: 1, 完了: 4 } });
  expect(withoutSort).not.toHaveProperty("sortOrder");
});

// pinned を指定すると列の定義の pinned より優先する（正常系）
test("test_to_table_options_when_state_pinned", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const [title, state, owner, updated] = columns();
  const spec: Parameters<typeof toTableOptions>[0]["spec"] = {
    columns: [
      { ...defined(title), pinned: true },
      defined(state),
      defined(owner),
      defined(updated),
    ],
    rows: rows(),
    features: undefined,
  };
  // 実行
  const owned = toTableOptions({ spec, pinned: ["owner"] });
  const none = toTableOptions({ spec, pinned: [] });
  // 検証
  expect(owned.pin).toEqual([2]);
  expect(none).not.toHaveProperty("pin");
});

// hidden を指定すると列の定義の hidden より優先する（正常系）
test("test_to_table_options_when_state_hidden", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const [title, state, owner, updated] = columns();
  const spec: Parameters<typeof toTableOptions>[0]["spec"] = {
    columns: [
      defined(title),
      defined(state),
      defined(owner),
      { ...defined(updated), hidden: true },
    ],
    rows: rows(),
    features: undefined,
  };
  // 実行
  const results = [["owner"], [], ["title", "owner"]].map((hidden) =>
    toTableOptions({ spec, hidden }),
  );
  // 検証
  expect(results.map((options) => options.hide)).toEqual([[2], [], [2]]);
  for (const options of results) {
    expect(options.features).toContain("columns");
  }
});

// 加わった列の hidden と pinned のみを状態に加える（正常系）
test("test_with_added_columns", async () => {
  // 準備
  const { withAddedColumns } = await loadLogic();
  const [title, state, owner, updated] = columns();
  const captured = (): TableState => ({
    sort: { key: "updated", direction: "descending" },
    filters: [],
    hidden: ["owner"],
    order: ["title", "state", "owner", "updated"],
    widths: [{ key: "title", width: 160 }],
    pinned: [],
    page: 2,
  });
  const before = captured();
  // 実行
  const result = withAddedColumns({
    state: before,
    columns: [
      { ...defined(title), pinned: true },
      { ...defined(state), hidden: true },
      defined(owner),
      defined(updated),
      { key: "priority", title: "優先度", hidden: true },
      { key: "due", title: "期限", pinned: true },
      { key: "memo", title: "メモ" },
    ],
  });
  // 検証
  expect(result).toEqual({
    ...captured(),
    hidden: ["owner", "priority"],
    pinned: ["due"],
  });
  expect(before).toEqual(captured());
});

// 1 以上の整数でない pageSize を誤りにし、省いた値と null は誤りにしない（異常系）
test("test_check_table_spec_when_page_size_invalid", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const check = (pageSize: unknown) =>
    checkTableSpec({
      columns: columns(),
      rows: rows(),
      features: undefined,
      pageSize,
    })?.path;
  // 実行
  const invalid = [0, -1, 1.5, "50"].map(check);
  const valid = [50, null, undefined].map(check);
  // 検証
  expect(invalid).toEqual(["pageSize", "pageSize", "pageSize", "pageSize"]);
  expect(valid).toEqual([undefined, undefined, undefined]);
});

// 1 以上の整数でない page を誤りにする（異常系）
test("test_check_table_state_when_page_invalid", async () => {
  // 準備
  const { checkTableState } = await loadLogic();
  // 実行
  const paths = [
    checkTableState({ page: 0 })?.path,
    checkTableState({ page: 2.5 })?.path,
    checkTableState({ page: 3 })?.path,
  ];
  // 検証
  expect(paths).toEqual(["state.page", "state.page", undefined]);
});

// 1 ページの行数からページの操作の引数を作り、全ての行を入れる（正常系）
test("test_to_table_options_when_page_size", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const spec = {
    columns: columns(),
    rows: [1, 2, 3, 4, 5].map((index) => ({
      key: `R${String(index)}`,
      values: { title: `項目 ${String(index)}` },
    })),
    features: undefined,
  };
  // 実行
  const paged = toTableOptions(
    unchecked<Parameters<typeof toTableOptions>[0]>({ spec, pageSize: 2 }),
  );
  const plain = toTableOptions({ spec });
  // 検証
  expect(valueAt({ value: paged, path: ["pager"] })).toEqual({
    page: 1,
    pageSize: 2,
    total: 5,
  });
  expect(paged.rows).toHaveLength(5);
  expect(plain).not.toHaveProperty("pager");
});

/** アプリが行を処理する表の 5 列の定義（タグは値の配列の列） */
const appColumns = (): Array<Record<string, unknown>> => [
  { key: "title", title: "タイトル" },
  {
    key: "state",
    title: "状態",
    filter: { options: ["未着手", "進行中", "完了"] },
  },
  { key: "owner", title: "担当", filter: {} },
  {
    key: "tags",
    title: "タグ",
    multiValue: true,
    filter: { options: ["設計", "表"] },
  },
  { key: "updated", title: "更新日", sortOrder: { "2026-11-20": 1 } },
];

/** アプリが行を処理する表の 2 行のデータ */
const appRows = (): MdmarkTableRow[] => [
  {
    key: "R1",
    values: { title: "設計", state: "完了", owner: "佐藤", tags: ["表"] },
  },
  {
    key: "R2",
    values: { title: "幅", state: "未着手", owner: "鈴木", tags: [] },
  },
];

/** 2 列目か指定した列の定義を書き換えた列の定義 */
const appColumnsWith = (
  change: Record<string, unknown>,
): Array<Record<string, unknown>> => {
  const list = appColumns();
  list[1] = { key: "state", title: "状態", ...change };
  return list;
};

// アプリが行を処理する表の、件数と列の定義に要る指定の不足を誤りにする（異常系）
test("test_check_table_spec_when_app_spec_incomplete", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const base = {
    columns: appColumns(),
    rows: appRows(),
    features: undefined,
    rowProcessing: "app",
    totalRows: 5,
  };
  const arrayOwner = [
    { key: "R1", values: { title: "設計", owner: ["佐藤", "鈴木"] } },
  ];
  const pathOf = (change: Record<string, unknown>) =>
    checkTableSpec({ ...base, ...change })?.path;
  // 実行・検証
  expect(pathOf({})).toBeUndefined();
  expect(
    [-1, 1.5, "5", undefined].map((totalRows) => pathOf({ totalRows })),
  ).toEqual(["totalRows", "totalRows", "totalRows", "totalRows"]);
  expect(
    pathOf({ columns: appColumnsWith({ filter: { type: "select" } }) }),
  ).toBe("columns[1].filter.options");
  expect(
    pathOf({ columns: appColumnsWith({ multiValue: true, filter: {} }) }),
  ).toBe("columns[1].filter.options");
  expect(pathOf({ rows: arrayOwner })).toBe("columns[2].multiValue");
  expect(pathOf({ columns: appColumnsWith({ multiValue: "true" }) })).toBe(
    "columns[1].multiValue",
  );
  expect(pathOf({ rowProcessing: "server" })).toBe("rowProcessing");
  expect(
    pathOf({ rowProcessing: undefined, totalRows: -1, rows: arrayOwner }),
  ).toBeUndefined();
});

// 行の処理の担当によらず、真偽値でない multiValue を誤りにする（異常系）
test("test_check_table_spec_when_multi_value_invalid", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  const check = (multiValue: unknown) =>
    checkTableSpec({
      columns: appColumnsWith({ multiValue }),
      rows: appRows(),
      features: undefined,
    });
  // 実行・検証
  expect(check("true")?.path).toBe("columns[1].multiValue");
  expect(check(true)).toBeUndefined();
});

// アプリが行を処理する表は、件数を totalRows にし、絞り込みの種類と配列の列を列の定義から決める（正常系）
test("test_to_table_options_when_app", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  // 実行
  const options = toTableOptions({
    spec: unchecked<Parameters<typeof toTableOptions>[0]["spec"]>({
      columns: appColumns(),
      rows: appRows(),
      features: undefined,
    }),
    pageSize: 2,
    rowProcessing: "app",
    totalRows: 40,
  });
  // 検証
  expect(options.pager).toEqual({ page: 1, pageSize: 2, total: 40 });
  expect(options.filters?.map(({ column, kind }) => [column, kind])).toEqual([
    [1, "select"],
    [2, "text"],
    [3, "select"],
  ]);
  expect(options.arrayColumns).toEqual([3]);
  expect(options.sortOrder).toBeUndefined();
});

// element の表でも multiValue の列を、配列の値の行が無くても配列の列にする（正常系）
test("test_to_table_options_when_multi_value_element", async () => {
  // 準備
  const { toTableOptions } = await loadLogic();
  const rowsWithText = appRows().map((row) => ({
    ...row,
    values: { ...row.values, tags: "表" },
  }));
  // 実行
  const options = toTableOptions({
    spec: unchecked<Parameters<typeof toTableOptions>[0]["spec"]>({
      columns: appColumns(),
      rows: rowsWithText,
      features: undefined,
    }),
  });
  // 検証
  expect(options.arrayColumns).toEqual([3]);
  expect(options.filters?.find((filter) => filter.column === 3)?.match).toBe(
    "any",
  );
});

// 真偽値の fill は誤りが無い（正常系）
test("test_check_table_spec_when_fill", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  // 実行
  const issues = [true, false, undefined].map((fill) =>
    checkTableSpec({
      columns: columns(),
      rows: rows(),
      features: undefined,
      fill,
    }),
  );
  // 検証
  expect(issues).toEqual([undefined, undefined, undefined]);
});

// 真偽値でない fill を誤りにする（異常系）
test("test_check_table_spec_when_fill_invalid", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  // 実行
  const paths = ["yes", null].map(
    (fill) =>
      checkTableSpec({
        columns: columns(),
        rows: rows(),
        features: undefined,
        fill,
      })?.path,
  );
  // 検証
  expect(paths).toEqual(["fill", "fill"]);
});

// スクロール位置の扱いの指定の誤りを、指定の名前を付けて返却する（異常系）
test("test_check_table_spec_when_scroll_position", async () => {
  // 準備
  const { checkTableSpec } = await loadLogic();
  // 実行
  const paths = ["top", { resetKey: 1 }, { resetKey: "a" }].map(
    (scrollPosition) =>
      checkTableSpec({
        columns: columns(),
        rows: rows(),
        features: undefined,
        scrollPosition,
      })?.path,
  );
  // 検証
  expect(paths).toEqual([
    "scrollPosition",
    "scrollPosition.resetKey",
    undefined,
  ]);
});

/** 列の操作の構成を比べる、1 行の行のデータ */
const toolRows = (values: Record<string, string | string[]> = {}) => [
  {
    key: "R1",
    values: {
      title: "設計",
      state: "未着手",
      owner: "佐藤",
      updated: "2026-11-20",
      ...values,
    },
  },
];

/** 長文とみなす値 */
const LONG_TEXT = "長い説明の文が続く。".repeat(20);

// 行の値のみが変わる場合は同じ、列の操作が変わる場合は違うと判定する（正常系）
test("test_has_same_column_tools", async () => {
  // 準備
  const { hasSameColumnTools, toTableOptions } = await loadLogic();
  const plain = columns();
  const filtered = columns().map((column) =>
    column.key === "owner" ? { ...column, filter: {} } : column,
  );
  const unsortable = columns().map((column) =>
    column.key === "owner" ? { ...column, sortable: false } : column,
  );
  const cases = [
    { columns: plain, next: toolRows({ owner: "鈴木" }) },
    { columns: plain, next: [] },
    { columns: plain, next: toolRows({ owner: ["佐藤", "鈴木"] }) },
    { columns: filtered, next: toolRows({ owner: LONG_TEXT }) },
    { columns: unsortable, next: toolRows({ owner: LONG_TEXT }) },
  ];
  // 実行
  const results = cases.map(({ columns: definitions, next }) => {
    const [before, after] = [toolRows(), next].map((data) =>
      toTableOptions({
        spec: { columns: definitions, rows: data, features: undefined },
      }),
    );
    return hasSameColumnTools({
      before: defined(before),
      after: defined(after),
      rowProcessing: undefined,
    });
  });
  // 検証
  expect(results).toEqual([true, true, false, false, false]);
});

// アプリが行を処理する表は、行の値によらず同じと判定する（正常系）
test("test_has_same_column_tools_when_app", async () => {
  // 準備
  const { hasSameColumnTools, toTableOptions } = await loadLogic();
  const [before, after] = [toolRows(), toolRows({ owner: LONG_TEXT })].map(
    (data) =>
      toTableOptions({
        spec: {
          columns: columns().map((column) =>
            column.key === "owner" ? { ...column, filter: {} } : column,
          ),
          rows: data,
          features: undefined,
        },
        rowProcessing: "app",
        totalRows: 1,
      }),
  );
  // 実行
  const result = hasSameColumnTools({
    before: defined(before),
    after: defined(after),
    rowProcessing: "app",
  });
  // 検証
  expect(result).toBe(true);
});
