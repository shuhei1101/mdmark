import type { ResolvedConfig, TooltipPlacement } from "../config.ts";
import {
  type AttachModal,
  attachDiagramSteps,
  DIAGRAM_REDRAW_EVENT,
  type DiagramHeightRecord,
} from "../diagram/diagram.interact.ts";
import { renderDiagramFrame } from "../diagram/diagram.part.ts";
import { notifyDiagramMove } from "../diagram/label-overflow.interact.ts";
import { type ResolveIdLink, sanitizeValueHtml } from "../render/sanitize.ts";
import { toSingleLineLabel } from "../shared/label-lines.logic.ts";
import {
  type LayoutSteps,
  runLayoutSteps,
} from "../shared/layout-steps.logic.ts";
import { defined, isRecord } from "../shared/narrow.logic.ts";
import { DRAG_THRESHOLD, zoomControlOf } from "../shared/zoom.interact.ts";
import { linkAnnotationOwners, readMapAnnotations } from "./annotations.ts";
import {
  attachBand,
  type BandHandle,
  type BandStep,
  createFollow,
} from "./band.ts";
import {
  type MapChange,
  type MapData,
  type MapStep,
  noteTexts,
  parseMapData,
} from "./data.ts";
import {
  applyWireShifts,
  KEY_MOVE_PX,
  KEY_MOVE_PX_LARGE,
  moveByKey,
  nearestSegment,
  resizeByKey,
  startDrag,
} from "./drag.ts";
import { attachMapExport } from "./export.ts";
import {
  type Flowchart,
  mapLinkProblems,
  parseFlowchart,
} from "./flowchart.ts";
import {
  type FlowchartRules,
  LABEL_METRICS,
  layoutMap,
  leafHeight,
  MAP_LAYOUT,
  type MapLayout,
  type MapOverride,
  type MeasureText,
  type PlacedWire,
  separateWires,
  spreadWireEnds,
} from "./layout.ts";
import { attachMapList, flowListItems } from "./list.ts";
import {
  MAP_DECISION_SUFFIX,
  type MapFlowArgs,
  type MapMermaidStyles,
  type MapPacketMark,
  type MapPart,
  renderMapFlow,
  renderMapPackets,
  selectableName,
  wireLookOf,
} from "./map.part.ts";
import { attachToOutlines } from "./node-outline.ts";
import { drawnWireOf } from "./round-trip.ts";
import type { MapArgs, MapKind, MapLine } from "./spec.ts";
import {
  applyMapSpec,
  emptyMapState,
  type MapSpec,
  type MapState,
  mapHeightRecord,
  mapStatesOr,
  readMapState,
  writeMapState,
} from "./state.ts";
import { drawnLinesOf } from "./wrapped-lines.ts";

/** 強調するときに map-dim を付ける要素のセレクター（ノード・線・ラベル・ライフライン） */
export const DIM_SELECTOR =
  ".mdmark-diagram-node, .mdmark-diagram-wire, .mdmark-diagram-label, .mdmark-diagram-lifeline";

/** ノードとグループの、今の図での場所 */
export type MapItemPlace =
  /** 描いている */
  | { kind: "shown" }
  /** 閉じたグループの中にある（`group` は、描いている最も外の閉じたグループの ID） */
  | { kind: "inside"; group: string }
  /** 中へ入ったグループの外にあり、描いていない */
  | { kind: "outside" }
  /** 図のデータに無い */
  | { kind: "unknown" };

/** ノードかグループの ID から、今の図での場所を返却する関数 */
export type LocateMapItem = (id: string) => MapItemPlace;

/** attachMapFlow の戻り値 */
export type MapFlowHandle = {
  /** ノードかグループの、今の図での場所を返却する */
  locate: LocateMapItem;
  /** 外から強調を当てる（シーケンス図の再生） */
  focus: (target: { nodes: string[]; wires: string[] }) => void;
  /** 外から当てた強調を解く */
  clearFocus: () => void;
  /** ノードの中心へ表示する枠をスクロールする（シーケンス図の再生を自動で進めている間） */
  follow: (nodes: string[]) => void;
  /** 読者が触って止めたスクロールを再開する */
  resumeFollow: () => void;
  /** 時計・観察・操作を外す */
  destroy: () => void;
};

/** 構成図の描画と操作に、ER 図・状態遷移図が追加する処理（attachMapFlow の extension） */
export type MapFlowExtension = {
  /** parseFlowchart の代わりに配置するノード・グループ・線 */
  chart: Flowchart;
  /** 補足の layout の前に重ねる配置の上書き（ノードの幅・大きさ・上に空ける高さ） */
  overrides?: (view: {
    collapsed: ReadonlySet<string>;
    /** 補足の layout の width を持つ ID から幅 */
    widths: Record<string, number>;
    /** layoutMap に指定するのと同じ、名前の 1 行の幅を測る関数 */
    measureText: MeasureText;
    /** 種類の行の文字の 1 行の幅を測る関数 */
    measureLabel: MeasureText;
  }) => Record<string, MapOverride>;
  /** 描いた図の文字を測り、配置し直すなら `true` を返却する */
  measure?: (figure: HTMLElement) => boolean;
  /** `measure` が保った結果を捨てる */
  forget?: () => void;
  /** 名前の行の高さを `overrides` が決めるノードか */
  nameRow?: (id: string) => boolean;
  /** 押してもノードを選ばず、リンク先も開かない要素のセレクター */
  passive?: string;
  /** 補足の walkthroughs の代わりに帯で進める手順 */
  walkthroughs?: MapStep[] | undefined;
  /** 帯のモード（既定 walkthrough） */
  bandMode?: "walkthrough" | "playback";
  /** 再生で進める単位（既定 message） */
  bandUnit?: "message" | "transition" | "relation";
  /** 全て閉じるで閉じる、グループのほかの ID（ER 図のテーブル） */
  collapsibles?: string[];
  /** 自動配置の後に、線の経路を引き直す */
  rewire?: (args: {
    layout: MapLayout;
    view: { collapsed: string[] };
  }) => MapLayout["wires"];
  /** renderMapFlow の代わりに図の中身を描く部品 */
  render?: (args: MapFlowArgs) => MapPart;
  /** 強調を当てた後に呼ぶ（行が増える関連のマーカー・同じ状態への遷移を描き直す） */
  afterRender?: (args: {
    figure: HTMLElement;
    layout: MapLayout;
    view: { selected: Set<string>; step: number | undefined };
  }) => void;
  /** 選んだノードから残すノードと線（undefined なら構成図の選び方） */
  selectionOf?: (
    selected: Set<string>,
  ) => { nodes: Set<string>; wires: Set<string> } | undefined;
  /** 閉じたグループの名前の後ろの文字 */
  collapsedTag?: (groupId: string) => string | undefined;
  /** 設定の map.kinds に重ねるノードの種類 */
  kinds?: Record<string, MapKind> | undefined;
  /** 設定の map.lines に重ねる線の種類 */
  lines?: Record<string, MapLine> | undefined;
  /** 印に title が無いときの図の枠のタイトル */
  title?: string | undefined;
  /** 選べるノードか（undefined なら全てのノードを選べる） */
  selectable?: ((id: string) => boolean) | undefined;
  /** 線ごとのデータの印の向き（undefined なら線の元から先。both の線は両向き） */
  packetDirection?: ((wireId: string) => "forward" | "backward") | undefined;
  /** 左右に並べる箱の段の間を、線のラベルの幅に合わせて広げるか（省くと広げる） */
  labelGap?: boolean | undefined;
};

/** 全画面のモーダルに複製した図と、元の図で読み取った定義 */
type ModalFlow = {
  figure: HTMLElement;
  index: number;
  chart: Flowchart;
  data: MapData;
};

/** 1 つのノードと、そのノードの線と相手のノード */
export const neighborKept = ({
  edges,
  id,
}: {
  edges: Array<{ id: string; from: string; to: string }>;
  id: string;
}): { nodes: Set<string>; wires: Set<string> } => {
  const near = edges.filter((edge) => edge.from === id || edge.to === id);
  return {
    nodes: new Set([id, ...near.flatMap((edge) => [edge.from, edge.to])]),
    wires: new Set(near.map((edge) => edge.id)),
  };
};

/** 2 つのノードをつなぐ最短の経路に乗る全てのノードと線（つながらなければ 2 つのノードだけ） */
export const shortestPathKept = ({
  edges,
  ends,
}: {
  edges: Array<{ id: string; from: string; to: string }>;
  ends: [string, string];
}): { nodes: Set<string>; wires: Set<string> } => {
  const distances = (start: string): Map<string, number> => {
    const dist = new Map([[start, 0]]);
    const queue = [start];
    for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
      const base = dist.get(at) ?? 0;
      for (const edge of edges) {
        const next =
          edge.from === at ? edge.to : edge.to === at ? edge.from : undefined;
        if (next !== undefined && !dist.has(next)) {
          dist.set(next, base + 1);
          queue.push(next);
        }
      }
    }
    return dist;
  };
  const [a, b] = ends;
  const fromA = distances(a);
  const fromB = distances(b);
  const total = fromA.get(b);
  const nodes = new Set([a, b]);
  const wires = new Set<string>();
  if (total === undefined) return { nodes, wires };
  for (const edge of edges) {
    for (const [u, v] of [
      [edge.from, edge.to],
      [edge.to, edge.from],
    ] as const) {
      const du = fromA.get(u);
      const dv = fromB.get(v);
      if (du === undefined || dv === undefined || du + 1 + dv !== total)
        continue;
      nodes.add(u);
      nodes.add(v);
      wires.add(edge.id);
    }
  }
  return { nodes, wires };
};

/** ID ごとの値を、`key` の上書きにして重ねる */
const withValues = <K extends "size" | "titleLines" | "minSize" | "pos">({
  overrides,
  key,
  values,
}: {
  overrides: Record<string, MapOverride>;
  key: K;
  values: Record<string, NonNullable<MapOverride[K]>>;
}): void => {
  for (const [id, value] of Object.entries(values))
    overrides[id] = { ...overrides[id], [key]: value };
};

