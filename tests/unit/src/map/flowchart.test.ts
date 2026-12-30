import { expect, test } from "vitest";
import { FLOW } from "../../helpers/map.ts";

/** flowchart の読み取りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFlowchart = () => import("../../../../src/map/flowchart.ts");

// 入れ子の subgraph・クラス・ラベル付きの線（正常系）
test("test_parse_flowchart", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(FLOW);
  // 検証
  expect(chart.direction).toBe("LR");
  expect(chart.nodes).toHaveLength(10);
  expect(chart.groups).toHaveLength(4);
  expect(chart.edges).toHaveLength(12);
  expect(chart.problems).toEqual([]);
  const marker = chart.nodes.find((node) => node.id === "marker");
  expect(marker).toMatchObject({
    label: "map のマーカーの読み取り",
    classes: ["step"],
    parent: "read",
  });
  expect(chart.groups.find((group) => group.id === "read")).toMatchObject({
    title: "記法の読み取り",
    parent: "lib",
    direction: "TB",
  });
  expect(chart.nodes.find((node) => node.id === "user")).toMatchObject({
    shape: "stadium",
    classes: ["outside"],
    parent: undefined,
  });
});

// 形状の記法（正常系）
test("test_parse_flowchart_when_shapes", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  const source =
    "flowchart TB\n  A([a])\n  B[(b)]\n  C{c}\n  D((d))\n  E{{e}}\n  F[[f]]\n";
  // 実行
  const chart = parseFlowchart(source);
  // 検証
  expect(chart.nodes.map((node) => node.shape)).toEqual([
    "stadium",
    "cylinder",
    "rhombus",
    "circle",
    "hexagon",
    "subroutine",
  ]);
});

// 連なりと & の線（正常系）
test("test_parse_flowchart_when_chained", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart("flowchart LR\n  A & B --> C --> D\n");
  // 検証
  expect(chart.edges.map((edge) => [edge.from, edge.to])).toEqual([
    ["A", "C"],
    ["B", "C"],
    ["C", "D"],
  ]);
});

// 線の ID と重なり（正常系）
test("test_parse_flowchart_when_edge_ids", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    "flowchart LR\n  A e1@--> C\n  A --> B\n  A --> B\n",
  );
  // 検証
  expect(chart.edges.map((edge) => edge.id)).toEqual(["e1", "A->B", "A->B#2"]);
});

// 読めない行（異常系）
test("test_parse_flowchart_when_unreadable_line", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    "flowchart LR\n  A --> B\n  B --> C\n  A -> B\n  C --> D\n",
  );
  // 検証
  expect(chart.problems).toHaveLength(1);
  expect(chart.problems[0]).toMatchObject({ kind: "map_invalid", line: 3 });
  expect(chart.problems[0]?.message).toContain("-->");
  expect(chart.edges.map((edge) => edge.id)).toEqual(["A->B", "B->C", "C->D"]);
});

// 閉じの無い subgraph（異常系）
test("test_parse_flowchart_when_unclosed_subgraph", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    "flowchart LR\n  subgraph g [グループ]\n    A --> B\n",
  );
  // 検証
  expect(chart.problems).toHaveLength(1);
  expect(chart.problems[0]?.kind).toBe("map_invalid");
  expect(chart.problems[0]?.message).toContain("g");
  expect(chart.groups.map((group) => group.id)).toEqual(["g"]);
});

// click の行のリンク先を読み、関数を指す形を捨てる（正常系）
test("test_parse_flowchart_when_click", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    [
      "flowchart LR",
      "  a --> b --> c",
      '  click a "https://example.com/spec" "説明" _blank',
      '  click b href "./other.md"',
      "  click c callback",
    ].join("\n"),
  );
  // 検証
  expect(chart.links).toEqual({
    a: "https://example.com/spec",
    b: "./other.md",
  });
  expect(chart.problems).toEqual([]);
});

// ラベルとタイトルの文字の参照を文字に戻す（正常系）
test("test_parse_flowchart_when_entity", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    [
      "flowchart TB",
      '  subgraph g["#91;枠#93;"]',
      "    a[#quot;a#quot; #91;b#93;<br>#35;c]",
      "  end",
      "  a -->|x #124; y| b",
    ].join("\n"),
  );
  // 検証
  expect(chart.problems).toEqual([]);
  expect(chart.groups[0]?.title).toBe("[枠]");
  expect(chart.nodes.find((node) => node.id === "a")?.label).toBe(
    '"a" [b]\n#c',
  );
  expect(chart.edges[0]?.label).toBe("x | y");
});

// 名前と番号の参照を戻し、参照でない文字を残す（正常系）
test("test_decode_entities", async () => {
  // 準備
  const { decodeEntities } = await loadFlowchart();
  // 実行
  const text = decodeEntities("#quot;a#quot; #91;b#93; #35;1 #amp; #x; #");
  // 検証
  expect(text).toBe('"a" [b] #1 & #x; #');
});

// 許さないリンク先だけを項目にする（正常系）
test("test_map_link_problems", async () => {
  // 準備
  const { mapLinkProblems } = await loadFlowchart();
  // 実行
  const result = mapLinkProblems({
    links: {
      a: "https://example.com/spec",
      b: "./other.md",
      c: "mailto:a@example.com",
      d: "javascript:alert(1)",
      e: "id:spec#items",
    },
    idLinks: { mode: "resolve", resolveIdLink: undefined },
  });
  // 検証
  expect(result.allowed).toEqual({
    a: "https://example.com/spec",
    b: "./other.md",
    c: "mailto:a@example.com",
  });
  expect(result.problems).toHaveLength(2);
  expect(result.problems.map((problem) => problem.kind)).toEqual([
    "map_invalid_value",
    "map_invalid_value",
  ]);
  for (const [problem, text] of [
    [result.problems[0], "d: javascript:alert(1)"],
    [result.problems[1], "e: id:spec#items"],
  ] as const) {
    expect(problem?.message).toContain(
      "ノードのリンク先に使用できないものがあります。使用できるリンク先は http・https・mailto と相対パスです。このノードはリンクにせずに描いています。",
    );
    expect(problem?.message).toContain(text);
  }
});

// id: のリンク先（正常系）
test("test_map_link_problems_when_id_links", async () => {
  // 準備
  const { mapLinkProblems } = await loadFlowchart();
  const links = { a: "id:SC-1", b: "id:unknown" };
  const resolveIdLink = (href: string) =>
    href.startsWith("id:SC-")
      ? `https://docs.example.com/${href.slice("id:".length)}`
      : undefined;
  // 実行
  const resolved = mapLinkProblems({
    links,
    idLinks: { mode: "resolve", resolveIdLink },
  });
  const skipped = mapLinkProblems({ links, idLinks: { mode: "skip" } });
  // 検証
  expect(resolved.allowed).toEqual({ a: "https://docs.example.com/SC-1" });
  expect(resolved.problems).toHaveLength(1);
  expect(resolved.problems[0]?.message).toContain("b: id:unknown");
  expect(skipped.allowed).toEqual({});
  expect(skipped.problems).toEqual([]);
});

// mermaid の形状の記法を読み取る（正常系）
test("test_parse_flowchart_when_mermaid_shapes", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  const source = [
    "flowchart TB",
    "  L[/入力/]",
    "  M[\\出力\\]",
    "  N[/台形\\]",
    "  O(((終了)))",
    '  P@{ shape: doc, label: "文書" }',
    '  Q@{ shape: cyl, label: "DB" }',
    '  R@{ icon: "fa:user", form: "square", label: "User", pos: "t", h: 60 }',
    '  S["`太字 **cat**`"]',
  ].join("\n");
  // 実行
  const chart = parseFlowchart(source);
  // 検証
  expect(chart.problems).toEqual([]);
  expect(chart.nodes.map((node) => node.shape)).toEqual([
    "lean-r",
    "lean-l",
    "trap-b",
    "dbl-circ",
    "doc",
    "cyl",
    "rect",
    "rect",
  ]);
  expect(chart.nodes.find((node) => node.id === "P")?.label).toBe("文書");
  expect(chart.nodes.find((node) => node.id === "R")?.label).toBe("User");
  expect(chart.nodes.find((node) => node.id === "R")?.icon).toBe("fa:user");
});

// アイコン・画像・円柱・分岐の記法を読み取る（正常系）
test("test_parse_flowchart_when_icon_img_shapes", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  const source = [
    "flowchart LR",
    '  A@{ icon: "fa:database", label: "顧客" }',
    '  B@{ img: "logo.png", label: "ロゴ" }',
    "  C[(保存先)]",
    '  G@{ shape: database, label: "台帳" }',
    '  H@{ shape: db, label: "控え" }',
    "  E{在庫があるか}",
    '  I@{ shape: diamond, label: "承認するか" }',
    '  J@{ shape: decision, label: "再送するか" }',
    '  K@{ shape: question, label: "続けるか" }',
  ].join("\n");
  // 実行
  const chart = parseFlowchart(source);
  const node = (id: string) => chart.nodes.find((item) => item.id === id);
  // 検証
  expect(chart.problems).toEqual([]);
  expect(node("A")).toMatchObject({ icon: "fa:database", shape: "rect" });
  expect(node("B")?.img).toBe("logo.png");
  for (const id of ["C", "G", "H"]) {
    expect(node(id)?.shape).toBe("cyl");
  }
  for (const id of ["E", "I", "J", "K"]) {
    expect(node(id)?.shape).toBe("diam");
  }
});

// 線の端・見えない線・線の長さ・線の属性の行を読み取る（正常系）
test("test_parse_flowchart_when_mermaid_edges", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  const source = [
    "flowchart LR",
    "  A --o B",
    "  A --x C",
    "  D o--o E",
    "  F x--x G",
    "  H ~~~ I",
    "  J ---->|No| K",
    "  J -- No ----> L",
    "  M e1@--> N",
    "  e1@{ animate: true }",
  ].join("\n");
  // 実行
  const chart = parseFlowchart(source);
  const edge = (id: string) => chart.edges.find((item) => item.id === id);
  // 検証
  expect(chart.problems).toEqual([]);
  expect(edge("A->B")?.ends).toEqual({ to: "circle" });
  expect(edge("A->C")?.ends).toEqual({ to: "cross" });
  expect(edge("D->E")?.ends).toEqual({ from: "circle", to: "circle" });
  expect(edge("F->G")?.ends).toEqual({ from: "cross", to: "cross" });
  expect(edge("H->I")?.invisible).toBe(true);
  expect(edge("J->K")).toMatchObject({ length: 3, label: "No" });
  expect(edge("J->L")).toMatchObject({ length: 3, label: "No" });
  expect(edge("e1")).toBeDefined();
});

// style・classDef・class・:::・linkStyle を styles に読み取る（正常系）
test("test_parse_flowchart_when_styles", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  const source = [
    "flowchart LR",
    "  A[要望を受ける] --> B{対応するか}",
    "  B -->|する| C[計画へ記載する]",
    "  B -->|しない| D[理由を返却する]",
    "  B -->|保留| E[後で決める]",
    "  style A fill:#f9f,stroke:#c3c",
    "  classDef warn fill:#ffe08a,stroke:#b8860b",
    "  class D warn",
    "  E:::warn",
    "  linkStyle 1 stroke:#d33",
  ].join("\n");
  // 実行
  const chart = parseFlowchart(source);
  // 検証
  expect(chart.problems).toEqual([]);
  expect(chart.styles.nodes["A"]).toEqual({ fill: "#f9f", stroke: "#c3c" });
  expect(chart.styles.nodes["D"]).toEqual({
    fill: "#ffe08a",
    stroke: "#b8860b",
  });
  expect(chart.styles.nodes["E"]).toEqual({
    fill: "#ffe08a",
    stroke: "#b8860b",
  });
  expect(chart.styles.wires[1]).toEqual({ stroke: "#d33" });
});

// 見出しの行の後ろに ; で続けた文を読み取る（正常系）
test("test_parse_flowchart_when_header_statements", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const one = parseFlowchart("flowchart LR; A-->B");
  const two = parseFlowchart("graph TD; A-->B; B-->C");
  // 検証
  expect(one.direction).toBe("LR");
  expect(one.nodes.map((node) => node.id)).toEqual(["A", "B"]);
  expect(one.edges.map((edge) => edge.id)).toEqual(["A->B"]);
  expect(one.problems).toEqual([]);
  expect(two.direction).toBe("TB");
  expect(two.nodes).toHaveLength(3);
  expect(two.edges.map((edge) => edge.id)).toEqual(["A->B", "B->C"]);
  expect(two.problems).toEqual([]);
});

// 2 行目からの行の中の ; で文を分け、外観の行も読み取る（正常系）
test("test_parse_flowchart_when_semicolon_in_line", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    "flowchart LR\n  A-->B; B-->C; style A fill:#f9f\n",
  );
  // 検証
  expect(chart.edges.map((edge) => edge.id)).toEqual(["A->B", "B->C"]);
  expect(chart.styles.nodes["A"]).toEqual({ fill: "#f9f" });
  expect(chart.problems).toEqual([]);
});

// 文の区切りにしない ;（正常系）
test("test_parse_flowchart_when_semicolon_not_separator", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    [
      "flowchart LR",
      '  A["a;b"] --> B',
      "  C[c;d] --> D",
      "  E -->|e;f| F",
      "  G -- g;h --> H",
      "  I[#quot;i#quot;] --> J",
    ].join("\n"),
  );
  // 検証
  expect(chart.problems).toEqual([]);
  const label = (id: string) =>
    chart.nodes.find((node) => node.id === id)?.label;
  expect(label("A")).toBe("a;b");
  expect(label("C")).toBe("c;d");
  expect(label("I")).toBe('"i"');
  const wire = (id: string) =>
    chart.edges.find((edge) => edge.id === id)?.label;
  expect(wire("E->F")).toBe("e;f");
  expect(wire("G->H")).toBe("g;h");
});

// 1 行の中の読み取れない文（異常系）
test("test_parse_flowchart_when_unreadable_statement", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart("flowchart LR\n  A-->B; C -> D\n");
  // 検証
  expect(chart.problems).toHaveLength(1);
  expect(chart.problems[0]).toMatchObject({ kind: "map_invalid", line: 1 });
  expect(chart.problems[0]?.message).toContain("C -> D");
  expect(chart.problems[0]?.message).toContain("-->");
  expect(chart.edges.map((edge) => edge.id)).toEqual(["A->B"]);
});

// 区切りの ; と区切りにしない ;（正常系）
test("test_split_statements", async () => {
  // 準備
  const { splitStatements } = await loadFlowchart();
  // 実行
  const flow = splitStatements({
    text: 'flowchart LR; A["a;b"]-->B;; C-->|c;d| D #59; E',
    nesting: true,
  });
  const plain = splitStatements({ text: "A --- B; C-->D", nesting: true });
  const labeled = splitStatements({
    text: "A -- x --- B; C-->D",
    nesting: true,
  });
  const sequence = splitStatements({
    text: "A->>B: x#59; y; B->>A: ok",
    nesting: false,
  });
  // 検証
  expect(flow).toEqual(["flowchart LR", 'A["a;b"]-->B', "C-->|c;d| D #59; E"]);
  expect(plain).toEqual(["A --- B", "C-->D"]);
  expect(labeled).toEqual(["A -- x --- B", "C-->D"]);
  expect(sequence).toEqual(["A->>B: x#59; y", "B->>A: ok"]);
});

// ノード・斜めの辺の形状・線・グループの改行（正常系）
test("test_parse_flowchart_when_line_breaks", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  const source = [
    "flowchart LR",
    '  subgraph g["枠の一<br>枠の二"]',
    '    a["名前の一<BR>名前の二"]',
    "    b[/名前の一<br />名前の二/]",
    "  end",
    "  a -->|線の一 <br> 線の二| b",
    "  a -- 線の一</br>線の二 --> b",
  ].join("\n");
  // 実行
  const chart = parseFlowchart(source);
  // 検証
  expect(chart.problems).toEqual([]);
  expect(chart.groups.map((group) => group.title)).toEqual(["枠の一\n枠の二"]);
  expect(chart.nodes.map((node) => node.label)).toEqual([
    "名前の一\n名前の二",
    "名前の一\n名前の二",
  ]);
  expect(chart.edges.map((edge) => edge.label)).toEqual([
    "線の一\n線の二",
    "線の一\n線の二",
  ]);
});

// 矢じりの記号を持たない線（正常系）
test("test_parse_flowchart_when_headless_edges", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  const source = [
    "flowchart LR",
    "  A --- B",
    "  A -.- C",
    "  A === D",
    "  A ---|線| E",
    "  A -. 線 .- F",
    "  A == 線 === G",
    "  A -..- H",
    "  A --o I",
    "  A -.-> J",
    "  A ==> K",
  ].join("\n");
  // 実行
  const chart = parseFlowchart(source);
  // 検証
  expect(chart.problems).toEqual([]);
  expect(chart.edges.map((edge) => edge.arrow)).toEqual([
    "---",
    "-.-",
    "===",
    "---",
    "-.-",
    "===",
    "-.-",
    "---",
    "-.->",
    "==>",
  ]);
  const edge = (id: string) => chart.edges.find((item) => item.id === id);
  expect(edge("A->H")?.length).toBe(2);
  expect(edge("A->I")?.ends).toEqual({ to: "circle" });
});

/** 読み取ったノードの `parent`（ノードが無ければ `"無し"`） */
const parentIn = ({
  chart,
  id,
}: {
  chart: {
    nodes: Array<{ id: string; parent: string | undefined }>;
  };
  id: string;
}): string | undefined => {
  const node = chart.nodes.find((item) => item.id === id);
  return node === undefined ? "無し" : node.parent;
};

