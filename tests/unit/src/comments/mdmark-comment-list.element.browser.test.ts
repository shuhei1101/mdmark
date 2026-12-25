import { afterEach, beforeAll, expect, test, vi } from "vitest";
import type * as MdmarkCommentListElementModule from "../../../../src/comments/mdmark-comment-list.element.ts";
import { defined } from "../../../../src/shared/narrow.logic.ts";
import { unchecked } from "../../../unchecked.ts";
import { addStyles } from "../../helpers/dom.ts";

/** コメントの一覧のカスタム要素を読み込む（実装が無い間は各テストが個別に失敗する。ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL を組んで読み込む） */
const loadElement = (): Promise<typeof MdmarkCommentListElementModule> =>
  import(
    /* @vite-ignore */ new URL(
      "../../../../src/comments/mdmark-comment-list.element.ts",
      import.meta.url,
    ).href
  );

const elements: HTMLElement[] = [];

beforeAll(async () => {
  addStyles();
  const { defineCommentListElement } = await loadElement().catch(() => ({
    defineCommentListElement: undefined,
  }));
  defineCommentListElement?.(customElements);
});

afterEach(() => {
  for (const element of elements.splice(0)) {
    element.remove();
  }
  vi.restoreAllMocks();
});

/** IF-834-1 の正常系の 3 件 */
const comments = () => [
  {
    id: "c-1",
    docId: "guide-install",
    docTitle: "導入の手順",
    quote: "導入の手順",
    body: "手順の数を <b>3</b> にする",
    createdAt: "2026-11-28T10:12:00+09:00",
  },
  {
    id: "c-2",
    docId: "guide-install",
    docTitle: "導入の手順",
    quote: "配布物を読み込む",
    body: "バージョンを固定した URL の例を追加する",
    createdAt: "2026-11-28T10:20:00+09:00",
  },
  {
    id: "c-3",
    docId: "settings",
    docTitle: "設定",
    quote: "features",
    body: "既定の値を表にする",
    createdAt: "2026-11-28T11:02:00+09:00",
  },
];

/** IF-834-1 の正常系の 2 つの操作 */
const actions = () => [
  { key: "copy", label: "コピー" },
  { key: "issue", label: "Issue 起票" },
];

/** 型 MdmarkCommentListElement のプロパティを持つ要素 */
type ListElement = HTMLElement & {
  comments?: unknown;
  selected?: unknown;
  actions?: unknown;
  emptyText?: unknown;
};

/** ページに配置した <mdmark-comment-list> */
const createList = (): ListElement => {
  const element: ListElement = document.createElement("mdmark-comment-list");
  document.body.append(element);
  elements.push(element);
  return element;
};

/** マイクロタスクを終えるまで待つ */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 3 件と 2 つの操作を描いた要素 */
const drawnList = async (): Promise<ListElement> => {
  await loadElement();
  const element = createList();
  element.comments = comments();
  element.actions = actions();
  await flush();
  return element;
};

/** イベントの `detail` を記録する */
const record = ({
  element,
  type,
}: {
  element: HTMLElement;
  type: string;
}): unknown[] => {
  const details: unknown[] = [];
  element.addEventListener(type, (event) => {
    details.push((event as CustomEvent).detail);
  });
  return details;
};

/** コメントの `li` */
const itemOf = ({
  element,
  id,
}: {
  element: HTMLElement;
  id: string;
}): HTMLElement => {
  const item = element
    .querySelector(
      `.mdmark-comment-list-main[data-id="${id}"], input[data-id="${id}"]`,
    )
    ?.closest("li");
  if (!item) {
    throw new Error(`コメントが無い: ${id}`);
  }
  return item;
};

/** コメントのチェックボックス */
const checkboxOf = ({
  element,
  id,
}: {
  element: HTMLElement;
  id: string;
}): HTMLInputElement => {
  const input = element.querySelector<HTMLInputElement>(
    `input[type="checkbox"][data-id="${id}"]`,
  );
  if (!input) {
    throw new Error(`チェックボックスが無い: ${id}`);
  }
  return input;
};

/** コメントの中の、`aria-label` か文字が `label` のボタン */
const buttonIn = ({
  item,
  label,
}: {
  item: HTMLElement;
  label: string;
}): HTMLButtonElement => {
  const button = [...item.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) =>
      candidate.getAttribute("aria-label") === label ||
      candidate.textContent.trim() === label,
  );
  if (!button) {
    throw new Error(`ボタンが無い: ${label}`);
  }
  return button;
};

