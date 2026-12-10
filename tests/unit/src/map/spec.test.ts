import { expect, test } from "vitest";

/** 設定と印の引数の型・検査を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadSpec = () => import("../../../../src/map/spec.ts");

// 全てのキー（正常系）
test("test_parse_map_args", async () => {
  // 準備
  const { parseMapArgs } = await loadSpec();
  // 実行
  const result = parseMapArgs(
    '{"title": "全体", "focus": "read", "collapse": {"open": false}}',
  );
  // 検証
  expect(result.args).toEqual({
    title: "全体",
    focus: "read",
    collapse: { open: false, title: undefined },
  });
  expect(result.problems).toEqual([]);
  expect(result.unknownKeys).toEqual([]);
});

// 引数なし（正常系）
test("test_parse_map_args_when_empty", async () => {
  // 準備
  const { parseMapArgs } = await loadSpec();
  // 実行
  const result = parseMapArgs("");
  // 検証
  expect(result.args).toEqual({});
  expect(result.normalized).toBe("{}");
});

// 知らないキー（正常系）
test("test_parse_map_args_when_unknown_key", async () => {
  // 準備
  const { parseMapArgs } = await loadSpec();
  // 実行
  const result = parseMapArgs('{"title": "全体", "mdoe": 1}');
  // 検証
  expect(result.unknownKeys).toEqual(["mdoe"]);
  expect(result.problems).toEqual([]);
  expect(result.normalized).toBe('{"title":"全体"}');
});

// JSON として読めない（異常系）
test("test_parse_map_args_when_not_json", async () => {
  // 準備
  const { parseMapArgs } = await loadSpec();
  // 実行
  const result = parseMapArgs("{title: 全体}");
  // 検証
  expect(result.problems.map((problem) => problem.kind)).toEqual([
    "map_invalid_value",
  ]);
  expect(result.args).toEqual({});
});

// 型の合わない値（異常系）
test("test_parse_map_args_when_wrong_type", async () => {
  // 準備
  const { parseMapArgs } = await loadSpec();
  // 実行
  const result = parseMapArgs('{"collapse": "abc"}');
  // 検証
  expect(result.problems.map((problem) => problem.kind)).toEqual([
    "map_invalid_value",
  ]);
  expect(result.args.collapse).toBeUndefined();
});

// 廃止したキー（正常系）
test("test_parse_map_args_when_retired", async () => {
  // 準備
  const { parseMapArgs } = await loadSpec();
  // 実行
  const result = parseMapArgs(
    '{"title": "再生", "play": "autoplay", "interval": 3}',
  );
  // 検証
  expect(result.problems.map((problem) => problem.kind)).toEqual([
    "map_retired_key",
  ]);
  expect(result.problems[0]?.message).toContain("play・interval");
  expect(result.problems[0]?.message).toContain("mdmark upgrade");
  expect(result.unknownKeys).toEqual([]);
  expect(result.normalized).toBe('{"title":"再生"}');
});

// マインドマップの配置（正常系）
test("test_parse_map_args_when_arrange", async () => {
  // 準備
  const { parseMapArgs } = await loadSpec();
  // 実行
  const result = parseMapArgs('{"arrange": "radial"}');
  // 検証
  expect(result.args.arrange).toBe("radial");
  expect(result.problems).toEqual([]);
  expect(result.unknownKeys).toEqual([]);
  expect(result.normalized).toBe('{"arrange":"radial"}');
});

// 知らない配置の値（異常系）
test("test_parse_map_args_when_arrange_unknown", async () => {
  // 準備
  const { parseMapArgs } = await loadSpec();
  // 実行
  const result = parseMapArgs('{"arrange": "tree"}');
  // 検証
  expect(result.problems.map((problem) => problem.kind)).toEqual([
    "map_invalid_value",
  ]);
  const message = result.problems[0]?.message ?? "";
  expect(message).toContain("tree");
  expect(message).toContain("tidy");
  expect(message).toContain("radial");
  expect(result.args.arrange).toBeUndefined();
  expect(result.normalized ?? "").not.toContain("arrange");
});
