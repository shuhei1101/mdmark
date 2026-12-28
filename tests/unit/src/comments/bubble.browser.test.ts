import { afterEach, expect, test, vi } from "vitest";
import type * as BubbleModule from "../../../../src/comments/bubble.ts";
import type { CommentGroup } from "../../../../src/comments/marks.interact.ts";
import type {
  MdmarkComment,
  MdmarkCommentStore,
} from "../../../../src/comments/spec.ts";
import { escapeHtml } from "../../../../src/shared/escape.logic.ts";
import { addStyles } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";

/** 吹き出しのコメントの修正と削除の操作を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadBubble = () =>
  loadSource(
    import.meta.glob<typeof BubbleModule>("../../../../src/comments/bubble.ts"),
  );

/** コメントの部品の HTML を読み込む */
const loadParts = () => import("../../../../src/comments/comment.part.ts");

const DOC_ID = "panel-setup";

/** 本文をエスケープして出す、本文を描く関数の代役 */
const plainBody = (body: string): string => escapeHtml(body);

const bubbles: HTMLElement[] = [];

/** 修正と削除を持つ読み込みと保存の関数 */
const createStore = () => {
  return {
    load: vi.fn(() => Promise.resolve([])),
    save: vi.fn(() => {
      return Promise.reject(new Error("使用しない"));
    }),
    update: vi.fn(() => Promise.resolve()),
    remove: vi.fn<NonNullable<MdmarkCommentStore["remove"]>>(() =>
      Promise.resolve(),
    ),
  };
};

/** 選んだ文字ごとにコメントをまとめる */
const groupsOf = (comments: MdmarkComment[]): CommentGroup[] => {
  const quotes = [...new Set(comments.map(({ quote }) => quote))];
  return quotes.map((quote) => ({
    key: quote,
    quote,
    comments: comments.filter((comment) => comment.quote === quote),
  }));
};

/** `一つ目`・`二つ目` の 2 件の吹き出しをページに配置して操作を付け、吹き出しと記録を返却する */
const setup = async ({
  store: storeOption,
  isActive,
  discards = true,
  bodies = ["一つ目", "二つ目"],
  quotes = [],
  drawBody = plainBody,
}: {
  store?: ReturnType<typeof createStore>;
  isActive?: () => boolean;
  /** 破棄の確認で OK を選ぶか */
  discards?: boolean;
  bodies?: string[];
  /** コメントごとの選んだ文字（省くと `手順`） */
  quotes?: string[];
  /** 本文を描く関数 */
  drawBody?: (body: string) => string;
} = {}) => {
  const { attachCommentActions } = await loadBubble();
  const { renderCommentBubble } = await loadParts();
  const comments = bodies.map((...[body, index]) => ({
    id: `c${String(index + 1)}`,
    quote: quotes[index] ?? "手順",
    prefix: "",
    suffix: "",
    body,
  }));
  const groups = groupsOf(comments);
  const template = document.createElement("template");
  template.innerHTML = renderCommentBubble({
    quote: groups[0]?.quote ?? "",
    groups: groups.map((group) => ({
      quote: group.quote,
      count: group.comments.length,
    })),
    bodies,
    drawBody,
    ids: bodies.map((...[, index]) => `c${String(index + 1)}`),
    canEdit: true,
    canRemove: true,
  });
  const bubble = template.content.firstElementChild as HTMLElement;
  document.body.append(bubble);
  bubbles.push(bubble);
  const store = storeOption ?? createStore();
  const onUpdated = vi.fn();
  let rest = comments;
  const onRemoved = vi.fn((id: string) => {
    rest = rest.filter((comment) => comment.id !== id);
    return groupsOf(rest);
  });
  const confirmDiscard = vi.fn(() => discards);
  const onEmpty = vi.fn();
  const onLayout = vi.fn();
  const actions = attachCommentActions({
    bubble,
    groups,
    drawBody,
    store,
    docId: DOC_ID,
    isActive: isActive ?? (() => true),
    onUpdated,
    onRemoved,
    confirmDiscard,
    onEmpty,
    onLayout,
  });
  return {
    bubble,
    store,
    onUpdated,
    onRemoved,
    confirmDiscard,
    onEmpty,
    onLayout,
    actions,
  };
};

