import { expect, test } from "vitest";
import { boxesMeet, LONG_WIRE_LABEL } from "../../helpers/map-block-labels.ts";

/** ラベルの計算を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadBlockLabels = () => import("../../../../src/map/block-labels.ts");

/** 1 文字 12px の幅 */
const measure = (text: string): number => Array.from(text).length * 12;

/** 行と列の番号（と占める列の数）のブロックの場所 */
const cellAt = (...[row, column, span = 1]: [number, number, number?]) => ({
  row,
  column,
  span,
});

/** 広げる前の列の間と、入れ子の余白 */
const SIZE = { gap: 16, framePad: 8, measure };

/** 最上位の格子 */
const rootGrid = ({
  columns,
  cells,
}: {
  columns: number;
  cells: Array<ReturnType<typeof cellAt>>;
}) => ({
  key: undefined,
  parent: undefined,
  columns,
  columnWidth: 156,
  cells,
});

/** 同じ行の左右のブロックをつなぐ、高さ `y` の線 */
const acrossWire = ({
  from,
  to,
  label,
  y = 16,
  grid,
}: {
  from: ReturnType<typeof cellAt>;
  to: ReturnType<typeof cellAt>;
  label: string | undefined;
  y?: number;
  grid?: string;
}) => {
  const [start, end] = [(from.column + 1) * 172 - 16, to.column * 172];
  const middle = (start + end) / 2;
  const points: Array<[number, number]> = [
    [start, y],
    [middle, y],
    [middle, y],
    [end, y],
  ];
  return { grid, from, to, label, points };
};

// 収まるラベルの列（正常系）
test("test_block_column_sizes_when_label_fits", async () => {
  // 準備
  const { blockColumnSizes } = await loadBlockLabels();
  const cells = [cellAt(0, 0), cellAt(0, 2)] as const;
  // 実行
  const sizes = blockColumnSizes({
    ...SIZE,
    grids: [rootGrid({ columns: 3, cells: [...cells] })],
    wires: [acrossWire({ from: cells[0], to: cells[1], label: "依頼" })],
  });
  // 検証
  expect(sizes.get(undefined)).toEqual({
    widths: [156, 156, 156],
    gaps: [16, 16],
  });
});

// 収まらないラベルの列（正常系）
test("test_block_column_sizes_when_label_widens", async () => {
  // 準備
  const { blockColumnSizes } = await loadBlockLabels();
  const gapsOf = ({
    columns,
    cells,
    label,
  }: {
    columns: number;
    cells: [ReturnType<typeof cellAt>, ReturnType<typeof cellAt>];
    label: string;
  }) =>
    blockColumnSizes({
      ...SIZE,
      grids: [rootGrid({ columns, cells })],
      wires: [acrossWire({ from: cells[0], to: cells[1], label })],
    }).get(undefined)?.gaps;
  // 実行
  const adjacent = gapsOf({
    columns: 2,
    cells: [cellAt(0, 0), cellAt(0, 1)],
    label: "申込書類",
  });
  const long = gapsOf({
    columns: 3,
    cells: [cellAt(0, 0), cellAt(0, 2)],
    label: LONG_WIRE_LABEL,
  });
  // 検証: ラベルの幅に、矢じりを隠さない 16px を左右に加えた幅まで広げる
  expect(adjacent).toEqual([4 * 12 + 12 + 32]);
  // 260px で折り返した 1 行（全角 20 文字）と、間の列の幅
  expect(long).toEqual([(20 * 12 + 12 + 32 - 156) / 2, 64]);
});

// 入れ子の中で広げた幅（正常系）
test("test_block_column_sizes_when_nested", async () => {
  // 準備
  const { blockColumnSizes } = await loadBlockLabels();
  const inner = [cellAt(0, 0), cellAt(0, 1)] as const;
  const sizesOf = ({
    span,
    columnWidth,
  }: {
    span: number;
    columnWidth: number;
  }) =>
    blockColumnSizes({
      ...SIZE,
      grids: [
        rootGrid({ columns: 2, cells: [cellAt(0, 0, span)] }),
        {
          key: "g1",
          parent: { key: undefined, cell: cellAt(0, 0, span) },
          columns: 2,
          columnWidth,
          cells: [...inner],
        },
      ],
      wires: [
        acrossWire({
          grid: "g1",
          from: inner[0],
          to: inner[1],
          label: "申込書類",
        }),
      ],
    });
  // 実行
  const narrow = sizesOf({ span: 1, columnWidth: 62 });
  const wide = sizesOf({ span: 2, columnWidth: 148 });
  // 検証: 1 列の入れ子は列の幅、2 列の入れ子は列の間を広げる
  expect(narrow.get("g1")?.gaps).toEqual([92]);
  expect(narrow.get(undefined)).toEqual({
    widths: [62 * 2 + 92 + 16, 156],
    gaps: [16],
  });
  expect(wide.get(undefined)).toEqual({
    widths: [156, 156],
    gaps: [148 * 2 + 92 + 16 - 156 * 2],
  });
});

