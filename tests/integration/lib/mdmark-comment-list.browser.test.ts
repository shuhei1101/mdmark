import { afterEach, expect, inject, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type {
  MdmarkCommentDeleteDetail,
  MdmarkCommentEditDetail,
  MdmarkCommentEditRequestDetail,
  MdmarkCommentListAction,
  MdmarkCommentListItem,
  MdmarkCommentLocateDetail,
  MdmarkCommentRestoreDetail,
  MdmarkCommentsActionDetail,
  MdmarkCommentsSelectDetail,
} from "../../../src/index.ts";
import { defined } from "../../../src/shared/narrow.logic.ts";
import {
  expectFocusAfter,
  type FocusCase,
  placeAfter,
  selectIn,
} from "./focus-check.ts";

/** コメントの一覧のカスタム要素のプロパティ */
type CommentListElement = HTMLElement & {
  comments?: unknown;
  selected?: unknown;
  actions?: unknown;
  emptyText?: unknown;
  unanchoredTitle?: unknown;
  externalForm?: unknown;
  removed?: unknown;
  renderRowLead?: unknown;
  renderRowFooter?: unknown;
  renderBody?: unknown;
  quoteLines?: unknown;
};

/** 描いた要素の幅（px） */
const LIST_WIDTH = 800;
/** 狭い幅（px） */
const NARROW_WIDTH = 390;
/** 押せる大きさの最小（px） */
const MIN_TARGET_PX = 24;
/** 長い値の文字数 */
const LONG_TITLE_LENGTH = 100;
const LONG_URL_LENGTH = 120;
/** 幅 800px で 2 行を超える引用の文の繰り返しの回数 */
const LONG_QUOTE_REPEAT = 60;
/** 引用を切る行数 */
const QUOTE_LINES = 2;

const placed: HTMLElement[] = [];
let built: Promise<unknown> | undefined;
let stylesheetLoaded: Promise<void> | undefined;

afterEach(() => {
  for (const element of placed.splice(0)) {
    element.remove();
  }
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
};

/** 2 つの文書に付いた 3 件のコメント */
const comments = (): MdmarkCommentListItem[] => [
  {
    id: "c-1",
    docId: "guide-install",
    docTitle: "導入の手順",
    quote: "配布物を読み込む",
    body: "手順の数を <b>3</b> にする",
    createdAt: "2026-11-28T10:20:00+09:00",
  },
  {
    id: "c-2",
    docId: "guide-install",
    docTitle: "導入の手順",
    quote: "版を固定した URL",
    body: "例の URL を最新の版にする",
    createdAt: "2026-11-28T10:25:00+09:00",
  },
  {
    id: "c-3",
    docId: "settings",
    docTitle: "設定",
    quote: "features",
    body: "既定の値の表を追加する",
    createdAt: "2026-11-28T11:00:00+09:00",
  },
];

/** コピーと Issue 起票の操作 */
const actions = (): MdmarkCommentListAction[] => [
  { key: "copy", label: "コピー" },
  { key: "issue", label: "Issue 起票" },
];

/** 幅 800px の `<mdmark-comment-list>` を配置する（後ろに文字 `後ろの段落` の段落を持つ） */
const placeList = async (): Promise<CommentListElement> => {
  await loadBuilt();
  const wrapper = document.createElement("div");
  const element: CommentListElement = document.createElement(
    "mdmark-comment-list",
  );
  element.style.display = "block";
  element.style.width = `${String(LIST_WIDTH)}px`;
  const after = document.createElement("p");
  after.className = "after";
  after.textContent = "後ろの段落";
  wrapper.append(element, after);
  document.body.append(wrapper);
  placed.push(wrapper);
  return element;
};

/** 指定を代入して描き終えるまで待つ */
const assign = async ({
  element,
  spec,
}: {
  element: CommentListElement;
  spec: Partial<Omit<CommentListElement, keyof HTMLElement>>;
}): Promise<void> => {
  Object.assign(element, spec);
  await vi.waitFor(() => {
    expect(
      element.querySelector(".mdmark-comment-list, .mdmark-notice"),
    ).not.toBeNull();
  });
};

/** 要素の中を CSS セレクタで 1 つ参照する（無ければ失敗する） */
const find = <T extends Element>({
  root,
  selector,
  type,
}: {
  root: Element;
  selector: string;
  /** 参照する要素の種類（\`instanceof\` で確認する） */
  type: abstract new () => T;
}): T => {
  const found = root.querySelector(selector);
  if (!(found instanceof type)) {
    throw new Error(`見つからない: ${selector}`);
  }
  return found;
};

/** コメントのチェックボックス */
const checkOf = ({
  element,
  id,
}: {
  element: Element;
  id: string;
}): HTMLInputElement =>
  find({
    type: HTMLInputElement,
    root: element,
    selector: `.mdmark-comment-list-items input[type=checkbox][data-id="${id}"]`,
  });

/** すべて選択のチェックボックス */
const selectAll = (element: Element): HTMLInputElement =>
  find({
    type: HTMLInputElement,
    root: element,
    selector: "input[data-select-all]",
  });

/** 操作のボタン */
const actionOf = ({
  element,
  key,
}: {
  element: Element;
  key: string;
}): HTMLButtonElement =>
  find({
    type: HTMLButtonElement,
    root: element,
    selector: `.mdmark-comment-list-actions button[data-action="${key}"]`,
  });

/** コメントの修正・削除・保存・キャンセルのボタン */
const itemButton = ({
  element,
  id,
  action,
}: {
  element: Element;
  id: string;
  action: string;
}): HTMLButtonElement =>
  find({
    type: HTMLButtonElement,
    root: element,
    selector: `button[data-item-action="${action}"][data-id="${id}"]`,
  });

/** 要素が送信したイベントの detail を名前ごとに記録する */
const record = <T>({
  element,
  name,
}: {
  element: HTMLElement;
  name: string;
}): T[] => {
  const details: T[] = [];
  element.addEventListener(name, (event) => {
    details.push((event as CustomEvent<T>).detail);
  });
  return details;
};

// コメントを文書ごとにまとめて描き、選択と選んだコメントへの操作をイベントで送信する（正常系）
test("test_normal", async () => {
  // 準備
  const element = await placeList();
  const selects = record<MdmarkCommentsSelectDetail>({
    element,
    name: "mdmark-comments-select",
  });
  const pressed = record<MdmarkCommentsActionDetail>({
    element,
    name: "mdmark-comments-action",
  });
  // 実行
  await assign({ element, spec: { comments: comments(), actions: actions() } });
  // 検証: 文書ごとのまとまり
  expect(element.querySelectorAll(":scope > .mdmark")).toHaveLength(1);
  const docs = [...element.querySelectorAll(".mdmark-comment-list-doc")];
  expect(docs).toHaveLength(2);
  expect(
    docs.map((doc) =>
      find({
        type: Element,
        root: doc,
        selector: ".mdmark-comment-list-doc-head",
      }).textContent.trim(),
    ),
  ).toEqual([
    expect.stringMatching(/導入の手順.*2 件/),
    expect.stringMatching(/設定.*1 件/),
  ]);
  // 検証: コメントの中身と HTML の文字
  const first = find({
    type: Element,
    root: element,
    selector: '.mdmark-comment-list-main[data-id="c-1"]',
  });
  expect(
    find({ type: Element, root: first, selector: ".mdmark-comment-quote" })
      .textContent,
  ).toBe("配布物を読み込む");
  expect(
    find({ type: Element, root: first, selector: ".mdmark-comment-body" })
      .textContent,
  ).toBe("手順の数を <b>3</b> にする");
  expect(first.querySelector("time")).not.toBeNull();
  expect(element.querySelector(".mdmark-comment-list-items b")).toBeNull();
  expect(itemButton({ element, id: "c-1", action: "edit" })).not.toBeNull();
  expect(itemButton({ element, id: "c-1", action: "delete" })).not.toBeNull();
  // 検証: 0 件のとき操作は押せない
  expect(
    find({
      type: Element,
      root: element,
      selector: ".mdmark-comment-list-count",
    }).textContent,
  ).toContain("0 件選択中");
  expect(actionOf({ element, key: "copy" }).disabled).toBe(true);
  expect(actionOf({ element, key: "issue" }).disabled).toBe(true);
  // 実行: c-1 と c-3 を選ぶ
  checkOf({ element, id: "c-1" }).click();
  checkOf({ element, id: "c-3" }).click();
  await vi.waitFor(() => {
    expect(selects).toHaveLength(2);
  });
  // 検証
  expect(selects.at(-1)?.ids).toEqual(["c-1", "c-3"]);
  expect(
    find({
      type: Element,
      root: element,
      selector: ".mdmark-comment-list-count",
    }).textContent,
  ).toContain("2 件選択中");
  expect(selectAll(element).indeterminate).toBe(true);
  // 実行・検証: Issue 起票
  actionOf({ element, key: "issue" }).click();
  expect(pressed).toEqual([{ action: "issue", ids: ["c-1", "c-3"] }]);
  // 実行・検証: すべて選択
  selectAll(element).click();
  await vi.waitFor(() => {
    expect(selects.at(-1)?.ids).toHaveLength(3);
  });
  selectAll(element).click();
  await vi.waitFor(() => {
    expect(selects.at(-1)?.ids).toEqual([]);
  });
});

// コメントを押すと箇所への移動、本文を修正して保存すると修正、削除を押すと削除のイベントを送信する（正常系（箇所へ移る・修正する・削除する））
test("test_normal_when_comment_located_edited_deleted", async () => {
  // 準備
  const element = await placeList();
  const located = record<MdmarkCommentLocateDetail>({
    element,
    name: "mdmark-comment-locate",
  });
  const edited = record<MdmarkCommentEditDetail>({
    element,
    name: "mdmark-comment-edit",
  });
  const deleted = record<MdmarkCommentDeleteDetail>({
    element,
    name: "mdmark-comment-delete",
  });
  let editCount = 0;
  element.addEventListener("mdmark-comment-edit", (event) => {
    editCount += 1;
    if (editCount === 2) {
      event.preventDefault();
    }
  });
  await assign({ element, spec: { comments: comments(), actions: actions() } });
  const main = () =>
    find({
      type: HTMLButtonElement,
      root: element,
      selector: '.mdmark-comment-list-main[data-id="c-2"]',
    });
  // 実行・検証: 中身を押す・Enter
  main().click();
  expect(located).toEqual([{ id: "c-2" }]);
  main().focus();
  await userEvent.keyboard("{Enter}");
  expect(located).toEqual([{ id: "c-2" }, { id: "c-2" }]);
  // 実行・検証: チェックボックス・修正・削除のボタンでは届かない
  checkOf({ element, id: "c-2" }).click();
  expect(located).toHaveLength(2);
  // 実行: 修正を始める
  itemButton({ element, id: "c-2", action: "edit" }).click();
  const textarea = await vi.waitFor(() =>
    find({
      type: HTMLTextAreaElement,
      root: element,
      selector: "textarea.mdmark-comment-list-textarea",
    }),
  );
  // 検証
  expect(located).toHaveLength(2);
  expect(document.activeElement).toBe(textarea);
  expect(
    itemButton({ element, id: "c-2", action: "save" }).textContent.trim(),
  ).toBe("保存");
  expect(
    itemButton({ element, id: "c-2", action: "cancel" }).textContent.trim(),
  ).toBe("キャンセル");
  // 実行・検証: 保存すると修正が届き、新しい本文が出る
  await userEvent.fill(textarea, "例の URL を v0.10.0 にする");
  itemButton({ element, id: "c-2", action: "save" }).click();
  await vi.waitFor(() => {
    expect(
      element.querySelector("textarea.mdmark-comment-list-textarea"),
    ).toBeNull();
  });
  expect(edited).toEqual([{ id: "c-2", body: "例の URL を v0.10.0 にする" }]);
  expect(
    find({ type: Element, root: main(), selector: ".mdmark-comment-body" })
      .textContent,
  ).toBe("例の URL を v0.10.0 にする");
  // 実行・検証: 2 回目は取り消されて元の値に戻る
  itemButton({ element, id: "c-2", action: "edit" }).click();
  const second = await vi.waitFor(() =>
    find({
      type: HTMLTextAreaElement,
      root: element,
      selector: "textarea.mdmark-comment-list-textarea",
    }),
  );
  await userEvent.fill(second, "取り消される本文");
  itemButton({ element, id: "c-2", action: "save" }).click();
  await vi.waitFor(() => {
    expect(edited).toHaveLength(2);
  });
  await vi.waitFor(() => {
    expect(
      find({ type: Element, root: main(), selector: ".mdmark-comment-body" })
        .textContent,
    ).toBe("例の URL を v0.10.0 にする");
  });
  // 実行・検証: Esc とキャンセル
  for (const cancel of ["escape", "button"]) {
    itemButton({ element, id: "c-2", action: "edit" }).click();
    const input = await vi.waitFor(() =>
      find({
        type: HTMLTextAreaElement,
        root: element,
        selector: "textarea.mdmark-comment-list-textarea",
      }),
    );
    await userEvent.fill(input, "送らない本文");
    if (cancel === "escape") {
      await userEvent.keyboard("{Escape}");
    } else {
      itemButton({ element, id: "c-2", action: "cancel" }).click();
    }
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(
        itemButton({ element, id: "c-2", action: "edit" }),
      );
    });
    expect(
      find({ type: Element, root: main(), selector: ".mdmark-comment-body" })
        .textContent,
    ).toBe("例の URL を v0.10.0 にする");
  }
  expect(edited).toHaveLength(2);
  // 実行・検証: 削除
  itemButton({ element, id: "c-3", action: "delete" }).click();
  expect(deleted).toEqual([{ id: "c-3" }]);
  expect(
    element.querySelector('.mdmark-comment-list-main[data-id="c-3"]'),
  ).not.toBeNull();
  expect(located).toHaveLength(2);
});

