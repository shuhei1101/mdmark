import { expect, test } from "vitest";
import {
  findTag,
  findTags,
  matches,
  outerHtml,
  plainText,
} from "../../helpers/html.ts";

/** コメントの一覧の部品を読み込む（実装が無い間は各テストが個別に失敗する。ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL を組んで読み込む） */
const loadCommentList = (): Promise<
  typeof import("../../../../src/comments/comment-list.part.ts")
> =>
  import(
    /* @vite-ignore */ new URL(
      "../../../../src/comments/comment-list.part.ts",
      import.meta.url,
    ).href
  );

/** 部品設計『コメントの一覧』の状態 Default のコメント */
const COMMENTS = [
  {
    id: "c-1",
    docId: "guide-install",
    docTitle: "導入の手順",
    quote: "導入の手順",
    body: "手順の数を <b>3</b> にする",
    createdAt: "2026-11-28T10:12:00+09:00",
    createdAtText: "2026/11/28 10:12",
  },
  {
    id: "c-2",
    docId: "guide-install",
    docTitle: "導入の手順",
    quote: "配布物を読み込む",
    body: "バージョンを固定した URL の例を追加する",
    createdAt: "2026-11-28T10:20:00+09:00",
    createdAtText: "2026/11/28 10:20",
  },
  {
    id: "c-3",
    docId: "settings",
    docTitle: "設定",
    quote: "features",
    body: "既定の値を表にする",
    createdAt: "2026-11-28T11:02:00+09:00",
    createdAtText: "2026/11/28 11:02",
  },
];

/** 部品設計『コメントの一覧』の状態 Default の操作 */
const ACTIONS = [
  { key: "copy", label: "コピー" },
  { key: "issue", label: "Issue 起票" },
];

/** コメントの `li` を ID で返却する */
function itemOf(html: string, id: string): string {
  const item = matches(html, /<li\b[\s\S]*?<\/li>/g).find((candidate) =>
    candidate.includes(`data-id="${id}"`),
  );
  if (item === undefined) {
    throw new Error(`コメントが無い: ${id}`);
  }
  return item;
}

// 文書ごとにまとめ、HTML に見える文字は文字のまま出す（正常系）
test("test_render_comment_list", async () => {
  // 準備
  const { renderCommentList } = await loadCommentList();
  // 実行
  const html = renderCommentList({
    comments: COMMENTS,
    actions: ACTIONS,
    id: "story-comment-list",
  });
  // 検証
  const docs = findTags(html, 'class="mdmark-comment-list-doc"');
  expect(docs.map((tag) => /aria-label="([^"]*)"/.exec(tag)?.[1])).toEqual([
    "導入の手順",
    "設定",
  ]);
  expect(
    matches(html, /mdmark-comment-list-doc-count">[^<]*/g).map((count) =>
      count.replace('mdmark-comment-list-doc-count">', ""),
    ),
  ).toEqual(["2 件", "1 件"]);
  expect(plainText(outerHtml(html, 'class="mdmark-comment-list-count"'))).toBe(
    "0 件選択中",
  );
  for (const tag of findTags(html, "data-action=")) {
    expect(tag).toMatch(/\sdisabled\b/);
  }
  expect(findTags(html, "data-action=")).toHaveLength(2);
  const first = itemOf(html, "c-1");
  expect(first).toContain("&lt;b&gt;3&lt;/b&gt;");
  expect(findTag(first, "<time")).toContain(
    'datetime="2026-11-28T10:12:00+09:00"',
  );
  expect(plainText(outerHtml(first, "<time"))).toBe("2026/11/28 10:12");
});

// 一部を選んだときはすべて選択を途中の状態にし、操作を押せるようにする（正常系）
test("test_render_comment_list_when_selected", async () => {
  // 準備
  const { renderCommentList } = await loadCommentList();
  // 実行
  const some = renderCommentList({
    comments: COMMENTS,
    actions: ACTIONS,
    selected: ["c-1", "c-3"],
    id: "story-comment-list",
  });
  const all = renderCommentList({
    comments: COMMENTS,
    actions: ACTIONS,
    selected: ["c-1", "c-2", "c-3"],
    id: "story-comment-list",
  });
  // 検証
  expect(findTag(some, "data-select-all")).toContain("data-indeterminate");
  expect(findTag(itemOf(some, "c-1"), "<li")).toContain("is-selected");
  expect(findTag(itemOf(some, "c-3"), "<li")).toContain("is-selected");
  expect(findTag(itemOf(some, "c-2"), "<li")).not.toContain("is-selected");
  expect(plainText(outerHtml(some, 'class="mdmark-comment-list-count"'))).toBe(
    "2 件選択中",
  );
  for (const tag of findTags(some, "data-action=")) {
    expect(tag).not.toMatch(/\sdisabled\b/);
  }
  expect(findTag(all, "data-select-all")).toMatch(/\schecked\b/);
  expect(findTag(all, "data-select-all")).not.toContain("data-indeterminate");
});

// 修正中のコメントを入力欄に置き換える（正常系）
test("test_render_comment_list_when_editing", async () => {
  // 準備
  const { renderCommentList } = await loadCommentList();
  // 実行
  const html = renderCommentList({
    comments: COMMENTS,
    actions: ACTIONS,
    editing: { id: "c-2", value: "バージョンを固定した URL の例を追加する" },
    id: "story-comment-list",
  });
  // 検証
  const item = itemOf(html, "c-2");
  expect(findTag(item, "<textarea")).toContain('aria-label="本文を修正する"');
  expect(plainText(outerHtml(item, "<textarea"))).toBe(
    "バージョンを固定した URL の例を追加する",
  );
  expect(plainText(item)).toContain("キャンセル");
  expect(plainText(item)).toContain("保存");
  expect(item).not.toContain("mdmark-comment-list-main");
  expect(item).not.toContain("mdmark-comment-list-item-actions");
  expect(item).toContain("配布物を読み込む");
});

// 空のときは空の表示だけを出す（正常系）
test("test_render_comment_list_when_empty", async () => {
  // 準備
  const { renderCommentList } = await loadCommentList();
  // 実行
  const html = renderCommentList({ comments: [], id: "story-comment-list" });
  // 検証
  expect(plainText(html).trim()).toBe("コメントはありません。");
  expect(html).not.toContain("mdmark-comment-list-bar");
  expect(html).not.toContain('type="checkbox"');
});
