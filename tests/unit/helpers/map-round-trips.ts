/** 図の向き */
export type FlowDirection = "LR" | "TD";

/** 往復の線の多い構成図（始点は `user`） */
export const busyRoundTrips = (
  direction: FlowDirection,
): string => `flowchart ${direction}
  user([利用者])
  dev([サーバーの提供者])
  subgraph pc[利用者の PC]
    app[Claude Code]
    server["MCP サーバー（開始時に起動）"]
    target[手元のファイル・アプリ]
  end
  subgraph ai[Anthropic のサーバー]
    model[Claude のモデル]
  end
  user -->|① 依頼する| app
  app -->|② 依頼を送信する| model
  model -->|③ ツールを選ぶ| app
  app -->|④ ツールを呼び出す| server
  server -->|⑤ 操作する| target
  server -->|⑥ 結果を返却する| app
  app -->|⑦ 結果を送信する| model
  app -->|⑧ 回答を表示する| user
  server ---|パッケージを配布する| dev
`;

/** 往復の線の多い構成図の、段の計算と経路を変える前の交差の数と線の長さの合計（px） */
export const BUSY_ROUND_TRIPS_LIMIT = {
  LR: { crossings: 9, length: 6025 },
  TD: { crossings: 11, length: 3735 },
} as const satisfies Record<
  FlowDirection,
  { crossings: number; length: number }
>;

/** 3 つのノードを循環し、線の 1 本がグループの中と外をつなぐ構成図（始点は `s`） */
export const cyclicFlow = (
  direction: FlowDirection,
): string => `flowchart ${direction}
  s[開始] --> a[受付]
  subgraph g[処理]
    b[確認]
    c[修正]
  end
  a --> b
  b --> c
  c --> a
  b --> e[完了]
`;

/** 閉路を持たない図と、段の計算を記載した順に変える前の座標（ノードとグループは x・y・幅・高さ、線は点の並び） */
export const ACYCLIC_MAPS: Array<{
  mermaid: string;
  boxes: Record<string, [number, number, number, number]>;
  wires: Record<string, Array<[number, number]>>;
}> = [
  {
    mermaid: `flowchart LR
  a[A] --> b[B]
  subgraph g [G]
    c[C] --> d[D]
  end
  a --> c
  b --> d
`,
    boxes: {
      a: [24, 66, 120, 62],
      b: [208, 66, 120, 62],
      c: [416, 84, 120, 62],
      d: [600, 84, 120, 62],
      g: [392, 24, 352, 146],
    },
    wires: {
      "a->b": [
        [144, 89],
        [176, 89],
        [176, 97],
        [208, 97],
      ],
      "c->d": [
        [536, 115],
        [568, 115],
        [568, 123],
        [600, 123],
      ],
      "a->c": [
        [144, 105],
        [156, 105],
        [156, 158],
        [380, 158],
        [380, 115],
        [416, 115],
      ],
      "b->d": [
        [328, 97],
        [404, 97],
        [404, 54],
        [588, 54],
        [588, 107],
        [600, 107],
      ],
    },
  },
  {
    mermaid: `classDiagram
  class A
  class B
  class C
  A <|-- B
  A <|-- C
`,
    boxes: {
      A: [24, 74, 220, 52],
      B: [308, 24, 220, 52],
      C: [308, 124, 220, 52],
    },
    wires: {
      r1: [
        [244, 92],
        [296, 92],
        [296, 50],
        [308, 50],
      ],
      r2: [
        [244, 108],
        [256, 108],
        [256, 150],
        [308, 150],
      ],
    },
  },
  {
    mermaid: `C4Context
  Person(u, "U")
  System(s, "S")
  System(t, "T")
  Rel(u, s, "x")
  Rel(s, t, "y")
`,
    boxes: {
      u: [24, 24, 220, 68],
      s: [24, 156, 220, 68],
      t: [24, 288, 220, 68],
    },
    wires: {
      r1: [
        [134, 92],
        [134, 156],
      ],
      r2: [
        [134, 224],
        [134, 288],
      ],
    },
  },
];

/** 1 往復・同じ向きに 2 本ある往復・`<-->` を含む往復・`--o` と `o--o` の往復・グループをまたぐ往復を持つ構成図 */
export const roundTripKinds = (
  direction: FlowDirection,
): string => `flowchart ${direction}
  a1[甲] -->|依頼| a2[乙]
  a2 -->|回答| a1
  b1[丙] -->|送信| b2[丁]
  b2 -->|受信| b1
  b1 --> b2
  c1[戊] <-->|同期| c2[己]
  c1 -->|通知| c2
  d1[庚] --o|登録| d2[辛]
  d2 --o|削除| d1
  d1 o--o|照合| d2
  e1[壬] -->|保存| e2
  e2 -->|結果| e1
  subgraph g[台帳の側]
    e2[癸]
  end
`;