/** 吹き出しの `li` を並んだ順に返却する */
const items = (bubble: HTMLElement): HTMLElement[] => {
  return [...bubble.querySelectorAll<HTMLElement>(".mdmark-comment-list > li")];
};

/** 要素の中のセレクタに合う要素を返却する（無ければ例外） */
const find = ({
  parent,
  selector,
}: {
  parent: Element | undefined;
  selector: string;
}): HTMLElement => {
  const element = parent?.querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`要素が無い: ${selector}`);
  }
  return element;
};

/** 本文の欄を返却する */
const field = (item: HTMLElement | undefined): HTMLTextAreaElement => {
  return find({ parent: item, selector: "textarea" }) as HTMLTextAreaElement;
};

/** 本文の欄に記載する */
const type = ({
  item,
  body,
}: {
  item: HTMLElement | undefined;
  body: string;
}): void => {
  const textarea = field(item);
  textarea.value = body;
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
};

/** `console.error` に出た引数を 1 つの文字にする */
const loggedText = (spy: { mock: { calls: unknown[][] } }): string => {
  return spy.mock.calls
    .flat()
    .map((value) => (value instanceof Error ? value.message : String(value)))
    .join(" ");
};

/** 合図で解決する Promise と、その解決の関数 */
const deferred = (): { promise: Promise<void>; resolve: () => void } => {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

afterEach(() => {
  for (const bubble of bubbles.splice(0)) {
    bubble.remove();
  }
  vi.restoreAllMocks();
});

// 編集して保存すると update を呼び、書き換えた本文を出して編集へフォーカスを戻す（正常系）
test("test_attach_comment_actions_when_edited", async () => {
  // 準備
  const { bubble, store, onUpdated } = await setup();
  // 実行・検証: 1 件目の「編集」を押す
  find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }).click();
  expect(document.activeElement).toBe(field(items(bubble)[0]));
  expect(field(items(bubble)[0]).value).toBe("一つ目");
  // 実行: 本文を書き換えて「保存」を押す
  type({ item: items(bubble)[0], body: "修正した本文" });
  find({ parent: items(bubble)[0], selector: 'button[type="submit"]' }).click();
  // 検証
  await vi.waitFor(() => {
    expect(onUpdated).toHaveBeenCalledTimes(1);
  });
  expect(store.update).toHaveBeenCalledWith({
    docId: DOC_ID,
    id: "c1",
    body: "修正した本文",
  });
  expect(onUpdated).toHaveBeenCalledWith({ id: "c1", body: "修正した本文" });
  const first = items(bubble)[0];
  expect(
    find({ parent: first, selector: ".mdmark-comment-body" }).textContent,
  ).toBe("修正した本文");
  expect(document.activeElement).toBe(
    find({ parent: first, selector: '[data-action="edit"]' }),
  );
});

// 本文を空にして保存すると通知を出して update を呼ばない（異常系）
test("test_attach_comment_actions_when_edit_empty", async () => {
  // 準備
  const { bubble, store } = await setup();
  find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }).click();
  // 実行
  type({ item: items(bubble)[0], body: "  " });
  find({ parent: items(bubble)[0], selector: 'button[type="submit"]' }).click();
  // 検証
  const first = items(bubble)[0];
  expect(find({ parent: first, selector: '[role="alert"]' }).textContent).toBe(
    "コメントを記載してから保存してください。",
  );
  expect(field(first).getAttribute("aria-invalid")).toBe("true");
  expect(store.update).not.toHaveBeenCalled();
});

// 修正できないと入力欄と本文を残して通知する（異常系）
test("test_attach_comment_actions_when_update_rejected", async () => {
  // 準備
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const store = createStore();
  store.update.mockRejectedValue(new Error("network"));
  const { bubble, onUpdated } = await setup({ store });
  find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }).click();
  type({ item: items(bubble)[0], body: "修正した本文" });
  // 実行
  find({ parent: items(bubble)[0], selector: 'button[type="submit"]' }).click();
  // 検証
  await vi.waitFor(() => {
    expect(
      items(bubble)[0]?.querySelector('[role="alert"]:not([hidden])')
        ?.textContent,
    ).toBe(
      "コメントを保存できませんでした。記載したコメントは残っています。もう一度「保存」を押してください。",
    );
  });
  expect(field(items(bubble)[0]).value).toBe("修正した本文");
  expect(loggedText(spy)).toContain("update");
  expect(loggedText(spy)).toContain(DOC_ID);
  expect(loggedText(spy)).toContain("c1");
  expect(onUpdated).not.toHaveBeenCalled();
});

