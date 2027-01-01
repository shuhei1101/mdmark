import { defined } from "../shared/narrow.logic.ts";
import {
  MAP_LAYOUT,
  type MapLayout,
  type PlacedGroup,
  type PlacedNode,
  type PlacedWire,
  type Rect,
} from "./layout.ts";
import type { MapState } from "./state.ts";

/** この値より動かずに離したら押した扱いにする（px） */
export const DRAG_THRESHOLD_PX = 4;
/** Alt + 矢印キー 1 回で動かす量（px） */
export const KEY_MOVE_PX = 8;
/** Alt + Shift + 矢印キー 1 回で動かす量（px） */
export const KEY_MOVE_PX_LARGE = 32;
/** ノードの角の丸みの半径の上限（px）。角の近くにつなぐ線の端を、この丸みの内側まで延ばす */
const CORNER_RADIUS = 8;

type Item = (PlacedNode | PlacedGroup) & { ancestors: string[] };

/** 要素の親のグループ（ancestors は内側から） */
const parentOf = ({
  layout,
  item,
}: {
  layout: MapLayout;
  item: Item;
}): PlacedGroup | undefined =>
  item.ancestors
    .map((id) => layout.groups.find((group) => group.id === id))
    .find((group) => group !== undefined);

/** 親の中身の左上（最上位は図の余白の内側） */
export const originOf = (
  parent: (Rect & { titleHeight: number }) | undefined,
): { x: number; y: number } =>
  parent
    ? {
        x: parent.x + MAP_LAYOUT.groupPad,
        y: parent.y + MAP_LAYOUT.groupPad + parent.titleHeight,
      }
    : { x: MAP_LAYOUT.margin, y: MAP_LAYOUT.margin };

/** 全てのノードとグループの今の位置を、親の中身の左上からの座標で固定する */
export const freezePositions = ({
  layout,
  positions,
}: {
  layout: MapLayout;
  positions: MapState["positions"];
}): MapState["positions"] => {
  const next = { ...positions };
  for (const item of [...layout.nodes, ...layout.groups]) {
    if (next[item.id]) continue;
    const origin = originOf(parentOf({ layout, item }));
    next[item.id] = { x: item.x - origin.x, y: item.y - origin.y };
  }
  return next;
};

/** 要素を rect に動かせるか: ほかの要素との間が minGap より狭くならず、広がる親のグループもそうなるか */
const fitsAt = ({
  layout,
  item,
  rect,
}: {
  layout: MapLayout;
  item: Item;
  rect: Rect;
}): boolean => {
  const gap = MAP_LAYOUT.minGap;
  const items: Item[] = [...layout.nodes, ...layout.groups];
  const hit = ({ a, b }: { a: Rect; b: Rect }) =>
    a.x < b.x + b.w + gap &&
    b.x < a.x + a.w + gap &&
    a.y < b.y + b.h + gap &&
    b.y < a.y + a.h + gap;
  const siblingsOf = ({
    container,
    self,
  }: {
    container: PlacedGroup | undefined;
    self: string;
  }) =>
    items.filter(
      (other) =>
        other.id !== self &&
        parentOf({ layout, item: other })?.id === container?.id &&
        !other.ancestors.includes(self),
    );
  let parent = parentOf({ layout, item });
  if (
    siblingsOf({ container: parent, self: item.id }).some((other) =>
      hit({ a: rect, b: other }),
    )
  )
    return false;
  let inner = rect;
  while (parent) {
    const grown = {
      x: parent.x,
      y: parent.y,
      w: Math.max(parent.w, inner.x + inner.w + MAP_LAYOUT.groupPad - parent.x),
      h: Math.max(parent.h, inner.y + inner.h + MAP_LAYOUT.groupPad - parent.y),
    };
    const outer = parentOf({ layout, item: parent });
    if (
      siblingsOf({ container: outer, self: parent.id }).some((other) =>
        hit({ a: grown, b: other }),
      )
    )
      return false;
    inner = grown;
    parent = outer;
  }
  return true;
};

