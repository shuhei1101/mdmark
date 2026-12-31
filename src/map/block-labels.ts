import {
  LABEL_BESIDE_GAP,
  MAP_LAYOUT,
  type MeasureText,
  nearestClear,
  type Rect,
  splitLines,
  textWidth,
  WIRE_LABEL,
} from "./layout.ts";

/** ブロック図の線のラベルの寸法（px） */
export const BLOCK_LABEL = {
  /** 折り返す幅の上限（左右の余白を含む） */
  maxWidth: MAP_LAYOUT.wireLabelMax,
  /** 文字の大きさ */
  size: WIRE_LABEL.size,
  /** 1 行の高さ */
  line: 16,
  /** 左右の余白の和（枠線を持たないため、`WIRE_LABEL.inset` から枠線の幅の 2px を除いた値） */
  inset: WIRE_LABEL.inset - 2,
  /** 線との間 */
  beside: LABEL_BESIDE_GAP,
  /** ほかの要素との間 */
  clear: 8,
  /** 矢じりを隠さないために、横の区間の左右に空ける長さ */
  head: 16,
} as const;

/** 格子の中のブロック 1 つの場所（行と列は 0 から数え、`span` は占める列の数） */
export type BlockCellPlace = { row: number; column: number; span: number };

/** ブロックを並べる格子 1 つ（最上位か、入れ子のブロック） */
export type BlockGridShape = {
  /** 入れ子のブロックの `stateKey`（最上位は `undefined`） */
  key: string | undefined;
  /** 入れ子のブロックが入る格子のキーと、その中の場所（描く範囲の最上位は `undefined`） */
  parent: { key: string | undefined; cell: BlockCellPlace } | undefined;
  columns: number;
  /** 広げる前の 1 列の幅（px） */
  columnWidth: number;
  /** 直下のブロックの場所（`space` は含まない） */
  cells: BlockCellPlace[];
};

/** ブロック図の線 1 本。両端は、両方のブロックを含む最も内側の格子の、直下のブロックの場所で表す */
export type BlockLabelWire = {
  /** 両端を含む最も内側の格子のキー */
  grid: string | undefined;
  from: BlockCellPlace;
  to: BlockCellPlace;
  /** Mermaid に記載したラベル（`<br>` は改行。無い線は `undefined`） */
  label: string | undefined;
};

/** 線と、その折れる点の座標（px。始点から順） */
export type BlockDrawnWire = BlockLabelWire & {
  points: Array<[number, number]>;
};

/** 格子のキーごとの、列の幅と列の間（px。左から順。`gaps` は `widths` より 1 つ少ない） */
export type BlockColumnSizes = ReadonlyMap<
  string | undefined,
  { widths: readonly number[]; gaps: readonly number[] }
>;

/** 格子のキーごとの、行の前に加える高さ（px。上から順） */
export type BlockRowGrowth = ReadonlyMap<string | undefined, readonly number[]>;

/** 線のラベルの、折り返した位置に改行を持つ文字と、中心の座標（px） */
export type BlockLabelPlace = { text: string; x: number; y: number };

/** 列か行 1 つの始まりと終わり（px） */
export type BlockTrack = { start: number; end: number };

/** 数の範囲 */
type Span = { from: number; to: number };

/** 折り返しを決めたラベルの文字と大きさ */
type SizedLabel = { text: string; w: number; h: number };

const sum = (values: readonly number[]): number =>
  values.reduce((...[total, value]) => total + value, 0);

/** 配列の番号の値（範囲の外は例外） */
const itemAt = <T>({
  items,
  index,
}: {
  items: readonly T[];
  index: number;
}): T => {
  const item = items[index];
  if (item === undefined)
    throw new Error(`格子の範囲の外です: ${String(index)}`);
  return item;
};

