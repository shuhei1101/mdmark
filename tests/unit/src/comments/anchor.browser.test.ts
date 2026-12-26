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

// コードとビューの操作の文字を除く（正常系）
test("test_comment_text", async () => {
  // 準備
  const { commentText } = await loadAnchor();
  const root = createRoot(
    '<p>段落の文字</p><code>コードの文字</code><div class="mdmark-view-switch">切り替えの文字</div>',
  );
  // 実行
  const { text } = commentText(root);
  // 検証
  expect(text).toBe("段落の文字");
});

// ボタンなどの中の文字を数え、箇所にしない範囲として返却する（正常系）
test("test_comment_text_when_blocked", async () => {
  // 準備
  const { commentText } = await loadAnchor();
  const outside = createRoot("<button></button>");
  const root = document.createElement("div");
  root.innerHTML =
    '<p>前</p><button>開く</button><details><summary>題</summary></details><p class="mdmark-tab-title">甲</p><p>後</p>';
  outside.querySelector("button")?.append(root);
  // 実行
  const { text, blocked } = commentText(root);
  // 検証
  expect(text).toBe("前開く題甲後");
  expect(blocked.map(({ start, end }) => text.slice(start, end))).toEqual([
    "開く",
    "題",
    "甲",
  ]);
});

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
    text: TEXT,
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
  const { anchors, orphans } = locateComments({ text, comments: [target] });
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
    text: TEXT,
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
    text: TEXT,
    comments: [first, second],
  });
  // 検証
  expect(anchors).toEqual([
    { start: SECOND, end: SECOND + 2, comments: [first, second] },
  ]);
  expect(orphans).toEqual([]);
});

// 箇所にしない範囲に重なる候補を飛ばし、残りの候補に付ける（正常系）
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
    text: TEXT,
    comments: [matched, changed],
    blocked: [{ start: first + 1, end: first + 2 }],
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
      text,
      comments: [target],
      blocked: [{ start, end: start + 2 }],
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
    text: IGNORED_TEXT,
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
    text: IGNORED_TEXT,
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
    text: IGNORED_TEXT,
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
    text: IGNORED_TEXT,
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