/** ノードかグループを (dx, dy) だけ動かした位置を返す。近づけすぎる位置へは動かさず、動かせる所まで戻す */
export const moveItem = ({
  layout,
  item,
  delta,
}: {
  layout: MapLayout;
  item: Item;
  delta: { dx: number; dy: number };
}): { x: number; y: number } => {
  const { dx, dy } = delta;
  const origin = originOf(parentOf({ layout, item }));
  const steps = Math.ceil(Math.hypot(dx, dy));
  for (let step = steps; step >= 0; step -= 1) {
    const t = steps === 0 ? 0 : step / steps;
    const x = Math.max(origin.x, item.x + dx * t);
    const y = Math.max(origin.y, item.y + dy * t);
    if (
      step === 0 ||
      fitsAt({ layout, item, rect: { x, y, w: item.w, h: item.h } })
    ) {
      return { x: Math.round(x - origin.x), y: Math.round(y - origin.y) };
    }
  }
  return { x: item.x - origin.x, y: item.y - origin.y };
};

/** グループの中のノードとグループを囲む大きさ（中の余白とタイトルの行を含む） */
const contentSizeOf = ({
  layout,
  group,
}: {
  layout: MapLayout;
  group: PlacedGroup;
}): { w: number; h: number } => {
  const children: Item[] = [...layout.nodes, ...layout.groups].filter(
    (item) => item.ancestors[0] === group.id,
  );
  const pad = MAP_LAYOUT.groupPad;
  return {
    w: Math.max(pad * 2, ...children.map((c) => c.x + c.w + pad - group.x)),
    h: Math.max(
      pad * 2 + group.titleHeight,
      ...children.map((c) => c.y + c.h + pad - group.y),
    ),
  };
};

/** グループの大きさを (dw, dh) だけ変えた大きさ。中身を囲む大きさより小さくせず、ほかとの間が minGap より狭くなる手前まで */
export const resizeGroup = ({
  layout,
  group,
  delta,
}: {
  layout: MapLayout;
  group: PlacedGroup;
  delta: { dw: number; dh: number };
}): { w: number; h: number } => {
  const least = contentSizeOf({ layout, group });
  const target = {
    w: Math.max(least.w, Math.round(group.w + delta.dw)),
    h: Math.max(least.h, Math.round(group.h + delta.dh)),
  };
  const dw = target.w - group.w;
  const dh = target.h - group.h;
  const steps = Math.ceil(Math.hypot(dw, dh));
  for (let step = steps; step > 0; step -= 1) {
    const t = step / steps;
    const w = Math.max(least.w, Math.round(group.w + dw * t));
    const h = Math.max(least.h, Math.round(group.h + dh * t));
    const grows = w > group.w || h > group.h;
    if (
      !grows ||
      fitsAt({ layout, item: group, rect: { x: group.x, y: group.y, w, h } })
    )
      return { w, h };
  }
  return { w: Math.max(least.w, group.w), h: Math.max(least.h, group.h) };
};

/** 値が範囲の中（両端を含む）か */
const isWithin = ({
  value,
  start,
  length,
}: {
  value: number;
  start: number;
  length: number;
}): boolean => value >= start && value <= start + length;

/** 点が矩形の中（辺の上を含む）か */
const inside = ({
  rect,
  point: [x, y],
}: {
  rect: Rect;
  point: [number, number];
}): boolean =>
  isWithin({ value: x, start: rect.x, length: rect.w }) &&
  isWithin({ value: y, start: rect.y, length: rect.h });

/** 辺の上の位置で、角の丸みにより辺が内側へ下がる長さ（px の整数） */
const cornerDepth = ({
  value,
  start,
  length,
}: {
  value: number;
  start: number;
  length: number;
}): number => {
  const rest = CORNER_RADIUS - Math.min(value - start, start + length - value);
  return rest <= 0
    ? 0
    : Math.round(CORNER_RADIUS - Math.sqrt(CORNER_RADIUS ** 2 - rest ** 2));
};

/** ノードの外の点から、ノードの辺へまっすぐ入れる点（まっすぐ入れなければ `undefined`） */
const enterFrom = ({
  rect,
  point: [x, y],
}: {
  rect: Rect;
  point: [number, number];
}): [number, number] | undefined => {
  const across = { value: x, start: rect.x, length: rect.w };
  const down = { value: y, start: rect.y, length: rect.h };
  if (isWithin(across)) {
    const depth = cornerDepth(across);
    return [x, y <= rect.y ? rect.y + depth : rect.y + rect.h - depth];
  }
  if (!isWithin(down)) return undefined;
  const depth = cornerDepth(down);
  return [x <= rect.x ? rect.x + depth : rect.x + rect.w - depth, y];
};

