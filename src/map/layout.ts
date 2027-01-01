import { DIAGRAM_MARGIN } from "../diagram/geometry.ts";
import { toSingleLineLabel } from "../shared/label-lines.logic.ts";
import { arrayOf, defined, isString } from "../shared/narrow.logic.ts";
import type { MapSide } from "./data.ts";
import type {
  Direction,
  FlowArrow,
  Flowchart,
  FlowEdge,
  FlowEnd,
  FlowNode,
} from "./flowchart.ts";
import {
  type MermaidShape,
  markRectsOf,
  type NodeContent,
  type NodeMarks,
  type OutlineSize,
  outlineSizeOf,
  placeNodeMarks,
} from "./node-outline.ts";
import {
  groupRoundTrips,
  labelRowsOf,
  labelRowsSizeOf,
  pairClosedWires,
  type RoundTrip,
  type RoundTripMember,
  type WireLookOf,
  wireDirectionOf,
} from "./round-trip.ts";

/** 描いた文書の CSS の `.mdmark-diagram-node` と同じ文字の大きさ（px）・行の高さの倍率・余白（px）。`padRight` は map のノードが右上の i と開閉の山形の分だけ右に空ける幅、`padPill` は種類の形状が `pill` のノードの左の余白、`border` はノードの枠線の幅。CSS を修正したときは合わせて修正する */
export const LABEL_METRICS = {
  kindSize: 11,
  nameSize: 13,
  subSize: 12,
  lineHeight: 1.4,
  padY: 6,
  padX: 10,
  padRight: 28,
  padPill: 16,
  border: 1.5,
};

// 入れ子の内側から配置し、段と重心の掃引で並べ、線は格子の A* で経路を決める
/** 配置の寸法（px）と経路の重み */
export const MAP_LAYOUT = {
  maxWidth: 220,
  maxWidthWide: 360,
  minWidth: 120,
  gapItem: 48,
  gapRank: 64,
  groupPad: 24,
  groupTitle: 36,
  margin: DIAGRAM_MARGIN,
  /** 線を引く通り道の、矩形からの離れ */
  clearance: 12,
  bendCost: 30,
  /** 祖先でないグループの枠を出入りする 1 回の重み。最短より出入りを増やさないために大きくする */
  borderCost: 100000,
  /** 線の端を、相手のノードに向いた辺でない辺から出入りさせる 1 回の重み。向いた辺へ回る曲がりとノード 1 つ分の回り込みより大きくする */
  sideCost: 1000,
  /** ドラッグで近づけられる間の下限 */
  minGap: 16,
  /** 先に引いた線が通った同じ向きの格子の区間 1 つの重み（曲がり 2 回分。別の通り道へ回るほうを選ばせる） */
  usedCost: 60,
  /** 先に引いた線と直角に交わる 1 回の重み（段の計算に閉路を持つ図のみ） */
  crossCost: 120,
  /** 同じ区間を通る線を並べるときの線の間と、同じ辺に並べる線の端の間 */
  wireGap: 16,
  /** 閉じたグループの数の行の高さ（補足の文字 12px × 行の高さ 1.4 の切り上げ） */
  closedCount: 17,
  /** 閉じたグループの二重の枠線の上下の幅の和（CSS の `.map-closed-group` の `border: 3px double`） */
  closedBorder: 6,
  /** 画像を持つノードの、名前の上に描く画像の高さ */
  imageHeight: 28,
  /** 画像と名前の行の間 */
  imageGap: 4,
  /** グループのタイトルの 1 行の高さ（CSS の `.map-group-title` の `line-height`）と、行の外の上下の余白の和 */
  groupTitleLine: 18,
  groupTitlePad: 12,
  /** グループのタイトルの文字の大きさ */
  groupTitleSize: 12,
  /** グループの幅のうち、タイトルの文字の外の幅（左右の枠線 2・左の余白 6・開閉のボタン 24・間 2・タイトルのボタンの余白 8） */
  groupTitleInset: 42,
  /** タイトルの右に残す、グループを動かす範囲の幅（CSS の `.map-group > .map-group-head` の `right`） */
  groupTitleDragInset: 30,
  /** 1 行の線のラベルの高さと、2 行目からの 1 行の高さ（文字 11px × 行の高さ 1.5） */
  wireLabel: 20,
  wireLabelLine: 16.5,
  /** 左右に並べる図の段の間を広げるときの、線のラベルの幅の上限（全角 20 文字のラベルが収まる幅） */
  wireLabelMax: 260,
};

/** 見せ方（中へ入る・閉じる） */
export type MapView = { entered?: string | undefined; collapsed: string[] };

/** 補足の layout・動かした位置・測った大きさを合わせた 1 つの ID の制約 */
export type MapOverride = {
  align?: string | undefined;
  order?: number | undefined;
  pos?: { x: number; y: number } | undefined;
  width?: number | undefined;
  /** 段の中で寄せる側 */
  justify?: "start" | "center" | "end" | undefined;
  /** 線の端をつなぐ辺（補足の ends と、つなぎ替えた辺） */
  ends?: { from?: MapSide; to?: MapSide } | undefined;
  /** 線の経由点（両端の共通の祖先の中身の左上からの座標） */
  via?: Array<{ x: number; y: number }> | undefined;
  size?: { w: number; h: number } | undefined;
  /** 開いたグループの下限の大きさ（角で大きさを変えたグループ） */
  minSize?: { w: number; h: number } | undefined;
  /** ノードの上に空ける高さ（同じ状態への遷移の線とラベルの置き場所。線も通さない） */
  above?: number | undefined;
  /** ノードの左右に空ける幅（ER 図の関連の端と多重度の置き場所。線は通す） */
  aside?: number | undefined;
  /** 線の ID に指定すると、段を決める処理でその線を使わない（経路は引く） */
  rankless?: boolean | undefined;
  /** ノードの ID に指定すると、そのノードの線の端を左右の辺だけにつなぐ（ER 図のテーブル） */
  sides?: "horizontal" | undefined;
  /** ノードの左の余白（種類の形状が pill のノードは LABEL_METRICS.padPill。無ければ LABEL_METRICS.padX） */
  padLeft?: number | undefined;
  /** 描くときにグループのタイトルの後ろへ付ける文字（C4 図の境界の種類） */
  titleSuffix?: string | undefined;
  /** グループのタイトルの行に置く、アイコンと説明のマーカーの幅の和 */
  titleAside?: number | undefined;
  /** 描いて測った、グループのタイトルの行の数 */
  titleLines?: number | undefined;
};

/** 構成図（`flowchart`）のみが指定する、形状と往復の線の決まり。省いた図は、ノードを四角で配置し、往復の線をまとめない */
export type FlowchartRules = {
  /** 描いて測った、ノードの ID ごとの文字の範囲（測っていないノードは見積もる） */
  contents: Record<string, NodeContent>;
  /** ノードの ID ごとの、説明のマーカーと変更のバッジ */
  marks: Record<string, NodeMarks>;
  lookOf: WireLookOf;
  /** 補足の `ends` か `via` を指定した線の ID */
  apart: ReadonlySet<string>;
};

/** 辺ごとの、線が辺から出ていく向き（routeEdges の向きの番号） */
const SIDE_DIRECTION: Record<MapSide, number> = {
  right: 0,
  bottom: 1,
  left: 2,
  top: 3,
};

export type Rect = { x: number; y: number; w: number; h: number };

/** 矩形が、`avoid` の矩形のどれにも重ならないか（辺が接する矩形は重ならない） */
export const isClearOf = ({
  rect,
  avoid,
}: {
  rect: Rect;
  avoid: Rect[];
}): boolean =>
  avoid.every(
    (other) =>
      rect.x + rect.w <= other.x ||
      other.x + other.w <= rect.x ||
      rect.y + rect.h <= other.y ||
      other.y + other.h <= rect.y,
  );

/** 今の位置に最も近い、`avoid` の矩形のどれにも重ならない矩形の位置（`axis` の座標）。`allows` を満たす位置に無ければ undefined */
export const nearestClear = ({
  rect,
  axis,
  avoid,
  allows,
}: {
  /** 動かす前の矩形 */
  rect: Rect;
  axis: "x" | "y";
  avoid: Rect[];
  allows: (at: number) => boolean;
}): number | undefined => {
  const start = rect[axis];
  const size = axis === "x" ? "w" : "h";
  const [cross, depth] =
    axis === "x" ? (["y", "h"] as const) : (["x", "w"] as const);
  // 動かす向きと直交する向きで離れた矩形には、どこへ動かしても重ならない
  const near = avoid.filter(
    (other) =>
      rect[cross] < other[cross] + other[depth] &&
      other[cross] < rect[cross] + rect[depth],
  );
  return [
    start,
    ...near.flatMap((other) => [
      other[axis] - rect[size],
      other[axis] + other[size],
    ]),
  ]
    .filter(allows)
    .sort((...[a, b]) => Math.abs(a - start) - Math.abs(b - start))
    .find((at) => isClearOf({ rect: { ...rect, [axis]: at }, avoid: near }));
};

type ViewLeaf = {
  kind: "leaf";
  id: string;
  label: string;
  faded: boolean;
  collapsed: boolean;
  w: number;
  h: number;
  lines: string[];
  /** h のうち、ノードの上に空ける高さ */
  above: number;
  /** w のうち、ノードの左右それぞれに空ける幅 */
  aside: number;
  /** 輪郭で描く形状。w・h は、線をつなぐ高さと輪郭の外側のマーカーを中央に対して対称に含む */
  outline?: LeafOutline;
};
/** 葉の中の、輪郭で描くノードの矩形（左上からの位置と大きさ）と描き方 */
type LeafOutline = NonNullable<PlacedNode["outline"]> & { rect: Rect };
type ViewBox = {
  kind: "box";
  id: string;
  title: string;
  direction: Direction;
  children: ViewItem[];
  w: number;
  h: number;
  /** タイトルの行の高さ（大きさを決めるまで 0） */
  titleHeight: number;
};
type ViewItem = ViewLeaf | ViewBox;

/** まとめた線の元の線 */
export type MergedWire = {
  from: string;
  to: string;
  label: string | undefined;
  /** 元の線の端のノードの名前（閉じたグループの中のノードは描かないため、名前を持たせる） */
  fromLabel: string;
  toLabel: string;
};

/** 配置したノード。ancestors は内側から */
export type PlacedNode = Rect & {
  id: string;
  lines: string[];
  faded: boolean;
  ancestors: string[];
  /** Mermaid の名前（グループを外に薄く残したノードはグループのタイトル） */
  label?: string;
  /** Mermaid のクラス（設定の map.kinds を引く） */
  classes?: string[];
  /** `@{ icon: … }` に記載したアイコンの名前 */
  icon?: string;
  /** `@{ img: … }` に記載した画像の URL */
  img?: string;
  /** 輪郭で描く形状と、線をつなぐ高さと、大きさの計算に使用したマーカーとバッジと、名前を折り返す幅（`FlowchartRules` を指定した図のみ） */
  outline?: {
    shape: MermaidShape;
    marks: NodeMarks;
    nameWidth: number;
  } & Pick<OutlineSize, "wireAt">;
};

/** 配置したノードに読み取ったノードから写す、クラス・アイコン・画像 */
const placedNodeExtras = (
  source: FlowNode | undefined,
): Pick<PlacedNode, "classes" | "icon" | "img"> => {
  if (source === undefined) return { classes: [] };
  const { icon, img } = source;
  return {
    classes: source.classes,
    ...(icon === undefined ? {} : { icon }),
    ...(img === undefined ? {} : { img }),
  };
};

/** 配置したグループ。閉じたグループは collapsed が true の 1 つのノードの大きさ */
export type PlacedGroup = Rect & {
  id: string;
  title: string;
  ancestors: string[];
  collapsed: boolean;
  faded: boolean;
  /** タイトルの行の高さ */
  titleHeight: number;
  /** 閉じたグループの中（入れ子のグループの中を含む）のノードの数。開いたグループは持たない */
  count?: number;
};
/** 配置した線 */
export type PlacedWire = {
  id: string;
  from: string;
  to: string;
  label: string | undefined;
  merged: MergedWire[] | undefined;
  /** 1 本にまとめた往復の線。閉じたグループへの線は `merged` のみを持つ */
  roundTrip?: RoundTrip | undefined;
  points: Array<[number, number]>;
  /** 形状の輪郭につなぐときに、始点の側で除いた区間の数。描いた区間の番号に加えると、除く前の線の区間の番号になる（省くと 0） */
  firstSegment?: number;
  /** Mermaid の矢印（設定の map.lines を引く） */
  arrow?: FlowArrow;
  /** 両向きの矢印か */
  both?: boolean;
  /** 線の端に付ける丸・×（`--o`・`x--x` など） */
  ends?: { from?: FlowEnd; to?: FlowEnd };
};

/** layoutMap の戻り値 */
export type MapLayout = {
  width: number;
  height: number;
  nodes: PlacedNode[];
  groups: PlacedGroup[];
  wires: PlacedWire[];
};

type ViewWire = {
  id: string;
  from: string;
  to: string;
  label: string | undefined;
  merged: MergedWire[] | undefined;
  /** 1 本にまとめた往復の線の元の線（閉じたグループへまとめた線は持たない） */
  members?: RoundTripMember[];
  /** 両方の向きの線をまとめたか */
  paired?: true;
};
type InnerLeaf = PlacedNode & { collapsed: boolean; title: string };

