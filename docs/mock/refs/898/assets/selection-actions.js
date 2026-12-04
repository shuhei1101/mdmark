// #888 選んだ箇所のボタンの並びのモック: 配布物の <mdmark-comments> のコメントのボタンの直後に、selectionActions のアイコンだけのボタンを並べる。
// 要素の data-mock-actions の JSON を selectionActions の指定として扱い、誤りは要素の場所に通知を出して正しい指定のボタンだけを並べる。
// カタログの [data-static-actions] には、画面に留めない見本のバーを描く。URL の ?scheme=dark でダークにする

import "../../../../../dist/index.js";

/** アイコンの名前ごとの lucide の SVG の中身 */
const ICONS = {
  "message-square-plus": '<path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/><path d="M12 8v6"/><path d="M9 11h6"/>',
  "message-circle-question": '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  languages: '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  "share-2": '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98"/><path d="m15.41 6.51-6.82 3.98"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  "list-todo": '<rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
};

/** アイコンの SVG を返却する */
const svg = (name) =>
  `<svg class="mdmark-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;

/** 見本の指定の組 */
export const ACTION_SETS = {
  one: [{ id: "ask", label: "AI に質問", icon: "message-circle-question" }],
  three: [
    { id: "ask", label: "AI に質問", icon: "message-circle-question" },
    { id: "translate", label: "翻訳", icon: "languages" },
    { id: "bookmark", label: "ブックマークに追加", icon: "bookmark" },
  ],
  long: [
    { id: "ask", label: "選んだ箇所を AI に質問して、回答を下書きの欄に入れる（文書の前後の段落と、この文書に付いたコメントの全てを一緒に送信する）", icon: "message-circle-question" },
  ],
  many: Object.keys(ICONS)
    .filter((name) => name !== "message-square-plus")
    .map((icon, index) => ({ id: `action-${index + 1}`, label: `操作 ${index + 1}`, icon })),
};
ACTION_SETS.over = [...ACTION_SETS.many, ...ACTION_SETS.many.map((action) => ({ ...action, id: `${action.id}-b`, label: `${action.label}（2）` }))];

/** 指定を確認し、誤りの最初の 1 つと、正しい指定だけを返却する */
export function checkActions(value) {
  if (value === undefined) return { actions: [] };
  if (!Array.isArray(value)) {
    return { issue: { name: "selectionActions", reason: "は id・label・icon を持つボタンの配列で指定してください。" }, actions: [] };
  }
  let issue;
  const ids = new Set();
  const actions = value.filter((action, index) => {
    const reason = !action || typeof action !== "object"
      ? ["", "は id・label・icon を持つボタンで指定してください。"]
      : typeof action.id !== "string" || action.id === ""
        ? [".id", "は空でない文字列で指定してください。"]
        : ids.has(action.id)
          ? [".id", "がほかのボタンと重なっています。ボタンごとに異なる id にしてください。"]
          : typeof action.label !== "string" || action.label === ""
            ? [".label", "は空でない文字列で指定してください。"]
            : typeof action.icon !== "string" || action.icon === ""
              ? [".icon", "は lucide のアイコンの名前で指定してください。"]
              : undefined;
    if (reason) {
      issue ??= { name: `selectionActions[${index}]${reason[0]}`, reason: reason[1] };
      return false;
    }
    ids.add(action.id);
    return true;
  });
  return { issue, actions };
}

/** 誤りの通知の HTML（配布物の通知ブロックと同じ見た目） */
export const noticeHtml = ({ name, reason }) =>
  `<div class="mdmark-notice" role="status"><strong class="mdmark-notice-title">選んだ箇所のボタンを表示できません</strong><p><code>${name}</code>${reason}</p></div>`;

/** ボタンの並びの HTML */
export const actionsHtml = (actions, extraClass = "") =>
  actions
    .map(({ id, label, icon }) => `<button class="mock-selection-action ${extraClass}" type="button" data-action-id="${id}" aria-label="${label}" title="${label}">${svg(icon)}</button>`)
    .join("");

/** コメントのボタンの HTML（配布物のボタンと同じ見た目の見本） */
export const commentButtonHtml = (extraClass = "") =>
  `<button class="mdmark-comment-add ${extraClass}" type="button">${svg("message-square-plus")}コメント</button>`;

/** 選びの中の文字と前後の文字 */
function quoteOf(range) {
  const text = range.startContainer.textContent ?? "";
  const quote = range.toString();
  return {
    quote,
    prefix: text.slice(Math.max(0, range.startOffset - 8), range.startOffset),
    suffix: text.slice(range.endOffset, range.endOffset + 8),
  };
}

/** 要素に選んだ箇所のボタンの並びを付ける。コメントのボタンが出るたびに、その右に並びを留める */
export function attachSelectionActions(element, value, onAction) {
  const { issue, actions } = checkActions(value);
  if (issue) element.insertAdjacentHTML("afterbegin", noticeHtml(issue));
  if (actions.length === 0) return;
  const bar = document.createElement("div");
  bar.className = "mock-selection-actions";
  bar.dataset.live = "";
  bar.hidden = true;
  bar.innerHTML = actionsHtml(actions);
  let owned;
  /** コメントのボタンの位置と表示に、並びを合わせる */
  const sync = () => {
    const selection = getSelection();
    const button = [...element.querySelectorAll(".mdmark-comment-add")].find((candidate) => !candidate.hidden);
    const inside = selection && selection.rangeCount > 0 && element.contains(selection.anchorNode);
    if (!button || !inside) {
      if (!bar.contains(document.activeElement) && !bar.hidden) bar.hidden = true;
      return;
    }
    owned = button;
    if (button.nextElementSibling !== bar) button.after(bar);
    if (bar.hidden) bar.hidden = false;
    const rect = button.getBoundingClientRect();
    const room = innerWidth - 16;
    const set = (target, name, value) => {
      if (target.style[name] !== value) target.style[name] = value;
    };
    set(bar, "maxInlineSize", `${room}px`);
    if (rect.width + 4 + bar.scrollWidth <= room) {
      // 1 行に収まるとき: コメントのボタンの右に並べ、画面の右端を超えるなら 2 つをまとめて左へずらす
      const left = Math.max(8, Math.min(rect.left, innerWidth - 8 - rect.width - 4 - bar.offsetWidth));
      set(button, "left", `${left}px`);
      set(bar, "left", `${left + rect.width + 4}px`);
      set(bar, "top", `${rect.top}px`);
    } else {
      // 収まらないとき: コメントのボタンの下に、画面の左端から折り返して並べる
      set(bar, "left", "8px");
      set(bar, "top", `${rect.bottom + 4}px`);
    }
  };
  new MutationObserver(sync).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden", "style"], childList: true });
  document.addEventListener("selectionchange", () => requestAnimationFrame(sync));
  bar.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action-id]");
    const selection = getSelection();
    if (!target || !selection || selection.rangeCount === 0) return;
    const detail = { id: target.dataset.actionId, ...quoteOf(selection.getRangeAt(0)) };
    element.dispatchEvent(new CustomEvent("mdmark-selection-action", { detail, bubbles: true }));
    onAction?.(detail);
    bar.hidden = true;
    if (owned) owned.hidden = true;
    selection.removeAllRanges();
  });
}

document.body.classList.add(new URLSearchParams(location.search).get("scheme") === "dark" ? "mdmark-theme-dark" : "mdmark-theme-light");

// カタログの見本: [data-static-actions] に、コメントのボタンと並びを画面に留めずに描く。[data-static-state] で状態の見た目を固定する
for (const stage of document.querySelectorAll("[data-static-actions]")) {
  const { staticActions, staticState = "" } = stage.dataset;
  const actions = ACTION_SETS[staticActions] ?? [];
  const buttonState = staticState === "hover-comment" ? "is-hover" : "";
  const actionState = staticState === "hover" ? "is-hover" : staticState === "focus" ? "is-focus" : "";
  stage.innerHTML = commentButtonHtml(buttonState) +
    (actions.length > 0 ? `<div class="mock-selection-actions">${actionsHtml(actions, "")}</div>` : "");
  if (actionState) stage.querySelector(".mock-selection-action")?.classList.add(actionState);
}

// カタログの動く見本: <mdmark-comments data-mock-actions> に本文とコメントの関数を付け、選んだ箇所のボタンを並べる
const log = document.querySelector("[data-event-log]");
for (const element of document.querySelectorAll("mdmark-comments[data-mock-actions]")) {
  const raw = element.dataset.mockActions;
  const value = raw === "" ? undefined : JSON.parse(raw);
  element.comments = [];
  attachSelectionActions(element, value, (detail) => {
    if (log) log.textContent = `mdmark-selection-action（${element.id}）\n${JSON.stringify(detail, null, 2)}`;
  });
}
