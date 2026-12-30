import { defined } from "../shared/narrow.logic.ts";
import {
  MAP_LAYOUT,
  type MapLayout,
  type PlacedGroup,
  type PlacedNode,
  type PlacedWire,
  type Rect,
} from "./layout.ts";
import type { MapSide, MapState } from "./state.ts";

/** この値より動かずに離したら押した扱いにする（px） */
export const DRAG_THRESHOLD_PX = 4;
/** Alt + 矢印キー 1 回で動かす量（px） */
export const KEY_MOVE_PX = 8;
/** Alt + Shift + 矢印キー 1 回で動かす量（px） */
export const KEY_MOVE_PX_LARGE = 32;
/** 端の区間を動かしたとき、ノードの辺の端から内側に取る余白（px） */
const EDGE_INSET = 8;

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

/** 点が矩形の内側（辺を除く）か */
const inside = ({
  rect,
  point: [x, y],
}: {
  rect: Rect;
  point: [number, number];
}) => x > rect.x && x < rect.x + rect.w && y > rect.y && y < rect.y + rect.h;

/** ノードの上か下の点から、ノードの上下の辺へまっすぐ入れる点 */
const enterVertically = ({
  rect,
  point: [x, y],
}: {
  rect: Rect;
  point: [number, number];
}): [number, number] | undefined => {
  if (x < rect.x + EDGE_INSET || x > rect.x + rect.w - EDGE_INSET)
    return undefined;
  if (y >= rect.y + rect.h) return [x, rect.y + rect.h];
  if (y <= rect.y) return [x, rect.y];
  return undefined;
};

/** ノードの左か右の点から、ノードの左右の辺へまっすぐ入れる点 */
const enterHorizontally = ({
  rect,
  point: [x, y],
}: {
  rect: Rect;
  point: [number, number];
}): [number, number] | undefined => {
  if (y < rect.y + EDGE_INSET || y > rect.y + rect.h - EDGE_INSET)
    return undefined;
  if (x >= rect.x + rect.w) return [rect.x + rect.w, y];
  if (x <= rect.x) return [rect.x, y];
  return undefined;
};

/** ノードの外の点から、ノードのどの辺へまっすぐ入れるか */
const enterFrom = ({
  rect,
  point,
}: {
  rect: Rect;
  point: [number, number];
}): [number, number] | undefined =>
  enterVertically({ rect, point }) ?? enterHorizontally({ rect, point });

/** 端の点がノードのどの辺にあるか */
const sideOf = ({
  rect,
  point: [x, y],
}: {
  rect: Rect;
  point: [number, number];
}): MapSide | undefined => {
  if (y === rect.y) return "top";
  if (y === rect.y + rect.h) return "bottom";
  if (x === rect.x) return "left";
  if (x === rect.x + rect.w) return "right";
  return undefined;
};

/** 端の区間を決め直す: ノードの中に入った折れ点を捨て、ノードの外の一番近い折れ点からつなぐ辺を決める */
const fixEnd = ({
  points,
  rect,
}: {
  points: Array<[number, number]>;
  rect: Rect | undefined;
}): { points: Array<[number, number]>; around: boolean } => {
  if (!rect || points.length < 3) return { points, around: false };
  let body = points.slice(0, -1);
  while (body.length > 1 && inside({ rect, point: defined(body.at(-1)) }))
    body = body.slice(0, -1);
  const last = defined(body.at(-1));
  const end = enterFrom({ rect, point: last });
  return end
    ? { points: [...body, end], around: false }
    : {
        points: [...body, ...enterAround({ rect, point: last })],
        around: true,
      };
};

/** まっすぐ入れない点から、越えた側の辺の中央へ縦横に曲げて入れる点（左右を越えたら左右の辺、それ以外は上下の辺） */
const enterAround = ({
  rect,
  point: [x, y],
}: {
  rect: Rect;
  point: [number, number];
}): Array<[number, number]> => {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  if (x >= rect.x + rect.w)
    return [
      [x, cy],
      [rect.x + rect.w, cy],
    ];
  if (x <= rect.x)
    return [
      [x, cy],
      [rect.x, cy],
    ];
  const edge = y <= rect.y ? rect.y : rect.y + rect.h;
  return [
    [cx, y],
    [cx, edge],
  ];
};