// ほかの線の縦の区間を避ける幅（正常系）
test("test_block_column_sizes_when_wire_crosses", async () => {
  // 準備: 上の行から下の行へ、区間の中央を通って折れる線
  const { blockColumnSizes } = await loadBlockLabels();
  const cells = [cellAt(0, 0), cellAt(1, 0), cellAt(1, 2)] as const;
  const points: Array<[number, number]> = [
    [156, 16],
    [250, 16],
    [250, 84],
    [344, 84],
  ];
  const label = "本人の確認の書類";
  // 実行
  const sizes = blockColumnSizes({
    ...SIZE,
    grids: [rootGrid({ columns: 3, cells: [...cells] })],
    wires: [
      {
        grid: undefined,
        from: cells[0],
        to: cells[2],
        label: undefined,
        points,
      },
      acrossWire({ from: cells[1], to: cells[2], label, y: 84 }),
    ],
  });
  // 検証: 区間の半分に、ラベルと、矢じりと線からの離れが収まる
  const [first = 0, second = 0] = sizes.get(undefined)?.gaps ?? [];
  expect((first + 156 + second) / 2).toBeGreaterThanOrEqual(
    measure(label) + 12 + 16 + 8,
  );
});

// 格子の範囲の外のブロック（異常系）
test("test_block_column_sizes_when_cell_outside", async () => {
  // 準備
  const { blockColumnSizes } = await loadBlockLabels();
  const cells = [cellAt(0, 0), cellAt(0, 5)] as const;
  // 実行・検証
  expect(() =>
    blockColumnSizes({
      ...SIZE,
      grids: [rootGrid({ columns: 2, cells: [cells[0]] })],
      wires: [acrossWire({ from: cells[0], to: cells[1], label: "依頼" })],
    }),
  ).toThrow("格子の範囲の外です: 5");
});

/** 3 列 2 行の格子の、列と行の端（図の余白 24px から始まる） */
const TRACKS = {
  columns: [
    { start: 24, end: 180 },
    { start: 196, end: 352 },
    { start: 368, end: 524 },
  ],
  rows: [
    { start: 24, end: 56 },
    { start: 92, end: 124 },
  ],
};

/** ブロックの矩形 */
const blockRect = ({ row, column }: { row: number; column: number }) => {
  const x = TRACKS.columns[column]?.start ?? 0;
  const y = TRACKS.rows[row]?.start ?? 0;
  return { x, y, w: 156, h: 32 };
};

/** 折れる点を持つ線 */
type Wire = {
  grid: string | undefined;
  from: ReturnType<typeof cellAt>;
  to: ReturnType<typeof cellAt>;
  points: Array<[number, number]>;
};

/** 左右のブロックをつなぐ 1 行目の線 */
const ACROSS: Wire = {
  grid: undefined,
  from: cellAt(0, 0),
  to: cellAt(0, 2),
  points: [
    [180, 40],
    [274, 40],
    [274, 40],
    [368, 40],
  ],
};

/** 上下のブロックをつなぐ 1 列目の線 */
const DOWN: Wire = {
  grid: undefined,
  from: cellAt(0, 0),
  to: cellAt(1, 0),
  points: [
    [102, 56],
    [102, 74],
    [102, 74],
    [102, 92],
  ],
};

/** 3 つのブロックを持つ格子にラベルを配置する */
const placeIn = async ({
  wires,
  avoid = [],
}: {
  wires: Array<Wire & { label: string | undefined }>;
  avoid?: Array<{ x: number; y: number; w: number; h: number }>;
}) => {
  const { placeBlockLabels } = await loadBlockLabels();
  const cells = [cellAt(0, 0), cellAt(0, 2), cellAt(1, 0)];
  return placeBlockLabels({
    wires,
    grids: new Map([[undefined, { cells, ...TRACKS }]]),
    avoid: [...cells.map(blockRect), ...avoid],
    measure,
  });
};

