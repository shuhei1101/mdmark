import { expect, test } from "vitest";

/** コメントの本文を描く処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadBody = () => import("../../../../src/comments/comment-body.ts");

// 改行を保ち、id: のみを解決する（正常系）
test("test_create_comment_body_drawer", async () => {
  // 準備
  const { createCommentBodyDrawer } = await loadBody();
  const body = "1 行目\n[a](id:A) [b](./b.md)";
  // 実行
  const resolved = createCommentBodyDrawer({
    resolveIdLink: () => "/docs/a",
  })(body);
  const plain = createCommentBodyDrawer()(body);
  // 検証
  for (const html of [resolved, plain]) {
    expect(html).toContain("1 行目<br>");
    expect(html).toContain('<a href="./b.md">b</a>');
  }
  expect(resolved).toContain('<a href="/docs/a">a</a>');
  expect(plain).toContain("<br>a <a ");
});