/** 修正を始め、本文を入れて保存する */
const editAndSave = async ({
  element,
  id,
  body,
}: {
  element: HTMLElement;
  id: string;
  body: string;
}): Promise<void> => {
  buttonIn({ item: itemOf({ element, id }), label: "修正" }).click();
  await flush();
  const textarea = itemOf({ element, id }).querySelector("textarea");
  if (!textarea) {
    throw new Error("入力欄が無い");
  }
  textarea.value = body;
  buttonIn({ item: itemOf({ element, id }), label: "保存" }).click();
  await flush();
};

/** コメントの本文の文字 */
const bodyOf = ({
  element,
  id,
}: {
  element: HTMLElement;
  id: string;
}): string =>
  itemOf({ element, id }).querySelector(".mdmark-comment-body")?.textContent ??
  "";

// 正しい指定は誤りを返却しない（正常系）
test("test_check_comment_list", async () => {
  // 準備
  const { checkCommentList } = await loadElement();
  // 実行
  const issues = [
    checkCommentList(
      listSpec({
        comments: comments(),
        selected: ["c-1"],
        actions: actions(),
        emptyText: "コメントはありません。",
      }),
    ),
    checkCommentList(
      listSpec({
        comments: comments(),
        selected: undefined,
        actions: undefined,
        emptyText: undefined,
      }),
    ),
  ];
  // 検証
  expect(issues).toEqual([undefined, undefined]);
});

// 誤りの指定の名前を返却する（異常系）
test("test_check_comment_list_when_invalid", async () => {
  // 準備
  const { checkCommentList } = await loadElement();
  const badDate = comments();
  badDate[0] = {
    ...defined(badDate[0]),
    createdAt: "not-a-date",
  } satisfies (typeof badDate)[0];
  // 実行
  const names = [
    checkCommentList(
      listSpec({
        comments: badDate,
        selected: undefined,
        actions: undefined,
        emptyText: undefined,
      }),
    ),
    checkCommentList(
      listSpec({
        comments: comments(),
        selected: 3,
        actions: undefined,
        emptyText: undefined,
      }),
    ),
    checkCommentList(
      listSpec({
        comments: comments(),
        selected: undefined,
        actions: [{ key: "copy", label: "" }],
        emptyText: undefined,
      }),
    ),
  ].map((issue) => issue?.name);
  // 検証
  expect(names).toEqual([
    "comments[0].createdAt",
    "selected",
    "actions[0].label",
  ]);
});

// 未登録なら登録し、登録済みなら何もしない（正常系）
test("test_define_comment_list_element", async () => {
  // 準備
  const { defineCommentListElement, MdmarkCommentListElement } =
    await loadElement();
  let registered: CustomElementConstructor | undefined;
  const define = vi.fn(
    ({
      elementClass,
    }: {
      name: string;
      elementClass: CustomElementConstructor;
    }) => {
      registered = elementClass;
    },
  );
  const registry = unchecked<CustomElementRegistry>({
    get: () => registered,
    define,
  });
  // 実行
  defineCommentListElement(registry);
  registered = class extends HTMLElement {};
  defineCommentListElement(registry);
  // 検証
  expect(define).toHaveBeenCalledTimes(1);
  expect(define).toHaveBeenCalledWith(
    "mdmark-comment-list",
    MdmarkCommentListElement,
  );
});

// 登録する前に代入したプロパティで描く（正常系）
test("test_connected_callback_when_upgraded", async () => {
  // 準備
  const { MdmarkCommentListElement } = await loadElement();
  const element: ListElement = document.createElement(
    "mdmark-comment-list-upgrade",
  );
  element.comments = comments();
  document.body.append(element);
  elements.push(element);
  // 実行
  customElements.define(
    "mdmark-comment-list-upgrade",
    class extends MdmarkCommentListElement {},
  );
  await flush();
  // 検証
  expect(element.querySelector("div.mdmark-comment-list")).not.toBeNull();
});

// 取り除くとイベントを送信せず、戻すと描き直す（正常系）
test("test_disconnected_callback", async () => {
  // 準備
  const element = await drawnList();
  const selects = record({ element, type: "mdmark-comments-select" });
  const parent = element.parentElement;
  // 実行
  element.remove();
  checkboxOf({ element, id: "c-1" }).click();
  const whileRemoved = selects.length;
  parent?.append(element);
  await flush();
  checkboxOf({ element, id: "c-1" }).click();
  // 検証
  expect(whileRemoved).toBe(0);
  expect(selects).toHaveLength(1);
});

