import { afterEach, expect, inject, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type {
  MdmarkComment,
  MdmarkCommentDraft,
  MdmarkCommentEditDetail,
  MdmarkCommentQuoteDetail,
  MdmarkCommentRemoveDetail,
  MdmarkSelectionActionDetail,
} from "../../../src/index.ts";
import { unchecked } from "../../unchecked.ts";
import { preloadParts } from "../part-modules.ts";
import {
  commentMarks,
  commentOn,
  expectRangesMarked,
  RANGE_HTML,
  rangesIn,
  selectBetween,
  waitCommentButton,
} from "./comment-selection.ts";
import {
  expectFocusAfter,
  type FocusCase,
  placeAfter,
  selectIn,
} from "./focus-check.ts";

/** コメントのカスタム要素のプロパティ */
type CommentsElement = HTMLElement & {
  comments?: unknown;
  editable?: unknown;
  removable?: unknown;
  externalForm?: unknown;
  matchIgnore?: unknown;
  selectionActions?: unknown;
  focusComment?: (id: string) => Promise<boolean>;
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
  stylesheetLoaded ??= new Promise((...[resolve, reject]) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = distUrl("index.css");
    link.onload = () => {
      resolve();
    };
    link.onerror = reject;
    document.head.append(link);
  });
  await stylesheetLoaded;
  built ??= import(/* @vite-ignore */ distUrl("index.js"));
  await built;
  await preloadParts(["comments.js"]);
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
  const element: CommentsElement = document.createElement("mdmark-comments");
  element.innerHTML = `<p>${TEXT}</p>`;
  return place(element);
};