/** 補足の layout と状態から、ID ごとの配置の上書きを作る */
const overridesOf = ({
  data,
  state,
  measured,
}: {
  data: MapData;
  state: MapState;
  measured: {
    sizes: Record<string, { w: number; h: number }>;
    /** 描いて測った、開いたグループの改行を持つタイトルの行の数 */
    titleLines: Record<string, number>;
    base?: Record<string, MapOverride> | undefined;
  };
}): Record<string, MapOverride> => {
  const { sizes, titleLines, base = {} } = measured;
  const overrides: Record<string, MapOverride> = { ...base };
  for (const [id, entry] of Object.entries(data.layout)) {
    overrides[id] = {
      ...overrides[id],
      align: entry.align,
      order: entry.order,
      pos: entry.pos,
      width: entry.width ?? overrides[id]?.width,
      justify: entry.justify,
      ends: entry.ends,
      via: entry.via,
    };
  }
  withValues({ overrides, key: "pos", values: state.positions });
  withValues({ overrides, key: "size", values: sizes });
  withValues({ overrides, key: "titleLines", values: titleLines });
  withValues({ overrides, key: "minSize", values: state.groupSizes });
  return overrides;
};

/** 種類の行の文字の大きさと太さ（CSS の、map の図の `.mdmark-diagram-node-kind`） */
const KIND_TEXT = { size: 11, weight: 400 } as const;

/** 範囲の書体と、指定した文字の大きさ・太さで 1 行の幅を canvas で測る関数（同じ文字の列は覚えて使い回す）と、覚えた幅を測り直して変わったかを返す関数 */
const textMeasurerOf = ({
  range,
  text: { size, weight },
}: {
  range: HTMLElement;
  text: { size: number; weight: number };
}): { measureText: MeasureText; remeasure: () => boolean } => {
  const context = document.createElement("canvas").getContext("2d");
  if (!context)
    throw new Error("名前の幅を測る canvas の 2D の描画を使えません");
  /** 範囲の書体を canvas の書体にする */
  const readFont = (): void => {
    context.font = `${String(weight)} ${String(size)}px ${getComputedStyle(range).fontFamily}`;
  };
  let widths = new Map<string, number>();
  readFont();
  return {
    measureText: (text) => {
      const known = widths.get(text);
      if (known !== undefined) return known;
      const width = context.measureText(text).width;
      widths.set(text, width);
      return width;
    },
    remeasure: () => {
      const before = widths;
      widths = new Map();
      readFont();
      return [...before].some(
        ([text, width]) => context.measureText(text).width !== width,
      );
    },
  };
};

/** グループのタイトルの行の、説明のマーカー（24px）とタイトルとの間（2px）の幅 */
const GROUP_MARK_ASIDE = 26;

/** 説明か注記のマーカーを、タイトルの右に置くグループ（`hints` がオフなら無い） */
const markedGroupsOf = ({
  chart,
  notes,
  annotations,
  hints,
}: {
  hints: boolean;
  chart: Flowchart;
  notes: Record<string, string>;
  annotations: Record<string, readonly unknown[]>;
}): string[] =>
  chart.groups
    .map((group) => group.id)
    .filter(
      (id) =>
        hints &&
        ((notes[id] ?? "") !== "" || (annotations[id]?.length ?? 0) > 0),
    );

/** 説明のマーカーを持つグループの、タイトルの行に置く幅へマーカーの幅を足す */
const withTitleMarks = ({
  marked,
  base,
}: {
  marked: string[];
  base: Record<string, MapOverride> | undefined;
}): Record<string, MapOverride> => {
  const merged: Record<string, MapOverride> = { ...base };
  for (const id of marked)
    merged[id] = {
      ...merged[id],
      titleAside: (merged[id]?.titleAside ?? 0) + GROUP_MARK_ASIDE,
    };
  return merged;
};

/** ノードの ID ごとの、説明のマーカーと変更のバッジ（どちらも無いノードは入れない） */
export const nodeMarksOf = ({
  chart,
  changes,
  notes,
  annotations,
  hints,
}: {
  chart: Flowchart;
  changes: Record<string, MapChange>;
  notes: Record<string, string>;
  annotations: Record<string, readonly unknown[]>;
  /** 説明のマーカーを出すか */
  hints: boolean;
}): FlowchartRules["marks"] =>
  Object.fromEntries(
    chart.nodes.flatMap(({ id }) => {
      const info =
        hints &&
        ((notes[id] ?? "") !== "" || (annotations[id]?.length ?? 0) > 0);
      const badge = changes[id] !== undefined;
      return info || badge ? [[id, { info, badge }] as const] : [];
    }),
  );

/** 構成図（`flowchart`）の、形状と往復の線の決まり。拡張を持つほかの種類の図は undefined */
const flowchartRulesOf = ({
  extension,
  chart,
  data,
  contents,
  shown,
}: {
  extension: MapFlowExtension | undefined;
  chart: Flowchart;
  data: MapData;
  /** 描いて測った、ノードの ID ごとの文字の範囲（測るたびに書き換える） */
  contents: FlowchartRules["contents"];
  shown: Parameters<typeof wireLookOf>[0] &
    Omit<Parameters<typeof nodeMarksOf>[0], "chart">;
}): FlowchartRules | undefined =>
  extension === undefined
    ? {
        contents,
        marks: nodeMarksOf({ chart, ...shown }),
        lookOf: wireLookOf(shown),
        apart: new Set(
          Object.entries(data.layout)
            .filter(
              ([, { ends, via }]) => ends !== undefined || via !== undefined,
            )
            .map(([id]) => id),
        ),
      }
    : undefined;

/** 線の端を、両端のノードの形状の輪郭につないだ線 */
export const attachedWires = ({
  layout,
  wires,
}: {
  layout: MapLayout;
  wires: PlacedWire[];
}): PlacedWire[] => {
  const outlines = new Map(
    layout.nodes.flatMap(({ id, x, y, w, h, outline }) =>
      outline === undefined
        ? []
        : [[id, { shape: outline.shape, x, y, w, h }] as const],
    ),
  );
  if (outlines.size === 0) return wires;
  return wires.map((wire) => {
    const from = outlines.get(wire.from);
    const to = outlines.get(wire.to);
    const { points } = wire;
    const head = attachToOutlines({ points, from, to: undefined });
    return {
      ...wire,
      points: attachToOutlines({ points, from, to }),
      firstSegment: points.length - head.length,
    };
  });
};

/** 拡張の上書きに、種類の形状が pill のノードの左の余白を重ねる */
const withPaddings = ({
  paddings,
  base,
}: {
  paddings: Record<string, MapOverride>;
  base: Record<string, MapOverride> | undefined;
}): Record<string, MapOverride> => {
  const merged: Record<string, MapOverride> = { ...base };
  for (const [id, padding] of Object.entries(paddings))
    merged[id] = { ...padding, ...merged[id] };
  return merged;
};

/** 種類の形状が pill のノードの、左の余白の上書き */
const pillPaddings = ({
  chart,
  kinds,
}: {
  chart: Flowchart;
  kinds: Record<string, MapKind>;
}): Record<string, MapOverride> =>
  Object.fromEntries(
    chart.nodes
      .filter((node) => {
        // 描く側と同じく、map.kinds にある最初のクラスの種類の形状で決める
        const name = node.classes.find((item) => item in kinds);
        return name !== undefined && kinds[name]?.shape === "pill";
      })
      .map((node) => [node.id, { padLeft: LABEL_METRICS.padPill }]),
  );

/** JSON のオブジェクトから、値が文字列のキーだけを取り出す */
const textRecordOf = (value: unknown): Record<string, string> =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).flatMap(([key, text]) =>
          typeof text === "string" ? [[key, text]] : [],
        ),
      )
    : {};

/** 範囲の `data-map-terms`（用語から描いた意味の HTML の JSON）を読み込む。HTML のまま配置するため、値の要素の他は取り除く。無ければ undefined */
export const termsOf = (
  range: HTMLElement,
): Record<string, string> | undefined => {
  const json = range.dataset["mapTerms"];
  if (json === undefined) return undefined;
  return Object.fromEntries(
    Object.entries(textRecordOf(JSON.parse(json))).map(([word, meaning]) => [
      word,
      sanitizeValueHtml(meaning),
    ]),
  );
};

/** 図の枠の図のツールチップを差し替え、ツールチップの操作を付け直させる */
export const replaceTips = ({
  figure,
  tips,
}: {
  figure: HTMLElement;
  tips: string;
}): void => {
  const box = figure.querySelector<HTMLElement>(".mdmark-diagram-box");
  if (!box) return;
  for (const tip of box.querySelectorAll(":scope > .mdmark-diagram-tip"))
    tip.remove();
  box.insertAdjacentHTML("beforeend", tips);
  figure.dispatchEvent(new Event(DIAGRAM_REDRAW_EVENT));
};

/** 強調するノードどうしの線 */
const wiresBetween = ({
  layout,
  nodes,
}: {
  layout: MapLayout;
  nodes: string[];
}): string[] => {
  const set = new Set(nodes);
  return layout.wires
    .filter((wire) => set.has(wire.from) && set.has(wire.to))
    .map((wire) => wire.id);
};

/** グループの親（無ければ undefined） */
const parentOf = ({
  chart,
  id,
}: {
  chart: Flowchart;
  id: string;
}): string | undefined =>
  chart.groups.find((group) => group.id === id)?.parent ?? undefined;

/** 図の枠の `id` の頭。全画面のモーダルの図は、元の図と描き直しても `id` が重ならない頭にする */
const frameIdOf = ({
  index,
  modal,
}: {
  index: number;
  modal: boolean;
}): string => (modal ? `map-${String(index)}-modal` : `map-${String(index)}`);

