import { afterEach, expect, test, vi } from "vitest";
import type { MapState } from "../../../../src/map/state.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";

/** ドラッグを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadDrag = () => import("../../../../src/map/drag.ts");

afterEach(() => {
  removeRoots();
  vi.restoreAllMocks();
});

/** 2 つのノードと 1 本の線の配置 */
const LAYOUT = {
  width: 600,
  height: 400,
  nodes: [
    {
      id: "A",
      x: 24,
      y: 24,
      w: 120,
      h: 60,
      lines: ["A"],
      faded: false,
      ancestors: [],
    },
    {
      id: "B",
      x: 24,
      y: 160,
      w: 120,
      h: 60,
      lines: ["B"],
      faded: false,
      ancestors: [],
    },
    {
      id: "C",
      x: 300,
      y: 24,
      w: 120,
      h: 60,
      lines: ["C"],
      faded: false,
      ancestors: [],
    },
  ],
  groups: [],
  wires: [
    {
      id: "A->C",
      from: "A",
      to: "C",
      label: undefined,
      merged: undefined,
      points: [
        [144, 54],
        [200, 54],
        [200, 140],
        [360, 140],
        [360, 84],
      ] satisfies Array<[number, number]>,
    },
  ],
};

/** 空の状態 */
const STATE = {
  collapsed: [],
  entered: undefined,
  selected: [],
  positions: {},
  wireShifts: {},
  order: undefined,
  height: undefined,
  groupSizes: {},
};

/** 要素をドラッグする（pointerdown → move → up） */
const drag = ({
  target,
  delta: { dx, dy },
  start = { x: 50, y: 50 },
}: {
  target: Element;
  delta: { dx: number; dy: number };
  start?: { x: number; y: number };
}) => {
  const base = { bubbles: true, pointerId: 1, button: 0 };
  const down = new PointerEvent("pointerdown", {
    ...base,
    clientX: start.x,
    clientY: start.y,
  });
  target.dispatchEvent(down);
  window.dispatchEvent(
    new PointerEvent("pointermove", {
      ...base,
      clientX: start.x + dx,
      clientY: start.y + dy,
    }),
  );
  window.dispatchEvent(
    new PointerEvent("pointerup", {
      ...base,
      clientX: start.x + dx,
      clientY: start.y + dy,
    }),
  );
  return down;
};

/** ノードと線の要素を配置して、押したときにドラッグを始める */
const setUp = async (selector: string) => {
  const { startDrag } = await loadDrag();
  const root = createRootFromHtml(
    '<div data-node="A"></div><div data-node="B"></div><div data-node="C"></div><svg><path class="map-wire-hit" data-wire="A->C" data-segment="2"></path></svg>',
  );
  const moves: MapState[] = [];
  const clicks: number[] = [];
  const target = root.querySelector(selector) as Element;
  target.addEventListener("pointerdown", (event) => {
    startDrag({
      event: event as PointerEvent,
      layout: LAYOUT,
      state: STATE,
      onMove: (state) => moves.push(state),
      onClick: () => clicks.push(1),
    });
  });
  return { target, moves, clicks };
};

// 押しただけ（正常系）
test("test_start_drag_when_click", async () => {
  // 準備
  const { target, moves, clicks } = await setUp('[data-node="A"]');
  // 実行
  drag({ target, delta: { dx: 3, dy: 0 } });
  // 検証
  expect(clicks).toHaveLength(1);
  expect(moves).toHaveLength(0);
});

// ノードを動かす（正常系）
test("test_start_drag_when_node", async () => {
  // 準備
  const { target, moves } = await setUp('[data-node="A"]');
  // 実行
  drag({ target, delta: { dx: 0, dy: 40 } });
  // 検証: 位置は親の中身の左上（最上位は図の余白の内側 24, 24）からの座標
  const last = defined(moves.at(-1));
  expect(last.positions["A"]).toEqual({ x: 0, y: 40 });
  expect(last.positions["C"]).toEqual({ x: 276, y: 0 });
});

// 近づけすぎ（正常系）
test("test_start_drag_when_blocked", async () => {
  // 準備
  const { target, moves } = await setUp('[data-node="A"]');
  // 実行: B の上端（160）との間が 10px になる位置（A の下端 150）まで動かす
  drag({ target, delta: { dx: 0, dy: 66 } });
  // 検証: 間が 16px の位置（A の図の y が 84。親の中身からは 60）で止まる
  const last = defined(moves.at(-1));
  expect(last.positions["A"]?.y).toBe(60);
});

// つなぎ替え（正常系）
test("test_start_drag_when_reattach", async () => {
  // 準備
  const { target, moves } = await setUp(".map-wire-hit");
  // 実行: C の下を通る真ん中の区間（y が 140）を、C の上（y が 24 より上）まで動かす
  drag({ target, delta: { dx: 0, dy: -150 }, start: { x: 280, y: 140 } });
  // 検証
  const last = defined(moves.at(-1));
  expect(last.wireShifts["A->C"]?.[0]).toMatchObject({
    segment: 2,
    offset: -150,
  });
  const { applyWireShifts } = await loadDrag();
  const { wires } = applyWireShifts({ layout: LAYOUT, state: last });
  const points: Array<[number, number]> = defined(wires[0]?.points);
  // 動かした区間は離した位置（y が -10）に残り、端は C の上の辺に付く
  expect(points.some(([, y]) => y === -10)).toBe(true);
  expect(points.at(-1)?.[1]).toBe(24);
});

