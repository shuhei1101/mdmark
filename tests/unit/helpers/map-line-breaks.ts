/** 改行する文字と空白にする文字の全てに改行を持つ構成図（ノードの名前は 5 通りの改行の記載） */
const FLOWCHART = `flowchart TB
  subgraph g["枠名の一<br>枠名の二"]
    a["名前の一<br>名前の二"] -->|線名の一<br>線名の二| b["名前の一<br/>名前の二"]
    b --> c["名前の一<br />名前の二"]
  end
  c --> d["名前の一<BR>名前の二"]
  d --> e["名前の一</br>名前の二"]
`;

/** 改行を持つタイトルの閉じるグループと、改行を持たない長いタイトルのグループを加えた構成図 */
export const FLOW_LABEL_LINE_BREAKS = `${FLOWCHART}  subgraph closed["閉名の一<br>閉名の二"]
    f[保存先]
  end
  subgraph long["改行を持たない長い名前のグループの見出し"]
    h[通知]
  end
  e --> f
  e --> h
`;

/** 改行を持つ状態遷移図（名前・説明・遷移・ノート・入れ子の状態・同じ状態への遷移） */
const STATE = `stateDiagram-v2
  state "名前の一<br>名前の二" as s1
  s2 : 説明の一<br>説明の二
  [*] --> s1
  s1 --> s2 : 遷移の一<br>遷移の二
  s1 --> s1 : 保存の一<br>保存の二
  note right of s2 : 注記の一<br>注記の二
  state "枠名の一<br>枠名の二" as g {
    s3 --> s4
  }
  s2 --> g
`;

/** 改行を持つクラス図（名前・属性・メソッド・関係・多重度・ノート・namespace） */
const CLASS = `classDiagram
  namespace n["枠名の一<br>枠名の二"] {
    class A["名前の一<br>名前の二"] {
      +属性の一<br>属性の二
      +操作の一<br>操作の二()
    }
  }
  class B {
    +番号
    +送る()
  }
  A "多重の一<br>多重の二" --> "1" B : 関係の一<br>関係の二
  note for B "注記の一<br>注記の二"
`;

/** 改行を持つ ER 図（別名・関連・列のコメント・subgraph） */
const ER = `erDiagram
  subgraph g [枠名の一<br>枠名の二]
    orders["名前の一<br>名前の二"] {
      int id PK "説明の一<br>説明の二"
      string state
    }
  end
  customers {
    int id PK
    string name
  }
  customers ||--o{ orders : "関連の一<br>関連の二"
`;

/** 改行を持つアーキテクチャ図（group・service） */
const ARCHITECTURE = `architecture-beta
  group g(cloud)[枠名の一<br>枠名の二]
  service api(server)[名前の一<br>名前の二] in g
  service db(database)[保存先] in g
  api:R --> L:db
`;

/** 改行を持つ C4 の図の、要素と関係と境界の行 */
const c4 = ({
  kind,
  element,
}: {
  kind: string;
  element: string;
}): string => `${kind}
  title 図名の一<br>図名の二
  System_Boundary(b, "境界の一<br>境界の二") {
    ${element}
    System(store, "保存先")
  }
  Rel(a, store, "関係の一<br>関係の二", "技術の一<br>技術の二")
`;

/** 改行を持つ C4 のコンテナ・コンポーネントの行 */
const c4Element = (name: string): string =>
  `${name}(a, "名前の一<br>名前の二", "技術の一<br>技術の二", "説明の一<br>説明の二")`;

/** 改行を持つ C4 の配置図 */
const C4_DEPLOYMENT = `C4Deployment
  title 図名の一<br>図名の二
  Deployment_Node(d, "配置の一<br>配置の二", "技術の一<br>技術の二") {
    ${c4Element("Container")}
    Container(store, "保存先")
  }
  Rel(a, store, "関係の一<br>関係の二", "技術の一<br>技術の二")
`;

