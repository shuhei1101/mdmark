import { afterEach, expect, test } from "vitest";
import type * as AnchorModule from "../../../../src/comments/anchor.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 範囲から下書きを作る処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadAnchor = () =>
  loadSource(
    import.meta.glob<typeof AnchorModule>("../../../../src/comments/anchor.ts"),
  );

const roots: HTMLElement[] = [];

/** HTML を入れた範囲の要素をページに配置する */
const createRoot = (html: string): HTMLElement => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  roots.push(root);
  return root;
};

/** 要素の最初の文字のセクションの、始まりと終わりの位置の間を選んだ範囲 */
const selectText = ({
  root,
  start,
  end,
}: {
  root: HTMLElement;
  start: number;
  end: number;
}): Range => {
  const textNode = root.querySelector("p")?.firstChild;
  if (textNode === null || textNode === undefined) {
    throw new Error("段落の文字が無い");
  }
  const range = document.createRange();
  range.setStart(textNode, start);
  range.setEnd(textNode, end);
  return range;
};

afterEach(() => {
  for (const root of roots.splice(0)) {
    root.remove();
  }
});

// 前後 32 文字までを取る（正常系）
test("test_draft_from_range", async () => {
  // 準備
  const { draftFromRange } = await loadAnchor();
  const before = "0123456789".repeat(4);
  const after = "ABCDEFGHIJ";
  const root = createRoot(`<p>${before}導入の手順${after}</p>`);
  const range = selectText({ root, start: 40, end: 45 });
  // 実行
  const draft = draftFromRange({ root, range, body: "手順の数を 3 にする" });
  // 検証
  expect(draft).toEqual({
    quote: "導入の手順",
    prefix: before.slice(-32),
    suffix: after,
    body: "手順の数を 3 にする",
  });
});

// 選んだ文字の前後の空白を落とす（正常系）
test("test_draft_from_range_when_spaces", async () => {
  // 準備
  const { draftFromRange } = await loadAnchor();
  const root = createRoot("<p>導入の 手順 を整える。</p>");
  const range = selectText({ root, start: 3, end: 7 });
  // 実行
  const draft = draftFromRange({ root, range, body: "  本文  " });
  // 検証
  expect(draft.quote).toBe("手順");
  expect(draft.prefix.endsWith(" ")).toBe(true);
  expect(draft.suffix.startsWith(" ")).toBe(true);
  expect(draft.body).toBe("本文");
});

// 前後の文字の外側の空白（ブロックの間の改行）を落とす（正常系）
test("test_draft_from_range_when_block_end", async () => {
  // 準備
  const { draftFromRange } = await loadAnchor();
  const root = createRoot("\n<p>先頭で選ぶ。</p>\n");
  const range = selectText({ root, start: 0, end: 2 });
  // 実行
  const draft = draftFromRange({ root, range, body: "本文" });
  // 検証
  expect(draft.quote).toBe("先頭");
  expect(draft.prefix).toBe("");
  expect(draft.suffix).toBe("で選ぶ。");
});

// コードの文字を数え、ビューの操作・コードブロックの帯・通知の文字を除く（正常系）
test("test_comment_text", async () => {
  // 準備
  const { commentText } = await loadAnchor();
  const root = createRoot(
    '<p>段落の<code>文中</code>文字</p><div class="mdmark-code"><div class="mdmark-code-bar">ts</div><pre><code>コード</code></pre></div><div class="mdmark-view-switch">切り替えの文字</div><p role="status">通知</p>',
  );
  // 実行
  const { text } = commentText({ root });
  // 検証
  expect(text).toBe("段落の文中文字コード");
});

// 折りたたみのタイトルとタブ名の文字を数え、始まりと終わりにしない範囲として返却する（正常系）
test("test_comment_text_when_blocked", async () => {
  // 準備
  const { commentText, LEGACY_TEXT_EXCLUDED } = await loadAnchor();
  const outside = createRoot("<button></button>");
  const root = document.createElement("div");
  root.innerHTML =
    '<p>前</p><button>開く</button><details><summary>題</summary></details><p class="mdmark-tab-title">甲</p><p>後</p>';
  outside.querySelector("button")?.append(root);
  // 実行
  const current = commentText({ root });
  const legacy = commentText({ root, excluded: LEGACY_TEXT_EXCLUDED });
  // 検証
  const blockedOf = ({ text, blocked }: typeof current): string[] =>
    blocked.map(({ start, end }) => text.slice(start, end));
  expect(current.text).toBe("前題甲後");
  expect(blockedOf(current)).toEqual(["題", "甲"]);
  expect(legacy.text).toBe("前開く題甲後");
  expect(blockedOf(legacy)).toEqual(["開く", "題", "甲"]);
});

