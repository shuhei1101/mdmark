// #892 狭い幅の余白の列と #889 表の中の行内のコードの折り返しを確認する場面: 配布物の mount でコメント付きの長い文書を描き、まだ配布物に無い規則をモックで重ねる。
// URL の ?data=（long・many・over・empty）で値の量、?toc=（none）で右側の目次の有無、?width=（box）で描く先の要素の幅、?scheme=（dark）で明暗を選ぶ

import { mount } from "../../../../../dist/index.js";

/** 軸ごとの既定（URL に無いときの値） */
const DEFAULTS = { data: "normal", toc: "hover", width: "full", scheme: "light" };

const params = new URLSearchParams(location.search);
const scene = Object.fromEntries(
  Object.entries(DEFAULTS).map(([axis, value]) => [axis, params.get(axis) ?? value]),
);

/** 今の場面を保ったまま、1 つの軸だけを変えた URL を返却する */
function urlWith(axis, value) {
  const next = new URLSearchParams(params);
  if (value === DEFAULTS[axis]) next.delete(axis);
  else next.set(axis, value);
  const query = next.toString();
  return query ? `?${query}` : "index.html";
}

// 操作列のリンク: 行き先に他の軸の値を残し、今の値を押された見た目にする。案のタブには今の場面を引き継ぐ
for (const link of document.querySelectorAll("[data-scene-axis]")) {
  const { sceneAxis, sceneValue } = link.dataset;
  link.href = urlWith(sceneAxis, sceneValue);
  if (scene[sceneAxis] === sceneValue) link.setAttribute("aria-current", "page");
}
for (const tab of document.querySelectorAll("[data-option-tab]")) {
  tab.href = `../${tab.dataset.optionTab}/index.html${location.search}`;
  if (document.body.dataset.option === tab.dataset.optionName) tab.setAttribute("aria-current", "page");
}

const TOPICS = ["導入", "窓口ごとの件数", "返信までの時間", "電話の折り返し", "チャットの時間帯", "受け持ちの組み替え", "案内のページ", "自動返信の文面", "来月の予定", "付録"];

/** セクションの段落: 画面の高さの 3 倍を超える長さにするため、セクションごとに 3 段落を配置する */
function paragraphs(topic) {
  return [
    `${topic}は、窓口ごとの件数と返信までの時間を並べて決める。受け付けてから最初の返信を送るまでを数え、休日に受け付けた問い合わせは次の営業日の始業から数える。`,
    `${topic}の数字は、10 月の第 2 週の問い合わせから取った。${topic}のメールとフォームは自動返信で大半を返せていて、電話は担当者が返す割合が高い。`,
    `${topic}で決めたことは、来週の定例で確かめる。決めたら、窓口の案内のページと自動返信の文面を書き換える。`,
  ];
}

/** 表の行（場所の列に行内のコードを持つ）。値の量の場面ごとに中身を変える */
const TABLE_ROWS = {
  normal: [
    ["案内のページ", "docs/guide/inquiry/contact-window.md", "窓口の一覧"],
    ["自動返信の文面", "templates/mail/auto-reply.txt", "メールの自動返信"],
    ["件数の集計", "scripts/count.py", "週ごとの件数"],
  ],
  long: [
    ["案内のページ", "docs/guide/inquiry/contact-window/2026-10/second-week/channel-summary-with-response-time.md", "窓口の一覧"],
    ["集計の URL", "https://example.com/reports/inquiry/weekly?channel=mail&from=2026-10-05&to=2026-10-11&sort=response_time_desc", "週ごとの件数"],
    ["区切りの無い値", "inquiryresponsetimesummaryforthesecondweekofoctoberincludingholidays", "最大の長さで折り返す"],
    ["数", "-1234567890123456789", "桁の多い負の数"],
  ],
};
TABLE_ROWS.many = Array.from({ length: 20 }, (_, index) => [
  `集計 ${index + 1}`,
  `scripts/weekly/channel-${String(index + 1).padStart(2, "0")}/response_time.summary.py`,
  "週ごとの件数",
]);
TABLE_ROWS.over = TABLE_ROWS.long;
TABLE_ROWS.empty = [["案内のページ", "", "場所なし"]];