/** 改行を持つシーケンス図（改行を持つメッセージの前後に、改行を持たないメッセージを置く） */
const SEQUENCE = `sequenceDiagram
  participant a as 元名の一<br>元名の二
  participant b as 先名の一<br>先名の二
  a->>b: 送る
  a->>b: 文字の一<br>文字の二
  b->>a: 返却する
  Note over a,b: 注記の一<br>注記の二
  a->>a: 自分の一<br>自分の二
  Note right of b: 右注の一<br>右注の二
  loop 繰返の一<br>繰返の二
    a->>b: 確認する
  end
  alt 条件の一<br>条件の二
    b->>a: 許可する
  else 別件の一<br>別件の二
    b->>a: 断る
  end
`;

/** 改行を持つマインドマップ（根・子を持つ項目・ID を持たない末端の項目） */
const MINDMAP = `mindmap
  root((根名の一<br>根名の二))
    a[項目の一<br>項目の二]
      末端の一<br>末端の二
      続き
    ほかの項目
`;

/** タスク名・section の見出し・title に改行を持つガントチャート */
const GANTT = `gantt
  title 図名の一<br>図名の二
  dateFormat YYYY-MM-DD
  section 節名の一<br>節名の二
    作業の一<br>作業の二 :2026-11-02, 3d
`;

/** タスク名・section の見出し・人の名前・title に改行を持つジャーニー */
const JOURNEY = `journey
  title 図名の一<br>図名の二
  section 節名の一<br>節名の二
    仕事の一<br>仕事の二: 3: 担当の一<br>担当の二
`;

/** 改行を持つ項目の下に、もう 1 つ出来事を持つタイムライン */
const TIMELINE = `timeline
  title 図名の一<br>図名の二
  section 節名の一<br>節名の二
    期間の一<br>期間の二 : 出来の一<br>出来の二 : 続き
    翌月 : 公開する
`;

/** 上のブランチの commit の下の文字に改行を持つ Git グラフ */
const GIT_GRAPH = `gitGraph
  commit id: "印名の一<br>印名の二" tag: "札名の一<br>札名の二"
  branch 枝名の一<br>枝名の二
  commit msg: "文字の一<br>文字の二"
  checkout main
  commit id: "map"
`;

/** 改行を持つブロックの下の行に、もう 1 つブロックを持つブロック図 */
const BLOCK = `block-beta
  columns 2
  a["箱名の一<br>箱名の二"] b["隣の箱"]
  c["下の箱"] d["下の隣"]
  a -- "線名の一<br>線名の二" --> c
`;

/** 図の種類ごとの、改行する文字と空白にする文字の全てに改行を持つ Mermaid */
export const MAP_LINE_BREAKS = {
  flowchart: FLOWCHART,
  state: STATE,
  class: CLASS,
  er: ER,
  architecture: ARCHITECTURE,
  "c4-context": c4({
    kind: "C4Context",
    element: 'System(a, "名前の一<br>名前の二", "説明の一<br>説明の二")',
  }),
  "c4-container": c4({
    kind: "C4Container",
    element: c4Element("Container"),
  }),
  "c4-component": c4({
    kind: "C4Component",
    element: c4Element("Component"),
  }),
  "c4-dynamic": c4({ kind: "C4Dynamic", element: c4Element("Container") }),
  "c4-deployment": C4_DEPLOYMENT,
  sequence: SEQUENCE,
  mindmap: MINDMAP,
  gantt: GANTT,
  timeline: TIMELINE,
  gitGraph: GIT_GRAPH,
  journey: JOURNEY,
  block: BLOCK,
} as const;

/** 改行を持つマインドマップの補足（ID を持たない項目を、記載したままのキーで指す） */
export const MINDMAP_LINE_BREAKS_DATA = `{"version": 1, "layout": {"末端の一<br>末端の二": {"color": "purple"}}}
`;
