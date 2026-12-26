// #1127 のモック: コメントの吹き出しと、箇所が見つからないコメントの一覧。HTML は部品設計の構造に合わせる
import { addSection, escapeHtml, renderValue, scene, valueClass } from "./scene.js";

const icon = (paths) => `<svg class="mdmark-icon" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const CLOSE = icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>');
const EDIT = icon('<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>');
const REMOVE = icon('<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>');

const URL_TEXT = "https://example.com/inquiry/records/2026/10/second-week/all-channels-including-phone-and-chat-with-response-time";
const RICH = `**変数の名前**を一覧にしてほしい。
ダークの値も同じ表に並べてください。

- 色は \`--mdmark-color-text\`
- 角丸は \`--mdmark-radius\`
  - 既定は 4px

詳細は [テーマの一覧](https://example.com/theme) を参照。`;
const BLOCKS = `次の順で確認してください。

1. 設定を開く
2. 値を変える

> 既定の値は変えない。

\`\`\`css
.mdmark { --mdmark-radius: 6px; --mdmark-color-link: #0f766e; }
\`\`\``;
const LITERAL = `ここは <b>太字</b> にしたい

# 見出し

| 項目 | 値 |
| --- | --- |
| 角丸 | 4px |`;
const PLAIN = "角丸は 6px のままでよいと思います。";
const LONG = `${"既定の値も並べると、上書きするときに迷わずに済みます。".repeat(12)}

- 記録の場所: ${URL_TEXT}
- 件数: -1234567890123456789012345678901234567890
- \`${"all_channels_including_phone_and_chat_".repeat(3)}\``;

const COUNTS = { many: 20, over: 60 };
const long = scene.data === "long" || scene.data === "over";
const quote = long ? `テーマの変数と${URL_TEXT}` : "テーマの変数";
const bodies = {
  normal: [RICH, PLAIN],
  long: [LONG],
  many: Array.from({ length: COUNTS.many }, (_, index) => (index % 2 ? PLAIN : RICH)),
  over: Array.from({ length: COUNTS.over }, (_, index) => (index % 2 ? PLAIN : LONG)),
  empty: [""],
}[scene.data];

const body = (markdown) => `<div class="mdmark-comment-body${valueClass}">${renderValue({ markdown, literalHtml: true, breaks: true })}</div>`;
const actions = `<div class="mdmark-comment-icon-actions"><button class="mdmark-comment-icon-button" type="button" aria-label="編集" title="編集">${EDIT}</button><button class="mdmark-comment-icon-button" type="button" aria-label="削除" title="削除">${REMOVE}</button></div>`;
const view = (markdown) => `<li class="mdmark-comment-item is-icon-actions">${body(markdown)}${actions}</li>`;
const buttons = (label, kind) => `<div class="mdmark-comment-actions"><button class="mdmark-comment-button" type="button">キャンセル</button><button class="mdmark-comment-button ${kind}" type="button">${label}</button></div>`;
const confirm = (markdown) => `<li class="mdmark-comment-item">${body(markdown)}<div class="mdmark-comment-confirm"><p>このコメントを削除しますか? 削除すると元に戻せません。</p>${buttons("削除", "is-danger")}</div></li>`;
const edit = (markdown) => `<li class="mdmark-comment-item"><label class="mdmark-comment-field">コメント<textarea rows="9">${escapeHtml(markdown)}</textarea></label>${buttons("保存", "is-primary")}</li>`;

const drawBubble = ({ id, title, items }) => {
  const host = addSection({ id, title });
  host.className = "mock-bubble";
  host.innerHTML = `<div class="mdmark-comment-popover mdmark-comment-bubble" role="group" aria-label="${title}"><div class="mdmark-comment-head"><p class="mdmark-comment-quote">「${escapeHtml(quote)}」へのコメント</p><button class="mdmark-comment-close" type="button" aria-label="閉じる" title="閉じる">${CLOSE}</button></div><ul class="mdmark-comment-list">${items.join("")}</ul></div>`;
};

drawBubble({ id: "bubble", title: "吹き出し", items: bodies.map(view) });
if (scene.data === "normal") {
  drawBubble({ id: "blocks", title: "番号付きリスト・引用・コードブロック", items: [view(BLOCKS)] });
  drawBubble({ id: "literal", title: "文字のまま出す HTML・見出し・表", items: [view(LITERAL)] });
}
drawBubble({ id: "confirm", title: "削除の確認", items: [confirm(bodies[0])] });
drawBubble({ id: "edit", title: "編集欄", items: [edit(bodies[0])] });

const orphans = addSection({ id: "orphans", title: "文書の末尾の一覧" });
orphans.className = "mdmark";
orphans.innerHTML = `<section class="mdmark-comment-orphans" aria-labelledby="orphans-title"><h3 id="orphans-title">箇所が見つからないコメント</h3><p class="mdmark-comment-orphans-lead">本文が書き換わり、コメントを付けた文字が見つかりません。</p><ul>${bodies.map((markdown) => `<li><p class="mdmark-comment-quote">「${escapeHtml(quote)}」へのコメント</p>${body(markdown)}</li>`).join("")}</ul></section>`;

// 横にスクロールするコードブロックは、キーボードでもスクロールできるようにする
for (const pre of document.querySelectorAll(".mock-value pre")) pre.tabIndex = 0;
document.body.dataset.ready = "";