/** 絶対配置でなく、`display` が `none` でない子要素 */
const inFlowChildren = (element: HTMLElement): Element[] =>
  [...element.children].filter((child) => {
    const style = getComputedStyle(child);
    return (
      !["absolute", "fixed"].includes(style.position) &&
      style.display !== "none"
    );
  });

/**
 * ノードの中身が上下の余白と枠線の内側に入る高さから、ノードの高さを引いた量（px。配置の座標の単位）。
 * 中身の高さは、最初の子要素のマージンの上端から最後の子要素のマージンの下端までで、中身を上寄せにするノードも上下の中央に配置するノードも同じ量になる
 */
const contentOverflow = (element: HTMLElement): number => {
  const children = inFlowChildren(element);
  const first = children[0];
  const last = children.at(-1);
  if (!first || !last || element.offsetHeight === 0) return 0;
  const scale = element.getBoundingClientRect().height / element.offsetHeight;
  const top =
    first.getBoundingClientRect().top / scale -
    Number.parseFloat(getComputedStyle(first).marginTop);
  const bottom =
    last.getBoundingClientRect().bottom / scale +
    Number.parseFloat(getComputedStyle(last).marginBottom);
  const style = getComputedStyle(element);
  const frame = [
    style.paddingTop,
    style.paddingBottom,
    style.borderTopWidth,
    style.borderBottomWidth,
  ].reduce((...[sum, value]) => sum + Number.parseFloat(value), 0);
  return bottom - top + frame - element.offsetHeight;
};

/** ノードの種類の行・画像・名前・補足 */
const CONTENT_SELECTOR =
  ".mdmark-diagram-node-kind, .mdmark-diagram-node-img, .mdmark-diagram-node-name, .mdmark-diagram-node-sub";

/** 描いた種類の行と名前（と画像）の文字の範囲の大きさ（px。配置の座標の単位。描いていなければ `undefined`） */
const drawnContentOf = (
  element: HTMLElement,
): { w: number; h: number } | undefined => {
  const children = inFlowChildren(element).filter((child) =>
    child.matches(CONTENT_SELECTOR),
  );
  const first = children[0];
  const last = children.at(-1);
  if (!first || !last || element.offsetHeight === 0) return undefined;
  const scale = element.getBoundingClientRect().height / element.offsetHeight;
  const widthOf = (child: Element): number => {
    if (child.childNodes.length === 0)
      return child.getBoundingClientRect().width;
    const range = document.createRange();
    range.selectNodeContents(child);
    return range.getBoundingClientRect().width;
  };
  const height =
    last.getBoundingClientRect().bottom - first.getBoundingClientRect().top;
  return {
    w: Math.ceil(Math.max(...children.map(widthOf)) / scale),
    h: Math.ceil(height / scale),
  };
};

/** 描いた名前の行の数（名前の要素が無ければ 0） */
const drawnNameLines = (element: HTMLElement): number =>
  drawnTextLines({ element, selector: ".mdmark-diagram-node-name" });

/** 開いたグループの、タイトルの描いた行の数 */
const drawnTitleLines = (element: HTMLElement): number =>
  drawnTextLines({ element, selector: ".map-group-title" });

/** タイトルの行の数か、輪郭で描くノードの文字の範囲を配置に合わせるための、計測と再配置の回数の上限（見積もりとの違いと、折り返して幅が狭くなった後の行の数の増加の 2 回に、1 回の余裕を加えた値） */
const MEASURE_LIMIT = 3;

/** 要素の中の文字の描いた行の数（文字の要素が無ければ 0） */
export const drawnTextLines = ({
  element,
  selector,
}: {
  element: HTMLElement;
  selector: string;
}): number => {
  const text = element.querySelector<HTMLElement>(selector);
  return text ? drawnLinesOf({ box: element, text }) : 0;
};

/** 描いた中身から決めたノードの高さ。中身が上下の余白の内側に入る高さと、見積もりより多い行で描いた名前の行の数の高さのうち、大きい方（今の高さより低くしない） */
const measuredHeight = ({
  element,
  item,
}: {
  element: HTMLElement;
  item: { h: number; lines?: string[] };
}): number => {
  const fitted = item.h + Math.max(0, Math.ceil(contentOverflow(element)));
  const drawn = drawnNameLines(element);
  return item.lines && drawn > item.lines.length
    ? Math.max(fitted, leafHeight(drawn))
    : fitted;
};

/** 要素の大きさの変化を見る ResizeObserver（使えない環境では `undefined`） */
export const resizeObserverOf = (
  callback: () => void,
): ResizeObserver | undefined =>
  typeof ResizeObserver === "undefined"
    ? undefined
    : new ResizeObserver(callback);

/** 書体を読み込み終えると解決する Promise（`document.fonts` を持たない jsdom では `undefined`）。取得した時点でレイアウトの計算が起きるため、読み取りの工程で呼ぶ */
export const documentFontsReady = (): Promise<unknown> | undefined =>
  "fonts" in document ? document.fonts.ready : undefined;

/** 動きを減らす設定か */
export const prefersReducedMotion = (): boolean =>
  typeof matchMedia !== "undefined" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 範囲の図の番号・Mermaid・補足を読む（拡張が読んだ図があればそれを使う） */
/** 補足の layout の collapsed と、Mermaid の `{ID}@{ view: collapsed }` の、閉じて始めるグループ */
const initialCollapsed = ({
  data,
  chart,
}: {
  data: MapData;
  chart: Flowchart;
}): string[] => [
  ...new Set([
    ...Object.entries(data.layout)
      .filter(([, entry]) => entry.collapsed === true)
      .map(([id]) => id),
    ...(chart.collapsed ?? []),
  ]),
];

/** Mermaid の色の線の番号を、記載順の線の ID に置き換える */
const mapStylesOf = (chart: Flowchart): MapMermaidStyles | undefined => {
  if (chart.styles === undefined) return undefined;
  const ids = chart.edges.map((edge) => edge.id);
  const wires: MapMermaidStyles["wires"] = {};
  for (const [index, style] of Object.entries(chart.styles.wires)) {
    const id = ids[Number(index)];
    if (id !== undefined) wires[id] = style;
  }
  return {
    nodes: chart.styles.nodes,
    wires,
    defaultWire: chart.styles.defaultWire,
  };
};

const readFlowRange = ({
  range,
  extension,
}: {
  range: HTMLElement;
  extension: MapFlowExtension | undefined;
}): { index: number; chart: Flowchart; data: MapData } => {
  const source = range.querySelector("code")?.textContent ?? "";
  return {
    index: Number(range.dataset["map"] ?? "1"),
    chart: extension?.chart ?? parseFlowchart(source),
    data: parseMapData(
      range.querySelector(".mdmark-map-data")?.textContent ?? undefined,
    ).data,
  };
};

/** 元の図の範囲か、全画面のモーダルに付け直すときは元の図で読み取った定義 */
const flowSourceOf = ({
  range,
  context,
}: {
  range: HTMLElement;
  context: {
    extension: MapFlowExtension | undefined;
    modal: ModalFlow | undefined;
  };
}): { index: number; chart: Flowchart; data: MapData } =>
  context.modal ?? readFlowRange({ range, extension: context.extension });

/** 全画面のモーダルに複製した図に、一覧の表示と書き出すボタンを付け直す */
const mountModalFrame = ({
  modal,
  listItems,
}: {
  modal: ModalFlow;
  listItems: Parameters<typeof attachMapList>[0]["options"]["items"];
}): {
  figure: HTMLElement;
  detachList: () => void;
  detachDiagrams: () => void;
  linkOwners: () => void;
} => {
  const { figure } = modal;
  const title = () =>
    figure.querySelector(".mdmark-diagram-title")?.textContent ?? undefined;
  const detachList = attachMapList({
    range: figure,
    options: {
      label: () => `${title() ?? ""}の一覧`,
      items: listItems,
    },
  });
  const detachExport = attachMapExport({
    range: figure,
    options: { index: modal.index, title },
  });
  return {
    figure,
    detachList: () => {
      detachList();
      detachExport();
    },
    detachDiagrams: () => undefined,
    linkOwners: () => undefined,
  };
};

/** 図の枠を描いて一覧の表示と拡大・縮小・全画面を付ける。全画面のモーダルに付け直すときは、複製した図をそのまま使う */
const mountFlowFrameSteps = function* ({
  range,
  context,
}: {
  range: HTMLElement;
  context: {
    modal: ModalFlow | undefined;
    frame: Parameters<typeof renderDiagramFrame>[0]["frame"];
    body: () => Parameters<typeof renderDiagramFrame>[0]["body"];
    listItems: Parameters<typeof attachMapList>[0]["options"]["items"];
    placement: TooltipPlacement;
    heightRecord: DiagramHeightRecord;
    attachModal: AttachModal;
  };
}): LayoutSteps<ReturnType<typeof mountModalFrame>> {
  const { modal } = context;
  if (modal) return mountModalFrame({ modal, listItems: context.listItems });
  range.innerHTML = renderDiagramFrame({
    frame: context.frame,
    body: context.body(),
  });
  const detachList = attachMapList({
    range,
    options: {
      label: () =>
        `${range.querySelector(".mdmark-diagram-title")?.textContent ?? ""}の一覧`,
      items: context.listItems,
    },
  });
  linkAnnotationOwners(range);
  const figure = range.querySelector<HTMLElement>("figure") as HTMLElement;
  const detachDiagrams = yield* attachDiagramSteps({
    root: range,
    figure,
    placement: context.placement,
    heightRecord: context.heightRecord,
    attachModal: context.attachModal,
  });
  return {
    figure,
    detachList,
    detachDiagrams,
    linkOwners: () => {
      linkAnnotationOwners(range);
    },
  };
};

/** 補足の layout の ID ごとの値（値を持たない ID は除く） */
const layoutValues = ({
  data,
  key,
}: {
  data: MapData;
  key: "line" | "color";
}): Record<string, string> =>
  Object.fromEntries(
    Object.entries(data.layout).flatMap(([id, entry]) => {
      const value = entry[key];
      return value === undefined ? [] : [[id, value]];
    }),
  );

