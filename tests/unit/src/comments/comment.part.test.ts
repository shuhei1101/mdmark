import { expect, test } from "vitest";
import { escapeHtml } from "../../../../src/shared/escape.logic.ts";
import {
  findTag,
  findTags,
  innerHtml,
  matches,
  plainText,
} from "../../helpers/html.ts";

/** コメントの部品の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadComment = () => import("../../../../src/comments/comment.part.ts");

// 文字とアイコンを持つボタン（正常系）
test("test_render_comment_button", async () => {
  // 準備
  const { renderCommentButton } = await loadComment();
  // 実行
  const html = renderCommentButton();
  // 検証
  expect(findTag({ html, needle: "mdmark-comment-add" })).toContain(
    'type="button"',
  );
  expect(plainText(html)).toBe("コメント");
  expect(html).toContain('aria-hidden="true"');
});

// タイトルに選んだ文字をエスケープして出す（正常系）
test("test_render_comment_form", async () => {
  // 準備
  const { renderCommentForm } = await loadComment();
  // 実行
  const html = renderCommentForm({ quote: "<b>x</b>", id: "f1" });
  // 検証
  expect(innerHtml({ html, needle: "mdmark-comment-quote" })).toBe(
    "「&lt;b&gt;x&lt;/b&gt;」へのコメント",
  );
  expect(html).not.toContain("<b>");
  expect(findTag({ html, needle: 'id="f1-error"' })).toMatch(/\shidden\b/);
});

// 保存を待つ間は押せない（正常系）
test("test_render_comment_form_when_saving", async () => {
  // 準備
  const { renderCommentForm } = await loadComment();
  // 実行
  const html = renderCommentForm({
    quote: "テーマの変数",
    body: "変数の名前を一覧にしてほしい",
    state: "saving",
    id: "f1",
  });
  // 検証
  const submit = findTag({ html, needle: "is-primary" });
  expect(submit).toMatch(/\sdisabled\b/);
  expect(plainText(innerHtml({ html, needle: "is-primary" }))).toBe(
    "保存しています…",
  );
  expect(findTag({ html, needle: "mdmark-comment-form" })).toContain(
    'aria-busy="true"',
  );
});

// 保存できない通知と本文を出す（正常系）
test("test_render_comment_form_when_failed", async () => {
  // 準備
  const { renderCommentForm, COMMENT_MESSAGES } = await loadComment();
  // 実行
  const html = renderCommentForm({
    quote: "テーマの変数",
    body: "変数の名前を一覧にしてほしい",
    state: "failed",
    id: "f1",
  });
  // 検証
  const error = findTag({ html, needle: 'id="f1-error"' });
  expect(error).not.toMatch(/\shidden\b/);
  expect(plainText(innerHtml({ html, needle: 'id="f1-error"' }))).toBe(
    COMMENT_MESSAGES.failed,
  );
  expect(findTag({ html, needle: "<textarea" })).toContain(
    'aria-invalid="true"',
  );
  expect(innerHtml({ html, needle: "<textarea" })).toBe(
    "変数の名前を一覧にしてほしい",
  );
});

// 押せるマーカーの属性を持つ（正常系）
test("test_render_comment_mark", async () => {
  // 準備
  const { renderCommentMark } = await loadComment();
  // 実行
  const html = renderCommentMark({ text: "手順" });
  // 検証
  const mark = findTag({ html, needle: "mdmark-comment-mark" });
  expect(mark).toContain('tabindex="0"');
  expect(mark).toContain('role="button"');
  expect(mark).toContain('aria-haspopup="dialog"');
  expect(mark).toContain('aria-expanded="false"');
  expect(mark).not.toContain("data-focused");
  expect(innerHtml({ html, needle: "mdmark-comment-mark" })).toBe("手順");
});

// focused なら data-focused を持つ（正常系）
test("test_render_comment_mark_when_focused", async () => {
  // 準備
  const { renderCommentMark } = await loadComment();
  // 実行
  const html = renderCommentMark({ text: "手順", focused: true });
  // 検証
  expect(findTag({ html, needle: "mdmark-comment-mark" })).toMatch(
    /\sdata-focused\b/,
  );
});

/** 本文をエスケープして `em` で包む、本文を描く関数の代役 */
const drawBody = (body: string): string => `<em>${escapeHtml(body)}</em>`;

