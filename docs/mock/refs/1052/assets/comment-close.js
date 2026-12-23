// #1052 のモック: 配布物の mount で実物のコメントを付け、入力欄と編集欄の閉じ方のみを案ごとに重ねる。
// 案は URL の ?plan=（now・a・b）、保存の速さは ?store=（fast・slow）、配色は ?scheme=（light・dark）で選ぶ
import { mount } from "../../../../../dist/index.js";

const params = new URLSearchParams(location.search);
const scene = {
  plan: params.get("plan") ?? "a",
  store: params.get("store") ?? "fast",
  scheme: params.get("scheme") ?? "light",
};
for (const link of document.querySelectorAll("[data-scene-key]")) {
  const { sceneKey: key, sceneValue: value } = link.dataset;
  link.href = `?${new URLSearchParams({ ...scene, [key]: value })}`;
  if (scene[key] === value) link.setAttribute("aria-current", "page");
}
document.body.className = `mdmark-theme-${scene.scheme}`;

/* ---------- 文書とコメント ---------- */

const markdown = `# コメントの閉じ方

描いた文書の外観はテーマの変数で変える。CSS を書き込んで上書きする。

余白と角丸の値も、同じ方法で変える。詳しくは [変数の一覧](#変数の一覧) を参照する。

## 変数の一覧

<!-- table: {"kind": "data"} -->

| 変数 | 対象 |
| --- | --- |
| \`--mdmark-radius\` | 角丸 |
| \`--mdmark-color-link\` | リンクの色 |

<!-- /table -->
`;
const at = (quote) => {
  const text = "描いた文書の外観はテーマの変数で変える。CSS を書き込んで上書きする。";
  const index = text.indexOf(quote);
  return { quote, prefix: text.slice(0, index), suffix: text.slice(index + quote.length) };
};
let comments = [
  { id: "c1", ...at("テーマの変数"), body: "変数の名前の例を追加したい" },
  { id: "c2", ...at("テーマの変数"), body: "既定の値も並べたい" },
  { id: "c3", ...at("CSS"), body: "読み込む順番を説明したい" },
];
/** 応答を待っている処理の数 */
let waiting = 0;
const respond = async (apply) => {
  waiting += 1;
  await new Promise((resolve) => setTimeout(resolve, scene.store === "slow" ? 5000 : 200));
  waiting -= 1;
  return apply();
};
const commentStore = {
  load: async () => comments,
  save: ({ comment }) =>
    respond(() => {
      const saved = { ...comment, id: `c${comments.length + 1}-${Date.now()}` };
      comments = [...comments, saved];
      return saved;
    }),
  update: ({ id, body }) => respond(() => void (comments = comments.map((comment) => (comment.id === id ? { ...comment, body } : comment)))),
  remove: ({ id }) => respond(() => void (comments = comments.filter((comment) => comment.id !== id))),
};
mount({
  el: document.getElementById("doc"),
  markdown,
  docId: "mock-1052",
  commentStore,
  config: { colorScheme: scene.scheme, features: { comments: true, "side-toc": false, "back-to-top": false } },
});

/* ---------- 閉じ方 ---------- */

const DISCARD_MESSAGE = "記載したコメントを捨てて閉じますか？";
const MARKS = ".mdmark-comment-mark, .mdmark-comment-marker, .mdmark-comment-add";