// ノード（正常系）
test("test_move_by_key_when_node", async () => {
  // 準備
  const { moveByKey } = await loadDrag();
  // 実行
  const next = moveByKey({
    layout: LAYOUT,
    state: STATE,
    target: { node: "A" },
    dx: 0,
    dy: 8,
  });
  // 検証
  expect(next?.positions["A"]).toEqual({ x: 0, y: 8 });
});

// 線の真ん中の区間（正常系）
test("test_move_by_key_when_wire", async () => {
  // 準備
  const { moveByKey } = await loadDrag();
  // 実行
  const next = moveByKey({
    layout: LAYOUT,
    state: STATE,
    target: { wire: "A->C" },
    dx: 8,
    dy: 0,
  });
  // 検証
  expect(next?.wireShifts["A->C"]?.[0]).toMatchObject({
    segment: 1,
    offset: 8,
  });
});

// 動かせない（正常系）
test("test_move_by_key_when_blocked", async () => {
  // 準備
  const { moveByKey } = await loadDrag();
  // 実行・検証
  expect(
    moveByKey({
      layout: LAYOUT,
      state: STATE,
      target: { node: "A" },
      dx: 0,
      dy: -8,
    }),
  ).toBeUndefined();
});

// pointercancel で動かした分を戻し、その後の移動で動かさない（正常系）
test("test_start_drag_when_cancelled", async () => {
  // 準備
  const { target, moves, clicks } = await setUp('[data-node="A"]');
  const base = { bubbles: true, pointerId: 1, button: 0, pointerType: "touch" };
  // 実行: 下へ 40px 動かしてから pointercancel、続けてさらに下へ 40px
  target.dispatchEvent(
    new PointerEvent("pointerdown", { ...base, clientX: 50, clientY: 50 }),
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { ...base, clientX: 50, clientY: 90 }),
  );
  window.dispatchEvent(
    new PointerEvent("pointercancel", { ...base, clientX: 50, clientY: 90 }),
  );
  const count = moves.length;
  window.dispatchEvent(
    new PointerEvent("pointermove", { ...base, clientX: 50, clientY: 130 }),
  );
  // 検証: pointercancel で押した時点の状態に戻り、その後は onMove を呼ばない
  expect(count).toBeGreaterThanOrEqual(2);
  expect(moves.at(-1)).toBe(STATE);
  expect(moves).toHaveLength(count);
  expect(clicks).toHaveLength(0);
});

/** グループ page の中のノード A の配置（右のノード B を置くかと、タイトルの行の高さは引数で決める） */
const groupLayout = ({
  right,
  titleHeight = 36,
}: {
  right?: number;
  titleHeight?: number;
} = {}) => {
  const node = ({
    id,
    x,
    y,
    ancestors,
  }: {
    id: string;
    x: number;
    y: number;
    ancestors: string[];
  }) => ({
    id,
    x,
    y,
    w: 120,
    h: 60,
    lines: [id],
    faded: false,
    ancestors,
  });
  return {
    width: 600,
    height: 400,
    nodes: [
      node({ id: "A", x: 48, y: 48 + titleHeight, ancestors: ["page"] }),
      ...(right === undefined
        ? []
        : [node({ id: "B", x: 192 + right, y: 24, ancestors: [] })]),
    ],
    groups: [
      {
        id: "page",
        title: "page",
        x: 24,
        y: 24,
        w: 168,
        h: 108 + titleHeight,
        ancestors: [],
        collapsed: false,
        faded: false,
        titleHeight,
      },
    ],
    wires: [],
  };
};

/** グループの縁の帯・角のボタンを配置して、押したときにドラッグを始める */
const setUpGroup = async (selector: string) => {
  const { startDrag } = await loadDrag();
  const root = createRootFromHtml(
    '<div data-group="page"><div class="map-group-bar is-left"></div><button class="map-group-resize"></button><div data-node="A"></div></div>',
  );
  const moves: MapState[] = [];
  const target = root.querySelector(selector) as Element;
  target.addEventListener("pointerdown", (event) => {
    startDrag({
      event: event as PointerEvent,
      layout: groupLayout(),
      state: STATE,
      onMove: (state) => moves.push(state),
      onClick: () => undefined,
    });
  });
  return { target, moves };
};

// グループの角で大きさを変える（正常系）
test("test_start_drag_when_group_corner", async () => {
  // 準備
  const { target, moves } = await setUpGroup(".map-group-resize");
  // 実行
  drag({ target, delta: { dx: 40, dy: 40 } });
  // 検証
  const last = defined(moves.at(-1));
  expect(last.groupSizes["page"]).toEqual({ w: 208, h: 184 });
  expect(last.positions["A"] ?? { x: 0, y: 0 }).toEqual({ x: 0, y: 0 });
});

