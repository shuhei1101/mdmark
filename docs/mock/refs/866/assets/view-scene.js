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

/** 長い場面: 長い列の名前（切れ目の無い文字を含む）と、長い 0 件の文言 */
const LONG_NAME = "レビュー待ち（reviewer の合格の後にユーザーの確認を待つ）REVIEW_WAITING_FOR_USER_CONFIRMATION";
const LONG_EMPTY = "この列の項目は、絞り込みの条件「担当が自分」と「状態がレビュー待ち」で外しています。条件を外すと表示します。https://mindstella.shuhdev.com/w/mdmark/board?status=REVIEW_WAITING";
const LONG_ITEMS = [...ITEMS, { key: "T6", values: { タイトル: "見直し", 状態: "差し戻し（DECISION-20261128-0000000001）", 担当: "田中" } }];
const LONG_ORDER = ["未着手", LONG_NAME, "差し戻し（DECISION-20261128-0000000001）", "完了"];

/** 多い場面: 列の並び 20 件（項目のある列は 3 件だけで、残りは 0 件の列） */
const MANY_ORDER = ["未着手", ...Array.from({ length: 17 }, (_, i) => `工程 ${i + 1}`), "完了", "保留"];

/** 場面ごとの項目・列の並び・0 件の文言 */
const SCENES = {
  long: { items: LONG_ITEMS, order: LONG_ORDER, empty: { [LONG_NAME]: LONG_EMPTY } },
  many: { items: ITEMS, order: MANY_ORDER, empty: Object.fromEntries(MANY_ORDER.map((name) => [name, "この工程の項目はありません。"])) },
};

/** 要素がボードを描き終えるまで待つ */
async function rendered(element) {
  // 配布物は要素を遅れて登録するので、登録を待ってから描き終えるまで待つ
  await customElements.whenDefined("mdmark-view");
  for (let i = 0; i < 200 && !element.querySelector(".mdmark-view-column"); i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** 列を指定した並びにし、項目の無い値の列を 0 件の文言つきで加える */
function applyOrder(element, order = ORDER, emptyText = EMPTY_TEXT) {
  const board = element.querySelector(".mdmark-view-board");
  const columns = [...board.querySelectorAll(".mdmark-view-column")];
  const byName = new Map(columns.map((c) => [c.querySelector(".mdmark-view-column-name").textContent, c]));
  const template = columns[0];
  const ordered = order.map((name) => {
    const existing = byName.get(name);
    if (existing) return existing;
    const column = template.cloneNode(true);
    column.querySelector(".mdmark-view-column-name").textContent = name;
    column.querySelector(".mdmark-view-column-count").textContent = "0";
    const cards = column.querySelector(".mdmark-view-cards");
    cards.setAttribute("aria-label", name);
    cards.innerHTML = "";
    cards.insertAdjacentHTML("afterend", `<p class="mdmark-view-column-empty-866">${emptyText[name] ?? ""}</p>`);
    return column;
  });
  const rest = columns.filter((c) => !order.includes(c.querySelector(".mdmark-view-column-name").textContent));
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
  const data = SCENES[slot.getAttribute("data-data-866")];
  element.items = data?.items ?? ITEMS;
  element.group = "状態";
  await rendered(element);
  if (scene === "plain") return;
  applyOrder(element, data?.order, data?.empty);
  hideControls(element);
  if (scene === "stacked") element.querySelector(".mdmark-view-board").classList.add("is-stacked-866");
  if (scene === "drag") enableDrag(element);
}

for (const slot of document.querySelectorAll("[data-scene-866]")) draw(slot);
