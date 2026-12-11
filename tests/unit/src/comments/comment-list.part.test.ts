import { expect, test } from "vitest";
import type * as CommentListPartModule from "../../../../src/comments/comment-list.part.ts";
import { unchecked } from "../../../unchecked.ts";
import {
  findTag,
  findTags,
  matches,
  outerHtml,
  plainText,
} from "../../helpers/html.ts";

/** コメントの一覧の部品を読み込む（実装が無い間は各テストが個別に失敗する。ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL を組んで読み込む） */
const loadCommentList = (): Promise<typeof CommentListPartModule> =>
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
const itemOf = ({ html, id }: { html: string; id: string }): string => {
  const item = matches({ text: html, pattern: /<li\b[\s\S]*?<\/li>/g }).find(
    (candidate) => candidate.includes(`data-id="${id}"`),
  );
  if (item === undefined) {
    throw new Error(`コメントが無い: ${id}`);
  }
  return item;
};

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
  const docs = findTags({ html, needle: 'class="mdmark-comment-list-doc"' });
  expect(docs.map((tag) => /aria-label="([^"]*)"/.exec(tag)?.[1])).toEqual([
    "導入の手順",
    "設定",
  ]);
  expect(
    matches({
      text: html,
      pattern: /mdmark-comment-list-doc-count">[^<]*/g,
    }).map((count) => count.replace('mdmark-comment-list-doc-count">', "")),
  ).toEqual(["2 件", "1 件"]);
  expect(
    plainText(outerHtml({ html, needle: 'class="mdmark-comment-list-count"' })),
  ).toBe("0 件選択中");
  for (const tag of findTags({ html, needle: "data-action=" })) {
    expect(tag).toMatch(/\sdisabled\b/);
  }
  expect(findTags({ html, needle: "data-action=" })).toHaveLength(2);
  const first = itemOf({ html, id: "c-1" });
  expect(first).toContain("&lt;b&gt;3&lt;/b&gt;");
  expect(findTag({ html: first, needle: "<time" })).toContain(
    'datetime="2026-11-28T10:12:00+09:00"',
  );
  expect(plainText(outerHtml({ html: first, needle: "<time" }))).toBe(
    "2026/11/28 10:12",
  );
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
  expect(findTag({ html: some, needle: "data-select-all" })).toContain(
    "data-indeterminate",
  );
  expect(
    findTag({ html: itemOf({ html: some, id: "c-1" }), needle: "<li" }),
  ).toContain("is-selected");
  expect(
    findTag({ html: itemOf({ html: some, id: "c-3" }), needle: "<li" }),
  ).toContain("is-selected");
  expect(
    findTag({ html: itemOf({ html: some, id: "c-2" }), needle: "<li" }),
  ).not.toContain("is-selected");
  expect(
    plainText(
      outerHtml({ html: some, needle: 'class="mdmark-comment-list-count"' }),
    ),
  ).toBe("2 件選択中");
  for (const tag of findTags({ html: some, needle: "data-action=" })) {
    expect(tag).not.toMatch(/\sdisabled\b/);
  }
  expect(findTag({ html: all, needle: "data-select-all" })).toMatch(
    /\schecked\b/,
  );
  expect(findTag({ html: all, needle: "data-select-all" })).not.toContain(
    "data-indeterminate",
  );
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
  const item = itemOf({ html, id: "c-2" });
  expect(findTag({ html: item, needle: "<textarea" })).toContain(
    'aria-label="本文を修正する"',
  );
  expect(plainText(outerHtml({ html: item, needle: "<textarea" }))).toBe(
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

/** 文書と選んだ文字を持たないコメント（本文は 20 文字を超える） */
const UNANCHORED = {
  id: "c-4",
  body: "全体の構成を見直す。章の並びを入れ替えて、導入を先にする",
  createdAt: "2026-11-28T12:00:00+09:00",
  createdAtText: "2026/11/28 12:00",
};

/** 引数の型（追加した指定を持つ） */
type CommentListProps = Parameters<
  Awaited<ReturnType<typeof loadCommentList>>["renderCommentList"]
>[0];

// 文書に紐付かないコメントを先頭のまとまりに並べ、引用の無い行の名前を本文の先頭にする（正常系）
test("test_render_comment_list_when_unanchored", async () => {
  // 準備
  const { renderCommentList } = await loadCommentList();
  const comments = [...COMMENTS, UNANCHORED];
  // 実行
  const unanchored = renderCommentList(
    unchecked<CommentListProps>({
      comments,
      id: "story-comment-list",
    }),
  );
  const titled = renderCommentList(
    unchecked<CommentListProps>({
      comments,
      unanchoredTitle: "スレッドへの返信",
      id: "story-comment-list",
    }),
  );
  // 検証
  const first =
    findTags({ html: unanchored, needle: "mdmark-comment-list-doc" })[0] ?? "";
  expect(first).toContain("is-unanchored");
  expect(first).toContain('aria-label="その他のコメント"');
  const group = outerHtml({ html: unanchored, needle: "is-unanchored" });
  expect(group).not.toContain("<h3");
  expect(group).not.toContain("mdmark-comment-quote");
  expect(
    findTag({
      html: itemOf({ html: unanchored, id: "c-4" }),
      needle: 'type="checkbox"',
    }),
  ).toContain(
    'aria-label="全体の構成を見直す。章の並びを入れ替えて… のコメントを選ぶ"',
  );
  const titledGroup = outerHtml({ html: titled, needle: "is-unanchored" });
  expect(
    findTag({ html: titledGroup, needle: "mdmark-comment-list-doc" }),
  ).toContain('aria-label="スレッドへの返信"');
  expect(plainText(outerHtml({ html: titledGroup, needle: "<h3" }))).toBe(
    "スレッドへの返信1 件",
  );
});

// 元に戻す行を描き、選択の件数から除く（正常系）
test("test_render_comment_list_when_removed", async () => {
  // 準備
  const { renderCommentList } = await loadCommentList();
  // 実行
  const html = renderCommentList(
    unchecked<CommentListProps>({
      comments: COMMENTS,
      actions: ACTIONS,
      selected: ["c-1", "c-3"],
      removed: ["c-3"],
      id: "story-comment-list",
    }),
  );
  // 検証
  const item = itemOf({ html, id: "c-3" });
  expect(findTag({ html: item, needle: "<li" })).toContain("is-removed");
  expect(plainText(item)).toContain("削除しました");
  expect(item).toContain("data-restore");
  expect(item).not.toContain('type="checkbox"');
  expect(item).not.toContain("data-item-action");
  expect(
    plainText(outerHtml({ html, needle: 'class="mdmark-comment-list-count"' })),
  ).toBe("1 件選択中");
  expect(findTag({ html, needle: "data-select-all" })).toContain(
    "data-indeterminate",
  );
});

// 指定したスロットの空の div だけを配置する（正常系）
test("test_render_comment_list_when_slots", async () => {
  // 準備
  const { renderCommentList } = await loadCommentList();
  const slots = { leadSlots: true, bodySlots: true, footerSlots: true };
  // 実行
  const all = renderCommentList(
    unchecked<CommentListProps>({
      comments: COMMENTS,
      id: "story-comment-list",
      ...slots,
    }),
  );
  const removed = renderCommentList(
    unchecked<CommentListProps>({
      comments: COMMENTS,
      removed: ["c-3"],
      id: "story-comment-list",
      ...slots,
    }),
  );
  const footerOnly = renderCommentList(
    unchecked<CommentListProps>({
      comments: COMMENTS,
      footerSlots: true,
      id: "story-comment-list",
    }),
  );
  // 検証
  for (const id of ["c-1", "c-2", "c-3"]) {
    const item = itemOf({ html: all, id });
    for (const slot of ["lead", "body", "footer"]) {
      expect(
        findTags({ html: item, needle: `mdmark-comment-list-${slot}"` }).map(
          (tag) => /data-id="([^"]*)"/.exec(tag)?.[1],
        ),
      ).toEqual([id]);
    }
    expect(
      outerHtml({ html: item, needle: "mdmark-comment-list-main" }),
    ).not.toContain("mdmark-comment-body");
  }
  const restore = itemOf({ html: removed, id: "c-3" });
  expect(restore).not.toMatch(/mdmark-comment-list-(lead|body|footer)"/);
  const footerItem = itemOf({ html: footerOnly, id: "c-1" });
  expect(footerItem).toContain('mdmark-comment-list-footer"');
  expect(footerItem).not.toMatch(/mdmark-comment-list-(lead|body)"/);
  expect(
    outerHtml({ html: footerItem, needle: "mdmark-comment-list-main" }),
  ).toContain("mdmark-comment-body");
});

/** 部品設計『コメントの一覧』の状態 LocationQuoteLines のコメント */
const LOCATED = [
  {
    id: "u-1",
    location: "スレッド › 返信",
    body: "このスレッドの結論は、導入の手順の 2 段目に反映した",
    createdAt: "2026-11-28T09:40:00+09:00",
    createdAtText: "2026/11/28 09:40",
  },
  {
    id: "u-2",
    body: "用語の表記をそろえる",
    createdAt: "2026-11-28T09:55:00+09:00",
    createdAtText: "2026/11/28 09:55",
  },
  {
    id: "c-1",
    docId: "guide-install",
    docTitle: "導入の手順",
    location: "<b>準備</b>",
    quote:
      "配布物は develop かバージョンのタグを指定した URL で読み込む。バージョンを固定すると、利用側の画面が mdmark の更新で変わらない。develop を指す URL は、利用側の画面が更新に追従する場合だけに使用する。CSS と JavaScript は同じバージョンにそろえる",
    body: "バージョンを固定した URL の例を追加する",
    createdAt: "2026-11-28T10:12:00+09:00",
    createdAtText: "2026/11/28 10:12",
  },
  {
    id: "c-2",
    docId: "guide-install",
    docTitle: "導入の手順",
    location: "手順 › 2 段目",
    quote: "配布物を読み込む",
    body: "手順の数を 3 にする",
    createdAt: "2026-11-28T10:20:00+09:00",
    createdAtText: "2026/11/28 10:20",
  },
  {
    id: "c-3",
    docId: "settings",
    docTitle: "設定",
    location: "キーの一覧",
    quote: "features",
    body: "既定の値を表にする",
    createdAt: "2026-11-28T11:02:00+09:00",
    createdAtText: "2026/11/28 11:02",
  },
];

/** 要素の中の最初の子のタグを返却する（開始タグの直後の要素） */
const firstChildTag = ({
  html,
  marker,
}: {
  html: string;
  marker: string;
}): string => {
  const outer = outerHtml({ html, needle: marker });
  const inner = outer.slice(outer.indexOf(">") + 1);
  return findTag({ html: inner, needle: "<" });
};

// 場所を選んだ文字の上の行に文字のまま出し、箇所へ移るボタンの名前の頭に入れ、引用を切る行数を一覧の要素に付ける（正常系）
test("test_render_comment_list_when_location", async () => {
  // 準備
  const { renderCommentList } = await loadCommentList();
  // 実行
  const located = renderCommentList(
    unchecked<CommentListProps>({
      comments: LOCATED,
      quoteLines: 2,
      removed: ["c-3"],
      unanchoredTitle: "スレッドへの返信",
      actions: ACTIONS,
      id: "story-comment-list",
    }),
  );
  const editing = renderCommentList(
    unchecked<CommentListProps>({
      comments: LOCATED.slice(2, 4),
      quoteLines: 2,
      editing: { id: "c-1", value: "バージョンを固定した URL の例を追加する" },
      actions: ACTIONS,
      id: "story-comment-list",
    }),
  );
  const unclamped = renderCommentList(
    unchecked<CommentListProps>({
      comments: LOCATED,
      id: "story-comment-list",
    }),
  );
  // 検証
  const root = findTag({ html: located, needle: 'class="mdmark-comment-list' });
  expect(root).toContain("has-quote-lines");
  expect(root).toContain('style="--mdmark-comment-quote-lines: 2"');
  for (const id of ["u-1", "c-1", "c-2"]) {
    expect(
      firstChildTag({
        html: itemOf({ html: located, id }),
        marker: "mdmark-comment-list-main",
      }),
    ).toContain("mdmark-comment-list-location");
  }
  const firstLocation = outerHtml({
    html: itemOf({ html: located, id: "c-1" }),
    needle: "mdmark-comment-list-location",
  });
  expect(firstLocation).toContain("&lt;b&gt;準備&lt;/b&gt;");
  expect(firstLocation).not.toContain("<b>");
  const second = itemOf({ html: located, id: "c-2" });
  expect(
    findTag({ html: second, needle: "mdmark-comment-list-main" }),
  ).toContain(
    'aria-label="手順 › 2 段目、配布物を読み込む のコメントの箇所へ移る"',
  );
  expect(findTag({ html: second, needle: 'type="checkbox"' })).toContain(
    'aria-label="配布物を読み込む のコメントを選ぶ"',
  );
  expect(itemOf({ html: located, id: "u-2" })).not.toContain(
    "mdmark-comment-list-location",
  );
  expect(itemOf({ html: located, id: "c-3" })).not.toContain(
    "mdmark-comment-list-location",
  );
  expect(
    firstChildTag({
      html: itemOf({ html: editing, id: "c-1" }),
      marker: "mdmark-comment-list-editor",
    }),
  ).toContain("mdmark-comment-list-location");
  const plain = findTag({
    html: unclamped,
    needle: 'class="mdmark-comment-list',
  });
  expect(plain).not.toContain("has-quote-lines");
  expect(plain).not.toContain("style=");
});