// 差し込んだ要素と差し替えた本文を行ごとに描き、修正のボタンで入力欄を開かずにイベントを送信する（正常系（行の差し込み・本文の差し替え・アプリの入力欄））
test("test_normal_when_rows_rendered_by_app", async () => {
  // 準備
  const element = await placeList();
  const located = record<MdmarkCommentLocateDetail>({
    element,
    name: "mdmark-comment-locate",
  });
  const edited = record<MdmarkCommentEditDetail>({
    element,
    name: "mdmark-comment-edit",
  });
  const requested = record<MdmarkCommentEditRequestDetail>({
    element,
    name: "mdmark-comment-edit-request",
  });
  const selects = record<MdmarkCommentsSelectDetail>({
    element,
    name: "mdmark-comments-select",
  });
  const calls: Record<string, MdmarkCommentListItem[]> = {
    lead: [],
    footer: [],
    body: [],
  };
  const renderRowLead = (comment: MdmarkCommentListItem): Node => {
    calls["lead"]?.push(comment);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "app-lead";
    button.textContent = "印";
    return button;
  };
  const renderRowFooter = (comment: MdmarkCommentListItem): Node => {
    calls["footer"]?.push(comment);
    const footer = document.createElement("div");
    footer.className = "app-footer";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "返信";
    footer.append(button);
    return footer;
  };
  const renderBody = (comment: MdmarkCommentListItem): Node => {
    calls["body"]?.push(comment);
    const details = document.createElement("details");
    details.className = "app-body";
    const summary = document.createElement("summary");
    summary.textContent = "本文";
    details.append(summary, comment.body);
    return details;
  };
  // 実行
  await assign({
    element,
    spec: {
      comments: comments(),
      actions: actions(),
      renderRowLead,
      renderRowFooter,
      renderBody,
      externalForm: true,
    },
  });
  // 検証: 行ごとに 1 つずつ差し込み、関数の引数がその行のコメント
  const rowOf = (id: string): HTMLElement =>
    find({
      type: HTMLElement,
      root: element,
      selector: `li.mdmark-comment-list-item[data-id="${id}"]`,
    });
  for (const comment of comments()) {
    const row = rowOf(comment.id);
    for (const name of ["app-lead", "app-footer", "app-body"]) {
      expect(row.querySelectorAll(`.${name}`)).toHaveLength(1);
    }
    const check = find({
      type: Element,
      root: row,
      selector: "input[type=checkbox]",
    });
    const lead = find({ type: Element, root: row, selector: ".app-lead" });
    expect(
      check.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const body = find({ type: Element, root: row, selector: ".app-body" });
    const footer = find({ type: Element, root: row, selector: ".app-footer" });
    expect(
      body.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  }
  for (const list of Object.values(calls)) {
    expect(list).toEqual(comments());
  }
  // 実行: c-1 の差し込んだ要素を押す
  const first = rowOf("c-1");
  find({ type: HTMLButtonElement, root: first, selector: ".app-lead" }).click();
  find({
    type: HTMLButtonElement,
    root: first,
    selector: ".app-footer button",
  }).click();
  find({
    type: HTMLElement,
    root: first,
    selector: ".app-body summary",
  }).click();
  // 検証
  expect(located).toEqual([]);
  expect(selects).toEqual([]);
  expect(checkOf({ element, id: "c-1" }).checked).toBe(false);
  // 実行: c-2 の修正を押す
  itemButton({ element, id: "c-2", action: "edit" }).click();
  // 検証
  expect(element.querySelector("textarea")).toBeNull();
  expect(requested).toEqual([{ id: "c-2" }]);
  expect(edited).toEqual([]);
  // 実行: renderBody が例外を投げる指定に代入し直す
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const problem = new Error("本文を描けない");
  try {
    await assign({
      element,
      spec: {
        renderBody: () => {
          throw problem;
        },
      },
    });
    // 検証: 本文が文字で出て、元のエラーが出る
    await vi.waitFor(() => {
      expect(element.querySelector(".app-body")).toBeNull();
    });
    expect(
      find({
        type: Element,
        root: rowOf("c-1"),
        selector: ".mdmark-comment-list-body",
      }).textContent,
    ).toBe("手順の数を <b>3</b> にする");
    expect(error).toHaveBeenCalledWith(problem);
  } finally {
    error.mockRestore();
  }
});

// removed の行を「元に戻す」の行で描き、docId を持たないコメントを先頭のまとまりに並べる（正常系（元に戻す行・文書に紐付かないまとまり））
test("test_normal_when_removed_and_unanchored", async () => {
  // 準備
  const element = await placeList();
  const selects = record<MdmarkCommentsSelectDetail>({
    element,
    name: "mdmark-comments-select",
  });
  const restored = record<MdmarkCommentRestoreDetail>({
    element,
    name: "mdmark-comment-restore",
  });
  const unanchored: MdmarkCommentListItem = {
    id: "c-4",
    body: "全体の構成を見直す。章の並びを入れ替えて、導入を先にする",
    createdAt: "2026-11-28T12:00:00+09:00",
  };
  const renderRowFooter = (): string => "未反映";
  // 実行
  await assign({
    element,
    spec: {
      comments: [...comments(), unanchored],
      actions: actions(),
      removed: ["c-3"],
      selected: ["c-1", "c-3"],
      renderRowFooter,
    },
  });
  // 検証: 先頭のまとまり
  const group = (): HTMLElement =>
    find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-comment-list-doc",
    });
  expect(group().classList.contains("is-unanchored")).toBe(true);
  expect(group().getAttribute("role")).toBe("group");
  expect(group().getAttribute("aria-label")).toBe("その他のコメント");
  expect(group().querySelector(".mdmark-comment-list-doc-head")).toBeNull();
  expect(
    group().querySelector('.mdmark-comment-list-main[data-id="c-4"]'),
  ).not.toBeNull();
  expect(group().querySelector(".mdmark-comment-quote")).toBeNull();
  expect(checkOf({ element, id: "c-4" }).getAttribute("aria-label")).toBe(
    "全体の構成を見直す。章の並びを入れ替えて… のコメントを選ぶ",
  );
  // 検証: 元に戻す行
  const removedRow = find({
    type: HTMLElement,
    root: element,
    selector: 'li.mdmark-comment-list-item[data-id="c-3"]',
  });
  expect(removedRow.textContent).toContain("削除しました");
  const restore = find({
    type: HTMLButtonElement,
    root: removedRow,
    selector: 'button[data-restore="c-3"]',
  });
  expect(restore.textContent).toBe("元に戻す");
  expect(removedRow.querySelector("input[type=checkbox]")).toBeNull();
  expect(removedRow.querySelector("button[data-item-action]")).toBeNull();
  expect(removedRow.textContent).not.toContain("未反映");
  expect(
    find({
      type: Element,
      root: element,
      selector: ".mdmark-comment-list-count",
    }).textContent,
  ).toContain("1 件選択中");
  expect(selectAll(element).indeterminate).toBe(true);
  // 実行: 「元に戻す」を押す
  restore.focus();
  restore.click();
  // 検証: アプリが removed を指定し直すまで行は変わらない
  expect(restored).toEqual([{ id: "c-3" }]);
  expect(selects).toEqual([]);
  expect(element.querySelector('button[data-restore="c-3"]')).not.toBeNull();
  // 実行: removed を [] で指定し直す
  await assign({ element, spec: { removed: [] } });
  // 検証: 行が戻り、削除のボタンへフォーカスが移る
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(
      itemButton({ element, id: "c-3", action: "delete" }),
    );
  });
  expect(element.querySelector("button[data-restore]")).toBeNull();
  // 実行: unanchoredTitle を代入する
  await assign({ element, spec: { unanchoredTitle: "スレッドへの返信" } });
  // 検証
  await vi.waitFor(() => {
    expect(group().getAttribute("aria-label")).toBe("スレッドへの返信");
  });
  const head = find({
    type: Element,
    root: group(),
    selector: ".mdmark-comment-list-doc-head",
  }).textContent;
  expect(head).toMatch(/スレッドへの返信.*1 件/);
});

