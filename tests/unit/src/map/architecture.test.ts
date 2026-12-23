import { expect, test } from "vitest";
import { ARCH } from "../../helpers/map.ts";

/** architecture-beta の読み取りを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadArch = () => import("../../../../src/map/architecture.ts");

// モックのアーキテクチャ図（正常系）
test("test_parse_architecture", async () => {
  // 準備
  const { parseArchitecture } = await loadArch();
  // 実行
  const diagram = parseArchitecture(ARCH);
  // 検証
  expect(diagram.groups).toHaveLength(2);
  expect(diagram.groups.find((item) => item.id === "app")?.parent).toBe(
    "cloud",
  );
  expect(diagram.services.filter((item) => !item.junction)).toHaveLength(6);
  expect(diagram.services.filter((item) => item.junction)).toHaveLength(1);
  expect(diagram.edges.map((item) => item.id)).toEqual([
    "r1",
    "r2",
    "r3",
    "r4",
    "r5",
    "r6",
  ]);
  const edge = (id: string) => diagram.edges.find((item) => item.id === id);
  expect(edge("r1")?.head).toBe("end");
  expect([edge("r3")?.fromSide, edge("r3")?.toSide]).toEqual(["bottom", "top"]);
  expect(edge("r4")?.fromGroup).toBe(true);
  expect(diagram.problems).toEqual([]);
});

// 読めない行（異常系）
test("test_parse_architecture_when_unreadable", async () => {
  // 準備
  const { parseArchitecture } = await loadArch();
  // 実行
  const diagram = parseArchitecture(
    "architecture-beta\n  service web(internet)[ブラウザ]\n  service cdn(cloud)[配信網]\n  web:X --> L:cdn\n",
  );
  // 検証
  expect(diagram.problems).toHaveLength(1);
  expect(diagram.problems[0]?.kind).toBe("map_invalid");
  expect(diagram.problems[0]?.line).toBe(3);
});

// 段と並び（正常系）
test("test_architecture_to_flowchart", async () => {
  // 準備
  const { parseArchitecture, architectureToFlowchart } = await loadArch();
  // 実行
  const { chart, overrides } = architectureToFlowchart(parseArchitecture(ARCH));
  // 検証
  expect(overrides["r3"]?.rankless).toBe(true);
  expect(overrides["worker"]?.align).toBe("api");
  expect(overrides["worker"]?.order ?? 0).toBeGreaterThan(
    overrides["api"]?.order ?? 0,
  );
  expect(chart.edges.find((item) => item.id === "r1")?.from).toBe("web");
  expect(overrides["hub"]?.size).toEqual({ w: 16, h: 16 });
});

// mermaid の公式の記法の例の align と接頭辞のアイコンを読み取る（正常系）
test("test_parse_architecture_when_mermaid_syntax", async () => {
  // 準備
  const { parseArchitecture } = await loadArch();
  const source = [
    "architecture-beta",
    "  group api(logos:aws-lambda)[API]",
    "  service db(logos:aws-aurora)[Database] in api",
    "  service s1(server)[S1]",
    "  align row db s1",
  ].join("\n");
  // 実行
  const diagram = parseArchitecture(source);
  const db = diagram.services.find((service) => service.id === "db");
  // 検証
  expect(diagram.problems).toEqual([]);
  expect(db).toMatchObject({ parent: "api", icon: "logos:aws-aurora" });
  expect(diagram.aligns).toContainEqual({ axis: "row", ids: ["db", "s1"] });
});

// 対応表に無い外部のアイコン集の名前（異常系）
test("test_parse_architecture_when_unknown_icon", async () => {
  // 準備
  const { parseArchitecture } = await loadArch();
  const source = [
    "architecture-beta",
    "  service fn(logos:aws-lambda)[関数]",
    "  service x(logos:no-such-icon)[外部]",
    "  service y(logos:no-such-icon)[外部 2]",
  ].join("\n");
  // 実行
  const diagram = parseArchitecture(source);
  const unknown = diagram.problems.filter(
    (problem) => problem.kind === "map_unknown_icon",
  );
  // 検証
  expect(unknown).toHaveLength(1);
  expect(unknown[0]?.message).toContain("logos:no-such-icon");
  expect(
    diagram.problems.some((problem) =>
      problem.message.includes("logos:aws-lambda"),
    ),
  ).toBe(false);
});

// group と service の改行（正常系）
test("test_parse_architecture_when_line_breaks", async () => {
  // 準備
  const { parseArchitecture } = await loadArch();
  // 実行
  const diagram = parseArchitecture(
    [
      "architecture-beta",
      "  group g(cloud)[枠の一<br>枠の二]",
      "  service s(server)[名前の一<br/>名前の二] in g",
    ].join("\n"),
  );
  // 検証
  expect(diagram.problems).toEqual([]);
  expect(diagram.groups[0]?.title).toBe("枠の一\n枠の二");
  expect(diagram.services[0]?.label).toBe("名前の一\n名前の二");
});

// 引用符で囲んだ名前（正常系）
test("test_parse_architecture_when_quoted_title", async () => {
  // 準備
  const { parseArchitecture } = await loadArch();
  // 実行
  const diagram = parseArchitecture(
    [
      "architecture-beta",
      '  group g(cloud)["公開 [外部]"]',
      "  service a(server)['受付 係'] in g",
      '  service b(server)[""]',
    ].join("\n"),
  );
  // 検証
  expect(diagram.problems).toEqual([]);
  expect(diagram.groups[0]?.title).toBe("公開 [外部]");
  expect(diagram.services.map(({ label }) => label)).toEqual(["受付 係", ""]);
  expect(diagram.services[0]?.parent).toBe("g");
});

// 名前の一部のみを囲む引用符（正常系）
test("test_parse_architecture_when_partly_quoted", async () => {
  // 準備
  const { parseArchitecture } = await loadArch();
  // 実行
  const diagram = parseArchitecture(
    [
      "architecture-beta",
      '  service a(server)["A" (旧)]',
      "  service b(server)['a' と 'b']",
    ].join("\n"),
  );
  // 検証
  expect(diagram.problems).toEqual([]);
  expect(diagram.services.map(({ label }) => label)).toEqual([
    '"A" (旧)',
    "'a' と 'b'",
  ]);
});

// 閉じる引用符の無い名前（異常系）
test("test_parse_architecture_when_unclosed_quote", async () => {
  // 準備
  const { parseArchitecture } = await loadArch();
  // 実行
  const diagram = parseArchitecture(
    [
      "architecture-beta",
      '  service a(server)["受付]',
      "  service b(server)['受付\"]",
    ].join("\n"),
  );
  // 検証
  expect(diagram.problems.map(({ kind }) => kind)).toEqual([
    "map_invalid",
    "map_invalid",
  ]);
  expect(diagram.services).toEqual([]);
});
