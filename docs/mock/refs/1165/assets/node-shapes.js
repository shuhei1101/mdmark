// #1165 のモック: 配布物の mount で map の図を描き、ノードに Mermaid の形状の輪郭を重ねる
import { mount } from "../../../../../dist/index.js";
import { SHAPES, shapeOf } from "./shapes.js";
import { addSection, mapOf, sceneOf } from "./scene.js";

const scene = sceneOf({
  edge: ["all", "shape"],
  corner: ["round", "sharp"],
  name: ["tip", "below"],
  decision: ["diamond", "box"],
  person: ["figure", "box"],
  data: ["normal", "marks", "long", "many", "empty"],
  scheme: ["light", "dark"],
});
const catalog = document.getElementById("catalog");
catalog.classList.toggle("mock-name-tip", scene.name === "tip");
const SVG = "http://www.w3.org/2000/svg";
const idOf = (name) => name.replaceAll("-", "_");

/** ひし形の種類の行。輪郭で見分けられる分岐のアイコンを、種類のアイコンに置き換えるか省き、残るものが無ければ行を省く */
const fitKindRow = ({ node, icon }) => {
  const row = node.querySelector(".mdmark-diagram-node-kind");
  const split = row?.querySelector("svg");
  if (!split) return;
  if (icon) split.innerHTML = icon;
  else split.remove();
  row.classList.toggle("is-empty", row.childNodes.length === 0);
};

/** ノードに形状の輪郭を重ね、名前が収まる大きさに変える（中心は動かさない） */
const shapeNode = ({ node, name, down, icon }) => {
  const shape = shapeOf({ ...scene, name });
  // 配布物の形状ごとの枠線の太さと余白を除いてから、名前の大きさを測る
  node.classList.add("mock-shaped");
  if (name === "diam" && scene.decision === "diamond") {
    node.classList.add("mock-diamond");
    fitKindRow({ node, icon });
  }
  const [x, y, w, h] = ["left", "top", "width", "height"].map((key) => Number.parseFloat(node.style[key]));
  const parts = [...node.children].filter((part) => !part.matches(".mdmark-diagram-node-hit, .mdmark-diagram-info, .mdmark-map-change, .is-empty") && part.offsetHeight > 0);
  const range = document.createRange();
  range.selectNodeContents(node.querySelector(".mdmark-diagram-node-name"));
  const zoom = node.getBoundingClientRect().width / w || 1;
  const tw = Math.ceil(range.getBoundingClientRect().width / zoom);
  const th = parts.reduce((sum, part) => sum + part.offsetHeight, 0);
  const [W, H] = shape.size?.({ w, h, tw, th, down }) ?? [w, h];
  Object.assign(node.style, { left: `${x - (W - w) / 2}px`, top: `${y + h / 2 - (shape.mid ?? H / 2)}px`, width: `${W}px`, height: `${H}px` });
  const pad = shape.pad ?? (shape.center ? [6, 6, 6, 6] : undefined);
  if (pad) node.style.padding = pad.map((value) => `${value}px`).join(" ");
  // 形状の余白と大きさで、名前の折り返しを変えない
  node.querySelector(".mdmark-diagram-node-name").style.maxWidth = `${tw + 1}px`;
  if (shape.center) node.classList.add("mock-center", `mock-${shape.center}`);
  if (shape.silent) node.classList.add("mock-silent", down ? "mock-beside" : "mock-below");
  if (shape.common && scene.edge === "shape") node.classList.add("mock-light");
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "mock-shape");
  svg.setAttribute("width", W);
  svg.setAttribute("height", H);
  svg.setAttribute("aria-hidden", "true");
  const outline = shape.outline(W, H);
  const area = shape.area?.(W, H) ?? outline;
  const back = shape.back?.(W, H) ?? [];
  const face = shape.clear ? "mock-clear" : "mock-face";
  const paths = [
    ...[...back, area].map((d) => ["mock-ring", d]),
    ...[...back, area].map((d) => ["mock-gap", d]),
    ...back.map((d) => [face, d]),
    [`${face} mock-outline ${shape.bare ? "mock-bare" : ""}`, outline],
    ...(shape.lines?.(W, H) ?? []).map((d) => ["", d]),
    ...(shape.solid?.(W, H) ?? []).map((d) => ["mock-solid", d]),
  ];
  for (const [className, d] of paths) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("class", className);
    path.setAttribute("d", d);
    svg.append(path);
  }
  node.prepend(svg);
  placeMarks({ node, width: W, height: H, beside: shape.beside?.(W) });
};

