// #1074 のモック: 配布物で実物の文書とコメントを描き、余白のマーカーの表示と配置のみを変更の前後で変える
import { mount } from "../../../../../dist/index.js";
import { addSection, scene } from "./scene.js";

/** 1 行に並べるコメントの箇所の数 */
const COUNTS = { many: 12, over: 120 };
const count = COUNTS[scene.data] ?? 2;
const words = Array.from({ length: count }, (_, index) => (count === 2 ? ["担当者", "更新日"][index] : `項${index + 1}番`));
const LONG = "https://example.com/inquiry/records/2026/10/second-week/all-channels-including-phone-and-chat-with-response-time";

const lines = [
  "問い合わせの記録を、窓口ごとに毎週まとめる。集計は月曜の朝に始め、前の週の受け付けを全て対象にする。電話で受け付けた問い合わせも、同じ表に記載する。",
  `${words.join("・")}を記載する。`,
  "描いた文書の外観はテーマの変数で変える。変えた後に、窓口の案内のページと自動返信の文面を確認する。",
  ...(["long", "over"].includes(scene.data) ? [`記録の場所は ${LONG} とする。`] : []),
  "記録の無い窓口も、0 件として記載する。",
];
const quotes = scene.data === "empty" ? [] : [...words, "テーマの変数", ...(lines.length > 4 ? ["all-channels-including-phone"] : [])];

const draw = ({ id, title, width, toc }) => {
  const slot = addSection({ id, title });
  slot.className = "mock-slot";
  const region = document.createElement("div");
  region.className = `mock-region ${width}`;
  region.tabIndex = 0;
  region.setAttribute("role", "region");
  region.setAttribute("aria-label", title);
  const el = document.createElement("div");
  region.append(el);
  slot.append(region);
  mount({
    el,
    markdown: ["# 問い合わせの記録", "## 毎週の集計", ...lines].join("\n\n"),
    docId: `mock-1074-${id}`,
    config: { colorScheme: scene.scheme, features: { comments: true, "side-toc": toc, "back-to-top": false } },
    commentStore: {
      load: async () => quotes.map((quote, index) => ({ id: `c${index}`, quote, prefix: "", suffix: "", body: "去年の同じ週の記録も並べたい。" })),
      save: async ({ comment }) => ({ ...comment, id: `c${Date.now()}` }),
    },
  });
};

draw({ id: "wide", title: "広い幅（右側の目次なし）", width: "is-wide", toc: false });
draw({ id: "wide-toc", title: "広い幅（右側の目次あり）", width: "is-wide", toc: true });
draw({ id: "narrow", title: "狭い幅（右側の目次なし）", width: "is-narrow", toc: false });
draw({ id: "narrow-toc", title: "狭い幅（右側の目次あり）", width: "is-narrow", toc: true });
await document.fonts.ready;
document.body.dataset.ready = "";
