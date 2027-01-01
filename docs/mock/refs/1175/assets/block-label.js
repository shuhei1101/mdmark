// #1175 のモック: 配布物の mount でブロック図を描き、線のラベルとブロックの重なりの避け方を案ごとに見せる。
// 案 A は列の間を、案 B は行の間を広げ、配布物が描いた図のブロック・枠・線・ラベルの位置を書き換える
import { mount } from "../../../../../dist/index.js";
import { mapOf, sceneOf } from "../../1165/assets/scene.js";

const scene = sceneOf({
  plan: ["a", "b", "now"],
  width: ["wide", "narrow"],
  data: ["normal", "long", "many", "over", "empty"],
  scheme: ["light", "dark"],
});
const catalog = document.getElementById("catalog");

/* ---------- 図のソース ---------- */

const TEXT = "申し込みの内容と本人の確認の書類を照合してから次の担当の窓口へ渡して控えを保存する処理";
const LONG = `${TEXT}と、https://example.com/applications/2026/customer_onboarding_and_billing_confirmation_v1 の一覧への登録と、-1,234,567,890 円の差額の確認`;
/** 線のラベルの文字。長い場面では全て長い文字にし、空の場面ではラベルを付けない */
const labelOf = (text) => ({ long: LONG, over: LONG, empty: "" })[scene.data] ?? text;
const link = (from, text, to) => `  ${from} ${labelOf(text) ? `-- "${labelOf(text)}" ` : ""}--> ${to}`;
const rows = Array.from({ length: { many: 6, over: 12 }[scene.data] ?? 1 }, (_, index) => index + 1);
/** `rows` の数だけ、同じ並びの行と線を繰り返す */
const repeat = (columns, row, links) =>
  ["block-beta", `  columns ${columns}`, ...rows.map((n) => `  ${row(n)}`), ...rows.flatMap(links)].join("\n");

const FIGURES = [
  ["線より長いラベル", repeat(3, (n) => `a${n}["甲 ${n}"] space b${n}["乙 ${n}"]`, (n) => [link(`a${n}`, TEXT, `b${n}`)])],
  ["同じ行に続く長いラベル", repeat(5, (n) => `a${n}["甲 ${n}"] space b${n}["乙 ${n}"] space c${n}["丙 ${n}"]`, (n) => [link(`a${n}`, TEXT, `b${n}`), link(`b${n}`, TEXT, `c${n}`)])],
  ["7 文字と 11 文字のラベル", `block-beta\n  columns 3\n  a["甲"] space b["乙"]\n  c["丙"] space d["丁"]\n${link("a", "受付を完了する", "b")}\n${link("c", "本人の確認の書類を照合", "d")}`],
  ["隣り合う列をつなぐ線", `block-beta\n  columns 2\n  a["甲"] b["乙"]\n${link("a", "申込書類", "b")}`],
  ["改行を持つラベル", `block-beta\n  columns 3\n  a["甲"] space b["乙"]\n${link("a", "申し込みの<br>内容を確認", "b")}`],
  ["縦の線のラベル", `block-beta\n  columns 2\n  a["甲"] b["乙"]\n  c["丙"] d["丁"]\n${link("a", "控えを保存する", "c")}\n${link("b", "申し込みの内容と本人の確認の書類を照合", "d")}`],
  ["入れ子のブロック", `block-beta\n  columns 3\n  a["甲"]\n  block:g1:2\n    columns 2\n    b["乙"] c["丙"]\n  end\n  d["丁"] space e["戊"]\n${link("a", "申込書類", "b")}\n${link("b", "照合の結果", "c")}\n${link("d", "控えの保存", "e")}`],
  ["重なりの無い図", `block-beta\n  columns 3\n  a["甲"] space b["乙"]\n  c["丙"] d["丁"] e["戊"]\n  a ${scene.data === "empty" ? "" : '-- "依頼" '}--> b\n  a --> c\n  d --> e`],
];

