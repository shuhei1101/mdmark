// #1140 のモック: コードの文字・複数のブロック・重なる範囲に付けたコメントのマーカーと、範囲の異なるコメントを並べる吹き出し。場面は URL のクエリで選ぶ
import { mount } from "../../../../../dist/index.js";

const DEFAULTS = { mark: "b", bubble: "b", expand: "b", data: "normal", theme: "dev-swiss", scheme: "light" };
const params = new URLSearchParams(location.search);
const scene = Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => [key, params.get(key) ?? value]));

// 操作列のリンク: 今の値を保って、選んだ値のみを替える
for (const link of document.querySelectorAll("[data-scene-key]")) {
  const { sceneKey: key, sceneValue: value } = link.dataset;
  link.href = `?${new URLSearchParams({ ...Object.fromEntries(params), [key]: value })}`;
  if (scene[key] === value) link.setAttribute("aria-current", "page");
}
document.body.className = `mdmark-theme-${scene.scheme}`;
Object.assign(document.body.dataset, scene);

const escapeHtml = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const URL_TEXT = "https://example.com/customer-onboarding-and-billing-confirmation/2026/10/second-week/all-channels-including-phone-and-chat";
const LONG_QUOTE = `選んだ文字が段落の 3 行以上にわたり、途中に ${URL_TEXT} のような切れ目の無い文字と -1234567890123456789 のような桁の多い数を含む場合の、折り返した行ごとの下線と背景の重なりを確認するための長い文`;
const LONG_BODY = `${"既定の値も並べると、上書きするときに迷わずに済みます。".repeat(8)}\n記録の場所: ${URL_TEXT}\n件数: -1234567890123456789012345678901234567890`;

/** 場面ごとの Markdown と、コメントの範囲（始まりの文字〜終わりの文字）・本文・状態 */
const SCENES = {
  normal: () => ({
    markdown: `## 重なる範囲

描いた文書の外観はテーマの変数で変える。色・余白・角丸の値は、利用側が上書きする。

確認の手順は、担当者が値を記録してから、別の担当者が照合する。

## 移った箇所と、吹き出しを開いた箇所

一覧から移った箇所の途中にも別のコメントが付いている。

吹き出しを開いた文字の途中にも別のコメントが付いている。

\`\`\`javascript
// 移った箇所がコードの 2 行にわたる
const name = config.theme;
\`\`\`

## コードの文字

設定の \`theme\` に名前を記載する。既定は \`dev-swiss\` を使用する。

\`\`\`typescript
// 描く前に、テーマの名前を決める
const theme = "paper";
const size = Number(params.get("size") ?? 14);
\`\`\`

## 複数のブロック

導入の手順を整える。

設定の手順を整える。

| 名前 | 説明 |
| --- | --- |
| 導入の手順 | 配布物を読み込む |
| 設定の手順 | テーマを選ぶ |

- 1 つ目の項目を確認する
- 2 つ目の項目を確認する
`,
    comments: [
      { from: "テーマの変数", to: "テーマの変数", body: "変数の一覧へのリンクを追加してほしい。" },
      { from: "テーマの変数", to: "テーマの変数", body: "ダークの値も同じ表に並べてください。" },
      { from: "変数で変える", to: "変数で変える", body: "「上書きする」と表現を統一したい。" },
      { from: "確認の手順は", to: "照合する。", body: "担当者の役割を表にしたい。" },
      { from: "値を記録して", to: "値を記録して", body: "記録の場所を記載してほしい。" },
      { from: "一覧から移った箇所", to: "別のコメント", body: "移った先のコメント。", focused: true },
      { from: "箇所の途中", to: "箇所の途中", body: "途中の文字へのコメント。" },
      { from: "吹き出しを開いた文字", to: "吹き出しを開いた文字の途中", body: "開いた箇所のコメント。" },
      { from: "文字の途中にも", to: "文字の途中にも", body: "途中の文字へのコメント。", expanded: true },
      { from: "// 移った箇所", to: "config.theme", body: "移った先のコードへのコメント。", focused: true },
      { from: "name = config", to: "name = config", body: "途中の文字へのコメント。" },
      { from: "設定の theme", to: "記載する。", body: "既定の値も記載してほしい。" },
      { from: "dev-swiss", to: "dev-swiss", body: "ほかのテーマの名前も並べたい。" },
      { from: 'theme = "paper"', to: 'theme = "paper"', body: "名前は設定から取得したい。" },
      { from: "// 描く前", to: "const theme", body: "コメントを英語に統一したい。" },
      { from: "手順を整える。", to: "設定の手順", body: "2 つの段落をまとめたい。" },
      { from: "配布物を読み込む", to: "設定の手順", last: true, body: "順番を入れ替えたい。" },
      { from: "1 つ目の項目", to: "2 つ目の項目", body: "番号付きにしたい。" },
    ],
  }),
  long: () => ({
    markdown: `## 長い文字\n\n${LONG_QUOTE}。続きの文。\n`,
    comments: [
      { from: LONG_QUOTE.slice(0, 20), to: LONG_QUOTE.slice(-20), body: LONG_BODY },
      { from: "途中に https", to: "桁の多い数", body: LONG_BODY },
    ],
  }),
  many: () => counted(20),
  over: () => counted(60),
  empty: () => ({ markdown: "## コメントの無い文書\n\n設定の `theme` に名前を記載する。\n\n```typescript\nconst theme = \"paper\";\n```\n", comments: [] }),
};
/** 1 つの段落の、始まりをずらしながら同じ文字に重なる `count` 件のコメント */
const counted = (count) => {
  const words = Array.from({ length: 10 }, (_, index) => `箇所${String(index + 1).padStart(2, "0")}`);
  const over = scene.data === "over";
  return {
    markdown: `## 多いコメント\n\n${words.join("、")}。\n`,
    comments: Array.from({ length: count }, (_, index) => ({ from: words[index % 9], to: "箇所10", body: over && index % 7 === 0 ? LONG_BODY : `${String(index + 1)} 件目のコメント。` })),
  };
};
const { markdown, comments } = (SCENES[scene.data] ?? SCENES.normal)();