// グループの縁で動かす（正常系）
test("test_start_drag_when_group_edge", async () => {
  // 準備
  const { target, moves } = await setUpGroup(".map-group-bar.is-left");
  // 実行
  drag({ target, delta: { dx: 30, dy: 0 } });
  // 検証: 中のノードはグループの中身の左上からの座標のまま、グループが 30 動く
  const last = defined(moves.at(-1));
  expect(last.positions["page"]).toEqual({ x: 30, y: 0 });
  expect(last.positions["A"]).toEqual({ x: 0, y: 0 });
});

// 広げる（正常系）
test("test_resize_by_key", async () => {
  // 準備
  const { resizeByKey } = await loadDrag();
  // 実行
  const next = resizeByKey({
    layout: groupLayout(),
    state: STATE,
    group: "page",
    dw: 8,
    dh: 32,
  });
  // 検証
  expect(next?.groupSizes["page"]).toEqual({ w: 176, h: 176 });
});

// 中身より小さくしない（正常系）
test("test_resize_by_key_when_min", async () => {
  // 準備
  const { resizeByKey } = await loadDrag();
  // 実行・検証: 今の大きさが中のノードを囲む大きさ
  expect(
    resizeByKey({
      layout: groupLayout(),
      state: STATE,
      group: "page",
      dw: -32,
      dh: 0,
    }),
  ).toBeUndefined();
});

// ほかのノードに近づけない（正常系）
test("test_resize_by_key_when_blocked", async () => {
  // 準備
  const { resizeByKey } = await loadDrag();
  // 実行: 右のノードとの間が 20px
  const next = resizeByKey({
    layout: groupLayout({ right: 20 }),
    state: STATE,
    group: "page",
    dw: 32,
    dh: 0,
  });
  // 検証: 間が 16px になる手前まで
  expect(next?.groupSizes["page"]).toEqual({ w: 172, h: 144 });
});

// マウスではポインターを捕まえる（正常系）
test("test_start_drag_when_mouse_captured", async () => {
  // 準備
  const { startDrag } = await loadDrag();
  const root = createRootFromHtml('<div data-node="A"></div>');
  const target = root.querySelector('[data-node="A"]') as Element;
  const capture = vi
    .spyOn(Element.prototype, "setPointerCapture")
    .mockImplementation(() => undefined);
  const events: PointerEvent[] = [];
  target.addEventListener("pointerdown", (event) => {
    events.push(event as PointerEvent);
    startDrag({
      event: event as PointerEvent,
      layout: LAYOUT,
      state: STATE,
      onMove: () => undefined,
      onClick: () => undefined,
    });
  });
  const press = ({
    pointerType,
    pointerId,
  }: {
    pointerType: string;
    pointerId: number;
  }) =>
    target.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        pointerId,
        pointerType,
        clientX: 50,
        clientY: 50,
      }),
    );
  // 実行: マウスで押してから離し、指で押す
  press({ pointerType: "mouse", pointerId: 7 });
  window.dispatchEvent(
    new PointerEvent("pointerup", { bubbles: true, pointerId: 7 }),
  );
  press({ pointerType: "touch", pointerId: 8 });
  window.dispatchEvent(
    new PointerEvent("pointercancel", { bubbles: true, pointerId: 8 }),
  );
  // 検証
  expect(capture).toHaveBeenCalledTimes(1);
  expect(capture).toHaveBeenCalledWith(7);
  expect(events[0]?.defaultPrevented).toBe(true);
  expect(events[1]?.defaultPrevented).toBe(false);
});

/** 左下のノード A の右の辺から出て、右上のノード C の下の辺に入る L 字の線の配置 */
const lLayout = (cTop = 24) => ({
  width: 600,
  height: 400,
  nodes: [
    {
      id: "A",
      x: 24,
      y: 200,
      w: 120,
      h: 60,
      lines: ["A"],
      faded: false,
      ancestors: [],
    },
    {
      id: "C",
      x: 300,
      y: cTop,
      w: 120,
      h: 60,
      lines: ["C"],
      faded: false,
      ancestors: [],
    },
    {
      id: "X",
      x: 440,
      y: 120,
      w: 80,
      h: 40,
      lines: ["X"],
      faded: false,
      ancestors: [],
    },
  ],
  groups: [],
  wires: [
    {
      id: "A->C",
      from: "A",
      to: "C",
      label: undefined,
      merged: undefined,
      points: [
        [144, 230],
        [360, 230],
        [360, cTop + 60],
      ] satisfies Array<[number, number]>,
    },
  ],
});

/** 点が矩形のどの辺の上にあるか */
const sideOn = ({
  rect,
  point: [x, y],
}: {
  rect: { x: number; y: number; w: number; h: number };
  point: [number, number];
}): string | undefined => {
  const inX = x >= rect.x && x <= rect.x + rect.w;
  const inY = y >= rect.y && y <= rect.y + rect.h;
  const sides: Array<[string, boolean]> = [
    ["top", y === rect.y && inX],
    ["bottom", y === rect.y + rect.h && inX],
    ["left", x === rect.x && inY],
    ["right", x === rect.x + rect.w && inY],
  ];
  return sides.find(([, on]) => on)?.[0];
};