/** 説明のマーカーと変更のバッジ。右上の角が輪郭の内側にある形状は配布物の位置のままにし、ほかは輪郭の右上の外側に並べる */
const placeMarks = ({ node, width, height, beside }) => {
  const info = node.querySelector(".mdmark-diagram-info");
  const badge = node.querySelector(".mdmark-map-change");
  if (!info && !badge) return;
  const isIn = (x, y) => [...node.querySelectorAll(".mock-gap")].some((path) => path.isPointInFill(new DOMPoint(x, y)));
  // マーカーのアイコンの四隅
  const isCovered = [[width - 23, 7], [width - 7, 7], [width - 23, 23], [width - 7, 23]].every(([x, y]) => isIn(x, y));
  if (isCovered && !beside) return;
  // 中心から右上の角へ向かう線が、輪郭と交わる点
  let t = 0;
  while (t < 1 && isIn((width / 2) * (1 + t), (height / 2) * (1 - t))) t += 0.01;
  const [x, y] = beside ?? [(width / 2) * (1 + t), (height / 2) * (1 - t)];
  let left = x + 3;
  if (badge) {
    Object.assign(badge.style, { inset: `${y - badge.offsetHeight - (beside ? 0 : 1)}px auto auto ${left}px` });
    left += badge.offsetWidth + 2;
  }
  if (info) Object.assign(info.style, { inset: `${y - 22}px auto auto ${left - 4}px` });
};

/** 点が形状の面（後ろに重ねた面を含む）の中か */
const isInside = ({ node, x, y }) => {
  const left = Number.parseFloat(node.style.left);
  const top = Number.parseFloat(node.style.top);
  return [...node.querySelectorAll(".mock-gap")].some((path) => path.isPointInFill(new DOMPoint(x - left, y - top)));
};

/** 線の端を、線の向きのまま形状の輪郭まで動かす */
const reach = ({ node, end, next }) => {
  const length = Math.hypot(end[0] - next[0], end[1] - next[1]);
  if (!node?.matches(".mock-shaped") || length === 0) return end;
  const step = [(end[0] - next[0]) / length / 2, (end[1] - next[1]) / length / 2];
  let [x, y] = end;
  for (let i = 0; i < 400 && isInside({ node, x, y }); i += 1) [x, y] = [x - step[0], y - step[1]];
  for (let i = 0; i < 400 && !isInside({ node, x, y }); i += 1) [x, y] = [x + step[0], y + step[1]];
  return isInside({ node, x, y }) ? [x, y] : end;
};