/** 動かした端の区間の端を決め直す。ノードの辺の端の中なら同じ辺に付け、越えたら、越えた側の辺の中央へ直角に曲げて入れる */
const fixMovedEnd = ({
  points,
  rect,
  axis,
}: {
  points: Array<[number, number]>;
  rect: Rect;
  /** 区間を動かした軸（0 は x、1 は y） */
  axis: 0 | 1;
}): Array<[number, number]> => {
  const rest = points.slice(0, -1);
  const [x, y] = defined(points.at(-1));
  const span =
    axis === 0
      ? { value: x, start: rect.x, length: rect.w }
      : { value: y, start: rect.y, length: rect.h };
  if (isWithin(span)) {
    const end = enterFrom({ rect, point: defined(rest.at(-1)) });
    return end ? [...rest, end] : points;
  }
  const edge = span.value < span.start ? span.start : span.start + span.length;
  const center: [number, number] = [rect.x + rect.w / 2, rect.y + rect.h / 2];
  return axis === 0
    ? [...rest, [x, center[1]], [edge, center[1]]]
    : [...rest, [center[0], y], [center[0], edge]];
};

/** 端の隣の区間を動かした線の端を決め直す。ノードの中に入った折れ点を捨て、ノードの外の一番近い折れ点からまっすぐ入れる */
const fixNextEnd = ({
  points,
  rect,
}: {
  points: Array<[number, number]>;
  rect: Rect;
}): Array<[number, number]> => {
  let body = points.slice(0, -1);
  while (body.length > 1 && inside({ rect, point: defined(body.at(-1)) }))
    body = body.slice(0, -1);
  const end = enterFrom({ rect, point: defined(body.at(-1)) });
  return end ? [...body, end] : points;
};

/** 区間を動かした線の終点がつなぐ辺を決め直す。`distance` は、終点の区間から動かした区間までの区間の数で、2 つ以上離れた端は変わらない */
const fixEnd = ({
  points,
  rect,
  moved: { distance, axis },
}: {
  points: Array<[number, number]>;
  rect: Rect | undefined;
  moved: { distance: number; axis: 0 | 1 };
}): Array<[number, number]> => {
  if (!rect || distance > 1) return points;
  return distance === 0
    ? fixMovedEnd({ points, rect, axis })
    : fixNextEnd({ points, rect });
};

/** 線の区間のずらし */
type WireShifts = MapState["wireShifts"][string];

/** 区間と直角の向きの軸（0 は x、1 は y）。長さ 0 の区間は、隣の区間と直角の向きの区間とみなす */
const shiftAxisOf = ({
  points,
  segment,
}: {
  points: Array<[number, number]>;
  segment: number;
}): 0 | 1 | undefined => {
  const a = points[segment];
  const b = points[segment + 1];
  if (!a || !b) return undefined;
  if (a[0] !== b[0] || a[1] !== b[1]) return a[1] === b[1] ? 1 : 0;
  const next = points[segment + 2];
  const [from, to] = next ? [b, next] : [points[segment - 1] ?? a, a];
  return from[1] === to[1] ? 0 : 1;
};

/** 一直線に並ぶ区間を 1 つにまとめ、往復する区間を除く（残すと、片方の区間だけを動かしたときに線が斜めになる）。長さ 0 の区間は残す */
const mergeStraight = (
  points: Array<[number, number]>,
): Array<[number, number]> =>
  points.filter((...[[x, y], index]) => {
    const before = points[index - 1];
    const after = points[index + 1];
    if (!before || !after) return true;
    const [inX, inY] = [x - before[0], y - before[1]];
    const [outX, outY] = [after[0] - x, after[1] - y];
    const isEmpty = (inX === 0 && inY === 0) || (outX === 0 && outY === 0);
    return isEmpty || inX * outY !== inY * outX;
  });

/** 区間を動かした線の両端の、つなぐ辺を決め直す */
const fixEnds = ({
  points,
  ends,
  moved: { segment, axis },
}: {
  points: Array<[number, number]>;
  ends: { from: Rect | undefined; to: Rect | undefined };
  moved: { segment: number; axis: 0 | 1 };
}): Array<[number, number]> => {
  const fixTo = (line: Array<[number, number]>): Array<[number, number]> =>
    fixEnd({
      points: line,
      rect: ends.to,
      moved: { distance: points.length - 2 - segment, axis },
    });
  const fixFrom = (line: Array<[number, number]>): Array<[number, number]> =>
    fixEnd({
      points: [...line].reverse(),
      rect: ends.from,
      moved: { distance: segment, axis },
    }).reverse();
  // 動かした端の区間の側を先につなぎ直す（もう一方の端は、つなぎ直した後の線からノードに入れる）
  return segment === 0 ? fixTo(fixFrom(points)) : fixFrom(fixTo(points));
};