/** 全ての区間が水平か垂直か */
const orthogonal = (points: Array<[number, number]>): boolean =>
  points
    .slice(1)
    .every(
      (...[[x, y], index]) =>
        x === (defined(points[index]) satisfies [number, number])[0] ||
        y === (defined(points[index]) satisfies [number, number])[1],
    );

// 動かした区間を保つ（正常系）
test("test_apply_wire_shifts_when_inside_edge", async () => {
  // 準備
  const { applyWireShifts } = await loadDrag();
  const layout = lLayout();
  // 実行: 縦の区間（番号 1）を C の左右の端の内側で右へ 20px
  const { wires } = applyWireShifts({
    layout,
    state: {
      wireShifts: { "A->C": [{ segment: 1, offset: 20, count: 3 }] },
    },
  });
  // 検証
  const points: Array<[number, number]> = defined(wires[0]?.points);
  const [a, c] = [layout.nodes[0], layout.nodes[1]];
  expect(points.some(([x, y]) => x === 380 && y < 230)).toBe(true);
  expect(
    sideOn({
      rect: defined(a),
      point: defined(points[0]) satisfies [number, number],
    }),
  ).toBe("right");
  expect(sideOn({ rect: defined(c), point: defined(points.at(-1)) })).toBe(
    "bottom",
  );
  expect(orthogonal(points)).toBe(true);
});

// 越えた側の辺へ回り込む（正常系）
test("test_apply_wire_shifts_when_beyond_edge", async () => {
  // 準備
  const { applyWireShifts } = await loadDrag();
  const layout = lLayout();
  // 実行: 縦の区間を C の右端（420）より 30px 右（450）へ
  const { wires } = applyWireShifts({
    layout,
    state: {
      wireShifts: { "A->C": [{ segment: 1, offset: 90, count: 3 }] },
    },
  });
  // 検証
  const points: Array<[number, number]> = defined(wires[0]?.points);
  const c = layout.nodes[1];
  expect(sideOn({ rect: defined(c), point: defined(points.at(-1)) })).toBe(
    "right",
  );
  expect(points.some(([x, y]) => x === 450 && y < 230)).toBe(true);
  expect(orthogonal(points)).toBe(true);
});

// ノードを動かした後も浮かない（正常系）
test("test_apply_wire_shifts_when_node_moved", async () => {
  // 準備: C を上へ 40px 動かした配置（自動の経路は C の新しい下の辺 44 まで）
  const { applyWireShifts } = await loadDrag();
  const layout = lLayout(-16);
  // 実行
  const { wires } = applyWireShifts({
    layout,
    state: {
      wireShifts: { "A->C": [{ segment: 1, offset: 20, count: 3 }] },
    },
  });
  // 検証
  const points: Array<[number, number]> = defined(wires[0]?.points);
  const [a, c] = [layout.nodes[0], layout.nodes[1]];
  expect(
    sideOn({
      rect: defined(a),
      point: defined(points[0]) satisfies [number, number],
    }),
  ).toBeDefined();
  expect(
    sideOn({ rect: defined(c), point: defined(points.at(-1)) }),
  ).toBeDefined();
});

// 点の数が変わった線のずらしは捨てる（正常系）
test("test_apply_wire_shifts_when_points_changed", async () => {
  // 準備
  const { applyWireShifts } = await loadDrag();
  const layout = lLayout();
  // 実行
  const { wires, wireShifts } = applyWireShifts({
    layout,
    state: {
      wireShifts: { "A->C": [{ segment: 1, offset: 20, count: 5 }] },
    },
  });
  // 検証
  expect(wires[0]?.points).toEqual(layout.wires[0]?.points);
  expect(wireShifts["A->C"]).toBeUndefined();
});

// 改行を持つタイトルのグループの中のノード（正常系）
test("test_start_drag_when_multiline_group_title", async () => {
  // 準備
  const { startDrag } = await loadDrag();
  const root = createRootFromHtml(
    '<div data-group="page"><div data-node="A"></div></div>',
  );
  const target = root.querySelector('[data-node="A"]') as Element;
  const moves: MapState[] = [];
  target.addEventListener("pointerdown", (event) => {
    startDrag({
      event: event as PointerEvent,
      layout: groupLayout({ titleHeight: 48 }),
      state: STATE,
      onMove: (state) => moves.push(state),
      onClick: () => undefined,
    });
  });
  // 実行
  drag({ target, delta: { dx: 0, dy: 20 } });
  // 検証
  expect(defined(moves.at(-1)).positions["A"]).toEqual({ x: 0, y: 20 });
});

// 改行を持つタイトルのグループの下限（正常系）
test("test_resize_by_key_when_multiline_group_title", async () => {
  // 準備
  const { resizeByKey } = await loadDrag();
  // 実行・検証
  expect(
    resizeByKey({
      layout: groupLayout({ titleHeight: 48 }),
      state: STATE,
      group: "page",
      dw: 0,
      dh: -32,
    }),
  ).toBeUndefined();
});

