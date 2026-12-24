// #1074 のモックで共通の、場面の読み取り。場面は URL のクエリで選ぶ
const DEFAULTS = { plan: "new", padding: "0", hit: "off", data: "normal", scheme: "light" };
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
Object.assign(catalog.dataset, { plan: scene.plan, padding: scene.padding, hit: scene.hit });

/** 見出しと、部品を描く要素をカタログの末尾に追加する */
export const addSection = ({ id, title }) => {
  const heading = document.createElement("h2");
  heading.textContent = title;
  const host = document.createElement("div");
  host.id = id;
  catalog.append(heading, host);
  return host;
};
