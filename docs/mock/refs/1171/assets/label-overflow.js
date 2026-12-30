// #1171 のモック: 配布物の mount で map の図を描き、図の外へはみ出すラベルの表示を案ごとに見せる
import { mount } from "../../../../../dist/index.js";
import { mapOf, sceneOf } from "../../1165/assets/scene.js";

const scene = sceneOf({
  plan: ["a", "b", "now"],
  width: ["wide", "narrow"],
  view: ["screen", "export"],
  data: ["normal", "long", "many", "over", "empty"],
  scheme: ["light", "dark"],
});
const catalog = document.getElementById("catalog");
/** 図の端の余白（配布物の MAP_LAYOUT.margin と同じ） */
const MARGIN = 24;

const TEXT = "申し込みの内容と本人の確認の書類を照合してから次の担当の窓口へ渡して控えを保存する処理";
const LONG = `${TEXT}と、https://example.com/applications/2026/customer_onboarding_and_billing_confirmation_v1 の一覧への登録と、-1,234,567,890 円の差額の確認`;
const label = { normal: TEXT, long: LONG, many: TEXT, over: LONG, empty: "" }[scene.data];
/** Mermaid の線のラベル（空ならラベルなし） */
const on = (text) => (text ? `|${text}|` : "");
const branches = { many: 6, over: 12 }[scene.data] ?? 2;
const rows = Array.from({ length: branches }, (_, i) => i + 1);

const FIGURES = [
  ["上から下の 1 本の線", `flowchart TD\n  a1[甲] -->${on(label)} a2[乙]`],
  ["上から下の分岐", `flowchart TD\n${rows.map((i) => `  a1[甲] -->${on(label)} b${i}[受付 ${i}]`).join("\n")}`],
  ["上から下の往復の線", `flowchart TD\n  a1[甲] -->${on(label)} a2[乙]\n  a2 -->${on(label && "控えを返却する処理")} a1`],
  ["状態遷移図", `stateDiagram-v2\n  s1 --> s2${label ? `: ${label.replaceAll(":", "：")}` : ""}`],
  ["C4 図", `C4Context\n  Person(p, "利用者")\n  System(s, "受付")\n  Rel(p, s, "${label}")`],
  ["シーケンス図", `sequenceDiagram\n  participant A as 甲\n  participant B as 乙\n${(["many", "over"].includes(scene.data) ? rows : [1]).map(() => `  A->>B: ${label}`).join("\n")}`],
  ["ブロック図", `block-beta\n  columns 3\n  a["甲"] space b["乙"]\n  a ${label ? `-- "${label}" ` : ""}--> b`],
  ["はみ出すラベルが無い図", "flowchart LR\n  a[受付] -->|依頼| b[検査]\n  b --> c[保存]"],
];

/** 図の上下左右の端から、描いた文字とラベルの枠がはみ出す長さ（等倍の px） */
const overflowOf = (stage) => {
  const base = stage.getBoundingClientRect();
  const scale = base.width / stage.offsetWidth || 1;
  const rects = [...stage.querySelectorAll(".mdmark-diagram-label")].map((part) => part.getBoundingClientRect());
  const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { parentElement: parent, data } = walker.currentNode;
    if (!data.trim() || parent.closest(".mdmark-diagram-tip, .mdmark-hint-mark")) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    rects.push(range.getBoundingClientRect());
  }
  const shown = rects.filter(({ width }) => width > 2);
  // はみ出す側のみ、ラベルの端の外に図の端と同じ余白を取る
  const extraOf = (distance) => {
    const longest = Math.max(0, ...shown.map(distance)) / scale;
    return longest > 0 ? Math.ceil(longest) + MARGIN : 0;
  };
  return {
    left: extraOf((rect) => base.left - rect.left),
    right: extraOf((rect) => rect.right - base.right),
    top: extraOf((rect) => base.top - rect.top),
    bottom: extraOf((rect) => rect.bottom - base.bottom),
  };
};

