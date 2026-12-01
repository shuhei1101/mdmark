import { afterEach, expect, inject, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type {
  MdmarkCommentDeleteDetail,
  MdmarkCommentEditDetail,
  MdmarkCommentListAction,
  MdmarkCommentListItem,
  MdmarkCommentLocateDetail,
  MdmarkCommentsActionDetail,
  MdmarkCommentsSelectDetail,
} from "../../../src/index.ts";

/** コメントの一覧のカスタム要素のプロパティ */
type CommentListElement = HTMLElement & {
  comments?: unknown;
  selected?: unknown;
  actions?: unknown;
  emptyText?: unknown;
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
  const element = document.createElement(
    "mdmark-comment-list",
  ) as CommentListElement;
  element.style.display = "block";
  element.style.width = `${LIST_WIDTH}px`;
  const after = document.createElement("p");
  after.className = "after";
  after.textContent = "後ろの段落";
  wrapper.append(element, after);
  document.body.append(wrapper);
  placed.push(wrapper);
  return element;
};

/** 指定を代入して描き終えるまで待つ */
const assign = async (
  element: CommentListElement,
  spec: Partial<Omit<CommentListElement, keyof HTMLElement>>,
): Promise<void> => {
  Object.assign(element, spec);
  await vi.waitFor(() =>
    expect(
      element.querySelector(".mdmark-comment-list, .mdmark-notice"),
    ).not.toBeNull(),
  );
};

/** 要素の中を CSS セレクタで 1 つ参照する（無ければ失敗する） */
const find = <T extends Element>(root: Element, selector: string): T => {
  const found = root.querySelector<T>(selector);
  if (!found) {
    throw new Error(`見つからない: ${selector}`);
  }
  return found;
};

/** コメントのチェックボックス */
const checkOf = (element: Element, id: string): HTMLInputElement =>
  find<HTMLInputElement>(
    element,
    `.mdmark-comment-list-items input[type=checkbox][data-id="${id}"]`,
  );

/** すべて選択のチェックボックス */
const selectAll = (element: Element): HTMLInputElement =>
  find<HTMLInputElement>(element, "input[data-select-all]");

/** 操作のボタン */
const actionOf = (element: Element, key: string): HTMLButtonElement =>
  find<HTMLButtonElement>(
    element,
    `.mdmark-comment-list-actions button[data-action="${key}"]`,
  );

/** コメントの修正・削除・保存・キャンセルのボタン */
const itemButton = (
  element: Element,
  id: string,
  action: string,
): HTMLButtonElement =>
  find<HTMLButtonElement>(
    element,
    `button[data-item-action="${action}"][data-id="${id}"]`,
  );

/** 要素が送信したイベントの detail を名前ごとに記録する */
const record = <T>(element: HTMLElement, name: string): T[] => {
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
  const selects = record<MdmarkCommentsSelectDetail>(
    element,
    "mdmark-comments-select",
  );
  const pressed = record<MdmarkCommentsActionDetail>(
    element,
    "mdmark-comments-action",
  );
  // 実行
  await assign(element, { comments: comments(), actions: actions() });
  // 検証: 文書ごとのまとまり
  expect(element.querySelectorAll(":scope > .mdmark")).toHaveLength(1);
  const docs = [...element.querySelectorAll(".mdmark-comment-list-doc")];
  expect(docs).toHaveLength(2);
  expect(
    docs.map((doc) =>
      find(doc, ".mdmark-comment-list-doc-head").textContent?.trim(),
    ),
  ).toEqual([
    expect.stringMatching(/導入の手順.*2 件/),
    expect.stringMatching(/設定.*1 件/),
  ]);
  // 検証: コメントの中身と HTML の文字
  const first = find(element, '.mdmark-comment-list-main[data-id="c-1"]');
  expect(find(first, ".mdmark-comment-quote").textContent).toBe(
    "配布物を読み込む",
  );
  expect(find(first, ".mdmark-comment-body").textContent).toBe(
    "手順の数を <b>3</b> にする",
  );
  expect(first.querySelector("time")).not.toBeNull();
  expect(element.querySelector(".mdmark-comment-list-items b")).toBeNull();
  expect(itemButton(element, "c-1", "edit")).not.toBeNull();
  expect(itemButton(element, "c-1", "delete")).not.toBeNull();
  // 検証: 0 件のとき操作は押せない
  expect(find(element, ".mdmark-comment-list-count").textContent).toContain(
    "0 件選択中",
  );
  expect(actionOf(element, "copy").disabled).toBe(true);
  expect(actionOf(element, "issue").disabled).toBe(true);
  // 実行: c-1 と c-3 を選ぶ
  checkOf(element, "c-1").click();
  checkOf(element, "c-3").click();
  await vi.waitFor(() => expect(selects).toHaveLength(2));
  // 検証
  expect(selects.at(-1)?.ids).toEqual(["c-1", "c-3"]);
  expect(find(element, ".mdmark-comment-list-count").textContent).toContain(
    "2 件選択中",
  );
  expect(selectAll(element).indeterminate).toBe(true);
  // 実行・検証: Issue 起票
  actionOf(element, "issue").click();
  expect(pressed).toEqual([{ action: "issue", ids: ["c-1", "c-3"] }]);
  // 実行・検証: すべて選択
  selectAll(element).click();
  await vi.waitFor(() => expect(selects.at(-1)?.ids).toHaveLength(3));
  selectAll(element).click();
  await vi.waitFor(() => expect(selects.at(-1)?.ids).toEqual([]));
});