/** ラベルを `limit`（左右の余白を含む幅）で折り返した文字と大きさ。省くと、記載した改行のみで分ける */
const sizeLabel = ({
  text,
  measure,
  limit,
}: {
  text: string;
  measure: MeasureText;
  limit?: number;
}): SizedLabel => {
  const lines =
    limit === undefined
      ? text.split("\n")
      : splitLines({ text, width: limit - BLOCK_LABEL.inset, measure });
  const wrapped = lines.join("\n");
  return {
    text: wrapped,
    w: Math.ceil(textWidth({ text: wrapped, measure })) + BLOCK_LABEL.inset,
    h: lines.length * BLOCK_LABEL.line,
  };
};

/** 折り返す幅の下限（全角 4 文字が入る幅） */
const MIN_WIDTH = BLOCK_LABEL.size * 4 + BLOCK_LABEL.inset;

/** 範囲から `cuts` の範囲を除いた、残りの範囲 */
const freeSpans = ({ span, cuts }: { span: Span; cuts: Span[] }): Span[] => {
  const free: Span[] = [];
  let from = span.from;
  for (const cut of [...cuts].sort((...[a, b]) => a.from - b.from)) {
    if (cut.to <= from) continue;
    if (cut.from >= span.to) break;
    if (cut.from > from) free.push({ from, to: cut.from });
    from = cut.to;
  }
  if (from < span.to) free.push({ from, to: span.to });
  return free;
};

/** 最も長い範囲の長さ（無ければ 0） */
const longest = (spans: Span[]): number =>
  Math.max(0, ...spans.map(({ from, to }) => to - from));

/** 長さが `size` の範囲を、`center` に最も近い位置に収めた中心（収まる範囲が無ければ undefined） */
const centerIn = ({
  spans,
  size,
  center,
}: {
  spans: Span[];
  size: number;
  center: number;
}): number | undefined =>
  spans
    .filter(({ from, to }) => to - from >= size)
    .map(({ from, to }) =>
      Math.min(Math.max(center, from + size / 2), to - size / 2),
    )
    .sort((...[a, b]) => Math.abs(a - center) - Math.abs(b - center))[0];

const lastColumn = ({ column, span }: BlockCellPlace): number =>
  column + span - 1;

/** 両端のブロックが占める列が重ならない線の、左と右のブロック（重なる線は undefined） */
const sidesOf = ({
  from,
  to,
}: BlockLabelWire):
  | { left: BlockCellPlace; right: BlockCellPlace }
  | undefined => {
  if (lastColumn(from) < to.column) return { left: from, right: to };
  if (lastColumn(to) < from.column) return { left: to, right: from };
  return undefined;
};

/** 横の線の、ブロックの無い列が最も長く続く区間（左右のブロックの列の番号） */
const freeRun = ({
  wire,
  sides: { left, right },
  cells,
}: {
  wire: BlockLabelWire;
  sides: { left: BlockCellPlace; right: BlockCellPlace };
  cells: BlockCellPlace[];
}): Span => {
  const upper = Math.min(wire.from.row, wire.to.row);
  const between = cells
    .filter(
      (cell) =>
        cell.row === upper &&
        lastColumn(cell) > lastColumn(left) &&
        cell.column < right.column,
    )
    .sort((...[a, b]) => a.column - b.column);
  const stops = [left, ...between, right];
  return stops.slice(1).reduce<Span>(
    (...[best, stop, index]) => {
      const run = {
        from: lastColumn(itemAt({ items: stops, index })),
        to: stop.column,
      };
      return run.to - run.from > best.to - best.from ? run : best;
    },
    { from: 0, to: 0 },
  );
};

/** 広げている途中の格子 */
type SizedGrid = { shape: BlockGridShape; widths: number[]; gaps: number[] };

/** 格子の左端を 0 とした、列の始まりと終わり */
const tracksOf = ({ widths, gaps }: SizedGrid): BlockTrack[] => {
  let start = 0;
  return widths.map((...[width, index]) => {
    const track = { start, end: start + width };
    start = track.end + (gaps[index] ?? 0);
    return track;
  });
};

