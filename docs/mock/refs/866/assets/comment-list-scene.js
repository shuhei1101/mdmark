// #866 のモックの動き: 配布物の <mdmark-comment-list> で一覧を描き、まだ部品に無い差し込み・元に戻す行・文書と選んだ文字を持たないコメントのまとまりをモックだけの要素で重ねる
import "../../../../../dist/index.js";

/** アプリが指定するコメント */
const COMMENTS = [
  { id: "c-1", docId: "d-1", docTitle: "導入の手順", quote: "導入の手順", body: "手順の数を 3 にする", createdAt: "2026-11-28T01:12:00Z" },
  {
    id: "c-2",
    docId: "d-1",
    docTitle: "導入の手順",
    quote: "配布物を読み込む",
    body: [
      "バージョンを固定した URL の例を追加する。",
      "develop を指す URL の例は、利用側の画面が更新に追従する場合だけに残す。",
      "jsDelivr のキャッシュの削除の手順は、ガイド『配布物を読み込む』へリンクする。",
      "読み込みに失敗したときの通知ブロックの見え方も、例の後ろに画像で添える。",
      "CSS と JavaScript のバージョンをそろえる理由を 1 文で記載する。",
      "更新前のバージョンを使用し続ける場合の注意を、変更履歴へのリンクで示す。",
      "例のコードブロックは、コピーのボタンが出る言語の指定にする。",
    ].join("\n"),
    createdAt: "2026-11-28T01:20:00Z",
  },
  { id: "c-3", docId: "d-2", docTitle: "設定", quote: "features", body: "既定の値を表にする", createdAt: "2026-11-28T02:02:00Z" },
];

/** 文書と選んだ文字を持たないコメント（スレッドへの返信と、項目に紐付かない書き込み） */
const UNANCHORED = [
  { id: "c-8", body: "このスレッドの結論は、導入の手順の 2 段目に反映した", createdAt: "2026-11-28T03:00:00Z", target: "スレッド「手順の数」への返信" },
  { id: "c-9", body: "全体として、画面の文言をそろえてから公開したい", createdAt: "2026-11-28T03:10:00Z", target: "項目に紐付かない書き込み" },
];

/** 長い場面: 切れ目の無い文字を含む、向けた先と本文 */
const LONG_UNANCHORED = [
  {
    id: "c-10",
    body: "結論: DECISION-20261128-0000000001 の案を採用する。https://mindstella.shuhdev.com/w/mdmark/threads/0000000001?tab=replies&highlight=reply-0000000042",
    createdAt: "2026-11-28T03:20:00Z",
    target: "スレッド「表のカスタム要素の列の幅の見積もりで、入力欄と選択欄の中身を数えるように修正する」への返信 https://mindstella.shuhdev.com/w/mdmark/threads/0000000001",
  },
  ...UNANCHORED,
];

/** 多い場面: 文書と選んだ文字を持たないコメント 20 件 */
const MANY_UNANCHORED = Array.from({ length: 20 }, (_, i) => ({
  id: `c-m${i + 1}`,
  body: `スレッド ${i + 1} の結論を反映した`,
  createdAt: `2026-11-28T04:${String(i).padStart(2, "0")}:00Z`,
  target: i % 2 === 0 ? `スレッド「論点 ${i + 1}」への返信` : "項目に紐付かない書き込み",
}));

/** まとまりのスクリーンリーダー向けの名前（アプリが見出しを指定しないとき。見出しは表示しない） */
const UNANCHORED_LABEL = "その他のコメント";
/** 多い場面でアプリが指定する見出し */
const MANY_UNANCHORED_TITLE = "スレッドへの返信";
const LONG_UNANCHORED_TITLE =
  "mindstella のワークスペース「mdmark のカスタム要素への指定の追加」のスレッドへの返信と、項目に紐付かない書き込み（WORKSPACE-20261128-mdmark-custom-elements-app-options）";

/** 長い場面の行の頭のバッジ（切れ目の無い commit の ID を含む） */
const LONG_BADGE = "反映済み（commit 3eb6cffc0123456789abcdef0123456789abcdef）";

/** 部品が本文の先頭から作る名前（20 文字で切る） */
const bodyHead = (body) => (body.length > 20 ? `${body.slice(0, 20)}…` : body);

const MIC_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>';