// 同じマイクロタスクの代入を 1 回にまとめる（正常系）
test("test_schedule_render", async () => {
  // 準備（ブラウザの ESM の export は差し替えられないため、要素の中身を入れ替えた回数を描いた回数として数える）
  await loadElement();
  const element = createList();
  const records: MutationRecord[] = [];
  const watch = new MutationObserver((list) => records.push(...list));
  watch.observe(element, { childList: true });
  // 実行
  element.comments = comments();
  element.actions = actions();
  element.selected = ["c-1"];
  await flush();
  watch.disconnect();
  // 検証
  expect(records.filter((record) => record.addedNodes.length > 0)).toHaveLength(
    1,
  );
});

// コメントを文書ごとに描き、作成日時を利用者の言語の書式にする（正常系）
test("test_render_now", async () => {
  // 準備・実行
  const element = await drawnList();
  // 検証
  expect(element.children).toHaveLength(1);
  expect(element.firstElementChild?.matches("div.mdmark")).toBe(true);
  expect(element.querySelectorAll(".mdmark-comment-list-doc")).toHaveLength(2);
  const time = itemOf({ element, id: "c-1" }).querySelector("time");
  const expected = new Intl.DateTimeFormat(undefined, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date("2026-11-28T10:12:00+09:00"));
  expect(time?.getAttribute("datetime")).toBe("2026-11-28T10:12:00+09:00");
  expect(time?.textContent).toBe(expected);
});

// 誤った指定は例外を投げずに通知ブロックを描き、正しい指定で一覧に戻る（異常系）
test("test_render_now_when_invalid", async () => {
  // 準備
  await loadElement();
  const element = createList();
  const duplicated = comments();
  duplicated[1] = {
    ...defined(duplicated[1]),
    id: "c-1",
  } satisfies (typeof duplicated)[1];
  const notices: string[] = [];
  // 実行
  for (const assign of [
    () => {
      element.comments = "c-1";
    },
    () => {
      element.comments = duplicated;
    },
    () => {
      element.comments = comments();
      element.actions = [
        { key: "copy", label: "コピー" },
        { key: "copy", label: "もう一度" },
      ];
    },
  ]) {
    expect(assign).not.toThrow();
    await flush();
    notices.push(element.querySelector(".mdmark-notice")?.innerHTML ?? "");
  }
  element.comments = comments();
  element.actions = actions();
  await flush();
  // 検証
  expect(
    notices.every((html) => html.includes("この箇所を表示できません")),
  ).toBe(true);
  expect(notices[0]).toContain("<code>comments</code>");
  expect(notices[1]).toContain("<code>comments[1].id</code>");
  expect(notices[2]).toContain("<code>actions[1].key</code>");
  expect(element.querySelector(".mdmark-notice")).toBeNull();
  expect(element.querySelector(".mdmark-comment-list")).not.toBeNull();
});

// 代入し直しても選択とフォーカスを保ち、修正中の入力欄は取り消す（正常系）
test("test_render_now_when_reassigned", async () => {
  // 準備
  const element = await drawnList();
  checkboxOf({ element, id: "c-1" }).click();
  await flush();
  buttonIn({ item: itemOf({ element, id: "c-2" }), label: "修正" }).click();
  await flush();
  element
    .querySelector<HTMLButtonElement>(
      '.mdmark-comment-list-main[data-id="c-3"]',
    )
    ?.focus();
  // 実行
  element.comments = [
    ...comments(),
    {
      id: "c-4",
      docId: "settings",
      docTitle: "設定",
      quote: "theme",
      body: "既定のテーマを記載する",
      createdAt: "2026-11-28T12:00:00+09:00",
    },
  ];
  await flush();
  // 検証
  expect(checkboxOf({ element, id: "c-1" }).checked).toBe(true);
  expect(element.querySelector("textarea")).toBeNull();
  expect(bodyOf({ element, id: "c-2" })).toBe(
    "バージョンを固定した URL の例を追加する",
  );
  expect(document.activeElement).toBe(
    element.querySelector('.mdmark-comment-list-main[data-id="c-3"]'),
  );
});