// キャンセルと cancel() で書き換える前の本文に戻して編集へフォーカスを戻す（正常系）
test("test_attach_comment_actions_when_edit_cancelled", async () => {
  // 準備
  const { bubble, actions } = await setup();
  // 実行・検証: 何も開いていないときの cancel()
  expect(actions.cancel()).toBe(false);
  // 実行・検証: 「キャンセル」
  find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }).click();
  type({ item: items(bubble)[0], body: "書き込みかけ" });
  find({
    parent: items(bubble)[0],
    selector: '[data-action="cancel-edit"]',
  }).click();
  expect(
    find({ parent: items(bubble)[0], selector: ".mdmark-comment-body" })
      .textContent,
  ).toBe("一つ目");
  expect(document.activeElement).toBe(
    find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }),
  );
  // 実行・検証: cancel()
  find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }).click();
  type({ item: items(bubble)[0], body: "書き込みかけ" });
  expect(actions.cancel()).toBe(true);
  expect(
    find({ parent: items(bubble)[0], selector: ".mdmark-comment-body" })
      .textContent,
  ).toBe("一つ目");
  expect(document.activeElement).toBe(
    find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }),
  );
});

// 削除を確認してから remove を呼び、残ったコメントのボタンへフォーカスを移す（正常系）
test("test_attach_comment_actions_when_removed", async () => {
  // 準備
  const { bubble, store, onRemoved } = await setup();
  // 実行・検証: 1 件目の「削除」を押す
  find({
    parent: items(bubble)[0],
    selector: '[data-action="remove"]',
  }).click();
  const first = items(bubble)[0];
  expect(
    find({ parent: first, selector: ".mdmark-comment-confirm" }).textContent,
  ).toContain("このコメントを削除しますか? 削除すると元に戻せません。");
  expect(document.activeElement).toBe(
    find({ parent: first, selector: '[data-action="cancel-remove"]' }),
  );
  expect(store.remove).not.toHaveBeenCalled();
  // 実行: 確認の「削除」を押す
  find({ parent: first, selector: ".is-danger" }).click();
  // 検証
  await vi.waitFor(() => {
    expect(items(bubble)).toHaveLength(1);
  });
  expect(store.remove).toHaveBeenCalledWith({ docId: DOC_ID, id: "c1" });
  expect(onRemoved).toHaveBeenCalledWith("c1");
  expect(document.activeElement).toBe(
    find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }),
  );
});

// 確認のキャンセルと cancel() では remove を呼ばずに削除へフォーカスを戻す（正常系）
test("test_attach_comment_actions_when_remove_cancelled", async () => {
  // 準備
  const { bubble, store, actions } = await setup();
  // 実行・検証: 確認の「キャンセル」
  find({
    parent: items(bubble)[0],
    selector: '[data-action="remove"]',
  }).click();
  find({
    parent: items(bubble)[0],
    selector: '[data-action="cancel-remove"]',
  }).click();
  expect(bubble.querySelector(".mdmark-comment-confirm")).toBeNull();
  expect(document.activeElement).toBe(
    find({ parent: items(bubble)[0], selector: '[data-action="remove"]' }),
  );
  // 実行・検証: cancel()
  find({
    parent: items(bubble)[0],
    selector: '[data-action="remove"]',
  }).click();
  expect(actions.cancel()).toBe(true);
  expect(bubble.querySelector(".mdmark-comment-confirm")).toBeNull();
  expect(document.activeElement).toBe(
    find({ parent: items(bubble)[0], selector: '[data-action="remove"]' }),
  );
  expect(store.remove).not.toHaveBeenCalled();
});