/** 開いている入力欄か吹き出しと、その中の本文の欄 */
const opened = () => {
  const form = document.querySelector(".mdmark-comment-form");
  const element = form ?? document.querySelector(".mdmark-comment-bubble");
  if (!element) return undefined;
  const field = element.querySelector("textarea");
  const dirty = field !== null && (form ? field.value.trim() !== "" : field.value !== field.defaultValue);
  return { kind: form ? "form" : "bubble", element, field, dirty };
};
const stop = (event) => {
  event.preventDefault();
  event.stopImmediatePropagation();
};
// 配布物の処理へ渡すために、自分で起こした操作は受け取らない
let bypass = false;
const through = (run) => {
  bypass = true;
  run();
  bypass = false;
};
/** 外側の押下で閉じる。案 A は押下した先にフォーカスを任せ、案 B は開いた元へ戻す */
const closeFromOutside = ({ kind, element, field }) => {
  if (field) field.value = kind === "form" ? "" : field.defaultValue;
  if (kind === "form") {
    through(() => element.querySelector(".mdmark-comment-button:not(.is-primary)").click());
    if (scene.plan === "a") document.activeElement?.blur();
    return;
  }
  const mark = document.querySelector('.mdmark-comment-mark[aria-expanded="true"]');
  through(() => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  if (scene.plan === "b") mark?.focus();
};
/** 破棄してよいかを確認する。破棄しないときは、本文の欄へフォーカスを戻す */
const confirmDiscard = (item) => {
  if (window.confirm(DISCARD_MESSAGE)) return true;
  item.field.focus();
  return false;
};

if (scene.plan !== "now") {
  // 案 B で、押し始めに閉じてフォーカスを戻したか（続く mousedown でフォーカスを外さない）
  let keepsFocus = false;
  const onPress = (event) => {
    if (event.type === "mousedown" && keepsFocus) {
      keepsFocus = false;
      if (!event.target.closest?.("a, button, summary, [tabindex]")) event.preventDefault();
      return;
    }
    const item = bypass ? undefined : opened();
    if (!item || item.element.contains(event.target) || event.target.closest?.("[data-mock-bar]")) return;
    if (waiting > 0) {
      stop(event);
    } else if (item.dirty) {
      stop(event);
    } else if (event.type === "pointerdown") {
      if (item.kind === "form" || scene.plan === "b") closeFromOutside(item);
      keepsFocus = scene.plan === "b";
    }
  };
  window.addEventListener("pointerdown", onPress, true);
  window.addEventListener("mousedown", onPress, true);

  window.addEventListener(
    "click",
    (event) => {
      const item = bypass ? undefined : opened();
      if (!item || event.target.closest?.("[data-mock-bar]")) return;
      const inside = item.element.contains(event.target);
      if (waiting > 0) {
        if (!inside || event.target.closest("button")) stop(event);
        return;
      }
      if (!item.dirty) return;
      if (!inside) {
        if (confirmDiscard(item)) {
          closeFromOutside(item);
        } else if (scene.plan === "a" || event.target.closest?.(MARKS)) {
          stop(event);
        }
        return;
      }
      if (item.kind === "form") return;
      const button = event.target.closest(".mdmark-comment-close, [data-action='cancel-edit'], [data-action='edit'], [data-action='remove']");
      if (!button) return;
      if (confirmDiscard(item)) item.field.value = item.field.defaultValue;
      else stop(event);
    },
    true,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      const item = opened();
      if (!item || event.isComposing) return;
      const reopens = ["Enter", " "].includes(event.key) && event.target.closest?.(MARKS) && !item.element.contains(event.target);
      if (event.key !== "Escape" && !reopens) return;
      if (waiting > 0) {
        stop(event);
      } else if (item.kind === "bubble" && item.dirty) {
        if (!confirmDiscard(item)) stop(event);
        else item.field.value = item.field.defaultValue;
      }
    },
    true,
  );
}

/* ---------- 今のフォーカス（モック専用） ---------- */

const readout = document.getElementById("focus-readout");
const nameOf = (element) => {
  if (!element || element === document.body) return "なし";
  if (element.matches("textarea")) return "本文の欄";
  if (element.matches(".mdmark-comment-bubble")) return "吹き出し";
  return `${element.getAttribute("aria-label") ?? element.textContent.trim().slice(0, 20)}`;
};
setInterval(() => {
  const text = nameOf(document.activeElement);
  if (readout.textContent !== text) readout.textContent = text;
}, 100);