const isWide = (char: string): boolean => {
  const code = char.codePointAt(0) ?? 0;
  return !(code <= 0x7e || (code >= 0xff61 && code <= 0xff9f));
};

/** 1 行の幅（px）を返す関数 */
export type MeasureText = (text: string) => number;

/** 全角を名前の文字の大きさ、半角を 0.6 倍の幅とみなした 1 行の幅（描くフォントを測れない呼び出しが使用する） */
export const estimateTextWidth: MeasureText = (text) =>
  Array.from(text).reduce(
    (...[sum, char]) => sum + (isWide(char) ? 1 : 0.6) * LABEL_METRICS.nameSize,
    0,
  );

/** 段落ごとに先頭から文字を足した行の幅を測り、幅を超える文字の手前で行に分ける（行の先頭の 1 文字は幅を超えても入れる） */
export const splitLines = ({
  text,
  width,
  measure,
}: {
  text: string;
  width: number;
  measure: MeasureText;
}): string[] => {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const char of paragraph) {
      if (line !== "" && measure(line + char) > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
    lines.push(line);
  }
  return lines;
};

/** 改行で分けた行のうち最も広い行の幅 */
export const textWidth = ({
  text,
  measure,
}: {
  text: string;
  measure: MeasureText;
}): number => Math.max(...text.split("\n").map((line) => measure(line)));

/** 文字を `width` で折り返した行の数。改行を持たない文字は、描いて測った行の数があればその数、無ければ見積もりの数 */
export const wrappedLineCount = ({
  text,
  width,
  measure,
  drawn,
}: {
  text: string;
  width: number;
  measure: MeasureText;
  /** 描いて測った行の数（測っていない文字は `undefined`） */
  drawn?: number | undefined;
}): number =>
  drawn === undefined || text.includes("\n")
    ? splitLines({ text, width, measure }).length
    : drawn;

/** 描く前に見積もる、グループのタイトルの行の数。グループを動かす範囲を右に残した幅で折り返す */
const estimatedTitleLines = ({
  title,
  width,
  measure,
}: {
  title: string;
  /** タイトルの文字に使用できる幅 */
  width: number;
  measure: MeasureText;
}): number => {
  const { groupTitleDragInset, groupTitleSize } = MAP_LAYOUT;
  return splitLines({
    text: title,
    width: Math.max(width - groupTitleDragInset, groupTitleSize),
    measure: (text) =>
      (measure(text) * groupTitleSize) / LABEL_METRICS.nameSize,
  }).length;
};

/** グループのタイトルの行の高さ。`lines` は描いて測った行の数（測る前は、グループの幅から見積もる） */
export const groupTitleHeight = ({
  title,
  width,
  aside,
  lines,
  measure,
}: {
  title: string;
  width: number;
  /** アイコンと説明のマーカーの幅 */
  aside: number;
  lines: number | undefined;
  measure: MeasureText;
}): number => {
  const { groupTitle, groupTitleInset, groupTitleLine, groupTitlePad } =
    MAP_LAYOUT;
  const count =
    lines ??
    estimatedTitleLines({
      title,
      width: width - groupTitleInset - aside,
      measure,
    });
  return count === 1
    ? groupTitle
    : Math.max(groupTitle, groupTitlePad + groupTitleLine * count);
};

/** 線の横に配置するラベルと線の間（px） */
export const LABEL_BESIDE_GAP = 6;

/** 線のラベルの文字の大きさと、左右の余白と枠線の幅の和 */
export const WIRE_LABEL = { size: 12, inset: 14 } as const;

/** 線のラベルの、最も広い行の幅の見積もり（px）。段の間に使用しても要素の座標が整数のままになるよう、切り上げる */
export const wireLabelWidth = (text: string): number =>
  Math.ceil(
    (textWidth({ text, measure: estimateTextWidth }) * WIRE_LABEL.size) /
      LABEL_METRICS.nameSize,
  ) + WIRE_LABEL.inset;

/** 線のラベルの札の高さ（ラベルは改行の文字の位置のみで改行する） */
export const wireLabelHeight = (text: string): number =>
  MAP_LAYOUT.wireLabel +
  (text.split("\n").length - 1) * MAP_LAYOUT.wireLabelLine;

/** 線のラベルの文字（11px）の 1 行の幅。名前の文字の幅を、文字の大きさの比で縮める */
const wireTextMeasure =
  (measure: MeasureText): MeasureText =>
  (text) =>
    (measure(text) * LABEL_METRICS.kindSize) / LABEL_METRICS.nameSize;

/** まとめた往復の線のラベルの行（向きは、ノードを配置した後に決める） */
const roundTripLabelOf = ({
  members,
  measureText,
  directionOf = () => "right",
}: {
  members: RoundTripMember[];
  measureText: MeasureText;
  directionOf?: Parameters<typeof labelRowsOf>[0]["directionOf"];
}): Pick<RoundTrip, "labelRows" | "truncated"> =>
  labelRowsOf({
    members,
    directionOf,
    measure: wireTextMeasure(measureText),
    maxWidth: MAP_LAYOUT.wireLabelMax,
  });

/** まとめた往復の線のラベルの札の大きさの見積もり。行は、描くフォントで測って幅の上限に収めてある */
export const roundTripLabelSize = (
  rows: RoundTrip["labelRows"],
): { w: number; h: number } => {
  const { w, h } = labelRowsSizeOf({
    rows,
    measure: wireTextMeasure(estimateTextWidth),
  });
  return { w: Math.min(w, MAP_LAYOUT.wireLabelMax), h };
};

/** 種類の行と名前の行の数から見積もるノードの高さ */
export const leafHeight = (lines: number): number => {
  const { nameSize, kindSize, lineHeight, padY } = LABEL_METRICS;
  return Math.ceil((kindSize + lines * nameSize) * lineHeight) + padY * 2 + 16;
};

const sizeLeaf = ({
  label,
  fit,
}: {
  label: string;
  fit: {
    maxWidth: number;
    width: number | undefined;
    size: { w: number; h: number } | undefined;
    padLeft: number | undefined;
    measureText: MeasureText;
  };
}): { w: number; h: number; lines: string[] } => {
  const { maxWidth, width, size, measureText } = fit;
  const { padX, padRight, border } = LABEL_METRICS;
  const inset = (fit.padLeft ?? padX) + padRight + border * 2;
  if (size)
    return {
      w: size.w,
      h: size.h,
      lines: splitLines({
        text: label,
        width: size.w - inset,
        measure: measureText,
      }),
    };
  const w =
    width ??
    Math.min(
      maxWidth,
      Math.max(
        MAP_LAYOUT.minWidth,
        Math.ceil(textWidth({ text: label, measure: measureText }) + inset),
      ),
    );
  const lines = splitLines({
    text: label,
    width: w - inset,
    measure: measureText,
  });
  return { w, h: leafHeight(lines.length), lines };
};

/** 描く木を作るときに繰り返し引く値 */
type ViewContext = {
  chart: Flowchart;
  overrides: Record<string, MapOverride>;
  maxWidth: number;
  measureText: MeasureText;
  /** 閉じたグループ */
  collapsed: Set<string>;
  flowchart: FlowchartRules | undefined;
};

/** 要素の祖先のグループ（内側から）を返す関数 */
const chainOf = (chart: Flowchart): ((id: string) => string[]) => {
  const boxParent = new Map(chart.groups.map((box) => [box.id, box.parent]));
  const parentOf = (id: string): string | undefined =>
    chart.nodes.find((node) => node.id === id)?.parent ?? boxParent.get(id);
  return (id) => {
    const result: string[] = [];
    for (
      let current = parentOf(id);
      current !== undefined;
      current = boxParent.get(current)
    ) {
      result.push(current);
    }
    return result;
  };
};

/** 線の端を読み替えた、表示する葉と、薄く残すか */
type Visible = { id: string; faded: boolean };

/** 線の端を、表示する葉に読み替える関数 */
const visibleOfView = ({
  chart,
  view,
}: {
  chart: Flowchart;
  view: { enter: string | undefined; collapsed: Set<string> };
}): ((nodeId: string) => Visible) => {
  const { enter, collapsed } = view;
  const chain = chainOf(chart);
  const inEntered = (id: string): boolean =>
    enter === undefined || chain(id).includes(enter) || id === enter;
  return (nodeId) => {
    const ancestors = chain(nodeId).reverse();
    if (!inEntered(nodeId)) {
      // 入った箱の外は、入った箱を含まない最も外側の要素に畳んで薄く残す
      const enterChain = chain(defined(enter));
      const outer = ancestors.find(
        (box) => box !== enter && !enterChain.includes(box),
      );
      return { id: outer ?? nodeId, faded: true };
    }
    const closed = ancestors.find((box) => collapsed.has(box));
    return { id: closed ?? nodeId, faded: false };
  };
};

/** 線を描く線に足す。閉じたグループへの線は、同じ両端の線を 1 本にまとめる。グループの ID へ直接記載した線とは、別の線にする */
const addViewWire = ({
  merged,
  wire,
  edgeIds,
}: {
  merged: Map<string, ViewWire>;
  /** 図の全ての線の ID（まとめた線の ID を重ねない） */
  edgeIds: ReadonlySet<string>;
  wire: {
    edge: Flowchart["edges"][number];
    from: Visible;
    to: Visible;
    original: MergedWire;
  };
}): void => {
  const { edge, from, to, original } = wire;
  const toClosed = from.id !== edge.from || to.id !== edge.to;
  const key = toClosed
    ? closedWireId({ id: `${from.id}->${to.id}`, edgeIds })
    : edge.id;
  const found = merged.get(key);
  if (found) {
    found.merged?.push(original);
    found.label = undefined;
    return;
  }
  merged.set(key, {
    id: toClosed ? key : edge.id,
    from: from.id,
    to: to.id,
    label: toClosed ? undefined : edge.label,
    merged: toClosed ? [original] : undefined,
  });
};

/** 閉じたグループへまとめた線の ID。直接記載した線の ID と重なる場合は、番号を付ける */
const closedWireId = ({
  id,
  edgeIds,
}: {
  id: string;
  edgeIds: ReadonlySet<string>;
}): string => {
  let unique = id;
  for (let count = 2; edgeIds.has(unique); count += 1)
    unique = `${id}#${String(count)}`;
  return unique;
};

/** 往復の線を 1 本にまとめる。閉じたグループへまとめた線は、向きごとの 2 本を 1 本にする */
const mergeRoundTrips = ({
  chart,
  wires,
  rules,
}: {
  chart: Flowchart;
  wires: ViewWire[];
  rules: FlowchartRules;
}): ViewWire[] => {
  const edgeById = new Map(chart.edges.map((edge) => [edge.id, edge]));
  const orderOf = new Map(
    chart.edges.map((...[{ from, to, label }, index]) => [
      JSON.stringify([from, to, label]),
      index,
    ]),
  );
  const isShown = new Set(wires.map((wire) => wire.id));
  const groups = groupRoundTrips({
    edges: chart.edges.filter((edge) => isShown.has(edge.id)),
    lookOf: rules.lookOf,
    apart: rules.apart,
  });
  const membersOf = new Map(
    groups.map((group) => [defined(group[0]).id, group]),
  );
  const pairOf = new Map(
    pairClosedWires(
      wires.flatMap((wire) => {
        const first = wire.merged?.[0];
        if (first === undefined) return [];
        const source = chart.edges.find(
          (edge) => edge.from === first.from && edge.to === first.to,
        );
        // 閉じている間は、元の線の ID への指定を適用しない
        const look =
          source === undefined
            ? undefined
            : rules.lookOf({ ...source, id: wire.id });
        return [{ id: wire.id, from: wire.from, to: wire.to, look }];
      }),
    ),
  );
  const wireById = new Map(wires.map((wire) => [wire.id, wire]));
  const absorbed = new Set([
    ...groups.flatMap((group) => group.slice(1).map((item) => item.id)),
    ...pairOf.values(),
  ]);
  const placeOf = ({ from, to, label }: MergedWire): number =>
    orderOf.get(JSON.stringify([from, to, label])) ?? edgeById.size;
  return wires
    .filter((wire) => !absorbed.has(wire.id))
    .map((wire): ViewWire => {
      const members = membersOf.get(wire.id);
      if (members !== undefined)
        return { ...wire, label: undefined, members, paired: true };
      const other = wireById.get(pairOf.get(wire.id) ?? "");
      if (other === undefined) return wire;
      return {
        ...wire,
        paired: true,
        merged: [...(wire.merged ?? []), ...(other.merged ?? [])].sort(
          (...[a, b]) => placeOf(a) - placeOf(b),
        ),
      };
    });
};

/** 描く線と、線の端にする葉 */
const mergeViewWires = ({
  chart,
  visibleOf,
}: {
  chart: Flowchart;
  visibleOf: (nodeId: string) => Visible;
}): { merged: Map<string, ViewWire>; used: Set<string> } => {
  const merged = new Map<string, ViewWire>();
  const used = new Set<string>();
  const edgeIds = new Set(chart.edges.map((edge) => edge.id));
  const labelOf = (id: string): string =>
    chart.nodes.find((node) => node.id === id)?.label ?? id;
  for (const edge of chart.edges) {
    const from = visibleOf(edge.from);
    const to = visibleOf(edge.to);
    if (from.id === to.id || (from.faded && to.faded)) {
      continue;
    }
    addViewWire({
      merged,
      edgeIds,
      wire: {
        edge,
        from,
        to,
        original: {
          from: edge.from,
          to: edge.to,
          label: edge.label,
          fromLabel: labelOf(edge.from),
          toLabel: labelOf(edge.to),
        },
      },
    });
    used.add(from.id);
    used.add(to.id);
  }
  return { merged, used };
};

