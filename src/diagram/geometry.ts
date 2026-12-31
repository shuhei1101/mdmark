import type { MdmarkDiagramWire } from "./definition.ts";

/** line jump の弧の半径（px） */
export const JUMP_RADIUS = 6;

/** 図の端の余白（px）。最も外側のノード・グループ・ラベルの端から、図の端までの長さ */
export const DIAGRAM_MARGIN = 24;

/** 同じ向きで重なる線をずらす幅（px） */
export const OVERLAP_OFFSET = 4;

/** 拡大・縮小と移動の量: 1 回の倍率・全体が収まる倍率に対する下限と上限の比・1 回の移動量（px） */
export const ZOOM = { step: 1.25, minRatio: 0.25, maxRatio: 5, pan: 80 };

/** リサイズハンドルの量: キー 1 回で変える高さと、表示する枠の高さの下限（px） */
export const RESIZE = { step: 32, min: 120, dragThreshold: 4 };

/** 折れ線の点 */
type Point = [number, number];

/** 点をつないだ svg のパス（飛び越えもずらしもしない） */
export const polylinePath = (points: Point[]): string => {
  return points
    .map(
      (...[[x, y], index]) =>
        `${index === 0 ? "M" : "L"}${String(x)},${String(y)}`,
    )
    .join(" ");
};

/** 折れ線の 1 区間 */
type Segment = {
  /** 横の区間か（点が同じ y で並ぶ） */
  horizontal: boolean;
  /** 区間が通る y（横）か x（縦） */
  fixed: number;
  /** 区間の小さい側の端（横なら x、縦なら y） */
  low: number;
  /** 区間の大きい側の端 */
  high: number;
  /** 進む向き（1 か -1。長さ 0 は 0） */
  direction: number;
};

/** 図の全体が表示する枠に収まる倍率。100% を超えない */
export const fitScale = ({
  content,
  box,
}: {
  content: { width: number; height: number };
  box: { width: number; height: number };
}): number => {
  return Math.min(1, box.width / content.width, box.height / content.height);
};

/** 点 `from` から `to` への区間を読み込む */
const segmentOf = ({ from, to }: { from: Point; to: Point }): Segment => {
  const horizontal = from[1] === to[1];
  const start = horizontal ? from[0] : from[1];
  const end = horizontal ? to[0] : to[1];
  return {
    horizontal,
    fixed: horizontal ? from[1] : from[0],
    low: Math.min(start, end),
    high: Math.max(start, end),
    direction: Math.sign(end - start),
  };
};

/** 2 つの区間が同じ向きで、同じ線の上で重なるか */
const overlaps = ({ a, b }: { a: Segment; b: Segment }): boolean => {
  return (
    a.horizontal === b.horizontal &&
    a.direction === b.direction &&
    a.fixed === b.fixed &&
    Math.min(a.high, b.high) > Math.max(a.low, b.low)
  );
};

/** 先に配置した線と同じ向きで重なる区間を、重なる数 × `OVERLAP_OFFSET` だけ線に直角にずらした点を返却する */
const offsetOverlaps = (wires: MdmarkDiagramWire[]): Map<string, Point[]> => {
  const placed: Segment[] = [];
  const result = new Map<string, Point[]>();
  for (const wire of wires) {
    const points = wire.points.map((point): Point => [point[0], point[1]]);
    for (let index = 0; index < points.length - 1; index++) {
      const from = points[index];
      const to = points[index + 1];
      if (!from || !to) {
        continue;
      }
      let segment = segmentOf({ from, to });
      const count = placed.filter((other) =>
        overlaps({ a: segment, b: other }),
      ).length;
      if (count > 0) {
        // 横の区間は y を、縦の区間は x をずらす。区間の両端の点が動くので、つながる区間は伸び縮みする
        const axis = segment.horizontal ? 1 : 0;
        from[axis] += count * OVERLAP_OFFSET;
        to[axis] += count * OVERLAP_OFFSET;
        segment = segmentOf({ from, to });
      }
      placed.push(segment);
    }
    result.set(wire.id, points);
  }
  return result;
};

/** 点の並びの隣り合う 2 点ごとの区間 */
const segmentsOf = (points: Point[]): Array<{ from: Point; to: Point }> => {
  const pairs: Array<{ from: Point; to: Point }> = [];
  for (let index = 0; index < points.length - 1; index++) {
    const from = points[index];
    const to = points[index + 1];
    if (from && to) {
      pairs.push({ from, to });
    }
  }
  return pairs;
};

/** 横の区間が縦の区間と交わるか。端の点どうしが接するものは交差にしない */
const crossesVertical = ({
  segment,
  vertical,
}: {
  segment: Segment;
  vertical: Segment;
}): boolean => {
  const x = vertical.fixed;
  return (
    x > segment.low + JUMP_RADIUS &&
    x < segment.high - JUMP_RADIUS &&
    segment.fixed > vertical.low &&
    segment.fixed < vertical.high
  );
};