// コメントを押すと箇所への移動、本文を修正して保存すると修正、削除を押すと削除のイベントを送信する（正常系（箇所へ移る・修正する・削除する））
test("test_normal_when_comment_located_edited_deleted", async () => {
  // 準備
  const element = await placeList();
  const located = record<MdmarkCommentLocateDetail>(
    element,
    "mdmark-comment-locate",
  );
  const edited = record<MdmarkCommentEditDetail>(
    element,
    "mdmark-comment-edit",
  );
  const deleted = record<MdmarkCommentDeleteDetail>(
    element,
    "mdmark-comment-delete",
  );
  let editCount = 0;
  element.addEventListener("mdmark-comment-edit", (event) => {
    editCount += 1;
    if (editCount === 2) {
      event.preventDefault();
    }
  });
  await assign(element, { comments: comments(), actions: actions() });
  const main = () =>
    find<HTMLButtonElement>(
      element,
      '.mdmark-comment-list-main[data-id="c-2"]',
    );
  // 実行・検証: 中身を押す・Enter
  main().click();
  expect(located).toEqual([{ id: "c-2" }]);
  main().focus();
  await userEvent.keyboard("{Enter}");
  expect(located).toEqual([{ id: "c-2" }, { id: "c-2" }]);
  // 実行・検証: チェックボックス・修正・削除のボタンでは届かない
  checkOf(element, "c-2").click();
  expect(located).toHaveLength(2);
  // 実行: 修正を始める
  itemButton(element, "c-2", "edit").click();
  const textarea = await vi.waitFor(() =>
    find<HTMLTextAreaElement>(element, "textarea.mdmark-comment-list-textarea"),
  );
  // 検証
  expect(located).toHaveLength(2);
  expect(document.activeElement).toBe(textarea);
  expect(itemButton(element, "c-2", "save").textContent?.trim()).toBe("保存");
  expect(itemButton(element, "c-2", "cancel").textContent?.trim()).toBe(
    "キャンセル",
  );
  // 実行・検証: 保存すると修正が届き、新しい本文が出る
  await userEvent.fill(textarea, "例の URL を v0.10.0 にする");
  itemButton(element, "c-2", "save").click();
  await vi.waitFor(() =>
    expect(
      element.querySelector("textarea.mdmark-comment-list-textarea"),
    ).toBeNull(),
  );
  expect(edited).toEqual([{ id: "c-2", body: "例の URL を v0.10.0 にする" }]);
  expect(find(main(), ".mdmark-comment-body").textContent).toBe(
    "例の URL を v0.10.0 にする",
  );
  // 実行・検証: 2 回目は取り消されて元の値に戻る
  itemButton(element, "c-2", "edit").click();
  const second = await vi.waitFor(() =>
    find<HTMLTextAreaElement>(element, "textarea.mdmark-comment-list-textarea"),
  );
  await userEvent.fill(second, "取り消される本文");
  itemButton(element, "c-2", "save").click();
  await vi.waitFor(() => expect(edited).toHaveLength(2));
  await vi.waitFor(() =>
    expect(find(main(), ".mdmark-comment-body").textContent).toBe(
      "例の URL を v0.10.0 にする",
    ),
  );
  // 実行・検証: Esc とキャンセル
  for (const cancel of ["escape", "button"]) {
    itemButton(element, "c-2", "edit").click();
    const input = await vi.waitFor(() =>
      find<HTMLTextAreaElement>(
        element,
        "textarea.mdmark-comment-list-textarea",
      ),
    );
    await userEvent.fill(input, "送らない本文");
    if (cancel === "escape") {
      await userEvent.keyboard("{Escape}");
    } else {
      itemButton(element, "c-2", "cancel").click();
    }
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(itemButton(element, "c-2", "edit")),
    );
    expect(find(main(), ".mdmark-comment-body").textContent).toBe(
      "例の URL を v0.10.0 にする",
    );
  }
  expect(edited).toHaveLength(2);
  // 実行・検証: 削除
  itemButton(element, "c-3", "delete").click();
  expect(deleted).toEqual([{ id: "c-3" }]);
  expect(
    element.querySelector('.mdmark-comment-list-main[data-id="c-3"]'),
  ).not.toBeNull();
  expect(located).toHaveLength(2);
});

