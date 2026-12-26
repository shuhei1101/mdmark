// #1127 のモック: 用語・関連文書・代わりの用語・エイリアスのツールチップ。HTML は部品設計の構造に合わせる
import { addSection, escapeHtml, renderValue, scene, valueClass } from "./scene.js";

const URL_TEXT = "https://example.com/inquiry/records/2026/10/second-week/all-channels-including-phone-and-chat-with-response-time";
const RICH = `話し合いの**記録**を配置するフォルダ。

- 設定は \`workspace.yaml\`
- 記録は \`threads/\`

作成方法は [ワークスペースの作成](https://example.com/workspace) を参照。`;
const BLOCKS = `次の順で作成する。

1. フォルダを作る
2. 設定を配置する

> 名前は後から変更できない。

\`\`\`bash
npx mdmark init --config docs/mdmark.config.yaml --out dist/handbook
\`\`\``;
const LONG = `${"描く前の HTML から、スクリプトと許可していない要素・属性を除去すること。".repeat(12)}

- 記録の場所: ${URL_TEXT}
- 件数: -1234567890123456789012345678901234567890
- \`${"all_channels_including_phone_and_chat_".repeat(3)}\``;
const COUNTS = { normal: 2, long: 1, many: 7, over: 60, empty: 1 };

const meaning = { normal: RICH, long: LONG, many: RICH, over: LONG, empty: "" }[scene.data];
const description = { normal: "`mount` などの**公開関数**と引数の一覧", long: LONG, many: "`mount` などの**公開関数**と引数の一覧", over: LONG, empty: "" }[scene.data];

const value = ({ markdown, className = "mdmark-term-tip-meaning" }) =>
  markdown === "" ? "" : `<div class="${className}${valueClass}">${renderValue({ markdown })}</div>`;
const section = ({ heading, body }) => `<div class="mdmark-term-tip-section"><span class="mdmark-term-tip-heading">${heading}</span>${body}</div>`;
const doc = (_, index) => `<div class="mdmark-term-tip-doc" role="listitem"><a href="#docs">API の一覧 ${index + 1}</a>${value({ markdown: description, className: "mdmark-term-tip-doc-desc" })}</div>`;
const term = (markdown) => section({ heading: "用語", body: value({ markdown }) });
const docs = section({ heading: "関連文書", body: `<div class="mdmark-term-tip-docs" role="list">${Array.from({ length: COUNTS[scene.data] }, doc).join("")}</div>` });

const drawTip = ({ id, title, word, body, avoided = false }) => {
  const host = addSection({ id, title });
  host.className = "mdmark mock-tip";
  host.innerHTML = `<div>話し合いは <span class="mdmark-term-wrap is-open is-below"><span class="mdmark-term${avoided ? " mdmark-term-avoided" : ""}" tabindex="0" aria-details="tip-${id}">${escapeHtml(word)}</span><span class="mdmark-term-tip" id="tip-${id}" role="group" aria-label="「${escapeHtml(word)}」の説明"><span class="mdmark-term-tip-frame">${body}</span></span></span> に記録する。</div>`;
  for (const pre of host.querySelectorAll("pre")) pre.tabIndex = 0;
  // スクロールする枠の中に移動先が無い場合のみ、枠へフォーカスできるようにする
  const frame = host.querySelector(".mdmark-term-tip-frame");
  if (frame.scrollHeight > frame.clientHeight && !frame.querySelector("a, pre")) {
    Object.assign(frame, { tabIndex: 0, role: "group", ariaLabel: `「${word}」の説明の本文` });
  }
  host.style.minHeight = `${host.querySelector(".mdmark-term-tip").offsetHeight + 40}px`;
};

// 意味も説明も無い用語には、下線もツールチップも付けない
if (scene.data !== "empty") {
  drawTip({ id: "term", title: "用語", word: "ワークスペース", body: term(meaning) });
}
if (scene.data === "normal") {
  drawTip({ id: "blocks", title: "番号付きリスト・引用・コードブロック", word: "ワークスペース", body: term(BLOCKS) });
}
drawTip({ id: "docs", title: "用語と関連文書", word: "公開関数", body: (meaning === "" ? "" : term(meaning)) + docs });
drawTip({ id: "avoided", title: "代わりの用語", word: "作業場", avoided: true, body: section({ heading: "代わりの用語", body: `<span class="mdmark-term-tip-replacement">ワークスペース</span>${value({ markdown: meaning })}` }) });
drawTip({ id: "alias", title: "エイリアス", word: "点検のツール", body: section({ heading: "ツール", body: `<span class="mdmark-term-tip-name">点検のツール</span>${value({ markdown: meaning })}<code class="mdmark-term-tip-code">check</code>` }) });
document.body.dataset.ready = "";