// 削除できないと確認を開いたまま通知する（異常系）
test("test_attach_comment_actions_when_remove_rejected", async () => {
  // 準備
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const store = createStore();
  store.remove.mockRejectedValue(new Error("network"));
  const { bubble, onRemoved } = await setup({ store });
  find({
    parent: items(bubble)[0],
    selector: '[data-action="remove"]',
  }).click();
  // 実行
  find({ parent: items(bubble)[0], selector: ".is-danger" }).click();
  // 検証
  await vi.waitFor(() => {
    expect(items(bubble)[0]?.querySelector('[role="alert"]')?.textContent).toBe(
      "コメントを削除できませんでした。もう一度「削除」を押してください。",
    );
  });
  expect(items(bubble)).toHaveLength(2);
  expect(bubble.querySelector(".mdmark-comment-confirm")).not.toBeNull();
  expect(loggedText(spy)).toContain("remove");
  expect(loggedText(spy)).toContain(DOC_ID);
  expect(loggedText(spy)).toContain("c1");
  expect(onRemoved).not.toHaveBeenCalled();
});

// 待つ間に削除されたら結果を描かない（正常系）
test("test_attach_comment_actions_when_inactive", async () => {
  // 準備
  let active = true;
  const store = createStore();
  const pending = deferred();
  store.update.mockReturnValue(pending.promise);
  const { bubble, onUpdated } = await setup({
    store,
    isActive: () => active,
  });
  find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }).click();
  type({ item: items(bubble)[0], body: "修正した本文" });
  find({ parent: items(bubble)[0], selector: 'button[type="submit"]' }).click();
  // 実行
  active = false;
  pending.resolve();
  await pending.promise;
  await new Promise((resolve) => setTimeout(resolve, 0));
  // 検証
  expect(onUpdated).not.toHaveBeenCalled();
  const submit = find({
    parent: items(bubble)[0],
    selector: 'button[type="submit"]',
  });
  expect((submit as HTMLButtonElement).disabled).toBe(true);
  expect(submit.textContent).toBe("保存しています…");
});

/** そのコメントの `data-action` のボタンを押す */
const act = ({
  item,
  action,
}: {
  item: HTMLElement | undefined;
  action: string;
}): void => {
  find({ parent: item, selector: `[data-action="${action}"]` }).click();
};

/** 本文を表示しているコメントの文字 */
const bodyOf = (item: HTMLElement | undefined): string =>
  find({ parent: item, selector: ".mdmark-comment-body" }).textContent;

/** 読み込んだコメント */
const loaded = ({ id, body }: { id: string; body: string }) => ({
  id,
  quote: "手順",
  prefix: "",
  suffix: "",
  body,
});

// 書き換えた入力欄から離れる操作ごとに確認し、破棄しなければ残す（正常系）
test("test_attach_comment_actions_when_dirty_edit_left", async () => {
  // 準備
  const { bubble, actions, confirmDiscard } = await setup({ discards: false });
  act({ item: items(bubble)[0], action: "edit" });
  type({ item: items(bubble)[0], body: "書き込みかけ" });
  const leaves = [
    () => {
      act({ item: items(bubble)[0], action: "cancel-edit" });
    },
    () => {
      expect(actions.cancel()).toBe(true);
    },
    () => {
      act({ item: items(bubble)[1], action: "edit" });
    },
    () => {
      act({ item: items(bubble)[1], action: "remove" });
    },
  ];
  for (const [index, leave] of leaves.entries()) {
    // 実行
    leave();
    // 検証
    expect(confirmDiscard).toHaveBeenCalledTimes(index + 1);
    const textarea = field(items(bubble)[0]);
    expect(textarea.value).toBe("書き込みかけ");
    expect(document.activeElement).toBe(textarea);
    expect(bodyOf(items(bubble)[1])).toBe("二つ目");
    expect(bubble.querySelector(".mdmark-comment-confirm")).toBeNull();
  }
  expect(actions.state()).toBe("dirty");
});

// 書き換えていない入力欄と削除の確認では確認を出さない（正常系）
test("test_attach_comment_actions_when_clean_edit_left", async () => {
  // 準備
  const { bubble, actions, confirmDiscard } = await setup();
  for (const action of ["edit", "remove"]) {
    // 実行
    act({ item: items(bubble)[0], action });
    // 検証
    expect(actions.state()).toBe("clean");
    expect(actions.canLeave()).toBe(true);
    actions.cancel();
  }
  expect(confirmDiscard).not.toHaveBeenCalled();
});