/** 線の区間を、幅の無い矩形にする */
const segmentsOf = ({ points }: BlockDrawnWire): Rect[] =>
  points.slice(1).map((...[[x, y], index]) => {
    const [fromX, fromY] = itemAt({ items: points, index });
    return {
      x: Math.min(x, fromX),
      y: Math.min(y, fromY),
      w: Math.abs(x - fromX),
      h: Math.abs(y - fromY),
    };
  });

/** 2 つの範囲が重なるか（端が接する範囲は重ならない） */
const meets = ({ a, b }: { a: Span; b: Span }): boolean =>
  a.from < b.to && b.from < a.to;
const acrossOf = ({ x, w }: Rect): Span => ({ from: x, to: x + w });
const downOf = ({ y, h }: Rect): Span => ({ from: y, to: y + h });

/** 横の線の高さ（両端のうち上の端の y 座標） */
const lineOf = ({ points }: BlockDrawnWire): number =>
  Math.min(...points.map(([, y]) => y));

/** 高さ `line` の線の上の 1 行のラベルに当たる、縦の区間の x 座標。両端と、両端のブロックの端との離れを保って、広げた列に合わせる */
const crossingsOf = ({
  wires,
  line,
  base,
  tracks,
}: {
  wires: BlockDrawnWire[];
  line: number;
  /** 広げる前の列 */
  base: BlockTrack[];
  tracks: BlockTrack[];
}): number[] => {
  const label = {
    from: line - BLOCK_LABEL.beside - BLOCK_LABEL.line,
    to: line - BLOCK_LABEL.beside,
  };
  /** 端の点の、列を広げた後の x 座標 */
  const moved = ({ cell, x }: { cell: BlockCellPlace; x: number }): number => {
    const [before, after] = [base, tracks].map((columns) => ({
      start: itemAt({ items: columns, index: cell.column }).start,
      end: itemAt({ items: columns, index: lastColumn(cell) }).end,
    }));
    if (before === undefined || after === undefined) return x;
    const rate = (x - before.start) / (before.end - before.start);
    return after.start + (after.end - after.start) * rate;
  };
  return wires.flatMap((wire) => {
    const [first, last] = [wire.points[0], wire.points.at(-1)];
    if (first === undefined || last === undefined) return [];
    const from = moved({ cell: wire.from, x: first[0] });
    const to = moved({ cell: wire.to, x: last[0] });
    return segmentsOf(wire)
      .filter((rect) => rect.w === 0 && meets({ a: downOf(rect), b: label }))
      .map(({ x }) => {
        if (x === first[0]) return from;
        return x === last[0] ? to : (from + to) / 2;
      });
  });
};

/** 区間のうち、矢じりと、交わる縦の線の近くを除いた範囲 */
const slotsOf = ({ run, crossings }: { run: Span; crossings: number[] }) =>
  freeSpans({
    span: {
      from: run.from + BLOCK_LABEL.head,
      to: run.to - BLOCK_LABEL.head,
    },
    cuts: crossings.map((x) => ({
      from: x - BLOCK_LABEL.clear,
      to: x + BLOCK_LABEL.clear,
    })),
  });

/** 区間の列の間を、合わせて `lack` 以上広げる */
const widen = ({
  gaps,
  run: { from, to },
  lack,
}: {
  gaps: number[];
  run: Span;
  lack: number;
}): void => {
  for (let index = from; index < to; index += 1)
    gaps[index] = (gaps[index] ?? 0) + Math.ceil(lack / (to - from));
};

/** 入れ子のブロックの枠が、中の格子の幅を含むように、占める列の間（1 列の入れ子は列の幅）を広げる */
const fitNested = ({
  grid,
  cell,
  width,
}: {
  grid: SizedGrid;
  cell: BlockCellPlace;
  width: number;
}): void => {
  const [from, to] = [cell.column, lastColumn(cell)];
  const lack =
    width -
    sum(grid.widths.slice(from, to + 1)) -
    sum(grid.gaps.slice(from, to));
  if (lack <= 0) return;
  if (from === to) grid.widths[from] = (grid.widths[from] ?? 0) + lack;
  else widen({ gaps: grid.gaps, run: { from, to }, lack });
};