// 選択して操作を押すと選択中の ID で送信する（正常系）
test("test_handle_click_when_action", async () => {
  // 準備
  const element = await drawnList();
  const details = record({ element, type: "mdmark-comments-action" });
  checkboxOf({ element, id: "c-3" }).click();
  await flush();
  checkboxOf({ element, id: "c-1" }).click();
  await flush();
  // 実行
  element
    .querySelector<HTMLButtonElement>('button[data-action="issue"]')
    ?.click();
  await flush();
  // 検証
  expect(details).toEqual([{ action: "issue", ids: ["c-1", "c-3"] }]);
  expect(element.selected).toEqual(["c-1", "c-3"]);
});

// 中身は箇所への移動、削除は削除を送信し、他のボタンでは箇所へ移らない（正常系）
test("test_handle_click_when_located_and_deleted", async () => {
  // 準備
  const element = await drawnList();
  const located = record({ element, type: "mdmark-comment-locate" });
  const deleted = record({ element, type: "mdmark-comment-delete" });
  // 実行
  element
    .querySelector<HTMLButtonElement>(
      '.mdmark-comment-list-main[data-id="c-2"]',
    )
    ?.click();
  checkboxOf({ element, id: "c-2" }).click();
  await flush();
  buttonIn({ item: itemOf({ element, id: "c-1" }), label: "修正" }).click();
  await flush();
  buttonIn({ item: itemOf({ element, id: "c-3" }), label: "削除" }).click();
  await flush();
  // 検証
  expect(located).toEqual([{ id: "c-2" }]);
  expect(deleted).toEqual([{ id: "c-3" }]);
  expect(element.querySelectorAll(".mdmark-comment-list-item")).toHaveLength(3);
});

// 保存で修正を送信し、取り消されたら修正前の本文に戻す（正常系）
test("test_handle_click_when_edited", async () => {
  // 準備
  const element = await drawnList();
  const edits: unknown[] = [];
  element.addEventListener("mdmark-comment-edit", (event) => {
    edits.push((event as CustomEvent).detail);
    if (edits.length === 2) {
      event.preventDefault();
    }
  });
  // 実行・検証: 1 回目
  await editAndSave({ element, id: "c-2", body: "1 回目の本文" });
  expect(bodyOf({ element, id: "c-2" })).toBe("1 回目の本文");
  // 実行・検証: 2 回目（取り消される）
  await editAndSave({ element, id: "c-2", body: "2 回目の本文" });
  expect(bodyOf({ element, id: "c-2" })).toBe("1 回目の本文");
  // 実行・検証: 値を変えない
  await editAndSave({ element, id: "c-2", body: "1 回目の本文" });
  expect(edits).toEqual([
    { id: "c-2", body: "1 回目の本文" },
    { id: "c-2", body: "2 回目の本文" },
  ]);
});

// 保存した本文は描き直しても残り、comments の代入で指定した値に戻る（正常系）
test("test_handle_click_when_edited_and_redrawn", async () => {
  // 準備
  const element = await drawnList();
  await editAndSave({ element, id: "c-2", body: "保存した本文" });
  // 実行
  element.selected = ["c-1"];
  await flush();
  const afterSelected = bodyOf({ element, id: "c-2" });
  buttonIn({ item: itemOf({ element, id: "c-2" }), label: "修正" }).click();
  await flush();
  const editingValue = itemOf({ element, id: "c-2" }).querySelector(
    "textarea",
  )?.value;
  buttonIn({
    item: itemOf({ element, id: "c-2" }),
    label: "キャンセル",
  }).click();
  await flush();
  element.comments = comments();
  await flush();
  // 検証
  expect(afterSelected).toBe("保存した本文");
  expect(editingValue).toBe("保存した本文");
  expect(bodyOf({ element, id: "c-2" })).toBe(
    "バージョンを固定した URL の例を追加する",
  );
});

// 選択ごとに送信し、すべて選択で全て選んで解除する（正常系）
test("test_handle_change", async () => {
  // 準備
  const element = await drawnList();
  const selects = record({ element, type: "mdmark-comments-select" });
  const selectAll = () =>
    element.querySelector<HTMLInputElement>("input[data-select-all]");
  // 実行
  checkboxOf({ element, id: "c-1" }).click();
  await flush();
  checkboxOf({ element, id: "c-3" }).click();
  await flush();
  const indeterminate = selectAll()?.indeterminate;
  selectAll()?.click();
  await flush();
  selectAll()?.click();
  await flush();
  // 検証
  expect(selects).toEqual([
    { ids: ["c-1"] },
    { ids: ["c-1", "c-3"] },
    { ids: ["c-1", "c-2", "c-3"] },
    { ids: [] },
  ]);
  expect(indeterminate).toBe(true);
});