// 再読み込みの結果を、書き換えた入力欄を残して反映する（正常系）
test("test_attach_comment_actions_when_synced", async () => {
  // 準備
  const { bubble, actions } = await setup();
  act({ item: items(bubble)[0], action: "edit" });
  type({ item: items(bubble)[0], body: "書き込みかけ" });
  // 実行
  actions.sync(
    groupsOf([
      loaded({ id: "c1", body: "読み込んだ一つ目" }),
      loaded({ id: "c2", body: "読み込んだ二つ目" }),
    ]),
  );
  // 検証
  expect(field(items(bubble)[0]).value).toBe("書き込みかけ");
  expect(document.activeElement).toBe(field(items(bubble)[0]));
  expect(bodyOf(items(bubble)[1])).toBe("読み込んだ二つ目");
  // 実行・検証: 破棄すると読み込んだ本文を出す
  act({ item: items(bubble)[0], action: "cancel-edit" });
  expect(bodyOf(items(bubble)[0])).toBe("読み込んだ一つ目");
});

// 削除を待つ間に、そのコメントが再読み込みで無くなる（正常系）
test("test_attach_comment_actions_when_synced_missing_while_removing", async () => {
  // 準備
  const store = createStore();
  const pending = deferred();
  store.remove.mockReturnValue(pending.promise);
  const { bubble, actions, onEmpty } = await setup({
    store,
    bodies: ["一つ目"],
  });
  act({ item: items(bubble)[0], action: "remove" });
  act({ item: items(bubble)[0], action: "confirm-remove" });
  // 実行
  actions.sync([]);
  // 検証
  expect(actions.state()).toBe("busy");
  expect(bubble.querySelector(".mdmark-comment-confirm")).not.toBeNull();
  expect(onEmpty).not.toHaveBeenCalled();
  // 実行・検証: 解決した後
  pending.resolve();
  await vi.waitFor(() => {
    expect(onEmpty).toHaveBeenCalledTimes(1);
  });
});

// 編集欄に記号を含む入力した文字を入れ、表示は指定した関数で描く（正常系）
test("test_attach_comment_actions_when_markdown_body", async () => {
  // 準備
  const source = "**a**\n- b";
  const drawBody = (body: string): string =>
    `<strong>${escapeHtml(body.replaceAll("*", ""))}</strong>`;
  const { bubble, store, onUpdated } = await setup({
    bodies: [source],
    drawBody,
  });
  const press = (action: string): void => {
    find({
      parent: items(bubble)[0],
      selector: `[data-action="${action}"]`,
    }).click();
  };
  const shown = (): string =>
    find({ parent: items(bubble)[0], selector: ".mdmark-comment-body" })
      .innerHTML;
  // 実行・検証: 1 回目の編集
  press("edit");
  expect(field(items(bubble)[0]).value).toBe(source);
  type({ item: items(bubble)[0], body: `${source} c` });
  find({ parent: items(bubble)[0], selector: 'button[type="submit"]' }).click();
  await vi.waitFor(() => {
    expect(onUpdated).toHaveBeenCalledTimes(1);
  });
  expect(store.update).toHaveBeenCalledWith({
    docId: DOC_ID,
    id: "c1",
    body: `${source} c`,
  });
  // 実行・検証: 2 回目の編集とキャンセル
  press("edit");
  expect(field(items(bubble)[0]).value).toBe(`${source} c`);
  press("cancel-edit");
  expect(shown()).toBe(drawBody(`${source} c`));
  // 実行・検証: 削除の確認
  press("remove");
  expect(shown()).toBe(drawBody(`${source} c`));
});

// 本文の中のリンクの押下では何も開かない（正常系）
test("test_attach_comment_actions_when_link_clicked", async () => {
  // 準備
  const { bubble } = await setup({
    bodies: ["本文"],
    drawBody: () => '<a href="https://example.com/">例</a>',
  });
  let prevented: boolean | undefined;
  document.body.addEventListener(
    "click",
    (event) => {
      prevented = event.defaultPrevented;
      event.preventDefault();
    },
    { once: true },
  );
  // 実行
  find({ parent: items(bubble)[0], selector: "a" }).click();
  // 検証
  expect(prevented).toBe(false);
  expect(bubble.querySelector("textarea")).toBeNull();
  expect(bubble.querySelector('[data-action="confirm-remove"]')).toBeNull();
});

