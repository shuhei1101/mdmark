// #1052 のモック: 配布物の mount で実物の map の図を描き、長い文字の収め方のみを案ごとに重ねる。
// 案は URL の ?plan=（now・a・b）、案 A の見出しの配置は ?head=（below・row）、文字は ?data=（long・over・short）、配色は ?scheme=（light・dark）で選ぶ
import { mount } from "../../../../../dist/index.js";
import { KINDS, markdownOf } from "./samples.js";

const params = new URLSearchParams(location.search);
const scene = {
  plan: params.get("plan") ?? "a",
  head: params.get("head") ?? "below",
  data: params.get("data") ?? "long",
  scheme: params.get("scheme") ?? "light",
};

// 操作列のリンク: 今の値を保って、選んだ値のみを替える
for (const link of document.querySelectorAll("[data-scene-key]")) {
  const { sceneKey: key, sceneValue: value } = link.dataset;
  link.href = `?${new URLSearchParams({ ...scene, [key]: value })}`;
  if (scene[key] === value) link.setAttribute("aria-current", "page");
}
document.body.className = `mdmark-theme-${scene.scheme}`;

const AXIS_TEXTS = ".map-axis-branch, .map-axis-tag, .map-axis-frame-title";
const catalog = document.getElementById("catalog");
catalog.dataset.plan = scene.plan;

/* ---------- 案 A: 省略した文字の全文を、ポインター・フォーカス・タップで出す ---------- */