/** 引用の文字の高さと 1 行の高さ（px） */
const quoteSize = (
  quote: HTMLElement,
): { height: number; scrollHeight: number; lineHeight: number } => ({
  height: quote.clientHeight,
  scrollHeight: quote.scrollHeight,
  lineHeight: Number.parseFloat(getComputedStyle(quote).lineHeight),
});

/** 箇所へ移るボタン */
const mainOf = ({
  element,
  id,
}: {
  element: Element;
  id: string;
}): HTMLButtonElement =>
  find({
    type: HTMLButtonElement,
    root: element,
    selector: `.mdmark-comment-list-main[data-id="${id}"]`,
  });

// コメントごとの場所を引用の上に描き、一覧の引用を指定した行数で切る（正常系（場所と切った引用））
test("test_normal_when_location_and_quote_lines", async () => {
  // 準備
  const element = await placeList();
  const longQuote = "配布物を読み込む手順を確認する。".repeat(
    LONG_QUOTE_REPEAT,
  );
  const [first, second, third] = comments();
  const located = (): MdmarkCommentListItem[] => [
    { ...defined(first), quote: longQuote, location: "<b>準備</b>" },
    { ...defined(second), location: "手順 › 2 段目" },
    defined(third),
    {
      id: "c-4",
      body: "返信の表記をそろえる",
      createdAt: "2026-11-28T12:00:00+09:00",
      location: "スレッド › 返信",
    },
  ];
  // 実行
  await assign({
    element,
    spec: {
      comments: located(),
      actions: actions(),
      quoteLines: QUOTE_LINES,
    },
  });
  // 検証: 場所は箇所へ移るボタンの先頭で、引用（引用が無いときは本文）の上
  const expected: Array<[string, string, string]> = [
    ["c-1", "<b>準備</b>", "mdmark-comment-quote"],
    ["c-2", "手順 › 2 段目", "mdmark-comment-quote"],
    ["c-4", "スレッド › 返信", "mdmark-comment-body"],
  ];
  for (const [id, text, next] of expected) {
    const first = mainOf({ element, id }).firstElementChild;
    expect(first?.classList.contains("mdmark-comment-list-location")).toBe(
      true,
    );
    expect(first?.textContent).toBe(text);
    expect(first?.nextElementSibling?.classList.contains(next)).toBe(true);
    expect(mainOf({ element, id }).getAttribute("aria-label")).toContain(text);
  }
  expect(
    mainOf({ element, id: "c-3" }).querySelector(
      ".mdmark-comment-list-location",
    ),
  ).toBeNull();
  expect(
    find({
      type: Element,
      root: mainOf({ element, id: "c-1" }),
      selector: ".mdmark-comment-list-location",
    }).querySelector("b"),
  ).toBeNull();
  // 検証: c-1 の引用は 2 行で切り、文字は全文を持つ
  const clamped = find({
    type: HTMLElement,
    root: mainOf({ element, id: "c-1" }),
    selector: ".mdmark-comment-quote",
  });
  const clampedSize = quoteSize(clamped);
  expect(clampedSize.height).toBeLessThanOrEqual(
    clampedSize.lineHeight * QUOTE_LINES + 1,
  );
  expect(clampedSize.scrollHeight).toBeGreaterThan(clampedSize.height + 1);
  expect(getComputedStyle(clamped).webkitLineClamp).toBe(String(QUOTE_LINES));
  expect(clamped.textContent).toBe(longQuote);
  // 実行: c-1 の修正を始める
  itemButton({ element, id: "c-1", action: "edit" }).click();
  const editor = await vi.waitFor(() =>
    find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-comment-list-editor",
    }),
  );
  // 検証: 入力欄の上の場所と、切らない引用
  expect(
    editor.firstElementChild?.classList.contains(
      "mdmark-comment-list-location",
    ),
  ).toBe(true);
  const editorSize = quoteSize(
    find({
      type: HTMLElement,
      root: editor,
      selector: ".mdmark-comment-quote",
    }),
  );
  expect(editorSize.scrollHeight).toBeLessThanOrEqual(editorSize.height + 1);
  expect(editorSize.height).toBeGreaterThan(
    editorSize.lineHeight * QUOTE_LINES + 1,
  );
  itemButton({ element, id: "c-1", action: "cancel" }).click();
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-comment-list-editor")).toBeNull();
  });
  // 実行: 場所と行数を省いて代入し直す
  await assign({
    element,
    spec: {
      comments: located().map(({ location: _location, ...rest }) => rest),
      quoteLines: undefined,
    },
  });
  // 検証: 場所を描かず、引用を切らない
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-comment-list-location")).toBeNull();
  });
  const fullSize = quoteSize(
    find({
      type: HTMLElement,
      root: mainOf({ element, id: "c-1" }),
      selector: ".mdmark-comment-quote",
    }),
  );
  expect(fullSize.scrollHeight).toBeLessThanOrEqual(fullSize.height + 1);
  expect(fullSize.height).toBeGreaterThan(
    fullSize.lineHeight * QUOTE_LINES + 1,
  );
  // 実行: 場所を持つコメントを元に戻す行にする
  await assign({ element, spec: { comments: located(), removed: ["c-2"] } });
  // 検証: 元に戻す行は場所を描かない
  const removedRow = await vi.waitFor(() =>
    find({
      type: HTMLElement,
      root: element,
      selector: 'li.mdmark-comment-list-item.is-removed[data-id="c-2"]',
    }),
  );
  expect(removedRow.querySelector(".mdmark-comment-list-location")).toBeNull();
  expect(
    mainOf({ element, id: "c-1" }).querySelector(
      ".mdmark-comment-list-location",
    ),
  ).not.toBeNull();
});

