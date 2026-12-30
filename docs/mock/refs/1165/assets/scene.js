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

const ARROWS = { "→": 0, "↓": 90, "←": 180, "↑": 270 };
const NAMES = { "→": "右向き", "↓": "下向き", "←": "左向き", "↑": "上向き" };

/** 線のラベルとツールチップの文字の矢印を、書体で形が変わらない線のアイコンに置き換える（図を描き直した場合も置き換える） */
export const drawArrows = (host) => {
  const replace = () => {
    const found = [];
    // 描く前の Mermaid の文字は置き換えない
    for (const part of host.querySelectorAll(".mdmark-diagram-label, .mdmark-diagram-tip")) {
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) if (/[→↓←↑]/.test(walker.currentNode.data)) found.push(walker.currentNode);
    }
    for (const node of found) {
      const parts = node.data.split(/([→↓←↑])/).map((part) => {
        if (!(part in ARROWS)) return part;
        const icon = document.createElement("span");
        icon.className = "mock-arrow";
        icon.setAttribute("role", "img");
        icon.setAttribute("aria-label", NAMES[part]);
        icon.innerHTML = `<svg viewBox="0 0 12 12" style="rotate: ${ARROWS[part]}deg" aria-hidden="true"><path d="M1 6h10M7 2l4 4-4 4"/></svg>`;
        return icon;
      });
      node.replaceWith(...parts);
    }
  };
  new MutationObserver(replace).observe(host, { childList: true, subtree: true });
  replace();
};

/** 範囲のマーカーで囲んだ図の Markdown */
export const mapOf = ({ title, source, data }) =>
  `<!-- map: ${JSON.stringify({ title })} -->\n\n\`\`\`mermaid\n${source}\n\`\`\`\n${data ? `\n<!-- map-data: ${JSON.stringify({ version: 1, ...data })} -->\n` : ""}\n<!-- /map -->\n`;