// 修正中の Esc は送信せずに戻し、修正のボタンへフォーカスを戻す（正常系）
test("test_handle_keydown_when_escape", async () => {
  // 準備
  const element = await drawnList();
  const edits = record({ element, type: "mdmark-comment-edit" });
  buttonIn({ item: itemOf({ element, id: "c-2" }), label: "修正" }).click();
  await flush();
  const textarea = itemOf({ element, id: "c-2" }).querySelector("textarea");
  if (!textarea) {
    throw new Error("入力欄が無い");
  }
  textarea.value = "変えた本文";
  // 実行
  textarea.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
  // 検証
  expect(edits).toHaveLength(0);
  expect(bodyOf({ element, id: "c-2" })).toBe(
    "バージョンを固定した URL の例を追加する",
  );
  expect(document.activeElement).toBe(
    buttonIn({ item: itemOf({ element, id: "c-2" }), label: "修正" }),
  );
});

/** 型 MdmarkCommentListElement の追加した指定を持つ要素 */
type AppListElement = ListElement & {
  unanchoredTitle?: unknown;
  externalForm?: unknown;
  removed?: unknown;
  renderRowLead?: unknown;
  renderRowFooter?: unknown;
  renderBody?: unknown;
};

/** checkCommentList の引数（指定していないキーは undefined） */
const listSpec = (spec: Record<string, unknown>) => {
  return {
    comments: comments(),
    selected: undefined,
    actions: undefined,
    emptyText: undefined,
    unanchoredTitle: undefined,
    externalForm: undefined,
    removed: undefined,
    renderRowLead: undefined,
    renderRowFooter: undefined,
    renderBody: undefined,
    ...spec,
  };
};

/** 元に戻す行の「元に戻す」のボタン */
const restoreButtonOf = ({
  element,
  id,
}: {
  element: HTMLElement;
  id: string;
}): HTMLButtonElement => {
  const button = element.querySelector<HTMLButtonElement>(
    `button[data-restore][data-id="${id}"], li[data-id="${id}"] button[data-restore]`,
  );
  if (!button) {
    throw new Error(`元に戻すのボタンが無い: ${id}`);
  }
  return button;
};

// 追加した指定の誤りの名前を返却する（異常系）
test("test_check_comment_list_when_options_invalid", async () => {
  // 準備
  const { checkCommentList } = await loadElement();
  const check: (
    spec: ReturnType<typeof listSpec>,
  ) => { name: string } | undefined = checkCommentList;
  const noTitle = comments();
  noTitle[0] = unchecked<(typeof noTitle)[0]>({
    ...defined(noTitle[0]),
    docTitle: undefined,
  });
  // 実行
  const names = [
    check(listSpec({ comments: noTitle })),
    check(listSpec({ externalForm: "true" })),
    check(listSpec({ removed: [1] })),
    check(listSpec({ renderBody: "<p>本文</p>" })),
  ].map((issue) => issue?.name);
  // 検証
  expect(names).toEqual([
    "comments[0].docTitle",
    "externalForm",
    "removed",
    "renderBody",
  ]);
});

// 元に戻す行に変わった行と戻った行へフォーカスを移し、ほかの行の選択を保つ（正常系）
test("test_render_now_when_removed", async () => {
  // 準備
  const element: AppListElement = await drawnList();
  checkboxOf({ element, id: "c-1" }).click();
  await flush();
  checkboxOf({ element, id: "c-3" }).click();
  await flush();
  buttonIn({ item: itemOf({ element, id: "c-3" }), label: "削除" }).focus();
  // 実行
  element.removed = ["c-3"];
  await flush();
  const restoreFocused =
    document.activeElement === restoreButtonOf({ element, id: "c-3" });
  const count = element.querySelector(
    ".mdmark-comment-list-count",
  )?.textContent;
  element.removed = [];
  await flush();
  // 検証
  expect(restoreFocused).toBe(true);
  expect(count).toBe("1 件選択中");
  expect(document.activeElement).toBe(
    buttonIn({ item: itemOf({ element, id: "c-3" }), label: "削除" }),
  );
  expect(checkboxOf({ element, id: "c-1" }).checked).toBe(true);
});

// removed の代入はほかの行の修正中の入力欄を保つ（正常系）
test("test_render_now_when_removed_while_editing", async () => {
  // 準備
  const element: AppListElement = await drawnList();
  buttonIn({ item: itemOf({ element, id: "c-2" }), label: "修正" }).click();
  await flush();
  // 実行
  element.removed = ["c-3"];
  await flush();
  // 検証
  expect(element.querySelector('textarea[data-id="c-2"]')).not.toBeNull();
  expect(
    restoreButtonOf({ element, id: "c-3" })
      .closest("li")
      ?.classList.contains("is-removed"),
  ).toBe(true);
});

