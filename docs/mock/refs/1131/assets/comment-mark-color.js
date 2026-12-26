// #1131 のモック: 配布物の mount で色の付いた文字にコメントを付け、通常のマーカーと移った箇所のマーカーを並べる。場面は URL のクエリで選ぶ
import { mount } from "../../../../../dist/index.js";

const DEFAULTS = { plan: "b", data: "normal", theme: "dev-swiss", scheme: "light" };
const params = new URLSearchParams(location.search);
const scene = Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => [key, params.get(key) ?? value]));

// 操作列のリンク: 今の値を保って、選んだ値のみを替える
for (const link of document.querySelectorAll("[data-scene-key]")) {
  const { sceneKey: key, sceneValue: value } = link.dataset;
  link.href = `?${new URLSearchParams({ ...Object.fromEntries(params), [key]: value })}`;
  if (scene[key] === value) link.setAttribute("aria-current", "page");
}
document.body.className = `mdmark-theme-${scene.scheme}`;
Object.assign(document.body.dataset, scene);

/** 入力欄を開いている間の表示にする文字 */
const PENDING = "コメントを入力している箇所";
/** 吹き出しを開いているマーカーにする文字 */
const EXPANDED = "吹き出しを開いた箇所";

const quotes = [];
/** コメントを付ける文字を登録して、そのまま返却する */
const mark = (text) => {
  quotes.push(text);
  return text;
};
const focusedQuotes = new Set();
/** コメントの一覧から移った箇所にする文字を登録して、そのまま返却する */
const markFocused = (text) => {
  focusedQuotes.add(text);
  return mark(text);
};
/** 通常のマーカーと、移った箇所のマーカーを 1 つずつ持つ文 */
const pair = (name) => `${mark(`${name}の箇所`)}と、${markFocused(`${name}の移った箇所`)}`;

const CALLOUTS = [["NOTE", "補足"], ["TIP", "ヒント"], ["IMPORTANT", "重要"], ["WARNING", "警告"], ["CAUTION", "注意"]];
const COLORS = [["blue", "青"], ["red", "赤"], ["green", "緑"], ["yellow", "黄"], ["orange", "橙"], ["purple", "紫"], ["gray", "灰"]];

const normal = () => `
## マーカーの状態

コメントの${mark("通常の箇所")}、${mark(EXPANDED)}、${markFocused("コメントの一覧から移った箇所")}、${PENDING}の 4 つを、同じ段落に並べた文。

## 注意書きのタイトル

${CALLOUTS.map(([kind, name]) => `> [!${kind}] ${pair(name)}\n> 注意書きの本文。`).join("\n\n")}

## 本文の文字

### ${pair("見出し")}

本文の${pair("段落")}。

[${pair("リンク")}](#本文の文字)

> 引用の${pair("引用")}。

## 色のプリセット

${COLORS.map(([color, name]) => `- [${pair(name)}]{color=${color}}`).join("\n")}
`;

const LONG = "選んだ文字が段落の 3 行以上にわたり、途中に https://example.com/customer-onboarding-and-billing-confirmation/2026/10/second-week のような切れ目の無い文字と 1234567890123 のような桁の多い数を含む場合の、折り返した行ごとの背景と線の重なりを確認するための長い文";
const long = () => `## 長い文字\n\n${mark(`${LONG}の箇所`)}。続きの文。\n\n${markFocused(`段落でも${LONG}の移った箇所`)}。続きの文。\n\n> [!WARNING] ${markFocused(`タイトルでも${LONG}の移った箇所`)}\n> 注意書きの本文。\n`;
const many = (count) => `## 多い箇所\n\n${Array.from({ length: count }, (_, index) => (index % 10 === 4 ? markFocused : mark)(`箇所${String(index + 1).padStart(3, "0")}`)).join("、")}。\n`;
const empty = () => "## コメントの無い文書\n\nコメントの無い段落と、[リンク](#コメントの無い文書)。\n\n> [!WARNING] コメントの無いタイトル\n> 注意書きの本文。\n";

const SAMPLES = { normal, long, many: () => many(20), over: () => many(60), empty };
const markdown = (SAMPLES[scene.data] ?? normal)();

const doc = document.createElement("div");
doc.id = "doc";
document.getElementById("catalog").append(doc);
mount({
  el: doc,
  docId: "comment-mark-color",
  markdown: `# コメントのマーカーの色\n\n${markdown}`,
  config: { colorTheme: scene.theme, colorScheme: scene.scheme, features: { comments: true, sections: false, "side-toc": false, "back-to-top": false } },
  commentStore: {
    load: async () => quotes.map((quote, index) => ({ id: `c${index}`, quote, prefix: "", suffix: "", body: "コメントの本文" })),
    save: async (comment) => ({ id: "saved", ...comment }),
  },
});

// 全ての箇所にマーカーが付くまで待つ（リンクなどで分かれた箇所は、複数のマーカーになる）
const total = quotes.join("").length;
const marks = () => [...doc.querySelectorAll(".mdmark-comment-mark")];
while (marks().reduce((sum, element) => sum + element.textContent.length, 0) < total) await new Promise((resolve) => setTimeout(resolve, 50));

// 文書の順に、同じ箇所の全てのマーカーを、移った箇所と吹き出しを開いている箇所の状態にする
const rest = marks();
for (const quote of quotes) {
  for (let length = 0; length < quote.length; ) {
    const element = rest.shift();
    length += element.textContent.length;
    if (focusedQuotes.has(quote)) element.dataset.focused = "";
    if (quote === EXPANDED) element.setAttribute("aria-expanded", "true");
  }
}

// 入力欄を開いている間の選んだ文字: 配布物と同じ名前のハイライトを登録する
const walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) {
  const start = walker.currentNode.data.indexOf(PENDING);
  if (start < 0) continue;
  const range = new Range();
  range.setStart(walker.currentNode, start);
  range.setEnd(walker.currentNode, start + PENDING.length);
  CSS.highlights.set("mdmark-comment-pending", new Highlight(range));
}
await document.fonts.ready;
document.body.dataset.ready = "";
