// #1155 のモック: 改行を持たない長い文字を、図の種類ごとの名前・ノート・項目に入れた map の図の見本。
// 文字は { note, name, item } の組で受け取り、同じ図に短い文字の要素も並べる

/** 文字の量ごとの、ノート・名前・項目に入れる文字 */
export const TEXTS = {
  long: {
    note: "release PR に 確認:tester を付与済みで、担当者の指定が無い状態になっている",
    name: "利用者の登録から初回の請求の確定までを受け持つ申し込みの管理",
    item: "利用者へ案内する前に請求の内容と金額をもう一度確認する",
    middle: "契約者の申し込み管理",
  },
  // 切れ目の無い英数字
  over: {
    note: "https://example.com/release/v1.0.0-rc.1/build.20260501.sha.5114f85/checklist",
    name: "CustomerOnboardingAndBillingConfirmationService",
    item: "customer_onboarding_and_billing_confirmation_v1",
    middle: "BillingConfirmation",
  },
  short: { note: "確認済み", name: "契約", item: "登録", middle: "申請" },
};

/** 種類ごとの、図の中身を返却する関数 */
const SOURCES = {
  sequence: ({ note }) => `sequenceDiagram
  participant A as GitHub
  participant B as モニター
  Note over A: ${note}
  B-->>A: polling（確認ラベル + assignee なし を検知）
  Note over A,B: 確認済み
  A->>B: 一覧を返却する`,
  participant: ({ name }) => `sequenceDiagram
  participant A as ${name}
  participant B as 請求
  A->>B: 請求を依頼する
  B-->>A: 請求書を返却する`,
  class: ({ name }) => `classDiagram
  class A["${name}"] {
    +番号 string
    +確定する() void
  }
  class B["請求"] {
    +金額 number
  }
  A --> B`,
  // 種類のラベルは、利用者が `<<…>>` に記載した文字で長さが変わる
  annotation: ({ name, middle }) => `classDiagram
  direction LR
  class A["${name}"] {
    <<interface>>
    +確定する() void
  }
  class B["${middle}"] {
    <<enumeration>>
    受付
  }
  class C["${middle}"] {
    <<AggregateRootAndDomainService>>
    +番号 string
  }
  class D["請求"] {
    <<AggregateRootAndDomainService>>
    +金額 number
  }
  A --> B
  C --> D`,
  er: ({ name }) => `erDiagram
  A["${name}"] {
    string id PK
    string plan
  }
  B["請求"] {
    string id PK
    string contract_id FK
  }
  A ||--o{ B : 持つ`,
  timeline: ({ item }) => `timeline
  4月 : ${item} : 登録
  ${item} : 請求書
  6月 : 確認`,
  block: ({ item }) => `block-beta
  columns 3
  a["${item}"] b["審査"] c["請求"]
  d["受付"] e["${item}"] f["完了"]`,
  git: ({ item }) => `gitGraph
  commit id: "c1"
  commit id: "${item}"
  branch dev
  commit id: "c3"
  commit id: "${item}。"
  checkout main
  commit id: "c5"
  merge dev`,
  journey: ({ item }) => `journey
  section 申し込み
    ${item}: 4: 利用者
    確認する: 3: 利用者, 担当者
  section 請求
    請求書を受け取る: 5: 利用者`,
};

/** 図の種類・見出し・長い文字を入れる要素 */
export const KINDS = [
  ["sequence", "シーケンス図", "ノート"],
  ["participant", "シーケンス図", "参加者の名前"],
  ["class", "クラス図", "クラスの名前"],
  ["annotation", "クラス図", "種類のラベルとクラスの名前"],
  ["er", "ER 図", "テーブルの名前"],
  ["timeline", "タイムライン", "期間と出来事"],
  ["block", "ブロック図", "項目"],
  ["git", "Git グラフ", "commit の下の文字"],
  ["journey", "ジャーニー", "タスク名"],
];

/** 図 1 つの Markdown */
export const markdownOf = ({ kind, title, texts }) => `<!-- map: {"title": "${title}"} -->

\`\`\`mermaid
${SOURCES[kind](texts)}
\`\`\`

<!-- /map -->
`;
