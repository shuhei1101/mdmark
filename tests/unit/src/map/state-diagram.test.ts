import { expect, test } from "vitest";
import { STATE } from "../../helpers/map.ts";

/** stateDiagram の読み取りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadState = () => import("../../../../src/map/state-diagram.ts");

// モックの状態遷移図（正常系）
test("test_parse_state_diagram", async () => {
  // 準備
  const { parseStateDiagram } = await loadState();
  // 実行
  const diagram = parseStateDiagram(STATE);
  // 検証
  expect(diagram.transitions).toHaveLength(13);
  expect(diagram.transitions[0]?.id).toBe("t1");
  expect(diagram.transitions[12]?.id).toBe("t13");
  expect(diagram.composites.map((item) => item.id)).toEqual(["実行中", "保留"]);
  expect(diagram.notes).toHaveLength(1);
  expect(diagram.states.filter((item) => item.kind === "choice")).toHaveLength(
    1,
  );
  const byId = new Map(diagram.states.map((item) => [item.id, item]));
  expect(byId.get("s1")?.label).toBe("差し戻しの理由を確認する");
  expect(byId.get("処理")?.parent).toBe("実行中");
  expect(byId.get("準備")?.parent).toBe("実行中");
  expect(diagram.problems).toEqual([]);
});

// 閉じの無い入れ子の状態（異常系）
test("test_parse_state_diagram_when_unclosed", async () => {
  // 準備
  const { parseStateDiagram } = await loadState();
  // 実行
  const diagram = parseStateDiagram(
    "stateDiagram-v2\n  [*] --> 実行中\n  state 実行中 {\n    [*] --> 処理\n",
  );
  // 検証
  expect(diagram.problems).toHaveLength(1);
  expect(diagram.problems[0]?.kind).toBe("map_invalid");
});

// 付け替えと補い（正常系）
test("test_state_to_flowchart", async () => {
  // 準備
  const { parseStateDiagram, stateToFlowchart } = await loadState();
  const diagram = parseStateDiagram(STATE);
  // 実行
  const { chart, loops } = stateToFlowchart(diagram);
  // 検証
  const edge = (id: string) => chart.edges.find((item) => item.id === id);
  expect(edge("t5")?.to).toBe("start_実行中");
  expect(edge("t12")?.to).toBe("start_保留");
  expect(edge("t13")?.from).toBe("end_保留");
  const parents = new Map(chart.nodes.map((node) => [node.id, node.parent]));
  expect(parents.get("start_保留")).toBe("保留");
  expect(parents.get("end_保留")).toBe("保留");
  expect(loops.map((item) => item.id)).toEqual(["t2"]);
  expect(edge("t2")).toBeUndefined();
  expect(chart.edges.filter((item) => item.id.startsWith("n"))).toHaveLength(1);
});

// mermaid の公式の記法の例の状態遷移図の行を読み取る（正常系）
test("test_parse_state_diagram_when_mermaid_syntax", async () => {
  // 準備
  const { parseStateDiagram } = await loadState();
  const source = [
    "stateDiagram-v2",
    "  s2 : This is a state description",
    "  state fork_state <<fork>>",
    "  [*] --> fork_state",
    "  fork_state --> s2",
    "  note right of s2",
    "    Important information!",
    "    second line.",
    "  end note",
    "  state Active {",
    "    A --> B",
    "    --",
    "    C --> D",
    "  }",
    "  Crash:::bad --> [*]",
    "  classDef bad fill:#f00,color:#fff",
  ].join("\n");
  // 実行
  const diagram = parseStateDiagram(source);
  const state = (id: string) => diagram.states.find((one) => one.id === id);
  // 検証
  expect(diagram.problems).toEqual([]);
  expect(state("s2")?.label).toBe("This is a state description");
  expect(diagram.notes.find((note) => note.of === "s2")?.text).toBe(
    "Important information!\nsecond line.",
  );
  expect(state("fork_state")?.kind).toBe("fork");
  const regions = diagram.composites.filter(
    (composite) => composite.parent === "Active",
  );
  expect(regions).toHaveLength(2);
  expect(diagram.styles.nodes["Crash"]).toEqual({
    fill: "#f00",
    color: "#fff",
  });
});

// 名前・説明・遷移・ノート・入れ子の状態の改行（正常系）
test("test_parse_state_diagram_when_line_breaks", async () => {
  // 準備
  const { parseStateDiagram } = await loadState();
  const source = [
    "stateDiagram-v2",
    '  state "名前の一<br>名前の二" as s1',
    "  s2 : 説明の一<br/>説明の二",
    "  s1 --> s2 : 遷移の一<br>遷移の二",
    "  note right of s1 : 注の一<br>注の二",
    '  state "枠の一<br>枠の二" as g {',
    "    s3",
    "  }",
  ].join("\n");
  // 実行
  const diagram = parseStateDiagram(source);
  // 検証
  const labelOf = (id: string) =>
    diagram.states.find((state) => state.id === id)?.label;
  expect(diagram.problems).toEqual([]);
  expect(labelOf("s1")).toBe("名前の一\n名前の二");
  expect(labelOf("s2")).toBe("説明の一\n説明の二");
  expect(diagram.transitions[0]?.label).toBe("遷移の一\n遷移の二");
  expect(diagram.notes[0]?.text).toBe("注の一\n注の二");
  expect(diagram.composites[0]?.title).toBe("枠の一\n枠の二");
});

// 改行を持つ同じ状態への遷移のラベル（正常系）
test("test_state_part_inputs_when_loop_label_lines", async () => {
  // 準備
  const { parseStateDiagram, stateToFlowchart, statePartInputs } =
    await loadState();
  const diagram = parseStateDiagram(
    [
      "stateDiagram-v2",
      "  s1 --> s1 : 保存する",
      "  s2 --> s2 : 遷移の一<br>遷移の二",
    ].join("\n"),
  );
  // 実行
  const { overrides } = statePartInputs(stateToFlowchart(diagram));
  // 検証
  expect(overrides["s1"]?.above).toBe(56);
  expect(overrides["s2"]?.above).toBe(72);
});

// 遷移で先に出た状態も後の入れ子の状態に入れ、外の記載では変えない（正常系）
test("test_parse_state_diagram_when_composite_after_transition", async () => {
  // 準備
  const { parseStateDiagram } = await loadState();
  // 実行
  const diagram = parseStateDiagram(
    [
      "stateDiagram-v2",
      "  a --> b",
      "  state s1 {",
      "    b --> c",
      "  }",
      "  c",
      "  state s2 {",
      "    b --> d",
      '    state "名前" as a',
      "  }",
      "  state s3 {",
      "    e",
      "    --",
      "    c",
      "  }",
      "  c",
    ].join("\n"),
  );
  // 検証
  expect(diagram.problems).toEqual([]);
  expect(
    Object.fromEntries(diagram.states.map(({ id, parent }) => [id, parent])),
  ).toEqual({
    a: "s2",
    b: "s2",
    c: "s3__region2",
    d: "s2",
    e: "s3__region1",
  });
});