/** 横の線のラベルと、配置する区間 */
type RunLabel = {
  line: number;
  run: Span;
  others: BlockDrawnWire[];
  w: number;
};

/** 格子の横の線のラベルごとの、配置する区間と幅（広げる前の区間に収まらないラベルは、幅の上限で折り返す） */
const runLabelsOf = ({
  grid,
  wires,
  measure,
}: {
  grid: SizedGrid;
  wires: BlockDrawnWire[];
  measure: MeasureText;
}): RunLabel[] => {
  const tracks = tracksOf(grid);
  return wires.flatMap((wire) => {
    const sides = sidesOf(wire);
    if (wire.label === undefined || !sides) return [];
    const line = lineOf(wire);
    const run = freeRun({ wire, sides, cells: grid.shape.cells });
    const others = wires.filter((other) => other !== wire);
    const natural = sizeLabel({ text: wire.label, measure });
    const fits =
      natural.w <=
      longest(runSlots({ base: tracks, tracks, label: { line, run, others } }));
    const { w } = fits
      ? natural
      : sizeLabel({ text: wire.label, measure, limit: BLOCK_LABEL.maxWidth });
    return [{ line, run, others, w }];
  });
};

/** ラベルを配置する区間の、空いた範囲 */
const runSlots = ({
  base,
  tracks,
  label: { line, run, others },
}: {
  base: BlockTrack[];
  tracks: BlockTrack[];
  label: Omit<RunLabel, "w">;
}): Span[] =>
  slotsOf({
    run: {
      from: itemAt({ items: tracks, index: run.from }).end,
      to: itemAt({ items: tracks, index: run.to }).start,
    },
    crossings: crossingsOf({ wires: others, line, base, tracks }),
  });

/** 列の間を広げ直す回数の上限（交わる線の位置は広げた幅の半分だけ動くため、不足は 1 回ごとに半分以下になる） */
const WIDEN_LIMIT = 32;

/** 横の線のラベルが区間に収まるまで、格子の列の間を広げる */
const fitRunLabels = ({
  grid,
  wires,
  measure,
}: {
  grid: SizedGrid;
  wires: BlockDrawnWire[];
  measure: MeasureText;
}): void => {
  const base = tracksOf(grid);
  const labels = runLabelsOf({ grid, wires, measure });
  for (let count = 0; count < WIDEN_LIMIT; count += 1) {
    let widened = false;
    for (const label of labels) {
      const lack =
        label.w - longest(runSlots({ base, tracks: tracksOf(grid), label }));
      if (lack <= 0) continue;
      widen({ gaps: grid.gaps, run: label.run, lack });
      widened = true;
    }
    if (!widened) return;
  }
};

/** ラベルが横の区間に収まる列の幅と列の間を、全ての入れ子を開いた格子から決める。収まるラベルのみの格子は変えない */
export const blockColumnSizes = ({
  grids,
  wires,
  gap,
  framePad,
  measure,
}: {
  /** 開閉によらず、描く範囲の全ての格子 */
  grids: BlockGridShape[];
  /** 描く範囲の線。折れる点は、ラベルのために広げる前の、全ての入れ子を開いた配置のもので、x 座標は `grid` の格子の左端、y 座標は図の上端を原点とする */
  wires: BlockDrawnWire[];
  /** 広げる前の列の間（px） */
  gap: number;
  /** 入れ子のブロックの枠と、中の格子との左右それぞれの間（px） */
  framePad: number;
  /** 左右の余白を除いた 1 行の幅を測る関数 */
  measure: MeasureText;
}): BlockColumnSizes => {
  const sizes = new Map<string | undefined, SizedGrid>();
  /** 内側の格子から順に決める */
  const settle = (shape: BlockGridShape): SizedGrid => {
    const grid: SizedGrid = {
      shape,
      widths: Array.from({ length: shape.columns }, () => shape.columnWidth),
      gaps: Array.from({ length: shape.columns - 1 }, () => gap),
    };
    for (const inner of grids) {
      if (inner.parent === undefined || inner.parent.key !== shape.key)
        continue;
      const { widths, gaps } = settle(inner);
      fitNested({
        grid,
        cell: inner.parent.cell,
        width: sum(widths) + sum(gaps) + framePad * 2,
      });
    }
    fitRunLabels({
      grid,
      wires: wires.filter((wire) => wire.grid === shape.key),
      measure,
    });
    sizes.set(shape.key, grid);
    return grid;
  };
  for (const shape of grids) if (shape.parent === undefined) settle(shape);
  return new Map(
    [...sizes].map(([key, { widths, gaps }]) => [key, { widths, gaps }]),
  );
};

