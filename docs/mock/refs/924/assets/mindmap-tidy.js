// #924 のモック: map のマインドマップを、根を左端に配置して子を右へ記載順に上から並べる配置（tidy）か、今の根を中央に配置する配置（radial）で描く。
// #649 のモックの処理から中へ入るを除き、開閉のボタンを項目の枠線の内側に配置する。配置の案（spec.layout）と開閉のボタンの位置の案（spec.toggleAt）を切り替えて比べる

import { mount } from "https://cdn.jsdelivr.net/gh/shuhei1101/mdmark@v0.12.0/dist/index.js";

const SVG = "http://www.w3.org/2000/svg";

/** 1 レイヤー目の枝ごとに順に割り当てる色の名前 */
const BRANCH_COLORS = ["blue", "green", "orange", "purple", "red", "yellow"];
/** 項目の大きさ: 文字の幅の見積もり・幅の上限・余白 */
const CHAR_WIDE = 14;
const CHAR_NARROW = 8;
const LINE_HEIGHT = 20;
const ITEM_MAX_WIDTH = 200;
const ITEM_PAD_X = 26;
/** 項目の幅の下限（説明のマーカーの分を含む） */
const ITEM_MIN_WIDTH = 72;
/** 名前の右に空ける説明のマーカーの幅 */
const INFO_WIDTH = 28;
const ITEM_PAD_Y = 8;
/** 形状ごとに名前の周りへ足す余白（切り抜く形状は角が欠けるため広く取る） */
const SHAPE_PAD = { square: 0, rounded: 0, circle: 4, bang: 24, cloud: 16, hexagon: 20, plain: 0 };
/** 配置の間隔: 同じ親の子の縦の間・レイヤーの横の間・図の外周 */
const GAP_Y = 16;
const GAP_X = 72;
const MARGIN = 32;
/** 項目の枠線の内側に配置する開閉のボタンの幅（ボタンと名前の間を含む） */
const TOGGLE_WIDTH = 28;
/** 最初に表示する枠の高さの上限（超える図は枠の中で縦にスクロールする） */
const MAX_INITIAL_HEIGHT = 560;