/** ずらしを動かした順に線の点に適用し、1 つ適用するたびに、両端がつなぐ辺を決め直す。点の数が合わないか、区間が無いずらしが 1 つでもあれば `undefined` */
const shiftPoints = ({
  points: initial,
  shifts,
  ends,
}: {
  points: PlacedWire["points"];
  shifts: WireShifts;
  ends: { from: Rect | undefined; to: Rect | undefined };
}): Array<[number, number]> | undefined => {
  let points = initial;
  for (const { segment, offset, count } of shifts) {
    const axis = shiftAxisOf({ points, segment });
    if (axis === undefined || (count ?? points.length) !== points.length)
      return undefined;
    const moved = points.map((...[[x, y], index]): [number, number] => {
      if (index !== segment && index !== segment + 1) return [x, y];
      return axis === 0 ? [x + offset, y] : [x, y + offset];
    });
    points = mergeStraight(
      fixEnds({ points: moved, ends, moved: { segment, axis } }),
    );
  }
  return points;
};

/** 線の両端のノードかグループの矩形 */
const endRectsOf = ({
  layout,
  wire,
}: {
  layout: MapLayout;
  wire: PlacedWire;
}): { from: Rect | undefined; to: Rect | undefined } => {
  const rectOf = (id: string): Rect | undefined =>
    layout.nodes.find((node) => node.id === id) ??
    layout.groups.find((group) => group.id === id);
  return { from: rectOf(wire.from), to: rectOf(wire.to) };
};

/** 動かした線の区間のずらしを、自動配置の経路の `layout` の線へ動かした順に適用する。適用できないずらしを持つ線は、その線のずらしを全て使用せず、戻り値の `wireShifts` に含めない */
export const applyWireShifts = ({
  layout,
  state,
}: {
  layout: MapLayout;
  state: Pick<MapState, "wireShifts">;
}): {
  wires: PlacedWire[];
  wireShifts: MapState["wireShifts"];
} => {
  const wireShifts: MapState["wireShifts"] = {};
  const wires = layout.wires.map((wire) => {
    const shifts = state.wireShifts[wire.id];
    if (shifts === undefined || shifts.length === 0) return wire;
    const points = shiftPoints({
      points: wire.points,
      shifts,
      ends: endRectsOf({ layout, wire }),
    });
    if (points === undefined) return wire;
    wireShifts[wire.id] = shifts;
    return { ...wire, points };
  });
  return { wires, wireShifts };
};

/** 2 つの経路の点が全て同じか */
const isSamePath = ({
  a,
  b,
}: {
  a: Array<[number, number]> | undefined;
  b: Array<[number, number]> | undefined;
}): boolean =>
  a !== undefined &&
  a.length === b?.length &&
  a.every((...[[x, y], index]) => {
    const other = b[index];
    return x === other?.[0] && y === other[1];
  });

/** 動かした区間を線のずらしに加える。直前のずらしと同じ区間で、移動量を加算しても経路が同じなら、直前のずらしに加算する */
const appendShift = ({
  shifts,
  shift,
  pathOf,
}: {
  shifts: WireShifts;
  shift: WireShifts[number];
  /** ずらしを適用した線の点 */
  pathOf: (shifts: WireShifts) => Array<[number, number]> | undefined;
}): WireShifts => {
  const appended = [...shifts, shift];
  const last = shifts.at(-1);
  if (last?.segment !== shift.segment) return appended;
  const added = [
    ...shifts.slice(0, -1),
    { ...last, offset: last.offset + shift.offset },
  ];
  return isSamePath({ a: pathOf(added), b: pathOf(appended) })
    ? added
    : appended;
};