/** 配置と選択を元に戻すボタンを押せないか（選択も動かした配置も無い） */
const resetDisabled = (state: MapState): boolean =>
  state.selected.length === 0 &&
  Object.keys(state.positions).length === 0 &&
  Object.keys(state.wireShifts).length === 0 &&
  Object.keys(state.groupSizes).length === 0;

/** 往復の線をまとめた線の ID ごとの、データの印を流す向き */
type WireFlows = Map<string, "forward" | "backward" | "both">;

/** 外から強調するノードと線（`flows` に無い線は、線の全ての向きに印を流す） */
type FlowFocus = { nodes: string[]; wires: string[]; flows?: WireFlows };

/** 選ぶ・強調するときに残すノードと線 */
type Kept = { nodes: Set<string>; wires: Set<string>; flows?: WireFlows };

/** 線を指している間はその線を、次に選択、次に外からの強調を残す */
const keptOf = ({
  layout,
  hovered,
  selected,
  focus,
  selectionOf,
}: {
  layout: MapLayout;
  hovered: string | undefined;
  selected: Set<string>;
  focus: FlowFocus | undefined;
  selectionOf: MapFlowExtension["selectionOf"];
}): Kept | undefined => {
  const pointed = layout.wires.find((wire) => wire.id === hovered);
  if (pointed)
    return {
      nodes: new Set([pointed.from, pointed.to]),
      wires: new Set([pointed.id]),
    };
  if (selected.size > 0)
    return selectionOf?.(selected) ?? selectedKept({ layout, selected });
  return focus === undefined
    ? undefined
    : {
        nodes: new Set(focus.nodes),
        wires: new Set(focus.wires),
        ...(focus.flows === undefined ? {} : { flows: focus.flows }),
      };
};

/** 選んだノードと、そのノードの線（1 つなら出入りする線、2 つ以上なら選んだノードどうしの線） */
const selectedKept = ({
  layout,
  selected,
}: {
  layout: MapLayout;
  selected: Set<string>;
}): Kept => ({
  nodes: selected,
  wires: new Set(
    layout.wires
      .filter((wire) =>
        selected.size === 1
          ? selected.has(wire.from) || selected.has(wire.to)
          : selected.has(wire.from) && selected.has(wire.to),
      )
      .map((wire) => wire.id),
  ),
});

/** ノードの要素に、選択と薄くするクラス・スクリーンリーダー向けの名前を当てる */
const emphasizeNodes = ({
  stage,
  context,
}: {
  stage: HTMLElement;
  context: { selected: Set<string>; kept: Kept | undefined };
}): void => {
  const { selected, kept } = context;
  for (const element of stage.querySelectorAll(
    ".mdmark-diagram-node[data-node]",
  )) {
    const id = element.getAttribute("data-node") ?? "";
    element.classList.toggle("is-selected", selected.has(id));
    // 選べるノードは、ノードの div に選んだかを付け、名前をノードを覆う押せる要素に付ける
    const focusable = element.querySelector(
      ":scope > .mdmark-diagram-node-hit",
    );
    if (focusable) {
      element.toggleAttribute("data-selected", selected.has(id));
      const name =
        element.querySelector(".mdmark-diagram-node-name")?.textContent ?? "";
      // 計画した変更のノードは、名前の末尾に変更の名前（バッジの文字）を保つ
      const change = element.querySelector(":scope > .mdmark-map-change");
      focusable.setAttribute(
        "aria-label",
        `${selectableName({ name: `${toSingleLineLabel(name)}${focusable.hasAttribute("data-decision") ? MAP_DECISION_SUFFIX : ""}`, selected: selected.has(id) })}${change === null ? "" : `、${change.textContent}`}`,
      );
    }
    element.classList.toggle(
      "map-dim",
      kept !== undefined && !kept.nodes.has(id),
    );
  }
};

/** 線とラベルの要素に、薄くするクラスを当てる */
const emphasizeWires = ({
  stage,
  kept,
}: {
  stage: HTMLElement;
  kept: Kept | undefined;
}): void => {
  for (const element of stage.querySelectorAll(
    ".mdmark-diagram-wire[data-wire], .mdmark-diagram-label[data-wire], [data-wire-mark]",
  )) {
    const id =
      element.getAttribute("data-wire") ??
      element.getAttribute("data-wire-mark") ??
      "";
    element.classList.toggle(
      "map-dim",
      kept !== undefined && !kept.wires.has(id),
    );
  }
};

/** キーで操作する要素（ノード・グループのタイトルの行の帯・線）と、フォーカスし直す要素のセレクタ */
type KeyTarget = {
  node?: string;
  group?: string;
  wire?: string;
  /** リンク先を持つノードか */
  linked?: boolean;
  selector: string;
};

/** キーで操作するノード。ノードの代わりに、リンク先を持つノードはリンク、持たないノードはノードを覆う押せる要素がフォーカスを受ける */
const nodeKeyTarget = (element: Element | undefined): KeyTarget | undefined => {
  const nodeElement = element?.closest(".mdmark-diagram-node[data-node]");
  const node = nodeElement?.getAttribute("data-node");
  if (!node) return undefined;
  const linked = nodeElement?.querySelector(".mdmark-diagram-node-link");
  const hit = nodeElement?.querySelector(":scope > .mdmark-diagram-node-hit");
  const selector = `[data-node="${CSS.escape(node)}"]`;
  const focusable = linked
    ? " .mdmark-diagram-node-link"
    : hit
      ? " > .mdmark-diagram-node-hit"
      : "";
  return {
    node,
    linked: linked !== null && linked !== undefined,
    selector: `${selector}${focusable}`,
  };
};

/** キーで操作するグループのタイトルの行の帯 */
const groupKeyTarget = (
  element: Element | undefined,
): KeyTarget | undefined => {
  const group = element
    ?.closest(".map-group-bar")
    ?.closest("[data-group]")
    ?.getAttribute("data-group");
  if (!group) return undefined;
  return {
    group,
    selector: `[data-group="${CSS.escape(group)}"] .map-group-bar`,
  };
};

/** キーで操作する線 */
const wireKeyTarget = (element: Element | undefined): KeyTarget | undefined => {
  const wire = element?.closest(".map-wire-hit")?.getAttribute("data-wire");
  if (!wire) return undefined;
  return {
    wire,
    selector: `.map-wire-hit[data-wire="${CSS.escape(wire)}"] [tabindex]`,
  };
};

/** キーで操作する要素 */
const keyTargetOf = (element: Element | undefined): KeyTarget | undefined =>
  nodeKeyTarget(element) ?? groupKeyTarget(element) ?? wireKeyTarget(element);

/** ドラッグを始める要素（ノード・線・グループのタイトルの行）。ボタンと名前と列の上では始めない */
const dragStartOf = (
  event: PointerEvent,
):
  | { node: string | null | undefined; wire: string | null | undefined }
  | undefined => {
  const target = event.target instanceof Element ? event.target : undefined;
  if (!target || !draggable(target)) return undefined;
  const node = target.closest("[data-node]")?.getAttribute("data-node");
  const wire = target.closest(".map-wire-hit")?.getAttribute("data-wire");
  const grip = target.closest(
    ".map-group-head, .map-group-bar, .map-group-resize",
  );
  if (!node && !wire && !grip) return undefined;
  return { node, wire };
};

/** ドラッグを始められる要素か（グループの角のほかのボタンと、名前と列の上では始めない） */
const draggable = (target: Element): boolean =>
  target.closest(".map-group-resize") !== null ||
  target.closest(
    "button, .mdmark-diagram-node-name, .map-er-columns, .map-class-members",
  ) === null;

/** 動かしたノードの上の次の click を止める（動かさずに押したときだけリンクを開く） */
const suppressNextClick = (node: string): void => {
  const suppress = (click: MouseEvent) => {
    click.preventDefault();
    // 動かしたノードの上の click は、利用側が document で受けてもリンク先を開かないよう、伝播も止める
    const target = click.target instanceof Element ? click.target : null;
    if (target?.closest(`[data-node="${CSS.escape(node)}"]`))
      click.stopPropagation();
    window.removeEventListener("click", suppress, true);
  };
  window.addEventListener("click", suppress, true);
  // click が続かないとき（指を離した場所が別の要素）は、次の操作の click を止めない
  setTimeout(() => {
    window.removeEventListener("click", suppress, true);
  });
};

/** 点に一番近い線の区間を動かせる向きのポインター（横の区間は上下、縦の区間は左右） */
const segmentCursor = ({
  wire,
  point,
}: {
  wire: MapLayout["wires"][number];
  point: [number, number];
}): string => {
  const segment = nearestSegment({ wire, point });
  if (segment === undefined) return "";
  const a = wire.points[segment];
  const b = wire.points[segment + 1];
  if (!a || !b) return "";
  return a[1] === b[1] ? "ns-resize" : "ew-resize";
};

/** 案内の手順 */
const bandStepsOf = (walkthroughs: MapStep[]): BandStep[] =>
  walkthroughs.map((step) => ({
    title: step.title ?? "",
    text: step.text,
    nodes: step.nodes,
    wires: step.edges ?? [],
    enter: step.enter,
  }));

/** 案内の帯の出し方（拡張が無ければ案内） */
const bandModeOf = (
  extension: MapFlowExtension | undefined,
): {
  mode: "walkthrough" | "playback";
  unit?: "message" | "transition" | "relation";
} => ({
  mode: extension?.bandMode ?? "walkthrough",
  ...(extension?.bandUnit === undefined ? {} : { unit: extension.bandUnit }),
});

/** 強調するノードと線（線を指定しなければ、ノードどうしの線） */
const focusOf = ({
  layout,
  target,
}: {
  layout: MapLayout;
  target: FlowFocus;
}): FlowFocus =>
  target.wires.length > 0
    ? target
    : {
        nodes: target.nodes,
        wires: wiresBetween({ layout, nodes: target.nodes }),
      };

