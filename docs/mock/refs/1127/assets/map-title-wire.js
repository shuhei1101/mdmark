// #1127 のモック: 配布物の mount で、線がグループのタイトルの行を通る図を描き、タイトルの表示のみを案ごとに変える
import { mount } from "../../../../../dist/index.js";
import { addSection, catalog, scene } from "./scene.js";

catalog.dataset.plan = scene.plan === "new" ? "a" : scene.plan;

const TITLES = { long: "利用者の登録から初回の請求が確定するまでの手続きをまとめて受け持つ処理のまとまり", over: "feature/customer-onboarding-and-billing-confirmation/2026/10/second-week/all-channels", empty: " " };
const title = TITLES[scene.data] ?? "内側";
const extra = { many: 20, over: 40 }[scene.data] ?? 0;
const nodes = Array.from({ length: extra }, (_, index) => `    done --> n${index}[項目 ${index + 1}]`).join("\n");

const flow = ({ direction, name = title, nested = false }) => `flowchart ${direction}
  start[受付] --> check[検査]
  start --> reject[差し戻し]
  start --> urgent[至急]
${nested ? "  subgraph outer[外側]\n" : ""}  subgraph inner["${name}"]
    store[(保存)] --> done[完了]
    done --> store
${nodes}
  end
${nested ? "  end\n" : ""}  check --> store
  urgent --> done
  done --> notice[通知先]`;

const STATE = `stateDiagram-v2
  direction LR
  start --> check
  start --> reject
  start --> urgent
  state "${title}" as inner {
    store --> done
    done --> store
  }
  check --> store
  urgent --> done
  done --> notice`;
const CLASS = `classDiagram
  Start --> Check
  Start --> Reject
  Start --> Urgent
  namespace inner {
    class Store
    class Done
  }
  Store --> Done
  Check --> Store
  Urgent --> Done
  Done --> Notice`;
const ER = `erDiagram
  START ||--o{ CHECK : a
  START ||--o{ REJECT : b
  START ||--o{ URGENT : c
  subgraph inner [${title}]
    STORE
    DONE
  end
  STORE ||--o{ DONE : d
  CHECK ||--o{ STORE : e
  URGENT ||--o{ DONE : f
  DONE ||--o{ NOTICE : g`;

const SAMPLES = [
  { id: "lr", title: "左から右のフローチャート", source: flow({ direction: "LR" }), notes: { inner: { text: "保存と完了をまとめたグループ" } } },
  { id: "tb", title: "上から下のフローチャート", source: flow({ direction: "TB" }) },
];
if (scene.data === "normal") {
  SAMPLES.push(
    { id: "nested", title: "入れ子のグループ", source: flow({ direction: "TB", nested: true }) },
    { id: "short", title: "1 文字のタイトル", source: flow({ direction: "LR", name: "内" }) },
    { id: "state", title: "状態遷移図", source: STATE },
    { id: "class", title: "クラス図", source: CLASS },
    { id: "er", title: "ER 図", source: ER },
  );
}

for (const { id, title: heading, source, notes } of SAMPLES) {
  const el = addSection({ id, title: heading });
  const data = notes ? `\n<!-- map-data: ${JSON.stringify({ version: 1, notes })} -->\n` : "";
  mount({ el, markdown: `<!-- map: {"title": "${heading}"} -->\n\n\`\`\`mermaid\n${source}\n\`\`\`\n${data}\n<!-- /map -->\n`, config: { colorScheme: scene.scheme, features: { "side-toc": false, "back-to-top": false } } });
}
await document.fonts.ready;
document.body.dataset.ready = "";