/** 要素が一覧を描き終えるまで待つ */
async function rendered(element) {
  // 配布物は要素を遅れて登録するので、登録を待ってから描き終えるまで待つ
  await customElements.whenDefined("mdmark-comment-list");
  for (let i = 0; i < 200 && !element.querySelector(".mdmark-comment-list-item, .mdmark-comment-list-empty"); i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** 行の中身を、行の頭の差し込み・箇所へ移るボタン・本文の下の差し込みの縦の並びにする */
function wrapContent(item) {
  const main = item.querySelector(".mdmark-comment-list-main");
  const content = document.createElement("div");
  content.className = "mdmark-comment-list-content-866";
  main.replaceWith(content);
  const lead = document.createElement("div");
  lead.className = "mdmark-comment-list-lead-866";
  const after = document.createElement("div");
  after.className = "mdmark-comment-list-after-866";
  content.append(lead, main, after);
  return { lead, main, after };
}

/** アプリの差し込みと本文の差し替えを重ねる */
function applyAppRows(element, { editing, badge } = {}) {
  for (const item of element.querySelectorAll(".mdmark-comment-list-item")) {
    const id = item.querySelector(".mdmark-comment-list-main")?.dataset.id;
    if (!COMMENTS.some((c) => c.id === id)) continue;
    const { lead, main, after } = wrapContent(item);
    lead.innerHTML = `<span class="app-badge-866">${badge ?? (id === "c-1" ? "反映済み" : "未反映")}</span>`;
    if (id === "c-2") {
      // 本文の差し替え: アプリが 5 行で畳み、「続きを表示」で開く
      const body = main.querySelector(".mdmark-comment-body");
      body.innerHTML = "";
      body.className = "app-body-866 is-clamped";
      body.textContent = COMMENTS[1].body;
      after.innerHTML = `<button type="button" class="app-more-866">続きを表示</button>
        <div class="app-warn-866">箇所が本文に合いません<button type="button" class="app-button-866">箇所を解除</button></div>`;
      if (editing) {
        after.insertAdjacentHTML(
          "beforeend",
          `<div class="app-editor-866"><textarea aria-label="本文を修正する">${COMMENTS[1].body}</textarea>
            <button type="button" class="app-button-866" aria-label="音声で入力">${MIC_ICON}</button>
            <div class="app-editor-actions-866"><button type="button" class="app-button-866">キャンセル</button><button type="button" class="app-button-866">保存</button></div></div>`,
        );
      }
    }
  }
}

/** 元に戻す行: 本文と選んだ文字の代わりに文言と「元に戻す」を出す */
function applyRemoved(element, id) {
  const main = element.querySelector(`.mdmark-comment-list-main[data-id="${id}"]`);
  const item = main.closest(".mdmark-comment-list-item");
  item.classList.add("is-removed-866");
  item.innerHTML = '<span></span><div class="mdmark-comment-list-removed-866">削除しました<button type="button">元に戻す</button></div>';
}

/**
 * 文書と選んだ文字を持たないコメントの行: 選んだ文字の引用を除き、名前を本文の先頭から作る（部品が作る）。
 * 中身はボタンのまま残し、押すと mdmark-comment-locate を id で送信する。向けた先はアプリが行の頭に差し込む
 */
function applyUnanchored(element, comments) {
  for (const comment of comments) {
    const main = element.querySelector(`.mdmark-comment-list-main[data-id="${comment.id}"]`);
    const item = main.closest(".mdmark-comment-list-item");
    const head = bodyHead(comment.body);
    main.querySelector(".mdmark-comment-quote")?.remove();
    main.setAttribute("aria-label", `${head} のコメントを開く`);
    item.querySelector(".mdmark-comment-list-check input")?.setAttribute("aria-label", `${head} のコメントを選ぶ`);
    const { lead } = wrapContent(item);
    lead.innerHTML = `<span class="app-target-866">${comment.target}</span>`;
  }
}

/** アプリが見出しを指定しないとき: 見出しを表示せず、まとまりの名前だけを残す（部品が作る） */
function hideUnanchoredHead(element) {
  element.querySelector(`.mdmark-comment-list-doc[aria-label="${UNANCHORED_LABEL}"] .mdmark-comment-list-doc-head`)?.remove();
}

/** 場面ごとの一覧を描く */
async function draw(slot) {
  const scene = slot.getAttribute("data-scene-866");
  const element = document.createElement("mdmark-comment-list");
  slot.append(element);
  element.actions = [
    { key: "copy", label: "コピー" },
    { key: "issue", label: "Issue 起票" },
  ];
  // 文書と選んだ文字を持たないコメントの場面ごとのコメントと見出し
  const UNANCHORED_SCENES = {
    "unanchored-first": { comments: UNANCHORED, title: null },
    "unanchored-long": { comments: LONG_UNANCHORED, title: LONG_UNANCHORED_TITLE },
    "unanchored-many": { comments: MANY_UNANCHORED, title: MANY_UNANCHORED_TITLE },
  };
  const unanchoredScene = UNANCHORED_SCENES[scene];
  const unanchored = (unanchoredScene?.comments ?? []).map((c) => ({ ...c, docId: "none", docTitle: unanchoredScene.title ?? UNANCHORED_LABEL, quote: "" }));
  element.comments = [...unanchored, ...COMMENTS];
  await rendered(element);
  if (scene === "app-rows" || scene === "app-editing") applyAppRows(element, { editing: scene === "app-editing" });
  if (scene === "unanchored-long") applyAppRows(element, { badge: LONG_BADGE });
  if (scene === "removed") applyRemoved(element, "c-3");
  if (unanchoredScene) applyUnanchored(element, unanchoredScene.comments);
  if (unanchoredScene && unanchoredScene.title === null) hideUnanchoredHead(element);
}

for (const slot of document.querySelectorAll("[data-scene-866]")) draw(slot);