const catalog = document.getElementById("catalog");
const doc = document.createElement("div");
doc.id = "doc";
catalog.append(doc);
mount({
  el: doc,
  markdown: `# 範囲が重なるコメント\n\n${markdown}`,
  config: { colorTheme: scene.theme, colorScheme: scene.scheme, features: { sections: false, "side-toc": false, "back-to-top": false } },
});
// 色分けは描いた後に付くため、付くまで待つ（読み込めない場合は、色分けせずに続ける）
const painted = () => [...doc.querySelectorAll("code[data-mdmark-syntax]")].every((code) => code.querySelector("span[class*='hljs']"));
for (let count = 0; count < 200 && !painted(); count += 1) await new Promise((resolve) => setTimeout(resolve, 50));

// ─── マーカー: 範囲の境界で文字を区切り、区切りごとに 1 つのマーカーで包む ───
const BLOCKS = "p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, pre";
const walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
const nodes = [];
let text = "";
while (walker.nextNode()) {
  const node = walker.currentNode;
  if (node.parentElement.closest("button, [role=status], .mdmark-code-bar")) continue;
  nodes.push({ node, start: text.length });
  text += node.data;
}
for (const comment of comments) {
  comment.start = text.indexOf(comment.from);
  comment.end = (comment.last ? text.lastIndexOf(comment.to) : text.indexOf(comment.to, comment.start)) + comment.to.length;
  if (comment.start < 0 || comment.end <= comment.start) throw new Error(`範囲が見つかりません: ${comment.from}`);
  comment.quote = text.slice(comment.start, comment.end).replace(/\s+/g, " ").trim();
}
/** マーカー → 重なるコメント */
const marked = new Map();
/** マーカー → 本文の文字での範囲と、マーカーを含むブロック */
const ranges = new Map();
const bounds = [...new Set(comments.flatMap(({ start, end }) => [start, end]))].sort((one, other) => one - other);
for (const { node, start } of nodes) {
  if (!node.parentElement.closest(BLOCKS)) continue;
  // コードブロックの改行は、前後の文字と分ける（行ごとに 1 つのマーカーにする）
  const breaks = node.parentElement.closest("pre") ? [...node.data.matchAll(/\n/g)].flatMap(({ index }) => [index, index + 1]) : [];
  const inner = [...bounds.map((bound) => bound - start), ...breaks].filter((at) => at > 0 && at < node.length);
  const cuts = [0, ...[...new Set(inner)].sort((one, other) => one - other), node.length];
  const pieces = cuts.slice(0, -1).map((at, index) => ({ at, end: cuts[index + 1] }));
  for (const { at, end } of pieces.reverse()) {
    const covering = comments.filter((comment) => comment.start <= start + at && comment.end >= start + end);
    if (covering.length === 0) continue;
    // 改行のみの区切りは、行末に背景と枠線が残るため包まない
    if (node.data.slice(at, end) === "\n" && node.parentElement.closest("pre")) continue;
    if (end < node.length) node.splitText(end);
    const target = at > 0 ? node.splitText(at) : node;
    const mark = document.createElement("mark");
    mark.className = "mdmark-comment-mark";
    // 空白のみの区切り（色分けした単語の間など）は、背景のみを付け、操作の対象にしない
    if (target.data.trim() !== "") for (const [name, value] of Object.entries({ tabindex: "0", role: "button", "aria-haspopup": "dialog", "aria-expanded": String(covering.length > 1 && covering.some(({ expanded }) => expanded)) })) mark.setAttribute(name, value);
    if (covering.length > 1) mark.dataset.overlap = "";
    if (covering.some(({ focused }) => focused)) mark.dataset.focused = "";
    target.replaceWith(mark);
    mark.append(target);
    marked.set(mark, covering);
    ranges.set(mark, { start: start + at, end: start + end, block: mark.closest(BLOCKS) });
  }
}