/** 要素が横にはみ出していないか */
const fitsWidth = (element: HTMLElement): boolean =>
  element.scrollWidth <= element.clientWidth + 1;

// コメントが 0 件のときは空の表示だけを出し、長い値は要素の幅で折り返す（正常系（空・長い値））
test("test_normal_when_empty_or_long", async () => {
  // 準備
  const element = await placeList();
  // 実行: 空
  await assign({
    element,
    spec: {
      comments: [],
      actions: actions(),
      emptyText: "コメントはありません。",
    },
  });
  // 検証
  expect(element.textContent.trim()).toBe("コメントはありません。");
  expect(element.querySelector(".mdmark-comment-list-bar")).toBeNull();
  expect(element.querySelector("input[type=checkbox]")).toBeNull();
  // 実行: 長い値
  const longUrl = `https://example.com/${"a".repeat(LONG_URL_LENGTH)}`;
  await assign({
    element,
    spec: {
      comments: [
        {
          id: "c-long",
          docId: "long",
          docTitle: "長".repeat(LONG_TITLE_LENGTH),
          quote: "選".repeat(LONG_TITLE_LENGTH),
          body: `参照: ${longUrl}`,
          createdAt: "2026-11-28T10:20:00+09:00",
        },
      ],
      actions: [
        ...actions(),
        { key: "export", label: "Markdown に書き出す" },
        { key: "archive", label: "完了にする" },
      ],
    },
  });
  await vi.waitFor(() => {
    expect(element.querySelector(".mdmark-comment-list-items")).not.toBeNull();
  });
  for (const width of [LIST_WIDTH, NARROW_WIDTH]) {
    element.style.width = `${String(width)}px`;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    // 検証
    expect(fitsWidth(element)).toBe(true);
    for (const selector of [
      ".mdmark-comment-list-doc-head",
      ".mdmark-comment-quote",
      ".mdmark-comment-body",
    ]) {
      const text = find({ type: HTMLElement, root: element, selector });
      expect(text.getBoundingClientRect().right).toBeLessThanOrEqual(
        element.getBoundingClientRect().right + 1,
      );
    }
  }
  // 検証: 狭い幅で操作のボタンが折り返して押せる大きさを持つ
  const buttons = [
    ...element.querySelectorAll<HTMLButtonElement>(
      ".mdmark-comment-list-actions button",
    ),
  ];
  const tops = new Set(
    buttons.map((button) => Math.round(button.getBoundingClientRect().top)),
  );
  expect(tops.size).toBeGreaterThan(1);
  for (const button of buttons) {
    const box = button.getBoundingClientRect();
    expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    expect(box.width).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    expect(box.right).toBeLessThanOrEqual(
      element.getBoundingClientRect().right + 1,
    );
  }
});