/** 線の区間を続けて動かす。1 回ごとに、今の状態で描いた線の区間を押して離し、離した後の状態と、描いた線の点を返却する */
const dragWires = async ({
  layout = lLayout(),
  state = STATE,
  moves,
}: {
  layout?: ReturnType<typeof lLayout>;
  state?: MapState;
  /** 動かす区間の番号と、途中の位置を含む移動量 */
  moves: Array<{ segment: number; path: Array<[number, number]> }>;
}) => {
  const { startDrag, applyWireShifts } = await loadDrag();
  let current: MapState = state;
  let updates = 0;
  const root = createRootFromHtml(
    '<svg><path class="map-wire-hit" data-wire="A->C"></path></svg>',
  );
  const target = root.querySelector(".map-wire-hit") as Element;
  target.addEventListener("pointerdown", (event) => {
    startDrag({
      event: event as PointerEvent,
      layout,
      state: current,
      onMove: (next) => {
        updates += 1;
        current = next;
      },
      onClick: () => {},
    });
  });
  const base = { bubbles: true, pointerId: 1, button: 0 };
  for (const { segment, path } of moves) {
    target.setAttribute("data-segment", String(segment));
    target.dispatchEvent(
      new PointerEvent("pointerdown", { ...base, clientX: 0, clientY: 0 }),
    );
    for (const [clientX, clientY] of path)
      window.dispatchEvent(
        new PointerEvent("pointermove", { ...base, clientX, clientY }),
      );
    window.dispatchEvent(new PointerEvent("pointerup", base));
  }
  const { wires, wireShifts } = applyWireShifts({ layout, state: current });
  const points: Array<[number, number]> = defined(wires[0]?.points);
  return { state: current, points, applied: wireShifts["A->C"], updates };
};

// 同じ区間を続けて動かす（正常系）
test("test_start_drag_when_wire_moved_repeatedly", async () => {
  // 準備・実行: 縦の区間（x が 360）を、途中の移動を挟んで右へ 5px ずつ 2 回
  const { state, points } = await dragWires({
    moves: [
      {
        segment: 1,
        path: [
          [4, 0],
          [5, 0],
        ],
      },
      {
        segment: 1,
        path: [
          [4, 0],
          [5, 0],
        ],
      },
    ],
  });
  // 検証: 経路が同じため、直前の記録に加算する
  expect(points).toEqual([
    [144, 230],
    [370, 230],
    [370, 84],
  ]);
  expect(state.wireShifts["A->C"]).toEqual([
    { segment: 1, offset: 10, count: 3 },
  ]);
});

// 逆向きに動かす（正常系）
test("test_start_drag_when_wire_moved_back", async () => {
  // 準備・実行
  const { points } = await dragWires({
    moves: [
      { segment: 1, path: [[20, 0]] },
      { segment: 1, path: [[-12, 0]] },
    ],
  });
  // 検証
  expect(points[1]).toEqual([368, 230]);
});

// 別の区間と組み合わせる（正常系）
test("test_start_drag_when_other_segment_moved", async () => {
  // 準備・実行
  const { state, points } = await dragWires({
    moves: [
      { segment: 1, path: [[20, 0]] },
      { segment: 0, path: [[0, -10]] },
      { segment: 1, path: [[10, 0]] },
    ],
  });
  // 検証: 動かした順に記録する
  expect(points).toEqual([
    [144, 220],
    [390, 220],
    [390, 84],
  ]);
  expect(
    state.wireShifts["A->C"]?.map(({ segment, offset }) => [segment, offset]),
  ).toEqual([
    [1, 20],
    [0, -10],
    [1, 10],
  ]);
});

// 端のノードの外へ回り込んだ線を続けて動かす（正常系）
test("test_start_drag_when_wire_around_moved_again", async () => {
  // 準備・実行: C の右端（420）より 30px 右（450）へ動かし、続けて 10px 右へ動かす
  const { points } = await dragWires({
    moves: [
      { segment: 1, path: [[90, 0]] },
      { segment: 1, path: [[10, 0]] },
    ],
  });
  // 検証: 区間は x が 460 に残り、端は C の右の辺に付く
  expect(points).toEqual([
    [144, 230],
    [460, 230],
    [460, 54],
    [420, 54],
  ]);
});

// 回り込みで増えた区間を動かす（正常系）
test("test_start_drag_when_added_segment_moved", async () => {
  // 準備・実行: 回り込んだ後の、C の右の辺へ入る横の区間（番号 2）を上へ 10px 動かす
  const { points } = await dragWires({
    moves: [
      { segment: 1, path: [[90, 0]] },
      { segment: 2, path: [[0, -10]] },
    ],
  });
  // 検証
  expect(points).toEqual([
    [144, 230],
    [450, 230],
    [450, 44],
    [420, 44],
  ]);
});