/** 吹き出しのタイトルの文字 */
const titleOf = (bubble: HTMLElement): string =>
  find({
    parent: bubble,
    selector: ".mdmark-comment-head .mdmark-comment-quote",
  }).textContent;

/** 吹き出しのまとまりの、先頭の文字と隠しているか */
const headingsOf = (bubble: HTMLElement): Array<[string, boolean]> =>
  [
    ...bubble.querySelectorAll<HTMLElement>("section > .mdmark-comment-quote"),
  ].map((element) => [element.textContent, element.hidden === true]);

// 削除でまとまりが 1 つになったら、タイトルとまとまりを合わせる（正常系）
test("test_attach_comment_actions_when_group_removed", async () => {
  // 準備
  const { bubble, onLayout } = await setup({ quotes: ["甲", "乙"] });
  expect(titleOf(bubble)).toBe("コメント 2 件");
  // 実行
  act({ item: items(bubble)[0], action: "remove" });
  onLayout.mockClear();
  act({ item: items(bubble)[0], action: "confirm-remove" });
  // 検証
  await vi.waitFor(() => {
    expect(items(bubble)).toHaveLength(1);
  });
  expect(titleOf(bubble)).toBe("「乙」へのコメント");
  expect(headingsOf(bubble)).toEqual([["「乙」へのコメント", true]]);
  expect(document.activeElement).toBe(
    find({ parent: items(bubble)[0], selector: '[data-action="edit"]' }),
  );
  expect(onLayout).toHaveBeenCalled();
});

// まとまりが増えても、編集中の入力欄を動かさない（正常系）
test("test_attach_comment_actions_when_synced_groups", async () => {
  // 準備
  const { bubble, actions } = await setup({
    bodies: ["二つ目"],
    quotes: ["乙"],
  });
  act({ item: items(bubble)[0], action: "edit" });
  type({ item: items(bubble)[0], body: "書き込みかけ" });
  const editing = field(items(bubble)[0]);
  const blurred = vi.fn();
  editing.addEventListener("blur", blurred);
  // 実行
  actions.sync(
    groupsOf([
      { ...loaded({ id: "c8", body: "一つ目" }), quote: "甲" },
      { ...loaded({ id: "c1", body: "二つ目" }), quote: "乙" },
      { ...loaded({ id: "c9", body: "三つ目" }), quote: "丙" },
    ]),
  );
  // 検証
  expect(headingsOf(bubble)).toEqual([
    ["「甲」へのコメント", false],
    ["「乙」へのコメント", false],
    ["「丙」へのコメント", false],
  ]);
  expect(titleOf(bubble)).toBe("コメント 3 件");
  expect(field(items(bubble)[1])).toBe(editing);
  expect(document.activeElement).toBe(editing);
  expect(blurred).not.toHaveBeenCalled();
});

// 編集と削除の確認の操作を、並びの表示範囲に入れる（正常系）
test("test_attach_comment_actions_when_scrolled", async () => {
  // 準備
  addStyles();
  const { bubble } = await setup({
    bodies: ["一つ目", "長い本文\n".repeat(80)],
    drawBody: (body) => `<p style="white-space: pre">${body}</p>`,
  });
  const scroller = find({
    parent: bubble,
    selector: ".mdmark-comment-groups",
  });
  const scrollY = window.scrollY;
  /** 操作のボタンが並びの表示範囲に入っているか */
  const isShown = (selector: string): boolean => {
    const button = find({ parent: items(bubble)[1], selector });
    const { top, bottom } = scroller.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    return rect.top >= top - 1 && rect.bottom <= bottom + 1;
  };
  // 実行・検証
  act({ item: items(bubble)[1], action: "remove" });
  expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
  expect(isShown('[data-action="confirm-remove"]')).toBe(true);
  act({ item: items(bubble)[1], action: "cancel-remove" });
  scroller.scrollTop = 0;
  act({ item: items(bubble)[1], action: "edit" });
  expect(isShown('button[type="submit"]')).toBe(true);
  expect(window.scrollY).toBe(scrollY);
});