// 指定に誤りがあると、例外を投げずに要素の中へ通知ブロックを配置する（異常系（データの誤り））
test("test_error_when_data_invalid", async () => {
  // 準備
  const invalid: Array<{
    spec: Partial<Omit<CommentListElement, keyof HTMLElement>>;
    name: string;
  }> = [
    { spec: { comments: "c-1" }, name: "comments" },
    {
      spec: {
        comments: [comments()[0], { ...comments()[1], id: "c-1" }],
      },
      name: "comments[1].id",
    },
    {
      spec: {
        comments: comments(),
        actions: [
          { key: "copy", label: "コピー" },
          { key: "copy", label: "Issue 起票" },
        ],
      },
      name: "actions[1].key",
    },
    {
      spec: {
        comments: [{ ...comments()[0], location: 1 }, comments()[1]],
      },
      name: "comments[0].location",
    },
    {
      spec: { comments: comments(), quoteLines: 0 },
      name: "quoteLines",
    },
  ];
  for (const { spec, name } of invalid) {
    const element = await placeList();
    // 実行
    const assignInvalid = () => Object.assign(element, spec);
    expect(assignInvalid).not.toThrow();
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-notice")).not.toBeNull();
    });
    // 検証
    const notice = find({
      type: HTMLElement,
      root: element,
      selector: ".mdmark-notice",
    });
    expect(notice.getAttribute("role")).toBe("status");
    expect(notice.textContent).toContain("この箇所を表示できません");
    expect(
      [...notice.querySelectorAll("code")].map((code) => code.textContent),
    ).toContain(name);
    const after = find({
      type: HTMLElement,
      root: element.parentElement ?? element,
      selector: ".after",
    });
    expect(after.textContent).toBe("後ろの段落");
    expect(after.getBoundingClientRect().height).toBeGreaterThan(0);
    // 実行・検証: 正しい指定を代入し直すと一覧を描く
    await assign({
      element,
      spec: {
        comments: comments(),
        actions: actions(),
        quoteLines: undefined,
      },
    });
    await vi.waitFor(() => {
      expect(element.querySelector(".mdmark-notice")).toBeNull();
    });
    expect(element.querySelector(".mdmark-comment-list")).not.toBeNull();
  }
});

