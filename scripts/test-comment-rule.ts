import type { Rule } from "eslint";

/** 規則が受け取る呼び出しのノード */
type CallNode = Parameters<NonNullable<Rule.RuleListener["CallExpression"]>>[0];

/** テストの直前のコメント */
type Comment = ReturnType<
  Rule.RuleContext["sourceCode"]["getCommentsBefore"]
>[number];

/** テストを定義する関数の名前 */
const TEST_FUNCTIONS = new Set(["test", "it"]);

/** テストを定義する関数のメソッドのうち、テストを定義するもの（`test.beforeEach` などを除く） */
const TEST_METHODS = new Set([
  "concurrent",
  "each",
  "fails",
  "for",
  "only",
  "runIf",
  "sequential",
  "skip",
  "skipIf",
  "todo",
]);

// 名前はインターフェース定義のフロー・ストーリー・画面設計の項目を指し、中に括弧を持てる
/** 概要の後ろに、正常系か異常系（名前を添えてもよい）の括弧を持つ、コメントの最後の行 */
const RESULT_TYPE_SUFFIX = /[^\s*].*（(?:正常系|異常系)(?:（.+）)?）$/;

/** `test(...)`・`test.each(...)(...)` などの、テストを定義する関数の呼び出しか */
const isTestCallee = (callee: CallNode["callee"]): boolean => {
  if (callee.type === "Identifier") {
    return TEST_FUNCTIONS.has(callee.name);
  }
  if (callee.type === "CallExpression") {
    return isTestCallee(callee.callee);
  }
  return (
    callee.type === "MemberExpression" &&
    callee.property.type === "Identifier" &&
    TEST_METHODS.has(callee.property.name) &&
    callee.object.type !== "Super" &&
    isTestCallee(callee.object)
  );
};

/** 文の 1 行前で終わるコメント。空行を挟んだコメントと、前の文の行末のコメントは含めない */
const findAdjacentComment = ({
  sourceCode,
  statement,
}: {
  sourceCode: Rule.RuleContext["sourceCode"];
  statement: Rule.Node;
}): Comment | undefined => {
  const comment = sourceCode.getCommentsBefore(statement).at(-1);
  if (!comment?.loc || !statement.loc) {
    return undefined;
  }
  const endsOnPreviousLine =
    comment.loc.end.line === statement.loc.start.line - 1;
  const previousToken = sourceCode.getTokenBefore(statement);
  const isTrailing = previousToken?.loc.end.line === comment.loc.start.line;
  return endsOnPreviousLine && !isTrailing ? comment : undefined;
};

/** コメントの最後の行の末尾が、正常系か異常系を示す書式か */
const hasResultTypeSuffix = ({ value }: Comment): boolean =>
  RESULT_TYPE_SUFFIX.test(value.trimEnd().split("\n").at(-1) ?? "");

/** テスト（`test`・`it` と、`test.each` などの呼び出し）の直前のコメントの有無と、末尾の正常系・異常系の記載を検査する ESLint の規則 */
export const testCommentRule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      missing:
        "テストの直前に、条件と期待する結果を含むコメントを記載し、末尾に（正常系）か（異常系）を付ける（テスト戦略 test-function-format-02）",
      invalidSuffix:
        "テストの直前のコメントの末尾を、（正常系）・（異常系）・（正常系（名前））・（異常系（名前））のどれかにする（テスト戦略 test-function-format-02）",
    },
  },
  create: (context) => ({
    CallExpression: (node) => {
      const statement = node.parent;
      if (
        statement.type !== "ExpressionStatement" ||
        !isTestCallee(node.callee)
      ) {
        return;
      }
      const comment = findAdjacentComment({
        sourceCode: context.sourceCode,
        statement,
      });
      if (!comment) {
        context.report({ node, messageId: "missing" });
      } else if (!hasResultTypeSuffix(comment)) {
        context.report({ node, messageId: "invalidSuffix" });
      }
    },
  }),
};