// 線で囲む箇所が複数のマーカーに分かれる場合: 同じブロックで文字が連続する側の線を省き、1 つの枠に見せる。
// 親の要素が異なるマーカー（色分けした単語）も連続とみなす。コードブロックの改行は包まないため、行ごとに枠を閉じる。
// 文中のコードは余白で前後の文字と離れるため、線が途切れないよう、コードの境界で枠を閉じる
const inlineCodeOf = (mark) => (mark.closest("pre") ? null : mark.closest("code"));
const join = (marks) => {
  const sorted = marks.map((mark) => [mark, ranges.get(mark)]).sort(([, one], [, other]) => one.start - other.start);
  for (const [index, [mark, range]] of sorted.entries()) {
    const [next, following] = sorted[index + 1] ?? [];
    if (!next || following.start !== range.end || following.block !== range.block || inlineCodeOf(mark) !== inlineCodeOf(next)) continue;
    mark.dataset.joinEnd = "";
    next.dataset.joinStart = "";
  }
};
join([...ranges.keys()].filter((mark) => mark.dataset.focused !== undefined));

/** 吹き出しを開いたマーカーを囲む線。案 B は、持つコメントの組み合わせが同じ全てのマーカーを囲む（移った箇所の線を優先する） */
const setExpanded = (mark, expanded) => {
  mark.setAttribute("aria-expanded", String(expanded));
  if (scene.expand !== "b") return;
  const own = marked.get(mark);
  const same = [...marked].filter(([other, list]) => other.dataset.focused === undefined && list.length === own.length && list.every((comment) => own.includes(comment))).map(([other]) => other);
  for (const other of same) {
    if (expanded) other.dataset.expanded = "";
    else for (const key of ["expanded", "joinStart", "joinEnd"]) delete other.dataset[key];
  }
  if (expanded) join(same);
};
for (const mark of marked.keys()) if (mark.getAttribute("aria-expanded") === "true") setExpanded(mark, true);