/** シーケンス図の再生で強調する、送り手から受け手への線。往復の線をまとめた線は、送り手からの向きにだけ印を流す */
const messageFocusOf = ({
  layout,
  target,
}: {
  layout: MapLayout;
  target: { nodes: string[]; wires: string[] };
}): FlowFocus => {
  const focus = focusOf({ layout, target });
  const [sender] = target.nodes;
  const flows: WireFlows = new Map(
    layout.wires
      .filter((wire) => isPaired(wire) && focus.wires.includes(wire.id))
      .map((wire) => [wire.id, wire.from === sender ? "forward" : "backward"]),
  );
  return { ...focus, flows };
};

/** 両方の向きの線を 1 本にまとめた線か */
const isPaired = (wire: PlacedWire): boolean =>
  wire.roundTrip !== undefined ||
  (wire.merged !== undefined && wire.both === true);

/** 往復の線をまとめた線に流す、向きごとのデータの印。補足の packet は、その向きの元の線のうち、始めに指定した線のものを使用する */
export const roundTripPackets = ({
  wire,
  flow,
  layout,
}: {
  wire: PlacedWire;
  flow: "forward" | "backward" | "both";
  layout: MapData["layout"];
}): MapPacketMark[] =>
  (["forward", "backward"] as const)
    .filter((direction) => flow === "both" || flow === direction)
    .map((direction) => {
      const packet = (wire.roundTrip?.members ?? [])
        .filter(
          ({ from, both }) =>
            both || (from === wire.from) === (direction === "forward"),
        )
        .map(({ id }) => layout[id]?.packet)
        .find((item) => item !== undefined);
      // 色の「元」と「先」は、元の線の向きで指定する
      const swapped: Record<string, string> = {
        source: "target",
        target: "source",
      };
      const color = packet?.color;
      return {
        wire: wire.id,
        direction,
        color:
          direction === "forward" || color === undefined
            ? color
            : (swapped[color] ?? color),
        shape: packet?.shape,
        fill: packet?.fill,
      };
    });

/** 描いた線 1 本に流すデータの印 */
const wirePackets = ({
  wire,
  flow,
  layout,
  ownDirection,
}: {
  wire: PlacedWire;
  /** 両方の向きをまとめた線に流す向き */
  flow: "forward" | "backward" | "both";
  layout: MapData["layout"];
  /** 図の種類が決める、片方の向きの線に流す向き（省くと元から先） */
  ownDirection: MapFlowExtension["packetDirection"];
}): MapPacketMark[] => {
  if (wire.roundTrip !== undefined)
    return roundTripPackets({ wire, flow, layout });
  const { color, shape, fill } = layout[wire.id]?.packet ?? {};
  const own = wire.both ? "both" : (ownDirection?.(wire.id) ?? "forward");
  const direction = isPaired(wire) ? flow : own;
  return [{ wire: wire.id, direction, color, shape, fill }];
};

/** 閉じたグループの中のノードを最も外の閉じたグループに、描いていない線を両端を同じく付け替えた描いた線にする */
const visibleTargetOf = ({
  context,
  target,
}: {
  context: { chart: Flowchart; layout: MapLayout; collapsed: string[] };
  target: { nodes: string[]; wires: string[] };
}): FlowFocus => {
  const { chart, layout } = context;
  const closed = new Set(context.collapsed);
  const visible = (id: string): string => {
    let shown = id;
    let at =
      chart.nodes.find((node) => node.id === id)?.parent ??
      parentOf({ chart, id });
    for (; at !== undefined; at = parentOf({ chart, id: at }))
      if (closed.has(at)) shown = at;
    return shown;
  };
  const flows: WireFlows = new Map();
  const pairedIds = new Set(layout.wires.filter(isPaired).map(({ id }) => id));
  /** 向きを足して、描いた線の ID を返却する */
  const drawnBy = ({
    wire,
    direction,
  }: {
    wire: string;
    direction: "forward" | "backward" | "both";
  }): string => {
    const known = flows.get(wire);
    if (pairedIds.has(wire))
      flows.set(
        wire,
        known === undefined || known === direction ? direction : "both",
      );
    return wire;
  };
  const wires = target.wires.flatMap((id) => {
    const drawn = drawnWireOf({ wires: layout.wires, edgeId: id });
    if (drawn) return [drawnBy(drawn)];
    const edge = chart.edges.find((item) => item.id === id);
    if (!edge) return [];
    const from = visible(edge.from);
    const to = visible(edge.to);
    return layout.wires.flatMap((wire) => {
      const forward = wire.from === from && wire.to === to;
      const backward = isPaired(wire) && wire.from === to && wire.to === from;
      if (!forward && !backward) return [];
      const direction = edge.both ? "both" : forward ? "forward" : "backward";
      return [drawnBy({ wire: wire.id, direction })];
    });
  });
  return {
    nodes: [...new Set(target.nodes.map(visible))],
    wires: [...new Set(wires)],
    flows,
  };
};

/** ノードかグループの、今の図での場所 */
const placeOfItem = ({
  chart,
  layout,
  id,
}: {
  chart: Flowchart;
  layout: MapLayout;
  id: string;
}): MapItemPlace => {
  if ([...layout.nodes, ...layout.groups].some((item) => item.id === id)) {
    return { kind: "shown" };
  }
  const node = chart.nodes.find((item) => item.id === id);
  if (!node && !chart.groups.some((item) => item.id === id)) {
    return { kind: "unknown" };
  }
  const closed = new Set(
    layout.groups.filter((group) => group.collapsed).map((group) => group.id),
  );
  let outermost: string | undefined;
  for (
    let at = node ? node.parent : parentOf({ chart, id });
    at !== undefined;
    at = parentOf({ chart, id: at })
  )
    if (closed.has(at)) outermost = at;
  return outermost === undefined
    ? { kind: "outside" }
    : { kind: "inside", group: outermost };
};

/** 補足の changes のうち、図のノード・グループ・線の ID を指すものだけを残す（列・メンバーと無い ID を除く） */
const changesOf = ({
  chart,
  data,
}: {
  chart: Flowchart;
  data: MapData;
}): Record<string, MapChange> => {
  const ids = new Set([
    ...chart.nodes.map((node) => node.id),
    ...chart.groups.map((group) => group.id),
    ...chart.edges.map((edge) => edge.id),
  ]);
  return Object.fromEntries(
    Object.entries(data.changes)
      .filter(([id]) => ids.has(id))
      .map(([id, change]) => [id, change.type]),
  );
};

/** ノードの Mermaid のクラスから、設定の map.kinds の種類の名前を返却する（無ければ undefined） */
const kindLabelOf = ({
  chart,
  target,
}: {
  chart: Flowchart;
  target: { id: string; kinds: Record<string, MapKind> };
}): string | undefined => {
  const classes =
    chart.nodes.find((node) => node.id === target.id)?.classes ?? [];
  for (const name of classes) {
    const kind = target.kinds[name];
    if (kind !== undefined) return kind.label ?? name;
  }
  return undefined;
};