// 線の文で先に出たノードも、後の subgraph に入れる（正常系）
test("test_parse_flowchart_when_member_after_edge", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    [
      "flowchart TB",
      "  a --> b",
      "  subgraph g1",
      "    b",
      "  end",
      "  subgraph g2",
      "    c --> a",
      "  end",
      "  b[名前]",
    ].join("\n"),
  );
  // 検証
  expect(chart.problems).toEqual([]);
  expect(chart.nodes.find((node) => node.id === "b")).toMatchObject({
    parent: "g1",
    label: "名前",
  });
  expect(parentIn({ chart, id: "a" })).toBe("g2");
  expect(parentIn({ chart, id: "c" })).toBe("g2");
});

// 先に閉じたグループに入れる（正常系）
test("test_parse_flowchart_when_member_in_two_groups", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const siblings = parseFlowchart(
    "flowchart TB\n  subgraph g1\n    b\n  end\n  subgraph g2\n    b\n  end\n",
  );
  const nested = parseFlowchart(
    "flowchart TB\n  subgraph g1\n    b\n    subgraph g2\n      b\n    end\n  end\n",
  );
  // 検証
  expect(parentIn({ chart: siblings, id: "b" })).toBe("g1");
  expect(parentIn({ chart: nested, id: "b" })).toBe("g2");
});

