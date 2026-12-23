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
const rowsOf = async (source: string) => {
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
  });
  return { sequence, ...result };
};

// 参加者の名前の行の数（正常系）
test("test_sequence_rows_when_head_lines", async () => {
  // 準備・実行
  const broken = await rowsOf(
    "sequenceDiagram\n  participant a as 画面\n  participant b as 一<br>二<br>三\n  a->>b: 送る\n",
  );
  const long = await rowsOf(
    "sequenceDiagram\n  participant a as 改行を持たない長い名前の参加者\n  a->>a: 送る\n",
  );
  // 検証
  expect(broken.headRows).toBe(2);
  expect(long.headRows).toBe(0);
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
    noteWidthOf: () => 200,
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
    noteWidthOf: () => 200,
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
