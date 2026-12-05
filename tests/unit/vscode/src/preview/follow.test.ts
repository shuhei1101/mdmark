import { expect, test } from "vitest";

/** エディタへの追従の判定を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFollow = () => import("../../../../../vscode/src/preview/follow.ts");

// 差分でないパネルが描いている Markdown
const CURRENT = "file:///a.md";

// 別の Markdown と差分ビューの変更後の側には追従する（正常系）
test("test_should_follow_editor", async () => {
  // 準備
  const { shouldFollowEditor } = await loadFollow();
  // 実行
  const otherMarkdown = shouldFollowEditor({
    languageId: "markdown",
    uri: "file:///b.md",
    current: CURRENT,
    diffOriginal: undefined,
  });
  const diffModified = shouldFollowEditor({
    languageId: "markdown",
    uri: "file:///g.md",
    current: CURRENT,
    diffOriginal: "git:/g.md",
  });
  // 検証
  expect(otherMarkdown).toBe(true);
  expect(diffModified).toBe(true);
});

// Markdown でない文書・描いている Markdown・差分ビューの変更前の側には追従しない（正常系）
test("test_should_follow_editor_when_not_follow", async () => {
  // 準備
  const { shouldFollowEditor } = await loadFollow();
  // 実行
  const notMarkdown = shouldFollowEditor({
    languageId: "plaintext",
    uri: "file:///notes.txt",
    current: CURRENT,
    diffOriginal: undefined,
  });
  const sameMarkdown = shouldFollowEditor({
    languageId: "markdown",
    uri: CURRENT,
    current: CURRENT,
    diffOriginal: undefined,
  });
  const diffOriginal = shouldFollowEditor({
    languageId: "markdown",
    uri: "git:/g.md",
    current: CURRENT,
    diffOriginal: "git:/g.md",
  });
  // 検証
  expect([notMarkdown, sameMarkdown, diffOriginal]).toEqual([
    false,
    false,
    false,
  ]);
});