// グループの ID をノードにせず、記載したグループの中に入れ子にする（正常系）
test("test_parse_flowchart_when_group_id_referred", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    [
      "flowchart TB",
      "  a --> g3",
      "  subgraph g2",
      "    g3",
      "  end",
      "  subgraph g3",
      "    c",
      "  end",
    ].join("\n"),
  );
  // 検証
  expect(parentIn({ chart, id: "g3" })).toBe("無し");
  expect(chart.groups.find((group) => group.id === "g3")?.parent).toBe("g2");
  expect(chart.edges.map((edge) => edge.id)).toEqual(["a->g3"]);
});

// 互いを含むグループと、自分の ID を持つグループは、どれも外に配置する（正常系）
test("test_parse_flowchart_when_groups_circular", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  // 実行
  const chart = parseFlowchart(
    [
      "flowchart TB",
      "  subgraph a",
      "    b",
      "  end",
      "  subgraph b",
      "    a",
      "  end",
      "  subgraph c",
      "    c",
      "  end",
    ].join("\n"),
  );
  // 検証
  expect(chart.groups.map(({ id, parent }) => [id, parent])).toEqual([
    ["a", undefined],
    ["b", undefined],
    ["c", undefined],
  ]);
});

// 入るグループが未定の要素だけを入れる（正常系）
test("test_claim_members", async () => {
  // 準備
  const { claimMembers } = await loadFlowchart();
  const owners = new Map([["b", "g1"]]);
  // 実行
  claimMembers({ owners, group: "g2", members: ["b", "c", "g2"] });
  // 検証
  expect([...owners]).toEqual([
    ["b", "g1"],
    ["c", "g2"],
  ]);
});