// 本文を指定した関数で描いて並べる（正常系）
test("test_render_comment_bubble", async () => {
  // 準備
  const { renderCommentBubble } = await loadComment();
  // 実行
  const html = renderCommentBubble({
    quote: "手順",
    bodies: ["a", "<b>x</b>"],
    drawBody,
  });
  // 検証
  expect(matches({ text: html, pattern: /<li\b/g })).toHaveLength(2);
  const bodies = matches({
    text: html,
    pattern: /<div class="mdmark-comment-body">[\s\S]*?<\/div>/g,
  });
  expect(bodies).toEqual([
    '<div class="mdmark-comment-body"><em>a</em></div>',
    '<div class="mdmark-comment-body"><em>&lt;b&gt;x&lt;/b&gt;</em></div>',
  ]);
  expect(html).not.toContain("<b>");
  expect(html).not.toContain("mdmark-comment-icon-button");
});

// canEdit・canRemove ならコメントごとにアイコンのボタンと id を持つ（正常系）
test("test_render_comment_bubble_when_editable", async () => {
  // 準備
  const { renderCommentBubble } = await loadComment();
  // 実行
  const html = renderCommentBubble({
    quote: "手順",
    bodies: ["a"],
    drawBody,
    ids: ["c1"],
    canEdit: true,
    canRemove: true,
  });
  // 検証
  const item = findTag({ html, needle: "<li" });
  expect(item).toContain('class="mdmark-comment-item is-icon-actions"');
  expect(item).toContain('data-comment-id="c1"');
  const buttons = findTags({ html, needle: "mdmark-comment-icon-button" });
  expect(buttons).toHaveLength(2);
  expect(buttons[0]).toContain('data-action="edit"');
  expect(buttons[0]).toContain('aria-label="編集"');
  expect(buttons[0]).toContain('title="編集"');
  expect(buttons[1]).toContain('data-action="remove"');
  expect(buttons[1]).toContain('aria-label="削除"');
  expect(buttons[1]).toContain('title="削除"');
});

// 入力欄の状態ごとに通知と保存のボタンを変える（正常系）
test("test_render_comment_item_when_editing", async () => {
  // 準備
  const { renderCommentItem, COMMENT_MESSAGES } = await loadComment();
  /** 状態を変えて入力欄の `li` を返却する */
  const render = (state: "idle" | "saving" | "empty" | "failed"): string =>
    renderCommentItem({
      body: "元の本文",
      drawBody,
      id: "c1",
      canEdit: true,
      canRemove: true,
      edit: { draft: "<b>x</b>", state, fieldId: "e1" },
    });
  // 実行・検証: idle
  const idle = render("idle");
  expect(innerHtml({ html: idle, needle: "<textarea" })).toBe(
    "&lt;b&gt;x&lt;/b&gt;",
  );
  expect(findTag({ html: idle, needle: 'id="e1-error"' })).toMatch(
    /\shidden\b/,
  );
  expect(idle).not.toContain("mdmark-comment-icon-button");
  // 実行・検証: saving
  const saving = render("saving");
  expect(findTag({ html: saving, needle: 'type="submit"' })).toMatch(
    /\sdisabled\b/,
  );
  expect(plainText(innerHtml({ html: saving, needle: 'type="submit"' }))).toBe(
    "保存しています…",
  );
  // 実行・検証: empty・failed
  for (const [state, message] of [
    ["empty", COMMENT_MESSAGES.empty],
    ["failed", COMMENT_MESSAGES.updateFailed],
  ] as const) {
    const html = render(state);
    expect(findTag({ html, needle: "<textarea" })).toContain(
      'aria-invalid="true"',
    );
    expect(findTag({ html, needle: 'id="e1-error"' })).not.toMatch(
      /\shidden\b/,
    );
    expect(plainText(innerHtml({ html, needle: 'id="e1-error"' }))).toBe(
      message,
    );
  }
});