/** モックの図で使用する範囲の block-beta を、入れ子の格子と線に分ける */
const parse = (source) => {
  const root = { key: undefined, columns: 1, children: [] };
  const stack = [root];
  const links = [];
  for (const line of source.split("\n").slice(1).map((text) => text.trim())) {
    const top = stack.at(-1);
    const wire = /^(\w+) (?:-- "(.*)" )?--> (\w+)$/.exec(line);
    const block = /^block:(\w+)(?::(\d+))?$/.exec(line);
    if (wire) links.push({ from: wire[1], to: wire[3], label: wire[2] });
    else if (line.startsWith("columns ")) top.columns = Number(line.slice(8));
    else if (line === "end") stack.pop();
    else if (block) {
      const child = { key: block[1], span: Number(block[2] ?? 1), columns: 1, children: [], parent: top };
      top.children.push(child);
      stack.push(child);
    } else for (const [, key] of line.matchAll(/(\w+)(?:\[".*?"\])?/g)) top.children.push({ key: key === "space" ? undefined : key, span: 1, parent: top });
  }
  return { root, links };
};

/* ---------- 案ごとの配置 ---------- */

/** 配布物の寸法（`AXIS_GRID_LAYOUT` と入れ子の余白）と、ラベルの幅の上限・線からの離れ・ブロックの上端からの離れ（案 B）・ほかの要素との間・矢じりを隠さない左右の間・`<br>` 1 つで広がる行の間・閉じたブロックの上のボタンの高さ */
const SIZE = { cell: 156, gap: 16, row: 36, margin: 24, head: 32, pad: 8, label: 260, beside: 6, above: 4, clear: 8, arrow: 16, line: 16, grip: 30 };

const isGrid = (child) => child.children !== undefined;
const spanEnd = ({ column, span }) => column + span - 1;

/** 格子の子に、行と列の位置を付ける */
const assignCells = (grid) => {
  let [row, column] = [0, 0];
  for (const child of grid.children) {
    if (column + child.span > grid.columns) [row, column] = [row + 1, 0];
    Object.assign(child, { row, column });
    column += child.span;
    if (isGrid(child)) assignCells(child);
  }
  grid.rows = row + 1;
};