// externalForm の要素は修正のボタンで入力欄を開かずに要求を送信する（正常系）
test("test_handle_click_when_external_form", async () => {
  // 準備
  const element: AppListElement = await drawnList();
  element.externalForm = true;
  await flush();
  const requests = record({ element, type: "mdmark-comment-edit-request" });
  const edits = record({ element, type: "mdmark-comment-edit" });
  // 実行
  buttonIn({ item: itemOf({ element, id: "c-2" }), label: "修正" }).click();
  await flush();
  // 検証
  expect(element.querySelector("textarea")).toBeNull();
  expect(requests).toEqual([{ id: "c-2" }]);
  expect(edits).toEqual([]);
});

// 元に戻すを押すと送信し、一覧は変えない（正常系）
test("test_handle_click_when_restore", async () => {
  // 準備
  const element: AppListElement = await drawnList();
  element.removed = ["c-3"];
  await flush();
  const restores = record({ element, type: "mdmark-comment-restore" });
  const selects = record({ element, type: "mdmark-comments-select" });
  // 実行
  restoreButtonOf({ element, id: "c-3" }).click();
  await flush();
  // 検証
  expect(restores).toEqual([{ id: "c-3" }]);
  expect(selects).toEqual([]);
  expect(
    restoreButtonOf({ element, id: "c-3" })
      .closest("li")
      ?.classList.contains("is-removed"),
  ).toBe(true);
});

/** ボタンを返却する描き方 */
const buttonRenderer = (className: string) => (comment: { id: string }) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset["comment"] = comment.id;
  return button;
};

// スロットの中の押下では箇所へ移らず選択も変えない（正常系）
test("test_handle_click_in_slot", async () => {
  // 準備
  const element: AppListElement = await drawnList();
  element.renderRowLead = buttonRenderer("app-lead");
  element.renderRowFooter = buttonRenderer("app-footer");
  element.renderBody = buttonRenderer("app-body");
  await flush();
  const located = record({ element, type: "mdmark-comment-locate" });
  const selects = record({ element, type: "mdmark-comments-select" });
  // 実行
  for (const className of ["app-lead", "app-footer", "app-body"]) {
    element
      .querySelector<HTMLButtonElement>(
        `button.${className}[data-comment="c-2"]`,
      )
      ?.click();
  }
  await flush();
  // 検証
  expect(element.querySelectorAll("button.app-lead")).toHaveLength(3);
  expect(located).toEqual([]);
  expect(selects).toEqual([]);
});

/** 入力欄とチェックボックスを返却する描き方 */
const formRenderer = (comment: { id: string }) => {
  const form = document.createElement("span");
  const textarea = document.createElement("textarea");
  textarea.className = "app-note";
  textarea.dataset["comment"] = comment.id;
  textarea.value = `アプリの入力欄 ${comment.id}`;
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "app-check";
  checkbox.dataset["comment"] = comment.id;
  form.append(textarea, checkbox);
  return form;
};

// スロットの中の入力欄・チェックボックスは修正の保存・選択・Esc の対象にしない（正常系）
test("test_handle_change_and_keydown_in_slot", async () => {
  // 準備
  const element: AppListElement = await drawnList();
  element.renderRowLead = formRenderer;
  await flush();
  const edits = record({ element, type: "mdmark-comment-edit" });
  const selects = record({ element, type: "mdmark-comments-select" });
  buttonIn({ item: itemOf({ element, id: "c-2" }), label: "修正" }).click();
  await flush();
  const editor = itemOf({
    element,
    id: "c-2",
  }).querySelector<HTMLTextAreaElement>(
    "textarea.mdmark-comment-list-textarea",
  );
  const slotNote = element.querySelector<HTMLTextAreaElement>(
    'textarea.app-note[data-comment="c-2"]',
  );
  if (!editor || !slotNote) {
    throw new Error("入力欄が無い");
  }
  const focused = document.activeElement;
  // 実行: スロットのチェックボックスを切り替える
  element
    .querySelector<HTMLInputElement>('input.app-check[data-comment="c-1"]')
    ?.click();
  await flush();
  // 実行: スロットの入力欄で Esc を押す
  slotNote.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
  const stillEditing =
    itemOf({ element, id: "c-2" }).querySelector(
      "textarea.mdmark-comment-list-textarea",
    ) !== null;
  // 実行: 修正中の行の入力欄の値で保存する
  const current = itemOf({
    element,
    id: "c-2",
  }).querySelector<HTMLTextAreaElement>(
    "textarea.mdmark-comment-list-textarea",
  );
  if (!current) {
    throw new Error("入力欄が無い");
  }
  current.value = "修正した本文";
  buttonIn({ item: itemOf({ element, id: "c-2" }), label: "保存" }).click();
  await flush();
  // 検証
  expect(focused).toBe(editor);
  expect(selects).toEqual([]);
  expect(element.selected).toEqual([]);
  expect(stillEditing).toBe(true);
  expect(edits).toEqual([{ id: "c-2", body: "修正した本文" }]);
});