// ─── 吹き出し ───
const icon = (paths) => `<svg class="mdmark-icon" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const CLOSE = icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');
const EDIT = icon('<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>');
const REMOVE = icon('<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>');
const quoteOf = (quote) => `<p class="mdmark-comment-quote" title="${escapeHtml(quote)}">「${escapeHtml(quote)}」へのコメント</p>`;
const buttons = (label, kind) => `<div class="mdmark-comment-actions"><button class="mdmark-comment-button" type="button">キャンセル</button><button class="mdmark-comment-button ${kind}" type="button">${label}</button></div>`;
const bodyOf = (body) => `<div class="mdmark-comment-body">${escapeHtml(body)}</div>`;
const ACTIONS = `<div class="mdmark-comment-icon-actions"><button class="mdmark-comment-icon-button" type="button" aria-label="編集" title="編集">${EDIT}</button><button class="mdmark-comment-icon-button" type="button" aria-label="削除" title="削除">${REMOVE}</button></div>`;
/** コメント 1 件。`state` は、編集中か削除の確認中のコメントの見本に使用する */
const itemOf = ({ body, quote }, { state, withQuote }) => {
  const lead = withQuote ? quoteOf(quote) : "";
  if (state === "edit") return `<li class="mdmark-comment-item">${lead}<label class="mdmark-comment-field">コメント<textarea rows="3">${escapeHtml(body)}</textarea></label>${buttons("保存", "is-primary")}</li>`;
  if (state === "remove") return `<li class="mdmark-comment-item">${lead}${bodyOf(body)}<div class="mdmark-comment-confirm"><p>このコメントを削除しますか? 削除すると元に戻せません。</p>${buttons("削除", "is-danger")}</div></li>`;
  return `<li class="mdmark-comment-item is-icon-actions">${lead}${bodyOf(body)}${ACTIONS}</li>`;
};
/** 吹き出しの HTML。範囲が 1 つなら、見出しに選んだ文字を出す今の並べ方のままにする */
const renderBubble = ({ list, states = [], role = "dialog" }) => {
  const groups = Map.groupBy(list, ({ start, end }) => `${start}:${end}`);
  const single = groups.size === 1;
  const perComment = !single && scene.bubble === "a";
  const items = (group) => group.map((comment) => itemOf(comment, { state: states[list.indexOf(comment)], withQuote: perComment })).join("");
  const content = single || perComment
    ? `<ul class="mdmark-comment-list">${items(list)}</ul>`
    : [...groups.values()].map((group) => `<section class="mdmark-comment-group">${quoteOf(group[0].quote)}<ul class="mdmark-comment-list">${items(group)}</ul></section>`).join("");
  const title = single ? quoteOf(list[0].quote) : `<p class="mdmark-comment-quote">コメント ${list.length} 件</p>`;
  return `<div class="mdmark-comment-popover mdmark-comment-bubble" role="${role}" aria-label="コメント" tabindex="-1"><div class="mdmark-comment-head">${title}<button class="mdmark-comment-close" type="button" aria-label="閉じる" title="閉じる">${CLOSE}</button></div><div class="mdmark-comment-groups" tabindex="0" role="group" aria-label="コメントの一覧">${content}</div></div>`;
};
const addBubble = ({ id, title, ...options }) => {
  const heading = document.createElement("h2");
  heading.textContent = title;
  const host = document.createElement("div");
  host.id = id;
  host.className = "mock-bubble";
  host.innerHTML = renderBubble({ ...options, role: "group" });
  catalog.append(heading, host);
};
if (comments.length > 0) {
  const widest = [...marked.values()].reduce((one, other) => (other.length > one.length ? other : one));
  addBubble({ id: "bubble-overlap", title: "範囲の異なるコメントの吹き出し", list: widest });
  if (scene.data === "long") {
    addBubble({ id: "bubble-edit", title: "編集中", list: widest, states: ["edit"] });
    addBubble({ id: "bubble-remove", title: "削除の確認", list: widest, states: ["remove"] });
  }
  if (scene.data === "normal") {
    addBubble({ id: "bubble-single", title: "同じ範囲のコメントの吹き出し", list: comments.slice(0, 2) });
    addBubble({ id: "bubble-edit", title: "編集中", list: widest, states: [undefined, "edit"] });
    addBubble({ id: "bubble-remove", title: "削除の確認", list: widest, states: [undefined, undefined, "remove"] });
  }
}

// ─── マーカーの操作: 押下・Enter・Space で開き、閉じるボタン・外側の押下・Esc で閉じる ───
let opened;
const close = (returnFocus) => {
  if (!opened) return;
  opened.bubble.remove();
  setExpanded(opened.mark, false);
  if (returnFocus) opened.mark.focus();
  opened = undefined;
};
const open = (mark) => {
  close(false);
  const template = document.createElement("template");
  template.innerHTML = renderBubble({ list: marked.get(mark) });
  const bubble = template.content.firstElementChild;
  bubble.id = "opened";
  document.body.append(bubble);
  const rect = mark.getBoundingClientRect();
  const below = rect.bottom + 6;
  bubble.style.left = `${Math.min(Math.max(rect.left, 8), innerWidth - bubble.offsetWidth - 8)}px`;
  bubble.style.top = `${below + bubble.offsetHeight > innerHeight - 8 ? Math.max(8, rect.top - bubble.offsetHeight - 6) : below}px`;
  setExpanded(mark, true);
  opened = { bubble, mark };
  bubble.querySelector(".mdmark-comment-close").addEventListener("click", () => close(true));
  bubble.focus();
};
doc.addEventListener("click", (event) => {
  const mark = event.target.closest(".mdmark-comment-mark");
  if (mark) open(mark);
});
doc.addEventListener("keydown", (event) => {
  const mark = event.target.closest(".mdmark-comment-mark");
  if (!mark || (event.key !== "Enter" && event.key !== " ")) return;
  event.preventDefault();
  open(mark);
});
document.addEventListener("keydown", (event) => event.key === "Escape" && close(true));
document.addEventListener("pointerdown", (event) => opened && !opened.bubble.contains(event.target) && !event.target.closest(".mdmark-comment-mark") && close(false));
await document.fonts.ready;
document.body.dataset.ready = "";