// 横と縦の線のラベル（正常系）
test("test_place_block_labels_when_fits", async () => {
  // 準備・実行
  const { labels, rowGrowth } = await placeIn({
    wires: [
      { ...ACROSS, label: "依頼" },
      { ...DOWN, label: "控え" },
      { ...DOWN, label: undefined },
    ],
  });
  // 検証: 横の線は 6px 上、縦の線は 6px 右
  expect(labels).toEqual([
    { text: "依頼", x: 274, y: 40 - 6 - 8 },
    { text: "控え", x: 102 + 6 + (2 * 12 + 12) / 2, y: 74 },
    undefined,
  ]);
  expect([...rowGrowth.values()].flat()).toEqual([0, 0]);
});

// 右にある線・ボタン・枠線に届かない幅で折り返す縦の線のラベル（正常系）
test("test_place_block_labels_when_room_limited", async () => {
  // 準備: ラベルの右に、行の間を通る縦の枠線
  const border = { x: 230, y: 0, w: 1, h: 148 };
  // 実行
  const { labels, rowGrowth } = await placeIn({
    wires: [{ ...DOWN, label: "本人の確認の書類を照合" }],
    avoid: [border],
  });
  // 検証
  const lines = labels[0]?.text.split("\n") ?? [];
  expect(lines).toEqual(["本人の確認の書類", "を照合"]);
  // 2 行と上下の離れ 8px が収まる高さまで広げる
  expect(rowGrowth.get(undefined)).toEqual([0, 2 * 16 + 16 - 36]);
});

// 行の間に収まらない横の線のラベル（正常系）
test("test_place_block_labels_when_row_grows", async () => {
  // 準備・実行: 区間は 188px で、矢じりの左右を除いて 156px
  const { labels, rowGrowth } = await placeIn({
    wires: [{ ...ACROSS, label: "あ".repeat(12 * 3) }],
  });
  // 検証: 3 行のラベルの上端が、図の上端から 4px 下に収まる高さまで広げる
  expect(labels[0]?.text.split("\n").map((line) => line.length)).toEqual([
    12, 12, 12,
  ]);
  expect(rowGrowth.get(undefined)).toEqual([3 * 16 + 6 - 40 + 4, 0]);
});

// 同じ区間を通る 2 本の線のラベル（正常系）
test("test_place_block_labels_when_same_run", async () => {
  // 準備
  const { labelRect } = await loadBlockLabels();
  // 実行
  const { labels } = await placeIn({
    wires: [
      { ...ACROSS, label: "依頼" },
      { ...ACROSS, from: ACROSS.to, to: ACROSS.from, label: "返却" },
    ],
  });
  // 検証
  const [a, b] = labels.map((label) =>
    label === undefined ? undefined : labelRect({ label, measure }),
  );
  if (a === undefined || b === undefined) throw new Error("ラベルが無い");
  expect(boxesMeet({ a, b })).toBe(false);
  expect(a.x).toBe(b.x);
});

// 格子の無い線（異常系）
test("test_place_block_labels_when_grid_missing", async () => {
  // 準備・実行・検証
  await expect(
    placeIn({ wires: [{ ...ACROSS, grid: "g1", label: "依頼" }] }),
  ).rejects.toThrow("線の格子がありません: g1");
});

// 入れ子とその中のブロックをつなぐ線のラベル（正常系）
test("test_place_inner_labels", async () => {
  // 準備
  const { labelRect, placeInnerLabels } = await loadBlockLabels();
  const block = { x: 0, y: 40, w: 400, h: 32 };
  // 実行
  const labels = placeInnerLabels({
    labels: [
      { text: "依頼", x: 100, y: 60 },
      { text: "返却", x: 100, y: 60 },
      { text: LONG_WIRE_LABEL, x: 200, y: 200 },
    ],
    avoid: [block],
    measure,
  });
  // 検証: 最も近い下、次に近い上の順に配置し、長いラベルは 260px で折り返す
  expect(labels[0]).toEqual({ text: "依頼", x: 100, y: 72 + 8 });
  const rects = labels.map((label) => labelRect({ label, measure }));
  for (const [index, a] of rects.entries())
    for (const b of [block, ...rects.slice(index + 1)])
      expect(boxesMeet({ a, b })).toBe(false);
  expect(labels[2]?.text.split("\n").map((line) => line.length)).toEqual([
    20, 20, 3,
  ]);
});

// ラベルの矩形（正常系）
test("test_label_rect", async () => {
  // 準備
  const { labelRect } = await loadBlockLabels();
  // 実行
  const rect = labelRect({
    label: { text: "申し込みの\n確認", x: 100, y: 50 },
    measure,
  });
  // 検証: 最も広い行に左右の余白 12px を加え、1 行 16px で求める
  expect(rect).toEqual({ x: 64, y: 34, w: 72, h: 32 });
});
