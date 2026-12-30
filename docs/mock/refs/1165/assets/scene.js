// #1165 のモックで共通の、場面の切り替え。URL のクエリから今の値を決め、操作列のリンクに行き先と今の値を付ける
const params = new URLSearchParams(location.search);

/** `choices`（キーごとの使用できる値。先頭が既定）から、今の場面を返却する */
export const sceneOf = (choices) => {
  const scene = Object.fromEntries(
    Object.entries(choices).map(([key, values]) => [key, values.includes(params.get(key)) ? params.get(key) : values[0]]),
  );
  for (const link of document.querySelectorAll("[data-scene-key]")) {
    const { sceneKey: key, sceneValue: value } = link.dataset;
    link.href = `?${new URLSearchParams({ ...scene, [key]: value })}`;
    if (scene[key] === value) link.setAttribute("aria-current", "page");
  }
  document.body.className = `mdmark-theme-${scene.scheme}`;
  return scene;
};

/** 見出しと、図を描く要素をカタログに追加して返却する */
export const addSection = ({ catalog, title, width }) => {
  const heading = document.createElement("h2");
  heading.textContent = title;
  const host = document.createElement("div");
  if (width) host.style.maxWidth = width;
  catalog.append(heading, host);
  return host;
};

/** 範囲のマーカーで囲んだ図の Markdown */
export const mapOf = ({ title, source, data }) =>
  `<!-- map: ${JSON.stringify({ title })} -->\n\n\`\`\`mermaid\n${source}\n\`\`\`\n${data ? `\n<!-- map-data: ${JSON.stringify({ version: 1, ...data })} -->\n` : ""}\n<!-- /map -->\n`;
