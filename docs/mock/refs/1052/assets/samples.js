// #1052 のモック: 長い文字を持つ map の図の見本。`long` が偽なら、同じ図の短い文字を返却する
const LONG = "利用者の登録から初回の請求が確定するまでの手続きをまとめて受け持つ処理のまとまり";
const LONG_ASCII = "feature/customer-onboarding-and-billing-confirmation";

const map = ({ title, source }) => `<!-- map: {"title": "${title}"} -->

\`\`\`mermaid
${source}
\`\`\`

<!-- /map -->
`;

/** 種類ごとの、図の中身を返却する関数。引数は長い文字の要素に入れる文字 */
const SOURCES = {
  flowchart: (name) => `flowchart LR
  subgraph g1["${name}"]
    direction TB
    a[受付] --> b[審査]
  end
  subgraph g2[請求]
    c[請求書の作成]
  end
  b --> c`,
  state: (name) => `stateDiagram-v2
  [*] --> 受付
  state "${name}" as work {
    審査 --> 承認
  }
  受付 --> 審査`,
  class: (name) => `classDiagram
  namespace ${name} {
    class 契約
    class 請求
  }
  契約 --> 請求`,
  architecture: (name) => `architecture-beta
  group app(cloud)[${name}]
  service api(server)[API] in app
  service db(database)[DB] in app
  api:R -- L:db`,
  c4: (name) => `C4Context
  System_Boundary(b1, "${name}") {
    System(api, "API", "請求を受け付ける")
  }
  Person(user, "利用者", "登録する")
  Rel(user, api, "登録する")`,
  git: (name, tag) => `gitGraph
  commit id: "c1"
  commit id: "c2" tag: "${tag}"
  branch ${name}
  commit id: "c3"
  commit id: "c4" tag: "v1.1"
  checkout main
  commit id: "c5"
  merge ${name}`,
  journey: (name) => `journey
  section ${name}
    登録する: 4: 利用者
    確認する: 3: 利用者
  section 請求
    請求書を受け取る: 5: 利用者`,
  gantt: (name) => `gantt
  dateFormat YYYY-MM-DD
  section ${name}
    審査 :a1, 2026-05-01, 3d
  section 請求
    請求書の作成 :a2, after a1, 4d`,
  timeline: (name) => `timeline
  section ${name}
    4月 : 登録
  section 請求
    5月 : 請求書`,
  block: (name) => `block-beta
  columns 3
  block:${name}
    columns 2
    a["受付"] b["審査"]
  end
  c["請求"]`,
};

/** 短い文字の場面のみ追加する、2〜5 文字の見出しを持つ項目 1 つずつの section */
const SHORT_SECTIONS = {
  journey: ["準備中: 3", "要件定義: 4", "初回の請求: 5"].map((line) => `\n  section ${line.split(":")[0]}\n    確認する:${line.split(":")[1]}: 利用者`).join(""),
  timeline: ["準備中", "要件定義", "初回の請求"].map((name) => `\n  section ${name}\n    6月 : 確認`).join(""),
};

/** 図の種類・見出し・長い文字を入れる要素・まとまり */
export const KINDS = [
  ["flowchart", "構成図", "subgraph のタイトル", "group"],
  ["state", "状態遷移図", "入れ子の状態の名前", "group"],
  ["class", "クラス図", "namespace の名前", "group"],
  ["architecture", "アーキテクチャ図", "group のタイトル", "group"],
  ["c4", "C4 図", "境界の名前", "group"],
  ["git", "Git グラフ", "ブランチ名とタグ", "axis"],
  ["journey", "ジャーニー", "section の見出し", "axis"],
  ["gantt", "ガントチャート", "section の見出し", "axis"],
  ["timeline", "タイムライン", "section の見出し", "axis"],
  ["block", "ブロック図", "入れ子のブロックの見出し", "axis"],
];

/** 文字の量ごとの、名前とタグ */
const TEXTS = {
  long: [LONG, "2026 年度の第 1 回目の公開で利用者へ案内した版"],
  over: [LONG_ASCII, "v1.0.0-rc.1+build.20260501.sha.5114f85"],
  short: ["受付", "v1.0"],
};

/** 案の表示で、グループのタイトルの 1 行目に入る文字数。配布物は改行を持つタイトルのみ行数を配置に反映するため、折り返す位置に `<br>` を入れて、折り返した行数の配置を再現する（クラス図の namespace は `<br>` を記載できないため、long-text.js が広げる） */
const FIRST_LINE = { flowchart: 8, state: 8, architecture: 21, c4: 16 };

/** 図 1 つの Markdown。`wrapped` が真なら、グループのタイトルの行数を配置に反映した表示にする */
export const markdownOf = ({ kind, amount, title, wrapped }) => {
  const [name, tag] = TEXTS[amount];
  // ブロック図の入れ子のブロックの見出しは ID のため、英数字のみになる
  const label = kind === "block" && amount === "long" ? LONG_ASCII.replaceAll("/", "-") : kind === "block" && amount === "short" ? "intake" : name.replaceAll("/", "-");
  // namespace の名前は `-` を持てない
  const own = kind === "class" ? label.replaceAll("-", "_") : label;
  const at = kind in FIRST_LINE ? (amount === "over" ? (FIRST_LINE[kind] < 10 ? 8 : 17) : FIRST_LINE[kind]) : undefined;
  const broken = wrapped && at !== undefined && amount !== "short" ? `${own.slice(0, at)}<br>${own.slice(at)}` : own;
  return map({ title, source: SOURCES[kind](broken, tag) + (amount === "short" ? (SHORT_SECTIONS[kind] ?? "") : "") });
};