/** 描いた格子 1 つの、直下のブロックの場所と、列ごとの左右の端と、行ごとの上下の端（px。図の左上を原点とする） */
export type BlockGridTracks = {
  cells: BlockCellPlace[];
  columns: BlockTrack[];
  rows: BlockTrack[];
};

/** ラベルの間と、線とほかの線のラベルの間と、図の上端に空ける長さ */
const EDGE = 4;

/** 矩形を、左右と上下に広げる */
const inflate = ({
  rect,
  x,
  y,
}: {
  rect: Rect;
  x: number;
  y: number;
}): Rect => ({
  x: rect.x - x,
  y: rect.y - y,
  w: rect.w + x * 2,
  h: rect.h + y * 2,
});

/** 重ねない矩形。`soft` は、上へずらして避けられるラベル */
type Obstacle = Rect & { soft: boolean };

/** 線の両端を含む格子 */
const gridOf = ({
  placing,
  wire,
}: {
  placing: Placing;
  wire: BlockDrawnWire;
}): BlockGridTracks => {
  const grid = placing.grids.get(wire.grid);
  if (grid === undefined)
    throw new Error(`線の格子がありません: ${wire.grid ?? "最上位"}`);
  return grid;
};

/** 縦の線か、縦の枠線か */
const isUpright = ({ w, h }: Rect): boolean => w <= 2 && h > 2;

/** 配置の途中の値 */
type Placing = {
  wires: BlockDrawnWire[];
  grids: ReadonlyMap<string | undefined, BlockGridTracks>;
  avoid: Rect[];
  measure: MeasureText;
  /** 配置したラベルの矩形 */
  placed: Rect[];
};

/** ラベルの置き場所と、その行の前に加える高さ */
type Placement = { label: SizedLabel; x: number; y: number; growth: number };

/** 横の線のラベルが避ける矩形（自分の線の横の区間には、下端を離して重ねない） */
const obstaclesOf = ({
  placing,
  wire,
}: {
  placing: Placing;
  wire: BlockDrawnWire;
}): Obstacle[] => [
  ...placing.avoid.map((rect) => ({ ...rect, soft: false })),
  ...placing.wires
    .filter((other) => other !== wire)
    .flatMap(segmentsOf)
    .map((rect) => ({ ...inflate({ rect, x: 1, y: 1 }), soft: false })),
  ...placing.placed.map((rect) => ({
    ...inflate({ rect, x: EDGE, y: EDGE }),
    soft: true,
  })),
];

/** 線の上の、左右の範囲が決まったラベルの下端と、不足する高さ。同じ行のラベルか線に重なる場合は、その上も試す */
const liftAbove = ({
  across,
  h,
  bottom,
  row,
  obstacles,
}: {
  across: Span;
  h: number;
  /** 線のすぐ上に配置する場合の下端 */
  bottom: number;
  /** ラベルの上端の上限と、上限を超えたラベルを下げるときに空ける長さと、行の上端 */
  row: { ceiling: number; margin: number; start: number };
  obstacles: Obstacle[];
}): { bottom: number; growth: number } => {
  // 線より下へ続く矩形は、上へずらしても避けられない
  const near = obstacles
    .filter(
      (rect) =>
        meets({ a: acrossOf(rect), b: across }) &&
        (rect.soft || rect.y + rect.h <= bottom),
    )
    // 同じ行のものは、行の前に高さを加えても一緒に動く
    .map((rect) => ({ rect, fixed: rect.soft || rect.y >= row.start }));
  const bottoms = [
    bottom,
    ...near
      .filter(({ fixed }) => fixed)
      .map(({ rect }) => Math.min(rect.y - (rect.soft ? 0 : EDGE), bottom)),
  ];
  return bottoms
    .map((at) => {
      const own = { from: at - h, to: at };
      const lacks = near
        .filter(({ rect }) => meets({ a: downOf(rect), b: own }))
        .map(({ rect, fixed }) =>
          fixed ? Number.POSITIVE_INFINITY : rect.y + rect.h - own.from,
        );
      const lack = row.ceiling - own.from;
      return {
        bottom: at,
        growth: Math.max(0, lack > 0 ? lack + row.margin : 0, ...lacks),
      };
    })
    .reduce((...[best, item]) => (item.growth < best.growth ? item : best));
};