const fitWire = ({ wire, stage }) => {
  const d = wire.getAttribute("d");
  if (wire.dataset.mock === d) return;
  const points = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((found) => [Number(found[1]), Number(found[2])]);
  const [from, to] = wire.dataset.wire.replace(/#\d+$/, "").split("->");
  const nodeOf = (id) => stage.querySelector(`[data-node="${id}"]`);
  const isCovered = ({ id, point: [x, y] }) => nodeOf(id)?.matches(".mock-shaped") && isInside({ node: nodeOf(id), x, y });
  // 線を飛び越す弧を持たない線は、広げた形状に隠れる折れ点を省き、矢じりを輪郭の外に出す
  const isPlain = !/A/i.test(d);
  while (isPlain && points.length > 2 && isCovered({ id: from, point: points[1] })) points.shift();
  while (isPlain && points.length > 2 && isCovered({ id: to, point: points.at(-2) })) points.pop();
  const start = reach({ node: nodeOf(from), end: points[0], next: points[1] });
  const end = reach({ node: nodeOf(to), end: points.at(-1), next: points.at(-2) });
  const next = isPlain
    ? `M${[start, ...points.slice(1, -1), end].map((point) => point.join(",")).join(" L")}`
    : d.replace(/-?[\d.]+,-?[\d.]+/, start.join(",")).replace(/-?[\d.]+,-?[\d.]+(?=\D*$)/, end.join(","));
  wire.dataset.mock = next;
  wire.setAttribute("d", next);
};

/** 名前を表示しない形状の名前のツールチップ。表示する枠に切られないように、図の枠の直下に配置する */
const attachTip = ({ host, notes }) => {
  const tip = document.createElement("div");
  tip.className = "mock-tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  const ownerOf = (target) => target?.closest?.(".mock-silent");
  const hide = () => {
    tip.hidden = true;
  };
  const show = (node) => {
    const box = host.querySelector(".mdmark-diagram-box");
    box.append(tip);
    const note = notes[node.dataset.node]?.text;
    const name = document.createElement(note ? "strong" : "span");
    name.textContent = node.querySelector(".mdmark-diagram-node-name").textContent;
    tip.replaceChildren(name, ...(note ? [document.createElement("br"), note] : []));
    tip.hidden = false;
    const [owner, frame] = [node, box].map((part) => part.getBoundingClientRect());
    const left = owner.left + owner.width / 2 - frame.left - tip.offsetWidth / 2;
    tip.style.left = `${Math.max(4, Math.min(left, frame.width - tip.offsetWidth - 4))}px`;
    tip.style.top = `${owner.bottom - frame.top + 4}px`;
  };
  for (const [enter, leave] of [["pointerover", "pointerout"], ["focusin", "focusout"]]) {
    host.addEventListener(enter, (event) => ownerOf(event.target) && show(ownerOf(event.target)));
    host.addEventListener(leave, (event) => {
      const next = event.relatedTarget;
      if (next !== tip && ownerOf(next) !== ownerOf(event.target)) hide();
    });
  }
  host.addEventListener("keydown", (event) => event.key === "Escape" && hide());
};

/** 図 1 つ。`shapes` はノードの ID ごとの形状、`icon` は分岐の種類のアイコン */
const show = ({ title, source, shapes, layout, notes = {}, changes = {}, config, width, icon }) => {
  const host = addSection({ catalog, title, width });
  const down = /^flowchart T/.test(source);
  const apply = () => {
    const stage = host.querySelector(".mdmark-diagram-stage");
    if (!stage) return;
    for (const node of stage.querySelectorAll(".mdmark-diagram-node:not(.mock-shaped)")) {
      const name = shapes[node.dataset.node] ?? "rect";
      shapeNode({ node, name, down, icon });
    }
    for (const wire of stage.querySelectorAll("path.mdmark-diagram-wire")) fitWire({ wire, stage });
  };
  if (scene.name === "tip") attachTip({ host, notes });
  new MutationObserver(apply).observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ["d"] });
  mount({
    el: host,
    markdown: mapOf({ title, source, data: { ...(layout && { layout }), notes, changes } }),
    config: { colorScheme: scene.scheme, features: { "side-toc": false, "back-to-top": false }, ...config },
  });
};

/** ノードの ID ごとの位置 */
const placed = (positions) => Object.fromEntries(Object.entries(positions).map(([id, [x, y]]) => [id, { pos: { x, y } }]));
/** Lucide の circle-help */
const HELP = '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>';
const nodeText = ({ name, label }) => {
  const { text } = SHAPES[name];
  return text ? `${idOf(name)}${text[0]}"${label}"${text[1]}` : `${idOf(name)}@{ shape: ${name}, label: "${label}" }`;
};
/** 形状を格子に並べ、行の中を線でつないだ図 */
const grid = ({ title, names, columns = 5, gap = [220, 130], top = 30, left = 20, labelOf = (name) => SHAPES[name].label }) => {
  const rows = Array.from({ length: Math.ceil(names.length / columns) }, (_, row) => names.slice(row * columns, (row + 1) * columns));
  show({
    title,
    source: ["flowchart LR", ...names.map((name) => `  ${nodeText({ name, label: labelOf(name) })}`), ...rows.filter((row) => row.length > 1).map((row) => `  ${row.map(idOf).join(" --> ")}`)].join("\n"),
    shapes: Object.fromEntries(names.map((name) => [idOf(name), name])),
    layout: Object.fromEntries(names.map((name, i) => [idOf(name), { pos: { x: left + (i % columns) * gap[0], y: top + Math.floor(i / columns) * gap[1] } }])),
  });
};

