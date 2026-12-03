import { afterEach, expect, inject, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type {
  MdmarkComment,
  MdmarkCommentDraft,
  MdmarkCommentEditDetail,
  MdmarkCommentQuoteDetail,
  MdmarkCommentRemoveDetail,
} from "../../../src/index.ts";

/** コメントのカスタム要素のプロパティ */
type CommentsElement = HTMLElement & {
  comments?: unknown;
  editable?: unknown;
  removable?: unknown;
  externalForm?: unknown;
  matchIgnore?: unknown;
};

/** 要素の中の本文 */
const TEXT = "導入の手順を整える。";

const placed: HTMLElement[] = [];
let built: Promise<unknown> | undefined;
let stylesheetLoaded: Promise<void> | undefined;

afterEach(() => {
  for (const element of placed.splice(0)) {
    element.remove();
  }
  window.getSelection()?.removeAllRanges();
  sessionStorage.clear();
});

/** ビルドした配布物のファイルを、テスト用の開発サーバーが配る URL にする */
const distUrl = (file: string): string =>
  `/@fs${inject("builtRoot")}/dist/${file}`;

/** ビルドした CSS と JS を 1 度だけ読み込み、部品のカスタム要素を登録した状態にする */
const loadBuilt = async (): Promise<void> => {
  stylesheetLoaded ??= new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = distUrl("index.css");
    link.onload = () => resolve();
    link.onerror = reject;
    document.head.append(link);
  });
  await stylesheetLoaded;
  built ??= import(/* @vite-ignore */ distUrl("index.js"));
  await built;
};

/** 要素をページに配置し、後ろに文字 `後ろの段落` の `p` を続ける */
const place = <T extends HTMLElement>(element: T): T => {
  const wrapper = document.createElement("div");
  const after = document.createElement("p");
  after.className = "after";
  after.textContent = "後ろの段落";
  wrapper.append(element, after);
  document.body.append(wrapper);
  placed.push(wrapper);
  return element;
};

/** `導入の手順を整える。` の `p` を持つ <mdmark-comments> を配置する */
const createComments = async (): Promise<CommentsElement> => {
  await loadBuilt();
  const element = document.createElement("mdmark-comments") as CommentsElement;
  element.innerHTML = `<p>${TEXT}</p>`;
  return place(element);
};

/** 要素の中の最初の文字の範囲を選ぶ */
const select = (paragraph: Element, start: number, end: number): void => {
  const node = paragraph.firstChild;
  if (!node) {
    throw new Error("選ぶ文字が無い");
  }
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
};

/** 隠れていないコメントのボタン */
const visibleButton = (): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(".mdmark-comment-add")].find(
    (button) => !button.hidden,
  );

/** 付いたマーカー */
const mark = (element: HTMLElement): HTMLElement | null =>
  element.querySelector<HTMLElement>("mark.mdmark-comment-mark");

/** 値が無ければ、無いものの名前で例外を投げる */
const must = <T>(value: T | null | undefined, what: string): T => {
  if (value === null || value === undefined) {
    throw new Error(`${what}が無い`);
  }
  return value;
};

/** `root` の中の `selector` の要素を押す */
const clickIn = (root: ParentNode, selector: string): void => {
  must(root.querySelector<HTMLElement>(selector), selector).click();
};

/** 開いている吹き出し */
const bubble = (): HTMLElement =>
  must(
    document.querySelector<HTMLElement>(".mdmark-comment-bubble"),
    "吹き出し",
  );

/** 吹き出しの本文の文字 */
const bubbleBody = (): string =>
  bubble().querySelector(".mdmark-comment-body")?.textContent ?? "";

/** `root` の中の本文の欄に記載して、保存のボタンを押す */
const writeAndSave = (root: ParentNode, body: string): void => {
  const field = must(root.querySelector("textarea"), "本文の欄");
  field.value = body;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  clickIn(root, ".is-primary");
};

