import { expect, test } from "vitest";
import { SEQUENCE } from "../../helpers/map.ts";

/** シーケンス図の行を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadRows = () => import("../../../../src/map/sequence-rows.ts");
const loadSequence = () => import("../../../../src/map/sequence.ts");

/** 見せ方で行を決める */
const rows = async (view: {
  order?: string[];
  collapsed?: number[];
  entered?: number;
}) => {
  const { sequenceRows } = await loadRows();
  const { parseSequence } = await loadSequence();
  const sequence = parseSequence(SEQUENCE);
  return sequenceRows({
    sequence,
    view: {
      order: view.order ?? sequence.participants.map((item) => item.id),
      collapsed: view.collapsed ?? [],
      entered: view.entered,
    },
  });
};

// 全体（正常系）
test("test_sequence_rows", async () => {
  // 準備・実行
  const result = await rows({});
  // 検証
  expect(result.rows.filter((row) => row.kind === "message")).toHaveLength(7);
  expect(result.participants).toEqual([
    "user",
    "mount",
    "marker",
    "mermaid",
    "layout",
  ]);
});

// 閉じたブロック（正常系）
test("test_sequence_rows_when_collapsed", async () => {
  // 準備・実行
  const result = await rows({ collapsed: [2] });
  // 検証
  expect(result.rows.filter((row) => row.kind === "message")).toHaveLength(3);
  const closed = result.rows.filter((row) => row.kind === "collapsed");
  expect(closed).toHaveLength(1);
  expect(closed[0]).toMatchObject({ fragment: 2, count: 4 });
});

// 中だけを描く（正常系）
test("test_sequence_rows_when_entered", async () => {
  // 準備・実行
  const result = await rows({ entered: 1 });
  // 検証
  expect(result.rows.filter((row) => row.kind === "message")).toHaveLength(5);
  expect(result.participants).toEqual(["mount", "marker", "mermaid", "layout"]);
});

// 並び順（正常系）
test("test_sequence_rows_when_reordered", async () => {
  // 準備・実行
  const result = await rows({
    order: ["user", "layout", "mount", "marker", "mermaid"],
  });
  // 検証
  expect(result.participants).toEqual([
    "user",
    "layout",
    "mount",
    "marker",
    "mermaid",
  ]);
});

/** Mermaid を読み取り、全体の行を返却する */
const rowsOf = async (
  ...[source, participantLines]: [
    source: string,
    participantLines?: Record<string, number>,
  ]
) => {
  const { sequenceRows } = await loadRows();
  const { parseSequence } = await loadSequence();
  const sequence = parseSequence(source);
  const result = sequenceRows({
    sequence,
    view: {
      order: sequence.participants.map((item) => item.id),
      collapsed: [],
      entered: undefined,
    },
    ...(participantLines === undefined ? {} : { participantLines }),
  });
  return { sequence, ...result };
};

// 参加者の名前の行の数（正常系）
test("test_sequence_rows_when_head_lines", async () => {
  // 準備・実行
  const broken = await rowsOf(
    "sequenceDiagram\n  participant a as 画面\n  participant b as 一<br>二<br>三\n  a->>b: 送る\n",
  );
  const short = await rowsOf(
    "sequenceDiagram\n  participant a as 画面\n  a->>a: 送る\n",
  );
  // 検証
  expect(broken.headRows).toBe(2);
  expect(short.headRows).toBe(0);
});

// 改行を持たない長い名前（正常系）
test("test_sequence_rows_when_long_participant", async () => {
  // 準備: 13px の全角 16 文字は 208px で、107px の幅では 2 行
  const source = `sequenceDiagram\n  participant a as 画面\n  participant b as ${"名".repeat(16)}\n  a->>b: 送る\n`;
  // 実行
  const estimated = await rowsOf(source);
  const measured = await rowsOf(source, { b: 3 });
  // 検証
  expect(estimated.headRows).toBe(1);
  expect(measured.headRows).toBe(2);
});

// 1 行の文字のみの図（正常系）
test("test_sequence_row_tops", async () => {
  // 準備
  const { sequenceRowTops } = await loadRows();
  const { sequence, rows: shown } = await rowsOf(SEQUENCE);
  // 実行
  const tops = sequenceRowTops({
    sequence,
    rows: shown,
    firstY: 116,
    rowH: 52,
    noteLinesOf: () => 1,
  });
  // 検証
  expect(tops).toEqual(shown.map((...[, index]) => 116 + index * 52));
});

// 改行を持つメッセージ・ノート・ブロック・区切り（正常系）
test("test_sequence_row_tops_when_line_breaks", async () => {
  // 準備
  const { sequenceRowTops } = await loadRows();
  const { sequence, rows: shown } = await rowsOf(
    [
      "sequenceDiagram",
      "  a->>b: 一",
      "  a->>b: 文の一<br>文の二",
      "  Note over a,b: 注の一<br>注の二",
      "  a->>b: 二",
      "  alt 条件の一<br>条件の二",
      "    a->>b: 三",
      "  else 別の一<br>別の二",
      "    a->>b: 四",
      "  end",
    ].join("\n"),
  );
  // 実行
  const tops = sequenceRowTops({
    sequence,
    rows: shown,
    firstY: 116,
    rowH: 52,
    noteLinesOf: () => 2,
  });
  // 検証
  const steps = tops.slice(1).map((...[top, index]) => ({
    kind: shown[index + 1]?.kind,
    step: top - (tops[index] ?? Number.NaN),
  }));
  expect(tops[0]).toBe(116);
  expect(steps).toEqual([
    { kind: "message", step: 52 + 16.5 },
    { kind: "gap", step: 52 },
    { kind: "note", step: 52 },
    { kind: "message", step: 52 + 18 },
    { kind: "gap", step: 52 },
    { kind: "fragment", step: 52 },
    { kind: "message", step: 52 + 18 },
    { kind: "gap", step: 52 },
    { kind: "section", step: 52 },
    { kind: "message", step: 52 + 18 },
  ]);
});

// 改行を持たない長いノート（正常系）
test("test_sequence_row_tops_when_long_note", async () => {
  // 準備
  const { sequenceRowTops } = await loadRows();
  const { sequence, rows: shown } = await rowsOf(
    "sequenceDiagram\n  a->>b: 一\n  Note over a,b: 長いノート\n  a->>b: 二\n",
  );
  // 実行
  const topsWith = (lines: number) =>
    sequenceRowTops({
      sequence,
      rows: shown,
      firstY: 116,
      rowH: 52,
      noteLinesOf: () => lines,
    });
  const tops = topsWith(3);
  // 検証
  const at = shown.findIndex((row) => row.kind === "note");
  expect(tops.slice(0, at + 1)).toEqual(topsWith(1).slice(0, at + 1));
  expect((tops[at + 1] ?? 0) - (tops[at] ?? 0)).toBe(52 + 36);
});

// ノートの見積もりと測った行の数（正常系）
test("test_note_line_count", async () => {
  // 準備
  const { noteLineCount } = await loadRows();
  const count = ({ text, drawn }: { text: string; drawn?: number }) =>
    noteLineCount({
      note: { of: ["a"], placement: "over", text, after: 0 },
      width: 100,
      drawn,
    });
  // 実行・検証
  expect(count({ text: "短い" })).toBe(1);
  expect(count({ text: "長".repeat(20) })).toBeGreaterThanOrEqual(2);
  expect(count({ text: "長".repeat(20), drawn: 4 })).toBe(4);
});