const all = Object.keys(SHAPES);
const BASIC = all.filter((name) => SHAPES[name].text);
const SILENT = all.filter((name) => SHAPES[name].silent);
const OTHERS = all.filter((name) => !SHAPES[name].text && !SHAPES[name].silent);
const PROCESS = OTHERS.slice(0, 13);
const STORE = OTHERS.slice(13, 23);
const ACTOR = OTHERS.slice(23);

if (scene.data === "normal") {
  show({
    title: "形状を使用した図",
    source: `flowchart LR
  start([申し込みを受け付ける]) --> input[/申込書を入力する/]
  input --> check{内容は正しいか}
  check -->|正しい| save[(顧客の台帳)]
  check -->|誤り| fix[内容を確認する]
  fix --> input
  save --> letter@{ shape: doc, label: "通知書" }
  letter --> done(((完了)))
  style save fill:#dbeafe,stroke:#1d4ed8`,
    shapes: { start: "stadium", input: "lean-r", check: "diam", save: "cyl", letter: "doc", done: "dbl-circ" },
  });
  show({
    title: "上から下の図",
    source: `flowchart TD
  a@{ shape: sm-circ, label: "受付の開始" } --> f@{ shape: fork, label: "並行して進める" }
  f --> b[[在庫を確認する]]
  f --> c{{与信を確認する}}
  b --> j@{ shape: fork, label: "両方の完了を待つ" }
  c --> j
  j --> e@{ shape: fr-circ, label: "受付の終了" }`,
    shapes: { a: "sm-circ", f: "fork", b: "fr-rect", c: "hex", j: "fork", e: "fr-circ" },
  });
  show({
    title: "分岐が続く図",
    source: `flowchart TD
  order[注文を受け付ける] --> stock{在庫はあるか}
  stock -->|ある| member{過去 1 年以内に購入した会員か}
  stock -->|無い| wait[入荷を待つ]
  member -->|はい| point[ポイントを付ける]
  member -->|いいえ| ship[そのまま発送する]`,
    shapes: { stock: "diam", member: "diam" },
    layout: placed({ order: [240, 24], stock: [240, 134], member: [100, 254], wait: [400, 254], point: [60, 394], ship: [240, 394] }),
  });
  for (const [title, icon, look] of [["種類の名前とアイコンを指定した分岐", HELP, { icon: "circle-help" }], ["種類の名前のみを指定した分岐", undefined, {}]]) {
    show({
      title,
      icon,
      source: `flowchart TD
  start([判定を始める]):::start --> stock{在庫はあるか}:::question
  stock -->|YES| member{過去 1 年以内に購入した会員か}:::question
  stock -->|NO| wait[入荷を待つ]:::action
  member -->|YES| point([ポイントを付けて発送する]):::result
  member -->|NO| ship([そのまま発送する]):::result`,
      shapes: { start: "stadium", stock: "diam", member: "diam", point: "stadium", ship: "stadium" },
      layout: placed({ start: [260, 24], stock: [260, 142], member: [210, 306], wait: [560, 315], point: [100, 470], ship: [400, 470] }),
      config: {
        map: {
          kinds: {
            start: { label: "開始", color: "gray" },
            question: { label: "質問", color: "blue", ...look },
            action: { label: "アクション", color: "orange" },
            result: { label: "結果", color: "green" },
          },
        },
      },
    });
  }
  show({
    title: "人を使用した図",
    source: `flowchart LR
  buyer@{ shape: person, label: "購入者" } -->|注文| shop[注文の画面]
  shop -->|通知| staff@{ shape: person, label: "配送の担当者" }`,
    shapes: { buyer: "person", staff: "person" },
  });
  grid({ title: "括弧の記号で指定する形状", names: BASIC });
  grid({ title: "処理の形状", names: PROCESS, gap: [220, 150] });
  grid({ title: "文書と保存先の形状", names: STORE });
  grid({ title: "機器・人・注釈の形状", names: ACTOR, gap: [220, 150] });
  grid({ title: "名前を表示しない形状", names: SILENT, columns: 7, gap: [150, 130] });
}
if (scene.data === "marks") {
  const NOTE = { text: "担当者が内容を確認してから、次の工程へ進む。" };
  const nodes = [["四角", "rect"], ["分岐", "diam"], ["丸", "circle"], ["丸い端", "stadium"], ["人", "person"]];
  const marked = (title, data) =>
    show({
      title,
      source: ["flowchart LR", ...nodes.map(([label, name]) => `  ${nodeText({ name, label })}`), `  ${nodes.map(([, name]) => name).join(" --> ")}`].join("\n"),
      shapes: Object.fromEntries(nodes.map(([, name]) => [name, name])),
      layout: Object.fromEntries(nodes.map(([, name], i) => [name, { pos: { x: 30 + i * 220, y: 40 } }])),
      ...data,
    });
  marked("説明を持つノード", { notes: Object.fromEntries(nodes.map(([, name]) => [name, NOTE])) });
  marked("変更を示したノード", { changes: Object.fromEntries(nodes.map(([, name], i) => [name, { type: ["added", "changed", "removed"][i % 3] }])) });
  marked("説明を持ち、変更を示したノード", {
    notes: Object.fromEntries(nodes.map(([, name]) => [name, NOTE])),
    changes: Object.fromEntries(nodes.map(([, name], i) => [name, { type: ["added", "changed", "removed"][i % 3] }])),
  });
  show({
    title: "名前を表示しない形状の説明",
    source: `flowchart LR
  a@{ shape: sm-circ, label: "受付の開始" } --> b[内容を確認する]
  b --> c@{ shape: fork, label: "並行して進める" }
  c --> d[在庫を確認する]
  c --> e[与信を確認する]`,
    shapes: { a: "sm-circ", c: "fork" },
    notes: { a: { text: "窓口か Web で申し込みを受け付けた時点。" }, b: NOTE },
  });
}
if (scene.data === "many") grid({ title: "全ての形状", names: all, columns: 7, gap: [220, 150] });
if (scene.data === "long") {
  const LONG = ["申し込みの内容と本人の確認書類を照合する担当者", "customer_onboarding_and_billing_confirmation_v1"];
  // 名前に合わせて大きさが変わる形状
  const FIT = ["circle", "dbl-circ", "cloud", "bang", "tri", "flip-tri", "bucket", "hex"];
  const TOGGLED = ["person", "diam"];
  const layout = { columns: 4, gap: [330, 230], top: 80, left: 70 };
  grid({ ...layout, title: "大きさが変わる形状の長い名前", names: FIT, labelOf: () => LONG[0] });
  grid({ ...layout, title: "大きさが変わる形状の切れ目の無い長い名前", names: FIT, labelOf: () => LONG[1] });
  for (const [title, label] of [["人と分岐の長い名前", LONG[0]], ["人と分岐の切れ目の無い長い名前", LONG[1]]]) {
    grid({ ...layout, title, names: TOGGLED, top: 30, labelOf: () => label });
  }
  grid({ ...layout, title: "ほかの形状の長い名前", names: all.filter((name) => !SHAPES[name].silent && ![...FIT, ...TOGGLED].includes(name)), gap: [330, 140], top: 30, labelOf: () => LONG[0] });
  grid({ title: "名前を表示しない形状の長い名前", names: SILENT, columns: 4, gap: [330, 160], labelOf: () => LONG[0] });
}
if (scene.data === "empty") grid({ title: "1 文字の名前", names: all, columns: 7, gap: [220, 150], labelOf: () => "A" });