// ノードの角の近くへ動かした線を続けて動かす（正常系。一直線に並ぶ区間を残すと、線が斜めになる）
test("test_start_drag_when_wire_near_corner_moved_again", async () => {
  // 準備・実行: 縦の区間を C の左の端から 4px 内側（304）へ動かし、続けて横の区間を下へ動かす
  const { points } = await dragWires({
    moves: [
      { segment: 1, path: [[-56, 0]] },
      { segment: 0, path: [[0, 10]] },
    ],
  });
  // 検証
  expect(orthogonal(points)).toBe(true);
  expect(points[0]).toEqual([144, 240]);
  expect(points[1]).toEqual([304, 240]);
});

// 使用できない古い記録を引き継がない（正常系）
test("test_start_drag_when_stale_shift", async () => {
  // 準備: 点の数が合わない記録
  const state = {
    ...STATE,
    wireShifts: { "A->C": [{ segment: 1, offset: 40, count: 5 }] },
  };
  // 実行
  const { points, applied } = await dragWires({
    state,
    moves: [{ segment: 1, path: [[10, 0]] }],
  });
  // 検証
  expect(points[1]).toEqual([370, 230]);
  expect(applied).toEqual([{ segment: 1, offset: 10, count: 3 }]);
});

// 元の位置へ戻した線は、記録を増やさない（正常系）
test("test_start_drag_when_wire_returned", async () => {
  // 準備・実行
  const { state, updates } = await dragWires({
    moves: [
      {
        segment: 1,
        path: [
          [10, 0],
          [0, 0],
        ],
      },
    ],
  });
  // 検証
  expect(updates).toBe(2);
  expect(state.wireShifts).toEqual({});
});

// ドラッグとキーを組み合わせる（正常系）
test("test_move_by_key_when_wire_moved_repeatedly", async () => {
  // 準備: 縦の区間（番号 1）を右へ 5px ドラッグした状態
  const { moveByKey, applyWireShifts } = await loadDrag();
  const layout = {
    ...LAYOUT,
    nodes: LAYOUT.nodes,
  };
  let state: MapState = {
    ...STATE,
    wireShifts: { "A->C": [{ segment: 1, offset: 5, count: 5 }] },
  };
  // 実行: 真ん中の区間を右へ 8px ずつ 2 回
  for (let count = 0; count < 2; count += 1)
    state = defined(
      moveByKey({ layout, state, target: { wire: "A->C" }, dx: 8, dy: 0 }),
    );
  // 検証
  const { wires } = applyWireShifts({ layout, state });
  const points: Array<[number, number]> = defined(wires[0]?.points);
  expect(points[1]).toEqual([221, 54]);
  expect(points[2]).toEqual([221, 140]);
});

// 2 つ目以降の記録の点の数が合わない（正常系）
test("test_apply_wire_shifts_when_later_count_mismatch", async () => {
  // 準備
  const { applyWireShifts } = await loadDrag();
  const layout = lLayout();
  // 実行
  const { wires, wireShifts } = applyWireShifts({
    layout,
    state: {
      wireShifts: {
        "A->C": [
          { segment: 1, offset: 20, count: 3 },
          { segment: 1, offset: 5, count: 9 },
        ],
      },
    },
  });
  // 検証: その線の記録を全て使用しない
  expect(wires[0]?.points).toEqual(layout.wires[0]?.points);
  expect(wireShifts["A->C"]).toBeUndefined();
});

// 線に無い区間の記録（異常系）
test("test_apply_wire_shifts_when_unknown_segment", async () => {
  // 準備
  const { applyWireShifts } = await loadDrag();
  const layout = lLayout();
  // 実行
  const { wires, wireShifts } = applyWireShifts({
    layout,
    state: { wireShifts: { "A->C": [{ segment: 8, offset: 20 }] } },
  });
  // 検証
  expect(wires[0]?.points).toEqual(layout.wires[0]?.points);
  expect(wireShifts["A->C"]).toBeUndefined();
});

/** 左の A の右の辺から、右の C の左の辺へまっすぐつなぐ線の配置 */
const straightLayout = (): ReturnType<typeof lLayout> => {
  const layout = lLayout();
  const [a, c] = [defined(layout.nodes[0]), defined(layout.nodes[1])];
  const wire = defined(layout.wires[0]);
  return {
    ...layout,
    nodes: [a, { ...c, y: a.y, h: a.h }],
    wires: [
      {
        ...wire,
        points: [
          [a.x + a.w, a.y + 20],
          [c.x, a.y + 20],
        ],
      },
    ],
  };
};

// まっすぐな線をノードの端の内側で動かす（正常系）
test("test_start_drag_when_straight_wire_inside", async () => {
  // 準備
  const layout = straightLayout();
  const [a, c] = [defined(layout.nodes[0]), defined(layout.nodes[1])];
  // 実行
  const { points } = await dragWires({
    layout,
    moves: [{ segment: 0, path: [[0, 10]] }],
  });
  // 検証
  expect(points).toEqual([
    [a.x + a.w, a.y + 30],
    [c.x, a.y + 30],
  ]);
});

