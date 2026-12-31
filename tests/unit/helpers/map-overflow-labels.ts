/** 図の外へはみ出す長さのラベル */
const OVERFLOW_TEXT =
  "申し込みの内容と本人の確認の書類を照合してから次の担当の窓口へ渡して控えを保存する処理";

/** 図の外へはみ出すラベルを持つ map の図の見本 */
export const MAP_OVERFLOW_LABELS = {
  /** 右へはみ出す 1 本の線 */
  wire: `flowchart TD
  a1[甲] -->|${OVERFLOW_TEXT}| a2[乙]
`,
  /** 左右へはみ出す分岐 */
  branch: `flowchart TD
  a1[甲] -->|${OVERFLOW_TEXT}| a2[乙]
  a1 -->|${OVERFLOW_TEXT}| a3[丙]
`,
  /** 右へはみ出す、1 本にまとめた往復の線 */
  roundTrip: `flowchart TD
  a1[甲] -->|${OVERFLOW_TEXT}| a2[乙]
  a2 -->|控えを返却する処理| a1
`,
  /** 右へはみ出す状態遷移図 */
  state: `stateDiagram-v2
  s1 --> s2: ${OVERFLOW_TEXT}
`,
  /** 右へはみ出す C4 図 */
  c4: `C4Context
  Person(p, "利用者")
  System(s, "受付")
  Rel(p, s, "${OVERFLOW_TEXT}")
`,
  /** 左へはみ出すシーケンス図 */
  sequence: `sequenceDiagram
  participant A as 甲
  participant B as 乙
  A->>B: ${OVERFLOW_TEXT}
`,
  /** 左へはみ出すブロック図 */
  block: `block-beta
  columns 3
  a["甲"] space b["乙"]
  a -- "${OVERFLOW_TEXT}" --> b
`,
  /** 上と左右へはみ出す 12 本の分岐 */
  manyBranches: `flowchart TD
${Array.from({ length: 12 }, (...[, index]) => `  a1[甲] -->|${OVERFLOW_TEXT.repeat(3)}| b${String(index + 1)}[受付 ${String(index + 1)}]`).join("\n")}
`,
} as const;
