// #1165 のモック: 配布物の mount でフローチャートを Mermaid か mdmark で描き、右上のパネルに描画の切り替えの項目を案ごとに追加する
import { mount } from "../../../../../dist/index.js";
import { bodySource, smallSource } from "./samples.js";
import { addSection, drawArrows, mapOf, sceneOf } from "./scene.js";

const scene = sceneOf({
  plan: ["a", "b", "c"],
  state: ["normal", "loading", "failed"],
  data: ["normal", "long"],
  scheme: ["light", "dark"],
});
const catalog = document.getElementById("catalog");

const RENDERERS = [
  { id: "mermaid", name: "Mermaid", note: "標準の配置で表示" },
  { id: "mdmark", name: "mdmark", note: "グループの開閉・ノードの選択と移動ができる" },
];
const FAILED = "Mermaid の描画に切り替えられませんでした。通信を確認して、もう一度お試しください。";
const SWITCH_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
/** 切り替えられない場面で、もう一度選んでから通知を再表示するまでの時間（ms） */
const RETRY_MS = 1000;

let count = 0;

/** 案ごとの、切り替えの項目の HTML */
const controlOf = ({ current, busy, id }) => {
  const labelOf = (item) => `${item.name} の描画（${item.note}）`;
  const spin = '<span class="mock-spin" aria-hidden="true"></span>';
  if (scene.plan === "a") {
    return RENDERERS.map(
      (item) =>
        `<button class="mdmark-diagram-tool mock-renderer" type="button" data-renderer="${item.id}" aria-pressed="${item.id === current}" title="${labelOf(item)}">${busy && item.id !== current ? spin : ""}${item.name}</button>`,
    ).join("");
  }
  if (scene.plan === "b") {
    return `<button class="mdmark-diagram-tool" type="button" data-menu aria-label="描画を切り替える" title="描画を切り替える" aria-expanded="false" aria-controls="${id}">${busy ? spin : SWITCH_ICON}</button>`;
  }
  const next = RENDERERS.find((item) => item.id !== current);
  const label = `${next.name} の描画に切り替える（${next.note}）`;
  return `<button class="mdmark-diagram-tool" type="button" data-renderer="${next.id}" aria-label="${label}" title="${label}">${busy ? spin : SWITCH_ICON}</button>`;
};

const menuOf = ({ current }) =>
  RENDERERS.map(
    (item) =>
      `<button class="mock-menu-item" type="button" data-renderer="${item.id}" aria-pressed="${item.id === current}"><span class="mock-menu-check" aria-hidden="true">${item.id === current ? "✓" : ""}</span><span><span class="mock-menu-name">${item.name}</span><span class="mock-menu-note">${item.note}</span></span></button>`,
  ).join("");

