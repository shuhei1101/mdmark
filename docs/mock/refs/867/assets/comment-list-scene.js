// #867 のモックの動き: 配布物の <mdmark-comment-list> で一覧を描き、まだ部品に無いコメントごとの場所と引用を切る行数をモックだけの要素で重ねる
import "../../../../../dist/index.js";

/** アプリが指定するコメント（location はコメントごとの場所で、`{文書の名前} › {見出し} › {見出し}`。プロパティの名前はデータ設計で決める） */
const COMMENTS = [
  {
    id: "c-1",
    docId: "d-1",
    docTitle: "導入の手順",
    location: "導入の手順 › 手順 › 2 段目",
    quote:
      "配布物は develop かバージョンのタグを指定した URL で読み込む。バージョンを固定すると、利用側の画面が mdmark の更新で変わらない。develop を指す URL は、利用側の画面が更新に追従する場合だけに使用する。CSS と JavaScript は同じバージョンにそろえ、jsDelivr のキャッシュを消す手順はガイド『配布物を読み込む』に従う",
    body: "バージョンを固定した URL の例を追加する",
    createdAt: "2026-11-28T01:20:00Z",
  },
  { id: "c-2", docId: "d-1", docTitle: "導入の手順", location: "導入の手順 › <b>準備</b>", quote: "導入の手順", body: "手順の数を 3 にする", createdAt: "2026-11-28T01:12:00Z" },
  { id: "c-3", docId: "d-2", docTitle: "設定", quote: "features", body: "既定の値を表にする（場所を指定しないコメント）", createdAt: "2026-11-28T02:02:00Z" },
];

/** 選んだ文字を持たないコメント（スレッドへの返信）に場所を指定する */
const UNANCHORED = [{ id: "c-8", location: "スレッド › 返信", body: "このスレッドの結論は、導入の手順の 2 段目に反映した", createdAt: "2026-11-28T03:00:00Z" }];

/** 長い場面: 切れ目の無い ID を含む長い場所（文書の名前から始める） */
const LONG_LOCATION =
  "導入の手順 › 設定のキーの一覧 › features › comments › 保存先の関数（WORKSPACE-20261128-mdmark-custom-elements-app-options-0000000001）";

/** 部品が本文の先頭から作る名前（20 文字で切る） */
const bodyHead = (body) => ([...body].length > 20 ? `${[...body].slice(0, 20).join("")}…` : body);

/** 要素が一覧か通知を描き終えるまで待つ */
async function rendered(element) {
  await customElements.whenDefined("mdmark-comment-list");
  for (let i = 0; i < 200 && !element.querySelector(".mdmark-comment-list-item, .mdmark-notice"); i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** 場所を文字のまま入れた span */
function locationSpan(className, text) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

/**
 * コメントごとの場所を重ね、箇所へ移るボタンの名前に場所を入れる（名前の組み立ては部品設計で決める）。
 * showName のときは、ボタンの名前を行の下にモックだけの表示で出す
 */
function applyLocation(element, comments, { inline, showName }) {
  for (const comment of comments) {
    const item = element.querySelector(`.mdmark-comment-list-item[data-id="${comment.id}"]`);
    if (!item) continue;
    const main = item.querySelector(".mdmark-comment-list-main");
    const host = main ?? item.querySelector(".mdmark-comment-list-editor");
    const name = comment.quote ?? bodyHead(comment.body);
    if (comment.location !== undefined) {
      const quote = host.querySelector(".mdmark-comment-quote");
      if (inline && quote) {
        quote.prepend(locationSpan("mdmark-comment-list-location-inline-867", comment.location));
      } else {
        host.prepend(locationSpan("mdmark-comment-list-location-867", comment.location));
      }
      main?.setAttribute("aria-label", `${comment.location} ${name} のコメントの箇所へ移る`);
    }
    if (showName && main) {
      const p = document.createElement("p");
      p.className = "aria-name-867";
      p.textContent = `ボタンの名前: ${main.getAttribute("aria-label")}`;
      item.append(p);
    }
  }
}

/** 誤りの通知: 今の誤りの通知と同じ書式。誤った quote で通知を出し、指定の名前と文言だけを差し替える */
async function drawError(element, scene) {
  element.comments = [{ id: "c-1", body: "本文", createdAt: "2026-11-28T01:00:00Z", quote: 3 }];
  await rendered(element);
  const text = element.querySelector(".mdmark-notice p");
  if (!text) return;
  text.innerHTML =
    scene === "error-location"
      ? "<code>comments[0].location</code> は文字列で指定してください。"
      : "<code>quoteLines</code> は 1 以上の整数で指定してください。";
}

/** 場面ごとの一覧を描く */
async function draw(slot) {
  const scene = slot.getAttribute("data-scene-867");
  const lines = slot.getAttribute("data-quote-lines-867");
  const element = document.createElement("mdmark-comment-list");
  slot.append(element);
  if (scene === "error-location" || scene === "error-lines") {
    await drawError(element, scene);
    return;
  }
  element.actions = [
    { key: "copy", label: "コピー" },
    { key: "issue", label: "Issue 起票" },
  ];
  const comments = [...UNANCHORED, ...COMMENTS].map((c) => (scene === "long" && c.location ? { ...c, location: LONG_LOCATION } : c));
  // 配布物の要素はまだ場所を持たないので、場所を除いて指定する
  element.comments = comments.map(({ location: _location, ...c }) => c);
  element.unanchoredTitle = "スレッドへの返信";
  await rendered(element);
  if (scene === "editing") {
    element.querySelector('[data-item-action="edit"][data-id="c-1"]')?.click();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (lines !== null) {
    slot.style.setProperty("--mdmark-comment-list-quote-lines-867", lines);
    slot.classList.add("is-quote-lines-867");
  }
  if (scene === "unset") return;
  if (scene === "inline") slot.classList.add("is-location-inline-867");
  applyLocation(element, comments, { inline: scene === "inline", showName: scene === "a11y" });
}

for (const slot of document.querySelectorAll("[data-scene-867]")) draw(slot);
