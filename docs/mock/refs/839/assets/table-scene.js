// #839 の <mdmark-table> のモック: 配布物が登録した <mdmark-table> を描き、
// まだ部品に無い状態（行ごとの指定・行へのフォーカス・行のキーの入力・配列の値の列・入力欄の列）を重ねる

import "../../../../../dist/index.js";

/** 表の機能（#795 のモックと同じ） */
const FEATURES = { count: {}, columns: {}, reorder: {}, resize: {} };

const COLUMNS = [
  { key: "title", title: "タイトル", pinned: true },
  { key: "state", title: "状態", filter: { type: "select" } },
  { key: "owner", title: "担当", editable: true },
  { key: "updated", title: "更新日" },
];

const ROWS = [
  { key: "t-1", values: { title: "設計", state: "未着手", owner: "佐藤", updated: "2026-11-20" } },
  { key: "t-2", values: { title: "実装", state: "進行中", owner: "鈴木", updated: "2026-11-22" } },
  { key: "t-3", values: { title: "取り下げた案", state: "完了", owner: "佐藤", updated: "2026-11-18" } },
  { key: "t-4", values: { title: "ピン止め", state: "完了", owner: "田中", updated: "2026-11-15" } },
  { key: "t-5", values: { title: "行を押す", state: "未着手", owner: "鈴木", updated: "2026-11-21" } },
];

/** 配列の値の列（今の部品は配列を受けないため、モックでは文字にして指定し、チップを重ねる） */
const TAGS = { "t-1": ["設計", "表"], "t-2": ["表"], "t-3": ["設計"], "t-4": [], "t-5": ["設計", "表", "図"] };

/** 行のデータの行（絞り込みで全ての行が隠れたときの空の行を除く） */
const DATA_ROWS = "tbody tr:not(.mdmark-table-empty)";

/** 表を描き、描き終えるまで待つ */
async function drawTable(slot, { columns = COLUMNS, rows = ROWS, features = FEATURES } = {}) {
  const element = document.createElement("mdmark-table");
  element.style.display = "block";
  slot.append(element);
  element.columns = columns;
  element.rows = rows;
  element.features = features;
  for (let i = 0; i < 50 && !element.querySelector(DATA_ROWS); i++) await new Promise((r) => setTimeout(r, 50));
  return element;
}

/** 行のキーで行の要素を検索する */
const rowOf = (element, key) => [...element.querySelectorAll(DATA_ROWS)].find((row) => row.textContent.includes(ROWS.find((r) => r.key === key).values.title));

/** 行の追加の入力行（誤りの文言は error を指定したときだけ出す） */
function addRow({ key, error }) {
  const form = document.createElement("div");
  form.className = "add-row-839";
  form.setAttribute("role", "group");
  form.setAttribute("aria-label", "行を追加する");
  const errorId = `add-row-error-${Math.random().toString(36).slice(2)}`;
  form.innerHTML = `
    <div class="add-row-field"><label>行のキー<input type="text" value="${key}" ${error ? `aria-invalid="true" aria-describedby="${errorId}"` : ""}></label>
      ${error ? `<span class="add-row-error" id="${errorId}">${error}</span>` : ""}</div>
    <label>タイトル<input type="text" value="列の幅を見積もる"></label>
    <label>状態<input type="text" value="未着手"></label>
    <label>担当<input type="text" value="田中"></label>
    <div class="add-row-actions">
      <button type="button" class="cl-button">キャンセル</button>
      <button type="button" class="cl-button primary">追加</button>
    </div>`;
  return form;
}