/** 入った箱の外に薄く残す葉（線の端になるものだけ） */
const fadedIdsOf = ({
  chart,
  context,
}: {
  chart: Flowchart;
  context: { visibleOf: (nodeId: string) => Visible; used: Set<string> };
}): Set<string> => {
  const fadedIds = new Set<string>();
  for (const edge of chart.edges) {
    for (const end of [edge.from, edge.to]) {
      const visible = context.visibleOf(end);
      if (visible.faded && context.used.has(visible.id)) {
        fadedIds.add(visible.id);
      }
    }
  }
  return fadedIds;
};

/** 閉じたグループの高さ（タイトルの行の下に数の行が、二重の枠線の内側に収まる高さ以上） */
const closedGroupHeight = (estimated: number): number =>
  Math.max(
    estimated,
    MAP_LAYOUT.groupTitle +
      MAP_LAYOUT.closedCount +
      LABEL_METRICS.padY +
      MAP_LAYOUT.closedBorder,
  );

/** ノードの葉の上と左右に空ける幅（上書きに無ければ 0） */
const leafSpacing = (
  override: MapOverride | undefined,
): { above: number; aside: number } => ({
  above: override?.above ?? 0,
  aside: override?.aside ?? 0,
});

/** ノードの葉の高さ。画像を持つノードは、名前の上に画像の高さと間を加える（上書きの大きさを持つノードは加えない） */
const nodeLeafHeight = ({
  context,
  leaf,
}: {
  context: ViewContext;
  leaf: { id: string; h: number; sized: { w: number; h: number } | undefined };
}): number =>
  leaf.sized === undefined &&
  context.chart.nodes.some(
    (node) => node.id === leaf.id && node.img !== undefined,
  )
    ? leaf.h + MAP_LAYOUT.imageHeight + MAP_LAYOUT.imageGap
    : leaf.h;

/** 描く前に見積もる、名前の文字の範囲（名前の行の高さは CSS の `.mdmark-diagram-node` の `line-height` の 1.35） */
const estimatedContent = ({
  lines,
  hasImage,
  measureText,
}: {
  lines: string[];
  hasImage: boolean;
  measureText: MeasureText;
}): NodeContent => ({
  w: Math.max(...lines.map(measureText)),
  h:
    lines.length * LABEL_METRICS.nameSize * 1.35 +
    (hasImage ? MAP_LAYOUT.imageHeight + MAP_LAYOUT.imageGap : 0),
});

/** 構成図のノードを、形状の輪郭の大きさにした葉。四角は大きさを変えない */
const outlinedLeaf = ({
  context,
  leaf,
  direction,
}: {
  context: ViewContext;
  leaf: ViewLeaf;
  /** ノードを並べる向き */
  direction: Direction;
}): ViewLeaf => {
  const { chart, flowchart: rules, measureText } = context;
  const node = chart.nodes.find((item) => item.id === leaf.id);
  if (rules === undefined || node === undefined) return leaf;
  const { shape } = node;
  const marks = rules.marks[leaf.id] ?? { info: false, badge: false };
  const { padX, padRight, border } = LABEL_METRICS;
  const nameWidth =
    (context.overrides[leaf.id]?.width ?? context.maxWidth) -
    padX -
    padRight -
    border * 2;
  if (shape === "rect") {
    const { w, h } = leaf;
    const wireAt = h / 2;
    return {
      ...leaf,
      outline: { shape, marks, nameWidth, wireAt, rect: { x: 0, y: 0, w, h } },
    };
  }
  const size = outlineSizeOf({
    shape,
    content:
      rules.contents[leaf.id] ??
      estimatedContent({
        lines: leaf.lines,
        hasImage: node.img !== undefined,
        measureText,
      }),
    marks,
    direction,
    base: { w: leaf.w, h: leaf.h },
  });
  const { w, h, wireAt } = size;
  const { overhang } = placeNodeMarks({ node: { shape, w, h }, marks });
  // 線をつなぐ高さと左右の中央を葉の中央に合わせ、同じ段の並びのノードとまっすぐつなぐ
  const half = Math.max(wireAt + overhang.top, h - wireAt);
  return {
    ...leaf,
    w: w + overhang.right * 2,
    h: half * 2,
    outline: {
      shape,
      marks,
      nameWidth,
      wireAt,
      rect: { x: overhang.right, y: half - wireAt, w, h },
    },
  };
};

/** 描く木の葉（ノードか閉じたグループ） */
const makeLeaf = ({
  context,
  leaf,
}: {
  context: ViewContext;
  leaf: { id: string; label: string; faded: boolean; collapsedGroup?: boolean };
}): ViewLeaf => {
  const { id, label, faded, collapsedGroup = false } = leaf;
  const override = context.overrides[id];
  const size = sizeLeaf({
    label,
    fit: {
      maxWidth: context.maxWidth,
      width: override?.width,
      size: override?.size,
      padLeft: override?.padLeft,
      measureText: context.measureText,
    },
  });
  // 閉じたグループは上と左右を空けず、タイトルの行の下に数の行が収まる高さにする
  const { above, aside, h } = collapsedGroup
    ? { above: 0, aside: 0, h: closedGroupHeight(size.h) }
    : {
        ...leafSpacing(override),
        h: nodeLeafHeight({
          context,
          leaf: { id, h: size.h, sized: override?.size },
        }),
      };
  return {
    kind: "leaf",
    id,
    label,
    faded,
    collapsed: collapsedGroup,
    ...size,
    w: size.w + aside * 2,
    h: h + above,
    above,
    aside,
  };
};

/** 描く木の箱（中のグループとノード。中身の無い箱は除く） */
const makeBox = ({
  context,
  box,
}: {
  context: ViewContext;
  box: { boxId: string | undefined; title: string; direction: Direction };
}): ViewBox => {
  const { chart, collapsed } = context;
  const { boxId, title, direction } = box;
  const children: ViewItem[] = [];
  for (const group of chart.groups.filter((item) => item.parent === boxId)) {
    if (collapsed.has(group.id)) {
      children.push(
        makeLeaf({
          context,
          leaf: {
            id: group.id,
            label: toSingleLineLabel(group.title),
            faded: false,
            collapsedGroup: true,
          },
        }),
      );
      continue;
    }
    const child = makeBox({
      context,
      box: {
        boxId: group.id,
        title: group.title,
        direction: group.direction ?? direction,
      },
    });
    if (child.children.length > 0) {
      children.push(child);
    }
  }
  for (const node of chart.nodes.filter((item) => item.parent === boxId)) {
    children.push(
      outlinedLeaf({
        context,
        leaf: makeLeaf({
          context,
          leaf: { id: node.id, label: node.label, faded: false },
        }),
        direction,
      }),
    );
  }
  return {
    kind: "box",
    id: boxId ?? "",
    title,
    direction,
    children,
    w: 0,
    h: 0,
    titleHeight: 0,
  };
};

/** 入った箱の外に薄く残す葉 */
const outsideLeaf = ({
  context,
  id,
}: {
  context: ViewContext;
  id: string;
}): ViewLeaf => {
  const { chart } = context;
  const box = chart.groups.find((item) => item.id === id);
  return outlinedLeaf({
    context,
    leaf: makeLeaf({
      context,
      leaf: {
        id,
        label:
          box === undefined
            ? (chart.nodes.find((node) => node.id === id)?.label ?? id)
            : toSingleLineLabel(box.title),
        faded: true,
        collapsedGroup: box !== undefined,
      },
    }),
    direction: chart.direction,
  });
};

/** 中へ入ったときの描く木（入った箱と、外に薄く残す葉） */
const enteredRoot = ({
  context,
  view,
}: {
  context: ViewContext;
  view: { enter: string; fadedIds: Set<string> };
}): ViewBox => {
  const { chart } = context;
  const entered = chart.groups.find((box) => box.id === view.enter);
  if (!entered) {
    throw new Error(`入る箱がありません: ${view.enter}`);
  }
  const inner = makeBox({
    context,
    box: {
      boxId: entered.id,
      title: entered.title,
      direction: entered.direction ?? chart.direction,
    },
  });
  const outside = [...view.fadedIds].map((id) => outsideLeaf({ context, id }));
  return {
    kind: "box",
    id: "",
    title: "",
    direction: chart.direction,
    children: [inner, ...outside],
    w: 0,
    h: 0,
    titleHeight: 0,
  };
};

/** 中へ入る・閉じる・視点を当てた、描く木と線を作る */
const buildView = ({
  chart,
  view,
  fit,
}: {
  chart: Flowchart;
  view: MapView;
  fit: {
    overrides: Record<string, MapOverride>;
    maxWidth: number;
    measureText: MeasureText;
    flowchart: FlowchartRules | undefined;
  };
}): { root: ViewBox; edges: ViewWire[] } => {
  const enter = view.entered;
  const collapsed = new Set(view.collapsed);
  const visibleOf = visibleOfView({ chart, view: { enter, collapsed } });
  const { merged, used } = mergeViewWires({ chart, visibleOf });
  const fadedIds = fadedIdsOf({ chart, context: { visibleOf, used } });
  const context: ViewContext = { chart, ...fit, collapsed };
  const root =
    enter === undefined
      ? makeBox({
          context,
          box: {
            boxId: undefined,
            title: "",
            direction: chart.direction,
          },
        })
      : enteredRoot({ context, view: { enter, fadedIds } });
  const wires = [...merged.values()];
  return {
    root,
    edges:
      fit.flowchart === undefined
        ? wires
        : mergeRoundTrips({ chart, wires, rules: fit.flowchart }),
  };
};

type Local = { item: ViewItem; x: number; y: number };

/** 段を決める線（元・先と、2 段以上離す線の長さ） */
type RankLink = [from: string, to: string, length?: number];

/** 閉路の戻りの線を外した線（深さ優先でたどった順） */
const forwardLinksOf = ({
  ids,
  links,
}: {
  ids: string[];
  links: Array<RankLink>;
}): Array<RankLink> => {
  const out = new Map<string, Array<{ to: string; length?: number }>>(
    ids.map((id) => [id, []]),
  );
  for (const [from, to, length] of links) {
    out.get(from)?.push(length === undefined ? { to } : { to, length });
  }
  const state = new Map<string, "open" | "done">();
  const forward: Array<RankLink> = [];
  const visit = (id: string): void => {
    state.set(id, "open");
    for (const { to: next, length } of out.get(id) ?? []) {
      if (state.get(next) === "open") {
        continue;
      }
      forward.push(length === undefined ? [id, next] : [id, next, length]);
      if (!state.has(next)) {
        visit(next);
      }
    }
    state.set(id, "done");
  };
  for (const id of ids) {
    if (!state.has(id)) {
      visit(id);
    }
  }
  return forward;
};

/** 有向グラフの段を、閉路の戻りの線を外した最長路で決める */
const assignRanks = ({
  ids,
  links,
}: {
  ids: string[];
  links: Array<RankLink>;
}): Map<string, number> => {
  const forward = forwardLinksOf({ ids, links });
  const rank = new Map(ids.map((id) => [id, 0]));
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false;
    for (const [from, to, length] of forward) {
      const next = (rank.get(from) ?? 0) + (length ?? 1);
      if (next > (rank.get(to) ?? 0)) {
        rank.set(to, next);
        changed = true;
      }
    }
    if (!changed) {
      break;
    }
  }
  return rank;
};

/** 段の間を広げるラベルを持つ線（`width` はラベルの幅の見積もり） */
type LabeledLink = { from: string; to: string; width: number };

/** 箱を配置するときに引く値 */
type BoxContext = {
  /** どれかの箱の、直下の子どうしに持ち上げた線が閉路を持つか（layoutBox が書き込む） */
  cycles: { found: boolean };
  /** ノードと閉じたグループの ID ごとの、記載した順 */
  order: Map<string, number>;
  links: Array<RankLink>;
  overrides: Record<string, MapOverride>;
  /** 箱の ID ごとの、箱の中身の配置 */
  placed: Map<string, Local[]>;
  /** 段の中の間と段の間に足す幅 */
  spread: number;
  /** 線のラベルの高さの最大（ラベルが無ければ 0） */
  labelHeight: number;
  /** 左右に並べる箱の段の間を広げるラベルを持つ線 */
  labeled: LabeledLink[];
  /** まとめた往復の線のラベルの高さの最大（無ければ 0） */
  roundTripHeight: number;
  measureText: MeasureText;
};

/** ノードとグループの ID ごとの、記載した順（グループは、中のノードのうち最初に記載したものの順） */
const writtenNodes = (chart: Flowchart): Map<string, number> => {
  const order = new Map(
    chart.nodes.map((...[node, index]): [string, number] => [node.id, index]),
  );
  const parentOf = new Map(
    chart.groups.map((group) => [group.id, group.parent]),
  );
  for (const [index, node] of chart.nodes.entries())
    for (let at = node.parent; at !== undefined; at = parentOf.get(at))
      if (!order.has(at)) order.set(at, index);
  return order;
};

