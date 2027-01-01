import { Linter } from "eslint";
import { expect, test } from "vitest";
import { testCommentRule } from "../../../scripts/test-comment-rule.ts";

/** 規則を適用し、違反の種類を行の順に返却する */
const lint = (code: string): (string | undefined)[] =>
  new Linter()
    .verify(code, [
      {
        plugins: { local: { rules: { "test-comment": testCommentRule } } },
        rules: { "local/test-comment": "error" },
      },
    ])
    .map(({ messageId, message }) => messageId ?? message);

// 直前のコメントの末尾が書式に合うテストは、違反にしない（正常系）
test.each([
  ["normal", '// 概要（正常系）\ntest("a", () => {});'],
  ["abnormal", '// 概要（異常系）\ntest("a", () => {});'],
  ["normal_with_name", '// 概要（正常系（First））\ntest("a", () => {});'],
  [
    "abnormal_with_nested_name",
    '// 概要（異常系（値（数）・終了コード 1））\ntest("a", () => {});',
  ],
  ["note_before_summary", '// 注記\n// 概要（正常系）\ntest("a", () => {});'],
  ["block_comment", '/** 概要（正常系） */\ntest("a", () => {});'],
  ["it", '// 概要（正常系）\nit("a", () => {});'],
  [
    "in_describe",
    'describe("a", () => {\n  // 概要（正常系）\n  test("b", () => {});\n});',
  ],
])("test_test_comment_rule_when_%s", (_, code) => {
  // 実行・検証
  expect(lint(code)).toEqual([]);
});

// 直前のコメントの末尾が書式に合わないテストは、書式の違反にする（異常系）
test.each([
  ["no_suffix", '// 概要\ntest("a", () => {});'],
  ["story_name_only", '// 概要（First）\ntest("a", () => {});'],
  ["note_after_summary", '// 概要（正常系）\n// 注記\ntest("a", () => {});'],
  ["not_parenthesized_name", '// 概要（異常系・名前）\ntest("a", () => {});'],
  ["empty_name", '// 概要（正常系（））\ntest("a", () => {});'],
  ["no_summary", '// （正常系）\ntest("a", () => {});'],
  ["it_no_suffix", '// 概要\nit("a", () => {});'],
  [
    "in_describe_no_suffix",
    'describe("a", () => {\n  // 概要\n  test("b", () => {});\n});',
  ],
])("test_test_comment_rule_when_%s", (_, code) => {
  // 実行・検証
  expect(lint(code)).toEqual(["invalidSuffix"]);
});

// 直前の行で終わるコメントが無いテストは、コメントが無い違反にする（異常系）
test.each([
  ["no_comment", 'test("a", () => {});'],
  ["blank_line_after_comment", '// 概要（正常系）\n\ntest("a", () => {});'],
  [
    "trailing_comment_of_previous_statement",
    'setup(); // 概要（正常系）\ntest("a", () => {});',
  ],
])("test_test_comment_rule_when_%s", (_, code) => {
  // 実行・検証
  expect(lint(code)).toEqual(["missing"]);
});

// 呼び出しが入れ子になるテストも、同じ条件で検査する（正常系）
test.each([
  "test.each([1])",
  "test.skipIf(true)",
  "test.runIf(true)",
  "test.skip",
  "it.each([1])",
])("test_test_comment_rule_when_chained_call_%s", (callee) => {
  // 実行・検証
  expect(lint(`// 概要（正常系）\n${callee}("a", () => {});`)).toEqual([]);
  expect(lint(`// 概要\n${callee}("a", () => {});`)).toEqual(["invalidSuffix"]);
  expect(lint(`${callee}("a", () => {});`)).toEqual(["missing"]);
});

// テストの呼び出しではない文は、コメントが無くても違反にしない（正常系）
test.each([
  ["describe", 'describe("a", () => {});'],
  ["hook", "beforeEach(() => {});"],
  ["hook_of_test", "test.beforeEach(() => {});"],
  ["method_of_other_object", 'pattern.test("a");'],
  ["test_in_expression", "const result = test(value);"],
])("test_test_comment_rule_when_not_test_%s", (_, code) => {
  // 実行・検証
  expect(lint(code)).toEqual([]);
});

// 複数のテストの違反を、テストごとに報告する（異常系）
test("test_test_comment_rule_when_multiple_tests", () => {
  // 準備
  const code = [
    'test("a", () => {});',
    "// 概要",
    'test("b", () => {});',
    "// 概要（正常系）",
    'test("c", () => {});',
  ].join("\n");
  // 実行・検証
  expect(lint(code)).toEqual(["missing", "invalidSuffix"]);
});