/** 1 つの文字のセクションのみを持つ本文の文字を、2 種類の規則の両方に指定する */
const sources = ({
  text,
  blocked = [],
}: {
  text: string;
  blocked?: Array<{ start: number; end: number }>;
}) => {
  const node = document.createTextNode(text);
  const collected = { text, nodes: [{ node, start: 0 }], blocked };
  return { current: collected, legacy: collected };
};

/** 「手順」が 2 か所ある本文 */
const TEXT = "導入の手順を整える。次に実行の手順を確認する。";

/** 本文の中の「手順」の 2 か所目の始まりの位置 */
const SECOND = TEXT.lastIndexOf("手順");

/** `quote` が「手順」のコメント */
const comment = ({
  id,
  prefix,
  suffix,
}: {
  id: string;
  prefix: string;
  suffix: string;
}) => {
  return { id, quote: "手順", prefix, suffix, body: `本文 ${id}` };
};

// 前後の文字で箇所を決める（正常系）
test("test_locate_comments", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  const target = comment({
    id: "c1",
    prefix: "次に実行の",
    suffix: "を確認する。",
  });
  // 実行
  const { anchors, orphans } = locateComments({
    ...sources({ text: TEXT }),
    comments: [target],
  });
  // 検証
  expect(anchors).toEqual([
    { start: SECOND, end: SECOND + 2, comments: [target] },
  ]);
  expect(orphans).toEqual([]);
});

// 前後が変わっても 1 か所だけなら付く（正常系）
test("test_locate_comments_when_context_changed", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  const text = "導入の手順を整える。";
  const target = comment({
    id: "c1",
    prefix: "書き換わった前",
    suffix: "書き換わった後",
  });
  // 実行
  const { anchors, orphans } = locateComments({
    ...sources({ text }),
    comments: [target],
  });
  // 検証
  const start = text.indexOf("手順");
  expect(anchors).toEqual([{ start, end: start + 2, comments: [target] }]);
  expect(orphans).toEqual([]);
});

// 前後が合わず 2 か所あると見つからないにする（正常系）
test("test_locate_comments_when_ambiguous", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  const target = comment({
    id: "c1",
    prefix: "書き換わった前",
    suffix: "書き換わった後",
  });
  // 実行
  const { anchors, orphans } = locateComments({
    ...sources({ text: TEXT }),
    comments: [target],
  });
  // 検証
  expect(anchors).toEqual([]);
  expect(orphans).toEqual([target]);
});

// 同じ箇所のコメントをまとめる（正常系）
test("test_locate_comments_when_same_place", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  const first = comment({
    id: "c1",
    prefix: "次に実行の",
    suffix: "を確認する。",
  });
  const second = comment({
    id: "c2",
    prefix: "次に実行の",
    suffix: "を確認する。",
  });
  // 実行
  const { anchors, orphans } = locateComments({
    ...sources({ text: TEXT }),
    comments: [first, second],
  });
  // 検証
  expect(anchors).toEqual([
    { start: SECOND, end: SECOND + 2, comments: [first, second] },
  ]);
  expect(orphans).toEqual([]);
});

// 始まりか終わりの文字が箇所にしない範囲に入る候補を飛ばし、残りの候補に付ける（正常系）
test("test_locate_comments_when_blocked", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  const first = TEXT.indexOf("手順");
  const matched = comment({ id: "c1", prefix: "導入の", suffix: "を整える。" });
  const changed = comment({
    id: "c2",
    prefix: "書き換わった前",
    suffix: "書き換わった後",
  });
  // 実行
  const { anchors, orphans } = locateComments({
    ...sources({
      text: TEXT,
      blocked: [{ start: first + 1, end: first + 2 }],
    }),
    comments: [matched, changed],
  });
  // 検証
  expect(anchors).toEqual([
    { start: SECOND, end: SECOND + 2, comments: [matched, changed] },
  ]);
  expect(orphans).toEqual([]);
});

// 候補が箇所にしない範囲のみなら見つからないにする（正常系）
test("test_locate_comments_when_only_blocked", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  const text = "導入の手順を整える。";
  const start = text.indexOf("手順");
  const target = comment({ id: "c1", prefix: "導入の", suffix: "を整える。" });
  // 実行・検証
  for (const options of [{}, { matchIgnore: "「」" }]) {
    const { anchors, orphans } = locateComments({
      ...sources({ text, blocked: [{ start, end: start + 2 }] }),
      comments: [target],
      ...options,
    });
    expect(anchors).toEqual([]);
    expect(orphans).toEqual([target]);
  }
});

