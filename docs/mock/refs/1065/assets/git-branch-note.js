// #1065 のモック: 配布物で実物の Git グラフを描き、説明を持つブランチの説明のマーカーのみを案ごとに重ねる
import { mount } from "../../../../../dist/index.js";
import { addSection, config, scene } from "./scene.js";

const LONG_NAME = "利用者の登録と請求の確定をまとめて見直す作業";
const LONG_ASCII = "feature/customer-onboarding-and-billing-confirmation";
const LONG_NOTE = "利用者の登録から初回の請求が確定するまでの手続きを 1 つの流れにまとめ直し、確認の回数を減らすためのブランチ。";
const name = { long: LONG_NAME, over: LONG_ASCII }[scene.data] ?? "feat";
const note = { long: LONG_NOTE, over: LONG_NOTE.repeat(4) }[scene.data] ?? "機能を追加するブランチ";

const base = `gitGraph
  commit id: "init"
  commit msg: "README を記載"
  branch develop
  checkout develop
  commit id: "map" tag: "v0.10.0"
  branch "${name}"
  checkout "${name}"
  commit msg: "gantt を追加"
  commit type: HIGHLIGHT id: "axis"
  checkout develop
  commit id: "wire"
  merge "${name}"
  checkout main
  merge develop`;
const branches = { many: 20, over: 24 }[scene.data] ?? 0;
const extra = Array.from({ length: branches }, (_, index) => `\n  branch topic-${index + 1}\n  commit id: "t${index + 1}"\n  checkout main`).join("");

const branchNotes =
  scene.data === "empty"
    ? {}
    : { main: "公開しているバージョンのブランチ", [name]: note, ...Object.fromEntries(Array.from({ length: branches }, (_, index) => [`topic-${index + 1}`, `${index + 1} 番目の作業のブランチ`])) };
const data = scene.data === "empty" ? {} : { notes: { axis: { text: "軸に沿った配置を追加した commit" } } };

const draw = ({ id, title }) => {
  const host = addSection({ id, title });
  mount({
    el: host,
    markdown: `<!-- map: {"title": "${title}"} -->\n\n\`\`\`mermaid\n${base}${extra}\n\`\`\`\n\n<!-- map-data: ${JSON.stringify({ version: 1, ...data })} -->\n\n<!-- /map -->\n`,
    config,
  });
  return host;
};

/* ---------- 説明のツールチップ: ポインター・フォーカス・タップで開き、Esc か外の押下で閉じる ---------- */

const tip = Object.assign(document.createElement("div"), { className: "mock-tip", id: "mock-tip", hidden: true });
tip.setAttribute("role", "tooltip");
document.getElementById("tips").append(tip);
let owner;
const closeTip = () => {
  tip.hidden = true;
  owner?.setAttribute("aria-expanded", "false");
  owner = undefined;
};
const openTip = (button) => {
  closeTip();
  owner = button;
  button.setAttribute("aria-expanded", "true");
  tip.textContent = button.dataset.note;
  tip.hidden = false;
  const anchor = button.getBoundingClientRect();
  const { width, height } = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(16, Math.min(anchor.left, document.documentElement.clientWidth - width - 16))}px`;
  tip.style.top = `${anchor.top - 6 - height > 0 ? anchor.top - 6 - height : anchor.bottom + 6}px`;
};
const closeSoon = () =>
  setTimeout(() => {
    if (!tip.matches(":hover") && !owner?.matches(":hover, :focus")) closeTip();
  }, 150);
tip.addEventListener("pointerleave", closeSoon);
document.addEventListener("keydown", (event) => event.key === "Escape" && closeTip());
document.addEventListener("pointerdown", (event) => owner && !owner.contains(event.target) && !tip.contains(event.target) && closeTip());

/* ---------- 案 A・B: マーカーの配置 ---------- */

const ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>';

const attachInfo = (host) => {
  for (const branch of host.querySelectorAll(".map-axis-branch:not(.has-mock-info)")) {
    const text = branchNotes[branch.dataset.mapBranch];
    if (text === undefined) continue;
    branch.classList.add("has-mock-info");
    const info = document.createElement("button");
    info.type = "button";
    info.className = `mdmark-diagram-info mock-branch-info${branch.classList.contains("map-dim") ? " map-dim" : ""}`;
    info.innerHTML = ICON;
    info.dataset.note = text;
    info.setAttribute("aria-label", `${branch.dataset.mapBranch}の説明`);
    info.setAttribute("aria-expanded", "false");
    const color = branch.style.getPropertyValue("--map-axis-color");
    if (color) info.style.setProperty("--map-axis-color", color);
    const right = parseFloat(branch.style.left) + branch.offsetWidth;
    info.style.left = `${scene.plan === "a" ? right + 2 : right - 25}px`;
    info.style.top = branch.style.top;
    info.addEventListener("pointerenter", (event) => event.pointerType !== "touch" && openTip(info));
    info.addEventListener("pointerleave", closeSoon);
    info.addEventListener("focus", () => openTip(info));
    info.addEventListener("blur", closeSoon);
    info.addEventListener("click", (event) => {
      event.stopPropagation();
      openTip(info);
    });
    branch.after(info);
  }
};

const host = draw({ id: "graph", title: scene.data === "empty" ? "説明を持たない Git グラフ" : "ブランチの説明を持つ Git グラフ" });
if (scene.plan !== "now") {
  new MutationObserver(() => attachInfo(host)).observe(host, { childList: true, subtree: true });
  attachInfo(host);
}
await document.fonts.ready;
document.body.dataset.ready = "";