// 3 つの関数を行ごとに呼んで返却値を入れる（正常系）
test("test_fill_slots", async () => {
  // 準備
  await loadElement();
  const element: AppListElement = createList();
  const leadArgs: string[] = [];
  const bodyArgs: string[] = [];
  element.comments = comments();
  element.renderRowLead = (comment: { id: string }) => {
    leadArgs.push(comment.id);
    const badge = document.createElement("span");
    badge.className = "app-badge";
    return badge;
  };
  element.renderBody = (comment: { id: string; body: string }) => {
    bodyArgs.push(comment.id);
    const body = document.createElement("p");
    body.className = "app-body";
    body.textContent = comment.body;
    return body;
  };
  element.renderRowFooter = (comment: { id: string }) =>
    comment.id === "c-2" ? null : "<b>未反映</b>";
  // 実行
  await flush();
  // 検証
  expect(leadArgs).toEqual(["c-1", "c-2", "c-3"]);
  expect(bodyArgs).toEqual(["c-1", "c-2", "c-3"]);
  for (const id of ["c-1", "c-2", "c-3"]) {
    const item = itemOf({ element, id });
    expect(
      item.querySelector(".mdmark-comment-list-lead .app-badge"),
    ).not.toBeNull();
    expect(
      item.querySelector(".mdmark-comment-list-body .app-body"),
    ).not.toBeNull();
  }
  expect(
    itemOf({ element, id: "c-2" }).querySelector(".mdmark-comment-list-footer"),
  ).toBeNull();
  const footer = itemOf({ element, id: "c-1" }).querySelector(
    ".mdmark-comment-list-footer",
  );
  expect(footer?.textContent).toBe("<b>未反映</b>");
  expect(footer?.querySelector("b")).toBeNull();
});

// 関数が例外を投げても描画を続け、エラーを出す（異常系）
test("test_fill_slots_when_function_failed", async () => {
  // 準備
  await loadElement();
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const element: AppListElement = createList();
  const failure = new Error("本文を描けません");
  // 実行
  const assign = () => {
    element.comments = comments();
    element.renderBody = () => {
      throw failure;
    };
    element.renderRowLead = () => 3;
  };
  expect(assign).not.toThrow();
  await flush();
  // 検証
  expect(
    itemOf({ element, id: "c-2" }).querySelector(".mdmark-comment-list-body")
      ?.textContent,
  ).toBe("バージョンを固定した URL の例を追加する");
  expect(
    itemOf({ element, id: "c-2" }).querySelector(".mdmark-comment-list-lead"),
  ).toBeNull();
  const reasons = errors.mock.calls.map((call) =>
    call.find((arg) => arg instanceof Error),
  );
  expect(reasons.filter((reason) => reason === failure)).toHaveLength(3);
  expect(reasons.filter((reason) => reason instanceof TypeError)).toHaveLength(
    3,
  );
});

/** 型 MdmarkCommentListElement の場所と引用を切る行数を持つ要素 */
type LocatedListElement = ListElement & { quoteLines?: unknown };

/** 場所を持てるコメント */
type LocatedComment = {
  id: string;
  docId?: string;
  docTitle?: string;
  quote?: string;
  location?: string;
  body: string;
  createdAt: string;
};