/** 今の図のボタンと同じ Lucide のアイコン */
const ICONS = {
  back: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  expandAll: '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
  collapseAll: '<path d="m7 20 5-5 5 5"/><path d="m7 4 5 5 5-5"/>',
  reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  opened: '<path d="m6 9 6 6 6-6"/>',
  closed: '<path d="m9 18 6-6-6-6"/>',
  prev: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  resize: '<line x1="5" x2="19" y1="9" y2="9"/><line x1="5" x2="19" y1="15" y2="15"/>',
};
const icon = (name) =>
  `<svg class="mdmark-diagram-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
const toolButton = (name, label, onClick, attrs = {}) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mdmark-diagram-tool";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.innerHTML = icon(name);
  for (const [key, value] of Object.entries(attrs)) button.setAttribute(key, value);
  button.addEventListener("click", onClick);
  return button;
};

/* ---------- 読み取り ---------- */

/** 形状の記号（外側から順に照合する）。text は記号の内側 */
const SHAPE_RE = [
  ["circle", /^(.*?)\(\((.+)\)\)$/],
  ["bang", /^(.*?)\)\)(.+)\(\($/],
  ["cloud", /^(.*?)\)(.+)\($/],
  ["hexagon", /^(.*?)\{\{(.+)\}\}$/],
  ["rounded", /^(.*?)\((.+)\)$/],
  ["square", /^(.*?)\[(.+)\]$/],
];

/**
 * mindmap の Mermaid を項目の木にする。字下げの深さで親子を決め、::icon() と ::: の行は直前の項目に付けて描かない。
 * 戻り値: { root, items（記載順）, problems（読めない行の行番号と内容） }
 */
export const parseMindmap = (source) => {
  const lines = source.split("\n");
  const items = [];
  const problems = [];
  const stack = [];
  let root;
  lines.forEach((raw, index) => {
    if (index === 0 || raw.trim() === "" || raw.trim().startsWith("%%")) return;
    const indent = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (text.startsWith("::icon(") || text.startsWith(":::")) return;
    if (root && indent <= root.indent) {
      problems.push({ line: index + 1, text, reason: "根が 2 つ以上あるため、この行を読み飛ばしました" });
      return;
    }
    let shape = "plain";
    let id;
    let label = text;
    for (const [name, re] of SHAPE_RE) {
      const match = re.exec(text);
      if (match) {
        shape = name;
        id = match[1].trim() || undefined;
        label = match[2].trim();
        break;
      }
    }
    while (stack.length && stack.at(-1).indent >= indent) stack.pop();
    const parent = stack.at(-1);
    const item = { indent, id, label, shape, parent, children: [], order: items.length };
    if (parent) parent.children.push(item);
    else root = item;
    items.push(item);
    stack.push(item);
  });
  // 状態の保存と補足のキー: ID、無ければ表示する文字。同じ文字の項目が 2 つ以上あるときは、状態の保存だけ記載順の n{番号}
  const counts = new Map();
  for (const item of items) if (!item.id) counts.set(item.label, (counts.get(item.label) ?? 0) + 1);
  for (const item of items) {
    item.key = item.id ?? item.label;
    item.stateKey = item.id ?? (counts.get(item.label) > 1 ? `n${item.order}` : item.label);
  }
  return { root, items, problems };
};

/* ---------- 配置 ---------- */

/** 名前の文字の幅を見積もり、項目の幅と高さを決める（描いた後に測って足りなければ測った大きさで配置し直す） */
const sizeOf = (item, measured, withToggle) => {
  if (measured.has(item.stateKey)) return measured.get(item.stateKey);
  const textWidth = [...item.label].reduce((sum, ch) => sum + (/[\x20-\x7e]/.test(ch) ? CHAR_NARROW : CHAR_WIDE), 0);
  const pad = SHAPE_PAD[item.shape];
  const inner = Math.min(ITEM_MAX_WIDTH - ITEM_PAD_X * 2, textWidth);
  const rows = Math.max(1, Math.ceil(textWidth / (ITEM_MAX_WIDTH - ITEM_PAD_X * 2)));
  const w = Math.max(ITEM_MIN_WIDTH, inner + ITEM_PAD_X * 2 + pad * 2 + (item.hasNote ? INFO_WIDTH : 0) + (withToggle ? TOGGLE_WIDTH : 0));
  const h = rows * LINE_HEIGHT + ITEM_PAD_Y * 2 + pad;
  if (item.shape === "circle") {
    const side = Math.max(w, h);
    return { w: side, h: side };
  }
  return { w, h };
};

/**
 * 木の配置。mode が tidy-center・tidy-top のときは根を左端に配置し、全ての子を右へ広げ、同じ親の子を記載順に上から並べる。
 * tidy-center は親を子の並びの縦の中央に、tidy-top は親を最初の子と同じ高さ（子の並びの上端）に配置する。
 * radial は #649 の配置（根を中央に配置し、根の子を左右に振り分ける）。閉じた項目の子孫は配置しない
 */
const layoutTree = (top, { collapsed, measured, mode }) => {
  const visibleChildren = (item) => (collapsed.has(item.stateKey) ? [] : item.children);
  const size = new Map();
  const measure = (item) => {
    const own = sizeOf(item, measured, item !== top && item.children.length > 0);
    const kids = visibleChildren(item);
    const kidsHeight = kids.reduce((sum, kid) => sum + measure(kid) + GAP_Y, -GAP_Y);
    const block = Math.max(own.h, kids.length ? kidsHeight : 0);
    size.set(item, { ...own, block });
    return block;
  };
  measure(top);
  const tidy = mode !== "radial";
  const sides = { right: [], left: [] };
  const totals = { right: 0, left: 0 };
  for (const kid of visibleChildren(top)) {
    const side = tidy || totals.right <= totals.left ? "right" : "left";
    sides[side].push(kid);
    totals[side] += size.get(kid).block + GAP_Y;
  }
  const columnWidths = { right: [], left: [] };
  const collect = (item, depth, side) => {
    columnWidths[side][depth] = Math.max(columnWidths[side][depth] ?? 0, size.get(item).w);
    for (const kid of visibleChildren(item)) collect(kid, depth + 1, side);
  };
  for (const side of ["right", "left"]) for (const kid of sides[side]) collect(kid, 0, side);
  const placed = [];
  const topSize = size.get(top);
  const columnX = (side, depth) => {
    let x = (tidy ? topSize.w : topSize.w / 2) + GAP_X;
    for (let d = 0; d < depth; d += 1) x += columnWidths[side][d] + GAP_X;
    return side === "right" ? x : -x;
  };
  const kidsHeightOf = (kids) => kids.reduce((sum, kid) => sum + size.get(kid).block + GAP_Y, -GAP_Y);
  const place = (item, depth, side, top_) => {
    const own = size.get(item);
    const kids = visibleChildren(item);
    const x = side === "right" ? columnX(side, depth) : columnX(side, depth) - own.w;
    const y = mode === "tidy-top" ? top_ : top_ + (own.block - own.h) / 2;
    placed.push({ item, x, y, w: own.w, h: own.h, side, depth: depth + 1 });
    let cursor = mode === "tidy-top" ? top_ : top_ + (own.block - kidsHeightOf(kids)) / 2;
    for (const kid of kids) {
      place(kid, depth + 1, side, cursor);
      cursor += size.get(kid).block + GAP_Y;
    }
  };
  const height = Math.max(topSize.h, totals.right - GAP_Y, totals.left - GAP_Y);
  for (const side of ["right", "left"]) {
    let cursor = mode === "tidy-top" ? 0 : (height - (totals[side] - GAP_Y)) / 2;
    for (const kid of sides[side]) {
      place(kid, 0, side, cursor);
      cursor += size.get(kid).block + GAP_Y;
    }
  }
  const rootY = mode === "tidy-top" ? 0 : (height - topSize.h) / 2;
  placed.push({ item: top, x: tidy ? 0 : -topSize.w / 2, y: rootY, w: topSize.w, h: topSize.h, side: "root", depth: 0 });
  const minX = Math.min(...placed.map((p) => p.x));
  for (const p of placed) {
    p.x += MARGIN - minX;
    p.y += MARGIN;
  }
  const width = Math.max(...placed.map((p) => p.x + p.w)) + MARGIN;
  return { placed, width, height: height + MARGIN * 2 };
};

/* ---------- 描画 ---------- */

/** 全体の図の根からの 1 レイヤー目の枝の色（中へ入っても変えない。根の色は文字の色） */
const branchColorOf = (item, top) => {
  if (item === top) return undefined;
  let branch = item;
  while (branch.parent && branch.parent !== top) branch = branch.parent;
  const index = top.children.indexOf(branch);
  return BRANCH_COLORS[index % BRANCH_COLORS.length];
};

/** 根から item までの項目（両端を含む） */
const pathTo = (item) => {
  const path = [];
  for (let node = item; node; node = node.parent) path.unshift(node);
  return path;
};
const descendantsOf = (item) => item.children.flatMap((kid) => [kid, ...descendantsOf(kid)]);

/**
 * map のマインドマップを 1 つ作る。host の中に描き、操作のたびに描き直す。
 * spec: { id, title, source, data: { notes, layout, walkthroughs } }
 * spec.layout: tidy-center（既定）・tidy-top・radial。spec.toggleAt: start（名前の前）・end（名前の後ろ）
 * initial: { collapsed, selected, step }
 */
export const createMindmap = (host, spec, initial = {}) => {
  const chart = parseMindmap(spec.source);
  const notes = spec.data?.notes ?? {};
  const layoutData = spec.data?.layout ?? {};
  const steps = spec.data?.walkthroughs ?? [];
  const byKey = new Map(chart.items.map((item) => [item.key, item]));
  for (const item of chart.items) item.hasNote = Boolean(notes[item.key]);
  const byStateKey = new Map(chart.items.map((item) => [item.stateKey, item]));
  // 補足の layout のうち、閉じた状態だけを最初の状態にする（色は描くときに当てる）
  const collapsedFromLayout = Object.entries(layoutData)
    .filter(([, value]) => value.collapsed)
    .map(([key]) => byKey.get(key)?.stateKey)
    .filter(Boolean);
  const state = {
    collapsed: new Set([...collapsedFromLayout, ...(initial.collapsed ?? []).map((key) => byKey.get(key)?.stateKey)]),
    selected: initial.selected ? byKey.get(initial.selected) : undefined,
    step: initial.step,
    measured: new Map(),
  };
  // 記載の警告: 読めない行と、マインドマップに適用しない layout の指定
  const warnings = [
    ...chart.problems.map((p) => `${p.line} 行目「${p.text}」: ${p.reason}`),
    ...Object.entries(layoutData).flatMap(([key, value]) =>
      [
        value.pos ? `layout の ${key} の pos: マインドマップでは座標を適用しません` : undefined,
        value.order !== undefined ? `layout の ${key} の order: マインドマップでは並び順を適用しません。並び順は Mermaid の行の順で変えてください` : undefined,
      ].filter(Boolean),
    ),
    ...steps.flatMap((step, index) => (step.enter ? [`walkthroughs の手順 ${index + 1} の enter: マインドマップでは中へ入る手順を適用しません。手順から enter を削除してください`] : [])),
    ...(spec.layoutError ? [`配置の指定「${spec.layoutError}」: 選べる値は tidy・radial です。既定の配置で描きます`] : []),
  ];
  const mode = spec.layout ?? "tidy-center";
  const toggleAt = spec.toggleAt ?? "start";

  const current = () => {
    if (state.step !== undefined) {
      const step = steps[state.step];
      return { top: chart.root, highlight: (step.highlight ?? []).map((key) => byKey.get(key)) };
    }
    return { top: chart.root, highlight: undefined };
  };

  /** 強調: 選んだ項目の根からの道筋と子孫、または案内の手順の項目。ほかは薄くする */
  const keepSet = (highlight) => {
    if (highlight) return new Set(highlight.flatMap((item) => pathTo(item)));
    if (!state.selected) return undefined;
    return new Set([...pathTo(state.selected), ...descendantsOf(state.selected)]);
  };

  /** 描き直す前にフォーカスしていた要素の目印（項目の番号かボタンの名前）。描き直した後に同じ要素へ戻す */
  const focusMark = () => {
    const active = document.activeElement;
    if (!active || !host.contains(active)) return undefined;
    return active.dataset.mmHit ? `[data-mm-hit="${active.dataset.mmHit}"]` : active.dataset.node ? `[data-node="${active.dataset.node}"]` : active.getAttribute("aria-label") ? `[aria-label="${CSS.escape(active.getAttribute("aria-label"))}"]` : ".mdmark-diagram-viewport";
  };

  const render = () => {
    const mark = focusMark();
    const pageY = window.scrollY;
    const oldViewport = host.querySelector(".mdmark-diagram-viewport");
    const scroll = oldViewport ? [oldViewport.scrollLeft, oldViewport.scrollTop] : [0, 0];
    const { top, highlight } = current();
    const tree = layoutTree(top, { collapsed: state.collapsed, measured: state.measured, mode });
    const definition = {
      title: spec.title ?? "マインドマップ",
      scope: "全体",
      updated: "2026-11-17",
      width: tree.width,
      height: tree.height,
      nodes: tree.placed.map((p) => ({
        id: `mm-${p.item.order}`,
        kind: "script",
        x: Math.round(p.x),
        y: Math.round(p.y),
        w: Math.round(p.w),
        h: Math.round(p.h),
        name: p.item.label,
        ...(notes[p.item.key] ? { hint: notes[p.item.key].text } : {}),
      })),
      wires: [],
    };
    host.replaceChildren();
    if (warnings.length) {
      const box = document.createElement("div");
      box.className = "map-warning";
      box.setAttribute("role", "note");
      box.innerHTML = `<p>記載の警告</p><ul>${warnings.map((text) => `<li>${text}</li>`).join("")}</ul>`;
      host.append(box);
    }
    const holder = document.createElement("div");
    host.append(holder);
    mount(holder, { markdown: `<!-- flow -->\n\n\`\`\`json\n${JSON.stringify(definition)}\n\`\`\`\n\n<!-- /flow -->\n` });
    const figure = holder.querySelector("figure.mdmark-diagram");
    figure.classList.add("map-figure", "mm-figure");
    const stage = figure.querySelector(".mdmark-diagram-stage");
    const svg = figure.querySelector(".mdmark-diagram-wires");
    const keep = keepSet(highlight);
    const placedOf = new Map(tree.placed.map((p) => [p.item, p]));

    // 枝の線: 親の外側の辺から子の内側の辺へ曲線で引く。形状の指定の無い子は下線の高さへつなぐ
    for (const p of tree.placed) {
      const parent = p.item.parent && placedOf.get(p.item.parent);
      if (!parent) continue;
      const toRight = p.side === "right";
      const x1 = toRight ? parent.x + parent.w : parent.x;
      const y1 = parent.y + parent.h / 2;
      const x2 = toRight ? p.x : p.x + p.w;
      const y2 = p.item.shape === "plain" ? p.y + p.h - 1 : p.y + p.h / 2;
      const mid = (x1 + x2) / 2;
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("d", `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`);
      path.setAttribute("class", "mm-branch");
      path.style.setProperty("--mm-color", `var(--mdmark-color-accent-${branchColorOf(p.item, chart.root) ?? "gray"}-text)`);
      if (keep && !(keep.has(p.item) && keep.has(p.item.parent))) path.classList.add("mm-dim");
      svg.append(path);
    }

    // 項目: 形状・枝の色・枠線の内側の開閉のボタン・選択
    for (const p of tree.placed) {
      const element = stage.querySelector(`[data-node="mm-${p.item.order}"]`);
      if (!element) continue;
      const item = p.item;
      element.dataset.mmShape = item.shape;
      element.classList.add("mm-item");
      if (item === top) element.classList.add("mm-root");
      const color = layoutData[item.key]?.color ?? branchColorOf(item, chart.root);
      if (color) {
        element.style.setProperty("--mm-color", `var(--mdmark-color-accent-${color}-text)`);
        element.style.setProperty("--mm-fill", `var(--mdmark-color-accent-${color}-bg)`);
      }
      if (layoutData[item.key]?.color) element.classList.add("mm-colored");
      if (keep && !keep.has(item)) element.classList.add("mm-dim");
      const selected = state.selected === item;
      // 構成図のノードと同じく、項目の全体を覆う押せる要素がフォーカスを受ける（項目の中にフォーカスできる要素を入れ子にしない）
      const hit = document.createElement("span");
      hit.className = "mm-hit";
      hit.dataset.mmHit = String(item.order);
      hit.tabIndex = 0;
      hit.setAttribute("role", "button");
      hit.setAttribute("aria-roledescription", "項目");
      hit.setAttribute("aria-label", selected ? `${item.label}（選択中）` : item.label);
      element.prepend(hit);
      element.dataset.selected = String(selected);
      if (selected) element.classList.add("mm-selected");
      const choose = () => {
        state.selected = state.selected === item ? undefined : item;
        render();
      };
      element.addEventListener("click", (event) => {
        // 名前の文字・説明のマーカー・ボタンの上では選択を変えない（文字を選んでコピーできる）
        if (event.target.closest("button, .mdmark-diagram-node-name, .mdmark-diagram-info")) return;
        choose();
      });
      hit.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          choose();
        }
      });
      // 子を持つ項目（根を除く）: 枠線の内側に開閉のボタンを配置する（フロー図のグループの開閉のボタンと同じ山形）
      if (item !== top && item.children.length) {
        const closed = state.collapsed.has(item.stateKey);
        const count = descendantsOf(item).length;
        element.classList.add("mm-has-toggle", `mm-toggle-${toggleAt}`);
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "mm-toggle";
        toggle.setAttribute("aria-expanded", String(!closed));
        toggle.setAttribute("aria-label", closed ? `${item.label}の子孫 ${count} 件を開く` : `${item.label}の子孫を閉じる`);
        toggle.title = toggle.getAttribute("aria-label");
        toggle.innerHTML = icon(closed ? "closed" : "opened");
        toggle.addEventListener("click", () => {
          if (closed) state.collapsed.delete(item.stateKey);
          else state.collapsed.add(item.stateKey);
          render();
        });
        element.append(toggle);
        if (closed) element.append(Object.assign(document.createElement("span"), { className: "mm-count", textContent: `${count}` }));
      }
    }

    decorateTools(figure);
    keepScale(figure, definition);
    if (steps.length) renderBand(figure);
    replaceResizeIcon(figure);
    const viewport = figure.querySelector(".mdmark-diagram-viewport");
    if (oldViewport) {
      viewport.scrollLeft = scroll[0];
      viewport.scrollTop = scroll[1];
    } else {
      // 最初に描いたときは、左起点の配置では左端から、根を中央に配置する配置では根が表示する枠の中央に来るようにスクロールする
      const rootPlace = tree.placed.find((p) => p.item === top);
      viewport.scrollLeft = mode === "radial" ? rootPlace.x + rootPlace.w / 2 - viewport.clientWidth / 2 : 0;
      viewport.scrollTop = mode === "tidy-top" ? 0 : rootPlace.y + rootPlace.h / 2 - viewport.clientHeight / 2;
    }
    // 押したボタンが描き直しで消えたときは、図の表示する枠へフォーカスを移す
    if (mark) (host.querySelector(mark) ?? viewport).focus({ preventScroll: true });
    window.scrollTo({ top: pageY });
    // 描いた名前が見積もりの大きさに収まらなければ、測った大きさで配置し直す
    let grown = false;
    for (const p of tree.placed) {
      const element = stage.querySelector(`[data-node="mm-${p.item.order}"]`);
      const name = element?.querySelector(".mdmark-diagram-node-name");
      if (!name) continue;
      const need = name.scrollHeight + ITEM_PAD_Y * 2 + SHAPE_PAD[p.item.shape];
      if (need > p.h + 1) {
        const side = p.item.shape === "circle" ? Math.max(p.w, need) : undefined;
        state.measured.set(p.item.stateKey, { w: side ?? p.w, h: side ?? need });
        grown = true;
      }
    }
    if (grown) render();
  };

  /** 図の右上のツールの先頭に、全て開く・全て閉じる・選択を元に戻すを並べる（戻るボタンは持たない） */
  const decorateTools = (figure) => {
    const group = document.createElement("div");
    group.className = "mdmark-diagram-tools-group";
    group.dataset.group = "map";
    group.append(
      toolButton("expandAll", "全ての枝を開く", () => {
        state.collapsed.clear();
        render();
      }),
      toolButton("collapseAll", "全ての枝を閉じる", () => {
        for (const kid of chart.root.children) if (kid.children.length) state.collapsed.add(kid.stateKey);
        render();
      }),
      toolButton("reset", "配置と選択を元に戻す", () => {
        state.selected = undefined;
        render();
      }, state.selected ? {} : { disabled: "" }),
    );
    figure.querySelector(".mdmark-diagram-tools").prepend(group);
  };

  // Esc: 選択を解く（開閉の状態と配置は変えない）
  host.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !state.selected) return;
    state.selected = undefined;
    render();
  });

  /** 案内の帯: 番号・タイトル・説明の文と、前へ・停止・次へのボタン（構成図の案内の帯と同じ並び） */
  const renderBand = (figure) => {
    const band = document.createElement("div");
    band.className = "map-band";
    band.setAttribute("role", "region");
    band.setAttribute("aria-label", "案内");
    const index = state.step;
    const go = (next) => {
      state.step = next;
      state.selected = undefined;
      render();
    };
    const head = document.createElement("div");
    head.className = "map-band-head";
    const count = Object.assign(document.createElement("span"), { className: "map-band-count", textContent: `${index === undefined ? "–" : index + 1}/${steps.length}` });
    const title = Object.assign(document.createElement("strong"), { className: "map-band-title", textContent: index === undefined ? "" : steps[index].title });
    const actions = document.createElement("div");
    actions.className = "map-band-actions";
    actions.append(
      toolButton("prev", "前の手順", () => go(index === undefined || index === 0 ? steps.length - 1 : index - 1)),
      toolButton("stop", "案内を止める", () => go(undefined), index === undefined ? { disabled: "" } : {}),
      toolButton("play", "自動で進める", () => {}, { "aria-pressed": "false" }),
      toolButton("next", "次の手順", () => go(index === undefined ? 0 : (index + 1) % steps.length)),
    );
    head.append(count, title, actions);
    const body = Object.assign(document.createElement("p"), { className: "map-band-text", textContent: index === undefined ? "" : steps[index].text });
    body.hidden = index === undefined;
    body.setAttribute("aria-live", "polite");
    band.append(head, body);
    figure.querySelector(".mdmark-diagram-box").after(band);
  };

  /** map の図は等倍より縮めない: 今の部品が置き場所の幅に合わせて縮めたら等倍に戻し、表示する枠の中で横にスクロールさせる */
  const keepScale = (figure, definition) => {
    const stage = figure.querySelector(".mdmark-diagram-stage");
    const sizer = figure.querySelector(".mdmark-diagram-sizer");
    const viewport = figure.querySelector(".mdmark-diagram-viewport");
    const height = `${Math.min(definition.height + 16, MAX_INITIAL_HEIGHT)}px`;
    const enforce = () => {
      // 今の部品は倍率に合わせて表示する枠の高さと上限を書き換えるため、両方を戻す
      if (viewport.style.height !== height || viewport.style.maxHeight !== height) {
        viewport.style.height = height;
        viewport.style.maxHeight = height;
      }
      const scale = Number(/scale\(([\d.]+)\)/.exec(stage.style.transform)?.[1] ?? 1);
      if (scale >= 1) return;
      stage.style.transform = "scale(1)";
      sizer.style.width = `${definition.width}px`;
      sizer.style.height = `${definition.height}px`;
      const zoom = figure.querySelector(".mdmark-diagram-zoom-text, [data-zoom-text]");
      if (zoom) zoom.textContent = "100%";
    };
    const observer = new MutationObserver(enforce);
    observer.observe(stage, { attributes: true, attributeFilter: ["style"] });
    observer.observe(viewport, { attributes: true, attributeFilter: ["style"] });
    enforce();
  };

  const replaceResizeIcon = (figure) => {
    const handle = figure.querySelector(".mdmark-diagram-resize");
    if (handle) handle.innerHTML = icon("resize");
  };

  render();
  return { byStateKey };
};