// mermaid の全ての形状の名前と、括弧の記号を読み取る（正常系）
test("test_parse_flowchart_when_all_shapes", async () => {
  // 準備
  const { parseFlowchart } = await loadFlowchart();
  const { MERMAID_SHAPES } = await import(
    "../../../../src/map/node-outline.ts"
  );
  const brackets: Record<string, string> = {
    "[A]": "rect",
    "(A)": "rounded",
    "([A])": "stadium",
    "((A))": "circle",
    "(((A)))": "dbl-circ",
    "[[A]]": "fr-rect",
    "[(A)]": "cyl",
    "{{A}}": "hex",
    "{A}": "diam",
    ">A]": "odd",
    "[/A/]": "lean-r",
    "[\\A\\]": "lean-l",
    "[/A\\]": "trap-b",
    "[\\A/]": "trap-t",
  };
  const shapesOf = (shapes: string[]) =>
    parseFlowchart(
      [
        "flowchart LR",
        ...shapes.map((text, i) => `  n${String(i)}${text}`),
      ].join("\n"),
    ).nodes.map((node) => node.shape);
  // 実行・検証
  expect(
    shapesOf(
      MERMAID_SHAPES.map((name) => `@{ shape: ${name}, label: "${name}" }`),
    ),
  ).toEqual([...MERMAID_SHAPES]);
  expect(shapesOf(Object.keys(brackets))).toEqual(Object.values(brackets));
  expect(shapesOf(["@{ shape: no-such-shape }"])).toEqual(["rect"]);
});
