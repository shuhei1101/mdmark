import type { Rule } from "eslint";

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
  create: () => {
    throw new Error("未実装");
  },
};
