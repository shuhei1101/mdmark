import { afterEach, expect, test } from "vitest";
import type * as MarksModule from "../../../../src/comments/marks.interact.ts";
import type { MdmarkComment } from "../../../../src/comments/spec.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** マーカーの管理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMarks = () =>
  loadSource(
    import.meta.glob<typeof MarksModule>(
      "../../../../src/comments/marks.interact.ts",
    ),
  );

/** 本文の文字を集める処理を読み込む */
const loadAnchor = () => import("../../../../src/comments/anchor.ts");

const roots: HTMLElement[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    root.remove();
  }
});

/** HTML を入れた範囲の要素をページに配置する */
const createRoot = (html: string): HTMLElement => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  roots.push(root);
  return root;
};

/** 箇所の指定。`comments` を省くと、箇所ごとに 1 件のコメントを付ける */
type Place = { quote: string; ids?: string[] };

/** 本文の文字と、選んだ文字ごとの箇所を作る */
const collect = async ({
  root,
  places,
}: {
  root: HTMLElement;
  places: Place[];
}) => {
  const { commentText } = await loadAnchor();
  const collected = commentText({ root });
  const anchors = places.map((...[{ quote, ids }, index]) => {
    const start = collected.text.indexOf(quote);
    const comments = (ids ?? [`c${String(index + 1)}`]).map(
      (id): MdmarkComment => ({
        id,
        quote,
        prefix: "",
        suffix: "",
        body: `本文 ${id}`,
      }),
    );
    return { start, end: start + quote.length, comments };
  });
  return { collected, anchors };
};

/** 範囲の要素にマーカーを付け、マーカーの操作を返却する */
const applied = async ({ html, places }: { html: string; places: Place[] }) => {
  const { createCommentMarks } = await loadMarks();
  const root = createRoot(html);
  const marks = createCommentMarks(root);
  marks.apply(await collect({ root, places }));
  const elements = [
    ...root.querySelectorAll<HTMLElement>("mark.mdmark-comment-mark"),
  ];
  return { root, marks, elements };
};

/** 属性を持つマーカーの文字 */
const textsWith = ({
  elements,
  name,
}: {
  elements: HTMLElement[];
  name: string;
}): string[] =>
  elements
    .filter((element) => element.hasAttribute(name))
    .map((element) => element.textContent);

/** 文中のコードを持つ段落の文 */
const SENTENCE = "設定の theme に名前を記載する。";

/** 文中のコードを持つ段落 */
const SENTENCE_HTML = "<p>設定の <code>theme</code> に名前を記載する。</p>";

/** 色分けした 2 行のコードブロック */
const CODE_HTML =
  "<pre><code><b>const</b> <b>a</b> = <b>1</b>;\n<b>const</b> <b>b</b> = <b>2</b>;</code></pre>";

/** 色分けした 2 行のコードブロックの文字 */
const CODE_TEXT = "const a = 1;\nconst b = 2;";

/** 一部が重なる 2 つの箇所 */
const OVERLAPPED = {
  html: "<p>テーマの変数で変える</p>",
  places: [
    { quote: "テーマの変数", ids: ["c1", "c2"] },
    { quote: "変数で変える", ids: ["c3"] },
  ],
};

// 重なる箇所を境界で区切る（正常系）
test("test_split_anchors_when_overlapped", async () => {
  // 準備
  const { splitAnchors } = await loadMarks();
  const root = createRoot(OVERLAPPED.html);
  // 実行
  const pieces = splitAnchors(
    await collect({ root, places: OVERLAPPED.places }),
  );
  // 検証
  expect(
    pieces.map(({ node, from, to, anchors }) => [
      node.data.slice(from, to),
      anchors.length,
    ]),
  ).toEqual([
    ["テーマの", 1],
    ["変数", 2],
    ["で変える", 1],
  ]);
});

// 中に含まれる箇所と、始まりが同じ箇所を区切る（正常系）
test("test_split_anchors_when_nested", async () => {
  // 準備
  const { splitAnchors } = await loadMarks();
  const root = createRoot("<p>abcdef</p>");
  // 実行
  const pieces = splitAnchors(
    await collect({
      root,
      places: [{ quote: "abcdef" }, { quote: "ab" }, { quote: "cd" }],
    }),
  );
  // 検証
  expect(
    pieces.map(({ node, from, to, anchors }) => [
      node.data.slice(from, to),
      anchors.map(({ start, end }) => [start, end]),
    ]),
  ).toEqual([
    [
      "ab",
      [
        [0, 2],
        [0, 6],
      ],
    ],
    [
      "cd",
      [
        [0, 6],
        [2, 4],
      ],
    ],
    ["ef", [[0, 6]]],
  ]);
});

