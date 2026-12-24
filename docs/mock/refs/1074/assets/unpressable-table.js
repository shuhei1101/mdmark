// #1074 のモック: 配布物の <mdmark-table> で実物の表を描き、行を押せない表の表示とセルのキー操作を重ねる
import "../../../../../dist/index.js";
import { addSection, scene } from "./scene.js";

const LONG_TEXT = "月末の締め処理と請求の確定を同じ日に終えるための、受注から入金の消し込みまでの手順の見直し";
const LONG_WORD = "customer-onboarding-and-billing-confirmation-2026-12";
const isLong = ["long", "over"].includes(scene.data);
const rowCount = { empty: 0, many: 60, over: 200 }[scene.data] ?? 5;
const TITLES = ["受発注システムの更新", "請求書の自動発行", "在庫の棚卸しの集計", "会員サイトの改修", "問い合わせの一次回答"];

const rows = Array.from({ length: rowCount }, (_, row) => ({
  key: `r${row}`,
  ...(row === 2 ? { editable: false } : {}),
  values: {
    title: isLong ? LONG_TEXT : TITLES[row % TITLES.length],
    state: ["進行中", "完了", "未着手"][row % 3],
    owner: isLong ? LONG_WORD : ["佐藤", "鈴木", "高橋"][row % 3],
    updated: `2026-12-${String((row % 28) + 1).padStart(2, "0")}`,
  },
}));
const columnsOf = (editable) => [
  { key: "title", title: "タイトル" },
  { key: "state", title: "状態", filter: { type: "select" }, editable },
  { key: "owner", title: "担当", editable },
  { key: "updated", title: "更新日" },
];

const draw = ({ id, title, editable }) => {
  const table = document.createElement("mdmark-table");
  table.columns = columnsOf(editable);
  table.rows = rows;
  table.features = { count: {}, columns: {} };
  addSection({ id, title }).append(table);
  return table;
};

/** 表示している編集できるセル */
const editableCells = (table) =>
  [...table.querySelectorAll("tbody .mdmark-cell-editable")].filter((cell) => cell.offsetParent !== null);

/** `tabindex="0"` のセルを 1 つにする */
const setCurrent = ({ table, cell }) => {
  for (const other of table.querySelectorAll("tbody .mdmark-cell-editable")) other.tabIndex = other === cell ? 0 : -1;
};

/** セルへフォーカスを移し、留めた見出し行に隠れない位置まで表示する */
const focusCell = (cell) => {
  cell.focus({ preventScroll: true });
  cell.scrollIntoView({ block: "nearest", inline: "nearest" });
};

/** 行の押せる見た目とフォーカスを削除し、隠れていれば `tabindex="0"` を表示しているセルへ移す */
const strip = (table) => {
  for (const row of table.querySelectorAll("tbody tr.mdmark-row-pressable")) {
    row.classList.remove("mdmark-row-pressable");
    row.removeAttribute("tabindex");
  }
  const cells = editableCells(table);
  if (cells.length > 0 && !cells.some((cell) => cell.tabIndex === 0)) setCurrent({ table, cell: cells[0] });
};

/** 配布物の編集を使用する: 編集を始める間のみ行を押せる状態にする */
const startEdit = ({ table, cell }) => {
  const row = cell.closest("tr");
  setCurrent({ table, cell });
  row.classList.add("mdmark-row-pressable");
  cell.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  strip(table);
  cell.querySelector("input")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === "Escape") queueMicrotask(() => { strip(table); focusCell(cell); });
  }, { capture: true });
};

const MOVES = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
/** 矢印の向きにある、最も近い編集できるセル */
const neighborOf = ({ table, cell, move: [rowStep, columnStep] }) => {
  const cells = editableCells(table);
  if (columnStep !== 0) {
    const line = cells.filter((other) => other.parentElement === cell.parentElement);
    return line[line.indexOf(cell) + columnStep];
  }
  const line = cells.filter((other) => other.cellIndex === cell.cellIndex);
  return line[line.indexOf(cell) + rowStep];
};

/** 留めた見出し行の高さを、セルのスクロールの余白へ入れる */
const watchHeadHeight = (table) => {
  const observer = new ResizeObserver(([entry]) => table.style.setProperty("--mock-head-height", `${entry.target.offsetHeight}px`));
  const attach = () => {
    const head = table.querySelector("thead");
    if (head) observer.observe(head);
  };
  new MutationObserver(attach).observe(table, { childList: true, subtree: true });
  attach();
};

const makeUnpressable = (table) => {
  watchHeadHeight(table);
  new MutationObserver(() => strip(table)).observe(table, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
  strip(table);
  table.addEventListener("click", (event) => {
    const cell = event.target.closest("tbody .mdmark-cell-editable");
    if (event.isTrusted && cell && !cell.classList.contains("mdmark-cell-editing")) startEdit({ table, cell });
  });
  table.addEventListener("keydown", (event) => {
    const cell = event.target;
    if (!cell.matches("tbody .mdmark-cell-editable")) return;
    if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      startEdit({ table, cell });
    } else if (MOVES[event.key]) {
      event.preventDefault();
      const next = neighborOf({ table, cell, move: MOVES[event.key] });
      if (next) { setCurrent({ table, cell: next }); focusCell(next); }
    }
  });
};

makeUnpressable(draw({ id: "editable", title: "編集できる列を持つ表", editable: true }));
makeUnpressable(draw({ id: "readonly", title: "編集できる列を持たない表", editable: false }));
draw({ id: "pressable", title: "行を押せる表（今の動作）", editable: true });
await document.fonts.ready;
document.body.dataset.ready = "";