// 選んだ文字にコメントを記載して保存すると保存のイベントを送信し、アプリが指定し直したコメントでマーカーを付ける（正常系）
test("test_normal", async () => {
  // 準備
  const element = await createComments();
  const saved: MdmarkComment[] = [];
  const drafts: MdmarkCommentDraft[] = [];
  element.addEventListener("mdmark-comment-save", (event) => {
    const draft = (event as CustomEvent<MdmarkCommentDraft>).detail;
    drafts.push(draft);
    saved.push({ id: `c-${saved.length + 1}`, ...draft });
    element.comments = [...saved];
  });
  element.comments = [];
  const outside = document.createElement("p");
  outside.textContent = "要素の外の文";
  place(outside);
  // 実行: 要素の外の文字を選ぶ
  select(outside, 0, 3);
  await new Promise((resolve) => setTimeout(resolve, 100));
  // 検証: ボタンは出ない
  expect(visibleButton()).toBeUndefined();
  // 実行: 要素の中の文字を選び、コメントを記載して保存する
  const paragraph = must(element.querySelector(":scope > p"), "段落");
  select(paragraph, 0, 5);
  await vi.waitFor(() => expect(visibleButton()).toBeDefined());
  must(visibleButton(), "コメントのボタン").click();
  writeAndSave(
    must(document.querySelector(".mdmark-comment-form"), "入力欄"),
    "手順の数を <b>3</b> にする",
  );
  // 検証: 保存のイベントが 1 回届き、指定し直したコメントでマーカーが付く
  expect(drafts).toEqual([
    {
      quote: "導入の手順",
      prefix: "",
      suffix: "を整える。",
      body: "手順の数を <b>3</b> にする",
    },
  ]);
  await vi.waitFor(() => expect(mark(element)?.textContent).toBe("導入の手順"));
  must(mark(element), "マーカー").click();
  expect(bubbleBody()).toBe("手順の数を <b>3</b> にする");
  expect(bubble().querySelector("b")).toBeNull();
  // editable・removable を省くと「編集」「削除」を出さない
  expect(bubble().querySelector('[data-action="edit"]')).toBeNull();
  expect(bubble().querySelector('[data-action="remove"]')).toBeNull();
  expect(paragraph.textContent).toBe(TEXT);
});

// editable・removable を指定すると吹き出しに「編集」「削除」を出し、操作をイベントで送信する（正常系）
test("test_normal_when_edited_and_removed", async () => {
  // 準備
  const element = await createComments();
  let comments: MdmarkComment[] = [
    {
      id: "c-1",
      quote: "導入の手順",
      prefix: "",
      suffix: "を整える。",
      body: "手順の数を 3 にする",
    },
  ];
  const edits: MdmarkCommentEditDetail[] = [];
  const removes: MdmarkCommentRemoveDetail[] = [];
  element.addEventListener("mdmark-comment-edit", (event) => {
    const detail = (event as CustomEvent<MdmarkCommentEditDetail>).detail;
    edits.push(detail);
    comments = comments.map((item) =>
      item.id === detail.id ? { ...item, body: detail.body } : item,
    );
    element.comments = comments;
  });
  element.addEventListener("mdmark-comment-remove", (event) => {
    const detail = (event as CustomEvent<MdmarkCommentRemoveDetail>).detail;
    removes.push(detail);
    comments = comments.filter((item) => item.id !== detail.id);
    element.comments = comments;
  });
  element.editable = true;
  element.removable = true;
  element.comments = comments;
  await vi.waitFor(() => expect(mark(element)).not.toBeNull());
  // 実行: 吹き出しを開き、本文を編集して確定する
  must(mark(element), "マーカー").click();
  expect(bubble().querySelector('[data-action="remove"]')).not.toBeNull();
  clickIn(bubble(), '[data-action="edit"]');
  writeAndSave(bubble(), "手順の数を 4 にする");
  // 検証
  expect(edits).toEqual([{ id: "c-1", body: "手順の数を 4 にする" }]);
  // 指定し直したコメントでマーカーを付け直すまで待つ
  await vi.waitFor(() => {
    must(mark(element), "マーカー").click();
    expect(bubbleBody()).toBe("手順の数を 4 にする");
  });
  // 実行: 削除を押して確定する
  clickIn(bubble(), '[data-action="remove"]');
  clickIn(bubble(), '[data-action="confirm-remove"]');
  // 検証
  expect(removes).toEqual([{ id: "c-1" }]);
  await vi.waitFor(() => expect(mark(element)).toBeNull());
  expect(element.querySelector(":scope > p")?.textContent).toBe(TEXT);
});