// ブロックの間の空白と、箇所にしない範囲を返却しない（正常系）
test("test_split_anchors_when_across_blocks", async () => {
  // 準備
  const { splitAnchors } = await loadMarks();
  const { commentText } = await loadAnchor();
  const root = createRoot(
    "<table>\n<tbody>\n<tr>\n<td>甲</td>\n<td>乙</td>\n</tr>\n<tr><td>丙</td></tr>\n</tbody></table>\n<ul><li>\n<p>丁</p>\n<p>戊</p>\n</li></ul>\n<details open><summary>題</summary><p>己</p></details>",
  );
  const collected = commentText({ root });
  // 実行
  const pieces = splitAnchors({
    collected,
    anchors: [{ start: 0, end: collected.text.length, comments: [] }],
  });
  // 検証
  expect(pieces.map(({ node, from, to }) => node.data.slice(from, to))).toEqual(
    ["甲", "乙", "丙", "丁", "戊", "己"],
  );
});

// コードブロックを行ごとに区切り、単語の間の空白を残す（正常系）
test("test_split_anchors_when_code", async () => {
  // 準備
  const { splitAnchors } = await loadMarks();
  const root = createRoot(CODE_HTML);
  // 実行
  const texts = splitAnchors(
    await collect({ root, places: [{ quote: CODE_TEXT }] }),
  ).map(({ node, from, to }) => node.data.slice(from, to));
  // 検証
  expect(texts.join("")).toBe(CODE_TEXT.replace("\n", ""));
  expect(texts.some((text) => text.includes("\n"))).toBe(false);
  expect(texts).toContain(" ");
});

// 組み合わせごとに最初のマーカーのみを Tab で止め、元の文字へ戻せる（正常系）
test("test_create_comment_marks", async () => {
  // 準備・実行
  const { root, marks, elements } = await applied({
    html: SENTENCE_HTML,
    places: [{ quote: SENTENCE }],
  });
  // 検証
  expect(elements.map((element) => element.textContent)).toEqual([
    "設定の ",
    "theme",
    " に名前を記載する。",
  ]);
  for (const name of ["tabindex", "role", "aria-expanded"]) {
    expect(textsWith({ elements, name })).toEqual(["設定の "]);
  }
  // 実行・検証: 元に戻す
  marks.clear();
  expect(root.innerHTML).toBe(SENTENCE_HTML);
  expect(root.querySelector("p")?.childNodes).toHaveLength(3);
  expect(marks.marked.size).toBe(0);
});

// 重なる文字のマーカーが、範囲ごとのまとまりを返却する（正常系）
test("test_create_comment_marks_when_overlapped", async () => {
  // 準備・実行
  const { root, marks, elements } = await applied(OVERLAPPED);
  // 検証
  const groups = marks.groupsOf(defined(elements[1]));
  expect(
    groups.map(({ quote, comments }) => [quote, comments.map(({ id }) => id)]),
  ).toEqual([
    ["テーマの変数", ["c1", "c2"]],
    ["変数で変える", ["c3"]],
  ]);
  expect(textsWith({ elements, name: "data-overlap" })).toEqual([
    "テーマの",
    "変数",
  ]);
  expect(root.querySelector("mark mark")).toBeNull();
  expect(marks.withId("c3").map((mark) => mark.textContent)).toEqual([
    "変数",
    "で変える",
  ]);
});

