import { expect, vi } from "vitest";
import type { MdmarkComment } from "../../../src/index.ts";

/** 選ぶ範囲の片方の端（要素の中の文字 `text` の、始まりか終わり） */
export type TextEnd = {
  /** 文字を持つ要素 */
  element: Element;
  /** 要素の中で最初に一致する文字 */
  text: string;
};

/** 要素の中の文字の位置を、文字のセクションと、その中の位置にする */
const pointAt = ({
  element,
  offset,
  isEnd,
}: {
  element: Element;
  offset: number;
  /** 範囲の終わりか（セクションの末尾を指せる） */
  isEnd: boolean;
}): { node: Text; offset: number } => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let rest = offset;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (isEnd ? rest <= text.length : rest < text.length) {
      return { node: text, offset: rest };
    }
    rest -= text.length;
  }
  throw new Error("選ぶ位置に文字が無い");
};

/** 要素の中の文字の始まりの位置（無ければ失敗する） */
const offsetOf = ({ element, text }: TextEnd): number => {
  const offset = element.textContent.indexOf(text);
  if (offset < 0) {
    throw new Error(`選ぶ文字が無い: ${text}`);
  }
  return offset;
};

/** `from` の文字の始まりから、`to` の文字の終わりまでを選ぶ */
export const selectBetween = ({
  from,
  to,
}: {
  from: TextEnd;
  to: TextEnd;
}): void => {
  const start = pointAt({
    element: from.element,
    offset: offsetOf(from),
    isEnd: false,
  });
  const end = pointAt({
    element: to.element,
    offset: offsetOf(to) + to.text.length,
    isEnd: true,
  });
  window
    .getSelection()
    ?.setBaseAndExtent(start.node, start.offset, end.node, end.offset);
};

/** 画面に出ているコメントのボタン（コメントを付けられる要素が 2 つ以上あるページでは、全ての要素のもの） */
export const shownCommentButtons = (): HTMLElement[] =>
  [...document.querySelectorAll<HTMLElement>(".mdmark-comment-add")].filter(
    (button) => !button.hidden,
  );

/** コメントのボタンがちょうど 1 つ出るまで待って返却する */
export const waitCommentButton = (): Promise<HTMLElement> =>
  vi.waitFor(() => {
    const [button, ...others] = shownCommentButtons();
    if (!button || others.length > 0) {
      throw new Error("コメントのボタンが 1 つ出ていない");
    }
    return button;
  });

/** 選びの受け取りが動き終わるのを待ち、コメントのボタンが出ないことを確認する */
export const expectNoCommentButton = async (label: string): Promise<void> => {
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(shownCommentButtons(), label).toEqual([]);
};

/** 開いている入力欄の本文の欄 */
export const commentField = (): HTMLTextAreaElement => {
  const field = document.querySelector<HTMLTextAreaElement>(
    ".mdmark-comment-form textarea",
  );
  if (!field) {
    throw new Error("コメントの入力欄が開かない");
  }
  return field;
};

/** 開いている入力欄に本文を記載する */
export const typeComment = (body: string): void => {
  const field = commentField();
  field.value = body;
  field.dispatchEvent(new Event("input", { bubbles: true }));
};

/** 開いている入力欄を保存し、入力欄が閉じるまで待つ */
export const submitComment = async (): Promise<void> => {
  document
    .querySelector<HTMLElement>(".mdmark-comment-form .is-primary")
    ?.click();
  await vi.waitFor(() => {
    expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  });
};

/** 選んだ文字にコメントを付け、ボタンの直前にあった要素を返却する */
export const commentOn = async ({
  from,
  to,
  body,
}: {
  from: TextEnd;
  to: TextEnd;
  /** コメントの本文 */
  body: string;
}): Promise<Element | null> => {
  selectBetween({ from, to });
  const button = await waitCommentButton();
  const host = button.previousElementSibling;
  button.click();
  typeComment(body);
  await submitComment();
  return host;
};

/** 要素の中のコメントのマーカーを、本文に出る順に並べて返却する */
export const commentMarks = (root: ParentNode): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("mark.mdmark-comment-mark"),
];