/** 線の区間のずらし */
type WireShifts = MapState["wireShifts"][string];

/** 区間のずらしを線の点に当てた点の並び */
const shiftPoints = ({
  wire,
  shifts,
}: {
  wire: PlacedWire;
  shifts: WireShifts;
}): Array<[number, number]> => {
  const points = wire.points.map((point): [number, number] => [
    point[0],
    point[1],
  ]);
  for (const { segment, offset } of shifts) {
    const a = points[segment];
    const b = points[segment + 1];
    if (!a || !b) continue;
    const axis = a[1] === b[1] ? 1 : 0;
    a[axis] += offset;
    b[axis] += offset;
  }
  return points;
};

/** 線の両端がつなぐ辺のうち、ずらす前の `routed` と異なるもの（同じ辺を記録すると、経路を引き直して、離した位置からずれる） */
const attachmentOf = ({
  points,
  routed,
  ends,
}: {
  points: Array<[number, number]>;
  /** ずらす前の線の点 */
  routed: Array<[number, number]>;
  ends: { from: Rect | undefined; to: Rect | undefined };
}): MapState["attachments"][string] => {
  const changedSide = ({
    rect,
    at,
  }: {
    rect: Rect | undefined;
    at: 0 | -1;
  }): MapSide | undefined => {
    if (rect === undefined) return undefined;
    const side = sideOf({ rect, point: defined(points.at(at)) });
    const before = sideOf({ rect, point: defined(routed.at(at)) });
    return side === before ? undefined : side;
  };
  const fromSide = changedSide({ rect: ends.from, at: 0 });
  const toSide = changedSide({ rect: ends.to, at: -1 });
  return {
    ...(fromSide ? { from: fromSide } : {}),
    ...(toSide ? { to: toSide } : {}),
  };
};

/** 線 `wire` にずらしが当てられるかを確認する関数を作る（無い・空・点の数が変わった線のずらしは当てない） */
const appliesTo =
  (wire: PlacedWire) =>
  (shifts: WireShifts | undefined): shifts is WireShifts =>
    shifts !== undefined &&
    shifts.length > 0 &&
    shifts.every(
      (shift) =>
        shift.count === undefined || shift.count === wire.points.length,
    );

/** 動かした線の区間のずらしを線の点に当て、端のつなぐ辺を決め直す。点の数が変わった線のずらしは捨てる */
export const applyWireShifts = ({
  layout,
  state,
}: {
  layout: MapLayout;
  state: Pick<MapState, "wireShifts">;
}): {
  wires: PlacedWire[];
  attachments: MapState["attachments"];
  wireShifts: MapState["wireShifts"];
} => {
  const rectOf = (id: string): Rect | undefined =>
    layout.nodes.find((node) => node.id === id) ??
    layout.groups.find((group) => group.id === id);
  const attachments: MapState["attachments"] = {};
  const wireShifts: MapState["wireShifts"] = {};
  const wires = layout.wires.map((wire) => {
    const shifts = state.wireShifts[wire.id];
    if (!appliesTo(wire)(shifts)) return wire;
    wireShifts[wire.id] = shifts;
    const from = rectOf(wire.from);
    const to = rectOf(wire.to);
    const toEnd = fixEnd({ points: shiftPoints({ wire, shifts }), rect: to });
    const fromEnd = fixEnd({ points: [...toEnd.points].reverse(), rect: from });
    const points = fromEnd.points.reverse();
    // 越えた側の辺へ回り込んだ端は記録しない（自動配置の経路を変えず、次に描くときもずらしを当てて同じ経路にする）
    attachments[wire.id] = attachmentOf({
      points,
      routed: wire.points,
      ends: {
        from: fromEnd.around ? undefined : from,
        to: toEnd.around ? undefined : to,
      },
    });
    return { ...wire, points };
  });
  return { wires, attachments, wireShifts };
};