/** 今描いている線の区間を `offset` だけ動かした、全ての線のずらし。適用できない古いずらしは引き継がない */
const addShift = ({
  layout,
  wireShifts,
  moved: { drawn, segment, offset },
}: {
  layout: MapLayout;
  /** 操作を始めた時点のずらし */
  wireShifts: MapState["wireShifts"];
  /** 今描いている線と、動かす区間 */
  moved: { drawn: PlacedWire; segment: number; offset: number };
}): MapState["wireShifts"] => {
  const wire = layout.wires.find((item) => item.id === drawn.id);
  // 押した位置へ戻したら、ずらしを加えない
  if (!wire || offset === 0) return wireShifts;
  const applied = applyWireShifts({ layout, state: { wireShifts } });
  const ends = endRectsOf({ layout, wire });
  return {
    ...wireShifts,
    [wire.id]: appendShift({
      shifts: applied.wireShifts[wire.id] ?? [],
      shift: { segment, offset, count: drawn.points.length },
      pathOf: (shifts) => shiftPoints({ points: wire.points, shifts, ends }),
    }),
  };
};

/** ドラッグで動かすノード・グループか、線と区間 */
type DragTarget = {
  item: Item | undefined;
  /** 角を押して大きさを変えるグループ */
  resize: PlacedGroup | undefined;
  wire: PlacedWire | undefined;
  segment: number | undefined;
};

/** ノードかグループの ID から、配置したノードかグループ */
const itemOf = ({
  layout,
  ids,
}: {
  layout: MapLayout;
  ids: { node: string | undefined; group: string | undefined };
}): Item | undefined => {
  if (ids.node !== undefined)
    return layout.nodes.find((node) => node.id === ids.node);
  if (ids.group !== undefined)
    return layout.groups.find((group) => group.id === ids.group);
  return undefined;
};

/** 押した要素の、ノードの ID・タイトルの行を押したグループの ID・線の押せる帯 */
const pressedOf = (
  event: PointerEvent,
): {
  node: string | undefined;
  group: string | undefined;
  corner: string | undefined;
  hit: Element | null | undefined;
  /** 押した線の押せる範囲の帯の区間の番号 */
  segment: string | null | undefined;
} => {
  const target = event.target instanceof Element ? event.target : undefined;
  return {
    corner: groupAt({ target, selector: ".map-group-resize" }),
    node:
      target?.closest("[data-node]")?.getAttribute("data-node") ?? undefined,
    group: groupAt({ target, selector: ".map-group-bar, .map-group-head" }),
    hit: target?.closest(".map-wire-hit"),
    segment: target?.closest("[data-segment]")?.getAttribute("data-segment"),
  };
};

/** 要素が selector の中にあれば、それを持つグループの ID */
const groupAt = ({
  target,
  selector,
}: {
  target: Element | undefined;
  selector: string;
}): string | undefined =>
  target
    ?.closest(selector)
    ?.closest("[data-group]")
    ?.getAttribute("data-group") ?? undefined;

/** 押した場所から、動かすノード・グループか、線と区間を決める */
const dragTargetOf = ({
  layout,
  context,
}: {
  layout: MapLayout;
  context: {
    event: PointerEvent;
    pointOf: ((event: PointerEvent) => [number, number]) | undefined;
  };
}): DragTarget => {
  const { event, pointOf } = context;
  const { node, group, corner, hit, segment } = pressedOf(event);
  const wireId = hit?.getAttribute("data-wire") ?? undefined;
  const wire =
    wireId === undefined
      ? undefined
      : layout.wires.find((item) => item.id === wireId);
  const given = segment ?? hit?.getAttribute("data-segment");
  return {
    item: itemOf({ layout, ids: { node, group } }),
    resize:
      corner === undefined
        ? undefined
        : layout.groups.find((one) => one.id === corner),
    wire,
    segment: segmentOf({
      wire,
      hit: {
        given,
        point: () => pointOf?.(event),
      },
    }),
  };
};

/** 押した線の区間（`data-segment` が無ければ、ポインターに一番近い区間） */
const segmentOf = ({
  wire,
  hit,
}: {
  wire: PlacedWire | undefined;
  hit: {
    given: string | null | undefined;
    point: () => [number, number] | undefined;
  };
}): number | undefined => {
  if (!wire) return undefined;
  return hit.given === null || hit.given === undefined
    ? nearestSegment({ wire, point: hit.point() })
    : Number(hit.given);
};

/** 今描いている線の区間を、区間と直角の向きへ動かした状態（線に区間が無ければ `undefined`） */
const moveSegment = ({
  state,
  layout,
  move: { wire, segment, dx, dy },
}: {
  state: MapState;
  layout: MapLayout;
  move: { wire: PlacedWire; segment: number; dx: number; dy: number };
}): MapState | undefined => {
  const axis = shiftAxisOf({ points: wire.points, segment });
  if (axis === undefined) return undefined;
  return {
    ...state,
    wireShifts: addShift({
      layout,
      wireShifts: state.wireShifts,
      moved: {
        drawn: wire,
        segment,
        offset: Math.round(axis === 0 ? dx : dy),
      },
    }),
  };
};