/** 横の線のラベルを、区間の中ほどの上に配置する */
const placeAcross = ({
  placing,
  wire,
  sides,
  text,
}: {
  placing: Placing;
  wire: BlockDrawnWire;
  sides: { left: BlockCellPlace; right: BlockCellPlace };
  text: string;
}): Placement => {
  const { cells, columns, rows } = gridOf({ placing, wire });
  const row = Math.min(wire.from.row, wire.to.row);
  const run = freeRun({ wire, sides, cells });
  const area = {
    from: itemAt({ items: columns, index: run.from }).end,
    to: itemAt({ items: columns, index: run.to }).start,
  };
  const line = lineOf(wire);
  const ceiling =
    row === 0
      ? 0
      : itemAt({ items: rows, index: row - 1 }).end + BLOCK_LABEL.clear;
  const obstacles = obstaclesOf({ placing, wire });
  const { start } = itemAt({ items: rows, index: row });
  // 行の上端より下まで続く縦の線は、行の前に高さを加えても避けられないため、左右に避ける
  const uprights = placing.wires
    .filter((other) => other !== wire)
    .flatMap(segmentsOf)
    .filter((rect) => rect.w === 0 && rect.y + rect.h > start);
  /** 高さ `h` のラベルに当たる縦の線を避けた、ラベルと空いた範囲 */
  const fitAt = (h: number) => {
    const own = {
      from: line - BLOCK_LABEL.beside - h,
      to: line - BLOCK_LABEL.beside,
    };
    const slots = slotsOf({
      run: area,
      crossings: uprights
        .filter((rect) => meets({ a: downOf(rect), b: own }))
        .map(({ x }) => x),
    });
    const room = longest(slots);
    const natural = sizeLabel({ text, measure: placing.measure });
    const limit = Math.max(MIN_WIDTH, Math.min(BLOCK_LABEL.maxWidth, room));
    return {
      slots,
      label:
        natural.w <= room
          ? natural
          : sizeLabel({ text, measure: placing.measure, limit }),
    };
  };
  const single = fitAt(BLOCK_LABEL.line);
  const { slots, label } =
    single.label.h > BLOCK_LABEL.line ? fitAt(single.label.h) : single;
  const center = (area.from + area.to) / 2;
  const x = centerIn({ spans: slots, size: label.w, center }) ?? center;
  const { bottom, growth } = liftAbove({
    across: { from: x - label.w / 2, to: x + label.w / 2 },
    h: label.h,
    bottom: line - BLOCK_LABEL.beside,
    row: { ceiling, margin: row === 0 ? EDGE : 0, start },
    obstacles,
  });
  return { label, x, y: bottom - label.h / 2, growth };
};

/** 縦の線が行の間を通る帯と、その下の行 */
type Band = Span & { row: number };

