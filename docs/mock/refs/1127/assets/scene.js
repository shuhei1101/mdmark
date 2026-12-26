// #1127 のモックで共通の、場面の読み取りと Markdown の描画。場面は URL のクエリで選ぶ
import { render } from "../../../../../dist/index.js";

const DEFAULTS = { plan: "new", data: "normal", scheme: "light" };
const params = new URLSearchParams(location.search);

export const scene = Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => [key, params.get(key) ?? value]));

// 操作列のリンク: 今の値を保って、選んだ値のみを替える
for (const link of document.querySelectorAll("[data-scene-key]")) {
  const { sceneKey: key, sceneValue: value } = link.dataset;
  link.href = `?${new URLSearchParams({ ...Object.fromEntries(params), [key]: value })}`;
  if (scene[key] === value) link.setAttribute("aria-current", "page");
}
document.body.className = `mdmark-theme-${scene.scheme}`;

export const catalog = document.getElementById("catalog");

/** 見出しと、部品を描く要素をカタログの末尾に追加する */
export const addSection = ({ id, title }) => {
  const heading = document.createElement("h2");
  heading.textContent = title;
  const host = document.createElement("div");
  host.id = id;
  catalog.append(heading, host);
  return host;
};

export const escapeHtml = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** コードの外の、文字のまま出す記法（見出し・表・画像。`literalHtml` では HTML も）を打ち消す */
const neutralize = ({ markdown, literalHtml }) =>
  markdown
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) => {
      // コードブロックの言語名の帯は、幅の狭い枠では出さない
      if (index % 2 === 1) return part.replace(/^```\w+/, "```");
      const text = part.replace(/^(#{1,6} )/gm, "\\$1").replaceAll("|", "\\|").replaceAll("![", "!\\[");
      return literalHtml ? text.replaceAll("<", "&lt;") : text;
    })
    .join("");

/** Markdown の規則を適用するクラス。「今の表示」には適用しない */
export const valueClass = scene.plan === "now" ? "" : " mock-value";

/** 変更後の表示の HTML を返却する。「今の表示」では、記載した文字のまま返却する */
export const renderValue = ({ markdown, literalHtml = false, breaks = false }) => {
  if (scene.plan === "now") return escapeHtml(markdown);
  return render({ markdown: neutralize({ markdown, literalHtml }), breaks, headingIds: false, config: { features: { "code-copy": false } } });
};
