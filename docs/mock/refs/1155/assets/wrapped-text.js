// #1155 のモック: 配布物の mount で実物の map の図を描き、折り返した長い文字の収め方を案ごとに見せる。
// 案は URL の ?plan=（now・a・b）、文字は ?data=（long・over・short）、配色は ?scheme=（light・dark）で選ぶ。
// 配布物は `<br>` を持つ文字の行数のみを配置に反映するため、一度描いてブラウザが折り返した位置を測り、
// その位置に `<br>` を入れて描き直すことで、折り返した行数を配置に反映した表示を再現する
import { mount } from "../../../../../dist/index.js";
import { KINDS, markdownOf, TEXTS } from "./samples.js";

const params = new URLSearchParams(location.search);
const pick = (key, values) => (values.includes(params.get(key)) ? params.get(key) : values[0]);
const scene = {
  plan: pick("plan", ["a", "b", "now"]),
  data: pick("data", ["long", "over", "short"]),
  scheme: pick("scheme", ["light", "dark"]),
};

// 操作列のリンク: 今の値を保って、選んだ値のみを替える
for (const link of document.querySelectorAll("[data-scene-key]")) {
  const { sceneKey: key, sceneValue: value } = link.dataset;
  link.href = `?${new URLSearchParams({ ...scene, [key]: value })}`;
  if (scene[key] === value) link.setAttribute("aria-current", "page");
}
document.body.className = `mdmark-theme-${scene.scheme}`;
const catalog = document.getElementById("catalog");
catalog.dataset.plan = scene.plan;

/* ---------- 折り返しの位置の計測 ---------- */

const NAMES = ".mdmark-diagram-node-name, .map-axis-caption, .map-axis-task > span";
const LABELS = `.map-seq-note, ${NAMES}`;

/** 描いた文字を、ブラウザが折り返した行に分ける */
const linesOf = (element) => {
  const node = element.firstChild;
  const range = document.createRange();
  const lines = [""];
  let last;
  for (let index = 0; index < node.data.length; index += 1) {
    range.setStart(node, index);
    range.setEnd(node, index + 1);
    const rect = range.getClientRects()[0];
    if (rect && last !== undefined && rect.top > last + 4) lines.push("");
    if (rect) last = rect.top;
    lines[lines.length - 1] += node.data[index];
  }
  return lines.map((line) => line.trim());
};

/** `text` を描いた要素のうち、読み上げのみの 1px の要素を除いた最初のもの */
const elementOf = (host, text) =>
  [...host.querySelectorAll(LABELS)].find((element) => element.textContent === text && element.offsetWidth > 1);

const config = { colorScheme: scene.scheme, features: { "side-toc": false, "back-to-top": false } };
const settled = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

/** 図 1 つを描く。案 A は全ての文字、案 B はノートのみに、折り返した行数を反映する */
const draw = async ({ host, kind, title }) => {
  const texts = TEXTS[scene.data];
  const drawn = mount({ el: host, markdown: markdownOf({ kind, title, texts }), config });
  await drawn.whenDrawn();
  await settled();
  if (scene.plan === "now") return;
  const wrapped = Object.fromEntries(
    Object.entries(texts).map(([key, text]) => {
      const element = scene.plan === "a" || key === "note" ? elementOf(host, text) : undefined;
      return [key, element ? linesOf(element).join("<br>") : text];
    }),
  );
  if (Object.keys(texts).some((key) => wrapped[key] !== texts[key])) drawn.update({ markdown: markdownOf({ kind, title, texts: wrapped }) });
  await drawn.whenDrawn();
};

/* ---------- 案 B: 省略した文字の全文を、ポインター・フォーカス・タップで出す ---------- */

const tip = Object.assign(document.createElement("div"), { className: "mock-tip", id: "mock-tip", hidden: true });
tip.setAttribute("role", "tooltip");
document.getElementById("tips").append(tip);
let owner;
const closeTip = () => {
  tip.hidden = true;
  owner?.removeAttribute("aria-describedby");
  owner = undefined;
};
/** イベントの起きた要素が属する、省略された文字 */
const truncatedOf = (target) => {
  const holder = target?.closest?.(".mdmark-diagram-node, .map-axis-caption, .map-axis-task");
  const text = holder?.matches(".map-axis-caption") ? holder : holder?.querySelector(NAMES);
  return text && text.offsetWidth > 1 && text.scrollWidth > text.clientWidth ? { holder, text } : undefined;
};
const openTip = (found) => {
  if (!found || found.holder === owner) return;
  closeTip();
  owner = found.holder;
  owner.setAttribute("aria-describedby", tip.id);
  tip.textContent = found.text.textContent;
  tip.hidden = false;
  const a = found.text.getBoundingClientRect();
  const { width, height } = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(16, Math.min(a.left, document.documentElement.clientWidth - width - 16))}px`;
  tip.style.top = `${a.top - 6 - height > 0 ? a.top - 6 - height : a.bottom + 6}px`;
};
if (scene.plan === "b") {
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch" || tip.contains(event.target)) return;
    const found = truncatedOf(event.target);
    if (found) openTip(found);
    else if (!owner?.contains(document.activeElement)) closeTip();
  });
  document.addEventListener("focusin", (event) => {
    closeTip();
    if (event.target.matches(":focus-visible")) openTip(truncatedOf(event.target));
  });
  // 項目を押すと図を描き直すため、描き直した後に、押した位置にある要素から文字を探す
  document.addEventListener("click", async ({ clientX, clientY }) => {
    await settled();
    closeTip();
    openTip(truncatedOf(document.elementFromPoint(clientX, clientY)));
  });
  document.addEventListener("keydown", (event) => event.key === "Escape" && closeTip());
  document.addEventListener("scroll", closeTip, true);
  // commit の下の文字は押せる要素ではないため、省略した場合のみフォーカスを受ける
  new MutationObserver(() => {
    for (const caption of document.querySelectorAll(".map-axis-caption:not([tabindex])"))
      if (caption.scrollWidth > caption.clientWidth) caption.tabIndex = 0;
  }).observe(catalog, { childList: true, subtree: true });
}

/* ---------- カタログ ---------- */

const add = (tag, text) => catalog.append(Object.assign(document.createElement(tag), { textContent: text }));
await document.fonts.ready;
for (const [kind, title, target] of KINDS) {
  add("h2", `${title}: ${target}`);
  const host = document.createElement("div");
  host.id = kind;
  catalog.append(host);
  await draw({ host, kind, title });
}
await settled();
document.body.dataset.ready = "";