/** 2 行目に空白と「」を挟んだ「手順」を持つ本文 */
const IGNORED_TEXT = "手順を整える。\n導入の 手順を「整える」。";

/** 本文から除外する文字 */
const MATCH_IGNORE = "「」";

/** 前後の文字で 2 行目の「手順」を指すコメント */
const IGNORED_TARGET = comment({
  id: "c1",
  prefix: "導入の",
  suffix: "を整える",
});

// 空白と指定した文字を除外して前後の文字で箇所を決め、除外する前の位置に戻す（正常系）
test("test_locate_comments_when_match_ignored", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  // 実行
  const { anchors, orphans } = locateComments({
    ...sources({ text: IGNORED_TEXT }),
    comments: [IGNORED_TARGET],
    matchIgnore: MATCH_IGNORE,
  });
  // 検証
  expect(anchors).toEqual([{ start: 12, end: 14, comments: [IGNORED_TARGET] }]);
  expect(orphans).toEqual([]);
});

// 終了の位置を除外した文字の前に戻す（正常系）
test("test_locate_comments_when_match_ignored_end", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  const target = {
    id: "c1",
    quote: "整える",
    prefix: "導入の手順を",
    suffix: "。",
    body: "本文 c1",
  };
  // 実行
  const { anchors } = locateComments({
    ...sources({ text: IGNORED_TEXT }),
    comments: [target],
    matchIgnore: MATCH_IGNORE,
  });
  // 検証
  expect(anchors).toEqual([{ start: 16, end: 19, comments: [target] }]);
  expect(IGNORED_TEXT.slice(16, 19)).toBe("整える");
});

// 除外すると空になる quote は見つからないにする（正常系）
test("test_locate_comments_when_ignored_quote_empty", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  const target = { id: "c2", quote: "「」", prefix: "", suffix: "", body: "" };
  // 実行（除外して比べたことを、除外しないと見つからないコメントと一緒に渡して確かめる）
  const { anchors, orphans } = locateComments({
    ...sources({ text: IGNORED_TEXT }),
    comments: [IGNORED_TARGET, target],
    matchIgnore: MATCH_IGNORE,
  });
  // 検証
  expect(anchors).toEqual([{ start: 12, end: 14, comments: [IGNORED_TARGET] }]);
  expect(orphans).toEqual([target]);
});

// matchIgnore を省くと除外せずに比べる（正常系）
test("test_locate_comments_without_match_ignore", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  // 実行
  const { anchors, orphans } = locateComments({
    ...sources({ text: IGNORED_TEXT }),
    comments: [IGNORED_TARGET],
  });
  // 検証
  expect(anchors).toEqual([]);
  expect(orphans).toEqual([IGNORED_TARGET]);
});

// 空白と指定した文字を除き、除く前の位置を残す（正常系）
test("test_strip_for_match", async () => {
  // 準備
  const { stripForMatch } = await loadAnchor();
  // 実行
  const stripped = stripForMatch({
    text: "導入の 手順を「整える」。",
    ignore: MATCH_IGNORE,
  });
  // 検証
  expect(stripped).toEqual({
    text: "導入の手順を整える。",
    positions: [0, 1, 2, 4, 5, 6, 8, 9, 10, 12],
  });
});

// 除外する文字をコードポイントの単位で比べる（正常系）
test("test_strip_for_match_when_surrogate", async () => {
  // 準備
  const { stripForMatch } = await loadAnchor();
  // 実行
  const stripped = stripForMatch({ text: "😁 😀b", ignore: "😀" });
  // 検証
  expect(stripped).toEqual({ text: "😁b", positions: [0, 1, 5] });
});

/** 本文から、始まりと終わりの位置の間を選んだ文字にしたコメントを作る */
const commentAt = ({
  id,
  text,
  quote,
  from = 0,
}: {
  id: string;
  text: string;
  quote: string;
  /** 選んだ文字を探し始める位置 */
  from?: number;
}) => {
  const start = text.indexOf(quote, from);
  return {
    id,
    quote,
    prefix: text.slice(0, start),
    suffix: text.slice(start + quote.length),
    body: `本文 ${id}`,
  };
};