/** 長い値の場面の段落: 切れ目の無い URL を本文の行の終わりに配置する */
const LONG_PARAGRAPH =
  "受け付けた問い合わせの記録は https://example.com/inquiry/records/2026/10/second-week/all-channels-including-phone-and-chat-with-response-time-and-assignee-history に置く。";

/** 多い・上限を超える場面の段落: 短い項目を 1 段落に並べ、同じ行に多くの箇所を配置する */
const ITEMS = Array.from({ length: 40 }, (_, index) => `項目${String(index + 1).padStart(2, "0")}`);

/** 描く文書 */
function buildMarkdown(data) {
  const rows = TABLE_ROWS[data];
  const table = [
    "| 項目 | 場所 | 説明 |",
    "| --- | --- | --- |",
    ...rows.map(([name, path, note]) => `| ${name} | ${path ? `\`${path}\`` : ""} | ${note} |`),
  ].join("\n");
  const sections = TOPICS.map((topic, index) => {
    const body = paragraphs(topic);
    if (index === 0 && (data === "long" || data === "over")) body.push(LONG_PARAGRAPH);
    if (index === 1 && (data === "many" || data === "over")) body.push(ITEMS.join("・"));
    if (index === 2) body.push(table);
    return `## ${topic}\n\n${body.join("\n\n")}`;
  });
  return ["# 問い合わせ窓口の見直し", ...sections].join("\n\n");
}

/** 値の量の場面ごとのコメントの箇所 */
function quotesOf(data) {
  const base = ["導入の数字", "窓口ごとの件数の数字", "窓口ごとの件数のメールとフォーム", "返信までの時間で決めたこと", "付録の数字"];
  if (data === "empty") return [];
  if (data === "long") return [...base, "受け付けた問い合わせの記録は", "all-channels-including-phone-and-chat"];
  const perTopic = TOPICS.flatMap((topic) => [`${topic}の数字`, `${topic}のメールとフォーム`, `${topic}で決めたこと`]);
  if (data === "many") return [...perTopic, ...ITEMS.slice(0, 20)];
  if (data === "over") return [...perTopic, ...ITEMS, "all-channels-including-phone-and-chat"];
  return base;
}

/** コメントの読み書き: 場面の箇所ごとのコメントを返却し、保存は ID を付けて返却する */
const commentStore = {
  load: async () =>
    quotesOf(scene.data).map((quote, index) => ({
      id: `c${index + 1}`,
      quote,
      prefix: "",
      suffix: "",
      body: "去年の同じ週の数字も並べたい。",
    })),
  save: async ({ comment }) => ({ ...comment, id: `c${Date.now()}` }),
};