/** 箱の直下の子の ID を、記載した順に並べる */
const inWrittenOrder = ({
  box,
  order,
}: {
  box: ViewBox;
  order: Map<string, number>;
}): string[] => {
  const first = new Map<string, number>();
  for (const [id, top] of childOwners(box)) {
    const at = order.get(id);
    if (at !== undefined) first.set(top, Math.min(first.get(top) ?? at, at));
  }
  return box.children
    .map((child) => child.id)
    .sort((...[a, b]) => (first.get(a) ?? 0) - (first.get(b) ?? 0));
};

/** 箱の中の要素の ID から、それを含む箱の直下の子の ID */
const childOwners = (box: ViewBox): Map<string, string> => {
  const owner = new Map<string, string>();
  const collect = ({ item, top }: { item: ViewItem; top: string }): void => {
    owner.set(item.id, top);
    if (item.kind === "box") {
      for (const child of item.children) {
        collect({ item: child, top });
      }
    }
  };
  for (const child of box.children) {
    collect({ item: child, top: child.id });
  }
  return owner;
};

/** 段ごとの、次の段との間に収めるラベルの幅の最大（隣り合う段の子をつなぐ線のラベルだけを見る。上限は `MAP_LAYOUT.wireLabelMax`） */
const labelRoomsOf = ({
  box,
  rows,
  labeled,
}: {
  box: ViewBox;
  rows: string[][];
  labeled: LabeledLink[];
}): number[] => {
  const rooms = rows.map(() => 0);
  if (labeled.length === 0) return rooms;
  const owner = childOwners(box);
  const rowOf = new Map(
    rows.flatMap((...[row, index]) =>
      row.map((id): [string, number] => [id, index]),
    ),
  );
  for (const { from, to, width } of labeled) {
    const a = rowOf.get(owner.get(from) ?? "");
    const b = rowOf.get(owner.get(to) ?? "");
    if (a === undefined || b === undefined || Math.abs(a - b) !== 1) continue;
    const at = Math.min(a, b);
    rooms[at] = Math.max(
      rooms[at] ?? 0,
      Math.min(width, MAP_LAYOUT.wireLabelMax),
    );
  }
  return rooms;
};

/** 子孫の線を、箱の直下の子どうしの線に持ち上げる */
const liftLinks = ({
  box,
  links,
}: {
  box: ViewBox;
  links: Array<RankLink>;
}): Array<RankLink> => {
  const owner = childOwners(box);
  const lifted: Array<RankLink> = [];
  for (const [from, to, length] of links) {
    const a = owner.get(from);
    const b = owner.get(to);
    if (a !== undefined && b !== undefined && a !== b) {
      // 線の長さは、直下の子どうしの線のときだけ段の差にする
      lifted.push(
        length !== undefined && a === from && b === to
          ? [a, b, length]
          : [a, b],
      );
    }
  }
  return lifted;
};

/** 段ごとの子の並び（align は相手と同じ段にする） */
const rankRows = ({
  ids,
  context,
}: {
  ids: string[];
  context: {
    lifted: Array<RankLink>;
    overrides: Record<string, MapOverride>;
    /** 記載した順に並べた子（段の計算でたどる順） */
    written: string[];
  };
}): string[][] => {
  const rank = assignRanks({ ids: context.written, links: context.lifted });
  for (const id of ids) {
    const target = context.overrides[id]?.align;
    if (target !== undefined && rank.has(target)) {
      const value = Math.max(rank.get(id) ?? 0, rank.get(target) ?? 0);
      rank.set(id, value);
      rank.set(target, value);
    }
  }
  const rankCount = Math.max(0, ...rank.values()) + 1;
  const rows: string[][] = Array.from({ length: rankCount }, () => []);
  for (const id of ids) {
    rows[rank.get(id) ?? 0]?.push(id);
  }
  return rows;
};

/** 段の中の並び順: 前の段の位置の重心で並べ替える（order の指定を先に置く） */
const orderRows = ({
  rows,
  context,
}: {
  rows: string[][];
  context: {
    lifted: Array<RankLink>;
    overrides: Record<string, MapOverride>;
  };
}): void => {
  const { lifted, overrides } = context;
  const position = new Map<string, number>();
  const score = ({
    id,
    neighbors,
  }: {
    id: string;
    neighbors: (id: string) => string[];
  }): number => {
    const fixed = overrides[id]?.order;
    if (fixed !== undefined) {
      return -1000 + fixed;
    }
    const near = neighbors(id)
      .map((n) => position.get(n))
      .filter((value): value is number => value !== undefined);
    return near.length === 0
      ? (position.get(id) ?? 0)
      : near.reduce((...[sum, value]) => sum + value, 0) / near.length;
  };
  const sortRow = ({
    row,
    neighbors,
  }: {
    row: string[];
    neighbors: (id: string) => string[];
  }): void => {
    row.sort(
      (...[a, b]) => score({ id: a, neighbors }) - score({ id: b, neighbors }),
    );
    row.forEach((...[id, index]) => {
      position.set(id, index);
    });
  };
  rows.forEach((row) => {
    row.forEach((...[id, index]) => {
      position.set(id, index);
    });
  });
  const preds = (id: string): string[] =>
    lifted.filter(([, to]) => to === id).map(([from]) => from);
  const succs = (id: string): string[] =>
    lifted.filter(([from]) => from === id).map(([, to]) => to);
  for (let sweep = 0; sweep < 4; sweep++) {
    if (sweep % 2 === 0) {
      for (const row of rows) sortRow({ row, neighbors: preds });
    } else {
      for (const row of [...rows].reverse()) sortRow({ row, neighbors: succs });
    }
  }
};

/** 段の中の寄せる側の、最初の子の位置（既定は中央） */
const justifyStart = ({
  justify,
  room,
}: {
  justify: MapOverride["justify"];
  room: number;
}): number => {
  if (justify === "start") return 0;
  return justify === "end" ? room : room / 2;
};

/** 段ごとに子を並べた、箱の中の位置 */
const placeRows = ({
  box,
  context,
}: {
  box: ViewBox;
  context: {
    rows: string[][];
    overrides: Record<string, MapOverride>;
    vertical: boolean;
    spread: number;
    /** 段ごとの、次の段との間に収めるラベルの大きさ（上から下は高さ、左から右は幅） */
    labelRooms: number[];
    /** 段の、並べる向きと直交する大きさの下限（左から右の図で、線の中央に重ねる複数行のラベルを収める） */
    minCross: number;
  };
}): Local[] => {
  const { rows, overrides, vertical, spread } = context;
  const gapItem = MAP_LAYOUT.gapItem + spread;
  /** 次の段との間。線のラベルと、その前後の離れが収まる大きさにする */
  const gapAfter = (index: number): number =>
    Math.max(
      MAP_LAYOUT.gapRank,
      (context.labelRooms[index] ?? 0) + MAP_LAYOUT.clearance * 2,
    ) + spread;
  const byId = new Map(box.children.map((child) => [child.id, child]));
  const main = (item: ViewItem): number => (vertical ? item.h : item.w);
  const cross = (item: ViewItem): number => (vertical ? item.w : item.h);
  const rowCross = rows.map(
    (row) =>
      row.reduce((...[sum, id]) => sum + cross(defined(byId.get(id))), 0) +
      Math.max(0, row.length - 1) * gapItem,
  );
  const widest = Math.max(context.minCross, ...rowCross);
  const locals: Local[] = [];
  let along = 0;
  rows.forEach((...[row, index]) => {
    const depth = Math.max(0, ...row.map((id) => main(defined(byId.get(id)))));
    // 寄せる: 段の中の最初の指定に合わせる（既定は中央）
    const justify = row
      .map((id) => overrides[id]?.justify)
      .find((value) => value !== undefined);
    let at = justifyStart({ justify, room: widest - (rowCross[index] ?? 0) });
    for (const id of row) {
      const item = defined(byId.get(id));
      const offset = (depth - main(item)) / 2;
      const p = vertical
        ? { x: at, y: along + offset }
        : { x: along + offset, y: at };
      locals.push({ item, ...p });
      at += cross(item) + gapItem;
    }
    along += depth + gapAfter(index);
  });
  return locals;
};

/** 2 つの要素が、間を空けた範囲で重なるか */
const overlaps = ({
  a,
  b,
  gap,
}: {
  a: Local;
  b: Local;
  gap: number;
}): boolean =>
  a.x < b.x + b.item.w + gap &&
  b.x < a.x + a.item.w + gap &&
  a.y < b.y + b.item.h + gap &&
  b.y < a.y + a.item.h + gap;

/** 要素を、重なる固定した要素と先に押し出した要素から、交差軸の向きへ離す。動かしたら `true` を返却する */
const pushLocal = ({
  local,
  context,
}: {
  local: Local;
  context: { locals: Local[]; fixed: Local[]; vertical: boolean };
}): boolean => {
  const { locals, fixed, vertical } = context;
  const gap = MAP_LAYOUT.gapItem;
  let moved = false;
  for (const other of locals) {
    if (other === local || !overlaps({ a: local, b: other, gap })) continue;
    // 固定した要素と、先に押し出した要素から離す
    if (
      !fixed.includes(other) &&
      locals.indexOf(other) >= locals.indexOf(local)
    )
      continue;
    if (vertical) {
      local.x = other.x + other.item.w + gap;
    } else {
      local.y = other.y + other.item.h + gap;
    }
    moved = true;
  }
  return moved;
};

/** 要素の左上から、描くノードの左上までの距離 */
const leafInset = (item: ViewItem): { x: number; y: number } =>
  item.kind === "leaf"
    ? {
        x: item.aside + (item.outline?.rect.x ?? 0),
        y: item.above + (item.outline?.rect.y ?? 0),
      }
    : { x: 0, y: 0 };

/** 座標の固定: 指定の位置に置き、重なる要素を交差軸の向きへ押し出す */
const pinLocals = ({
  locals,
  context,
}: {
  locals: Local[];
  context: { overrides: Record<string, MapOverride>; vertical: boolean };
}): void => {
  const { overrides, vertical } = context;
  const fixed = locals.filter(
    (local) => overrides[local.item.id]?.pos !== undefined,
  );
  for (const local of fixed) {
    const pos = defined(overrides[local.item.id]?.pos);
    // 固定の位置はノードの左上。ノードの左と上に空ける分だけずらして配置する
    const inset = leafInset(local.item);
    local.x = pos.x - inset.x;
    local.y = pos.y - inset.y;
  }
  for (let pass = 0; pass < locals.length * 2; pass++) {
    if (!pushApart({ locals, fixed, vertical })) {
      break;
    }
  }
};

/** 固定していない要素を 1 回ずつ押し出す。どれかを動かしたら `true` を返却する */
const pushApart = ({
  locals,
  fixed,
  vertical,
}: {
  locals: Local[];
  fixed: Local[];
  vertical: boolean;
}): boolean => {
  let moved = false;
  for (const local of locals) {
    if (
      !fixed.includes(local) &&
      pushLocal({ local, context: { locals, fixed, vertical } })
    )
      moved = true;
  }
  return moved;
};

/** 箱のタイトルの行の高さ（決めた幅で折り返した行の数による。最も外の箱は 0） */
const boxTitleHeight = ({
  box,
  override,
  measureText,
}: {
  box: ViewBox;
  override: MapOverride | undefined;
  measureText: MeasureText;
}): number =>
  box.id === ""
    ? 0
    : groupTitleHeight({
        title: `${box.title}${override?.titleSuffix ?? ""}`,
        width: box.w,
        aside: override?.titleAside ?? 0,
        lines: override?.titleLines,
        measure: measureText,
      });

/** 中身を左上へ寄せて箱の大きさを決め、余白とタイトルの分ずらした中身の配置を記録する */
const storeBox = ({
  box,
  context,
}: {
  box: ViewBox;
  context: {
    locals: Local[];
    placed: Map<string, Local[]>;
    override: MapOverride | undefined;
    measureText: MeasureText;
  };
}): void => {
  const { locals, placed, override, measureText } = context;
  const minSize = override?.minSize ?? { w: 0, h: 0 };
  const minX = Math.min(0, ...locals.map((local) => local.x));
  const minY = Math.min(0, ...locals.map((local) => local.y));
  for (const local of locals) {
    local.x -= minX;
    local.y -= minY;
  }
  const contentW = Math.max(
    0,
    ...locals.map((local) => local.x + local.item.w),
  );
  const contentH = Math.max(
    0,
    ...locals.map((local) => local.y + local.item.h),
  );
  const pad = box.id === "" ? 0 : MAP_LAYOUT.groupPad;
  box.w = Math.max(contentW + pad * 2, minSize.w);
  const top = boxTitleHeight({ box, override, measureText });
  box.titleHeight = top;
  box.h = Math.max(contentH + pad * 2 + top, minSize.h);
  placed.set(
    box.id,
    locals.map((local) => ({
      ...local,
      x: local.x + pad,
      y: local.y + pad + top,
    })),
  );
};