/** 構成図を読み取り、状態を読んで配置し、描いて測った大きさで配置し直し、操作を付ける処理を、書き込みと読み取りの工程に区切って返却する */
export const attachMapFlow = function* ({
  range,
  config,
  options,
}: {
  range: HTMLElement;
  config: ResolvedConfig;
  options: {
    args: MapArgs;
    onWalk?: () => void;
    extension?: MapFlowExtension;
    resolveIdLink?: ResolveIdLink | undefined;
    /** map の図のカスタム要素だけが指定する。ノードを押す・Enter で、選択に加えてノードの ID で呼ぶ */
    onNodeClick?: ((id: string) => void) | undefined;
    /** 全画面のモーダルに複製した図と、元の図で読み取った定義（付け直すとき） */
    modal?: ModalFlow;
    /** 文書の map の図の状態の記録（省くと付けるたびに空の記録） */
    states?: Map<string, Partial<MapState>>;
  };
}): LayoutSteps<MapFlowHandle> {
  /** 文書の状態の記録から元の図と共有する状態を読み直して再配置する（全画面を閉じた後） */
  const reloadShared = () => {
    const fresh = readMapState({
      index,
      ids,
      urlState: false,
      focus: undefined,
      collapsed: state.collapsed,
      states,
      location,
    });
    change({
      ...state,
      collapsed: fresh.collapsed,
      positions: fresh.positions,
      wireShifts: fresh.wireShifts,
      groupSizes: fresh.groupSizes,
    });
  };
  const observeNodes = () => {
    if (!resizeObserver) return;
    resizeObserver.disconnect();
    for (const element of figure.querySelectorAll(
      ".mdmark-diagram-stage > .mdmark-diagram-node:is([data-node], .map-closed-group)",
    ))
      resizeObserver.observe(element);
  };
  const change = (next: MapState) => {
    state = next;
    save();
    refresh();
  };
  /** キー操作で要素を動かした状態にする */
  const changeByMove = (next: MapState) => {
    notifyDiagramMove({ figure, phase: "start" });
    change(next);
    notifyDiagramMove({ figure, phase: "end" });
  };
  /** 選択と強調を、描いた要素のクラスとデータの印で当て直す（ノードと線の要素は差し替えない）。線を指している間はその線を、次に選択、次に外からの強調を当てる */
  const emphasize = () => {
    const stage = figure.querySelector<HTMLElement>(".mdmark-diagram-stage");
    if (!stage) return;
    const selected = new Set(state.selected);
    const kept = keptOf({
      layout,
      hovered,
      selected,
      focus,
      selectionOf: extension?.selectionOf,
    });
    emphasizeNodes({ stage, context: { selected, kept } });
    emphasizeWires({ stage, kept });
    const layer = stage.querySelector(".map-packets");
    if (layer)
      layer.innerHTML = renderMapPackets({
        args: {
          layout: {
            ...layout,
            wires: drawnWires(),
          },
          kinds,
          lines,
          wireLines,
          colors,
          styles,
          packetStyle: config.map.packets,
        },
        marks: packetsOf(kept),
      });
    const reset = figure.querySelector<HTMLButtonElement>(
      '[data-tool="reset"]',
    );
    if (reset) reset.disabled = resetDisabled(state);
    extension?.afterRender?.({
      figure,
      // 読者が動かした線の区間を適用した、描いた図と同じ配置を渡す
      layout: { ...layout, wires: drawnWires() },
      view: {
        selected,
        step: currentStep,
      },
    });
  };
  /** 描いたノードと閉じたグループの中身とグループのタイトルを測り、見積もりと違うものを測った大きさにして配置し直す処理。タイトルの行の数が配置と一致するまで、上限の回数まで繰り返す */
  const measureSteps = function* (): LayoutSteps<void> {
    for (let count = 0; count < MEASURE_LIMIT; count += 1) {
      yield "read";
      const nodesChanged = measureNodes();
      const titlesChanged = measureTitles();
      const extensionChanged = extension?.measure?.(figure) === true;
      if (!nodesChanged && !titlesChanged && !extensionChanged) return;
      yield "write";
      yield* refreshSteps();
      if (!titlesChanged && !extensionChanged) return;
    }
  };
  /** 輪郭で描くノードの、描いた文字の範囲を記録する。配置に使用した範囲と違えば `true` を返却する */
  const measureContent = ({
    id,
    element,
  }: {
    id: string;
    element: HTMLElement;
  }): boolean => {
    const drawn = drawnContentOf(element);
    const known = contents[id];
    const count = contentCounts.get(id) ?? 0;
    // 利用側の CSS で、文字の範囲がノードの大きさで変わる場合も、計測と再配置を繰り返さない
    if (drawn === undefined || count >= MEASURE_LIMIT) return false;
    if (known?.w === drawn.w && known.h === drawn.h) return false;
    contents[id] = drawn;
    contentCounts.set(id, count + 1);
    return true;
  };
  /** 描いたノードと閉じたグループの中身を測り、見積もりより大きいものを記録する。大きいものがあれば `true` を返却する */
  const measureNodes = (): boolean => {
    let changed = false;
    const measured = [
      ...layout.nodes.map((node) => ({ item: node, attribute: "data-node" })),
      ...layout.groups
        .filter((group) => group.collapsed)
        .map((group) => ({ item: group, attribute: "data-group" })),
    ];
    for (const { item, attribute } of measured) {
      const element = figure.querySelector<HTMLElement>(
        `.mdmark-diagram-node[${attribute}="${CSS.escape(item.id)}"]`,
      );
      if (!element) continue;
      if (element.classList.contains("has-outline")) {
        changed = measureContent({ id: item.id, element }) || changed;
        continue;
      }
      // 名前の行の高さを拡張が決めるノードは、名前の行の数で高さを広げない
      const height = measuredHeight({
        element,
        item: extension?.nameRow?.(item.id) === true ? { h: item.h } : item,
      });
      if (height > item.h + 1) {
        sizes[item.id] = { w: item.w, h: height };
        changed = true;
      }
    }
    return changed;
  };
  const measure = () => {
    runLayoutSteps([measureSteps()]);
  };
  /** 開いたグループのタイトルの描いた行の数を測り、配置に使用した行の数と違うものを記録する。違うものがあれば `true` を返却する */
  const measureTitles = (): boolean => {
    let changed = false;
    for (const group of layout.groups.filter((item) => !item.collapsed)) {
      const element = figure.querySelector<HTMLElement>(
        `.map-group[data-group="${CSS.escape(group.id)}"]`,
      );
      const lines = element ? drawnTitleLines(element) : 0;
      const placed =
        group.titleHeight === MAP_LAYOUT.groupTitle
          ? 1
          : (group.titleHeight - MAP_LAYOUT.groupTitlePad) /
            MAP_LAYOUT.groupTitleLine;
      if (lines === 0 || lines === placed) continue;
      titleLines[group.id] = lines;
      changed = true;
    }
    return changed;
  };
  /** 測った大きさとタイトルの行の数を捨てる */
  const forgetMeasured = () => {
    for (const id of Object.keys(sizes)) Reflect.deleteProperty(sizes, id);
    for (const id of Object.keys(contents))
      Reflect.deleteProperty(contents, id);
    contentCounts.clear();
    forgetTitles();
  };
  /** 測ったタイトルの行の数と、拡張が測った結果を捨てる */
  const forgetTitles = () => {
    extension?.forget?.();
    for (const id of Object.keys(titleLines))
      Reflect.deleteProperty(titleLines, id);
  };
  /** キーで操作するノードか、線の両端を選び、フォーカスし直す */
  const selectKeyTarget = ({
    keyTarget,
    event,
  }: {
    keyTarget: KeyTarget;
    event: KeyboardEvent;
  }) => {
    if (keyTarget.node) {
      select([keyTarget.node]);
      onNodeClick?.(keyTarget.node);
    } else if (keyTarget.wire) selectWire(keyTarget.wire);
    else return;
    event.preventDefault();
    figure.querySelector<HTMLElement>(keyTarget.selector)?.focus();
  };
  /** 案内を止めたら、案内を始めたときに中へ入っていたグループへ戻す */
  const leaveWalk = () => {
    if (walkFrom === undefined) return;
    state = { ...state, entered: walkFrom.entered };
    walkFrom = undefined;
    save();
  };
  const { args, onWalk, extension, resolveIdLink, onNodeClick, modal } =
    options;
  const states = mapStatesOr(options.states);
  const { index, chart, data } = flowSourceOf({
    range,
    context: { extension, modal },
  });
  const kinds = { ...config.map.kinds, ...extension?.kinds };
  const lines = { ...config.map.lines, ...extension?.lines };
  const ids = new Set([
    ...chart.nodes.map((node) => node.id),
    ...chart.groups.map((group) => group.id),
  ]);
  const spec: MapSpec = {
    focus: args.focus,
    collapsed: initialCollapsed({ data, chart }),
  };
  applyMapSpec({
    index,
    spec,
    ids,
    urlState: config.map.url_state,
    states,
    history,
    location,
  });
  let state: MapState = {
    ...emptyMapState(),
    ...readMapState({
      index,
      ids,
      urlState: config.map.url_state,
      focus: spec.focus,
      collapsed: spec.collapsed,
      states,
      location,
    }),
  };
  const notes = noteTexts(data.notes);
  const styles = mapStylesOf(chart);
  const annotations = readMapAnnotations({ range, notes: data.notes });
  const links = mapLinkProblems({
    links: chart.links,
    idLinks: { mode: "resolve", resolveIdLink },
  }).allowed;
  const wireLines = layoutValues({ data, key: "line" });
  const colors = layoutValues({ data, key: "color" });
  const changes = changesOf({ chart, data });
  const sizes: Record<string, { w: number; h: number }> = {};
  const titleLines: Record<string, number> = {};
  const markedGroups = markedGroupsOf({
    chart,
    notes,
    annotations,
    hints: config.features["hints"] === true,
  });
  const contents: FlowchartRules["contents"] = {};
  /** ノードの ID ごとの、文字の範囲を測り直した回数 */
  const contentCounts = new Map<string, number>();
  // 形状と往復の線の決まりは、拡張を持たない構成図（`flowchart`）だけに適用する
  const flowchartRules = flowchartRulesOf({
    extension,
    chart,
    data,
    contents,
    shown: {
      lines,
      wireLines,
      colors,
      styles,
      changes,
      notes,
      annotations,
      hints: config.features["hints"] === true,
    },
  });
  yield "read";
  const measurers = {
    name: textMeasurerOf({
      range,
      text: { size: LABEL_METRICS.nameSize, weight: 400 },
    }),
    label: textMeasurerOf({ range, text: KIND_TEXT }),
  };
  yield "write";
  const { measureText } = measurers.name;
  const { measureText: measureLabel } = measurers.label;
  const paddings = pillPaddings({ chart, kinds });
  let focus: FlowFocus | undefined;
  /** 指している線の ID */
  let hovered: string | undefined;
  /** 状態から自動配置し、拡張があれば線を引き直し、同じ区間の線を並べる */
  const placeOnce = (spread: number) => {
    const placed = layoutMap({
      chart,
      view: { collapsed: state.collapsed, entered: state.entered },
      options: {
        overrides: overridesOf({
          data,
          state,
          measured: {
            sizes,
            titleLines,
            base: withPaddings({
              paddings,
              base: withTitleMarks({
                marked: markedGroups,
                base: extension?.overrides?.({
                  collapsed: new Set(state.collapsed),
                  widths: Object.fromEntries(
                    Object.entries(data.layout).flatMap(([id, entry]) =>
                      entry.width === undefined ? [] : [[id, entry.width]],
                    ),
                  ),
                  measureText,
                  measureLabel,
                }),
              }),
            }),
          },
        }),
        nodeFit: config.map.node_fit,
        spread,
        labelGap: extension?.labelGap,
        flowchart: flowchartRules,
        measureText,
      },
    });
    const rewired: MapLayout = extension?.rewire
      ? {
          ...placed,
          wires: extension.rewire({
            layout: placed,
            view: { collapsed: state.collapsed },
          }),
        }
      : placed;
    const ported = { ...rewired, wires: spreadWireEnds(rewired) };
    const separated = separateWires(ported);
    return {
      layout: { ...ported, wires: separated.wires },
      crowded: separated.crowded,
    };
  };
  /** 配置する: 並べた線が通り道に収まらなければ、足りない幅だけ間を広げて 1 回だけ配置し直す */
  const place = (): MapLayout => {
    const first = placeOnce(0);
    return first.crowded > 0 ? placeOnce(first.crowded).layout : first.layout;
  };
  let layout: MapLayout = place();
  /** 読者が動かした線の区間を適用し、端を形状の輪郭につないだ、描く線 */
  const drawnWires = (): PlacedWire[] =>
    attachedWires({ layout, wires: applyWireShifts({ layout, state }).wires });
  /** 帯で今出している手順の番号 */
  let currentStep: number | undefined;
  const frameId = frameIdOf({ index, modal: modal !== undefined });
  const tools = () => [
    {
      name: "back",
      label: "外へ戻る",
      disabled: state.entered === undefined,
    },
    { name: "expandAll", label: "全て開く" },
    { name: "collapseAll", label: "全て閉じる" },
    {
      name: "reset",
      label: "配置と選択を元に戻す",
      disabled: resetDisabled(state),
    },
  ];
  const terms = termsOf(range);
  const body = () => {
    const shown = { ...layout, wires: drawnWires() };
    const packets: MapPacketMark[] = [];
    const part = (extension?.render ?? renderMapFlow)({
      layout: shown,
      kinds,
      lines,
      wireLines,
      notes,
      annotations,
      hints: config.features["hints"] === true,
      links,
      colors,
      collapsed: state.collapsed,
      entered: state.entered,
      selected: state.selected,
      focus,
      packets,
      dragging: undefined,
      id: frameId,
      terms,
      collapsedTag: extension?.collapsedTag,
      changes,
      styles,
      packetStyle: config.map.packets,
    });
    return {
      html: part.html,
      width: layout.width,
      height: layout.height,
      tips: part.tips,
    };
  };
  /** 全画面のモーダルの図に操作を付け直し、閉じたら元の図を共有する状態から再配置する */
  const attachModal: AttachModal = ({ modal: modalFigure }) => {
    const [handle] = runLayoutSteps([
      attachMapFlow({
        range,
        config,
        options: {
          ...options,
          states,
          modal: { figure: modalFigure, index, chart, data },
        },
      }),
    ]);
    return () => {
      defined(handle).destroy();
      reloadShared();
    };
  };
  const mounted = yield* mountFlowFrameSteps({
    range,
    context: {
      modal,
      frame: {
        kind: "map",
        title: args.title ?? extension?.title ?? "",
        legend: [],
        wide: true,
        // 等倍より縮めず、収まらない分は図の枠の中で横にスクロールする
        fitMin: 1,
        tools: tools(),
        exportable: true,
        listable: true,
        id: frameId,
      },
      body,
      listItems: () =>
        flowListItems({
          chart,
          notes,
          changes,
          kindLabel: (id) => kindLabelOf({ chart, target: { id, kinds } }),
        }),
      placement: config.tooltips.diagramPlacement,
      heightRecord: mapHeightRecord({ index, states }),
      attachModal,
    },
  });
  const { figure, detachList, detachDiagrams } = mounted;
  // シーケンス図の再生を自動で進めている間に、送り手と受け手のノードへ表示する枠をスクロールする
  const follower = createFollow({
    figure,
    reducedMotion: prefersReducedMotion(),
  });

  const save = () => {
    writeMapState({
      index,
      state,
      spec,
      urlState: config.map.url_state,
      states,
      history,
      location,
      scope: modal ? "modal" : "page",
    });
  };
  /** 図の中身を描き直す処理 */
  const drawStageSteps = function* (): LayoutSteps<void> {
    const part = body();
    const stage = figure.querySelector<HTMLElement>(".mdmark-diagram-stage");
    const sizer = figure.querySelector<HTMLElement>(".mdmark-diagram-sizer");
    const viewport = figure.querySelector<HTMLElement>(
      ".mdmark-diagram-viewport",
    );
    const zoom = viewport ? zoomControlOf(viewport) : undefined;
    const resized =
      stage !== null &&
      (stage.style.width !== `${String(part.width)}px` ||
        stage.style.height !== `${String(part.height)}px`);
    if (stage) {
      stage.innerHTML = part.html;
      stage.style.width = `${String(part.width)}px`;
      stage.style.height = `${String(part.height)}px`;
    }
    if (zoom) {
      // 中身の大きさが変わったら、倍率の文字を保って倍率と大きさのノードを合わせる
      if (resized)
        yield* zoom.resizeSteps({ width: part.width, height: part.height });
    } else if (sizer) {
      sizer.style.width = `${String(part.width)}px`;
      sizer.style.height = `${String(part.height)}px`;
    }
    replaceTips({ figure, tips: part.tips });
    mounted.linkOwners();
  };
  /** 状態から配置し直して、図の中身とツールを描き直す処理 */
  const refreshSteps = function* (relayout = true): LayoutSteps<void> {
    if (relayout) layout = place();
    yield* drawStageSteps();
    yield "write";
    for (const item of tools()) {
      const button = figure.querySelector<HTMLButtonElement>(
        `[data-tool="${item.name}"]`,
      );
      if (button) button.disabled = item.disabled === true;
    }
    emphasize();
    observeNodes();
  };
  const refresh = (relayout = true) => {
    runLayoutSteps([refreshSteps(relayout)]);
  };
  /** ノードの大きさの変化（文字の読み込みなど）を見て、測り直す */
  const resizeObserver = resizeObserverOf(() => {
    measure();
  });
  /** 線の上に流すデータの印（補足の layout の packet の色と形状。両向きの線は両方へ） */
  const packetsOf = (kept: Kept | undefined): MapPacketMark[] =>
    layout.wires
      .filter(({ id }) => kept?.wires.has(id) === true)
      .flatMap((wire) =>
        wirePackets({
          wire,
          flow: kept?.flows?.get(wire.id) ?? "both",
          layout: data.layout,
          ownDirection: extension?.packetDirection,
        }),
      );
  /** 選択だけを変える（配置し直さない） */
  const changeSelection = (selected: string[]) => {
    state = { ...state, selected };
    save();
    emphasize();
  };
  yield* measureSteps();
  yield "read";
  const fontsReady = documentFontsReady();
  yield "write";
  observeNodes();
  // 書体を読み込み終えたら名前の幅を測り直し、変わっていれば測った大きさを捨てて配置し直し、ResizeObserver を待たずに計測まで終える
  let destroyed = false;
  void fontsReady?.then(() => {
    if (destroyed) return;
    // 覚えた幅を取り直すため、変わったものがあっても両方を測り直す
    const changed = Object.values(measurers).map(({ remeasure }) =>
      remeasure(),
    );
    if (!changed.includes(true)) return;
    forgetMeasured();
    refresh();
    measure();
  });
  // 保った選択の強調と印を、初めに描いた図にも当てる
  emphasize();

  const groupsUnder = (id: string): string[] =>
    chart.groups
      .filter((group) => {
        for (
          let at: string | undefined = group.id;
          at;
          at = parentOf({ chart, id: at })
        )
          if (at === id) return true;
        return false;
      })
      .map((group) => group.id);
  const toggleGroup = ({ id, all }: { id: string; all: boolean }) => {
    const targets = all ? groupsUnder(id) : [id];
    const closing = !state.collapsed.includes(id);
    const set = new Set(state.collapsed);
    for (const target of targets) {
      if (closing) set.add(target);
      else set.delete(target);
    }
    forgetTitles();
    change({ ...state, collapsed: [...set] });
  };
  const select = (candidates: string[]) => {
    const ids = candidates.filter((id) => extension?.selectable?.(id) ?? true);
    if (ids.length === 0) return;
    const all = ids.every((id) => state.selected.includes(id));
    const next = all
      ? state.selected.filter((id) => !ids.includes(id))
      : [...new Set([...state.selected, ...ids])];
    changeSelection(next);
  };
  /** ノードの中身の開閉（ER 図のテーブルの列）。測った大きさを捨てて配置し直す */
  const toggleNode = (id: string) => {
    Reflect.deleteProperty(sizes, id);
    forgetTitles();
    const set = new Set(state.collapsed);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    change({ ...state, collapsed: [...set] });
  };
  /** ツールのボタンの操作 */
  const runTool = (name: string | undefined) => {
    if (name === "back" && state.entered !== undefined)
      change({ ...state, entered: parentOf({ chart, id: state.entered }) });
    else if (name === "expandAll") change({ ...state, collapsed: [] });
    else if (name === "collapseAll")
      change({
        ...state,
        collapsed: [
          ...chart.groups.map((group) => group.id),
          ...(extension?.collapsibles ?? []),
        ].filter((id) => id !== state.entered),
      });
    else if (name === "reset")
      change({
        ...state,
        selected: [],
        positions: {},
        wireShifts: {},
        groupSizes: {},
      });
  };
  /** グループとノードの中身の開閉のボタンなら開閉し、`true` を返却する */
  const clickToggle = ({
    target,
    all,
  }: {
    target: Element | undefined;
    all: boolean;
  }) => {
    const toggle = target?.closest<HTMLElement>("[data-group-toggle]");
    if (toggle) {
      toggleGroup({ id: toggle.dataset["groupToggle"] ?? "", all });
      return true;
    }
    const own = target?.closest<HTMLElement>("[data-node-toggle]");
    if (!own) return false;
    toggleNode(own.dataset["nodeToggle"] ?? "");
    return true;
  };
  /** 押してもノードを選ばない要素の中か */
  const isPassive = (target: EventTarget | null): boolean =>
    extension?.passive !== undefined &&
    target instanceof Element &&
    target.closest(extension.passive) !== null;
  const onClick = (event: MouseEvent) => {
    if (isPassive(event.target)) {
      event.preventDefault();
      return;
    }
    const target = event.target instanceof Element ? event.target : undefined;
    if (clickToggle({ target, all: event.shiftKey })) return;
    const enter = target?.closest<HTMLElement>("[data-group-enter]");
    if (enter) {
      change({ ...state, entered: enter.dataset["groupEnter"], selected: [] });
      return;
    }
    const tool = target?.closest<HTMLButtonElement>("[data-tool]");
    if (tool && !tool.disabled) runTool(tool.dataset["tool"]);
  };
  /** 図の中身の倍率と、ポインターの位置の図の中身の座標 */
  const stageScale = (): number => {
    const stage = figure.querySelector<HTMLElement>(".mdmark-diagram-stage");
    if (!stage) return 1;
    return stage.getBoundingClientRect().width / (stage.offsetWidth || 1) || 1;
  };
  const stagePoint = (event: PointerEvent): [number, number] => {
    const stage = figure.querySelector<HTMLElement>(".mdmark-diagram-stage");
    const rect = stage?.getBoundingClientRect();
    const scale = stageScale();
    return rect
      ? [
          (event.clientX - rect.left) / scale,
          (event.clientY - rect.top) / scale,
        ]
      : [0, 0];
  };
  /** 線の両端のノードを選ぶ */
  const selectWire = (id: string) => {
    const item = layout.wires.find((one) => one.id === id);
    if (item) select([item.from, item.to]);
  };
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || isPassive(event.target)) return;
    const start = dragStartOf(event);
    if (!start) return;
    const { node, wire } = start;
    // 指ではノード・グループ・線の区間を動かさず、指の移動を表示する枠のスクロールに任せる。動かさずに離したら選ぶ
    if (event.pointerType === "touch") {
      const from = { x: event.clientX, y: event.clientY };
      const release = (up: PointerEvent) => {
        window.removeEventListener("pointerup", release);
        window.removeEventListener("pointercancel", release);
        const distance = Math.hypot(up.clientX - from.x, up.clientY - from.y);
        if (up.type !== "pointerup" || distance > DRAG_THRESHOLD) return;
        if (node) {
          select([node]);
          onNodeClick?.(node);
        } else if (wire) selectWire(wire);
      };
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", release);
      return;
    }
    event.preventDefault();
    // 動かした後の click ではノードのリンクを開かない（動かさずに押したときだけ開く）
    let moved = true;
    let notified = false;
    startDrag({
      event,
      layout,
      state,
      scale: stageScale(),
      pointOf: stagePoint,
      onMove: (next) => {
        if (!notified) notifyDiagramMove({ figure, phase: "start" });
        notified = true;
        state = next;
        refresh();
      },
      onClick: () => {
        moved = false;
        if (node) {
          select([node]);
          onNodeClick?.(node);
        } else if (wire) selectWire(wire);
      },
    });
    const finish = () => {
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      if (notified) notifyDiagramMove({ figure, phase: "end" });
      save();
      if (moved && node) suppressNextClick(node);
    };
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };
  const ARROWS: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };
  /** Alt + 矢印キーで動かす（Shift も押すと大きく） */
  const moveWithKey = ({
    keyTarget,
    key,
  }: {
    keyTarget: KeyTarget;
    key: { arrow: [number, number]; large: boolean };
  }) => {
    const step = key.large ? KEY_MOVE_PX_LARGE : KEY_MOVE_PX;
    const next = moveByKey({
      layout,
      state,
      target: keyTarget,
      dx: key.arrow[0] * step,
      dy: key.arrow[1] * step,
    });
    if (!next) return;
    changeByMove(next);
    figure.querySelector<HTMLElement>(keyTarget.selector)?.focus();
  };
  /** グループの角で矢印キーを押して大きさを変える（Shift も押すと大きく） */
  const resizeWithKey = ({
    group,
    key,
  }: {
    group: string;
    key: { arrow: [number, number]; large: boolean };
  }) => {
    const step = key.large ? KEY_MOVE_PX_LARGE : KEY_MOVE_PX;
    const next = resizeByKey({
      layout,
      state,
      group,
      dw: key.arrow[0] * step,
      dh: key.arrow[1] * step,
    });
    if (!next) return;
    changeByMove(next);
    figure
      .querySelector<HTMLElement>(
        `[data-group="${CSS.escape(group)}"] .map-group-resize`,
      )
      ?.focus();
  };
  /** Enter・Space でノードを、Enter で線の両端を選ぶ（リンクの Enter はリンクを開く）。選んだら `true` を返却する */
  const selectWithKey = ({
    keyTarget,
    event,
  }: {
    keyTarget: KeyTarget;
    event: KeyboardEvent;
  }) => {
    const { key } = event;
    if (key === "Enter" && keyTarget.linked) return false;
    if (key !== "Enter" && !(key === " " && keyTarget.node)) return false;
    selectKeyTarget({ keyTarget, event });
    return true;
  };
  /** Escape で選択を外し、選んでいなければ外へ戻る */
  const escapeWithKey = (): boolean => {
    if (state.selected.length > 0) changeSelection([]);
    else if (state.entered !== undefined)
      change({ ...state, entered: parentOf({ chart, id: state.entered }) });
    else return false;
    return true;
  };
  /** 全画面のモーダルで、開いているツールチップがあるか（ツールチップを先に閉じる） */
  const tipOpen = () =>
    figure.querySelector(".mdmark-diagram-tip:not([hidden])") !== null;
  /** 矢印キーでグループの大きさを変えるか、Alt + 矢印キーで動かす。扱ったら `true` を返却する */
  const arrowWithKey = ({
    element,
    event,
  }: {
    element: Element | undefined;
    event: KeyboardEvent;
  }): boolean => {
    const arrow = ARROWS[event.key];
    if (!arrow) return false;
    const key = { arrow, large: event.shiftKey };
    const corner = element
      ?.closest(".map-group-resize")
      ?.closest("[data-group]")
      ?.getAttribute("data-group");
    const keyTarget = keyTargetOf(element);
    if (corner) resizeWithKey({ group: corner, key });
    else if (keyTarget && event.altKey) moveWithKey({ keyTarget, key });
    else return false;
    event.preventDefault();
    return true;
  };
  /** Esc で選択を外すか外へ戻る。全画面では解いたときだけ close request を止め、ツールチップが開いていれば先に閉じさせる */
  const escapeKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || (modal && tipOpen())) return;
    if (escapeWithKey() && modal) event.preventDefault();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (isPassive(event.target)) {
      escapeKey(event);
      return;
    }
    const element = event.target instanceof Element ? event.target : undefined;
    if (arrowWithKey({ element, event })) return;
    const keyTarget = keyTargetOf(element);
    if (keyTarget && selectWithKey({ keyTarget, event })) return;
    escapeKey(event);
  };
  // 線の区間の上では、区間を動かせる向きのポインターにする（横の区間は上下、縦の区間は左右）
  const onPointerMove = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const hit = target?.closest<SVGPathElement>(".map-wire-hit[data-wire]");
    if (!hit) return;
    const wire = applyWireShifts({ layout, state }).wires.find(
      (item) => item.id === hit.dataset["wire"],
    );
    hit.style.cursor = wire
      ? segmentCursor({ wire, point: stagePoint(event) })
      : "";
  };
  const onPointerOver = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const id = target?.closest(".map-wire-hit")?.getAttribute("data-wire");
    if (id && id !== hovered) {
      hovered = id;
      emphasize();
    }
  };
  const onPointerOut = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    if (hovered !== undefined && target?.closest(".map-wire-hit")) {
      hovered = undefined;
      emphasize();
    }
  };
  figure.addEventListener("click", onClick);
  figure.addEventListener("pointerdown", onPointerDown);
  figure.addEventListener("keydown", onKeyDown);

  const onFocusIn = (event: FocusEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const id = target?.closest(".map-wire-hit")?.getAttribute("data-wire");
    if (id && id !== hovered) {
      hovered = id;
      emphasize();
    }
  };
  const onFocusOut = (event: FocusEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    if (hovered !== undefined && target?.closest(".map-wire-hit")) {
      hovered = undefined;
      emphasize();
    }
  };
  figure.addEventListener("focusin", onFocusIn);
  figure.addEventListener("focusout", onFocusOut);
  figure.addEventListener("pointermove", onPointerMove);
  figure.addEventListener("pointerover", onPointerOver);
  figure.addEventListener("pointerout", onPointerOut);

  let band: BandHandle | undefined;
  /** 案内を始めたときに中へ入っていたグループ（停止で戻す） */
  let walkFrom: { entered: string | undefined } | undefined;
  /** 案内の手順を当てる。始めたら外からの強調を解き、止めたら始めたときのグループへ戻す */
  const applyStep = ({
    step,
    steps,
  }: {
    step: BandStep | undefined;
    steps: BandStep[];
  }) => {
    currentStep = step === undefined ? undefined : steps.indexOf(step);
    if (step === undefined) {
      leaveWalk();
      focus = undefined;
    } else {
      onWalk?.();
      walkFrom ??= { entered: state.entered };
      // 手順の enter のグループへ入り、enter を持たない手順は案内を始めた段の図で出す
      const entered = step.enter ?? walkFrom.entered;
      if (entered !== state.entered) state = { ...state, entered };
      focus = focusOf({
        layout,
        target: visibleTargetOf({
          context: { chart, layout, collapsed: state.collapsed },
          target: step,
        }),
      });
    }
    refresh();
  };
  const walkthroughs = extension?.walkthroughs ?? data.walkthroughs;
  if (walkthroughs.length > 0) {
    const steps = bandStepsOf(walkthroughs);
    band = yield* attachBand({
      figure,
      ...bandModeOf(extension),
      steps,
      apply: (step) => {
        applyStep({ step, steps });
      },
      onStep: ({ step }) => {
        follower.resume();
        follower.reveal(step.nodes);
      },
    });
  }

  return {
    locate: (id) => placeOfItem({ chart, layout, id }),
    focus: (target) => {
      band?.stop();
      focus = messageFocusOf({ layout, target });
      emphasize();
    },
    clearFocus: () => {
      focus = undefined;
      emphasize();
    },
    follow: follower.reveal,
    resumeFollow: follower.resume,
    destroy: () => {
      destroyed = true;
      detachList();
      band?.destroy();
      follower.destroy();
      resizeObserver?.disconnect();
      detachDiagrams();
      figure.removeEventListener("click", onClick);
      figure.removeEventListener("pointerdown", onPointerDown);
      figure.removeEventListener("keydown", onKeyDown);
      figure.removeEventListener("focusin", onFocusIn);
      figure.removeEventListener("focusout", onFocusOut);
      figure.removeEventListener("pointermove", onPointerMove);
      figure.removeEventListener("pointerover", onPointerOver);
      figure.removeEventListener("pointerout", onPointerOut);
    },
  };
};