// 一部が重なる箇所と、中に含まれる箇所を全て返却する（正常系）
test("test_locate_comments_when_overlapped", async () => {
  // 準備
  const { locateComments } = await loadAnchor();
  const text = "テーマの変数で変える";
  const comments = ["テーマの変数", "変数で変える", "変数"].map(
    (...[quote, index]) =>
      commentAt({ id: `c${String(index + 1)}`, text, quote }),
  );
  // 実行
  const { anchors, orphans } = locateComments({
    ...sources({ text }),
    comments,
  });
  // 検証
  expect(anchors.map(({ start, end }) => text.slice(start, end))).toEqual([
    "テーマの変数",
    "変数",
    "変数で変える",
  ]);
  expect(orphans).toEqual([]);
});

// コードの文字を持たないコメントを以前の規則の文字で探し、コードを含む範囲に変換する（正常系）
test("test_locate_comments_when_legacy", async () => {
  // 準備
  const { commentText, locateComments, LEGACY_TEXT_EXCLUDED } =
    await loadAnchor();
  const root = createRoot(
    "<p>名前を決める。</p><p>設定の <code>theme</code> に名前を記載する。</p>",
  );
  const current = commentText({ root });
  const legacy = commentText({ root, excluded: LEGACY_TEXT_EXCLUDED });
  const sentence = "設定の  に名前を記載する。";
  const comments = [
    commentAt({ id: "c1", text: legacy.text, quote: "名前", from: 7 }),
    commentAt({ id: "c2", text: legacy.text, quote: sentence }),
  ];
  // 実行
  const { anchors, orphans } = locateComments({ current, legacy, comments });
  // 検証
  const found = new Map(
    anchors.map(({ start, end, comments: [first] }) => [
      first?.id,
      { start, text: current.text.slice(start, end) },
    ]),
  );
  expect(orphans).toEqual([]);
  expect(found.get("c1")).toEqual({
    start: current.text.lastIndexOf("名前"),
    text: "名前",
  });
  expect(found.get("c2")?.text).toBe("設定の theme に名前を記載する。");
});

// 箇所にしない範囲を間に含む候補を箇所にする（正常系）
test("test_locate_comments_when_blocked_between", async () => {
  // 準備
  const { commentText, locateComments } = await loadAnchor();
  const root = createRoot(
    "<p>前</p><details open><summary>題</summary><p>後</p></details>",
  );
  const current = commentText({ root });
  // 実行
  const { anchors } = locateComments({
    current,
    legacy: current,
    comments: [commentAt({ id: "c1", text: current.text, quote: "前題後" })],
  });
  // 検証
  expect(anchors).toHaveLength(1);
  expect(anchors[0]).toMatchObject({ start: 0, end: 3 });
});

/** セレクタの要素の中の最初の文字のセクション */
const textIn = ({
  parent,
  selector,
}: {
  parent: ParentNode;
  selector: string;
}): Text => {
  const element = parent.querySelector(selector);
  const node = element
    ? document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()
    : null;
  if (!(node instanceof Text)) {
    throw new Error(`文字が無い: ${selector}`);
  }
  return node;
};

/** 文字のセクションの先頭から、もう 1 つのセクションの末尾までの範囲 */
const rangeBetween = ({ from, to }: { from: Text; to: Text }): Range => {
  const range = document.createRange();
  range.setStart(from, 0);
  range.setEnd(to, to.length);
  return range;
};

/** 選べる場所と選べない場所を並べた範囲の HTML */
const SELECTABLE = [
  '<p class="a">一つ目</p>\n<p class="b">二つ目</p>',
  '<table><tbody><tr><td class="c">甲</td><td class="d">乙</td></tr></tbody></table>',
  '<div class="mdmark-code"><div class="mdmark-code-bar"><span class="bar">ts</span></div><pre class="e"><code>const a</code></pre></div>',
  '<p class="f"><mark class="mdmark-comment-mark">印</mark><span class="g">の後</span></p>',
  '<p><button class="h">押す</button></p><details open><summary class="i">題</summary><p class="j">最後</p></details>',
].join("");

// ブロックをまたぐ選択と、マーカーとコードの中の選択を受け付ける（正常系）
test("test_selected_ends", async () => {
  // 準備
  const { selectedEnds } = await loadAnchor();
  const root = createRoot(SELECTABLE);
  // 実行・検証
  for (const [start, end] of [
    [".a", ".b"],
    [".c", ".d"],
    [".b", ".e"],
    [".f mark", ".g"],
  ] as const) {
    const from = textIn({ parent: root, selector: start });
    const to = textIn({ parent: root, selector: end });
    expect(selectedEnds({ root, range: rangeBetween({ from, to }) })).toEqual({
      first: from,
      last: to,
    });
  }
});

