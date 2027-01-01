import { LONG_NAME } from "./map.ts";

/** 切れ目の無い英数字 40 文字の名前 */
export const LONG_ID = "MarkdownDocumentRendererFactoryProvider1";

/** `LONG_ID` と同じ図に配置する、切れ目の無い英数字 40 文字の名前 */
export const OTHER_LONG_ID = "MarkdownDocumentRendererFactoryProvider2";

/** シーケンス図の長いノート（日本語・日本語と英数字の混在・空白で区切った英単語・切れ目の無い英数字 60 文字） */
export const LONG_NOTES = [
  LONG_NAME,
  "release PR に 確認:tester を付与済みで、担当者の指定が無い状態になっている",
  "The renderer reads the marker, chooses a part and then decides the layout of the diagram",
  "MarkdownDocumentRendererFactoryProviderForSequenceDiagrams01",
] as const;

/** 種類のラベルの幅の上限に収まらない種類 */
export const LONG_KIND = "AggregateRootAndDomainService";

/** 長い文字ごとの、2 文字の文字 */
const SHORT_TEXTS: ReadonlyArray<readonly [long: string, short: string]> = [
  [LONG_NOTES[1], "混在"],
  [LONG_NOTES[2], "英文"],
  [LONG_NOTES[3], "英字"],
  [OTHER_LONG_ID, "英二"],
  [LONG_ID, "英一"],
  [LONG_NAME, "長い"],
  [LONG_KIND, "型"],
];

/** Mermaid の長い文字を、2 文字以内にする */
export const shortenLabels = (mermaid: string): string =>
  SHORT_TEXTS.reduce(
    (...[text, [long, short]]) => text.replaceAll(long, short),
    mermaid,
  );

/** 改行を持たない長い文字を持つ、図の種類ごとの Mermaid */
export const MAP_LONG_LABELS = {
  sequenceNotes: [
    "sequenceDiagram",
    "  participant a as 画面",
    "  participant b as 処理",
    "  participant c as 保存先",
    "  a->>b: 1 つ目",
    `  Note right of b: ${LONG_NOTES[0]}`,
    "  b->>c: 2 つ目",
    `  Note over a,b: ${LONG_NOTES[1]}`,
    "  b->>c: 3 つ目",
    `  Note over b,c: ${LONG_NOTES[2]}`,
    "  c->>b: 4 つ目",
    `  Note left of c: ${LONG_NOTES[3]}`,
    "  b->>a: 5 つ目",
    "  Note over a,b: 終了",
    "  a->>b: 6 つ目",
    "",
  ].join("\n"),
  sequenceParticipants: [
    "sequenceDiagram",
    `  participant a as ${LONG_NAME}`,
    `  participant b as ${LONG_ID}`,
    "  participant c as 画面",
    "  a->>b: 送信",
    "  b->>c: 表示",
    "",
  ].join("\n"),
  class: [
    "classDiagram",
    `  class LongJa["${LONG_NAME}"] {`,
    "    +render() string",
    "  }",
    `  class ${LONG_ID} {`,
    "    <<interface>>",
    "    +render() string",
    "  }",
    `  class LongEnum["${LONG_NAME}"] {`,
    "    <<enumeration>>",
    "    +WAITING",
    "  }",
    `  class LongKind["${LONG_NAME}"] {`,
    `    <<${LONG_KIND}>>`,
    "    +save() void",
    "  }",
    '  class Short["注文"] {',
    "    +id int",
    "  }",
    '  class ShortInterface["在庫"] {',
    "    <<interface>>",
    "    +id int",
    "  }",
    '  class ShortEnum["状態"] {',
    "    <<enumeration>>",
    "    +WAITING",
    "  }",
    '  class ShortKind["請求"] {',
    `    <<${LONG_KIND}>>`,
    "    +id int",
    "  }",
    `  LongJa --> ${LONG_ID}`,
    "",
  ].join("\n"),
  er: [
    "erDiagram",
    `  long_ja["${LONG_NAME}"] {`,
    "    int id PK",
    "  }",
    `  ${LONG_ID} {`,
    "    int id PK",
    "    int long_id FK",
    "  }",
    '  short["注文"] {',
    "    int id PK",
    "    int long_id FK",
    "  }",
    `  long_ja ||--o{ ${LONG_ID} : has`,
    "",
  ].join("\n"),
  timeline: [
    "timeline",
    "  title 利用者の登録",
    `  ${LONG_NAME} : ${LONG_NAME} : 終了`,
    `  準備 : ${LONG_ID} : 完了`,
    `  ${OTHER_LONG_ID} : 開始`,
    "",
  ].join("\n"),
  gitGraph: [
    "gitGraph",
    `  commit id: "${LONG_NAME}"`,
    `  commit id: "${LONG_ID}"`,
    "  branch feat",
    '  commit id: "追加"',
    "",
  ].join("\n"),
  journey: [
    "journey",
    "  title 利用者の登録",
    "  section 登録",
    `    ${LONG_NAME}: 3: 利用者, 管理者`,
    `    ${LONG_ID}: 4: 利用者`,
    "    完了: 5: 利用者",
    "",
  ].join("\n"),
  block: [
    "block-beta",
    "  columns 2",
    `  a["${LONG_NAME}"]`,
    '  b["処理"]',
    `  c["${LONG_ID}"]`,
    '  d["保存"]',
    "  a --> c",
    "",
  ].join("\n"),
} as const;
