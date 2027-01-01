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

/** 折り返した文字が、項目の中に収まり、直後のメッセージのラベルとの間を空けているか */
const fits = (host) => {
  const boxOf = (element) => element.getBoundingClientRect();
  const inside = [...host.querySelectorAll(".mdmark-diagram-node > .mdmark-diagram-node-name")].every((name) => {
    if (name.offsetWidth <= 1) return true;
    const [a, b] = [boxOf(name), boxOf(name.parentElement)];
    // クラスとテーブルの名前は、名前の行の上下に 4px 以上の余白を残す
    const range = document.createRange();
    range.selectNodeContents(name);
    const row = name.parentElement.querySelector(".map-er-toggle, .map-class-toggle") ? 8 : 0;
    return a.top >= b.top - 1 && a.bottom <= b.bottom + 1 && boxOf(range).height + row <= name.clientHeight + 1;
  });
  const label = host.querySelector('.mdmark-diagram-label[data-message="0"]');
  const above = [...host.querySelectorAll(".map-participant, .map-seq-note")].filter((element) => label && boxOf(element).top < boxOf(label).top);
  return inside && above.every((element) => boxOf(element).bottom + 16 <= boxOf(label).top);
};

/** 図 1 つを描く。案 A は全ての文字、案 B はノートのみに、折り返した行数を反映する。
 * 配布物の見積もりは実際より多い行数を数えることがあるため、`<br>` を 1 つから増やし、文字が収まる最小の数で描く */
const draw = async ({ host, kind, title }) => {
  const texts = TEXTS[scene.data];
  const show = async (own) => {
    drawn.update({ markdown: markdownOf({ kind, title, texts: own }) });
    await drawn.whenDrawn();
    await settled();
  };
  const drawn = mount({ el: host, markdown: markdownOf({ kind, title, texts }), config });
  await drawn.whenDrawn();
  await settled();
  if (scene.plan === "now") return;
  const lines = Object.entries(texts).flatMap(([key, text]) => {
    const element = scene.plan === "a" || key === "note" ? elementOf(host, text) : undefined;
    return element ? [[key, linesOf(element)]] : [];
  });
  const most = Math.max(1, ...lines.map(([, own]) => own.length)) - 1;
  // commit の下の文字とタスク名は、下の要素までの間隔を `fits` で確かめられないため、全ての位置に入れる
  for (let count = ["git", "journey"].includes(kind) ? most : 1; count <= most; count += 1) {
    const broken = lines.map(([key, own]) => {
      const head = Math.max(1, own.length - count);
      const joined = own.slice(1, head).reduce((text, line) => text + (/[\w)]$/.test(text) && texts[key].includes(`${text} ${line}`) ? " " : "") + line, own[0]);
      return [key, [joined, ...own.slice(head)].join("<br>")];
    });
    await show({ ...texts, ...Object.fromEntries(broken) });
    if (fits(host)) return;
  }
};

/* ---------- 案 A・B 共通: クラスの名前を、種類のラベルを除いた残りの幅にする ---------- */

const CLASS_LABEL = ".mdmark-diagram-node:has(.map-class-toggle) > .mdmark-diagram-node-kind > span";
if (scene.plan !== "now")
  new MutationObserver(() => {
    for (const label of catalog.querySelectorAll(CLASS_LABEL)) {
      const node = label.closest(".mdmark-diagram-node");
      if (node.style.getPropertyValue("--mock-name-width")) continue;
      // 名前の左端はノードの内側の 10px、名前とラベルの間は 8px
      const room = label.getBoundingClientRect().left - node.getBoundingClientRect().left - node.clientLeft - 10 - 8;
      node.style.setProperty("--mock-name-width", `${Math.floor(room)}px`);
      if (label.scrollWidth > label.clientWidth) label.tabIndex = 0;
    }
  }).observe(catalog, { childList: true, subtree: true });

/* ---------- 省略した文字（案 B の文字と、両案の種類のラベル）の全文を、ポインター・フォーカス・タップで出す ---------- */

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
  const label = target?.closest?.(CLASS_LABEL);
  if (label && label.scrollWidth > label.clientWidth) return { holder: label, text: label };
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
if (scene.plan !== "now") {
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
  if (scene.plan === "b") new MutationObserver(() => {
    for (const caption of document.querySelectorAll(".map-axis-caption:not([tabindex])")) {
      if (caption.scrollWidth <= caption.clientWidth) continue;
      caption.tabIndex = 0;
      caption.removeAttribute("aria-hidden");
    }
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
  await draw({ host, kind, title: target });
}
await settled();
document.body.dataset.ready = "";