// 範囲の終わりが次のブロックの先頭にある選択で、文字を選んだブロックを返却する（正常系）
test("test_selected_ends_when_triple_clicked", async () => {
  // 準備
  const { selectedEnds } = await loadAnchor();
  const root = createRoot(SELECTABLE);
  const first = textIn({ parent: root, selector: ".a" });
  const next = textIn({ parent: root, selector: ".b" });
  const range = document.createRange();
  range.setStart(first, 0);
  // 実行・検証: 終わりが文字のセクションの先頭と、要素の先頭
  range.setEnd(next, 0);
  expect(selectedEnds({ root, range })).toEqual({ first, last: first });
  range.setEnd(next.parentElement ?? next, 0);
  expect(selectedEnds({ root, range })).toEqual({ first, last: first });
  // 実行・検証: 終わりとの間に、選択できない文字がある
  const label = document.createElement("div");
  label.style.setProperty("user-select", "none");
  label.style.setProperty("-webkit-user-select", "none");
  label.textContent = "ts";
  first.parentElement?.after(label);
  range.setEnd(next, 0);
  expect(selectedEnds({ root, range })).toEqual({ first, last: first });
  // 実行・検証: 始まりが前のブロックの末尾
  range.setStart(first.parentElement ?? first, 1);
  range.setEnd(next, next.length);
  expect(selectedEnds({ root, range })).toEqual({ first: next, last: next });
});

// 始まりか終わりが付けられない場所にある選択を受け付けない（正常系）
test("test_selected_ends_when_excluded", async () => {
  // 準備
  const { selectedEnds } = await loadAnchor();
  const root = createRoot(SELECTABLE);
  const outside = createRoot('<p class="outside">範囲の外</p>');
  const from = textIn({ parent: root, selector: ".a" });
  // 実行・検証
  for (const selector of [".h", ".i", ".bar"]) {
    const to = textIn({ parent: root, selector });
    expect(
      selectedEnds({ root, range: rangeBetween({ from, to }) }),
    ).toBeUndefined();
  }
  expect(
    selectedEnds({
      root,
      range: rangeBetween({
        from,
        to: textIn({ parent: outside, selector: ".outside" }),
      }),
    }),
  ).toBeUndefined();
  // 検証: 付けられない場所を間に含む
  const last = textIn({ parent: root, selector: ".j" });
  expect(
    selectedEnds({ root, range: rangeBetween({ from, to: last }) }),
  ).toEqual({ first: from, last });
});

// 範囲の端が要素か、数えないセクションの場合に、後ろで最初の文字の位置にする（正常系）
test("test_span_of_when_boundary_not_counted", async () => {
  // 準備
  const { commentText, spanOf } = await loadAnchor();
  const root = createRoot("<p>前<button>押す</button>後</p>");
  const paragraph = root.querySelector("p");
  const label = textIn({ parent: root, selector: "button" });
  if (!paragraph) {
    throw new Error("段落が無い");
  }
  const spanFrom = ({
    container,
    offset,
  }: {
    container: Node;
    offset: number;
  }) => {
    const range = document.createRange();
    range.setStart(container, offset);
    range.setEnd(paragraph, paragraph.childNodes.length);
    return spanOf({ collected: commentText({ root }), range });
  };
  // 実行・検証
  expect(spanFrom({ container: paragraph, offset: 1 })).toEqual({
    start: 1,
    end: 2,
  });
  expect(spanFrom({ container: label, offset: 1 })).toEqual({
    start: 1,
    end: 2,
  });
  // 検証: 後ろに数える文字が無い
  paragraph.lastChild?.remove();
  expect(spanFrom({ container: label, offset: 1 })).toEqual({
    start: 1,
    end: 1,
  });
});

// 文字のセクションが置き換わった後も、同じ文字の範囲を作る（正常系）
test("test_range_of", async () => {
  // 準備
  const { commentText, rangeOf, spanOf } = await loadAnchor();
  const root = createRoot("<p>前</p><pre><code>const a = 1;</code></pre>");
  const node = textIn({ parent: root, selector: "code" });
  const range = document.createRange();
  range.setStart(node, 2);
  range.setEnd(node, 7);
  const span = spanOf({ collected: commentText({ root }), range });
  const code = root.querySelector("code");
  if (code) {
    code.innerHTML = "<span>const</span> <span>a</span> = <span>1</span>;";
  }
  // 実行
  const collected = commentText({ root });
  // 検証
  expect(rangeOf({ collected, span })?.toString()).toBe("nst a");
  expect(rangeOf({ collected, span: { start: 99, end: 100 } })).toBeUndefined();
});