// 開いたマーカーと組み合わせが同じ全てのマーカーを線で囲む（正常系）
test("test_create_comment_marks_when_opened", async () => {
  // 準備
  const { marks, elements } = await applied({
    html: SENTENCE_HTML,
    places: [{ quote: SENTENCE }],
  });
  const states = (): Array<string | null> =>
    elements.map((element) => element.getAttribute("aria-expanded"));
  // 実行・検証
  marks.setOpened(elements[1]);
  expect(textsWith({ elements, name: "data-expanded" })).toHaveLength(3);
  expect(states()).toEqual(["true", null, null]);
  expect(textsWith({ elements, name: "data-join-start" })).toEqual([]);
  expect(textsWith({ elements, name: "data-join-end" })).toEqual([]);
  expect(marks.sameAs(defined(elements[1]))).toEqual(elements);
  marks.setOpened(undefined);
  expect(textsWith({ elements, name: "data-expanded" })).toEqual([]);
  expect(states()).toEqual(["false", null, null]);
});

/** 行ごとの、線をつなぐ属性を持たないマーカーの文字 */
const openEnds = (elements: HTMLElement[]): string[][] =>
  ["data-join-start", "data-join-end"].map((name) =>
    elements
      .filter((element) => !element.hasAttribute(name))
      .map((element) => element.textContent),
  );

// 連続するマーカーの間の線を省き、コードの行ごとに閉じる（正常系）
test("test_create_comment_marks_when_joined", async () => {
  // 準備: 改行で分けた構造と、行の要素に分けた構造
  const line = (text: string): string =>
    `<span class="mdmark-code-line"><span class="mdmark-code-text">${text}</span></span>`;
  const divided = `<pre><code>${line("<b>const</b> a;")}${line("<b>const</b> b;")}</code></pre>`;
  for (const { html, quote, ends } of [
    { html: CODE_HTML, quote: CODE_TEXT, ends: [";", ";"] },
    { html: divided, quote: "const a;const b;", ends: [" a;", " b;"] },
  ]) {
    const { marks, elements } = await applied({ html, places: [{ quote }] });
    // 実行
    marks.setFocused("c1");
    // 検証
    expect(marks.focusedId()).toBe("c1");
    expect(textsWith({ elements, name: "data-focused" })).toHaveLength(
      elements.length,
    );
    expect(openEnds(elements)).toEqual([["const", "const"], ends]);
  }
});

// 強調と吹き出しの線をつながない（正常系）
test("test_create_comment_marks_when_focused_and_opened", async () => {
  // 準備
  const { marks, elements } = await applied(OVERLAPPED);
  // 実行
  marks.setFocused("c1");
  marks.setOpened(elements[2]);
  // 検証
  expect(textsWith({ elements, name: "data-join-end" })).toEqual(["テーマの"]);
  expect(textsWith({ elements, name: "data-join-start" })).toEqual(["変数"]);
  expect(textsWith({ elements, name: "data-expanded" })).toEqual(["で変える"]);
});

// コメントを全てのマーカーから除き、残るマーカーの要素を保つ（正常系）
test("test_create_comment_marks_when_removed", async () => {
  // 準備
  const { root, marks, elements } = await applied(OVERLAPPED);
  // 実行
  marks.remove("c3");
  // 検証
  const rest = [...root.querySelectorAll<HTMLElement>("mark")];
  expect(rest).toEqual(elements.slice(0, 2));
  expect(rest.map((mark) => mark.textContent)).toEqual(["テーマの", "変数"]);
  expect(textsWith({ elements: rest, name: "tabindex" })).toEqual(["テーマの"]);
  expect(marks.groupsOf(defined(elements[2]))).toEqual([]);
  expect(marks.withId("c3")).toEqual([]);
  // 実行・検証: 本文を書き換える
  marks.update({ id: "c1", body: "書き換えた本文" });
  expect(marks.marked.get(defined(rest[1]))?.[0]?.body).toBe("書き換えた本文");
});

// 引数の値が変わったマーカーのみ属性を書き換える（正常系）
test("test_create_comment_marks_when_unchanged", async () => {
  // 準備
  const { root, marks, elements } = await applied({
    html: "<p>一つ目の段落</p><p>二つ目の段落</p>",
    places: [{ quote: "一つ目" }, { quote: "二つ目" }],
  });
  const observer = new MutationObserver(() => {});
  observer.observe(root, { attributes: true, subtree: true });
  // 実行・検証
  marks.setOpened(elements[0]);
  const changed = observer.takeRecords().map(({ target }) => target);
  expect(new Set(changed)).toEqual(new Set([elements[0]]));
  marks.setOpened(elements[0]);
  expect(observer.takeRecords()).toEqual([]);
  observer.disconnect();
});