// 削除の確認の状態ごとに通知と削除のボタンを変える（正常系）
test("test_render_comment_item_when_confirming", async () => {
  // 準備
  const { renderCommentItem } = await loadComment();
  /** 状態を変えて削除の確認の `li` を返却する */
  const render = (state: "idle" | "removing" | "failed"): string =>
    renderCommentItem({
      body: "元の本文",
      drawBody,
      id: "c1",
      canEdit: true,
      canRemove: true,
      confirm: { state },
    });
  // 実行・検証: どの状態も確認の文と削除のボタンを持ち、アイコンのボタンが無い
  for (const state of ["idle", "removing", "failed"] as const) {
    const html = render(state);
    expect(plainText(html)).toContain(
      "このコメントを削除しますか? 削除すると元に戻せません。",
    );
    expect(findTags({ html, needle: "is-danger" })).toHaveLength(1);
    expect(html).not.toContain("mdmark-comment-icon-button");
  }
  // 実行・検証: removing
  const removing = render("removing");
  expect(findTag({ html: removing, needle: "is-danger" })).toMatch(
    /\sdisabled\b/,
  );
  expect(plainText(innerHtml({ html: removing, needle: "is-danger" }))).toBe(
    "削除しています…",
  );
  // 実行・検証: failed
  const failed = render("failed");
  expect(plainText(innerHtml({ html: failed, needle: 'role="alert"' }))).toBe(
    "コメントを削除できませんでした。もう一度「削除」を押してください。",
  );
  expect(render("idle")).not.toContain('role="alert"');
});

// canRemove だけなら削除のボタンだけを配置する（正常系）
test("test_render_comment_item_when_remove_only", async () => {
  // 準備
  const { renderCommentItem } = await loadComment();
  // 実行
  const html = renderCommentItem({
    body: "本文",
    drawBody,
    id: "c1",
    canRemove: true,
  });
  // 検証
  const buttons = findTags({ html, needle: "mdmark-comment-icon-button" });
  expect(buttons).toHaveLength(1);
  expect(buttons[0]).toContain('data-action="remove"');
});

// 空なら何も返却しない（正常系）
test("test_render_comment_orphans_when_empty", async () => {
  // 準備
  const { renderCommentOrphans } = await loadComment();
  // 実行
  const html = renderCommentOrphans({ comments: [], id: "o1", drawBody });
  // 検証
  expect(html).toBe("");
});

// 本文を指定した関数で描き、選んだ文字をエスケープする（正常系）
test("test_render_comment_orphans", async () => {
  // 準備
  const { renderCommentOrphans } = await loadComment();
  // 実行
  const html = renderCommentOrphans({
    comments: [{ quote: "<b>x</b>", body: "**a**" }],
    id: "o1",
    drawBody,
  });
  // 検証
  expect(innerHtml({ html, needle: "mdmark-comment-body" })).toBe(
    "<em>**a**</em>",
  );
  expect(innerHtml({ html, needle: "mdmark-comment-quote" })).toContain(
    "&lt;b&gt;x&lt;/b&gt;",
  );
});

// スクリーンリーダー向けの名前に選んだ文字をエスケープして入れる（正常系）
test("test_render_comment_marker", async () => {
  // 準備
  const { renderCommentMarker } = await loadComment();
  // 実行
  const html = renderCommentMarker({ quote: "<b>x</b>" });
  // 検証
  const tag = findTag({ html, needle: "mdmark-comment-marker" });
  expect(tag).toContain('type="button"');
  expect(tag).toContain('aria-label="コメント 「&lt;b&gt;x&lt;/b&gt;」"');
  expect(html).not.toContain("<b>");
  expect(html).not.toContain("<span");
  expect(tag).not.toMatch(/\sdata-current\b/);
  expect(tag).not.toMatch(/\sdata-closed\b/);
});