/** 線ごとに、記録した端の辺に新しい端の辺を重ねる（記録しなかった端は前の辺のまま） */
const mergeAttachments = ({
  before,
  after,
}: {
  before: MapState["attachments"];
  after: MapState["attachments"];
}): MapState["attachments"] => {
  const merged = { ...before };
  for (const [id, ends] of Object.entries(after)) {
    merged[id] = { ...before[id], ...ends };
  }
  return merged;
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

/** 線の区間を、区間と直角の向きへ動かした状態 */
const dragWire = ({
  state,
  move,
}: {
  state: MapState;
  move: {
    layout: MapLayout;
    wire: PlacedWire;
    segment: number;
    dx: number;
    dy: number;
  };
}): MapState | undefined => {
  const { layout, wire, segment, dx, dy } = move;
  const a = wire.points[segment];
  const b = wire.points[segment + 1];
  if (!a || !b) return undefined;
  const offset = Math.round(a[1] === b[1] ? dy : dx);
  const others = (state.wireShifts[wire.id] ?? []).filter(
    (shift) => shift.segment !== segment,
  );
  const wireShifts = {
    ...state.wireShifts,
    [wire.id]: [{ segment, offset, count: wire.points.length }, ...others],
  };
  const applied = applyWireShifts({ layout, state: { wireShifts } });
  return {
    ...state,
    wireShifts,
    attachments: mergeAttachments({
      before: state.attachments,
      after: applied.attachments,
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
    return dragWire({ state, move: { layout, wire, segment, dx, dy } });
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
    layout,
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
  let state = stateOption;
  const move = (next: PointerEvent) => {
    const dx = (next.clientX - startX) / scale;
    const dy = (next.clientY - startY) / scale;
    if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    if (!moved)
      state = {
        ...state,
        positions: freezePositions({ layout, positions: state.positions }),
      };
    moved = true;
    const after = dragged({ state, move: { layout, target, dx, dy } });
    if (after === undefined) return;
    state = after;
    onMove(state);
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

/** フォーカスしたノード・グループを (dx, dy) だけ、線は真ん中の区間を区間と直角の向きへ動かした状態を返す。動かせないときは undefined */
export const moveByKey = ({
  layout,
  target,
  dx,
  dy,
  state: stateOption,
}: {
  layout: MapLayout;
  state: MapState;
  /** 動かすノード・グループ・線（線は真ん中の区間を動かす） */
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
  const wire = layout.wires.find((one) => one.id === target.wire);
  if (!wire || wire.points.length < 2) return undefined;
  return moveWireByKey({
    state: stateOption,
    move: { layout, wire, dx, dy },
  });
};

/** 線の真ん中の区間を、区間と直角の向きへ動かした状態（動かせなければ `undefined`） */
const moveWireByKey = ({
  state,
  move,
}: {
  state: MapState;
  move: {
    layout: MapLayout;
    wire: PlacedWire;
    dx: number;
    dy: number;
  };
}): MapState | undefined => {
  const { layout, wire, dx, dy } = move;
  const segment = Math.floor((wire.points.length - 2) / 2);
  const a = wire.points[segment];
  const b = wire.points[segment + 1];
  if (!a || !b) return undefined;
  const offset = a[1] === b[1] ? dy : dx;
  if (offset === 0) return undefined;
  const shifts = state.wireShifts[wire.id] ?? [];
  const old = shifts.find((shift) => shift.segment === segment)?.offset ?? 0;
  const wireShifts = {
    ...state.wireShifts,
    [wire.id]: [
      { segment, offset: old + offset, count: wire.points.length },
      ...shifts.filter((shift) => shift.segment !== segment),
    ],
  };
  const applied = applyWireShifts({ layout, state: { wireShifts } });
  return {
    ...state,
    wireShifts,
    attachments: mergeAttachments({
      before: state.attachments,
      after: applied.attachments,
    }),
  };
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