/** 帯の中の、左端が決まったラベルの置き場所と、不足する高さ（高さを加えても避けられない場合は無限大） */
const placeInBand = ({
  band,
  left,
  label,
  obstacles,
}: {
  band: Band;
  left: number;
  label: SizedLabel;
  obstacles: Obstacle[];
}): { y: number; growth: number } => {
  const span = {
    from: band.from + BLOCK_LABEL.clear,
    to: band.to - BLOCK_LABEL.clear,
  };
  const near = obstacles.filter((rect) =>
    meets({ a: acrossOf(rect), b: { from: left, to: left + label.w } }),
  );
  const free = freeSpans({ span, cuts: near.map(downOf) });
  const center = (band.from + band.to) / 2;
  const y = centerIn({ spans: free, size: label.h, center });
  if (y !== undefined) return { y, growth: 0 };
  // 縦の線と枠線は行の間と一緒に伸びるため、帯を塞ぐ場合は高さを加えても避けられない
  const uprights = near.filter((rect) => isUpright(rect));
  const blocked =
    longest(freeSpans({ span, cuts: uprights.map(downOf) })) === 0;
  return {
    y: center,
    growth: blocked
      ? Number.POSITIVE_INFINITY
      : Math.ceil(label.h - longest(free)),
  };
};

/** 縦の線のラベルの、右にある線・ボタン・枠線に届かない幅の上限（狭い順。1 文字も収まらない幅は除く） */
const limitsBeside = ({
  band,
  left,
  obstacles,
}: {
  band: Band;
  left: number;
  obstacles: Obstacle[];
}): number[] =>
  [
    BLOCK_LABEL.maxWidth,
    ...obstacles
      .filter(
        (rect) =>
          rect.x > left && rect.h > 2 && meets({ a: downOf(rect), b: band }),
      )
      .map((rect) => rect.x - BLOCK_LABEL.clear - left),
  ]
    .filter((limit) => limit >= MIN_WIDTH && limit <= BLOCK_LABEL.maxWidth)
    .sort((...[a, b]) => a - b);

/** 縦の線のラベルを、下の行のすぐ上の行の間で、線の右に配置する */
const placeBeside = ({
  placing,
  wire,
  text,
}: {
  placing: Placing;
  wire: BlockDrawnWire;
  text: string;
}): Placement => {
  const { rows } = gridOf({ placing, wire });
  const row = Math.max(wire.from.row, wire.to.row);
  const band = {
    from: itemAt({ items: rows, index: row - 1 }).end,
    to: itemAt({ items: rows, index: row }).start,
    row,
  };
  const left =
    Math.max(
      ...segmentsOf(wire)
        .filter((rect) => rect.y <= band.to && rect.y + rect.h >= band.from)
        .map(({ x, w }) => x + w),
    ) + BLOCK_LABEL.beside;
  const obstacles = obstaclesOf({ placing, wire });
  const { measure } = placing;
  /** 左端が決まったラベルの、折り返さない場合と、幅の上限で折り返した場合の置き場所 */
  const candidatesAt = (from: number) =>
    [
      sizeLabel({ text, measure }),
      ...limitsBeside({ band, left: from, obstacles }).map((limit) =>
        sizeLabel({ text, measure, limit }),
      ),
    ].map((label) => ({
      label,
      x: from + label.w / 2,
      ...placeInBand({ band, left: from, label, obstacles }),
    }));
  // 隣の縦の線との間に 1 文字も入らない場合は、その線の右に配置する
  const lefts = [
    left,
    ...obstacles
      .filter((rect) => rect.x + rect.w > left && rect.h > 2)
      .map((rect) => rect.x + rect.w + BLOCK_LABEL.beside)
      .sort((...[a, b]) => a - b),
  ];
  for (const from of lefts) {
    const [natural, ...wrapped] = candidatesAt(from);
    const found =
      natural?.growth === 0
        ? natural
        : wrapped.find(({ growth }) => Number.isFinite(growth));
    if (found) return found;
  }
  const label = sizeLabel({ text, measure, limit: BLOCK_LABEL.maxWidth });
  return {
    label,
    x: left + label.w / 2,
    y: (band.from + band.to) / 2,
    growth: 0,
  };
};

