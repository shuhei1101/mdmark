// #1065 のモック: 配布物で実物の表を描き、はみ出す表の表のメニューのボタンの場所のみを案ごとに変える
import { mount } from "../../../../../dist/index.js";
import { addSection, config, scene } from "./scene.js";

const HEAD = ["案件名", "担当", "金額", "期限", "区分", "顧客", "地域", "工程", "優先度", "登録日", "状態", "備考"];
const NAMES = ["受発注システムの更新", "請求書の自動発行", "在庫の棚卸しの集計", "会員サイトの改修", "問い合わせの一次回答"];
const LONG_TEXT = "月末の締め処理と請求の確定を同じ日に終えるための、受注から入金の消し込みまでの手順の見直し";
const LONG_WORD = "https://example.com/projects/2026/customer-onboarding-and-billing-confirmation";

const valueOf = ({ column, row }) => {
  if (scene.data === "long" && column === 0) return LONG_TEXT;
  if (scene.data === "over" && column === 0) return `${LONG_TEXT}。${LONG_TEXT}`;
  if (scene.data === "over" && column === 11) return LONG_WORD;
  return [
    NAMES[row % NAMES.length],
    ["佐藤", "鈴木", "高橋"][row % 3],
    scene.data === "long" || scene.data === "over" ? "-1,234,567,890" : String(120000 * (row + 1)),
    `2026-12-${String((row % 28) + 1).padStart(2, "0")}`,
    ["新規", "継続"][row % 2],
    ["北海商事", "東都運輸", "西日本食品"][row % 3],
    ["札幌", "東京", "大阪"][row % 3],
    ["見積もり", "設計", "検収"][row % 3],
    ["高", "中", "低"][row % 3],
    "2026-11-01",
    ["進行中", "完了", "確認待ち"][row % 3],
    "定例で確認する",
  ][column];
};
const COUNTS = { empty: 0, many: 60, over: 200 };
const rowCount = COUNTS[scene.data] ?? 5;
const headOf = (index) => (["long", "over"].includes(scene.data) && index === 6 ? "納品先の地域と担当の営業所の名前" : HEAD[index]);

const markdownTable = ({ columns, marker, rows = rowCount }) => {
  const line = (cells) => `| ${cells.join(" | ")} |`;
  const body = Array.from({ length: rows }, (_, row) => line(columns.map((column) => valueOf({ column, row }))));
  return [`<!-- table: ${JSON.stringify(marker)} -->`, "", line(columns.map(headOf)), line(columns.map(() => "---")), ...body, "", "<!-- /table -->"].join("\n");
};

const ALL = HEAD.map((_, index) => index);
const FEATURES = { count: {}, columns: {}, copy: {} };
const FILTERS = { 区分: { filter: {} }, 状態: { filter: {} } };
const drawMarkdown = ({ id, title, markdown }) => mount({ el: addSection({ id, title }), markdown, config });

drawMarkdown({ id: "wide", title: "横にはみ出す表", markdown: markdownTable({ columns: ALL, marker: { kind: "data", features: FEATURES, columns: FILTERS } }) });
drawMarkdown({ id: "pinned", title: "先頭の列を留めて、列を隠した表", markdown: markdownTable({ columns: ALL, marker: { kind: "data", features: FEATURES, columns: { ...FILTERS, 案件名: { pinned: true }, 備考: { hidden: true } } } }) });
drawMarkdown({ id: "fit", title: "収まる表", markdown: markdownTable({ columns: [1, 4], marker: { kind: "data", features: FEATURES, columns: { 区分: { filter: {} } } }, rows: Math.min(rowCount, 3) }) });

const element = document.createElement("mdmark-table");
element.columns = ALL.map((column) => ({ key: `c${column}`, title: headOf(column), ...([4, 10].includes(column) ? { filter: {} } : {}) }));
element.rows = Array.from({ length: rowCount }, (_, row) => ({ key: `r${row}`, values: Object.fromEntries(ALL.map((column) => [`c${column}`, valueOf({ column, row })])) }));
element.features = { sort: {}, pin: {}, filter: {}, resize: {}, count: {}, columns: {} };
addSection({ id: "element", title: "mdmark-table で描いた表" }).append(element);

/* ---------- 案 A・B: はみ出す表のみ、ボタンの場所を取る ---------- */

/** 場所を取る前の幅（囲む要素の幅）で、表がはみ出すかどうかを判定する */
const reserve = (wrapper) => {
  const table = wrapper.querySelector(":scope > .mdmark-table-scroll > table");
  if (!table?.tHead) return;
  wrapper.classList.toggle("mock-menu-reserved", table.offsetWidth > wrapper.clientWidth);
  // 見出し行を留めている間も、th のみが下がり thead の位置は変わらない
  const head = table.tHead.getBoundingClientRect();
  wrapper.style.setProperty("--mock-head-height", `${head.height}px`);
  wrapper.style.setProperty("--mock-head-top", `${head.top - wrapper.getBoundingClientRect().top}px`);
};
const observed = new WeakSet();
const attach = () => {
  for (const wrapper of document.querySelectorAll(".mdmark-table:has(button.mdmark-table-menu)")) {
    const table = wrapper.querySelector(":scope > .mdmark-table-scroll > table");
    if (!table || observed.has(table)) continue;
    observed.add(table);
    const observer = new ResizeObserver(() => reserve(wrapper));
    observer.observe(wrapper);
    observer.observe(table);
  }
};
if (scene.plan !== "now") {
  new MutationObserver(attach).observe(document.getElementById("catalog"), { childList: true, subtree: true });
  attach();
}
await document.fonts.ready;
document.body.dataset.ready = "";
