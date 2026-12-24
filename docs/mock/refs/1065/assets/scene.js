// #1065 のモックで共通の、場面の読み取り。案は ?plan=、データの量は ?data=、配色は ?scheme= で選ぶ
const params = new URLSearchParams(location.search);

export const scene = {
  plan: params.get("plan") ?? "a",
  data: params.get("data") ?? "normal",
  scheme: params.get("scheme") ?? "light",
};

// 操作列のリンク: 今の値を保って、選んだ値のみを替える
for (const link of document.querySelectorAll("[data-scene-key]")) {
  const { sceneKey: key, sceneValue: value } = link.dataset;
  link.href = `?${new URLSearchParams({ ...scene, [key]: value })}`;
  if (scene[key] === value) link.setAttribute("aria-current", "page");
}
document.body.className = `mdmark-theme-${scene.scheme}`;

export const catalog = document.getElementById("catalog");
catalog.dataset.plan = scene.plan;

/** 見出しと、部品を描く要素をカタログの末尾に追加する */
export const addSection = ({ id, title }) => {
  const heading = document.createElement("h2");
  heading.textContent = title;
  const host = document.createElement("div");
  host.id = id;
  catalog.append(heading, host);
  return host;
};

export const config = { colorScheme: scene.scheme, features: { "side-toc": false, "back-to-top": false } };