// comments の代入の前後で行の要素のフォーカスを保ち、行が無くなれば次・前の行の同じ種類の要素へ移す（正常系（コメントを代入し直してもフォーカスを保つ））
test("test_normal_when_focus_kept_on_comments_assigned_across_browsers", async () => {
  // 準備
  const element = await placeList();
  const outside = placeAfter(element);
  await assign({
    element,
    spec: {
      comments: comments(),
      actions: actions(),
      selected: ["c-1"],
      renderRowFooter: () => {
        const button = document.createElement("button");
        button.textContent = "箇所を解除";
        return button;
      },
    },
  });
  const at = selectIn(element);
  const itemOf = ({ id, action }: { id: string; action: string }) =>
    at(`button[data-item-action="${action}"][data-id="${id}"]`);
  const check = (id: string) =>
    at(`.mdmark-comment-list-items input[type=checkbox][data-id="${id}"]`);
  const all = at("input[data-select-all]");
  const list = at(".mdmark-comment-list");
  const expectAfter = (
    focusCase: Omit<FocusCase, "assign" | "replaced"> & { spec: object },
  ): Promise<void> => {
    const { spec, ...rest } = focusCase;
    return expectFocusAfter({
      ...rest,
      assign: () => {
        Object.assign(element, spec);
      },
      replaced: list,
    });
  };
  const same = { comments: comments() };
  // 実行・検証: 同じ内容
  for (const [label, target] of Object.entries({
    チェックボックス: check("c-2"),
    中身: at('.mdmark-comment-list-main[data-id="c-2"]'),
    修正: itemOf({ id: "c-2", action: "edit" }),
    削除: itemOf({ id: "c-2", action: "delete" }),
    箇所を解除: at('.mdmark-comment-list-footer[data-id="c-2"] button'),
    すべて選択: all,
    要素の外: () => outside,
  })) {
    await expectAfter({ label, from: target, spec: same, to: target });
  }
  // 実行・検証: チェックボックスの行が無くなる
  await expectAfter({
    label: "チェックボックスの c-2 を除く",
    from: check("c-2"),
    spec: { comments: comments().filter(({ id }) => id !== "c-2") },
    to: check("c-3"),
  });
  // 実行・検証: 修正中の入力欄
  await assign({ element, spec: same });
  await vi.waitFor(() => {
    itemOf({ id: "c-2", action: "edit" })();
  });
  itemOf({ id: "c-2", action: "edit" })().dispatchEvent(
    new MouseEvent("click", { bubbles: true }),
  );
  await expectAfter({
    label: "修正中の入力欄",
    from: at("textarea"),
    spec: same,
    to: itemOf({ id: "c-2", action: "edit" }),
  });
  expect(element.querySelector("textarea")).toBeNull();
  // 実行・検証: 押せなくなった操作のボタン
  await expectAfter({
    label: "選択が 0 件",
    from: at('button[data-action="copy"]'),
    spec: { selected: [] },
    to: all,
  });
  // 実行・検証: 続けて削除する
  let data = comments();
  element.addEventListener("mdmark-comment-delete", ({ detail }) => {
    data = data.filter(({ id }) => id !== detail.id);
    element.comments = data;
  });
  const deleteOf = (id: string) => itemOf({ id, action: "delete" });
  deleteOf("c-2")().focus();
  for (const next of [deleteOf("c-3"), deleteOf("c-1"), list]) {
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(next());
    });
  }
  expect(data).toEqual([]);
});