/** 描いた図の今の開閉と中へ入った範囲に合わせて、ブロックとラベルを配置し直す。`openWidths` は、入れ子のブロックを開いた状態の格子の幅 */
const relayout = ({ stage, source, openWidths }) => {
  const { root, links } = parse(source);
  const elementOf = (key) => stage.querySelector(`.mdmark-diagram-node[data-node="${key}"]`);
  const frameOf = (key) => stage.querySelector(`.map-axis-frame[data-section="${key}"]`);
  // 中へ入った図は、入れ子のブロックを全体の格子として配置する
  const only = stage.querySelector(".map-axis-trail") ? root.children.find((child) => isGrid(child) && !frameOf(child.key)) : undefined;
  const view = only ?? root;
  delete view.parent;
  assignCells(view);

  const shown = new Map();
  const grids = [];
  const collect = (grid) => {
    for (const child of grid.children) {
      if (child.key === undefined) continue;
      child.closed = isGrid(child) && elementOf(child.key) !== null;
      const register = (inner) => {
        shown.set(inner.key, child);
        inner.children?.forEach(register);
      };
      if (child.closed) register(child);
      else {
        shown.set(child.key, child);
        if (isGrid(child)) collect(child);
      }
    }
    grids.push(grid);
  };
  collect(view);

  const wires = links
    .map((entry) => ({ ...entry, a: shown.get(entry.from), b: shown.get(entry.to) }))
    .filter(({ a, b }) => a && b && a !== b);
  const labels = [...stage.querySelectorAll(".map-axis-wire-label")];
  const boxOf = (child) => {
    const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = elementOf(child.key) ?? frameOf(child.key);
    return { x, y, width, height };
  };
  const chainOf = (child) => (child.parent ? [...chainOf(child.parent), child] : [child]);
  for (const wire of wires) {
    if (wire.label !== undefined) wire.element = labels.shift();
    const [a, b] = [boxOf(wire.a), boxOf(wire.b)];
    wire.side = b.x >= a.x + a.width || a.x >= b.x + b.width;
    // 両端を、共通の格子の子まで引き上げる
    const [ca, cb] = [chainOf(wire.a), chainOf(wire.b)];
    const depth = ca.findIndex((entry, index) => entry !== cb[index]);
    Object.assign(wire, { grid: ca[depth].parent ?? view, la: ca[depth], lb: cb[depth] });
  }
  const labeled = wires.filter(({ element }) => element);

  for (const grid of grids) {
    grid.gaps = Array.from({ length: Math.max(0, grid.columns - 1) }, () => SIZE.gap);
    grid.needs = 0;
  }
  // 入れ子の列の幅は、広げる前の入れ子の枠の幅から決める
  const sizeColumns = (grid, inner) => {
    grid.cell = inner === undefined ? SIZE.cell : (inner - (grid.columns - 1) * SIZE.gap) / grid.columns;
    for (const child of grid.children)
      if (isGrid(child) && !child.closed) sizeColumns(child, child.span * grid.cell + (child.span - 1) * SIZE.gap - SIZE.pad * 2);
  };
  sizeColumns(view, undefined);

  // 行の間は、配布物と同じく `<br>` の数だけ全ての行で広げる
  const breaks = Math.max(0, ...links.map(({ label }) => (label ?? "").split("<br>").length - 1));
  const rowGap = SIZE.row + breaks * SIZE.line;
  for (const wire of labeled) {
    wire.element.classList.add("mock-label");
    wire.element.setAttribute("data-beside", "");
    // 折り返さない場合の大きさ
    wire.size = { width: wire.element.offsetWidth, height: wire.element.offsetHeight };
  }
  /** 縦の線のラベルの右側にある、隣の線・閉じたブロックのボタン・入れ子の枠の端までの幅 */
  const roomBeside = (wire) => {
    const centerOf = ({ a, b }) => {
      const lower = boxOf(a).y < boxOf(b).y ? boxOf(b) : boxOf(a);
      return lower.x + lower.width / 2;
    };
    const x = centerOf(wire);
    const lowerRow = Math.max(wire.la.row, wire.lb.row);
    const stops = [
      ...wires.filter((other) => !other.side && other.grid === wire.grid && Math.max(other.la.row, other.lb.row) === lowerRow).map(centerOf),
      ...wire.grid.children.filter((child) => child.closed && child.row === lowerRow).map((child) => boxOf(child).x),
      ...(wire.grid === view ? [] : [boxOf(wire.grid).x + boxOf(wire.grid).width]),
    ];
    return Math.min(Infinity, ...stops.filter((stop) => stop > x)) - x - SIZE.beside - SIZE.clear;
  };

  /** 線の両端の間の空いた区間のうち、最も広いもの。線が上にある側の行で、ブロックの無い列をまとめる */
  const freeRun = (wire) => {
    const [left, right] = wire.la.column < wire.lb.column ? [wire.la, wire.lb] : [wire.lb, wire.la];
    const upper = wire.la.row <= wire.lb.row ? wire.la : wire.lb;
    const taken = wire.grid.children.filter((child) => child.key !== undefined && child.row === upper.row && child.column > spanEnd(left) && child.column < right.column);
    const stops = [left, ...taken, right];
    const runs = stops.slice(1).map((stop, index) => ({ from: spanEnd(stops[index]), to: stop.column }));
    return runs.reduce((best, run) => (run.to - run.from > best.to - best.from ? run : best));
  };
  const runLength = (grid, { from, to }) =>
    grid.gaps.slice(from, to).reduce((sum, gap) => sum + gap, 0) + (to - from - 1) * grid.cell;
  // 今の配置のまま収まるラベルは折り返さず、重なるラベルのみ、幅の上限で折り返す
  for (const wire of labeled) {
    const room = wire.side ? runLength(wire.grid, freeRun(wire)) - SIZE.arrow * 2 : roomBeside(wire);
    if (wire.size.width <= room) continue;
    wire.element.style.setProperty("--mock-label-max", `${wire.side ? SIZE.label : Math.min(SIZE.label, room)}px`);
    wire.size = { width: wire.element.offsetWidth, height: wire.element.offsetHeight };
  }
  const widen = ({ grid, from, to, lack }) => {
    if (lack <= 0) return;
    for (let index = from; index < to; index += 1) grid.gaps[index] += Math.ceil(lack / (to - from));
  };
  const widthOf = (grid) => grid.columns * grid.cell + grid.gaps.reduce((sum, gap) => sum + gap, 0);
  // 内側の格子から、ラベルの幅と、広がった入れ子の枠の幅を反映する
  for (const grid of grids) {
    for (const child of grid.children)
      if (isGrid(child) && (!child.closed || openWidths.has(child.key))) {
        // 閉じても、ほかのブロックの列の位置を変えない
        if (!child.closed) openWidths.set(child.key, widthOf(child));
        const [from, to] = [child.column, spanEnd(child)];
        widen({ grid, from, to, lack: openWidths.get(child.key) + SIZE.pad * 2 - (runLength(grid, { from, to }) + 2 * grid.cell) });
      }
    if (scene.plan !== "a") continue;
    for (const wire of labeled.filter((entry) => entry.side && entry.grid === grid)) {
      wire.run = freeRun(wire);
      widen({ grid, ...wire.run, lack: wire.size.width + SIZE.arrow * 2 - runLength(grid, wire.run) });
    }
  }

  /** 格子を配置し、高さを返却する。`extra` は、行の前に加える高さ */
  const place = (grid, { x, y, width }) => {
    const gaps = grid.gaps.reduce((sum, gap) => sum + gap, 0);
    const cell = width === undefined ? grid.cell : (width - gaps) / grid.columns;
    grid.cell = cell;
    const lefts = [x];
    for (const gap of grid.gaps) lefts.push(lefts.at(-1) + cell + gap);
    grid.tops = [];
    let top = y;
    for (let row = 0; row < grid.rows; row += 1) {
      top += grid.extra?.[row] ?? 0;
      grid.tops.push(top);
      const cells = grid.children.filter((child) => child.row === row && child.key !== undefined);
      const heights = cells.map((child) => {
        const right = lefts[spanEnd(child)] + cell;
        child.box = { x: lefts[child.column], y: top, width: right - lefts[child.column], height: boxOf(child).height };
        if (isGrid(child) && !child.closed)
          child.box.height = SIZE.head + SIZE.pad + place(child, { x: child.box.x + SIZE.pad, y: top + SIZE.head, width: child.box.width - SIZE.pad * 2 });
        return child.box.height;
      });
      top += Math.max(0, ...heights) + rowGap;
    }
    return top - rowGap - y;
  };
  const start = { x: SIZE.margin, y: SIZE.margin, width: undefined };
  place(view, start);

  const middle = ({ y, height }) => y + height / 2;
  /** ラベルの下端と中心を決める */
  const spot = (wire) => {
    const { a, b, la, lb, size } = wire;
    if (!wire.side) {
      const [upper, lower] = a.box.y < b.box.y ? [a.box, b.box] : [b.box, a.box];
      const center = (upper.y + upper.height + lower.y) / 2;
      return { x: lower.x + lower.width / 2 + SIZE.beside + size.width / 2, y: center };
    }
    if (scene.plan === "b") return { x: (a.box.x + a.box.width / 2 + b.box.x + b.box.width / 2) / 2, y: Math.min(la.box.y, lb.box.y) - SIZE.above - wire.tier - size.height / 2 };
    const { grid, run } = wire;
    const left = view === grid ? SIZE.margin : grid.box.x + SIZE.pad;
    const edge = (count) => left + count * grid.cell + grid.gaps.slice(0, count).reduce((sum, gap) => sum + gap, 0);
    return { x: (edge(run.from) + grid.cell + edge(run.to)) / 2, y: Math.min(middle(a.box), middle(b.box)) - SIZE.beside - size.height / 2 };
  };
  // 案 B: 同じ行の上に並ぶラベルが重なる場合は、上の段へずらす
  if (scene.plan === "b") {
    const done = [];
    for (const wire of labeled.filter(({ side }) => side)) {
      // 閉じたブロックの上のボタンに掛かるラベルは、ボタンより上に配置する
      const upperRow = Math.min(wire.la.row, wire.lb.row);
      const hasGrip = wire.grid.children.some((child) => child.closed && child.row === upperRow);
      const base = hasGrip ? SIZE.grip : 0;
      wire.tier = base;
      const { x } = spot(wire);
      const near = done.filter((other) => other.grid === wire.grid && Math.min(other.la.row, other.lb.row) === Math.min(wire.la.row, wire.lb.row) && Math.abs(other.x - x) < (other.size.width + wire.size.width) / 2 + SIZE.clear);
      wire.tier = Math.max(base, ...near.map((other) => other.tier + other.size.height + SIZE.above));
      done.push(Object.assign(wire, { x }));
    }
  }
  // ラベルが行の間に収まらない分だけ、行の前に高さを加える
  for (const grid of grids) grid.extra = Array.from({ length: grid.rows }, () => 0);
  for (const wire of labeled) {
    const { grid, la, lb, size } = wire;
    const row = wire.side ? Math.min(la.row, lb.row) : Math.max(la.row, lb.row);
    if (wire.side) {
      const above = grid.tops[row] - (spot(wire).y - size.height / 2);
      const room = row > 0 ? rowGap - SIZE.clear : grid === view ? SIZE.margin - SIZE.above : 0;
      grid.extra[row] = Math.max(grid.extra[row], above - room);
    } else grid.extra[row] = Math.max(grid.extra[row], size.height + SIZE.clear * 2 - rowGap);
  }
  // 中へ入った図の 1 行目のラベルは、上端のパンくずより下に配置する
  const trail = only && stage.querySelector(".map-axis-trail");
  if (trail) {
    const [outer, inner] = [stage.getBoundingClientRect(), trail.getBoundingClientRect()];
    const scale = outer.width / stage.offsetWidth;
    const [right, bottom] = [(inner.right - outer.left) / scale, (inner.bottom - outer.top) / scale];
    for (const wire of labeled.filter(({ side, grid, la, lb }) => side && grid === view && Math.min(la.row, lb.row) === 0)) {
      const { x, y } = spot(wire);
      if (x - wire.size.width / 2 < right + SIZE.clear) view.extra[0] = Math.max(view.extra[0], bottom - (y - wire.size.height / 2));
    }
  }
  const height = place(view, start) + SIZE.margin * 2;
  const width = widthOf(view) + SIZE.margin * 2;

  /* 決めた位置を、描いた図へ書き込む */
  const px = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, `${value}px`]));
  for (const child of new Set(shown.values())) {
    const { x: left, y: top, width: w, height: h } = child.box;
    Object.assign((elementOf(child.key) ?? frameOf(child.key)).style, px({ left, top, width: w, height: h }));
    const grip = child.closed && stage.querySelector(`.map-axis-grip:has([data-map-section-toggle="${child.key}"])`);
    if (grip) Object.assign(grip.style, px({ left, top: top - 30 }));
  }
  const paths = stage.querySelectorAll(".map-axis-wire");
  wires.forEach((wire, index) => {
    const [a, b] = [wire.a.box, wire.b.box];
    const forward = wire.side ? a.x < b.x : a.y < b.y;
    const [x1, x2] = forward ? [a.x + a.width, b.x] : [a.x, b.x + b.width];
    const [y1, y2] = forward ? [a.y + a.height, b.y] : [a.y, b.y + b.height];
    // 入れ子の内外をつなぐ線は、枠の外で折る
    const bend = scene.plan === "a" && wire.la !== wire.a !== (wire.lb !== wire.b) ? (forward ? wire.lb.box.x - SIZE.clear : wire.la.box.x - SIZE.clear) : (x1 + x2) / 2;
    paths[index].setAttribute(
      "d",
      wire.side
        ? `M${x1} ${middle(a)} H${bend} V${middle(b)} H${x2}`
        : `M${a.x + a.width / 2} ${y1} V${(y1 + y2) / 2} H${b.x + b.width / 2} V${y2}`,
    );
  });
  for (const wire of labeled) {
    const { x: left, y: top } = spot(wire);
    Object.assign(wire.element.style, px({ left, top }));
  }
  const svg = stage.querySelector(".map-axis-wires");
  svg.setAttribute("width", width);
  svg.setAttribute("height", height);
  // 広げた図の大きさは、配布物のはみ出すラベルの計測（端に余白を加える）に任せる
  const extent = Object.assign(document.createElement("span"), { className: "map-axis-wire-label mock-extent" });
  extent.setAttribute("aria-hidden", "true");
  Object.assign(extent.style, px({ width: width - SIZE.margin, height: height - SIZE.margin }));
  stage.append(extent);
};

/* ---------- 描画 ---------- */

for (const [title, source] of FIGURES) {
  const host = document.createElement("div");
  if (scene.width === "narrow") host.style.maxWidth = "420px";
  catalog.append(host);
  mount({
    el: host,
    markdown: mapOf({ title, source }),
    config: { colorScheme: scene.scheme, features: { "side-toc": false, "back-to-top": false } },
  });
  if (scene.plan === "now") continue;
  const openWidths = new Map();
  const update = () => {
    const stage = host.querySelector(".mdmark-diagram-stage");
    // 開閉と中へ入る操作で描き直された図にも適用する
    if (stage?.querySelector(".map-axis-item") && !stage.querySelector(".mock-extent")) relayout({ stage, source, openWidths });
  };
  new MutationObserver(update).observe(host, { childList: true, subtree: true });
  update();
}
// 文字の幅と、図の大きさの計測が終わるまで待つ
await document.fonts.ready;
await new Promise((resolve) => setTimeout(resolve, 300));
document.body.dataset.ready = "";