/** 要素の中のコメントのマーカーの文字をつなぐ */
export const markedText = (root: ParentNode): string =>
  commentMarks(root)
    .map((mark) => mark.textContent)
    .join("");

/** マーカーを押し、開いた吹き出しのタイトルとコメントの本文を返却する */
export const pressMark = (
  mark: HTMLElement | undefined,
): { title: string; bodies: string[] } => {
  mark?.click();
  const bubble = document.querySelector(".mdmark-comment-bubble");
  return {
    title:
      bubble?.querySelector(".mdmark-comment-head .mdmark-comment-quote")
        ?.textContent ?? "",
    bodies: [...(bubble?.querySelectorAll(".mdmark-comment-body") ?? [])].map(
      (body) => body.textContent.trim(),
    ),
  };
};

/** 保存したコメントを次の `load` で返却する、読み込みと保存の関数。`save` は `s1` から順に `id` を振る */
export const createKeepingStore = (initial: MdmarkComment[] = []) => {
  const saved = [...initial];
  return {
    saved,
    load: vi.fn(() => Promise.resolve([...saved])),
    save: vi.fn(
      ({
        comment,
      }: {
        docId: string;
        comment: Omit<MdmarkComment, "id">;
      }): Promise<MdmarkComment> => {
        const stored = { id: `s${String(saved.length + 1)}`, ...comment };
        saved.push(stored);
        return Promise.resolve(stored);
      },
    ),
  };
};

/** コメントを付けられる範囲の確認に使用する本文: 文中のコードを含む段落・コードブロック・2 列の表 */
export const RANGE_HTML =
  "<p>設定の <code>theme</code> に名前を記載する。</p><pre><code>const a = 1;</code></pre><table><tbody><tr><td>甲</td><td>乙</td></tr></tbody></table>";

/** `RANGE_HTML` の本文で選ぶ 4 通りの範囲と、選んだ文字に含まれるべき文字。4 つ目は、1 つ目のマーカーの中から始まる */
export const rangesIn = (
  root: ParentNode,
): Array<{ from: TextEnd; to: TextEnd; body: string; texts: string[] }> => {
  const find = (selector: string): Element => {
    const element = root.querySelector(selector);
    if (!element) {
      throw new Error(`要素が無い: ${selector}`);
    }
    return element;
  };
  const paragraph = find("p");
  const pre = find("pre");
  return [
    {
      from: { element: paragraph, text: "設定の" },
      to: { element: paragraph, text: "記載する。" },
      body: "段落",
      texts: ["設定の theme に名前を記載する。"],
    },
    {
      from: { element: paragraph, text: "記載する。" },
      to: { element: pre, text: "const a = 1;" },
      body: "段落とコード",
      texts: ["記載する。", "const a = 1;"],
    },
    {
      from: { element: find("td:first-child"), text: "甲" },
      to: { element: find("td:last-child"), text: "乙" },
      body: "セル",
      texts: ["甲", "乙"],
    },
    {
      from: { element: paragraph, text: "theme" },
      to: { element: paragraph, text: "名前" },
      body: "重なる範囲",
      texts: ["theme に名前"],
    },
  ];
};

/** `rangesIn` の 4 件のマーカーが、選んだ文字のみに入れ子にならずに付き、重なる文字から両方のコメントを開けることを確認する */
export const expectRangesMarked = (root: ParentNode): void => {
  const textOf = (selector: string): string => {
    const element = root.querySelector(selector);
    return element ? markedText(element) : "";
  };
  expect(textOf("p")).toBe("設定の theme に名前を記載する。");
  expect(textOf("pre")).toBe("const a = 1;");
  expect(textOf("table")).toBe("甲乙");
  expect(root.querySelector("mark mark")).toBeNull();
  expect(root.querySelector(".mdmark-comment-orphans")).toBeNull();
  const overlapped = commentMarks(root).find(
    (mark) => mark.textContent === "theme",
  );
  expect(pressMark(overlapped)).toEqual({
    title: "コメント 2 件",
    bodies: ["段落", "重なる範囲"],
  });
  document.querySelector<HTMLElement>(".mdmark-comment-close")?.click();
};