const tip = Object.assign(document.createElement("div"), { className: "mock-tip", id: "mock-tip", hidden: true });
tip.setAttribute("role", "tooltip");
document.getElementById("tips").append(tip);
let owner;
const closeTip = () => {
  tip.hidden = true;
  owner?.removeAttribute("aria-describedby");
  owner = undefined;
};
/** 全文を、省略した文字の上（入らなければ下）へ配置する。文字が図の枠か画面の外にある間は見せない */
const placeTip = () => {
  const a = owner.getBoundingClientRect();
  const box = owner.closest(".mdmark-diagram-viewport").getBoundingClientRect();
  const inside = a.bottom > Math.max(0, box.top) && a.top < Math.min(innerHeight, box.bottom) && a.right > box.left && a.left < box.right;
  tip.style.visibility = inside ? "" : "hidden";
  const { width, height } = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(16, Math.min(a.left, document.documentElement.clientWidth - width - 16))}px`;
  tip.style.top = `${a.top - 6 - height > 0 ? a.top - 6 - height : a.bottom + 6}px`;
};
const openTip = (element) => {
  closeTip();
  owner = element;
  element.setAttribute("aria-describedby", tip.id);
  tip.textContent = element.textContent;
  tip.hidden = false;
  placeTip();
};
const closeSoon = () =>
  setTimeout(() => {
    if (!tip.matches(":hover") && !owner?.matches(":hover, :focus")) closeTip();
  }, 150);
tip.addEventListener("pointerleave", closeSoon);
document.addEventListener("keydown", (event) => event.key === "Escape" && closeTip());
document.addEventListener("pointerdown", (event) => {
  if (owner && !owner.contains(event.target) && !tip.contains(event.target)) closeTip();
});
// フォーカスのある文字の全文は、フォーカスで起きる自動スクロールで閉じず、文字に付いて動かす
document.addEventListener(
  "scroll",
  () => {
    if (owner?.matches(":focus")) placeTip();
    else closeTip();
  },
  true,
);

const attachTruncated = (host) => {
  for (const element of host.querySelectorAll(AXIS_TEXTS)) {
    if (element.classList.contains("is-truncated") || (element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight + 1)) continue;
    element.classList.add("is-truncated");
    element.removeAttribute("aria-hidden");
    if (!element.matches("button")) element.tabIndex = 0;
    element.addEventListener("pointerenter", (event) => event.pointerType !== "touch" && openTip(element));
    element.addEventListener("pointerleave", closeSoon);
    element.addEventListener("focus", () => element.matches(":focus-visible") && openTip(element));
    element.addEventListener("blur", closeSoon);
    element.addEventListener("click", () => openTip(element));
  }
  // ブランチ名を押すと図を描き直すため、開いていた全文を、フォーカスを引き継いだ新規の要素へ付け替える
  if (owner && !owner.isConnected) {
    const next = document.activeElement;
    if (next?.classList.contains("is-truncated") && next.textContent === tip.textContent) openTip(next);
    else closeTip();
  }
};

/** 案 A の見出し: 1 行に収まらない見出しをボタンの下の行へ移し、同じ高さに並ぶ見出しの最も高いものに合わせて図を下げる */
const attachBelow = (host) => {
  const stage = host.querySelector(".map-axis-frame")?.parentElement;
  if (!stage || stage.dataset.mockBelow) return;
  stage.dataset.mockBelow = "true";
  const grown = new Map();
  for (const frame of stage.querySelectorAll('.map-axis-frame:not([data-frame="row"])')) {
    const head = frame.querySelector(".map-axis-frame-head");
    const title = head.querySelector(".map-axis-frame-title");
    if (title.scrollWidth > title.clientWidth) head.classList.add("is-below");
    const top = parseFloat(frame.style.top);
    grown.set(top, Math.max(grown.get(top) ?? 0, head.offsetHeight - 28));
  }
  stretch(stage, [...grown].map(([top, by]) => ({ at: top + 24, by: Math.max(0, by) })));
};

/* ---------- 案 B: 折り返した行数だけ、図を縦に広げる ---------- */

/** `inserts` の位置より下にある全ての要素と線を、足した高さの分だけ下げる */
const stretch = (stage, inserts) => {
  const total = inserts.reduce((sum, { by }) => sum + by, 0);
  if (total === 0) return;
  const move = (y) => y + inserts.reduce((sum, { at, by }) => sum + (y >= at ? by : 0), 0);
  for (const element of stage.children) {
    if (!element.style.top) continue;
    const top = parseFloat(element.style.top);
    const height = parseFloat(element.style.height);
    element.style.top = `${move(top)}px`;
    if (element.matches(".map-axis-frame, .map-group")) element.style.height = `${move(top + height) - move(top)}px`;
  }
  for (const svg of stage.querySelectorAll(":scope > svg")) {
    svg.setAttribute("height", String(Number(svg.getAttribute("height")) + total));
    for (const rect of svg.querySelectorAll("rect[y]")) rect.setAttribute("y", String(move(Number(rect.getAttribute("y")))));
    for (const path of svg.querySelectorAll("path[data-wire], path[data-wire-mark], path.map-axis-lane, path.map-axis-today")) {
      path.setAttribute(
        "d",
        path.getAttribute("d").replace(/([MLCQHV])([^MLCQHVZ]*)/g, (_, command, body) => {
          const values = body.trim().split(/[\s,]+/).map(Number);
          if (command === "H") return `H${values[0]} `;
          if (command === "V") return `V${move(values[0])} `;
          return `${command}${values.map((value, index) => (index % 2 === 1 ? move(value) : value)).join(" ")} `;
        }),
      );
    }
  }
  stage.style.height = `${parseFloat(stage.style.height) + total}px`;
  const box = stage.closest(".mdmark-diagram-viewport") ?? stage.parentElement;
  if (box.style.height) box.style.height = `${parseFloat(box.style.height) + total}px`;
};

const attachWrapped = (host) => {
  const stage = host.querySelector(".map-axis-frame, .map-axis-branch")?.parentElement;
  if (!stage || stage.dataset.mockWrapped) return;
  stage.dataset.mockWrapped = "true";
  const inserts = [];
  // 見出し: 同じ高さに並ぶ見出しのうち、最も高いものに合わせる
  const heads = new Map();
  for (const frame of stage.querySelectorAll(".map-axis-frame")) {
    const top = parseFloat(frame.style.top);
    const grown = frame.querySelector(".map-axis-frame-head").offsetHeight - 28;
    heads.set(top, Math.max(heads.get(top) ?? 0, grown));
  }
  for (const [top, by] of heads) inserts.push({ at: top + 24, by: Math.max(0, by) });
  // ブランチ名とタグ: ブランチの線の上と下に、行数の分を足す
  const tags = [...stage.querySelectorAll(".map-axis-tag")].map((element) => ({ element, height: element.offsetHeight, top: parseFloat(element.style.top) }));
  const branches = [...stage.querySelectorAll(".map-axis-branch")].map((element) => ({ element, half: element.offsetHeight / 2, y: parseFloat(element.style.top) + 12 }));
  for (const { half, y } of branches) {
    const tagHeight = Math.max(0, ...tags.filter(({ top }) => top + 38 === y).map(({ height }) => height));
    inserts.push({ at: y - 38, by: Math.max(0, half - 20, tagHeight - 24) }, { at: y + 20, by: Math.max(0, half - 20) });
  }
  stretch(stage, inserts);
  for (const { element, height } of tags) element.style.top = `${parseFloat(element.style.top) + 24 - height}px`;
  for (const { element, half } of branches) element.style.top = `${parseFloat(element.style.top) + 12 - half}px`;
};

/** クラス図の namespace: タイトルを折り返した行数の分、中身を下げる。C4 図の線のラベルは、境界のタイトルの行を避けて配置する */
const attachGroup = (host, kind) => {
  const group = host.querySelector(".map-group");
  if (!group || group.dataset.mockGroup) return;
  group.dataset.mockGroup = "true";
  const top = parseFloat(group.style.top);
  if (kind === "c4") {
    const label = host.querySelector(".mdmark-diagram-label");
    if (label) label.style.translate = "0 -24px";
    return;
  }
  const title = group.querySelector(".map-group-title");
  title.classList.add("is-multiline");
  const height = Math.max(36, 12 + title.scrollHeight);
  stretch(group.parentElement, [{ at: top + 37, by: height - 36 }]);
  group.style.setProperty("--map-group-title-height", `${height}px`);
};

/* ---------- カタログ ---------- */

const add = (parent, tag, text, className) => parent.append(Object.assign(document.createElement(tag), { textContent: text, ...(className ? { className } : {}) }));
const GROUPS = { group: "グループのタイトル", axis: "軸と格子の配置の図の文字" };
const NOTES = {
  group: { now: "", a: "折り返した行数を、動かす範囲と中身の配置に反映する", b: "折り返した行数を、動かす範囲と中身の配置に反映する（案 A と同じ）" },
  axis: { now: "", a: "収まらない文字を省略し、全文をツールチップに出す", b: "全て折り返し、行数に合わせて図を縦に広げる" },
};

for (const [group, heading] of Object.entries(GROUPS)) {
  add(catalog, "h2", heading);
  if (NOTES[group][scene.plan]) add(catalog, "p", NOTES[group][scene.plan], "state-note");
  for (const [kind, title, target, own] of KINDS) {
    if (own !== group) continue;
    add(catalog, "h3", `${title}: ${target}`);
    const host = document.createElement("div");
    host.id = kind;
    catalog.append(host);
    mount({
      el: host,
      markdown: markdownOf({ kind, amount: scene.data, title, wrapped: scene.plan !== "now" }),
      config: { colorScheme: scene.scheme, features: { "side-toc": false, "back-to-top": false } },
    });
    if (scene.plan === "now") continue;
    if (own === "group" && (scene.data === "short" || !["class", "c4"].includes(kind))) continue;
    const apply = () => {
      if (own === "group") attachGroup(host, kind);
      else if (scene.plan === "a") {
        if (scene.head === "below") attachBelow(host);
        attachTruncated(host);
      }
      else attachWrapped(host);
    };
    new MutationObserver(apply).observe(host, { childList: true, subtree: true });
    apply();
  }
}
await document.fonts.ready;
document.body.dataset.ready = "";