// 件数と閉じた中の種類を名前に入れ、件数の数字は出さない（正常系）
test("test_render_comment_marker_when_merged_and_closed", async () => {
  // 準備
  const { renderCommentMarker } = await loadComment();
  // 実行
  const html = renderCommentMarker({
    quote: "担当者",
    count: 2,
    closed: "tab",
    current: true,
  });
  // 検証
  const tag = findTag({ html, needle: "mdmark-comment-marker" });
  expect(tag).toContain(
    'aria-label="コメント 2 件、「担当者」（選ばれていないタブの中）"',
  );
  expect(tag).toContain(
    'title="コメント 2 件、「担当者」（選ばれていないタブの中）"',
  );
  expect(plainText(html)).toBe("");
  expect(html).not.toContain("<span");
  expect(findTags({ html, needle: "<svg" })).toHaveLength(1);
  expect(tag).toContain('data-closed="tab"');
  expect(tag).toMatch(/\sdata-current\b/);
});

/** アイコンの svg を持つ選んだ箇所のボタンの指定 */
const SVG = '<svg aria-hidden="true"><path d="M1 1"></path></svg>';

// アイコンだけのボタンを指定の順に並べる（正常系）
test("test_render_selection_actions", async () => {
  // 準備
  const { renderSelectionActions } = await loadComment();
  // 実行
  const html = renderSelectionActions({
    actions: [
      {
        id: "ask",
        label: "AI に質問",
        icon: "message-circle-question",
        svg: SVG,
      },
      { id: "translate", label: "翻訳", icon: "languages", svg: SVG },
    ],
  });
  // 検証
  const buttons = findTags({ html, needle: 'mdmark-selection-action"' });
  expect(
    buttons.map((tag) => /data-action-id="([^"]*)"/.exec(tag)?.[1]),
  ).toEqual(["ask", "translate"]);
  expect(buttons[0]).toContain('type="button"');
  expect(buttons[0]).toContain('aria-label="AI に質問"');
  expect(buttons[0]).toContain('title="AI に質問"');
  expect(innerHtml({ html, needle: 'data-action-id="ask"' })).toBe(SVG);
  expect(plainText(html)).toBe("");
  expect(findTag({ html, needle: "mdmark-selection-actions" })).not.toMatch(
    /\sdata-wrapped\b/,
  );
});

// svg が無ければ label の先頭の 1 文字をエスケープして出す（正常系）
test("test_render_selection_actions_when_icon_missing", async () => {
  // 準備
  const { renderSelectionActions } = await loadComment();
  // 実行
  const html = renderSelectionActions({
    actions: [{ id: "x", label: "<b>x</b>", icon: "no-such-icon" }],
  });
  // 検証
  const tag = findTag({ html, needle: 'data-action-id="x"' });
  expect(tag).toContain('aria-label="&lt;b&gt;x&lt;/b&gt;"');
  expect(innerHtml({ html, needle: 'data-action-id="x"' })).toBe("&lt;");
});

// wrapped なら data-wrapped を持つ（正常系）
test("test_render_selection_actions_when_wrapped", async () => {
  // 準備
  const { renderSelectionActions } = await loadComment();
  // 実行
  const html = renderSelectionActions({
    actions: [{ id: "ask", label: "AI に質問", icon: "x", svg: SVG }],
    wrapped: true,
  });
  // 検証
  expect(findTag({ html, needle: "mdmark-selection-actions" })).toMatch(
    /\sdata-wrapped\b/,
  );
});

// 選んだ文字の全文を title に入れる（正常系）
test("test_render_comment_form_when_quote_title", async () => {
  // 準備
  const { renderCommentForm } = await loadComment();
  // 実行
  const html = renderCommentForm({ quote: 'a\n"b"', id: "f1" });
  // 検証
  expect(findTag({ html, needle: "mdmark-comment-quote" })).toContain(
    'title="a\n&quot;b&quot;"',
  );
});

