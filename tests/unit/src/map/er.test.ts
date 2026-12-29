import { expect, test } from "vitest";
import { ER, ER_DATA } from "../../helpers/map.ts";

/** erDiagram の読み取りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadEr = () => import("../../../../src/map/er.ts");

// モックの ER 図（正常系）
test("test_parse_er_diagram", async () => {
  // 準備
  const { parseErDiagram } = await loadEr();
  // 実行
  const er = parseErDiagram(ER);
  // 検証
  expect(er.tables.map((table) => table.name)).toEqual([
    "顧客",
    "注文",
    "明細",
    "商品",
    "支払い",
  ]);
  expect(er.relations.map((rel) => rel.id)).toEqual([
    "r1",
    "r2",
    "r3",
    "r4",
    "r5",
  ]);
  expect(er.tables[1]?.columns).toHaveLength(8);
  const mail = er.tables[0]?.columns.find((column) => column.name === "メール");
  expect(mail?.keys).toEqual(["UK"]);
  expect(mail?.comment).toBe("ログインに使う");
  expect(er.relations[3]?.dashed).toBe(true);
  expect([
    er.relations[1]?.fromCardinality,
    er.relations[1]?.toCardinality,
  ]).toEqual(["1", "1..n"]);
  expect(er.problems).toEqual([]);
});

// 読めない行（異常系）
test("test_parse_er_diagram_when_unreadable", async () => {
  // 準備
  const { parseErDiagram } = await loadEr();
  // 実行
  const er = parseErDiagram(
    'erDiagram\n  顧客 {\n    int id PK\n  }\n  注文 {\n    int id PK\n  }\n  顧客 -> 注文\n  顧客 ||--o{ 注文 : "注文する"\n',
  );
  // 検証
  expect(er.problems).toHaveLength(1);
  expect(er.problems[0]?.kind).toBe("map_invalid");
  expect(er.problems[0]?.message).toContain("8 行目");
  expect(er.problems[0]?.message).toContain("||--o{");
  expect(er.tables).toHaveLength(2);
  expect(er.relations).toHaveLength(1);
});

// 閉じの無いテーブル（異常系）
test("test_parse_er_diagram_when_unclosed", async () => {
  // 準備
  const { parseErDiagram } = await loadEr();
  // 実行
  const er = parseErDiagram("erDiagram\n  注文 {\n    int id PK\n");
  // 検証
  expect(er.problems).toHaveLength(1);
  expect(er.problems[0]?.kind).toBe("map_invalid");
});

// 3 段の選び方（正常系）
test("test_er_column_for", async () => {
  // 準備
  const { erColumnFor, parseErDiagram } = await loadEr();
  const er = parseErDiagram(
    'erDiagram\n  申請 {\n    int id PK\n    int 承認者ID FK "参照: 社員.ID"\n    int 顧客ID FK\n  }\n  社員 {\n    int ID PK\n  }\n',
  );
  const table = er.tables[0];
  if (!table) throw new Error("テーブルが読めない");
  // 実行・検証
  expect(erColumnFor({ table, other: "社員" })?.name).toBe("承認者ID");
  expect(erColumnFor({ table, other: "顧客" })?.name).toBe("顧客ID");
  expect(erColumnFor({ table, other: "商品" })?.name).toBe("id");
});

// 最短の経路が 2 本（正常系）
test("test_er_fanouts", async () => {
  // 準備
  const { erFanouts, parseErDiagram } = await loadEr();
  const er = parseErDiagram(ER);
  // 実行
  const result = erFanouts({ relations: er.relations, a: "顧客", b: "明細" });
  // 検証
  expect(result?.tables.slice().sort()).toEqual(
    ["商品", "明細", "注文", "顧客"].sort(),
  );
  expect(result?.relations.slice().sort()).toEqual(["r1", "r2", "r3", "r5"]);
  expect(result?.fanouts).toEqual([
    { relation: "r1", from: "顧客", to: "注文" },
    { relation: "r2", from: "注文", to: "明細" },
    { relation: "r3", from: "商品", to: "明細" },
  ]);
});

// つながらない（正常系）
test("test_er_fanouts_when_disconnected", async () => {
  // 準備
  const { erFanouts, parseErDiagram } = await loadEr();
  const er = parseErDiagram(
    "erDiagram\n  A {\n    int id PK\n  }\n  B {\n    int id PK\n  }\n",
  );
  // 実行・検証
  expect(
    erFanouts({ relations: er.relations, a: "A", b: "B" }),
  ).toBeUndefined();
});

// 分類（正常系）
test("test_er_to_flowchart", async () => {
  // 準備
  const { erToFlowchart, parseErDiagram } = await loadEr();
  const { parseMapData } = await import("../../../../src/map/data.ts");
  const er = parseErDiagram(ER);
  const { data } = parseMapData(ER_DATA);
  // 実行
  const chart = erToFlowchart({ er, groups: data.groups });
  // 検証
  expect(chart.nodes).toHaveLength(5);
  expect(chart.groups.map((group) => group.id)).toEqual(["記録"]);
  expect(
    chart.nodes
      .filter((node) => node.parent === "記録")
      .map((node) => node.id)
      .sort(),
  ).toEqual(["支払い", "明細", "注文"].sort());
  expect(chart.edges.map((edge) => edge.id)).toEqual([
    "r1",
    "r2",
    "r3",
    "r4",
    "r5",
  ]);
});

// mermaid の公式の記法の例の ER 図の行を読み取る（正常系）
test("test_parse_er_diagram_when_mermaid_syntax", async () => {
  // 準備
  const { parseErDiagram } = await loadEr();
  const source = [
    "erDiagram",
    "  direction LR",
    '  "This ❤ Unicode"',
    "  CAR 1 to zero or more NAMED-DRIVER : allows",
    '  a["Customer Account"] {',
    "    string email",
    "  }",
    "  subgraph id1 [title 1]",
    "    subgraph inner",
    "      PERSON",
    "    end",
    "  end",
    "  id1x||--||id2 : label",
    "  PERSON:::foo ||--|| CAR : owns",
    "  classDef foo stroke:#f00",
    "  style id2 fill:#f9f",
  ].join("\n");
  // 実行
  const diagram = parseErDiagram(source);
  // 検証
  expect(diagram.problems).toEqual([]);
  expect(diagram.tables.map((table) => table.name)).toContain("This ❤ Unicode");
  const allows = diagram.relations.find(
    (relation) => relation.label === "allows",
  );
  expect(allows).toMatchObject({
    from: "CAR",
    to: "NAMED-DRIVER",
    fromCardinality: "1",
    toCardinality: "0..n",
  });
  expect(diagram.tables.find((table) => table.name === "a")?.label).toBe(
    "Customer Account",
  );
  expect(diagram.groups.find((group) => group.id === "id1")?.title).toBe(
    "title 1",
  );
  expect(diagram.styles.nodes["PERSON"]?.stroke).toBe("#f00");
  expect(diagram.styles.nodes["id2"]?.fill).toBe("#f9f");
});

// 両端の多重度ごとのデータの印の向き（正常系）
test("test_er_packet_direction", async () => {
  // 準備
  const { erPacketDirection, parseErDiagram } = await loadEr();
  const er = parseErDiagram(`erDiagram
  A ||--o{ B : r1
  C }o--|| D : r2
  E |o--|| F : r3
  G }o--|{ H : r4`);
  // 実行
  const directions = er.relations.map(erPacketDirection);
  // 検証
  expect(directions).toEqual(["backward", "forward", "forward", "forward"]);
});

// subgraph の ID を指す関連はテーブルにしない（正常系）
test("test_parse_er_diagram_when_subgraph_relation", async () => {
  // 準備
  const { parseErDiagram } = await loadEr();
  const source = [
    "erDiagram",
    "  subgraph g",
    "    A ||--|| B : r1",
    "  end",
    "  g ||--|| C : r2",
    "  C ||--|| h : r3",
    "  subgraph h",
    "    D",
    "  end",
  ].join("\n");
  // 実行
  const diagram = parseErDiagram(source);
  // 検証
  expect(diagram.problems).toEqual([]);
  expect(diagram.tables.map((table) => table.name)).toEqual([
    "A",
    "B",
    "C",
    "D",
  ]);
  expect(
    diagram.relations.find((relation) => relation.label === "r2")?.from,
  ).toBe("g");
  expect(
    diagram.relations.find((relation) => relation.label === "r3")?.to,
  ).toBe("h");
});

// 別名・関連・subgraph の改行と、名前のまま残す文字（正常系）
test("test_parse_er_diagram_when_line_breaks", async () => {
  // 準備
  const { parseErDiagram } = await loadEr();
  const source = [
    "erDiagram",
    "  subgraph g [枠の一<br>枠の二]",
    '    t["名前の一<br>名前の二"] {',
    '      string 列 "説明の一<br>説明の二"',
    "    }",
    "  end",
    '  "表の一<br>表の二" ||--o{ t : "関連の一<br>関連の二"',
  ].join("\n");
  // 実行
  const er = parseErDiagram(source);
  // 検証
  expect(er.problems).toEqual([]);
  expect(er.tables.map((table) => table.name)).toEqual([
    "t",
    "表の一<br>表の二",
  ]);
  expect(er.tables[0]?.label).toBe("名前の一\n名前の二");
  expect(er.tables[0]?.columns[0]?.comment).toBe("説明の一<br>説明の二");
  expect(er.relations[0]?.label).toBe("関連の一\n関連の二");
  expect(er.groups[0]?.title).toBe("枠の一\n枠の二");
});

// 名前に改行を持つテーブル（正常系）
test("test_er_to_flowchart_when_name_line_breaks", async () => {
  // 準備
  const { parseErDiagram, erToFlowchart } = await loadEr();
  const er = parseErDiagram('erDiagram\n  "表の一<br>表の二"\n');
  // 実行
  const chart = erToFlowchart({ er, groups: {} });
  // 検証
  expect(chart.nodes[0]).toMatchObject({
    id: "表の一<br>表の二",
    label: "表の一\n表の二",
  });
});

// 改行を持つ列のコメント（正常系）
test("test_er_column_notes_when_line_breaks", async () => {
  // 準備
  const { erColumnNotes } = await loadEr();
  const column = (name: string) => ({
    type: "string",
    name,
    keys: [],
    comment: "説明の一<br>説明の二",
  });
  // 実行
  const notes = erColumnNotes({
    table: { name: "t", columns: [column("a"), column("b")] },
    notes: { "t.b": { text: "補足の一\n補足の二" } },
  });
  // 検証
  expect(notes).toEqual({
    a: "説明の一 説明の二",
    b: "補足の一\n補足の二",
  });
});

// 改行を持つテーブルの名前（正常系）
test("test_er_overrides_when_name_line_breaks", async () => {
  // 準備
  const { parseErDiagram, erOverrides } = await loadEr();
  const { estimateTextWidth } = await import("../../../../src/map/layout.ts");
  const columns = "{\n    int id PK\n    string 名前\n  }";
  const er = parseErDiagram(
    `erDiagram\n  a["名前の一<br>名前の二"] ${columns}\n  b["名前"] ${columns}\n`,
  );
  // 実行
  const { overrides, heads } = erOverrides({
    er,
    collapsed: new Set(),
    measureText: estimateTextWidth,
  });
  // 検証
  expect(heads).toEqual({ a: 54, b: 36 });
  expect(
    (overrides["a"]?.size?.h ?? Number.NaN) -
      (overrides["b"]?.size?.h ?? Number.NaN),
  ).toBe(18);
});

// 関連の後の subgraph に記載したテーブルを、先に閉じた subgraph に入れる（正常系）
test("test_parse_er_diagram_when_subgraph_after_relation", async () => {
  // 準備
  const { parseErDiagram } = await loadEr();
  // 実行
  const er = parseErDiagram(
    [
      "erDiagram",
      "  A ||--o{ B : r",
      "  subgraph g1",
      "    A",
      "  end",
      "  subgraph g2",
      "    A ||--|| C : s",
      "  end",
    ].join("\n"),
  );
  // 検証
  expect(er.problems).toEqual([]);
  expect(er.groups.map(({ id, tables }) => [id, tables])).toEqual([
    ["g1", ["A"]],
    ["g2", ["C"]],
  ]);
});

// 関連のラベルを線に写す（正常系）
test("test_er_to_flowchart_when_labels", async () => {
  // 準備
  const { erToFlowchart, parseErDiagram } = await loadEr();
  const er = parseErDiagram(
    'erDiagram\n  A ||--o{ B : "注文する"\n  B ||--|| C : ""\n',
  );
  // 実行
  const chart = erToFlowchart({ er, groups: {} });
  // 検証
  expect(chart.edges.map(({ id, label }) => [id, label])).toEqual([
    ["r1", "注文する"],
    ["r2", undefined],
  ]);
});

// 改行を持たない長いテーブルの名前（正常系）
test("test_er_overrides_when_long_name", async () => {
  // 準備
  const { parseErDiagram, erOverrides } = await loadEr();
  const { estimateTextWidth } = await import("../../../../src/map/layout.ts");
  const columns = "{\n    int id PK\n  }";
  const er = parseErDiagram(
    `erDiagram\n  a["名前"] ${columns}\n  b["${"長い名前".repeat(10)}"] ${columns}\n`,
  );
  // 実行
  const { overrides, heads, nameLines } = erOverrides({
    er,
    collapsed: new Set(),
    measureText: estimateTextWidth,
    nameLines: { b: 3 },
  });
  // 検証
  expect(heads).toEqual({ a: 36, b: 72 });
  expect(nameLines).toEqual({ a: 1, b: 3 });
  expect(
    (overrides["b"]?.size?.h ?? Number.NaN) -
      (overrides["a"]?.size?.h ?? Number.NaN),
  ).toBe(36);
});