/** 要素が現れるまで待ち、その要素を返却する */
async function waitFor(selector) {
  for (;;) {
    const element = document.querySelector(selector);
    if (element) return element;
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

/** 描く先の要素の幅を --mdmark-comment-margin-narrow と比べ、狭い幅の属性を付け直す */
function watchNarrow(root) {
  const toPx = (value) => {
    const number = Number.parseFloat(value);
    return value.trim().endsWith("rem")
      ? number * Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
      : number;
  };
  new ResizeObserver(() => {
    const limit = toPx(getComputedStyle(root).getPropertyValue("--mdmark-comment-margin-narrow"));
    root.toggleAttribute("data-comment-margin-narrow", root.clientWidth < limit);
  }).observe(root);
}

/** 箇所のブロック（段落・リストの項目・表のセル・見出し） */
const BLOCK_SELECTOR = "p, li, td, th, h1, h2, h3, h4, h5, h6";

/** 案 B: 余白の列に描かれたマーカーの代わりに、箇所のブロックの下へマーカーの行を配置する。並びが変わったときだけ配置し直す */
function attachMarkerRows(root) {
  const content = root.querySelector(".mdmark-content");
  const column = root.querySelector(".mdmark-comment-margin");
  let signature = "";
  const rebuild = () => {
    const icon = column.querySelector(".mdmark-comment-marker svg")?.outerHTML ?? "";
    const blocks = new Map();
    for (const mark of content.querySelectorAll("mark.mdmark-comment-mark")) {
      const block = mark.closest(BLOCK_SELECTOR);
      if (!block) continue;
      blocks.set(block, [...(blocks.get(block) ?? []), mark]);
    }
    const next = `${icon !== ""}:${[...blocks.values()].map((marks) => marks.length).join(",")}`;
    if (next === signature) return;
    signature = next;
    for (const row of content.querySelectorAll(".mock-marker-row")) row.remove();
    for (const [block, marks] of blocks) {
      const row = document.createElement("div");
      row.className = "mock-marker-row";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mdmark-comment-marker";
      button.setAttribute("aria-label", `コメント ${marks.length > 1 ? `${marks.length} 件、` : ""}「${marks[0].textContent}」`);
      button.innerHTML = `${icon}${marks.length > 1 ? `<span>${marks.length}</span>` : ""}`;
      button.addEventListener("click", () => {
        marks[0].scrollIntoView({ block: "center" });
        marks[0].click();
      });
      row.append(button);
      if (block.matches("td, th")) block.append(row);
      else block.after(row);
    }
  };
  new MutationObserver(rebuild).observe(column, { childList: true });
  rebuild();
}

/** #889: 表のセルの中の行内のコードを、行の中の位置が折り返しを始める長さから最大の長さまでの区切りの記号の後ろで折り返し、その範囲に区切りが無い行は最大の長さで折り返す */
const WRAP_START_LENGTH = 16;
const WRAP_MAX_LENGTH = 32;
const SEPARATORS = new Set(["/", ".", "_", "-", ":", "?", "&", "=", ","]);

/** 折り返した後の行の並びを返却する（等幅の文字数で数える） */
function wrapLines(text) {
  const lines = [];
  let rest = text;
  while (rest.length > WRAP_MAX_LENGTH) {
    let cut = WRAP_MAX_LENGTH;
    for (let index = WRAP_MAX_LENGTH; index >= WRAP_START_LENGTH; index -= 1) {
      if (SEPARATORS.has(rest[index - 1])) {
        cut = index;
        break;
      }
    }
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  return [...lines, rest];
}

function wrapTableCode(root) {
  for (const code of root.querySelectorAll(".mdmark-content :is(td, th) code")) {
    const text = code.textContent ?? "";
    if (text.length <= WRAP_MAX_LENGTH) continue;
    code.classList.add("mock-code-wrap");
    code.replaceChildren(
      ...wrapLines(text).flatMap((line, index) => (index === 0 ? [line] : [document.createElement("br"), line])),
    );
  }
  fitColumns(root);
}

/** #889: 折り返した行内のコードを持つ列の幅を、折り返した後のコードの幅に合わせる。配布物の列の幅の見積もりは折り返す前の長さで幅を決めるため、列と表の幅を直接上書きする */
function fitColumns(root) {
  for (const table of root.querySelectorAll(".mdmark-content table")) {
    if (!table.querySelector("code.mock-code-wrap")) continue;
    const heads = [...table.querySelectorAll("thead th")];
    const widths = heads.map((head, column) => {
      const codes = [...table.querySelectorAll(`tbody tr > :nth-child(${column + 1}) code.mock-code-wrap`)];
      if (codes.length === 0) return head.getBoundingClientRect().width;
      const style = getComputedStyle(codes[0].parentElement);
      const padding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
      return Math.ceil(Math.max(...codes.map((code) => code.getBoundingClientRect().width)) + padding);
    });
    heads.forEach((head, column) => {
      if (table.querySelector(`tbody tr > :nth-child(${column + 1}) code.mock-code-wrap`)) {
        head.style.setProperty("width", `${widths[column]}px`, "important");
      }
    });
    table.style.setProperty("width", `${Math.ceil(widths.reduce((sum, width) => sum + width, 0))}px`, "important");
  }
}

document.body.classList.add(scene.scheme === "dark" ? "mdmark-theme-dark" : "mdmark-theme-light");
document.body.dataset.width = scene.width;
const root = document.querySelector("#doc");
const config = {
  features: { comments: true, "side-toc": scene.toc !== "none" },
  "side-toc": { mode: "hover" },
};
mount(root, { markdown: buildMarkdown(scene.data), docId: "inquiry-review", commentStore, config });
watchNarrow(root);
await waitFor(".mdmark-content table");
wrapTableCode(root);
if (scene.data !== "empty") {
  await waitFor(".mdmark-comment-margin");
  if (document.body.dataset.option === "below") attachMarkerRows(root);
}
