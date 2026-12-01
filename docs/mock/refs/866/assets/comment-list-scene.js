// #866 のモックの動き: 配布物の <mdmark-comment-list> で一覧を描き、まだ部品に無い差し込み・元に戻す行・文書を指さないコメントのまとまりをモックだけの要素で重ねる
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

/** 文書と選んだ文字を持たないコメント（スレッドへの返信と、項目を指さない書き込み） */
const UNANCHORED = [
  { id: "c-8", body: "このスレッドの結論は、導入の手順の 2 段目に反映した", createdAt: "2026-11-28T03:00:00Z", target: "スレッド「手順の数」への返信" },
  { id: "c-9", body: "全体として、画面の文言をそろえてから公開したい", createdAt: "2026-11-28T03:10:00Z", target: "項目を指さない書き込み" },
];

/** 文書を指さないコメントのまとまりの見出し */
const UNANCHORED_TITLE = "文書を指さないコメント";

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
function applyAppRows(element, { editing } = {}) {
  for (const item of element.querySelectorAll(".mdmark-comment-list-item")) {
    const id = item.querySelector(".mdmark-comment-list-main")?.dataset.id;
    const { lead, main, after } = wrapContent(item);
    lead.innerHTML = `<span class="app-badge-866">${id === "c-1" ? "反映済み" : "未反映"}</span>`;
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

/** 文書を指さないコメントの行から、選んだ文字の引用を除き、アプリの差し込みで向けた先を出す */
function applyUnanchored(element) {
  for (const comment of UNANCHORED) {
    const main = element.querySelector(`.mdmark-comment-list-main[data-id="${comment.id}"]`);
    main.querySelector(".mdmark-comment-quote")?.remove();
    main.setAttribute("aria-label", `${comment.target}を開く`);
    const { lead } = wrapContent(main.closest(".mdmark-comment-list-item"));
    lead.innerHTML = `<span class="app-target-866">${comment.target}</span>`;
  }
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
  const unanchored = UNANCHORED.map((c) => ({ ...c, docId: "none", docTitle: UNANCHORED_TITLE, quote: "" }));
  if (scene === "unanchored-first") element.comments = [...unanchored, ...COMMENTS];
  else if (scene === "unanchored-last") element.comments = [...COMMENTS, ...unanchored];
  else element.comments = COMMENTS;
  await rendered(element);
  if (scene === "app-rows" || scene === "app-editing") applyAppRows(element, { editing: scene === "app-editing" });
  if (scene === "removed") applyRemoved(element, "c-3");
  if (scene === "unanchored-first" || scene === "unanchored-last") applyUnanchored(element);
}

for (const slot of document.querySelectorAll("[data-scene-866]")) draw(slot);