/** ドラッグで (dx, dy) だけ動かした状態（動かせなければ `undefined`） */
const dragged = ({
  state,
  move,
}: {
  state: MapState;
  move: { layout: MapLayout; target: DragTarget; dx: number; dy: number };
}): MapState | undefined => {
  const { layout, target, dx, dy } = move;
  const { item, resize, wire, segment } = target;
  if (resize) {
    return {
      ...state,
      groupSizes: {
        ...state.groupSizes,
        [resize.id]: resizeGroup({
          layout,
          group: resize,
          delta: { dw: dx, dh: dy },
        }),
      },
    };
  }
  if (item) {
    return {
      ...state,
      positions: {
        ...state.positions,
        [item.id]: moveItem({ layout, item, delta: { dx, dy } }),
      },
    };
  }
  if (wire && segment !== undefined)
    return moveSegment({ state, layout, move: { wire, segment, dx, dy } });
  return state;
};

/** 押した場所（ノード・グループのタイトルの行と縁・グループの角・線の区間）からドラッグを始める。角ではグループの大きさを変える。4px 動くまでは押した扱い。`pointercancel` で動かした分を戻す */
export const startDrag = ({
  event,
  layout,
  onMove,
  onClick,
  state: stateOption,
  scale: scaleOption,
  pointOf,
}: {
  event: PointerEvent;
  /** 線の区間のずらしを適用する前の配置 */
  layout: MapLayout;
  state: MapState;
  onMove: (state: MapState) => void;
  onClick: () => void;
  /** 図の中身の座標とポインターの座標の比 */
  scale?: number;
  /** ポインターの位置を図の中身の座標にする（線の区間を data-segment で指さないときに使う） */
  pointOf?: (event: PointerEvent) => [number, number];
}): void => {
  const up = () => {
    release();
    if (!moved) onClick();
  };
  // ブラウザが指のドラッグを文書のスクロールに切り替えたときは、動かした分を押した時点の状態に戻す
  const cancel = () => {
    release();
    if (moved) onMove(stateOption);
  };
  const scale = scaleOption ?? 1;
  const target = dragTargetOf({
    layout: {
      ...layout,
      wires: applyWireShifts({ layout, state: stateOption }).wires,
    },
    context: { event, pointOf },
  });
  const startX = event.clientX;
  const startY = event.clientY;
  // マウスとペンはポインターを押した要素に捕まえ、ブラウザのドラッグとスクロールを始めない（指はスクロールに任せる）
  if (event.pointerType !== "touch") {
    if (event.target instanceof Element)
      event.target.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  let moved = false;
  const move = (next: PointerEvent) => {
    const dx = (next.clientX - startX) / scale;
    const dy = (next.clientY - startY) / scale;
    if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    moved = true;
    // 移動量は押した位置からの合計のため、動かすたびに、押した時点の状態から求める
    const after = dragged({
      state: {
        ...stateOption,
        positions: freezePositions({
          layout,
          positions: stateOption.positions,
        }),
      },
      move: { layout, target, dx, dy },
    });
    if (after !== undefined) onMove(after);
  };
  const release = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
};

/** 軸の向きに動かせる区間のうち、線の真ん中に最も近い区間の番号（無ければ `undefined`） */
const middleSegment = ({
  points,
  axis,
}: {
  points: Array<[number, number]>;
  axis: 0 | 1;
}): number | undefined => {
  const middle = (points.length - 2) / 2;
  const distanceOf = (segment: number): number => Math.abs(segment - middle);
  const [nearest] = points
    .map((...[, segment]) => segment)
    .filter((segment) => shiftAxisOf({ points, segment }) === axis)
    .sort((...[a, b]) => distanceOf(a) - distanceOf(b));
  return nearest;
};

/** 端のノードの中に入って描かなくなった区間を、直前のずらしに加算して続けて動かした状態（直前のずらしの軸が違えば `undefined`） */
const moveHiddenSegment = ({
  state,
  layout,
  move: { id, axis, offset },
}: {
  state: MapState;
  layout: MapLayout;
  move: { id: string; axis: 0 | 1; offset: number };
}): MapState | undefined => {
  const wire = layout.wires.find((item) => item.id === id);
  const shifts = applyWireShifts({ layout, state }).wireShifts[id] ?? [];
  const last = shifts.at(-1);
  if (!wire || !last) return undefined;
  const before = shifts.slice(0, -1);
  const points = shiftPoints({
    points: wire.points,
    shifts: before,
    ends: endRectsOf({ layout, wire }),
  });
  if (!points || shiftAxisOf({ points, segment: last.segment }) !== axis)
    return undefined;
  const next = [...before, { ...last, offset: last.offset + offset }];
  return { ...state, wireShifts: { ...state.wireShifts, [id]: next } };
};

/** フォーカスしたノード・グループを (dx, dy) だけ、線は、その向きに動かせる真ん中に最も近い区間を動かした状態を返す。動かせないときは undefined */
export const moveByKey = ({
  layout,
  target,
  dx,
  dy,
  state: stateOption,
}: {
  /** 線の区間のずらしを適用する前の配置 */
  layout: MapLayout;
  state: MapState;
  /** 動かすノード・グループ・線（線は、向きに動かせる真ん中に最も近い区間を動かす） */
  target: { node?: string; group?: string; wire?: string };
  dx: number;
  dy: number;
}): MapState | undefined => {
  const state = {
    ...stateOption,
    positions: freezePositions({ layout, positions: stateOption.positions }),
  };
  const item = itemOf({
    layout,
    ids: { node: target.node, group: target.group },
  });
  if (item) {
    const next = moveItem({ layout, item, delta: { dx, dy } });
    const before = state.positions[item.id];
    if (before && before.x === next.x && before.y === next.y) return undefined;
    return { ...state, positions: { ...state.positions, [item.id]: next } };
  }
  const wire = applyWireShifts({ layout, state: stateOption }).wires.find(
    (one) => one.id === target.wire,
  );
  if (!wire || wire.points.length < 2) return undefined;
  const axis = dx === 0 ? 1 : 0;
  const segment = middleSegment({ points: wire.points, axis });
  if (segment === undefined)
    return moveHiddenSegment({
      state: stateOption,
      layout,
      move: { id: wire.id, axis, offset: axis === 0 ? dx : dy },
    });
  return moveSegment({
    state: stateOption,
    layout,
    move: { wire, segment, dx, dy },
  });
};

/** 区間から点までの直角の向きの距離（点が区間の範囲の外なら `undefined`） */
const segmentDistance = ({
  segment: [a, b],
  point,
}: {
  segment: [[number, number], [number, number]];
  point: [number, number];
}): number | undefined => {
  const horizontal = a[1] === b[1];
  const along = horizontal ? 0 : 1;
  const across = horizontal ? 1 : 0;
  const within =
    point[along] >= Math.min(a[along], b[along]) - 4 &&
    point[along] <= Math.max(a[along], b[along]) + 4;
  return within ? Math.abs(point[across] - a[across]) : undefined;
};

/** 線の区間のうち、点に一番近い区間の番号 */
export const nearestSegment = ({
  wire,
  point,
}: {
  wire: PlacedWire;
  point: [number, number] | undefined;
}): number | undefined => {
  if (!point) return undefined;
  let best: { index: number; distance: number } | undefined;
  for (let index = 0; index < wire.points.length - 1; index += 1) {
    const distance = segmentDistance({
      segment: [
        defined(wire.points[index]) satisfies [number, number],
        defined(wire.points[index + 1]) satisfies [number, number],
      ],
      point,
    });
    if (
      distance !== undefined &&
      (best === undefined || distance < best.distance)
    )
      best = { index, distance };
  }
  return best?.index;
};

/** フォーカスしたグループの角で、グループの幅と高さを (dw, dh) だけ変えた状態を返す。変えられないときは undefined */
export const resizeByKey = ({
  layout,
  state,
  dw,
  dh,
  group: groupOption,
}: {
  layout: MapLayout;
  state: MapState;
  group: string;
  dw: number;
  dh: number;
}): MapState | undefined => {
  const group = layout.groups.find((one) => one.id === groupOption);
  if (!group) return undefined;
  const size = resizeGroup({ layout, group, delta: { dw, dh } });
  if (size.w === group.w && size.h === group.h) return undefined;
  return {
    ...state,
    groupSizes: { ...state.groupSizes, [group.id]: size },
  };
};