/** 要素の中の最初の文字の範囲を選ぶ */
const select = ({
  paragraph,
  start,
  end,
}: {
  paragraph: Element;
  start: number;
  end: number;
}): void => {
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
const must = <T>({
  value,
  what,
}: {
  value: T | null | undefined;
  what: string;
}): T => {
  if (value === null || value === undefined) {
    throw new Error(`${what}が無い`);
  }
  return value;
};

/** `root` の中の `selector` の要素を押す */
const clickIn = ({
  root,
  selector,
}: {
  root: ParentNode;
  selector: string;
}): void => {
  must({
    value: root.querySelector<HTMLElement>(selector),
    what: selector,
  }).click();
};

/** 開いている吹き出し */
const bubble = (): HTMLElement =>
  must({
    value: document.querySelector<HTMLElement>(".mdmark-comment-bubble"),
    what: "吹き出し",
  });

/** 吹き出しの本文の文字 */
const bubbleBody = (): string =>
  bubble().querySelector(".mdmark-comment-body")?.textContent ?? "";

/** `root` の中の本文の欄に記載して、保存のボタンを押す */
const writeAndSave = ({
  root,
  body,
}: {
  root: ParentNode;
  body: string;
}): void => {
  const field = must({
    value: root.querySelector("textarea"),
    what: "本文の欄",
  });
  field.value = body;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  clickIn({ root, selector: ".is-primary" });
};

// 選んだ文字にコメントを記載して保存すると保存のイベントを送信し、アプリが指定し直したコメントでマーカーを付ける（正常系）
test("test_normal", async () => {
  // 準備
  const element = await createComments();
  const saved: MdmarkComment[] = [];
  const drafts: MdmarkCommentDraft[] = [];
  element.addEventListener("mdmark-comment-save", (event) => {
    const draft = event.detail;
    drafts.push(draft);
    saved.push({ id: `c-${String(saved.length + 1)}`, ...draft });
    element.comments = [...saved];
  });
  element.comments = [];
  const outside = document.createElement("p");
  outside.textContent = "要素の外の文";
  place(outside);
  // 実行: 要素の外の文字を選ぶ
  select({ paragraph: outside, start: 0, end: 3 });
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
  await new Promise((resolve) => setTimeout(resolve, 100));
  // 検証: ボタンは出ない
  expect(visibleButton()).toBeUndefined();
  // 実行: 要素の中の文字を選び、コメントを記載して保存する
  const paragraph = must({
    value: element.querySelector(":scope > p"),
    what: "段落",
  });
  select({ paragraph, start: 0, end: 5 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  must({ value: visibleButton(), what: "コメントのボタン" }).click();
  writeAndSave({
    root: must({
      value: document.querySelector(".mdmark-comment-form"),
      what: "入力欄",
    }),
    body: "手順の数を <b>3</b> にする",
  });
  // 検証: 保存のイベントが 1 回届き、指定し直したコメントでマーカーが付く
  expect(drafts).toEqual([
    {
      quote: "導入の手順",
      prefix: "",
      suffix: "を整える。",
      body: "手順の数を <b>3</b> にする",
    },
  ]);
  await vi.waitFor(() => {
    expect(mark(element)?.textContent).toBe("導入の手順");
  });
  must({ value: mark(element), what: "マーカー" }).click();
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
    const detail = event.detail;
    edits.push(detail);
    comments = comments.map((item) =>
      item.id === detail.id ? { ...item, body: detail.body } : item,
    );
    element.comments = comments;
  });
  element.addEventListener("mdmark-comment-remove", (event) => {
    const detail = event.detail;
    removes.push(detail);
    comments = comments.filter((item) => item.id !== detail.id);
    element.comments = comments;
  });
  element.editable = true;
  element.removable = true;
  element.comments = comments;
  await vi.waitFor(() => {
    expect(mark(element)).not.toBeNull();
  });
  // 実行: 吹き出しを開き、本文を編集して確定する
  must({ value: mark(element), what: "マーカー" }).click();
  expect(bubble().querySelector('[data-action="remove"]')).not.toBeNull();
  clickIn({ root: bubble(), selector: '[data-action="edit"]' });
  writeAndSave({ root: bubble(), body: "手順の数を 4 にする" });
  // 検証
  expect(edits).toEqual([{ id: "c-1", body: "手順の数を 4 にする" }]);
  // 指定し直したコメントでマーカーを付け直すまで待つ
  await vi.waitFor(() => {
    must({ value: mark(element), what: "マーカー" }).click();
    expect(bubbleBody()).toBe("手順の数を 4 にする");
  });
  // 実行: 削除を押して確定する
  clickIn({ root: bubble(), selector: '[data-action="remove"]' });
  clickIn({ root: bubble(), selector: '[data-action="confirm-remove"]' });
  // 検証
  expect(removes).toEqual([{ id: "c-1" }]);
  await vi.waitFor(() => {
    expect(mark(element)).toBeNull();
  });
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
    await vi.waitFor(() => {
      expect(
        element.firstElementChild?.classList.contains("mdmark-notice"),
      ).toBe(true);
    });
    const notice = element.firstElementChild;
    expect(notice?.textContent).toContain("この箇所を表示できません");
    expect(notice?.innerHTML).toContain(`<code>${name}</code>`);
    expect(element.querySelector(":scope > p")?.textContent).toBe(TEXT);
    const paragraph = element.querySelector(":scope > p");
    if (paragraph) {
      select({ paragraph, start: 0, end: 5 });
    }
    // 発生しないこと・変わらないことの確認のため、固定時間待つ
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
      quotes.push(event.detail);
    });
    element.addEventListener("mdmark-comment-save", (event) => {
      saves.push(event.detail);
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
    must({ value: element.querySelector(":scope > p"), what: "段落" });
  // 実行: 1 つ目の要素で 導入の手順 を選び、ボタンをダブルクリックする
  select({ paragraph: paragraphOf(external), start: 0, end: 5 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  await userEvent.dblClick(
    must({ value: visibleButton(), what: "コメントのボタン" }),
  );
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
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
      ...must({ value: externalEvents.quotes[0], what: "箇所" }),
      body: "アプリの入力欄の本文",
    },
  ];
  // 検証: マーカーが付き、押すと吹き出しが開く
  await vi.waitFor(() => {
    expect(mark(external)?.textContent).toBe("導入の手順");
  });
  must({ value: mark(external), what: "マーカー" }).click();
  expect(bubbleBody()).toBe("アプリの入力欄の本文");
  // 実行: 2 つ目の要素で 導入の手順 を選び、ボタンを押す
  window.getSelection()?.removeAllRanges();
  document.dispatchEvent(new Event("selectionchange"));
  select({ paragraph: paragraphOf(internal), start: 0, end: 5 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  must({ value: visibleButton(), what: "コメントのボタン" }).click();
  // 検証: 入力欄が開き、2 つ目の要素から選んだ箇所は届かない
  await vi.waitFor(() => {
    expect(document.querySelector(".mdmark-comment-form")).not.toBeNull();
  });
  expect(internalEvents.quotes).toEqual([]);
  expect(externalEvents.quotes).toHaveLength(1);
  // 実行: 要素の外の文字を選ぶ
  document.querySelector(".mdmark-comment-form")?.remove();
  select({ paragraph: outside, start: 0, end: 3 });
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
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
    const element: CommentsElement = document.createElement("mdmark-comments");
    element.innerHTML = html;
    place(element);
    if (matchIgnore !== undefined) {
      element.matchIgnore = matchIgnore;
    }
    element.comments = comments;
    return element;
  });
  const first = must({ value: ignored, what: "1 つ目の要素" });
  const second = must({ value: plain, what: "2 つ目の要素" });
  // 実行・検証
  await vi.waitFor(() => {
    expect(first.querySelectorAll("mark.mdmark-comment-mark")).toHaveLength(2);
  });
  const [firstP, secondP] = first.querySelectorAll(":scope > p");
  expect(firstP?.querySelector("mark")).toBeNull();
  const marks = [...first.querySelectorAll("mark.mdmark-comment-mark")].map(
    (marker) => marker.textContent,
  );
  expect(marks).toEqual(["手順", "整える"]);
  expect(secondP?.querySelectorAll("mark")).toHaveLength(2);
  const firstOrphans = must({
    value: first.querySelector(".mdmark-comment-orphans"),
    what: "1 つ目の要素の見つからないコメントの一覧",
  });
  expect(firstOrphans.textContent).toContain("箇所が見つからないコメント");
  expect(firstOrphans.textContent).toContain("「」");
  await vi.waitFor(() => {
    expect(second.querySelector(".mdmark-comment-orphans")).not.toBeNull();
  });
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

/** 選んだ箇所のボタン 1 件の指定 */
const ASK_ACTION = {
  id: "ask",
  label: "AI に質問",
  icon: "message-circle-question",
};

/** 配布物にまとめたアイコンの名前（Lucide のモジュールを読み込まない） */
const BUNDLED_ICONS = [
  "message-circle-question",
  "rotate-ccw",
  "chevron-left",
  "chevron-right",
  "chevron-up",
  "chevron-down",
  "code-xml",
  "hard-drive",
  "circle-question-mark",
  "grip-horizontal",
  "corner-up-left",
  "columns-3",
  "circle-alert",
  "message-square-warning",
  "triangle-alert",
  "octagon-alert",
  "trash-2",
  "panel-right",
];

/** 隠れていない選んだ箇所のボタンを並びの順に返却する */
const visibleActions = (): HTMLButtonElement[] =>
  [...document.querySelectorAll<HTMLElement>(".mdmark-selection-actions")]
    .filter((row) => !row.hidden)
    .flatMap((row) => [
      ...row.querySelectorAll<HTMLButtonElement>(
        "button.mdmark-selection-action",
      ),
    ]);

/** 要素から届いた mdmark-selection-action の detail を記録する */
const recordActions = (element: HTMLElement): MdmarkSelectionActionDetail[] => {
  const details: MdmarkSelectionActionDetail[] = [];
  element.addEventListener("mdmark-selection-action", (event) => {
    details.push(event.detail);
  });
  return details;
};

/** 要素の直下の段落 */
const paragraphOf = (element: HTMLElement): Element =>
  must({ value: element.querySelector(":scope > p"), what: "段落" });

/** 選びを解除する */
const clearSelection = (): void => {
  window.getSelection()?.removeAllRanges();
  document.dispatchEvent(new Event("selectionchange"));
};

// selectionActions を指定すると、選んだときにコメントのボタンの直後へアイコンだけのボタンを並べ、押すと mdmark-selection-action を 1 回送信してボタンを隠す（正常系（選んだ箇所に利用側のボタンを並べる））
test("test_normal_when_selection_action_pressed", async () => {
  // 準備
  const withActions = await createComments();
  const withoutActions = await createComments();
  const details = recordActions(withActions);
  const otherDetails = recordActions(withoutActions);
  const saves: MdmarkCommentDraft[] = [];
  const quotes: MdmarkCommentQuoteDetail[] = [];
  withActions.addEventListener("mdmark-comment-save", (event) => {
    saves.push(event.detail);
  });
  withActions.addEventListener("mdmark-comment-quote", (event) => {
    quotes.push(event.detail);
  });
  withActions.selectionActions = [ASK_ACTION];
  withActions.comments = [];
  withoutActions.comments = [];
  // 実行: 1 つ目の要素で 導入の手順 を選ぶ（操作を付け終えるまで選び直す）
  await vi.waitFor(() => {
    select({ paragraph: paragraphOf(withActions), start: 0, end: 5 });
    expect(visibleActions()).toHaveLength(1);
  });
  // 検証: コメントのボタンの右に 4px 空けて AI に質問 のボタンが並ぶ
  const add = must({ value: visibleButton(), what: "コメントのボタン" });
  const [ask] = visibleActions();
  const action = must({ value: ask, what: "選んだ箇所のボタン" });
  expect(
    Math.round(
      action.getBoundingClientRect().left - add.getBoundingClientRect().right,
    ),
  ).toBe(4);
  expect(action.getAttribute("aria-label")).toBe("AI に質問");
  expect(action.getAttribute("title")).toBe("AI に質問");
  expect(action.textContent).toBe("");
  expect(action.querySelectorAll("svg")).toHaveLength(1);
  // 実行: コメントのボタンから Tab を押す
  add.focus();
  await userEvent.keyboard("{Tab}");
  // 検証
  expect(document.activeElement).toBe(action);
  // 実行: ボタンをダブルクリックする
  await userEvent.dblClick(action);
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
  await new Promise((resolve) => setTimeout(resolve, 100));
  // 検証: 1 回だけ届き、入力欄は開かず、ボタンを隠す
  expect(details).toEqual([
    { id: "ask", quote: "導入の手順", prefix: "", suffix: "を整える。" },
  ]);
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  expect(visibleButton()).toBeUndefined();
  expect(visibleActions()).toEqual([]);
  expect(saves).toEqual([]);
  expect(quotes).toEqual([]);
  // 実行: 2 つ目の要素で 導入の手順 を選ぶ
  clearSelection();
  select({ paragraph: paragraphOf(withoutActions), start: 0, end: 5 });
  // 検証: コメントのボタンだけが出る
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  expect(visibleActions()).toEqual([]);
  expect(
    withoutActions.parentElement?.querySelector(".mdmark-selection-actions"),
  ).toBeNull();
  expect(otherDetails).toEqual([]);
});

// 1 行に収まらないときは、コメントのボタンの下の行へ折り返し、画面の左右の端から 8px の内側に並べる（正常系（選んだ箇所のボタンが 1 行に収まらない））
test("test_normal_when_selection_actions_wrapped", async () => {
  // 準備
  const original = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(390, 844);
  try {
    const element = await createComments();
    const actions = BUNDLED_ICONS.map((...[icon, index]) => ({
      id: `action-${String(index)}`,
      label: `操作 ${String(index)}`,
      icon,
    }));
    element.selectionActions = actions;
    element.comments = [];
    // 実行: 本文の右端の近くの文字を選ぶ（操作を付け終えるまで選び直す）
    await vi.waitFor(() => {
      select({
        paragraph: paragraphOf(element),
        start: TEXT.length - 3,
        end: TEXT.length,
      });
      expect(visibleActions()).toHaveLength(18);
    });
    // 検証
    const add = must({ value: visibleButton(), what: "コメントのボタン" });
    const buttons = visibleActions();
    for (const button of buttons) {
      const rect = button.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(8);
      expect(rect.right).toBeLessThanOrEqual(window.innerWidth - 8);
    }
    expect(
      document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    ).toBe(false);
    const first = must({ value: buttons[0], what: "先頭の選んだ箇所のボタン" });
    expect(first.getBoundingClientRect().top).toBeGreaterThan(
      add.getBoundingClientRect().bottom,
    );
    expect(buttons.map((button) => button.dataset["actionId"])).toEqual(
      actions.map((action) => action.id),
    );
    // 実行・検証: Tab の順が指定の順と同じ
    add.focus();
    for (const action of actions) {
      await userEvent.keyboard("{Tab}");
      expect((document.activeElement as HTMLElement).dataset["actionId"]).toBe(
        action.id,
      );
    }
  } finally {
    await page.viewport(original.width, original.height);
  }
});

// selectionActions の誤りは例外を投げず、要素の先頭に通知ブロックを配置し、コメントの操作と正しい指定のボタンは残す（異常系（選んだ箇所のボタンの指定の誤り））
test("test_error_when_selection_actions_invalid", async () => {
  // 準備
  const notArray = await createComments();
  const partlyWrong = await createComments();
  // 実行
  expect(() => {
    notArray.selectionActions = "ask";
  }).not.toThrow();
  expect(() => {
    partlyWrong.selectionActions = [
      { label: "id の無い指定", icon: "trash-2" },
      ASK_ACTION,
    ];
  }).not.toThrow();
  notArray.comments = [];
  partlyWrong.comments = [];
  // 検証: 2 つの要素の先頭に通知ブロックがある
  for (const [element, name] of [
    [notArray, "selectionActions"],
    [partlyWrong, "selectionActions[0].id"],
  ] as const) {
    await vi.waitFor(() => {
      expect(
        element.firstElementChild?.classList.contains("mdmark-notice"),
      ).toBe(true);
    });
    const notice = must({
      value: element.firstElementChild,
      what: "通知ブロック",
    });
    expect(notice.querySelector(".mdmark-notice-title")?.textContent).toBe(
      "選んだ箇所のボタンを表示できません",
    );
    expect(notice.querySelector("p code")?.textContent).toBe(name);
  }
  // 実行: 1 つ目の要素で選ぶ
  select({ paragraph: paragraphOf(notArray), start: 0, end: 5 });
  // 検証: コメントのボタンだけが出て、押すと入力欄が開く
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  expect(visibleActions()).toEqual([]);
  must({ value: visibleButton(), what: "コメントのボタン" }).click();
  await vi.waitFor(() => {
    expect(document.querySelector(".mdmark-comment-form")).not.toBeNull();
  });
  // 実行: 入力欄を閉じ、2 つ目の要素で選ぶ
  await userEvent.keyboard("{Escape}");
  await vi.waitFor(() => {
    expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  });
  clearSelection();
  select({ paragraph: paragraphOf(partlyWrong), start: 0, end: 5 });
  // 検証: 正しい指定の AI に質問 のボタンだけが並ぶ
  await vi.waitFor(() => {
    expect(visibleActions()).toHaveLength(1);
  });
  expect(visibleActions()[0]?.getAttribute("aria-label")).toBe("AI に質問");
});

/** 本文に出る順の 3 件のコメント */
const focusComments = (...ids: string[]): MdmarkComment[] =>
  [
    { id: "c-1", quote: "導入", prefix: "", suffix: "の手順" },
    { id: "c-2", quote: "手順", prefix: "導入の", suffix: "を整える" },
    { id: "c-3", quote: "設定", prefix: "整える。", suffix: "を確認する" },
  ]
    .filter(({ id }) => ids.length === 0 || ids.includes(id))
    .map((comment) => ({ ...comment, body: "コメント" }));

/** マーカーを付け終えるまで待つ */
const settleMarks = async (marks: () => HTMLElement[]): Promise<void> => {
  await vi.waitFor(() => {
    expect(marks()).toHaveLength(3);
  });
};

// comments の代入の前後でマーカーのフォーカスを保ち、無くなれば次・前のマーカーへ移す（正常系（コメントを代入し直してもフォーカスを保つ））
test("test_normal_when_focus_kept_on_comments_assigned_across_browsers", async () => {
  // 準備
  const element = await createComments();
  element.innerHTML =
    "<p>導入の手順を整える。設定を確認する。</p><button>アプリ</button>";
  const outside = placeAfter(element);
  element.editable = true;
  element.removable = true;
  element.comments = focusComments();
  const marks = () => [
    ...element.querySelectorAll<HTMLElement>("mark.mdmark-comment-mark"),
  ];
  await vi.waitFor(() => {
    expect(marks()).toHaveLength(3);
  });
  /** 文字が `text` のマーカーを参照する */
  const markOf = (text: string) => (): HTMLElement =>
    must({
      value: marks().find((candidate) => candidate.textContent === text),
      what: `${text} のマーカー`,
    });
  const paragraph = must({
    value: element.querySelector("p"),
    what: "段落",
  });
  const check = (
    focusCase: Omit<FocusCase, "assign" | "replaced"> & {
      comments: MdmarkComment[];
    },
  ): Promise<void> => {
    const { comments, ...rest } = focusCase;
    return expectFocusAfter({
      ...rest,
      assign: () => {
        element.comments = comments;
      },
      replaced: () => must({ value: marks()[0], what: "マーカー" }),
    });
  };
  // 実行・検証: 同じ内容
  await check({
    label: "同じ内容",
    from: markOf("手順"),
    comments: focusComments(),
    to: markOf("手順"),
  });
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
  await userEvent.keyboard("{Enter}");
  expect(bubble().textContent).toContain("手順");
  // 実行・検証: 吹き出しの中の要素
  for (const [label, open] of [
    ["閉じるボタン", () => {}],
    [
      "編集欄",
      () => {
        clickIn({ root: bubble(), selector: '[data-action="edit"]' });
      },
    ],
  ] as const) {
    if (document.querySelector(".mdmark-comment-bubble") === null) {
      markOf("手順")().click();
    }
    open();
    const selector = label === "編集欄" ? "textarea" : ".mdmark-comment-close";
    await check({
      label,
      from: selectIn(bubble())(selector),
      comments: focusComments(),
      to: markOf("手順"),
    });
    expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
  }
  // 実行・検証: 新規のコメントの入力欄
  const plain = must({
    value: [...paragraph.childNodes].find((node) =>
      node.textContent?.includes("を整える"),
    ),
    what: "マーカーの無い文字",
  });
  const range = document.createRange();
  range.selectNodeContents(plain);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  visibleButton()?.click();
  await check({
    label: "入力欄",
    from: selectIn(document)(".mdmark-comment-form textarea"),
    comments: focusComments(),
    to: () => paragraph,
  });
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  // 実行・検証: アプリの要素
  for (const [label, button] of [
    ["要素の中のボタン", element.querySelector("button")],
    ["要素の後ろのボタン", outside],
  ] as const) {
    const target = () => must({ value: button, what: label });
    await check({
      label,
      from: target,
      comments: focusComments(),
      to: target,
    });
    await settleMarks(marks);
    expect(document.activeElement, label).toBe(target());
  }
  // 実行・検証: 無くなったコメント
  await check({
    label: "c-2 を除く",
    from: markOf("手順"),
    comments: focusComments("c-1", "c-3"),
    to: markOf("設定"),
  });
  await check({
    label: "c-3 を除く",
    comments: focusComments("c-1"),
    to: markOf("導入"),
  });
  await check({ label: "0 件", comments: [], to: () => paragraph });
  expect(paragraph.getAttribute("tabindex")).toBe("-1");
});

// 吹き出しに本文を Markdown で出し、編集の入力欄とイベントには入力した文字のまま入れる（正常系（Markdown のコメントの本文））
test("test_normal_when_comment_markdown_body", async () => {
  // 準備
  const body = "**3 つ**にする\n\n- [例](https://example.com/)";
  const element = await createComments();
  const saved: MdmarkComment = {
    id: "c-1",
    quote: "導入の手順",
    prefix: "",
    suffix: "",
    body,
  };
  const edits: MdmarkCommentEditDetail[] = [];
  element.addEventListener("mdmark-comment-edit", (event) => {
    edits.push(event.detail);
  });
  element.editable = true;
  element.comments = [saved];
  const openBubble = async (): Promise<HTMLElement> => {
    await vi.waitFor(() => {
      expect(mark(element)).not.toBeNull();
    });
    must({ value: mark(element), what: "マーカー" }).click();
    return bubble();
  };
  const fieldOf = (root: HTMLElement): HTMLTextAreaElement =>
    must({ value: root.querySelector("textarea"), what: "本文の欄" });
  // 実行・検証: 吹き出しを開く
  const opened = await openBubble();
  expect(opened.querySelector("strong")?.textContent).toBe("3 つ");
  expect(
    opened.querySelector('[role="listitem"] a')?.getAttribute("href"),
  ).toBe("https://example.com/");
  // 実行・検証: 編集して確定する
  clickIn({ root: opened, selector: '[data-action="edit"]' });
  expect(fieldOf(opened).value).toBe(body);
  const changed = `${body}\n- **追加**`;
  writeAndSave({ root: opened, body: changed });
  expect(edits).toEqual([{ id: "c-1", body: changed }]);
  // 実行・検証: 書き換えた本文を指定し直す
  element.comments = [{ ...saved, body: changed }];
  await vi.waitFor(() => {
    expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
  });
  const reopened = await openBubble();
  expect(
    [...reopened.querySelectorAll("strong")].map((item) => item.textContent),
  ).toEqual(["3 つ", "追加"]);
  clickIn({ root: reopened, selector: '[data-action="edit"]' });
  expect(fieldOf(reopened).value).toBe(changed);
});

/** 選択を解除し、選びの受け取りが動き終わるのを待つ（送信した後の同じ選びでは、ボタンを出し直さないため） */
const releaseSelection = async (): Promise<void> => {
  window.getSelection()?.removeAllRanges();
  // 受け取りの処理が動き終わるまで待つ（終わったことを外から確認できない）
  await new Promise((resolve) => setTimeout(resolve, 100));
};

// コード・複数のブロック・マーカーの中から始まる文字を選ぶと、選んだ文字を全て持つイベントを送信し、配置し直しても同じ文字にマーカーを付ける（正常系（コード・複数のブロック・重なる範囲を選ぶ））
test("test_normal_when_comment_range_extended", async () => {
  // 準備
  const element = await createComments();
  element.innerHTML = RANGE_HTML;
  const drafts: MdmarkCommentDraft[] = [];
  const saved: MdmarkComment[] = [];
  element.addEventListener("mdmark-comment-save", (event) => {
    drafts.push(event.detail);
    saved.push({ id: `c-${String(saved.length + 1)}`, ...event.detail });
    element.comments = [...saved];
  });
  element.comments = [];
  // 実行: 4 通りの文字を選んで保存する（指定し直したコメントのマーカーが付いてから、次を選ぶ）
  for (const [index, { body }] of rangesIn(element).entries()) {
    const range = must({ value: rangesIn(element)[index], what: "選ぶ範囲" });
    await commentOn(range);
    // 検証
    expect(drafts, body).toHaveLength(index + 1);
    const draft = must({ value: drafts[index], what: "下書き" });
    expect(Object.keys(draft).sort()).toEqual([
      "body",
      "prefix",
      "quote",
      "suffix",
    ]);
    for (const text of range.texts) {
      expect(draft.quote, body).toContain(text);
    }
    // 範囲の組み合わせごとに 1 つ、Tab で止まるマーカーが付く
    await vi.waitFor(() => {
      expect(
        commentMarks(element).filter((found) => found.tabIndex === 0),
      ).toHaveLength(must({ value: [1, 3, 4, 5][index], what: "件数" }));
    });
  }
  expectRangesMarked(element);
  // 実行: 同じ本文と comments を持つ要素を配置し直す
  const again = await createComments();
  again.innerHTML = RANGE_HTML;
  again.comments = [...saved];
  // 検証
  await vi.waitFor(() => {
    expect(mark(again)).not.toBeNull();
  });
  expectRangesMarked(again);
  // 実行: 入力欄を開かない指定と、選んだ箇所のボタンの指定で、同じ 4 通りを選ぶ
  const external = await createComments();
  external.innerHTML = RANGE_HTML;
  const quotes: MdmarkCommentQuoteDetail[] = [];
  const actions: MdmarkSelectionActionDetail[] = [];
  external.addEventListener("mdmark-comment-quote", (event) => {
    quotes.push(event.detail);
  });
  external.addEventListener("mdmark-selection-action", (event) => {
    actions.push(event.detail);
  });
  external.externalForm = true;
  external.selectionActions = [ASK_ACTION];
  external.comments = saved.slice(0, 1);
  await vi.waitFor(() => {
    expect(mark(external)).not.toBeNull();
  });
  for (const range of rangesIn(external)) {
    selectBetween(range);
    (await waitCommentButton()).click();
    await releaseSelection();
    selectBetween(range);
    await waitCommentButton();
    must({ value: visibleActions()[0], what: "選んだ箇所のボタン" }).click();
    await releaseSelection();
  }
  // 検証
  const places = drafts.map(({ quote, prefix, suffix }) => ({
    quote,
    prefix,
    suffix,
  }));
  expect(quotes).toEqual(places);
  expect(actions).toEqual(
    places.map((place) => ({ id: ASK_ACTION.id, ...place })),
  );
});

/** Vitest が動的な `import()` の書き換えに使用するオブジェクトの、`window` のキー */
const VITEST_RUNNER_KEY = "__vitest_browser_runner__";

/** コメントの部品のモジュールを読み込んでいない、新しいページ */
type FreshPage = {
  window: Window & typeof globalThis;
  document: Document;
  /** 配布物の `mount` */
  mount: (options: {
    el: HTMLElement;
    markdown: string;
    config: unknown;
  }) => unknown;
  /** ページで `console.error` が呼ばれた回数 */
  errors: () => number;
};

/** 部品のモジュールはページで 1 回だけ読み込むため、iframe に新しいページを開き、コメントの部品のモジュールの応答を `wait` の解決まで待たせる。`file` が配布物に無ければ 404 になる */
const openFreshPage = async ({
  wait = Promise.resolve(),
  file = "comments.js",
}: {
  wait?: Promise<void>;
  file?: string;
} = {}): Promise<FreshPage> => {
  const frame = document.createElement("iframe");
  frame.style.width = "800px";
  frame.style.height = "400px";
  frame.srcdoc = `<!doctype html><link rel="stylesheet" href="${distUrl("index.css")}"><body></body>`;
  await new Promise((resolve) => {
    frame.addEventListener("load", resolve, { once: true });
    place(frame);
  });
  const opened: FreshPage["window"] & {
    mdmarkWait?: Promise<void>;
    mdmarkMount?: FreshPage["mount"];
  } = unchecked(must({ value: frame.contentWindow, what: "iframe" }));
  const errors = vi.spyOn(opened.console, "error").mockImplementation(() => {});
  opened.mdmarkWait = wait;
  // Vitest は、配る JS の動的な import() を、テストのページの window に入れたオブジェクトの呼び出しに書き換える
  Reflect.set(
    opened,
    VITEST_RUNNER_KEY,
    Reflect.get(window, VITEST_RUNNER_KEY),
  );
  const script = opened.document.createElement("script");
  script.type = "module";
  script.textContent = `
    const mdmark = await import(${JSON.stringify(distUrl("index.js"))});
    mdmark.setPartModuleLoader({
      name: "comments",
      loader: () => window.mdmarkWait.then(() => import(${JSON.stringify(distUrl(file))})),
    });
    window.mdmarkMount = mdmark.mount;
  `;
  opened.document.head.append(script);
  const mount = await vi.waitFor(() =>
    must({ value: opened.mdmarkMount, what: "配布物" }),
  );
  return {
    window: opened,
    document: opened.document,
    mount,
    errors: () => errors.mock.calls.length,
  };
};

/** テストが解決させるまで待つ Promise */
const createGate = (): { wait: Promise<void>; open: () => void } => {
  let open = (): void => {};
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    wait,
    open: () => {
      open();
    },
  };
};

/** `focusComment` を呼ぶ */
const focusComment = ({
  element,
  id,
}: {
  element: CommentsElement;
  id: string;
}): Promise<boolean> =>
  must({ value: element.focusComment, what: "focusComment" }).call(element, id);

/** 前後の文字を指定したコメント */
const placedComment = ({
  id,
  quote,
  prefix = "",
  suffix = "",
}: {
  id: string;
  quote: string;
  prefix?: string;
  suffix?: string;
}): MdmarkComment => ({ id, quote, prefix, suffix, body: `本文 ${id}` });

/** 要素が、開いた文書で画面に入り、フォーカスと強調を持つことを確認する */
const expectFocused = ({
  opened,
  target,
  label,
}: {
  opened: FreshPage;
  target: HTMLElement | undefined;
  label: string;
}): void => {
  const { top, bottom } = must({
    value: target,
    what: label,
  }).getBoundingClientRect();
  expect(top, label).toBeGreaterThanOrEqual(0);
  // 小数の位置の丸めの分だけ許す
  expect(bottom, label).toBeLessThanOrEqual(opened.window.innerHeight + 1);
  expect(opened.document.activeElement, label).toBe(target);
  expect(target?.hasAttribute("data-focused"), label).toBe(true);
};

// focusComment で、同じ文字が複数ある本文でもそのコメントのマーカーへ移り、付け直しの前に呼んだ場合も終わってから移る（正常系（ID を指定してマーカーへ移る））
test("test_normal_when_comment_focused", async () => {
  // 準備
  const gate = createGate();
  const opened = await openFreshPage(gate);
  const element: CommentsElement =
    opened.document.createElement("mdmark-comments");
  element.innerHTML =
    '<p>確認の手順を読む。</p><div style="height: 2000px"></div><details><summary>補足</summary><p>確認の手順を開く。</p></details><p>最後に確認の手順を確認する。</p>';
  opened.document.body.append(element);
  const comments = [
    placedComment({ id: "c-1", quote: "確認の手順", prefix: "最後に" }),
    placedComment({ id: "c-2", quote: "確認の手順", suffix: "を開く。" }),
    placedComment({ id: "c-3", quote: "無い文字" }),
  ];
  const details = must({
    value: element.querySelector("details"),
    what: "details",
  });
  /** 文字の並びの `index` 番目の段落のマーカー */
  const markIn = (index: number): HTMLElement | undefined =>
    commentMarks([...element.querySelectorAll("p")][index] ?? element)[0];
  // 実行: 代入の直後に続けて呼ぶ
  element.comments = comments;
  const first = focusComment({ element, id: "c-2" });
  const second = focusComment({ element, id: "c-1" });
  gate.open();
  // 検証
  await expect(first).resolves.toBe(false);
  await expect(second).resolves.toBe(true);
  expect(commentMarks(element)).toHaveLength(2);
  expectFocused({ opened, target: markIn(2), label: "代入の直後の c-1" });
  expect(details.open).toBe(false);
  // 実行: 付け直しを待っていない場合は、呼んだ時点で移る
  const moved = focusComment({ element, id: "c-2" });
  // 検証
  expect(details.open).toBe(true);
  expectFocused({ opened, target: markIn(1), label: "c-2" });
  expect(markIn(2)?.hasAttribute("data-focused")).toBe(false);
  await expect(moved).resolves.toBe(true);
  // 実行・検証: 箇所が見つからないコメント
  const { scrollY } = opened.window;
  await expect(focusComment({ element, id: "c-3" })).resolves.toBe(false);
  expect(opened.window.scrollY).toBe(scrollY);
  expectFocused({ opened, target: markIn(1), label: "c-3 の後" });
  // 実行・検証: 代入し直した直後
  element.comments = [...comments];
  await expect(focusComment({ element, id: "c-1" })).resolves.toBe(true);
  expectFocused({ opened, target: markIn(2), label: "代入し直した c-1" });
  expect(opened.document.querySelector(".mdmark-comment-bubble")).toBeNull();
  expect(opened.errors()).toBe(0);
});

/** 閉じたセクション・選択されていないタブ・閉じた行の詳細と、コードブロックを持つ文書 */
const CLOSED_PARTS_MARKDOWN = [
  "## 外側",
  "",
  '<!-- section: {"open": false} -->',
  "",
  "### 内側",
  "",
  '<!-- section: {"open": false} -->',
  "",
  "セクションの単語を読む。",
  "",
  "## 部品",
  "",
  "<!-- tabs -->",
  "",
  "### 甲",
  "",
  "甲の中身。",
  "",
  "### 乙",
  "",
  "タブの単語を読む。",
  "",
  "<!-- /tabs -->",
  "",
  "| 名前 | 値 |",
  "| --- | --- |",
  "| a | 1 |",
  "",
  '<!-- row-detail: {"at": 1} -->',
  "",
  "詳細の単語を読む。",
  "",
  "<!-- /row-detail -->",
  "",
  "```ts",
  "const target = 1;",
  "```",
  "",
].join("\n");

// 中の要素に mount で描いた文書の、閉じたセクション・タブ・行の詳細を開いてマーカーへ移り、色分けの後もマーカーを残す（正常系（閉じたセクション・タブ・行の詳細の中のマーカーへ移る））
test("test_normal_when_comment_focused_in_closed_parts", async () => {
  // 準備
  const opened = await openFreshPage();
  const element: CommentsElement =
    opened.document.createElement("mdmark-comments");
  const el = opened.document.createElement("div");
  element.append(el);
  opened.document.body.append(element);
  opened.mount({
    el,
    markdown: CLOSED_PARTS_MARKDOWN,
    config: {
      features: { comments: false },
      syntax: { url: "/fixtures/highlightjs/held-closed-parts/es/" },
    },
  });
  element.comments = [
    placedComment({ id: "c-1", quote: "セクションの単語" }),
    placedComment({ id: "c-2", quote: "タブの単語" }),
    placedComment({ id: "c-3", quote: "詳細の単語" }),
    placedComment({ id: "c-4", quote: "const target" }),
  ];
  const markOf = (text: string): HTMLElement | undefined =>
    commentMarks(element).find((found) => found.textContent === text);
  const attributeOf = ({
    selector,
    name,
  }: {
    selector: string;
    name: string;
  }): string | null =>
    must({ value: el.querySelector(selector), what: selector }).getAttribute(
      name,
    );
  // 実行・検証: 入れ子のセクション
  await expect(focusComment({ element, id: "c-1" })).resolves.toBe(true);
  expectFocused({
    opened,
    target: markOf("セクションの単語"),
    label: "セクション",
  });
  for (const id of ["外側", "内側"]) {
    expect(
      attributeOf({
        selector: `[aria-controls="section-${id}"]`,
        name: "aria-expanded",
      }),
      id,
    ).toBe("true");
  }
  // 実行・検証: 選択されていないタブ
  await expect(focusComment({ element, id: "c-2" })).resolves.toBe(true);
  expectFocused({ opened, target: markOf("タブの単語"), label: "タブ" });
  expect(
    [...el.querySelectorAll('[role="tab"]')].map((tab) =>
      tab.getAttribute("aria-selected"),
    ),
  ).toEqual(["false", "true"]);
  // 実行・検証: 閉じた行の詳細
  await expect(focusComment({ element, id: "c-3" })).resolves.toBe(true);
  expectFocused({ opened, target: markOf("詳細の単語"), label: "行の詳細" });
  expect(
    attributeOf({
      selector: "button.mdmark-row-toggle",
      name: "aria-expanded",
    }),
  ).toBe("true");
  // 実行: 色分けのモジュールの応答を返却する
  expect(el.querySelector('pre [class^="hljs-"]')).toBeNull();
  await fetch("/fixtures/highlight-send/held-closed-parts");
  // 検証
  await vi.waitFor(() => {
    expect(
      el.querySelector('pre [class^="hljs-"] mark.mdmark-comment-mark'),
    ).not.toBeNull();
  });
  expect(
    commentMarks(el.querySelector("pre") ?? el)
      .map((found) => found.textContent)
      .join(""),
  ).toBe("const target");
  expectFocused({
    opened,
    target: markOf("詳細の単語"),
    label: "色分けの後の行の詳細",
  });
});

// マーカーを付けられない状態で focusComment を呼ぶと、例外を投げずに false で解決する（異常系（コメントの箇所へ移れない））
test("test_error_when_comment_not_focusable", async () => {
  // 準備
  const gate = createGate();
  const held = await openFreshPage(gate);
  const blocked = await openFreshPage({ file: "missing.js" });
  const comments = [placedComment({ id: "c-1", quote: "導入の手順" })];
  /** 本文を持つ要素を作り、フォーカスを持つボタンとスクロールできる余白とともに配置する */
  const createIn = (opened: FreshPage): CommentsElement => {
    const { body } = opened.document;
    body.innerHTML = '<button>前</button><div style="height: 2000px"></div>';
    body.querySelector("button")?.focus();
    opened.window.scrollTo(0, 50);
    const element: CommentsElement =
      opened.document.createElement("mdmark-comments");
    element.innerHTML = `<p>${TEXT}</p>`;
    return element;
  };
  const cases: Array<{
    label: string;
    opened: FreshPage;
    run: (element: CommentsElement) => Promise<boolean>;
  }> = [
    {
      label: "comments を代入していない",
      opened: held,
      run: (element) => {
        held.document.body.append(element);
        return focusComment({ element, id: "c-1" });
      },
    },
    {
      label: "文書に配置していない",
      opened: held,
      run: (element) => {
        element.comments = comments;
        return focusComment({ element, id: "c-1" });
      },
    },
    {
      label: "comments が文字列",
      opened: held,
      run: (element) => {
        held.document.body.append(element);
        element.comments = "コメント";
        return focusComment({ element, id: "c-1" });
      },
    },
    {
      label: "モジュールを待つ間に取り除いた",
      opened: held,
      run: async (element) => {
        held.document.body.append(element);
        element.comments = comments;
        const moved = focusComment({ element, id: "c-1" });
        // 受け取りの処理が動き終わるまで待つ（終わったことを外から確認できない）
        await new Promise((resolve) => setTimeout(resolve, 50));
        element.remove();
        return moved;
      },
    },
    {
      label: "モジュールの応答が 404",
      opened: blocked,
      run: (element) => {
        blocked.document.body.append(element);
        element.comments = comments;
        return focusComment({ element, id: "c-1" });
      },
    },
  ];
  for (const { label, opened, run } of cases) {
    // 実行
    const element = createIn(opened);
    // 検証
    await expect(run(element), label).resolves.toBe(false);
    expect(opened.window.scrollY, label).toBe(50);
    expect(opened.document.activeElement?.tagName, label).toBe("BUTTON");
  }
  gate.open();
});