/** IF-834-1 の正常系（場所と切った引用）の 4 件 */
const locatedComments = (): LocatedComment[] => {
  const [first, second, third] = comments();
  return [
    {
      ...defined(first),
      location: "<b>準備</b>",
      quote:
        "配布物は develop かバージョンのタグを指定した URL で読み込む。バージョンを固定すると、利用側の画面が mdmark の更新で変わらない。develop を指す URL は、利用側の画面が更新に追従する場合だけに使用する。CSS と JavaScript は同じバージョンにそろえる。".repeat(
          3,
        ),
    },
    { ...defined(second), location: "手順 › 2 段目" },
    defined(third),
    {
      id: "c-4",
      location: "スレッド › 返信",
      body: "このスレッドの結論は、導入の手順の 2 段目に反映した",
      createdAt: "2026-11-28T09:40:00+09:00",
    },
  ];
};

/** コメントの行の場所の要素 */
const locationOf = ({
  element,
  id,
}: {
  element: HTMLElement;
  id: string;
}): Element | null =>
  itemOf({ element, id }).querySelector(".mdmark-comment-list-location");

// 場所と引用を切る行数で一覧を描き、省いて代入すると今の描き方に戻る（正常系）
test("test_render_now_when_location_and_quote_lines", async () => {
  // 準備
  await loadElement();
  const element: LocatedListElement = createList();
  element.style.width = "800px";
  const located = locatedComments();
  // 実行
  element.comments = located;
  element.quoteLines = 2;
  await flush();
  const list = element.querySelector(".mdmark-comment-list");
  const quote = itemOf({ element, id: "c-1" }).querySelector<HTMLElement>(
    ".mdmark-comment-quote",
  );
  const lineHeight = Number.parseFloat(
    quote ? getComputedStyle(quote).lineHeight : "",
  );
  const height = quote?.getBoundingClientRect().height ?? 0;
  const withLocation = ["c-1", "c-2", "c-3", "c-4"].map(
    (id) => locationOf({ element, id }) !== null,
  );
  element.comments = located.map(({ location: _location, ...rest }) => rest);
  element.quoteLines = undefined;
  await flush();
  // 検証
  expect(list?.classList.contains("has-quote-lines")).toBe(true);
  expect(height).toBeCloseTo(lineHeight * 2, 0);
  expect(quote?.textContent).toBe(located[0]?.quote);
  expect(withLocation).toEqual([true, true, false, true]);
  expect(
    ["c-1", "c-2", "c-3", "c-4"].every(
      (id) => locationOf({ element, id }) === null,
    ),
  ).toBe(true);
  expect(
    element
      .querySelector(".mdmark-comment-list")
      ?.classList.contains("has-quote-lines"),
  ).toBe(false);
});

// 場所と引用を切る行数の誤りの名前を返却する（異常系）
test("test_check_comment_list_when_location_invalid", async () => {
  // 準備
  const { checkCommentList } = await loadElement();
  const check: (
    spec: ReturnType<typeof listSpec> & { quoteLines: unknown },
  ) => { name: string } | undefined = checkCommentList;
  const numbered = comments();
  numbered[0] = unchecked<(typeof numbered)[0]>({
    ...defined(numbered[0]),
    location: 1,
  });
  // 実行
  const names = [
    check({ ...listSpec({ comments: numbered }), quoteLines: undefined }),
    check({ ...listSpec({}), quoteLines: 0 }),
    check({ ...listSpec({}), quoteLines: 1.5 }),
    check({ ...listSpec({}), quoteLines: "2" }),
  ].map((issue) => issue?.name);
  // 検証
  expect(names).toEqual([
    "comments[0].location",
    "quoteLines",
    "quoteLines",
    "quoteLines",
  ]);
});

// 無くなった行の次の行へフォーカスを戻し、要素の外のフォーカスは修正中でも移さない（正常系）
test("test_render_now_when_focused", async () => {
  // 準備
  const element = await drawnList();
  const button = ({ action, id }: { action: string; id: string }) =>
    defined(
      element.querySelector<HTMLButtonElement>(
        `button[data-item-action="${action}"][data-id="${id}"]`,
      ),
    );
  button({ action: "delete", id: "c-1" }).focus();
  // 実行
  element.comments = comments().slice(1);
  await flush();
  // 検証
  expect(document.activeElement).toBe(button({ action: "delete", id: "c-2" }));
  // 準備
  button({ action: "edit", id: "c-2" }).click();
  const outside = document.createElement("button");
  document.body.append(outside);
  elements.push(outside);
  outside.focus();
  // 実行
  Object.assign(element, { removed: ["c-3"] });
  await flush();
  // 検証
  expect(element.querySelector('button[data-restore="c-3"]')).not.toBeNull();
  expect(document.activeElement).toBe(outside);
  expect(element.querySelector('textarea[data-id="c-2"]')).not.toBeNull();
});