/** 図 1 つ。`sources` は描画ごとの Mermaid（mdmark の描画は、往復の線を 1 本にまとめた見た目を記載で再現する）。描画を切り替えるたびに、もう一方の設定で描き直す */
const show = ({ title, sources, first, width, open }) => {
  const host = addSection({ catalog, title, width });
  let current = first;
  let opened = open;
  let menuShown = open && scene.plan === "b" && scene.state === "normal";
  let failed = scene.state === "failed";
  let retrying = false;
  let outside;
  let handle;
  drawArrows(host);
  count += 1;
  const id = `mock-renderer-menu-${count}`;

  /** パネルに項目を追加する（配布物がパネルを描き直した場合も、もう一度追加する） */
  const attach = () => {
    const box = host.querySelector(".mdmark-diagram-box");
    const tools = box?.querySelector(".mdmark-diagram-tools");
    if (!tools || tools.querySelector('[data-group="renderer"]')) return;
    const more = tools.querySelector('[data-tool="more"]');
    if (opened && !tools.hasAttribute("data-open")) more.click();
    const busy = scene.state === "loading" || retrying;
    const group = document.createElement("div");
    group.className = "mdmark-diagram-tools-group";
    group.dataset.group = "renderer";
    group.dataset.plan = scene.plan;
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "描画");
    group.innerHTML = controlOf({ current, busy, id });
    tools.prepend(group);
    more.addEventListener("click", () => {
      opened = tools.hasAttribute("data-open");
    });
    if (scene.plan === "b") {
      const menu = document.createElement("div");
      menu.className = "mock-menu";
      menu.id = id;
      menu.hidden = !menuShown;
      menu.innerHTML = menuOf({ current });
      box.append(menu);
      const button = group.querySelector("[data-menu]");
      const set = (value) => {
        menuShown = value;
        menu.hidden = !value;
        button.setAttribute("aria-expanded", String(value));
      };
      set(menuShown);
      button.addEventListener("click", () => {
        set(menu.hidden);
        // メニューはパネルの後ろにあるため、開いたら選択中の項目へフォーカスを移す
        if (menuShown) menu.querySelector('[aria-pressed="true"]').focus();
      });
      // メニューの外を押した場合と、メニューの外へフォーカスが移った場合に閉じる
      outside?.abort();
      outside = new AbortController();
      const inside = (target) => target instanceof Node && (menu.contains(target) || button.contains(target));
      document.addEventListener("pointerdown", (event) => !inside(event.target) && set(false), { signal: outside.signal });
      for (const part of [menu, button])
        part.addEventListener("focusout", (event) => event.relatedTarget && !inside(event.relatedTarget) && set(false));
      box.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || menu.hidden) return;
        event.stopPropagation();
        set(false);
        button.focus();
      });
    }
    if (failed) {
      const alert = document.createElement("div");
      alert.className = "mock-alert";
      alert.innerHTML = `<p role="status">${FAILED}</p><button class="mdmark-diagram-tool" type="button" aria-label="通知を閉じる" title="通知を閉じる">${CLOSE_ICON}</button>`;
      alert.querySelector("button").addEventListener("click", () => {
        failed = false;
        alert.remove();
        group.querySelector("button").focus();
      });
      box.append(alert);
    }
    // パネルの行数が変わっても、メニューと通知をパネルのすぐ下に配置する
    box.style.setProperty("--mock-below", `${tools.offsetTop + tools.offsetHeight + 4}px`);
    for (const button of box.querySelectorAll("[data-renderer]"))
      button.addEventListener("click", () => {
        if (scene.state === "loading" || retrying || button.dataset.renderer === current) return;
        if (scene.state === "failed") return retry();
        current = button.dataset.renderer;
        menuShown = false;
        draw(true);
      });
  };

  /** 切り替えられない場面でもう一度選んだ場合: 前の通知を消して読み込み、もう一度通知する */
  const retry = async () => {
    menuShown = false;
    failed = false;
    retrying = true;
    await draw(true);
    await new Promise((done) => setTimeout(done, RETRY_MS));
    failed = true;
    retrying = false;
    await draw(true);
  };

  const draw = async (focus) => {
    handle?.destroy();
    host.replaceChildren();
    const mermaid = current === "mermaid";
    const source = sources[current];
    handle = mount({
      el: host,
      markdown: mermaid ? `\`\`\`mermaid\n---\ntitle: ${title}\n---\n${source}\n\`\`\`\n` : mapOf({ title, source }),
      config: { colorScheme: scene.scheme, features: { map: !mermaid, "side-toc": false, "back-to-top": false } },
    });
    await handle.whenDrawn();
    attach();
    if (focus) host.querySelector(`[data-renderer="${current}"], [data-menu], [data-group="renderer"] button`)?.focus();
  };
  new MutationObserver(attach).observe(host, { childList: true, subtree: true });
  draw(false);
};

const sources = { mermaid: bodySource({ d: "LR", merge: false }), mdmark: bodySource({ d: "LR", merge: true, same: "merge" }) };
const long = scene.data === "long" ? "の、利用者の登録から初回の請求の確定までを受け持つ申し込みの管理と外部のサービスとの連携の全体の構成" : "";
// 切り替えられない状態は、既定が mdmark の図で Mermaid を選んだ場合に限る
const normal = scene.state === "normal";
if (normal) show({ title: `Mermaid で描いた図${long}`, sources, first: "mermaid", open: true });
show({ title: `mdmark で描いた図${long}`, sources, first: "mdmark", open: true });
if (normal) show({ title: "パネルを閉じた図", sources, first: "mermaid", open: false });
const small = { mermaid: smallSource({ merge: false }), mdmark: smallSource({ merge: true }) };
show({ title: "小さい図", sources: small, first: normal ? "mermaid" : "mdmark", open: true });
show({ title: "狭い幅の図", sources, first: "mdmark", open: true, width: "358px" });
