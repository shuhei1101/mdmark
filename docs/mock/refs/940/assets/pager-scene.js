// #940 の <mdmark-table> のページの操作のモック: 配布物が登録した <mdmark-table> に 1 ページ分の行を指定し、
// まだ部品に無い表の下のページの操作（件数と範囲・前へ・{今} / {全}・次へ）を表の下に重ねる。
// URL の ?data= でデータの量の場面（long・many・over・empty）を選ぶ

import "../../../../../dist/index.js";

/** 表の機能（#795 のモックと同じ） */
const FEATURES = { count: {}, columns: {}, reorder: {}, resize: {} };

const COLUMNS = [
  { key: "title", title: "タイトル", pinned: true },
  { key: "state", title: "状態", filter: { type: "select" } },
  { key: "owner", title: "担当" },
  { key: "updated", title: "更新日" },
];

/** 単一 UC『ページで区切る』の 5 行 */
const BASE_ROWS = [
  ["設計", "未着手", "佐藤", "2026-11-20"],
  ["実装", "進行中", "鈴木", "2026-11-22"],
  ["結合テスト", "完了", "佐藤", "2026-11-18"],
  ["ピン止め", "完了", "田中", "2026-11-15"],
  ["行を押す", "未着手", "鈴木", "2026-11-21"],
];

const STATES = ["未着手", "進行中", "完了"];
const OWNERS = ["佐藤", "鈴木", "田中"];
const LONG_TITLE =
  "フィードバック画面の一覧で、文字数が列の幅を超えると隣の列に重なる不具合を、表の部品を使用して列の最小の幅で折り返すように修正し、並べ替えとピン止めも使用できるようにする https://example.com/issues/1234567890/comments/abcdefghijklmnopqrstuvwxyz";

/** n 件目の行のデータ（大量の行は全てを作らず、表示するページの分だけ作る） */
const rowAt = (i, title = `タスク ${(i + 1).toLocaleString("ja-JP")}`) => ({
  key: `t-${i + 1}`,
  values: { title, state: STATES[i % 3], owner: OWNERS[i % 3], updated: `2026-11-${String((i % 28) + 1).padStart(2, "0")}` },
});

/** データの量の場面: 全件数・1 ページの行数・n 件目の行 */
const DATA = {
  normal: { total: 5, size: 2, row: (i) => ({ key: `t-${i + 1}`, values: Object.fromEntries(COLUMNS.map((c, j) => [c.key, BASE_ROWS[i][j]])) }) },
  long: { total: 5, size: 2, row: (i) => rowAt(i, `${LONG_TITLE}（${i + 1}）`) },
  many: { total: 500, size: 50, row: (i) => rowAt(i) },
  over: { total: 123456, size: 50, row: (i) => rowAt(i) },
  empty: { total: 0, size: 10, row: (i) => rowAt(i) },
};

const params = new URLSearchParams(location.search);
const dataName = DATA[params.get("data")] ? params.get("data") : "normal";

// モック専用の操作列: データの量の場面の切り替え（明暗の指定は残す）
for (const link of document.querySelectorAll("[data-scene-data]")) {
  const next = new URLSearchParams(location.search);
  if (link.dataset.sceneData === "normal") next.delete("data");
  else next.set("data", link.dataset.sceneData);
  link.href = `${location.pathname}${next.size ? `?${next}` : ""}#pager`;
  if (link.dataset.sceneData === dataName) link.setAttribute("aria-current", "page");
}

const format = (n) => n.toLocaleString("ja-JP");

const ICON_PREV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

/** 前へ・次へのボタン（押せないときも aria-disabled でフォーカスできるまま残す） */
function pagerButton(label, icon, after) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "pager-940-button";
  const text = `<span class="pager-940-label">${label}</span><span class="pager-940-tip" aria-hidden="true">${label}</span>`;
  button.innerHTML = after ? `${text}${icon}` : `${icon}${text}`;
  return button;
}

/**
 * 表と表の下のページの操作を描く。
 * page: 最初に出すページ、layout: "a"（1 行に並べる）か "b"（中央に 2 行）、
 * focus: "next" でフォーカスを次へに残した状態、"prev-hover" で前へにポインターを乗せた状態、tip: "prev" で前へのツールチップを出した状態
 */
async function drawPaged(slot, { data = DATA[dataName], page = 1, layout = "a", focus, tip } = {}) {
  const element = document.createElement("mdmark-table");
  element.style.display = "block";
  slot.append(element);
  element.columns = COLUMNS;
  element.features = FEATURES;

  // 表ごとに 1 つ出すため、ランドマーク（nav）にせず、名前を持つグループにする
  const pager = document.createElement("div");
  pager.className = `pager-940 is-${layout}`;
  pager.setAttribute("role", "group");
  pager.setAttribute("aria-label", "表のページ");
  const inner = document.createElement("div");
  inner.className = "pager-940-inner";
  const range = document.createElement("p");
  range.className = "pager-940-range";
  range.setAttribute("aria-live", "polite");
  const nav = document.createElement("div");
  nav.className = "pager-940-nav";
  const prev = pagerButton("前へ", ICON_PREV, false);
  const next = pagerButton("次へ", ICON_NEXT, true);
  const current = document.createElement("span");
  current.className = "pager-940-page";
  nav.append(prev, current, next);
  inner.append(...(layout === "b" ? [nav, range] : [range, nav]));
  pager.append(inner);
  slot.append(pager);

  const pages = Math.max(1, Math.ceil(data.total / data.size));
  const show = (n) => {
    page = Math.min(Math.max(1, n), pages);
    const first = (page - 1) * data.size;
    const last = Math.min(first + data.size, data.total);
    element.rows = Array.from({ length: last - first }, (_, i) => data.row(first + i));
    range.textContent = data.total === 0 ? "0 件" : `${format(data.total)} 件中 ${format(first + 1)}〜${format(last)} 件`;
    // 見える文字は {今} / {全}、読み上げは「{全} ページ中 {今} ページ目」
    current.innerHTML = `<span aria-hidden="true">${format(page)} / ${format(pages)}</span><span class="pager-940-sr">${format(pages)} ページ中 ${format(page)} ページ目</span>`;
    prev.setAttribute("aria-disabled", String(page === 1));
    next.setAttribute("aria-disabled", String(page === pages));
  };
  prev.addEventListener("click", () => prev.getAttribute("aria-disabled") !== "true" && show(page - 1));
  next.addEventListener("click", () => next.getAttribute("aria-disabled") !== "true" && show(page + 1));
  show(page);
  if (focus === "next") next.classList.add("mock-focus");
  if (focus === "prev-hover") prev.classList.add("mock-hover");
  if (tip === "prev") prev.classList.add("mock-tip");
}

const lastPage = (data) => Math.max(1, Math.ceil(data.total / data.size));

const scenes = {
  "a-first": (slot) => drawPaged(slot),
  "a-middle": (slot) => drawPaged(slot, { page: 2, focus: "prev-hover" }),
  "a-last": (slot) => drawPaged(slot, { page: lastPage(DATA[dataName]), focus: "next" }),
  "a-empty": (slot) => drawPaged(slot, { data: DATA.empty }),
  "a-narrow": (slot) => drawPaged(slot, { page: 2 }),
  "a-narrow-tip": (slot) => drawPaged(slot, { page: 2, tip: "prev" }),
  "b-middle": (slot) => drawPaged(slot, { page: 2, layout: "b" }),
  "b-narrow": (slot) => drawPaged(slot, { page: 2, layout: "b" }),
};

for (const slot of document.querySelectorAll("[data-scene-940]")) scenes[slot.getAttribute("data-scene-940")](slot);