/** 横の区間 `segment` が、ほかの線の縦の区間と交わる x を集める。端の点どうしが接するものは交差にしない */
const crossings = ({
  segment,
  owner,
  all,
}: {
  segment: Segment;
  owner: string;
  all: Map<string, Point[]>;
}): number[] => {
  const xs: number[] = [];
  for (const [id, points] of all) {
    if (id === owner) {
      continue;
    }
    for (const { from, to } of segmentsOf(points)) {
      const vertical = segmentOf({ from, to });
      if (!vertical.horizontal && crossesVertical({ segment, vertical })) {
        xs.push(vertical.fixed);
      }
    }
  }
  return xs;
};

/** 線の 1 つの区間の svg のパスを返却する。横の区間はほかの線の縦の区間と交わる点に半円の弧を入れる */
const segmentPath = ({
  pair,
  owner,
  all,
}: {
  pair: { from: Point; to: Point };
  owner: string;
  all: Map<string, Point[]>;
}): string => {
  const { from, to } = pair;
  const segment = segmentOf({ from, to });
  let path = "";
  if (segment.horizontal && segment.direction !== 0) {
    const direction = segment.direction;
    // 進む向きの順に飛び越える。右へも左へも上へふくらませる
    const xs = crossings({ segment, owner, all }).sort(
      (...[a, b]) => (a - b) * direction,
    );
    const sweep = direction > 0 ? 1 : 0;
    for (const x of xs) {
      path += ` L${String(x - JUMP_RADIUS * direction)},${String(from[1])} A${String(JUMP_RADIUS)},${String(JUMP_RADIUS)} 0 0 ${String(sweep)} ${String(x + JUMP_RADIUS * direction)},${String(from[1])}`;
    }
  }
  return `${path} L${String(to[0])},${String(to[1])}`;
};

/** 全ての線の横の区間が、ほかの線の縦の区間と交わる点に半円の弧を入れた svg のパスを、線の `id` から参照できる構造で返却する。同じ向きで重なる区間はずらす */
export const jumpPaths = (wires: MdmarkDiagramWire[]): Map<string, string> => {
  const shifted = offsetOverlaps(wires);
  const paths = new Map<string, string>();
  for (const [id, points] of shifted) {
    const first = points[0];
    if (!first) {
      continue;
    }
    let path = `M${String(first[0])},${String(first[1])}`;
    for (const pair of segmentsOf(points)) {
      path += segmentPath({ pair, owner: id, all: shifted });
    }
    paths.set(id, path);
  }
  return paths;
};

/** 軸の目盛りの刻みの候補（1・2・5・10 に 10 のべき乗を掛けた値の元） */
const STEP_BASES = [1, 2, 5, 10];

/** 目盛りの本数の目安（範囲をこの数で割った値より大きい最小のきりのよい刻みを選ぶ） */
const TICK_TARGET = 5;

/** 刻みの誤差で桁が崩れないよう、有効数字 12 桁に丸める */
const tidy = (value: number): number => {
  return Number(value.toPrecision(12));
};

/** 縦の軸の刻みを切る: データの最小と最大を含む範囲を、1・2・5×10 のべき乗の刻みで切る。最小が 0 以上なら下端を 0 にする */
export const niceTicks = (
  values: number[],
): {
  min: number;
  max: number;
  step: number;
} => {
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const lower = lowest >= 0 ? 0 : lowest;
  const rough = (highest - lower || Math.abs(highest) || 1) / TICK_TARGET;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step =
    STEP_BASES.map((base) => base * magnitude).find(
      (value) => value >= rough,
    ) ?? 10 * magnitude;
  const min = tidy(Math.floor(lower / step) * step);
  const max = tidy(Math.ceil(highest / step) * step);
  // 全て同じ値のときも、幅を 1 刻み持たせる
  return { min, max: max > min ? max : tidy(min + step), step: tidy(step) };
};

/** 目盛りごとに、0 以上の値は 0 から上へ、負の値は 0 から下へ、系列の順に積み上げた下端と上端を返却する */
export const stackSeries = (
  series: number[][],
): Array<Array<{ from: number; to: number }>> => {
  const positive: number[] = [];
  const negative: number[] = [];
  return series.map((points) =>
    points.map((...[value, index]) => {
      const totals = value >= 0 ? positive : negative;
      const from = totals[index] ?? 0;
      const to = tidy(from + value);
      totals[index] = to;
      return { from, to };
    }),
  );
};

/** 高さを `RESIZE.min` 以上に収め、整数に丸める（上限は持たない） */
export const clampDiagramHeight = (height: number): number => {
  return Math.round(Math.max(RESIZE.min, height));
};