/** 案 A・B: 台を広げ、図の本体を、左と上へはみ出す長さの分ずらす。案 B は、始めに今の表示と同じ位置までスクロールする */
const widen = ({ host, extra }) => {
  const stage = host.querySelector(".mdmark-diagram-stage");
  const sizer = host.querySelector(".mdmark-diagram-sizer");
  const viewport = host.querySelector(".mdmark-diagram-viewport");
  const width = stage.offsetWidth + extra.left + extra.right;
  // 案 B は、図が枠より狭い場合も、今の位置から左へスクロールできる幅にする
  sizer.style.width = `${scene.plan === "b" ? Math.max(width, viewport.clientWidth + extra.left) : width}px`;
  sizer.style.height = `${stage.offsetHeight + extra.top + extra.bottom}px`;
  stage.style.insetInlineStart = `${extra.left}px`;
  stage.style.insetBlockStart = `${extra.top}px`;
  // 縦に動かした間に留まる参加者の行の背景を、はみ出すラベルを含む幅まで広げる（参加者の位置は変えない）
  const heads = stage.querySelector(".mdmark-diagram-seq-heads");
  heads?.classList.add("mock-wide-heads");
  heads?.style.setProperty("--mock-extra-left", `${extra.left}px`);
  heads?.style.setProperty("--mock-extra-right", `${extra.right}px`);
  // 案 A は、上下にはみ出す図の枠を高くする。案 B は、枠の高さも今の表示のままにする
  if (extra.top + extra.bottom > 0) {
    if (scene.plan === "a") viewport.style.minHeight = sizer.style.height;
    else viewport.style.overflowY = "auto";
  }
  if (scene.plan === "b") viewport.scrollTo(extra.left, extra.top);
};

/** 配布物の書き出しの SVG を、保存させずに受け取る */
const exportedSvg = async (host) => {
  const create = URL.createObjectURL;
  const click = HTMLAnchorElement.prototype.click;
  let blob;
  URL.createObjectURL = (value) => {
    blob = value;
    return create.call(URL, value);
  };
  HTMLAnchorElement.prototype.click = () => {};
  host.querySelector('[data-export="svg"]').click();
  URL.createObjectURL = create;
  HTMLAnchorElement.prototype.click = click;
  return new DOMParser().parseFromString(await blob.text(), "image/svg+xml").documentElement;
};

/** 書き出した画像を表示する。案 A・B では、画像の範囲にはみ出すラベルを含める */
const showExport = async ({ host, title, extra }) => {
  const svg = await exportedSvg(host);
  const width = Number(svg.getAttribute("width")) + extra.left + extra.right;
  const height = Number(svg.getAttribute("height")) + extra.top + extra.bottom;
  const box = svg.querySelector("foreignObject");
  svg.setAttribute("viewBox", `${-extra.left} ${-extra.top} ${width} ${height}`);
  const base = svg.querySelector("rect");
  for (const part of [svg, base, box]) {
    part.setAttribute("width", width);
    part.setAttribute("height", height);
  }
  for (const part of [base, box]) {
    part.setAttribute("x", -extra.left);
    part.setAttribute("y", -extra.top);
  }
  box.firstElementChild.style.transform = `translate(${extra.left}px, ${extra.top}px)`;
  const image = Object.assign(new Image(), {
    alt: `${title}の書き出した画像`,
    src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`,
  });
  await image.decode();
  const frame = Object.assign(document.createElement("div"), { className: "mock-export", tabIndex: 0 });
  frame.setAttribute("role", "region");
  frame.setAttribute("aria-label", image.alt);
  frame.append(image);
  const heading = Object.assign(document.createElement("h2"), { className: "mock-export-title", textContent: title });
  host.replaceChildren(heading, frame);
};

const hosts = FIGURES.map(([title, source]) => {
  const host = document.createElement("div");
  if (scene.width === "narrow") host.style.maxWidth = "420px";
  catalog.append(host);
  mount({
    el: host,
    markdown: mapOf({ title, source }),
    config: { colorScheme: scene.scheme, features: { "side-toc": false, "back-to-top": false } },
  });
  return { host, title };
});
// 図の文字の幅が決まった後に、はみ出す長さを測る
await document.fonts.ready;
await new Promise((resolve) => setTimeout(resolve, 300));
for (const { host, title } of hosts) {
  const extra = scene.plan === "now" ? { left: 0, right: 0, top: 0, bottom: 0 } : overflowOf(host.querySelector(".mdmark-diagram-stage"));
  if (scene.view === "export") await showExport({ host, title, extra });
  else if (Object.values(extra).some((length) => length > 0)) widen({ host, extra });
}
document.body.dataset.ready = "";