/** 配置したブロックに合わせて線のラベルを折り返して配置し、行の間に収まらないラベルのために行の前に加える高さを求める */
export const placeBlockLabels = ({
  wires,
  grids,
  avoid,
  measure,
}: {
  /** 描く線（折れる点は、図の左上を原点とする） */
  wires: BlockDrawnWire[];
  /** 描く格子のキーごとの、ブロックの場所と、列と行の端 */
  grids: ReadonlyMap<string | undefined, BlockGridTracks>;
  /** ラベルを重ねない矩形（ブロック・入れ子の見出しと枠線・閉じた入れ子のボタン・パンくず） */
  avoid: Rect[];
  /** 左右の余白を除いた 1 行の幅を測る関数 */
  measure: MeasureText;
}): {
  /** `wires` と同じ順のラベル（ラベルの無い線は `undefined`） */
  labels: Array<BlockLabelPlace | undefined>;
  /** 全て 0 なら、`labels` のために加える高さは無い */
  rowGrowth: BlockRowGrowth;
} => {
  const placing: Placing = { wires, grids, avoid, measure, placed: [] };
  const labels = wires.map((): BlockLabelPlace | undefined => undefined);
  const rowGrowth = new Map(
    [...grids].map(([key, { rows }]) => [key, rows.map(() => 0)] as const),
  );
  const put = (index: number): void => {
    const wire = itemAt({ items: wires, index });
    if (wire.label === undefined) return;
    const sides = sidesOf(wire);
    const { label, x, y, growth } = sides
      ? placeAcross({ placing, wire, sides, text: wire.label })
      : placeBeside({ placing, wire, text: wire.label });
    const { from, to } = wire;
    const row = (sides ? Math.min : Math.max)(from.row, to.row);
    const growths = rowGrowth.get(wire.grid);
    if (growths) growths[row] = Math.max(growths[row] ?? 0, Math.ceil(growth));
    placing.placed.push({
      x: x - label.w / 2,
      y: y - label.h / 2,
      w: label.w,
      h: label.h,
    });
    labels[index] = { text: label.text, x, y };
  };
  // 上下の位置を選べる縦の線のラベルは、横の線のラベルの後に配置する
  const order = [...wires.keys()];
  for (const index of order)
    if (sidesOf(itemAt({ items: wires, index }))) put(index);
  for (const index of order)
    if (!sidesOf(itemAt({ items: wires, index }))) put(index);
  return { labels, rowGrowth };
};

/** 配置したラベルの矩形（左右の余白を含む） */
export const labelRect = ({
  label: { text, x, y },
  measure,
}: {
  label: BlockLabelPlace;
  /** 左右の余白を除いた 1 行の幅を測る関数 */
  measure: MeasureText;
}): Rect => {
  const { w, h } = sizeLabel({ text, measure });
  return { x: x - w / 2, y: y - h / 2, w, h };
};

/** 入れ子のブロックとその中のブロックをつなぐ線のラベルを、線の中央から上下に動かして、`avoid` とほかのラベルに重ならない最も近い位置に配置する */
export const placeInnerLabels = ({
  labels,
  avoid,
  measure,
}: {
  /** 折り返す前のラベルの文字と、線の中央の座標（戻り値の文字は、`BLOCK_LABEL.maxWidth` で折り返した位置に改行を持つ） */
  labels: BlockLabelPlace[];
  /** ラベルを重ねない矩形（`placeBlockLabels` の `avoid` と、`placeBlockLabels` が配置したラベル） */
  avoid: Rect[];
  /** 左右の余白を除いた 1 行の幅を測る関数 */
  measure: MeasureText;
}): BlockLabelPlace[] => {
  const taken = [...avoid];
  return labels.map(({ text, x, y }) => {
    const limit = BLOCK_LABEL.maxWidth;
    const label = { text: sizeLabel({ text, measure, limit }).text, x, y };
    const rect = labelRect({ label, measure });
    const top =
      nearestClear({
        rect,
        axis: "y",
        avoid: taken,
        allows: (at) => at >= 0,
      }) ?? rect.y;
    taken.push({ ...rect, y: top });
    return { ...label, y: top + rect.h / 2 };
  });
};