/** 箱の中身を、内側の箱から先に配置して大きさを決める */
const layoutBox = ({
  box,
  context,
}: {
  box: ViewBox;
  context: BoxContext;
}): void => {
  for (const child of box.children) {
    if (child.kind === "box") {
      layoutBox({ box: child, context });
    }
  }
  const { links, overrides, placed, spread, measureText } = context;
  const lifted = liftLinks({ box, links });
  const written = inWrittenOrder({ box, order: context.order });
  if (forwardLinksOf({ ids: written, links: lifted }).length < lifted.length)
    context.cycles.found = true;
  const rows = rankRows({
    ids: box.children.map((child) => child.id),
    context: { lifted, overrides, written },
  });
  orderRows({ rows, context: { lifted, overrides } });
  const vertical = box.direction === "TB";
  const labelRooms = vertical
    ? rows.map(() => context.labelHeight)
    : labelRoomsOf({ box, rows, labeled: context.labeled });
  const locals = placeRows({
    box,
    context: {
      rows,
      overrides,
      vertical,
      spread,
      labelRooms,
      minCross: vertical || rows.length < 2 ? 0 : context.roundTripHeight,
    },
  });
  pinLocals({ locals, context: { overrides, vertical } });
  storeBox({
    box,
    context: { locals, placed, override: overrides[box.id], measureText },
  });
};

type Heap = {
  push: (args: { cost: number; value: number }) => void;
  pop: () => number | undefined;
  size: () => number;
};

const createHeap = (): Heap => {
  let costs = new Float64Array(1024);
  let values = new Int32Array(1024);
  let length = 0;
  return {
    push: ({ cost, value }) => {
      if (length === costs.length) {
        const nextCosts = new Float64Array(length * 2);
        nextCosts.set(costs);
        costs = nextCosts;
        const nextValues = new Int32Array(length * 2);
        nextValues.set(values);
        values = nextValues;
      }
      let i = length;
      length += 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (defined(costs[p]) <= cost) {
          break;
        }
        costs[i] = defined(costs[p]);
        values[i] = defined(values[p]);
        i = p;
      }
      costs[i] = cost;
      values[i] = value;
    },
    pop: () => {
      if (length === 0) {
        return undefined;
      }
      const top: number = defined(values[0]);
      length -= 1;
      const cost: number = defined(costs[length]);
      const value: number = defined(values[length]);
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        if (l >= length) {
          break;
        }
        const r = l + 1;
        const m = r < length && defined(costs[r]) < defined(costs[l]) ? r : l;
        if (defined(costs[m]) >= cost) {
          break;
        }
        costs[i] = defined(costs[m]);
        values[i] = defined(values[m]);
        i = m;
      }
      costs[i] = cost;
      values[i] = value;
      return top;
    },
    size: () => length,
  };
};

const strictlyInside = ({
  x,
  y,
  rect,
}: {
  x: number;
  y: number;
  rect: Rect;
}): boolean =>
  x > rect.x && x < rect.x + rect.w && y > rect.y && y < rect.y + rect.h;

/** 線を引く格子（通り道の左右と上下の位置と、点ごとの内側にある矩形の番号） */
type Grid = {
  xs: number[];
  ys: number[];
  nx: number;
  ny: number;
  /** 格子の点ごとに、内側にある矩形の番号 */
  inside: number[][];
  indexOfRect: Map<string, number>;
  xIndex: Map<number, number>;
  yIndex: Map<number, number>;
};

/** 線を引く矩形（葉・箱・ノードの上に空けた場所） */
type RouteRect = Rect & {
  id: string;
  leaf: boolean;
  outline?: PlacedNode["outline"];
};

/** ノードの左右の辺につなぐ線の高さ */
const sideHeightOf = (
  leaf: Rect & { outline?: PlacedNode["outline"] },
): number => leaf.y + (leaf.outline?.wireAt ?? leaf.h / 2);

/** 向きの番号ごとの、格子の左右と上下の進み */
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

/** 矩形の周りと中心、箱の枠の内側と経由点を通り道にした格子 */
const gridOf = ({
  rects,
  vias,
}: {
  rects: RouteRect[];
  vias: Map<string, Array<[number, number]>>;
}): Grid => {
  const m = MAP_LAYOUT.clearance;
  const xsSet = new Set<number>();
  const ysSet = new Set<number>();
  for (const rect of rects) {
    xsSet
      .add(rect.x - m)
      .add(rect.x + rect.w + m)
      .add(rect.x + rect.w / 2);
    ysSet
      .add(rect.y - m)
      .add(rect.y + rect.h + m)
      .add(sideHeightOf(rect));
    if (!rect.leaf) {
      // 箱の枠の内側の通り道
      xsSet.add(rect.x + m).add(rect.x + rect.w - m);
      ysSet.add(rect.y + m).add(rect.y + rect.h - m);
    }
  }
  for (const points of vias.values()) {
    for (const [x, y] of points) {
      xsSet.add(x);
      ysSet.add(y);
    }
  }
  const xs = [...xsSet].sort((...[a, b]) => a - b);
  const ys = [...ysSet].sort((...[a, b]) => a - b);
  const inside: number[][] = [];
  for (const y of ys) {
    for (const x of xs) {
      inside.push(
        rects.flatMap((...[rect, index]) =>
          strictlyInside({ x, y, rect }) ? [index] : [],
        ),
      );
    }
  }
  return {
    xs,
    ys,
    nx: xs.length,
    ny: ys.length,
    inside,
    indexOfRect: new Map(rects.map((...[rect, index]) => [rect.id, index])),
    xIndex: new Map(xs.map((...[x, i]) => [x, i])),
    yIndex: new Map(ys.map((...[y, j]) => [y, j])),
  };
};

/** 格子の点の番号 */
const pointIndex = ({
  grid,
  point: [x, y],
}: {
  grid: Grid;
  point: [number, number];
}): number =>
  defined(grid.yIndex.get(y)) * grid.nx + defined(grid.xIndex.get(x));

/** 立っているビットの数 */
const bitCount = (value: number): number => {
  let diff = value;
  let count = 0;
  while (diff) {
    count += diff & 1;
    diff >>= 1;
  }
  return count;
};

/** 線ごとの、格子の点の通れなさと、片方だけの祖先の箱の内側にあるかのビット */
type Cells = { blockedAt: Uint8Array; maskAt: Uint8Array };

/** 格子の点 1 つの通れなさと、片方だけの祖先の箱のビット */
const cellOf = ({
  list,
  ancestry,
}: {
  list: number[];
  ancestry: {
    allowed: Set<number | undefined>;
    lca: number | undefined;
    crossing: number[];
  };
}): { blocked: boolean; mask: number } => {
  const { allowed, lca, crossing } = ancestry;
  let blocked = lca !== undefined && !list.includes(lca);
  let mask = 0;
  for (const index of list) {
    if (!allowed.has(index)) {
      blocked = true;
    }
    const bit = crossing.indexOf(index);
    if (bit >= 0) {
      mask |= 1 << bit;
    }
  }
  return { blocked, mask };
};

/** 端点とその祖先以外の矩形の中と、共通の祖先の外を通れなくし、片方だけの祖先の箱（枠を 1 回ずつ出入りする箱）を、点ごとのビットにする */
const cellsOf = ({
  grid,
  ancestors,
}: {
  grid: Grid;
  ancestors: { from: string[]; to: string[] };
}): Cells => {
  const { from, to } = ancestors;
  const allowed = new Set(
    [...from, ...to].map((id) => grid.indexOfRect.get(id)),
  );
  const common = from.filter((id) => to.includes(id));
  const lca =
    common[0] === undefined ? undefined : grid.indexOfRect.get(common[0]);
  const crossing = [...from, ...to]
    .filter((id) => !common.includes(id))
    .map((id) => defined(grid.indexOfRect.get(id)));
  const total = grid.nx * grid.ny;
  const blockedAt = new Uint8Array(total);
  const maskAt = new Uint8Array(total);
  for (let point = 0; point < total; point++) {
    const cell = cellOf({
      list: defined(grid.inside[point]),
      ancestry: {
        allowed,
        lca,
        crossing,
      },
    });
    blockedAt[point] = cell.blocked ? 1 : 0;
    maskAt[point] = cell.mask;
  }
  return { blockedAt, maskAt };
};

/** 線の出入り口（格子の点・出ていく向き・ノードの辺の上の点） */
/** 出入り口（`cost` は向いた辺でないときの重み） */
type Port = {
  point: number;
  dir: number;
  border: [number, number];
  cost: number;
};