const scenes = {
  // 行ごとの指定: 2 行目は編集できない行、3 行目に行の class、4 行目の担当のセルにセルの class
  "row-options": async (slot) => {
    const element = await drawTable(slot);
    const locked = rowOf(element, "t-2");
    locked.classList.add("mock-row-locked");
    // 編集できない行のセルには、編集できるセルの目印（点線の下線）を出さない
    for (const cell of locked.querySelectorAll("td.mdmark-cell-editable")) cell.classList.remove("mdmark-cell-editable");
    rowOf(element, "t-3").classList.add("is-withdrawn");
    rowOf(element, "t-4").children[2].classList.add("is-dirty");
  },
  // 行へのフォーカス: 画面の別の場所の「5 行目へ」で、5 行目が画面に入りフォーカスを持つ
  "row-focus": async (slot) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cl-button";
    button.textContent = "レビュー中のパネル: 行を押す（t-5）";
    slot.append(button);
    const element = await drawTable(slot);
    rowOf(element, "t-5").classList.add("mock-row-focus");
  },
  // 行のキーの入力: 入力中・検査の誤り・アプリが保留したとき
  "add-input": async (slot) => {
    await drawTable(slot, { features: { ...FEATURES, add: {} } });
    slot.append(addRow({ key: "t-6" }));
  },
  "add-error": async (slot) => {
    await drawTable(slot, { features: { ...FEATURES, add: {} } });
    slot.append(addRow({ key: "t-3", error: "行のキー t-3 は既にあるため追加できませんでした。別のキーを入力してください。" }));
  },
  // 配列の値の列: チップで並べ、絞り込みのドロワーに「どれかを含む・全てを含む」の切り替えを出す
  "array-filter": async (slot) => {
    const columns = [...COLUMNS, { key: "tags", title: "タグ", filter: { type: "select" } }];
    const rows = ROWS.map((r) => ({ key: r.key, values: { ...r.values, tags: TAGS[r.key].join(" ") } }));
    const mode = document.createElement("div");
    mode.className = "filter-mode-839";
    mode.setAttribute("role", "group");
    mode.setAttribute("aria-label", "タグの絞り込みの方法");
    mode.innerHTML = '<button type="button" aria-pressed="true">どれかを含む</button><button type="button" aria-pressed="false">全てを含む</button>';
    slot.append(mode);
    const element = await drawTable(slot, { columns, rows });
    for (const row of element.querySelectorAll(DATA_ROWS)) {
      const cell = row.children[4];
      const key = ROWS.find((r) => row.textContent.includes(r.values.title)).key;
      cell.innerHTML = `<span class="chips-839">${TAGS[key].map((t) => `<span class="chip-839">${t}</span>`).join("")}</span>`;
    }
  },
  // 入力欄を返却する列: 列の幅を指定しない列で、部品が入力欄・選択欄の収まる幅を見積もった後の見え方（今の部品は見積もらないため、モックでは見積もった幅を列の幅に指定して描く）
  "input-cells": async (slot) => {
    const input = (value, label) => () => {
      const box = document.createElement("input");
      box.type = "text";
      box.value = value;
      box.setAttribute("aria-label", label);
      box.style.cssText = "box-sizing:border-box;width:100%;min-height:32px;font-size:16px";
      return box;
    };
    const select = () => {
      const box = document.createElement("select");
      box.setAttribute("aria-label", "品詞");
      box.innerHTML = "<option>名詞</option><option>動詞</option><option>固有名詞（人名）</option>";
      box.style.cssText = "box-sizing:border-box;width:100%;min-height:32px;font-size:16px";
      return box;
    };
    const columns = [
      { key: "word", title: "見出し", pinned: true, width: { min: 9, max: 14 }, render: input("表示", "見出し") },
      { key: "reading", title: "読み", width: { min: 9, max: 14 }, render: input("ひょうじ", "読み") },
      { key: "pos", title: "品詞", width: { min: 10, max: 12 }, render: select },
      { key: "priority", title: "優先度", width: { min: 5, max: 6 }, render: input("5", "優先度") },
      {
        key: "op",
        title: "削除",
        render: () => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "cl-icon";
          b.textContent = "削除";
          return b;
        },
      },
    ];
    const rows = [1, 2, 3, 4, 5].map((i) => ({ key: `w-${i}`, values: { word: "", reading: "", pos: "", priority: "", op: null } }));
    await drawTable(slot, { columns, rows, features: { pin: {}, resize: {}, columns: {}, reorder: {} } });
  },
};

for (const slot of document.querySelectorAll("[data-scene-839]")) scenes[slot.getAttribute("data-scene-839")](slot);