// まっすぐな線をノードの端の外へ動かすと、両端を上下の辺につなぐ（正常系）
test("test_start_drag_when_straight_wire_beyond_edge", async () => {
  // 準備
  const layout = straightLayout();
  const [a, c] = [defined(layout.nodes[0]), defined(layout.nodes[1])];
  const bottom = a.y + a.h;
  // 実行: 下の端より 30px 下へ動かし、続けて 10px 下へ動かす
  const beyond = bottom + 30 - (a.y + 20);
  const first = await dragWires({
    layout,
    moves: [{ segment: 0, path: [[0, beyond]] }],
  });
  const second = await dragWires({
    layout,
    state: first.state,
    moves: [{ segment: 1, path: [[0, 10]] }],
  });
  // 検証: 動かした区間は離した位置に残る
  const pathAt = (y: number): Array<[number, number]> => [
    [a.x + a.w / 2, bottom],
    [a.x + a.w / 2, y],
    [c.x + c.w / 2, y],
    [c.x + c.w / 2, bottom],
  ];
  expect(first.points).toEqual(pathAt(bottom + 30));
  expect(second.points).toEqual(pathAt(bottom + 40));
});

// 端の外へ動かしたまっすぐな線を、端の内側へ戻す（正常系）
test("test_start_drag_when_straight_wire_returned_inside", async () => {
  // 準備
  const layout = straightLayout();
  const [a, c] = [defined(layout.nodes[0]), defined(layout.nodes[1])];
  // 実行: 上の端より 20px 上へ動かし、始めの位置より 5px 下へ戻す
  const { points } = await dragWires({
    layout,
    moves: [
      { segment: 0, path: [[0, -40]] },
      { segment: 1, path: [[0, 45]] },
    ],
  });
  // 検証
  expect(points).toEqual([
    [a.x + a.w, a.y + 25],
    [c.x, a.y + 25],
  ]);
});

/** 左上の A の右の辺から、右下の C の左の辺へ、2 回折れてつなぐ線の配置 */
const zLayout = (): ReturnType<typeof lLayout> => {
  const layout = lLayout();
  const [a, c] = [defined(layout.nodes[0]), defined(layout.nodes[1])];
  return {
    ...layout,
    nodes: [
      { ...a, x: 24, y: 24, w: 120, h: 60 },
      { ...c, x: 300, y: 200, w: 200, h: 60 },
    ],
    wires: [
      {
        ...defined(layout.wires[0]),
        points: [
          [144, 54],
          [222, 54],
          [222, 230],
          [300, 230],
        ],
      },
    ],
  };
};

// 端の区間をノードの端の外へ動かした後に、隣の区間を動かす（正常系）
test.each([
  {
    name: "始めの区間を上へ",
    move: { segment: 0, path: [[0, -57]] satisfies Array<[number, number]> },
    end: { side: "top", node: "A", at: 0 },
    moved: { axis: 1, value: -3 },
  },
  {
    name: "終わりの区間を下へ",
    move: { segment: 2, path: [[0, 60]] satisfies Array<[number, number]> },
    end: { side: "bottom", node: "C", at: -1 },
    moved: { axis: 1, value: 290 },
  },
])(
  "test_start_drag_when_end_segment_beyond_edge ($name)",
  async ({ move, end, moved }) => {
    // 準備
    const layout = zLayout();
    const rect = defined(layout.nodes.find(({ id }) => id === end.node));
    // 実行: 端の区間を端の外へ動かし、続けて縦の区間を右へ 20px 動かす
    const first = await dragWires({ layout, moves: [move] });
    const vertical = first.points.findIndex(
      (...[[x], index]) =>
        x === 222 && index > 0 && first.points[index + 1]?.[0] === 222,
    );
    const second = await dragWires({
      layout,
      state: first.state,
      moves: [{ segment: vertical, path: [[20, 0]] }],
    });
    // 検証: 越えた側の辺の中央からつなぎ、動かした区間は離した位置に残る
    for (const { points } of [first, second]) {
      expect(orthogonal(points)).toBe(true);
      expect(sideOn({ rect, point: defined(points.at(end.at)) })).toBe(
        end.side,
      );
      expect(defined(points.at(end.at))[0]).toBe(rect.x + rect.w / 2);
      expect(points.some((point) => point[moved.axis] === moved.value)).toBe(
        true,
      );
    }
    expect(second.points.filter(([x]) => x === 242)).toHaveLength(2);
  },
);

// ノードの幅の中へ動かした区間は、端の近くでも離した位置に残る（正常系）
test.each([300, 301, 304, 307, 308, 400, 492, 493, 499, 500])(
  "test_start_drag_when_wire_inside_width (%i)",
  async (x) => {
    // 準備・実行
    const { points } = await dragWires({
      layout: zLayout(),
      moves: [{ segment: 1, path: [[x - 222, 0]] }],
    });
    // 検証: 上の辺に入る。角の丸みの分だけ、内側まで延ばす
    expect(points.slice(0, -1)).toEqual([
      [144, 54],
      [x, 54],
    ]);
    const [endX, endY] = defined(points.at(-1));
    expect(endX).toBe(x);
    expect(endY).toBeGreaterThanOrEqual(200);
    expect(endY).toBeLessThanOrEqual(208);
    if (x >= 308 && x <= 492) expect(endY).toBe(200);
  },
);