// 指定に誤りがあると、例外を投げずに本文の前へ通知ブロックを配置し、本文は残す（異常系）
test("test_error_when_data_invalid", async () => {
  // 準備
  const comment = {
    id: "c-1",
    quote: "導入の手順",
    prefix: "",
    suffix: "",
    body: "本文",
  };
  const cases: Array<{ value: unknown; name: string }> = [
    { value: "c-1", name: "comments" },
    { value: [comment, { ...comment }], name: "comments[1].id" },
  ];
  for (const { value, name } of cases) {
    const element = await createComments();
    // 実行
    expect(() => {
      element.comments = value;
    }).not.toThrow();
    // 検証
    await vi.waitFor(() =>
      expect(
        element.firstElementChild?.classList.contains("mdmark-notice"),
      ).toBe(true),
    );
    const notice = element.firstElementChild;
    expect(notice?.textContent).toContain("この箇所を表示できません");
    expect(notice?.innerHTML).toContain(`<code>${name}</code>`);
    expect(element.querySelector(":scope > p")?.textContent).toBe(TEXT);
    const paragraph = element.querySelector(":scope > p");
    if (paragraph) {
      select(paragraph, 0, 5);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(visibleButton()).toBeUndefined();
  }
});

// externalForm を指定すると、ボタンを押しても入力欄を開かず、選んだ箇所を mdmark-comment-quote で 1 回送信する（正常系（入力欄を出さずに選んだ箇所を送信する））
test("test_normal_when_quote_sent", async () => {
  // 準備
  const record = (element: CommentsElement) => {
    const quotes: MdmarkCommentQuoteDetail[] = [];
    const saves: MdmarkCommentDraft[] = [];
    element.addEventListener("mdmark-comment-quote", (event) => {
      quotes.push((event as CustomEvent<MdmarkCommentQuoteDetail>).detail);
    });
    element.addEventListener("mdmark-comment-save", (event) => {
      saves.push((event as CustomEvent<MdmarkCommentDraft>).detail);
    });
    return { quotes, saves };
  };
  const external = await createComments();
  const internal = await createComments();
  const externalEvents = record(external);
  const internalEvents = record(internal);
  external.externalForm = true;
  external.comments = [];
  internal.comments = [];
  const outside = document.createElement("p");
  outside.textContent = "要素の外の文";
  place(outside);
  const paragraphOf = (element: HTMLElement) =>
    must(element.querySelector(":scope > p"), "段落");
  // 実行: 1 つ目の要素で 導入の手順 を選び、ボタンをダブルクリックする
  select(paragraphOf(external), 0, 5);
  await vi.waitFor(() => expect(visibleButton()).toBeDefined());
  await userEvent.dblClick(must(visibleButton(), "コメントのボタン"));
  await new Promise((resolve) => setTimeout(resolve, 100));
  // 検証: 選んだ箇所が 1 回だけ届き、入力欄は開かない
  expect(externalEvents.quotes).toEqual([
    { quote: "導入の手順", prefix: "", suffix: "を整える。" },
  ]);
  expect(externalEvents.quotes[0]).not.toHaveProperty("body");
  expect(externalEvents.quotes[0]).not.toHaveProperty("id");
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  expect(visibleButton()).toBeUndefined();
  expect(externalEvents.saves).toEqual([]);
  // 実行: コメントを追加した comments を指定し直す
  external.comments = [
    {
      id: "c-1",
      ...must(externalEvents.quotes[0], "箇所"),
      body: "アプリの入力欄の本文",
    },
  ];
  // 検証: マーカーが付き、押すと吹き出しが開く
  await vi.waitFor(() =>
    expect(mark(external)?.textContent).toBe("導入の手順"),
  );
  must(mark(external), "マーカー").click();
  expect(bubbleBody()).toBe("アプリの入力欄の本文");
  // 実行: 2 つ目の要素で 導入の手順 を選び、ボタンを押す
  window.getSelection()?.removeAllRanges();
  document.dispatchEvent(new Event("selectionchange"));
  select(paragraphOf(internal), 0, 5);
  await vi.waitFor(() => expect(visibleButton()).toBeDefined());
  must(visibleButton(), "コメントのボタン").click();
  // 検証: 入力欄が開き、2 つ目の要素から選んだ箇所は届かない
  await vi.waitFor(() =>
    expect(document.querySelector(".mdmark-comment-form")).not.toBeNull(),
  );
  expect(internalEvents.quotes).toEqual([]);
  expect(externalEvents.quotes).toHaveLength(1);
  // 実行: 要素の外の文字を選ぶ
  document.querySelector(".mdmark-comment-form")?.remove();
  select(outside, 0, 3);
  await new Promise((resolve) => setTimeout(resolve, 100));
  // 検証: ボタンは出ない
  expect(visibleButton()).toBeUndefined();
});

// matchIgnore を指定すると、空白と指定した文字を除外して箇所を探し、除外する前の本文の位置にマーカーを付ける（正常系（空白と指定した文字を除外して比べる））
test("test_normal_when_match_ignored", async () => {
  // 準備
  await loadBuilt();
  const html = "<p>手順を整える。</p><p>導入の 手順を「整える」。</p>";
  const comments = [
    {
      id: "c-1",
      quote: "手順",
      prefix: "導入の",
      suffix: "を整える",
      body: "",
    },
    {
      id: "c-2",
      quote: "整える",
      prefix: "導入の手順を",
      suffix: "。",
      body: "",
    },
    { id: "c-3", quote: "「」", prefix: "", suffix: "", body: "" },
  ];
  const [ignored, plain] = ["「」", undefined].map((matchIgnore) => {
    const element = document.createElement(
      "mdmark-comments",
    ) as CommentsElement;
    element.innerHTML = html;
    place(element);
    if (matchIgnore !== undefined) {
      element.matchIgnore = matchIgnore;
    }
    element.comments = comments;
    return element;
  });
  const first = must(ignored, "1 つ目の要素");
  const second = must(plain, "2 つ目の要素");
  // 実行・検証
  await vi.waitFor(() =>
    expect(first.querySelectorAll("mark.mdmark-comment-mark")).toHaveLength(2),
  );
  const [firstP, secondP] = first.querySelectorAll(":scope > p");
  expect(firstP?.querySelector("mark")).toBeNull();
  const marks = [...first.querySelectorAll("mark.mdmark-comment-mark")].map(
    (marker) => marker.textContent,
  );
  expect(marks).toEqual(["手順", "整える"]);
  expect(secondP?.querySelectorAll("mark")).toHaveLength(2);
  const firstOrphans = must(
    first.querySelector(".mdmark-comment-orphans"),
    "1 つ目の要素の見つからないコメントの一覧",
  );
  expect(firstOrphans.textContent).toContain("箇所が見つからないコメント");
  expect(firstOrphans.textContent).toContain("「」");
  await vi.waitFor(() =>
    expect(second.querySelector(".mdmark-comment-orphans")).not.toBeNull(),
  );
  expect(second.querySelector("mark")).toBeNull();
  const secondOrphans = second.querySelector(".mdmark-comment-orphans");
  for (const quote of ["手順", "整える", "「」"]) {
    expect(secondOrphans?.textContent).toContain(quote);
  }
  for (const element of [first, second]) {
    const texts = [...element.querySelectorAll(":scope > p")].map(
      (paragraph) => paragraph.textContent,
    );
    expect(texts).toEqual(["手順を整える。", "導入の 手順を「整える」。"]);
  }
});