/** 要素が横にはみ出していないか */
const fitsWidth = (element: HTMLElement): boolean =>
  element.scrollWidth <= element.clientWidth + 1;

// コメントが 0 件のときは空の表示だけを出し、長い値は要素の幅で折り返す（正常系（空・長い値））
test("test_normal_when_empty_or_long", async () => {
  // 準備
  const element = await placeList();
  // 実行: 空
  await assign(element, {
    comments: [],
    actions: actions(),
    emptyText: "コメントはありません。",
  });
  // 検証
  expect(element.textContent?.trim()).toBe("コメントはありません。");
  expect(element.querySelector(".mdmark-comment-list-bar")).toBeNull();
  expect(element.querySelector("input[type=checkbox]")).toBeNull();
  // 実行: 長い値
  const longUrl = `https://example.com/${"a".repeat(LONG_URL_LENGTH)}`;
  await assign(element, {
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
  });
  await vi.waitFor(() =>
    expect(element.querySelector(".mdmark-comment-list-items")).not.toBeNull(),
  );
  for (const width of [LIST_WIDTH, NARROW_WIDTH]) {
    element.style.width = `${width}px`;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    // 検証
    expect(fitsWidth(element)).toBe(true);
    for (const selector of [
      ".mdmark-comment-list-doc-head",
      ".mdmark-comment-quote",
      ".mdmark-comment-body",
    ]) {
      const text = find<HTMLElement>(element, selector);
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
  ];
  for (const { spec, name } of invalid) {
    const element = await placeList();
    // 実行
    const assignInvalid = () => Object.assign(element, spec);
    expect(assignInvalid).not.toThrow();
    await vi.waitFor(() =>
      expect(element.querySelector(".mdmark-notice")).not.toBeNull(),
    );
    // 検証
    const notice = find<HTMLElement>(element, ".mdmark-notice");
    expect(notice.getAttribute("role")).toBe("status");
    expect(notice.textContent).toContain("この箇所を表示できません");
    expect(
      [...notice.querySelectorAll("code")].map((code) => code.textContent),
    ).toContain(name);
    const after = find<HTMLElement>(element.parentElement ?? element, ".after");
    expect(after.textContent).toBe("後ろの段落");
    expect(after.getBoundingClientRect().height).toBeGreaterThan(0);
    // 実行・検証: 正しい指定を代入し直すと一覧を描く
    await assign(element, { comments: comments(), actions: actions() });
    await vi.waitFor(() =>
      expect(element.querySelector(".mdmark-notice")).toBeNull(),
    );
    expect(element.querySelector(".mdmark-comment-list")).not.toBeNull();
  }
});