/** 相手のノードに向いた辺の向きの番号（縦と横で差が大きい方。左右だけのときは相手の中心が左なら左、ほかは右） */
const facingDirection = ({
  self,
  other,
  horizontal,
}: {
  self: Rect;
  other: Rect;
  horizontal: boolean;
}): number => {
  const dx = other.x + other.w / 2 - (self.x + self.w / 2);
  const dy = other.y + other.h / 2 - (self.y + self.h / 2);
  if (horizontal || Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 2 : 0;
  return dy < 0 ? 3 : 1;
};

/** ノードの 4 辺（`horizontal` は左右の辺）の出入り口のうち、通れるもの。相手に向いた辺でない出入り口は `sideCost` の重みを持つ */
const portsOf = ({
  grid,
  context,
}: {
  grid: Grid;
  context: {
    leaf: InnerLeaf;
    other: InnerLeaf;
    cells: Cells;
    horizontal: boolean;
  };
}): Port[] => {
  const { leaf, other, cells, horizontal } = context;
  const facing = facingDirection({ self: leaf, other, horizontal });
  const m = MAP_LAYOUT.clearance;
  const cx = leaf.x + leaf.w / 2;
  const cy = sideHeightOf(leaf);
  const list: Array<{
    x: number;
    y: number;
    dir: number;
    border: [number, number];
  }> = [
    {
      x: leaf.x + leaf.w + m,
      y: cy,
      dir: 0,
      border: [leaf.x + leaf.w, cy],
    },
    {
      x: cx,
      y: leaf.y + leaf.h + m,
      dir: 1,
      border: [cx, leaf.y + leaf.h],
    },
    { x: leaf.x - m, y: cy, dir: 2, border: [leaf.x, cy] },
    { x: cx, y: leaf.y - m, dir: 3, border: [cx, leaf.y] },
  ];
  return list
    .filter((port) => !horizontal || port.dir % 2 === 0)
    .map((port) => ({
      point: pointIndex({ grid, point: [port.x, port.y] }),
      dir: port.dir,
      border: port.border,
      cost: port.dir === facing ? 0 : MAP_LAYOUT.sideCost,
    }))
    .filter((port) => cells.blockedAt[port.point] !== 1);
};

/** 補足の ends の辺の出入り口（重みを持たない。その辺が通れなければ全ての出入り口） */
const bySide = ({
  list,
  side,
}: {
  list: Port[];
  side: MapSide | undefined;
}): Port[] => {
  if (side === undefined) return list;
  const picked = list.filter((port) => port.dir === SIDE_DIRECTION[side]);
  return picked.length > 0
    ? picked.map((port) => ({ ...port, cost: 0 }))
    : list;
};

/** 線 1 本の経路を探すときに引く値 */
type Routing = {
  grid: Grid;
  cells: Cells;
  edgeId: string;
  used: UsedSteps;
  /** 先に引いた線と直角に交わる 1 回の重み */
  crossCost: number;
  /** 両端以外のノードの出入り口の点（通ると usedCost の重み。そのノードに入る線と重ねない） */
  foreignPorts: Set<number>;
};

/** 先に引いた線が通った格子の区間（点から右へ・下へ進む区間を、その点の番号で持つ） */
type UsedSteps = { right: Uint8Array; down: Uint8Array };

/** 点から向き d へ 1 つ進む区間が、先に引いた線に使われているか */
const isUsed = ({
  used,
  step,
}: {
  used: UsedSteps;
  step: { point: number; next: number; d: number };
}): boolean => {
  const { point, next, d } = step;
  if (d === 0) return used.right[point] === 1;
  if (d === 2) return used.right[next] === 1;
  if (d === 1) return used.down[point] === 1;
  return used.down[next] === 1;
};

/** 経路の区間 1 つ（着く点・着く点の祖先の箱のビット・着く先の中心と大きさ） */
type Leg = {
  to: Set<number>;
  mask: number;
  center: { x: number; y: number; w: number; h: number };
  /** 着く点へ向き dir で着いたときに加える重み（無ければ 0） */
  arrive?: (args: { point: number; dir: number }) => number;
};

/** 残りの距離と、まだ出入りしていない祖先の枠の数（どちらも少なく見積もる） */
const heuristicOf = ({
  routing,
  leg,
}: {
  routing: Routing;
  leg: Leg;
}): ((point: number) => number) => {
  const { grid, cells } = routing;
  const { center } = leg;
  return (point) => {
    const count = bitCount(defined(cells.maskAt[point]) ^ leg.mask);
    const distance =
      Math.abs(defined(grid.xs[point % grid.nx]) - center.x) +
      Math.abs(defined(grid.ys[Math.floor(point / grid.nx)]) - center.y) -
      center.w / 2 -
      center.h / 2;
    return Math.max(0, distance) + count * MAP_LAYOUT.borderCost;
  };
};

/** 点を向き d へ直進して抜けるときの重み（先に引いた線がその点を直角に通り抜けていれば crossCost） */
const crossingCost = ({
  routing: { grid, used, crossCost },
  step: { point, d },
}: {
  routing: Routing;
  step: { point: number; d: number };
}): number => {
  const [lines, back] = d % 2 === 0 ? [used.down, grid.nx] : [used.right, 1];
  return lines[point] === 1 && lines[point - back] === 1 ? crossCost : 0;
};

/** 1 つ進む区間の重み（先に引いた線が通った区間と、両端以外のノードの出入り口の点） */
const reuseCost = ({
  routing,
  step,
}: {
  routing: Routing;
  step: { point: number; next: number; d: number };
}): number =>
  (isUsed({ used: routing.used, step }) ? MAP_LAYOUT.usedCost : 0) +
  (routing.foreignPorts.has(step.next) ? MAP_LAYOUT.usedCost : 0);

/** 状態（点 × 向き）から、戻らずに 1 つ進める状態ごとに `visit` を呼ぶ（曲がると重み、片方だけの祖先の枠を出入りすると重み） */
const visitSteps = ({
  routing,
  state,
  visit,
}: {
  routing: Routing;
  state: number;
  visit: (args: { next: number; cost: number }) => void;
}): void => {
  const { grid, cells } = routing;
  const { xs, ys, nx, ny } = grid;
  const point = state >> 2;
  const dir = state & 3;
  const i = point % nx;
  const j = Math.floor(point / nx);
  for (let d = 0; d < 4; d++) {
    const ni = i + defined(DX[d]);
    const nj = j + defined(DY[d]);
    const next = nj * nx + ni;
    if (
      d === ((dir + 2) & 3) ||
      ni < 0 ||
      nj < 0 ||
      ni >= nx ||
      nj >= ny ||
      cells.blockedAt[next] === 1
    ) {
      continue;
    }
    const length =
      Math.abs(defined(xs[ni]) - defined(xs[i])) +
      Math.abs(defined(ys[nj]) - defined(ys[j]));
    const cross =
      bitCount(defined(cells.maskAt[point]) ^ defined(cells.maskAt[next])) *
      MAP_LAYOUT.borderCost;
    const reuse = reuseCost({ routing, step: { point, next, d } });
    const turn =
      d === dir
        ? crossingCost({ routing, step: { point, d } })
        : MAP_LAYOUT.bendCost;
    visit({ next: next * 4 + d, cost: length + turn + cross + reuse });
  }
};

/** 着いた状態から始まりまで戻った点の列 */
const pathOf = ({
  grid,
  trace,
}: {
  grid: Grid;
  trace: { reached: number; back: Int32Array };
}): Array<[number, number]> => {
  const path: Array<[number, number]> = [];
  for (
    let state = trace.reached;
    state >= 0;
    state = defined(trace.back[state])
  ) {
    const point = state >> 2;
    path.unshift([
      defined(grid.xs[point % grid.nx]),
      defined(grid.ys[Math.floor(point / grid.nx)]),
    ]);
  }
  return path;
};

/** 始まりの状態から、着く点のどれかまでの経路を探す（着いた点の状態と、点の列を返す） */
const search = ({
  routing,
  leg,
}: {
  routing: Routing;
  leg: Leg & { from: Array<{ point: number; dir: number; cost?: number }> };
}): { reached: number; path: Array<[number, number]> } => {
  const { grid } = routing;
  const heuristic = heuristicOf({ routing, leg });
  const best = new Float64Array(grid.nx * grid.ny * 4).fill(
    Number.POSITIVE_INFINITY,
  );
  const back = new Int32Array(grid.nx * grid.ny * 4).fill(-1);
  const heap = createHeap();
  for (const start of leg.from) {
    const state = start.point * 4 + start.dir;
    const cost = start.cost ?? 0;
    if (cost >= defined(best[state])) continue;
    best[state] = cost;
    heap.push({ cost: cost + heuristic(start.point), value: state });
  }
  const arrive = leg.arrive ?? (() => 0);
  let current = -1;
  const relax = ({ next, cost }: { next: number; cost: number }): void => {
    const nextCost =
      defined(best[current]) +
      cost +
      (leg.to.has(next >> 2) ? arrive({ point: next >> 2, dir: next & 3 }) : 0);
    if (nextCost < defined(best[next])) {
      best[next] = nextCost;
      back[next] = current;
      heap.push({ cost: nextCost + heuristic(next >> 2), value: next });
    }
  };
  let reached = -1;
  while (heap.size() > 0) {
    current = defined(heap.pop());
    if (leg.to.has(current >> 2)) {
      reached = current;
      break;
    }
    visitSteps({ routing, state: current, visit: relax });
  }
  if (reached < 0) {
    throw new Error(`線を引けません: ${routing.edgeId}`);
  }
  return { reached, path: pathOf({ grid, trace: { reached, back } }) };
};

/** 始まり → 経由点 → 終わりの区間 */
const legsOf = ({
  routing,
  ends,
}: {
  routing: Routing;
  ends: { via: Array<[number, number]>; goals: Port[]; target: InnerLeaf };
}): Leg[] => {
  const { grid, cells } = routing;
  const { via, goals, target } = ends;
  return [
    ...via.map(([x, y]) => ({
      to: new Set([pointIndex({ grid, point: [x, y] })]),
      mask: defined(cells.maskAt[pointIndex({ grid, point: [x, y] })]),
      center: { x, y, w: 0, h: 0 },
    })),
    {
      to: new Set(goals.map((goal) => goal.point)),
      arrive: ({ point, dir }: { point: number; dir: number }): number => {
        const goal = goals.find((item) => item.point === point);
        if (goal === undefined) return 0;
        const inward = (goal.dir + 2) & 3;
        return goal.cost + (dir === inward ? 0 : MAP_LAYOUT.bendCost);
      },
      mask: goals[0] === undefined ? 0 : defined(cells.maskAt[goals[0].point]),
      center: {
        x: target.x + target.w / 2,
        y: target.y + target.h / 2,
        w: target.w,
        h: target.h,
      },
    },
  ];
};

/** 区間ごとに探してつなぐ（着いた状態と、点の列を返す） */
const walkLegs = ({
  routing,
  route,
}: {
  routing: Routing;
  route: { starts: Port[]; legs: Leg[] };
}): { reached: number; path: Array<[number, number]> } => {
  let from: Array<{ point: number; dir: number; cost?: number }> = route.starts;
  let reached = -1;
  const path: Array<[number, number]> = [];
  for (const leg of route.legs) {
    const found = search({ routing, leg: { ...leg, from } });
    path.push(...(path.length === 0 ? found.path : found.path.slice(1)));
    reached = found.reached;
    from = [{ point: reached >> 2, dir: reached & 3 }];
  }
  return { reached, path };
};

/** 同じ向きに続く点を 1 つにまとめる（経由点は残す） */
const simplifyPoints = ({
  points,
  via,
}: {
  points: Array<[number, number]>;
  via: Array<[number, number]>;
}): Array<[number, number]> => {
  const kept = new Set(via.map(([x, y]) => `${String(x)},${String(y)}`));
  return points.filter((...[p, index]) => {
    const prev = points[index - 1];
    const next = points[index + 1];
    if (!prev || !next || kept.has(`${String(p[0])},${String(p[1])}`))
      return true;
    return !(
      (prev[0] === p[0] && p[0] === next[0]) ||
      (prev[1] === p[1] && p[1] === next[1])
    );
  });
};

/** 線を引くときに引く値 */
type RouteContext = {
  leaves: InnerLeaf[];
  /** 線の端にできる開いたグループ（Mermaid の `subgraph` を指す線は、グループの枠につなぐ） */
  groupEnds: Map<string, InnerLeaf>;
  overrides: Record<string, MapOverride>;
  vias: Map<string, Array<[number, number]>>;
  grid: Grid;
  ancestorsOf: Map<string, string[]>;
  used: UsedSteps;
  /** 先に引いた線と直角に交わる 1 回の重み */
  crossCost: number;
};

/** 引いた線が通った格子の区間を、次の線の重みへ記録する */
const markUsed = ({
  grid,
  context,
}: {
  grid: Grid;
  context: { used: UsedSteps; path: Array<[number, number]> };
}): void => {
  const { used, path } = context;
  for (const [k, [x, y]] of path.slice(1).entries()) {
    const [px, py] = defined(path[k]);
    const i = grid.xIndex.get(Math.min(x, px));
    const j = grid.yIndex.get(Math.min(y, py));
    if (i === undefined || j === undefined) continue;
    const point = j * grid.nx + i;
    if (py === y && px !== x) used.right[point] = 1;
    if (px === x && py !== y) used.down[point] = 1;
  }
};

/** 両端以外のノードの 4 辺（`sides: horizontal` のノードは左右の辺）の出入り口の点 */
const foreignPortsOf = ({
  grid,
  context,
}: {
  grid: Grid;
  context: {
    leaves: InnerLeaf[];
    ends: string[];
    overrides: Record<string, MapOverride>;
  };
}): Set<number> => {
  const m = MAP_LAYOUT.clearance;
  const points = new Set<number>();
  for (const leaf of context.leaves) {
    if (context.ends.includes(leaf.id)) continue;
    const cx = leaf.x + leaf.w / 2;
    const cy = sideHeightOf(leaf);
    const horizontal = context.overrides[leaf.id]?.sides === "horizontal";
    const sides: Array<[number, number]> = horizontal
      ? [
          [leaf.x + leaf.w + m, cy],
          [leaf.x - m, cy],
        ]
      : [
          [leaf.x + leaf.w + m, cy],
          [cx, leaf.y + leaf.h + m],
          [leaf.x - m, cy],
          [cx, leaf.y - m],
        ];
    for (const [x, y] of sides) {
      const i = grid.xIndex.get(x);
      const j = grid.yIndex.get(y);
      if (i !== undefined && j !== undefined) points.add(j * grid.nx + i);
    }
  }
  return points;
};

/** 線 1 本を引く */
const routeEdge = ({
  context,
  edge,
}: {
  context: RouteContext;
  edge: ViewWire;
}): PlacedWire => {
  const { leaves, overrides, grid } = context;
  const endOf = (id: string): InnerLeaf =>
    leaves.find((leaf) => leaf.id === id) ?? defined(context.groupEnds.get(id));
  const source = endOf(edge.from);
  const target = endOf(edge.to);
  const cells = cellsOf({
    grid,
    ancestors: {
      from: context.ancestorsOf.get(edge.from) ?? [],
      to: context.ancestorsOf.get(edge.to) ?? [],
    },
  });
  const routing: Routing = {
    grid,
    cells,
    edgeId: edge.id,
    used: context.used,
    crossCost: context.crossCost,
    foreignPorts: foreignPortsOf({
      grid,
      context: {
        leaves,
        ends: [edge.from, edge.to],
        overrides,
      },
    }),
  };
  const sides = overrides[edge.id]?.ends;
  const horizontal = (id: string) => overrides[id]?.sides === "horizontal";
  const starts = bySide({
    list: portsOf({
      grid,
      context: {
        leaf: source,
        other: target,
        cells,
        horizontal: horizontal(source.id),
      },
    }),
    side: sides?.from,
  });
  const goals = bySide({
    list: portsOf({
      grid,
      context: {
        leaf: target,
        other: source,
        cells,
        horizontal: horizontal(target.id),
      },
    }),
    side: sides?.to,
  });
  const via = (context.vias.get(edge.id) ?? []).filter(
    (point) => cells.blockedAt[pointIndex({ grid, point })] !== 1,
  );
  const { reached, path } = walkLegs({
    routing,
    route: {
      starts,
      legs: legsOf({ routing, ends: { via, goals, target } }),
    },
  });
  markUsed({ grid, context: { used: context.used, path } });
  const first = path[0];
  const startPort = starts.find(
    (start) =>
      first !== undefined && start.point === pointIndex({ grid, point: first }),
  );
  const goal = goals.find((item) => item.point === reached >> 2);
  const points: Array<[number, number]> = [
    ...(startPort ? [startPort.border] : []),
    ...path,
    ...(goal ? [goal.border] : []),
  ];
  const { id, from, to, label, merged } = edge;
  return {
    id,
    from,
    to,
    label,
    merged,
    points: simplifyPoints({ points, via }),
  };
};

/** 経由点を図の座標にする（両端の共通の祖先のグループの中身の左上、無ければ図の外の余白の内側が原点） */
const viaOf = ({
  context,
  edge,
}: {
  context: {
    leaves: InnerLeaf[];
    boxes: Array<Rect & { id: string; titleHeight: number }>;
    overrides: Record<string, MapOverride>;
  };
  edge: ViewWire;
}): Array<[number, number]> => {
  const { leaves, boxes } = context;
  const via = context.overrides[edge.id]?.via ?? [];
  if (via.length === 0) return [];
  const fromAnc = leaves.find((leaf) => leaf.id === edge.from)?.ancestors ?? [];
  const toAnc = leaves.find((leaf) => leaf.id === edge.to)?.ancestors ?? [];
  const lca = fromAnc.find((id) => toAnc.includes(id));
  const group = boxes.find((box) => box.id === lca);
  const ox = group ? group.x + MAP_LAYOUT.groupPad : MAP_LAYOUT.margin;
  const oy = group
    ? group.y + MAP_LAYOUT.groupPad + group.titleHeight
    : MAP_LAYOUT.margin;
  return via.map((point): [number, number] => [ox + point.x, oy + point.y]);
};

/** 縦横の折れ線で線を引く。端点とその祖先以外の矩形と、ノードの上に空けた場所を通らず、祖先の箱の枠の出入りを最少にする */
const routeEdges = ({
  leaves,
  boxes,
  options,
}: {
  leaves: InnerLeaf[];
  boxes: Array<Rect & { id: string; titleHeight: number }>;
  options: {
    edges: ViewWire[];
    overrides: Record<string, MapOverride>;
    reserved?: Array<Rect & { id: string }>;
    crossCost: number;
  };
}): PlacedWire[] => {
  const { edges, overrides, reserved = [], crossCost } = options;
  const vias = new Map(
    edges.map((edge) => [
      edge.id,
      viaOf({ context: { leaves, boxes, overrides }, edge }),
    ]),
  );
  const rects: RouteRect[] = [
    ...leaves.map((leaf) => ({ ...leaf, leaf: true })),
    ...boxes.map((box) => ({ ...box, leaf: false })),
    ...reserved.map((rect) => ({ ...rect, leaf: true })),
  ];
  const grid = gridOf({ rects, vias });
  const groupEnds = new Map(
    boxes.map((box): [string, InnerLeaf] => [
      box.id,
      {
        ...box,
        lines: [],
        faded: false,
        ancestors:
          "ancestors" in box && arrayOf(isString)(box.ancestors)
            ? box.ancestors
            : [],
        collapsed: false,
        title: "",
      },
    ]),
  );
  const context: RouteContext = {
    leaves,
    groupEnds,
    overrides,
    vias,
    grid,
    crossCost,
    ancestorsOf: new Map([
      ...[...groupEnds.values()].map((end): [string, string[]] => [
        end.id,
        end.ancestors,
      ]),
      ...leaves.map((leaf): [string, string[]] => [leaf.id, leaf.ancestors]),
    ]),
    used: {
      right: new Uint8Array(grid.nx * grid.ny),
      down: new Uint8Array(grid.nx * grid.ny),
    },
  };
  // 記載順に 1 本ずつ引き、引いた線の区間を次の線の重みにする
  return edges.map((edge) => routeEdge({ context, edge }));
};

/** 配置したノードに持たせる、輪郭の描き方（矩形を除く） */
const outlineFieldOf = (
  outline: LeafOutline | undefined,
): Pick<PlacedNode, "outline"> => {
  if (outline === undefined) return {};
  const { shape, marks, nameWidth, wireAt } = outline;
  return { outline: { shape, marks, nameWidth, wireAt } };
};

/** 描く線の矢印と端の記号を決める、始めの元の線 */
const sourceEdgeOf = ({
  chart,
  wire: { id, merged },
}: {
  chart: Flowchart;
  wire: Pick<PlacedWire, "id" | "merged">;
}): FlowEdge => {
  const first = merged?.[0];
  return defined(
    chart.edges.find((edge) =>
      first === undefined
        ? edge.id === id
        : edge.from === first.from && edge.to === first.to,
    ),
  );
};

/** 往復の線をまとめた線が持つ、両端の印と元の線（まとめていない線は空） */
const pairedFields = ({
  wire,
  ends,
  roundTrip,
}: {
  wire: ViewWire;
  /** 始めの線の端の記号 */
  ends: PlacedWire["ends"];
  roundTrip: RoundTrip | undefined;
}): Pick<PlacedWire, "both" | "ends" | "roundTrip"> => {
  if (wire.paired === undefined) return {};
  const end = ends?.to ?? ends?.from;
  return {
    both: true,
    ...(end === undefined ? {} : { ends: { from: end, to: end } }),
    ...(roundTrip === undefined ? {} : { roundTrip }),
  };
};

/** 構成図と見せ方と上書きから、ノード・グループ・線の配置を返す */
export const layoutMap = ({
  chart,
  view,
  options,
}: {
  chart: Flowchart;
  view: MapView;
  options: {
    overrides: Record<string, MapOverride>;
    nodeFit: "height" | "width";
    /** 段の中の間と段の間に足す幅（separateWires の crowded） */
    spread?: number | undefined;
    /** 左右に並べる箱の段の間を、線のラベルの幅に合わせて広げるか（省くと広げる） */
    labelGap?: boolean | undefined;
    /** 構成図（`flowchart`）だけが指定する、形状と往復の線の決まり */
    flowchart?: FlowchartRules | undefined;
    /** 名前の 1 行の幅を測る関数（ブラウザは描くフォントで測り、DOM を持たない呼び出しは estimateTextWidth） */
    measureText: MeasureText;
  };
}): MapLayout => {
  const {
    overrides,
    nodeFit,
    spread = 0,
    labelGap = true,
    flowchart,
    measureText,
  } = options;
  const maxWidth =
    nodeFit === "width" ? MAP_LAYOUT.maxWidthWide : MAP_LAYOUT.maxWidth;
  const { root, edges } = buildView({
    chart,
    view,
    fit: {
      overrides,
      maxWidth,
      measureText,
      flowchart,
    },
  });
  // 段を決める処理で使わない線（閉じたグループへまとめた線は使う）を除く
  const edgeById = new Map(chart.edges.map((edge) => [edge.id, edge]));
  const links = edges
    .filter(
      (edge) => edge.merged !== undefined || !overrides[edge.id]?.rankless,
    )
    .map((edge): RankLink => {
      const length = edgeById.get(edge.id)?.length;
      return length === undefined
        ? [edge.from, edge.to]
        : [edge.from, edge.to, length];
    });
  const placed = new Map<string, Local[]>();
  /** まとめた往復の線の ID ごとの、ラベルの札の大きさ（ラベルの無い線は持たない） */
  const roundTripSizes = new Map(
    edges.flatMap(({ id, members }) => {
      if (members === undefined) return [];
      const rows = roundTripLabelOf({ members, measureText }).labelRows;
      return rows.length === 0 ? [] : [[id, roundTripLabelSize(rows)] as const];
    }),
  );
  const roundTripHeight = Math.max(
    0,
    ...[...roundTripSizes.values()].map(({ h }) => h),
  );
  const labelHeight = Math.max(
    roundTripHeight,
    ...edges.map(({ label }) =>
      label === undefined || label === "" ? 0 : wireLabelHeight(label),
    ),
  );
  const labeled = labelGap
    ? edges.flatMap((edge): LabeledLink[] => {
        const { from, to, label, merged } = edge;
        const size = roundTripSizes.get(edge.id);
        if (size !== undefined) return [{ from, to, width: size.w }];
        if (merged !== undefined || label === undefined || label === "")
          return [];
        if (edgeById.get(edge.id)?.invisible) return [];
        return [{ from, to, width: wireLabelWidth(label) }];
      })
    : [];
  const cycles = { found: false };
  layoutBox({
    box: root,
    context: {
      cycles,
      order: writtenNodes(chart),
      roundTripHeight,
      links,
      overrides,
      placed,
      spread,
      labelHeight,
      labeled,
      measureText,
    },
  });
  const leaves: InnerLeaf[] = [];
  const boxes: Array<PlacedGroup> = [];
  /** ノードの上に空けた場所 */
  const reserved: Array<Rect & { id: string }> = [];
  const walk = ({
    box,
    origin,
  }: {
    box: ViewBox;
    origin: { ox: number; oy: number; ancestors: string[] };
  }): void => {
    const { ox, oy, ancestors } = origin;
    for (const local of placed.get(box.id) ?? []) {
      const x = ox + local.x;
      const y = oy + local.y;
      const item = local.item;
      if (item.kind === "leaf") {
        if (item.above > 0)
          reserved.push({
            id: `${item.id}::above`,
            x: x + item.aside,
            y,
            w: item.w - item.aside * 2,
            h: item.above,
          });
        const { x: left, y: top } = leafInset(item);
        const rect: Rect = {
          x: x + left,
          y: y + top,
          w: item.outline?.rect.w ?? item.w - item.aside * 2,
          h: item.outline?.rect.h ?? item.h - item.above,
        };
        if (item.outline !== undefined)
          reserved.push(
            ...markRectsOf({
              node: { shape: item.outline.shape, w: rect.w, h: rect.h },
              marks: item.outline.marks,
            }).map((...[mark, index]) => ({
              ...mark,
              id: `${item.id}::mark-${String(index)}`,
              x: rect.x + mark.x,
              y: rect.y + mark.y,
            })),
          );
        leaves.push({
          id: item.id,
          ...rect,
          lines: item.lines,
          faded: item.faded,
          ancestors,
          collapsed: item.collapsed,
          title: item.label,
          ...outlineFieldOf(item.outline),
        });
      } else {
        boxes.push({
          id: item.id,
          title: item.title,
          x,
          y,
          w: item.w,
          h: item.h,
          ancestors,
          collapsed: false,
          faded: false,
          titleHeight: item.titleHeight,
        });
        walk({
          box: item,
          origin: { ox: x, oy: y, ancestors: [item.id, ...ancestors] },
        });
      }
    }
  };
  const margin = MAP_LAYOUT.margin;
  walk({ box: root, origin: { ox: margin, oy: margin, ancestors: [] } });
  const nodeById = new Map(chart.nodes.map((node) => [node.id, node]));
  // 見えない線（`~~~`）は段と並びにだけ使用し、経路を引かない
  const shown = edges.filter(
    (edge) => edge.merged !== undefined || !edgeById.get(edge.id)?.invisible,
  );
  const viewWireOf = new Map(edges.map((edge) => [edge.id, edge]));
  /** 線の端のノードかグループの矩形 */
  const rectOf = (id: string): Rect =>
    defined([...leaves, ...boxes].find((rect) => rect.id === id));
  const roundTripOf = (id: string): RoundTrip | undefined => {
    const members = viewWireOf.get(id)?.members;
    return members === undefined
      ? undefined
      : {
          members,
          ...roundTripLabelOf({
            members,
            measureText,
            directionOf: ({ from, to, both }) =>
              wireDirectionOf({ from: rectOf(from), to: rectOf(to), both }),
          }),
        };
  };
  const wires = routeEdges({
    leaves,
    boxes,
    options: {
      edges: shown,
      overrides,
      reserved,
      crossCost: cycles.found ? MAP_LAYOUT.crossCost : 0,
    },
  }).map((wire) => {
    const { arrow, both, ends } = sourceEdgeOf({ chart, wire });
    return {
      ...wire,
      arrow,
      both,
      ...(ends === undefined ? {} : { ends }),
      ...pairedFields({
        wire: defined(viewWireOf.get(wire.id)),
        ends,
        roundTrip: roundTripOf(wire.id),
      }),
    };
  });
  const nodes: PlacedNode[] = [];
  const groups: PlacedGroup[] = [...boxes];
  const groupParent = new Map(
    chart.groups.map((group) => [group.id, group.parent]),
  );
  /** グループの中（入れ子のグループの中を含む）のノードの数 */
  const countIn = (id: string): number =>
    chart.nodes.filter((item) => {
      for (let at = item.parent; at !== undefined; at = groupParent.get(at))
        if (at === id) return true;
      return false;
    }).length;
  for (const leaf of leaves) {
    const { collapsed, title, ...node } = leaf;
    if (collapsed)
      groups.push({
        id: node.id,
        title,
        x: node.x,
        y: node.y,
        w: node.w,
        h: node.h,
        ancestors: node.ancestors,
        collapsed: true,
        faded: node.faded,
        titleHeight: MAP_LAYOUT.groupTitle,
        count: countIn(node.id),
      });
    else {
      nodes.push({
        ...node,
        label: title,
        ...placedNodeExtras(nodeById.get(node.id)),
      });
    }
  }
  return {
    width: root.w + margin * 2,
    height: root.h + margin * 2,
    nodes,
    groups,
    wires,
  };
};

/** 線の縦か横の区間 1 つ（`axis` は区間が伸びる向き。0 は横、1 は縦） */
type Segment = {
  wire: number;
  index: number;
  axis: 0 | 1;
  /** 区間と直角の向きの座標（縦の区間は x、横の区間は y） */
  at: number;
  low: number;
  high: number;
};

/** 同じ向きで同じ直線の上にあり、範囲が重なる区間の束 */
type Bundle = {
  axis: 0 | 1;
  at: number;
  low: number;
  high: number;
  members: Segment[];
};

const pointKey = (point: [number, number]): string =>
  `${String(point[0])},${String(point[1])}`;

/** 線の端の点ごとの、その点を端に持つ線の本数 */
const endCountsOf = (wires: PlacedWire[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const wire of wires) {
    for (const point of [wire.points[0], wire.points.at(-1)]) {
      if (point === undefined) continue;
      const key = pointKey(point);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
};

/** 2 点の間の縦か横の区間（斜め・長さ 0 は undefined） */
const segmentOf = ({
  segment: [p, q],
  at,
}: {
  segment: [[number, number], [number, number]];
  at: { wire: number; index: number };
}): Segment | undefined => {
  if (p[0] === q[0] && p[1] === q[1]) return undefined;
  if (p[1] !== q[1] && p[0] !== q[0]) return undefined;
  const axis = p[1] === q[1] ? 0 : 1;
  return {
    ...at,
    axis,
    at: axis === 0 ? p[1] : p[0],
    low: Math.min(p[axis], q[axis]),
    high: Math.max(p[axis], q[axis]),
  };
};

/** 区間が、ほかの線と同じ点から出る・入る線の端の区間か（`spreadWireEnds` で並べた端は同じ点を持たないため、並べられなかった端だけが当たる） */
const isSharedEnd = ({
  points,
  context,
}: {
  points: Array<[number, number]>;
  context: { index: number; shared: Map<string, number> };
}): boolean => {
  const { index, shared } = context;
  const ends = [
    index === 0 ? points[0] : undefined,
    index === points.length - 2 ? points.at(-1) : undefined,
  ];
  return ends.some(
    (end) => end !== undefined && (shared.get(pointKey(end)) ?? 0) > 1,
  );
};

/** 線の縦と横の区間（同じ点から出る・入る線の端の区間を除く） */
const segmentsOf = (wires: PlacedWire[]): Segment[] => {
  const shared = endCountsOf(wires);
  return wires.flatMap((...[{ points }, wire]) =>
    points.slice(1).flatMap((...[q, index]) => {
      if (isSharedEnd({ points, context: { index, shared } })) return [];
      const segment = segmentOf({
        segment: [defined(points[index]), q],
        at: {
          wire,
          index,
        },
      });
      return segment ? [segment] : [];
    }),
  );
};

/** 区間を、同じ向き・同じ直線ごとに範囲が重なる束にまとめる（2 本以上の線を持つ束だけ） */
const bundlesOf = (segments: Segment[]): Bundle[] => {
  const lines = new Map<string, Segment[]>();
  for (const segment of segments) {
    const key = `${String(segment.axis)}:${String(segment.at)}`;
    lines.set(key, [...(lines.get(key) ?? []), segment]);
  }
  const bundles: Bundle[] = [];
  for (const list of lines.values()) {
    const sorted = [...list].sort((...[a, b]) => a.low - b.low);
    let current: Bundle | undefined;
    for (const segment of sorted) {
      if (current && segment.low < current.high) {
        current.members.push(segment);
        current.high = Math.max(current.high, segment.high);
        continue;
      }
      current = { ...segment, members: [segment] };
      bundles.push(current);
    }
  }
  return bundles.filter(
    (bundle) => new Set(bundle.members.map((member) => member.wire)).size > 1,
  );
};

/** 矩形が束のどちら側にあるか（束の範囲にかからなければ undefined） */
const sideOf = ({
  bundle,
  rect,
}: {
  bundle: Bundle;
  rect: Rect;
}): { side: "low" | "high"; edge: number } | undefined => {
  const vertical = bundle.axis === 1;
  const along = vertical ? rect.y : rect.x;
  const length = vertical ? rect.h : rect.w;
  if (along >= bundle.high || along + length <= bundle.low) return undefined;
  const start = vertical ? rect.x : rect.y;
  const size = vertical ? rect.w : rect.h;
  if (start + size <= bundle.at) return { side: "low", edge: start + size };
  if (start >= bundle.at) return { side: "high", edge: start };
  return undefined;
};

/** 束の両側の矩形（束の線の端点とその祖先を除き、clearance を含める）の間の通り道 */
const corridorOf = ({
  bundle,
  context,
}: {
  bundle: Bundle;
  context: { rects: Array<Rect & { id: string }>; skipped: Set<string> };
}): { low: number | undefined; high: number | undefined } => {
  const m = MAP_LAYOUT.clearance;
  const sides = context.rects
    .filter((rect) => !context.skipped.has(rect.id))
    .flatMap((rect) => sideOf({ bundle, rect }) ?? []);
  const lows = sides.filter((s) => s.side === "low").map((s) => s.edge + m);
  const highs = sides.filter((s) => s.side === "high").map((s) => s.edge - m);
  return {
    low: lows.length > 0 ? Math.max(...lows) : undefined,
    high: highs.length > 0 ? Math.min(...highs) : undefined,
  };
};

/** 束の線を並べる最初の座標と、通り道に足りない幅 */
const placeBundle = ({
  bundle,
  corridor,
}: {
  bundle: Bundle;
  corridor: { low: number | undefined; high: number | undefined };
}): { first: number; lack: number } => {
  const width =
    MAP_LAYOUT.wireGap * (new Set(bundle.members.map((m) => m.wire)).size - 1);
  const { low, high } = corridor;
  if (low !== undefined && high !== undefined)
    return {
      first: (low + high) / 2 - width / 2,
      lack: Math.max(0, width - (high - low)),
    };
  // 片側にだけ矩形があるときは、矩形のある側から遠ざかる向きへ並べる
  if (low !== undefined) return { first: Math.max(bundle.at, low), lack: 0 };
  if (high !== undefined)
    return { first: Math.min(bundle.at, high) - width, lack: 0 };
  return { first: bundle.at - width / 2, lack: 0 };
};

/** ずらした線の端点を元の位置に戻し、端点から区間の向きへ clearance 進んだ点で折って、ずらした区間へつなぐ */
const keepEnd = ({
  points,
  original,
}: {
  points: Array<[number, number]>;
  original: { end: [number, number]; next: [number, number] };
}): Array<[number, number]> => {
  const { end, next } = original;
  const moved: [number, number] = defined(points[0]);
  if (moved[0] === end[0] && moved[1] === end[1]) return points;
  // 端点を含む区間が伸びる向き（0 は横、1 は縦）と、端点から離れる向き
  const axis = end[1] === next[1] ? 0 : 1;
  const sign = Math.sign(next[axis] - end[axis]) || 1;
  // 区間が clearance 以下の長さなら、区間の中ほどで折る
  const length = Math.abs(next[axis] - end[axis]);
  const step =
    length > MAP_LAYOUT.clearance ? MAP_LAYOUT.clearance : length / 2;
  const bend: [number, number] = [end[0], end[1]];
  bend[axis] += sign * step;
  const shifted: [number, number] = [moved[0], moved[1]];
  shifted[axis] = bend[axis];
  return [[end[0], end[1]], bend, shifted, ...points.slice(1)];
};

/** 線の始点と終点を元の位置に保つ */
const keepEnds = ({
  wire,
  original,
}: {
  wire: PlacedWire;
  original: Array<[number, number]>;
}): PlacedWire => {
  const first = original[0];
  const second = original[1];
  const last = original.at(-1);
  const beforeLast = original.at(-2);
  if (!first || !second || !last || !beforeLast) return wire;
  const head = keepEnd({
    points: wire.points,
    original: { end: first, next: second },
  });
  const tail = keepEnd({
    points: [...head].reverse(),
    original: { end: last, next: beforeLast },
  });
  return { ...wire, points: tail.reverse() };
};

/** 同じ向きで同じ直線の上に重なる区間を持つ線を、区間と直角の向きに wireGap ずつずらして並べ、両側の矩形の間に収まらないときに広げる幅を返す */
export const separateWires = (
  layout: MapLayout,
): { wires: PlacedWire[]; crowded: number } => {
  const wires = layout.wires.map((wire) => ({
    ...wire,
    points: wire.points.map((point): [number, number] => [point[0], point[1]]),
  }));
  const rects = [...layout.nodes, ...layout.groups];
  const ancestorsOf = new Map(rects.map((rect) => [rect.id, rect.ancestors]));
  let crowded = 0;
  for (const bundle of bundlesOf(segmentsOf(wires))) {
    const skipped = new Set(
      bundle.members.flatMap((member) => {
        const wire: PlacedWire = defined(wires[member.wire]);
        return [wire.from, wire.to].flatMap((id) => [
          id,
          ...(ancestorsOf.get(id) ?? []),
        ]);
      }),
    );
    // 束の直線を中に持つグループは通り道の側にしない
    const sides = rects.filter((rect) => {
      const start = bundle.axis === 0 ? rect.y : rect.x;
      const size = bundle.axis === 0 ? rect.h : rect.w;
      return !(start < bundle.at && bundle.at < start + size);
    });
    const { first, lack } = placeBundle({
      bundle,
      corridor: corridorOf({ bundle, context: { rects: sides, skipped } }),
    });
    crowded = Math.max(crowded, lack);
    const order = [
      ...new Set(bundle.members.map((member) => member.wire)),
    ].sort((...[a, b]) => a - b);
    const cross = bundle.axis === 0 ? 1 : 0;
    for (const member of bundle.members) {
      const value = first + order.indexOf(member.wire) * MAP_LAYOUT.wireGap;
      const points = defined(wires[member.wire]).points;
      defined(points[member.index])[cross] = value;
      defined(points[member.index + 1])[cross] = value;
    }
  }
  return {
    wires: wires.map((...[wire, k]) =>
      keepEnds({ wire, original: defined(layout.wires[k]).points }),
    ),
    crowded,
  };
};

type WireEnd = {
  wire: number;
  head: boolean;
  /** 辺に沿う向き（0 は横の辺で x、1 は縦の辺で y） */
  axis: 0 | 1;
  /** 線の向こう側の点の、辺に沿った座標 */
  order: number;
};

/** 端の点を辺に持つノードの、辺に沿った始点と長さ（見つからなければ undefined） */
const sideSpanOf = ({
  nodes,
  end,
  axis,
}: {
  nodes: MapLayout["nodes"];
  end: [number, number];
  axis: 0 | 1;
}): { start: number; length: number } | undefined => {
  const cross = axis === 0 ? 1 : 0;
  const node = nodes.find((rect) => {
    const start = axis === 0 ? rect.x : rect.y;
    const length = axis === 0 ? rect.w : rect.h;
    const edgeStart = cross === 1 ? rect.y : rect.x;
    const edgeSize = cross === 1 ? rect.h : rect.w;
    const onEdge =
      end[cross] === edgeStart || end[cross] === edgeStart + edgeSize;
    return onEdge && end[axis] >= start && end[axis] <= start + length;
  });
  if (!node) return undefined;
  return axis === 0
    ? { start: node.x, length: node.w }
    : { start: node.y, length: node.h };
};

/** 端（と、2 点だけの線は中ほどで折った端の側）を、辺に沿って target へ動かす */
const moveEnd = ({
  points,
  end,
}: {
  points: Array<[number, number]>;
  end: { head: boolean; axis: 0 | 1; target: number };
}): Array<[number, number]> => {
  const { head, axis, target } = end;
  const ordered = head ? points : [...points].reverse();
  const first = defined(ordered[0]);
  const second = defined(ordered[1]);
  if (ordered.length === 2) {
    const cross = axis === 0 ? 1 : 0;
    const middle = (first[cross] + second[cross]) / 2;
    const bendNear: [number, number] = [first[0], first[1]];
    bendNear[axis] = target;
    bendNear[cross] = middle;
    const bendFar: [number, number] = [second[0], second[1]];
    bendFar[cross] = middle;
    const moved: [number, number] = [first[0], first[1]];
    moved[axis] = target;
    const result: Array<[number, number]> = [moved, bendNear, bendFar, second];
    return head ? result : result.reverse();
  }
  const result = ordered.map((point): [number, number] => [point[0], point[1]]);
  defined(result[0])[axis] = target;
  defined(result[1])[axis] = target;
  return head ? result : result.reverse();
};

/** 線の端の向こう側の点（3 つ目の点、無ければもう片方の端） */
const farPointOf = ({
  points,
  head,
}: {
  points: Array<[number, number]>;
  head: boolean;
}): [number, number] => {
  if (points.length >= 3) return defined(head ? points[2] : points.at(-3));
  return defined(head ? points.at(-1) : points[0]);
};

/** 線の両端を、端の点と辺の向きごとに集める */
const wireEndGroups = (wires: PlacedWire[]): WireEnd[][] => {
  const groups = new Map<string, WireEnd[]>();
  wires.forEach((...[{ points }, wire]) => {
    if (points.length < 2) return;
    for (const head of [true, false]) {
      const end = defined(head ? points[0] : points.at(-1));
      const next = defined(head ? points[1] : points.at(-2));
      if (end[0] === next[0] && end[1] === next[1]) continue;
      // 端の区間が縦なら横の辺（x に沿って並べる）、横なら縦の辺
      const axis: 0 | 1 = end[0] === next[0] ? 0 : 1;
      const order = farPointOf({ points, head })[axis];
      const key = `${String(Math.round(end[0]))},${String(Math.round(end[1]))}:${String(axis)}`;
      groups.set(key, [
        ...(groups.get(key) ?? []),
        { wire, head, axis, order },
      ]);
    }
  });
  return [...groups.values()];
};

/** 並べた端の位置。`wireGap` の間隔が辺に収まらないときは、辺の長さを端の数で等分した位置 */
const endTargetOf = ({
  origin,
  span,
  index,
  count,
}: {
  origin: number;
  span: { start: number; length: number } | undefined;
  index: number;
  count: number;
}): number => {
  const gap = MAP_LAYOUT.wireGap;
  if (span !== undefined && gap * count > span.length)
    return span.start + (span.length * (index + 0.5)) / count;
  return origin + (index - (count - 1) / 2) * gap;
};

/** 同じノードの同じ辺の同じ点に出入りする 2 本以上の線の端を、向こう側の点の並びの順に wireGap 間隔で辺に沿って並べる（辺に収まらないときは辺の長さを等分する） */
export const spreadWireEnds = (layout: MapLayout): MapLayout["wires"] => {
  const wires = layout.wires.map((wire) => ({
    ...wire,
    points: wire.points.map((point): [number, number] => [point[0], point[1]]),
  }));
  for (const ends of wireEndGroups(wires)) {
    if (ends.length < 2) continue;
    const sorted = [...ends].sort((...[a, b]) => a.order - b.order);
    const first: WireEnd = defined(sorted[0]);
    const points = defined(wires[first.wire]).points;
    const origin = defined(first.head ? points[0] : points.at(-1));
    const span = sideSpanOf({
      nodes: layout.nodes,
      end: origin,
      axis: first.axis,
    });
    sorted.forEach((...[end, index]) => {
      const wire: PlacedWire = defined(wires[end.wire]);
      wire.points = moveEnd({
        points: wire.points,
        end: {
          head: end.head,
          axis: end.axis,
          target: endTargetOf({
            origin: origin[first.axis],
            span,
            index,
            count: sorted.length,
          }),
        },
      });
    });
  }
  return wires;
};
