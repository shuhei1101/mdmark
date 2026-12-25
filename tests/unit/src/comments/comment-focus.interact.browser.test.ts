import { afterEach, beforeAll, expect, test } from "vitest";
import type * as CommentFocusModule from "../../../../src/comments/comment-focus.interact.ts";
import type { MdmarkComment } from "../../../../src/comments/spec.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { elementOf } from "../../../checked.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import {
  addOutsideButton,
  removeOutsideButtons,
} from "../../helpers/unpressable-table.ts";

/** コメントのフォーカスの記録と復元を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFocus = () =>
  loadSource(
    import.meta.glob<typeof CommentFocusModule>(
      "../../../../src/comments/comment-focus.interact.ts",
    ),
  );

beforeAll(() => {
  addStyles();
});

afterEach(() => {
  removeOutsideButtons();
  removeRoots();
});

/** コメントのマーカーと、マーカーに付いたコメント */
type Marks = Map<HTMLElement, MdmarkComment[]>;

/** 本文の段落に、コメントのマーカーを `ids` の順に配置する（前のマーカーは取り除く） */
const putMarks = ({
  root,
  ids,
}: {
  root: HTMLElement;
  ids: string[];
}): Marks => {
  const paragraph = elementOf({
    value: root.querySelector("p"),
    type: HTMLParagraphElement,
  });
  const marks: Marks = new Map(
    ids.map((id) => {
      const mark = document.createElement("mark");
      mark.className = "mdmark-comment-mark";
      mark.tabIndex = 0;
      mark.textContent = id;
      return [
        mark,
        [{ id, quote: id, prefix: "", suffix: "", body: "コメント" }],
      ];
    }),
  );
  paragraph.replaceChildren(...marks.keys());
  return marks;
};

/** コメントのマーカーを持つ本文 */
const setUp = (ids: string[]) => {
  const root = createRootFromHtml('<p>本文</p><a href="#top">先頭へ</a>');
  const marked = putMarks({ root, ids });
  return { root, marked, marks: [...marked.keys()] };
};

/** 文字か入力欄を持つ枠を、本文の外に配置する */
const createPopover = (html: string): HTMLElement =>
  elementOf({
    value: createRootFromHtml(html).firstElementChild,
    type: HTMLElement,
  });

// マーカー・吹き出し・入力欄のフォーカスを記録し、本文の要素のフォーカスは記録しない（正常系）
test("test_capture_comment_focus", async () => {
  // 準備
  const { captureCommentFocus } = await loadFocus();
  const { root, marked, marks } = setUp(["c-1", "c-2"]);
  const mark = defined(marks[0]);
  const block = elementOf({
    value: root.querySelector("p"),
    type: HTMLParagraphElement,
  });
  const bubble = createPopover(
    '<div><button type="button">閉じる</button></div>',
  );
  const form = createPopover("<div><textarea></textarea></div>");
  const addButton = createPopover('<button type="button">コメント</button>');
  const quoted = document.createRange();
  quoted.selectNodeContents(mark);
  const link = elementOf({
    value: root.querySelector("a"),
    type: HTMLAnchorElement,
  });
  const cases = [
    { target: mark, options: {} },
    {
      target: elementOf({
        value: bubble.querySelector("button"),
        type: HTMLButtonElement,
      }),
      options: { popover: { element: bubble, mark } },
    },
    {
      target: elementOf({
        value: form.querySelector("textarea"),
        type: HTMLTextAreaElement,
      }),
      options: { popover: { element: form }, quoted },
    },
    { target: addButton, options: { quoted } },
    { target: link, options: {} },
  ];
  // 実行
  const records = cases.map(({ target, options }) => {
    target.focus();
    expect(document.activeElement).toBe(target);
    return captureCommentFocus({ marked, controls: [addButton], ...options });
  });
  // 検証
  const order = ["c-1", "c-2"];
  expect(records).toEqual([
    { ids: ["c-1"], order, block },
    { ids: ["c-1"], order, block },
    { ids: [], order, block },
    { ids: [], order, block },
    undefined,
  ]);
});

// 同じコメント、次、前、先頭のマーカーの順に戻す（正常系）
test("test_restore_comment_focus_when_mark", async () => {
  // 準備
  const { captureCommentFocus, restoreCommentFocus } = await loadFocus();
  const cases = [
    { ids: ["c-1", "c-2", "c-3"], expected: "c-2" },
    { ids: ["c-1", "c-3"], expected: "c-3" },
    { ids: ["c-1"], expected: "c-1" },
    { ids: ["x-1", "x-2"], expected: "x-1" },
  ];
  for (const { ids, expected } of cases) {
    const { root, marked, marks } = setUp(["c-1", "c-2", "c-3"]);
    defined(marks[1]).focus();
    const record = defined(captureCommentFocus({ marked, controls: [] }));
    // 実行
    restoreCommentFocus({ root, marked: putMarks({ root, ids }), record });
    // 検証
    expect(document.activeElement?.localName).toBe("mark");
    expect(document.activeElement?.textContent).toBe(expected);
  }
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
});

// マーカーが無ければブロックへ、ブロックが無ければ要素へ移す（正常系）
test("test_restore_comment_focus_when_no_mark", async () => {
  // 準備
  const { captureCommentFocus, restoreCommentFocus } = await loadFocus();
  /** `c-1` のマーカーか、選んだ文字の入力欄のフォーカスを記録する */
  const capture = ({
    kind,
    marked,
    block,
  }: {
    kind: "mark" | "form";
    marked: Marks;
    block: HTMLElement;
  }) => {
    if (kind === "mark") {
      block.querySelector("mark")?.focus();
      return defined(captureCommentFocus({ marked, controls: [] }));
    }
    const form = createPopover("<div><textarea></textarea></div>");
    const quoted = document.createRange();
    quoted.selectNodeContents(block);
    form.querySelector("textarea")?.focus();
    const record = captureCommentFocus({
      marked,
      controls: [],
      popover: { element: form },
      quoted,
    });
    form.remove();
    return defined(record);
  };
  const cases = [
    { kind: "mark", isBlockRemoved: false },
    { kind: "mark", isBlockRemoved: true },
    { kind: "form", isBlockRemoved: false },
    { kind: "form", isBlockRemoved: true },
  ] as const;
  for (const { kind, isBlockRemoved } of cases) {
    const { root, marked, marks } = setUp(["c-1"]);
    const block = defined(defined(marks[0]).parentElement);
    const record = capture({ kind, marked, block });
    const rest = putMarks({ root, ids: [] });
    if (isBlockRemoved) {
      block.remove();
    }
    // 実行
    restoreCommentFocus({ root, marked: rest, record });
    // 検証
    const target = isBlockRemoved ? root : block;
    expect(document.activeElement).toBe(target);
    expect(target.getAttribute("tabindex")).toBe("-1");
  }
});

// 待つ間に別の要素へ移ったフォーカスは変えない（正常系）
test("test_restore_comment_focus_when_moved", async () => {
  // 準備
  const { captureCommentFocus, restoreCommentFocus } = await loadFocus();
  const { root, marked, marks } = setUp(["c-1"]);
  defined(marks[0]).focus();
  const record = defined(captureCommentFocus({ marked, controls: [] }));
  const next = putMarks({ root, ids: ["c-1"] });
  const outside = addOutsideButton({ root, place: "after" });
  outside.focus();
  // 実行
  restoreCommentFocus({ root, marked: next, record });
  // 検証
  expect(document.activeElement).toBe(outside);
});