/** 往復する遷移を持つ状態遷移図 */
export const ROUND_TRIP_STATE = `stateDiagram-v2
  受付 --> 確認
  確認 --> 受付
`;

/** 往復をまとめる条件を、組ごとに 1 つずつ満たさない構成図（6 本目の線のみ `linkStyle` の色を持つ） */
export const SEPARATE_ROUND_TRIPS = `flowchart LR
  a1[甲] --> a2[乙]
  a2 -.-> a1
  b1[丙] --> b2[丁]
  b2 --- b1
  c1[戊] --> c2[己]
  c2 --> c1
  d1[庚] --> d2[辛]
  d2 --> d1
  e1[壬] --> e2[癸]
  e2 --> e1
  f1[子] --> f2[丑]
  f2 --> f1
  linkStyle 5 stroke:#dd3333
`;

/** `SEPARATE_ROUND_TRIPS` の補足。経由点は、壬と癸の段の間の、下の段との間の位置 */
export const SEPARATE_ROUND_TRIPS_DATA = JSON.stringify({
  version: 1,
  layout: {
    "d2->d1": { ends: { from: { side: "bottom" }, to: { side: "bottom" } } },
    "e2->e1": { via: [{ x: 152, y: 526 }] },
  },
  changes: { "f2->f1": { type: "added" } },
});

/** グループを閉じると往復になる線を 2 組持つ構成図。`p` とは行きが実線と破線で戻りが実線、`q` とは行きが実線で戻りが破線 */
export const CLOSING_ROUND_TRIPS = `flowchart LR
  p[外] --> x
  p -.-> y
  x --> p
  q[窓口] --> z
  z -.-> q
  subgraph g[中]
    x[甲]
    y[乙]
    z[丙]
  end
`;

/** `CLOSING_ROUND_TRIPS` の補足 */
export const CLOSING_ROUND_TRIPS_DATA = JSON.stringify({
  version: 1,
  layout: { "p->x": { via: [{ x: 160, y: 300 }] } },
});

/** 両方の線が説明と注記を持つ往復の線の構成図 */
export const OPERATED_ROUND_TRIP = `flowchart LR
  app[画面]
  subgraph g[サーバー側]
    direction TB
    db[台帳]
    api[受付]
  end
  app -->|依頼する| api
  api -->|回答する| app
  api --> db
`;

/** `OPERATED_ROUND_TRIP` の補足。戻りの線のみ印の色と形状を持つ */
export const OPERATED_ROUND_TRIP_DATA = JSON.stringify({
  version: 1,
  notes: {
    "app->api": { text: "入力を検査する", annotations: ["go"] },
    "api->app": { text: "番号を返却する", annotations: ["back"] },
  },
  layout: { "api->app": { packet: { color: "red", shape: "square" } } },
});

/** `OPERATED_ROUND_TRIP` の上で再生するシーケンス図 */
export const OPERATED_ROUND_TRIP_SEQUENCE = `sequenceDiagram
  participant app as 画面
  participant api as 受付
  app->>api: 依頼する
  api->>app: 回答する
`;

/** 日本語 40 文字以上の、線のラベル */
export const LONG_WIRE_LABEL =
  "申し込みの内容と本人の確認の書類を照合してから次の担当の窓口へ渡して控えを保存する処理";

/** 4 本の往復・6 本の往復・長いラベルと `<br>` を持つラベルの往復を持つ構成図 */
export const longRoundTrips = (
  direction: FlowDirection,
): string => `flowchart ${direction}
  b1[丙] -->|一| b2[丁]
  b2 -->|二| b1
  b1 -->|三| b2
  b2 -->|四| b1
  c1[戊] -->|壱| c2[己]
  c2 -->|弐| c1
  c1 -->|参| c2
  c2 -->|肆| c1
  c1 -->|伍| c2
  c2 -->|陸| c1
  a1[甲] -->|${LONG_WIRE_LABEL}| a2[乙]
  a2 -->|結果<br>を返却する| a1
`;

/** ノードの間が狭く、ラベルを配置できる場所が無い往復の線の構成図 */
export const UNPLACED_ROUND_TRIP = `flowchart LR
  p[読み取る部分] -->|渡す| q[配置する部分]
  q -->|戻す| p
`;

/** `UNPLACED_ROUND_TRIP` の補足 */
export const UNPLACED_ROUND_TRIP_DATA = JSON.stringify({
  version: 1,
  layout: {
    p: { pos: { x: 0, y: 0 } },
    q: { pos: { x: 136, y: 0 } },
  },
});