// interactive が偽なら操作の属性を持たない（正常系）
test("test_render_comment_mark_when_secondary", async () => {
  // 準備
  const { renderCommentMark } = await loadComment();
  // 実行
  const html = renderCommentMark({
    text: "手順",
    interactive: false,
    overlap: true,
    expanded: true,
    joinStart: true,
    joinEnd: true,
  });
  // 検証
  const mark = findTag({ html, needle: "mdmark-comment-mark" });
  expect(mark).not.toMatch(/\s(?:tabindex|role|aria-[a-z]+)=/);
  for (const name of ["overlap", "expanded", "join-start", "join-end"]) {
    expect(mark).toMatch(new RegExp(`\\sdata-${name}(?=[\\s>])`));
  }
});

/** 吹き出しのまとまりごとの HTML */
const groupsIn = (html: string): string[] =>
  matches({ text: html, pattern: /<section\b[\s\S]*?<\/section>/g });

// 範囲ごとにまとめ、件数のタイトルを出す（正常系）
test("test_render_comment_bubble_when_grouped", async () => {
  // 準備
  const { renderCommentBubble } = await loadComment();
  // 実行
  const html = renderCommentBubble({
    quote: "甲",
    bodies: ["a", "b", "c"],
    groups: [
      { quote: "甲", count: 2 },
      { quote: "乙", count: 1 },
    ],
    drawBody,
    editIndex: 2,
  });
  // 検証
  const [head = ""] = html.split('class="mdmark-comment-groups"');
  expect(plainText(head)).toContain("コメント 3 件");
  const groups = groupsIn(html);
  expect(
    groups.map((group) => matches({ text: group, pattern: /<li\b/g }).length),
  ).toEqual([2, 1]);
  expect(plainText(groups[0] ?? "")).toContain("「甲」へのコメント");
  expect(plainText(groups[1] ?? "")).toContain("「乙」へのコメント");
  for (const group of groups) {
    const [, label] = /aria-labelledby="([^"]+)"/.exec(group) ?? [];
    expect(group).toContain(`id="${label ?? "なし"}"`);
    expect(
      findTag({ html: group, needle: "mdmark-comment-quote" }),
    ).not.toMatch(/\shidden\b/);
  }
  expect(groups[0]).not.toContain("<textarea");
  expect(groups[1]).toContain("<textarea");
});

// まとまりが 1 つなら、まとまりの先頭の文字を隠す（正常系）
test("test_render_comment_bubble_when_single_group", async () => {
  // 準備
  const { renderCommentBubble } = await loadComment();
  // 実行
  const html = renderCommentBubble({
    quote: "甲",
    bodies: ["a", "b"],
    drawBody,
  });
  // 検証
  const [head = ""] = html.split('class="mdmark-comment-groups"');
  expect(plainText(head)).toContain("「甲」へのコメント");
  expect(findTag({ html: head, needle: "mdmark-comment-quote" })).toContain(
    'title="甲"',
  );
  const groups = groupsIn(html);
  expect(groups).toHaveLength(1);
  expect(groups[0]).not.toContain("aria-labelledby");
  expect(
    findTag({ html: groups[0] ?? "", needle: "mdmark-comment-quote" }),
  ).toMatch(/\shidden\b/);
});

// 長い文字を省き、改行を空白にする（正常系）
test("test_render_comment_marker_when_long", async () => {
  // 準備
  const { renderCommentMarker } = await loadComment();
  const kept = `${"あ".repeat(20)} ${"い".repeat(28)}😀`;
  // 実行
  const html = renderCommentMarker({
    quote: `${kept.replace(" ", "\n")}${"う".repeat(10)}`,
  });
  // 検証
  expect(findTag({ html, needle: "mdmark-comment-marker" })).toContain(
    `aria-label="コメント 「${kept}…」"`,
  );
});