// 端のノードと離れた区間を動かしても、動かしていない端の位置は変わらない（正常系）
test("test_start_drag_when_far_end_kept", async () => {
  // 準備: C の下の端から 3px の位置につながる線
  const layout = zLayout();
  const wire = defined(layout.wires[0]);
  // 実行
  const { points } = await dragWires({
    layout: {
      ...layout,
      wires: [
        {
          ...wire,
          points: [
            [144, 54],
            [180, 54],
            [180, 120],
            [260, 120],
            [260, 257],
            [300, 257],
          ],
        },
      ],
    },
    moves: [{ segment: 1, path: [[10, 0]] }],
  });
  // 検証
  expect(points.slice(-2)).toEqual([
    [260, 257],
    [300, 257],
  ]);
});

/** Alt + 矢印キーを続けて押し、押すたびの縦の区間の x を返却する */
const pressKeys = async ({
  layout,
  steps,
}: {
  layout: ReturnType<typeof lLayout>;
  steps: number[];
}): Promise<Array<number | undefined>> => {
  const { moveByKey, applyWireShifts } = await loadDrag();
  let state: MapState = STATE;
  return steps.map((dx) => {
    state = defined(
      moveByKey({ layout, state, target: { wire: "A->C" }, dx, dy: 0 }),
    );
    const points: Array<[number, number]> = defined(
      applyWireShifts({ layout, state }).wires[0]?.points,
    );
    expect(orthogonal(points)).toBe(true);
    return points.find((...[[x], index]) => x === points[index + 1]?.[0])?.[0];
  });
};

// キーで区間をノードの幅の中へ動かした後も、続けて動かし、戻せる（正常系）
test("test_move_by_key_when_wire_enters_node", async () => {
  // 準備・実行: 右へ 14 回、左へ 14 回
  const xs = await pressKeys({
    layout: zLayout(),
    steps: [...Array<number>(14).fill(8), ...Array<number>(14).fill(-8)],
  });
  // 検証
  expect(xs).toEqual([
    ...Array.from({ length: 14 }, (...[, index]) => 230 + index * 8),
    ...Array.from({ length: 14 }, (...[, index]) => 326 - index * 8),
  ]);
});

// キーで動かした区間がノードの中に隠れた後も、戻せる（正常系）
test("test_move_by_key_when_wire_hidden_in_node", async () => {
  // 準備: 高さが重なる 2 つのノードの間で、縦の区間が C の中に隠れる配置
  const base = zLayout();
  const [a, c] = [defined(base.nodes[0]), defined(base.nodes[1])];
  const layout = {
    ...base,
    nodes: [a, { ...c, y: 44 }],
    wires: [
      {
        ...defined(base.wires[0]),
        points: [
          [144, 54],
          [290, 54],
          [290, 74],
          [300, 74],
        ] satisfies Array<[number, number]>,
      },
    ],
  };
  // 実行
  const xs = await pressKeys({ layout, steps: [8, 8, 8, -8, -8, -8] });
  // 検証: 隠れている間は、まっすぐな線になる
  expect(xs).toEqual([298, undefined, undefined, undefined, 298, 290]);
});

// 押した矢印の向きへ動かせる区間を選ぶ（正常系）
test("test_move_by_key_when_l_wire", async () => {
  // 準備: 横の区間と縦の区間を 1 つずつ持つ線
  const { moveByKey } = await loadDrag();
  const layout = lLayout();
  const press = (delta: { dx: number; dy: number }) =>
    moveByKey({ layout, state: STATE, target: { wire: "A->C" }, ...delta })
      ?.wireShifts["A->C"];
  // 実行・検証
  expect(press({ dx: 8, dy: 0 })).toEqual([
    { segment: 1, offset: 8, count: 3 },
  ]);
  expect(press({ dx: 0, dy: 8 })).toEqual([
    { segment: 0, offset: 8, count: 3 },
  ]);
});

// 動かした端の区間のもう一方の端が、相手のノードの高さに入る（正常系）
test("test_start_drag_when_end_segment_reaches_other_node", async () => {
  // 準備: A の左の辺から出て、左下の C の上の辺に入る線
  const base = zLayout();
  const [a, c] = [defined(base.nodes[0]), defined(base.nodes[1])];
  const layout = {
    ...base,
    nodes: [
      { ...a, x: 108, y: 24 },
      { ...c, x: 24, y: 150, w: 120, h: 62 },
    ],
    wires: [
      {
        ...defined(base.wires[0]),
        points: [
          [108, 43],
          [99, 43],
          [99, 150],
        ] satisfies Array<[number, number]>,
      },
    ],
  };
  // 実行: 端の区間を C の高さの中（190）まで下へ動かす
  const { points } = await dragWires({
    layout,
    moves: [{ segment: 0, path: [[0, 147]] }],
  });
  // 検証: A の下の辺の中央から出て、C の右の辺に入る
  expect(points).toEqual([
    [168, 84],
    [168, 190],
    [144, 190],
  ]);
});
