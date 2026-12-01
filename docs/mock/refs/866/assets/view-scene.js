// #866 のモックの動き: 配布物の <mdmark-view> でボードを描き、まだ部品に無い列の並び・0 件の列・切り替えを出さない指定・縦の並び・背景のドラッグをモックだけの要素で重ねる
import "../../../../../dist/index.js";

/** アプリの項目（状態が「進行中」の項目は 0 件で、「保留」は列の並びに無い値） */
const ITEMS = [
  { key: "T1", values: { タイトル: "公開", 状態: "完了", 担当: "佐藤" } },
  { key: "T2", values: { タイトル: "設計", 状態: "未着手", 担当: "佐藤" } },
  { key: "T3", values: { タイトル: "確認", 状態: "未着手", 担当: "田中" } },
  { key: "T4", values: { タイトル: "整理", 状態: "保留", 担当: "鈴木" } },
  { key: "T5", values: { タイトル: "移行", 状態: "完了", 担当: "鈴木" } },
];

/** アプリが指定する列の並びと、列ごとの 0 件のときの文言 */
const ORDER = ["未着手", "進行中", "完了"];
const EMPTY_TEXT = { 進行中: "状態の条件で外しています。" };

/** 要素がボードを描き終えるまで待つ */
async function rendered(element) {
  // 配布物は要素を遅れて登録するので、登録を待ってから描き終えるまで待つ
  await customElements.whenDefined("mdmark-view");
  for (let i = 0; i < 200 && !element.querySelector(".mdmark-view-column"); i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** 列を指定した並びにし、項目の無い値の列を 0 件の文言つきで加える */
function applyOrder(element) {
  const board = element.querySelector(".mdmark-view-board");
  const columns = [...board.querySelectorAll(".mdmark-view-column")];
  const byName = new Map(columns.map((c) => [c.querySelector(".mdmark-view-column-name").textContent, c]));
  const template = columns[0];
  const ordered = ORDER.map((name) => {
    const existing = byName.get(name);
    if (existing) return existing;
    const column = template.cloneNode(true);
    column.querySelector(".mdmark-view-column-name").textContent = name;
    column.querySelector(".mdmark-view-column-count").textContent = "0";
    const cards = column.querySelector(".mdmark-view-cards");
    cards.setAttribute("aria-label", name);
    cards.innerHTML = "";
    cards.insertAdjacentHTML("afterend", `<p class="mdmark-view-column-empty-866">${EMPTY_TEXT[name] ?? ""}</p>`);
    return column;
  });
  const rest = columns.filter((c) => !ORDER.includes(c.querySelector(".mdmark-view-column-name").textContent));
  board.replaceChildren(...ordered, ...rest);
}

/** 切り替えと絞り込みのボタンを出さない */
function hideControls(element) {
  for (const control of element.querySelectorAll(".mdmark-view-switch, .mdmark-table-filter-button, [data-filter]")) control.remove();
}

/** 背景のドラッグで横にスクロールする（カード・ボタンの上では始めない） */
function enableDrag(element) {
  const board = element.querySelector(".mdmark-view-board");
  board.classList.add("is-draggable-866");
  let start;
  board.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".mdmark-view-card, button")) return;
    start = { x: event.clientX, left: board.scrollLeft };
    board.classList.add("is-dragging-866");
    board.setPointerCapture(event.pointerId);
  });
  board.addEventListener("pointermove", (event) => {
    if (start) board.scrollLeft = start.left - (event.clientX - start.x);
  });
  const end = () => {
    start = undefined;
    board.classList.remove("is-dragging-866");
  };
  board.addEventListener("pointerup", end);
  board.addEventListener("pointercancel", end);
}

/** 場面ごとのボードを描く */
async function draw(slot) {
  const scene = slot.getAttribute("data-scene-866");
  const element = document.createElement("mdmark-view");
  slot.append(element);
  element.columns = ["タイトル", "状態", "担当"];
  element.items = ITEMS;
  element.group = "状態";
  await rendered(element);
  if (scene === "plain") return;
  applyOrder(element);
  hideControls(element);
  if (scene === "stacked") element.querySelector(".mdmark-view-board").classList.add("is-stacked-866");
  if (scene === "drag") enableDrag(element);
}

for (const slot of document.querySelectorAll("[data-scene-866]")) draw(slot);
