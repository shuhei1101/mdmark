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
  { name: "normal", code: '// 概要（正常系）\ntest("a", () => {});' },
  { name: "abnormal", code: '// 概要（異常系）\ntest("a", () => {});' },
  {
    name: "normal_with_name",
    code: '// 概要（正常系（First））\ntest("a", () => {});',
  },
  {
    name: "abnormal_with_nested_name",
    code: '// 概要（異常系（値（数）・終了コード 1））\ntest("a", () => {});',
  },
  {
    name: "note_before_summary",
    code: '// 注記\n// 概要（正常系）\ntest("a", () => {});',
  },
  {
    name: "block_comment",
    code: '/** 概要（正常系） */\ntest("a", () => {});',
  },
  { name: "it", code: '// 概要（正常系）\nit("a", () => {});' },
  {
    name: "in_describe",
    code: 'describe("a", () => {\n  // 概要（正常系）\n  test("b", () => {});\n});',
  },
])("test_test_comment_rule_when_$name", ({ code }) => {
  // 実行・検証
  expect(lint(code)).toEqual([]);
});

// 直前のコメントの末尾が書式に合わないテストは、書式の違反にする（異常系）
test.each([
  { name: "no_suffix", code: '// 概要\ntest("a", () => {});' },
  { name: "story_name_only", code: '// 概要（First）\ntest("a", () => {});' },
  {
    name: "note_after_summary",
    code: '// 概要（正常系）\n// 注記\ntest("a", () => {});',
  },
  {
    name: "not_parenthesized_name",
    code: '// 概要（異常系・名前）\ntest("a", () => {});',
  },
  { name: "empty_name", code: '// 概要（正常系（））\ntest("a", () => {});' },
  { name: "no_summary", code: '// （正常系）\ntest("a", () => {});' },
  { name: "it_no_suffix", code: '// 概要\nit("a", () => {});' },
  {
    name: "in_describe_no_suffix",
    code: 'describe("a", () => {\n  // 概要\n  test("b", () => {});\n});',
  },
])("test_test_comment_rule_when_$name", ({ code }) => {
  // 実行・検証
  expect(lint(code)).toEqual(["invalidSuffix"]);
});

// 直前の行で終わるコメントが無いテストは、コメントが無い違反にする（異常系）
test.each([
  { name: "no_comment", code: 'test("a", () => {});' },
  {
    name: "blank_line_after_comment",
    code: '// 概要（正常系）\n\ntest("a", () => {});',
  },
  {
    name: "trailing_comment_of_previous_statement",
    code: 'setup(); // 概要（正常系）\ntest("a", () => {});',
  },
])("test_test_comment_rule_when_$name", ({ code }) => {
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
  { name: "describe", code: 'describe("a", () => {});' },
  { name: "hook", code: "beforeEach(() => {});" },
  { name: "hook_of_test", code: "test.beforeEach(() => {});" },
  { name: "method_of_other_object", code: 'pattern.test("a");' },
  { name: "test_in_expression", code: "const result = test(value);" },
])("test_test_comment_rule_when_not_test_$name", ({ code }) => {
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
