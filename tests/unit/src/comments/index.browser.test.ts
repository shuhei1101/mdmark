import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type * as IndexModule from "../../../../src/comments/index.ts";
import type { MdmarkCommentStore } from "../../../../src/comments/spec.ts";
import { escapeHtml } from "../../../../src/shared/escape.logic.ts";
import type * as SyntaxPaintModule from "../../../../src/shared/syntax-paint.interact.ts";
import { addStyles } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { headBottomOf, nextFrames } from "../../helpers/long-table.ts";

/** コメントの部品のモジュールを読み込む（実装が無い間は各テストが個別に失敗する） */
const loadComments = () =>
  loadSource(
    import.meta.glob<typeof IndexModule>("../../../../src/comments/index.ts"),
  );

/** 色分けの前後の通知を読み込む */
const loadSyntaxPaint = () =>
  loadSource(
    import.meta.glob<typeof SyntaxPaintModule>(
      "../../../../src/shared/syntax-paint.interact.ts",
    ),
  );

const DOC_ID = "panel-setup";
const BODY = "手順の数を <b>3</b> にする";

/** 本文をエスケープして出す、本文を描く関数の代役 */
const drawBody = (body: string): string => escapeHtml(body);

const detachers: Array<() => void> = [];
const roots: HTMLElement[] = [];

/** コメントの構造のコメント */
type StoredComment = {
  id: string;
  quote: string;
  prefix: string;
  suffix: string;
  body: string;
};

/** `導入の手順` に付いたコメント */
const LOADED: StoredComment = {
  id: "c1",
  quote: "導入の手順",
  prefix: "",
  suffix: "を整える。",
  body: "既にあるコメント",
};

/** 箇所の見つからないコメント */
const ORPHAN: StoredComment = {
  id: "c2",
  quote: "無い文字",
  prefix: "",
  suffix: "",
  body: "迷子のコメント",
};

/** HTML を入れた範囲の要素をページに配置する */
const createRoot = (html = "<p>導入の手順を整える。</p>"): HTMLElement => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  roots.push(root);
  return root;
};

/** 読み込みと保存の関数。`save` は受けた下書きに `id` を追加して返却する */
const createStore = (comments: StoredComment[] = []) => {
  return {
    load: vi.fn(() => Promise.resolve(comments)),
    save: vi.fn(({ comment }: { comment: Omit<StoredComment, "id"> }) =>
      Promise.resolve({
        id: "c1",
        ...comment,
      }),
    ),
  };
};

/** 要素の中の最初の文字のセクションの、始まりと終わりの位置の間を選ぶ */
const select = ({
  element,
  start,
  end,
}: {
  element: Element;
  start: number;
  end: number;
}): void => {
  const textNode = element.firstChild;
  if (textNode === null) {
    throw new Error("選ぶ文字が無い");
  }
  const range = document.createRange();
  range.setStart(textNode, start);
  range.setEnd(textNode, end);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
};

/** 少し待つ（出ないことを確認する前に、受け取りが動き終わるのを待つ） */
const settle = (): Promise<void> => {
  return new Promise((resolve) => setTimeout(resolve, 50));
};

/** 隠れていないコメントのボタンを返却する（無ければ `undefined`） */
const visibleButton = (): HTMLElement | undefined => {
  const button = document.querySelector<HTMLElement>(".mdmark-comment-add");
  return button && !button.hidden ? button : undefined;
};

/** コメントのボタンが出るまで待ち、そのボタンを返却する */
const waitForButton = (): Promise<HTMLElement> =>
  vi.waitFor(() => {
    const button = visibleButton();
    if (button === undefined) {
      throw new Error("コメントのボタンが出ない");
    }
    return button;
  });

/** 文字を選んでボタンを押し、開いた入力欄を返却する */
const openForm = async (root: HTMLElement): Promise<HTMLElement> => {
  const paragraph = root.querySelector("p");
  if (!paragraph) {
    throw new Error("段落が無い");
  }
  select({ element: paragraph, start: 0, end: 5 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  visibleButton()?.click();
  const form = document.querySelector<HTMLElement>(".mdmark-comment-form");
  if (!form) {
    throw new Error("入力欄が開かない");
  }
  return form;
};

/** 入力欄の本文の欄に記載する */
const type = ({ form, body }: { form: HTMLElement; body: string }): void => {
  const field = form.querySelector("textarea");
  if (!field) {
    throw new Error("本文の欄が無い");
  }
  field.value = body;
  field.dispatchEvent(new Event("input", { bubbles: true }));
};

/** 入力欄の保存のボタンを押す */
const submit = (form: HTMLElement): void => {
  form.querySelector<HTMLButtonElement>(".is-primary")?.click();
};

/** `console.error` に出た引数を 1 つの文字にする */
const loggedText = (spy: { mock: { calls: unknown[][] } }): string => {
  return spy.mock.calls
    .flat()
    .map((value) => (value instanceof Error ? value.message : String(value)))
    .join(" ");
};

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  for (const root of roots.splice(0)) {
    root.remove();
  }
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
});

// 読み込んだコメントにマーカーを付け、見つからないものを一覧に出す（正常系）
test("test_attach_comments_when_loaded", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const store = createStore([LOADED, ORPHAN]);
  // 実行
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  // 検証
  expect(root.querySelector("mark.mdmark-comment-mark")?.textContent).toBe(
    "導入の手順",
  );
  const orphans = root.lastElementChild;
  expect(orphans?.classList.contains("mdmark-comment-orphans")).toBe(true);
  expect(orphans?.textContent).toContain("無い文字");
});

// matchIgnore を locateComments へ指定し、除外して比べた箇所にマーカーを付ける（正常系）
test("test_attach_comments_when_match_ignored", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot(
    "<p>手順を整える。</p><p>導入の 手順を「整える」。</p>",
  );
  const store = createStore([
    { id: "c1", quote: "手順", prefix: "導入の", suffix: "を整える", body: "" },
  ]);
  // 実行
  detachers.push(
    (
      await attachComments({
        drawBody,
        root,
        store,
        docId: DOC_ID,
        matchIgnore: "「」",
      })
    ).detach,
  );
  // 検証
  const [first, second] = root.querySelectorAll("p");
  expect(first?.querySelector("mark.mdmark-comment-mark")).toBeNull();
  expect(second?.querySelector("mark.mdmark-comment-mark")?.textContent).toBe(
    "手順",
  );
});

// 選んで記載して保存するとマーカーを付ける（正常系）
test("test_attach_comments_when_saved", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const store = createStore();
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  const form = await openForm(root);
  type({ form, body: BODY });
  // 実行
  submit(form);
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector("mark.mdmark-comment-mark")).not.toBeNull();
  });
  expect(store.save).toHaveBeenCalledTimes(1);
  expect(store.save).toHaveBeenCalledWith({
    docId: DOC_ID,
    comment: {
      quote: "導入の手順",
      prefix: "",
      suffix: "を整える。",
      body: BODY,
    },
  });
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  const mark = root.querySelector<HTMLElement>("mark.mdmark-comment-mark");
  expect(document.activeElement).toBe(mark);
  // 実行
  mark?.click();
  // 検証
  const bubble = document.querySelector(".mdmark-comment-bubble");
  expect(bubble?.querySelector(".mdmark-comment-body")?.textContent).toBe(BODY);
  expect(bubble?.querySelector("b")).toBeNull();
});

// 空のまま保存すると通知を出して save を呼ばない（異常系）
test("test_attach_comments_when_empty_body", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const store = createStore();
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  const form = await openForm(root);
  // 実行
  submit(form);
  // 検証
  await vi.waitFor(() => {
    expect(form.querySelector('[role="alert"]')?.textContent).toContain(
      "コメントを記載してから保存してください。",
    );
  });
  expect(store.save).not.toHaveBeenCalled();
});

// 保存できないと本文を残して通知する（異常系）
test("test_attach_comments_when_save_rejected", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createRoot();
  const store = createStore();
  store.save.mockRejectedValue(new Error("network"));
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  const form = await openForm(root);
  type({ form, body: BODY });
  // 実行
  submit(form);
  // 検証
  await vi.waitFor(() => {
    expect(form.querySelector('[role="alert"]')?.textContent).toContain(
      "コメントを保存できませんでした",
    );
  });
  expect(document.querySelector(".mdmark-comment-form")).toBe(form);
  expect(form.querySelector("textarea")?.value).toBe(BODY);
  expect(root.querySelector("mark.mdmark-comment-mark")).toBeNull();
  expect(loggedText(spy)).toContain("save");
  expect(loggedText(spy)).toContain(DOC_ID);
});

// 読み込めないとマーカーを付けずに新しいコメントは付けられる（異常系）
test("test_attach_comments_when_load_rejected", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createRoot();
  const store = createStore();
  store.load.mockRejectedValue(new Error("network"));
  // 実行
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  // 検証
  expect(root.querySelector("mark.mdmark-comment-mark")).toBeNull();
  expect(loggedText(spy)).toContain("load");
  const paragraph = root.querySelector("p");
  if (paragraph) {
    select({ element: paragraph, start: 0, end: 5 });
  }
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
});

// 本文があるときの Esc で確認し、捨てないと残す（正常系）
test("test_attach_comments_when_discarding", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const root = createRoot();
  detachers.push(
    (
      await attachComments({
        root,
        store: createStore(),
        docId: DOC_ID,
        drawBody,
      })
    ).detach,
  );
  const form = await openForm(root);
  type({ form, body: BODY });
  // 実行
  form
    .querySelector("textarea")
    ?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  // 検証
  expect(confirm).toHaveBeenCalledWith("記載したコメントを捨てて閉じますか？");
  expect(document.querySelector(".mdmark-comment-form")).toBe(form);
});

// コードの中の選びにはボタンを出さない（正常系）
test("test_attach_comments_when_excluded", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot(
    '<p>導入の手順を整える。</p><div class="mdmark-code"><div class="mdmark-code-bar">コードの帯</div><pre><code>コードの文字</code></pre></div>',
  );
  detachers.push(
    (
      await attachComments({
        root,
        store: createStore(),
        docId: DOC_ID,
        drawBody,
      })
    ).detach,
  );
  const bar = root.querySelector(".mdmark-code-bar");
  // 実行
  if (bar) {
    select({ element: bar, start: 0, end: 3 });
  }
  await settle();
  // 検証
  expect(visibleButton()).toBeUndefined();
});

// 削除すると文字を元の並びに戻す（正常系）
test("test_attach_comments_when_detached", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const before = root.innerHTML;
  const { detach } = await attachComments({
    drawBody,
    root,
    store: createStore([LOADED, ORPHAN]),
    docId: DOC_ID,
  });
  expect(root.querySelector("mark.mdmark-comment-mark")).not.toBeNull();
  // 実行
  detach();
  // 検証
  expect(root.innerHTML).toBe(before);
  expect(document.querySelector(".mdmark-comment-add")).toBeNull();
  expect(document.querySelector(".mdmark-comment-orphans")).toBeNull();
  expect(document.getElementById("mdmark-comment-hint")).toBeNull();
});

// 下に収まらなければ上に配置する（正常系）
test("test_place_popover_when_no_room_below", async () => {
  // 準備
  const { placePopover } = await loadComments();
  const element = document.createElement("div");
  element.style.cssText = "position: fixed; width: 200px; height: 100px;";
  document.body.append(element);
  roots.push(element);
  const rect = new DOMRect(100, window.innerHeight - 20, 50, 16);
  // 実行
  placePopover({ element, rect });
  // 検証
  expect(element.getBoundingClientRect().top).toBeLessThan(rect.top);
});

/** `手順の数` に付いたコメント */
const SECOND: StoredComment = {
  id: "c2",
  quote: "手順の数",
  prefix: "",
  suffix: "を確認する。",
  body: "二つ目のコメント",
};

/** 2 つの段落の HTML（`導入の手順` と `手順の数` を別の段落に持つ） */
const TWO_PARAGRAPHS = "<p>導入の手順を整える。</p><p>手順の数を確認する。</p>";

/** 次の描画のタイミングまで待つ */
const nextFrame = (): Promise<void> =>
  new Promise((resolve) =>
    requestAnimationFrame(() => {
      resolve();
    }),
  );

/** 範囲の中のマーカーの文字を、並んだ順に返却する */
const markTexts = (root: HTMLElement): string[] => {
  return [...root.querySelectorAll("mark.mdmark-comment-mark")].map(
    (mark) => mark.textContent,
  );
};

/** 範囲の中の最初のマーカーを押して開いた吹き出しを返却する */
const openBubble = (root: HTMLElement): HTMLElement => {
  root.querySelector<HTMLElement>("mark.mdmark-comment-mark")?.click();
  const bubble = document.querySelector<HTMLElement>(".mdmark-comment-bubble");
  if (!bubble) {
    throw new Error("吹き出しが開かない");
  }
  return bubble;
};

/** 合図で解決する Promise と、その解決の関数 */
const deferred = <T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} => {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

// update・remove を持たないと編集と削除を出さず、持つ関数のボタンだけを出す（正常系）
test("test_attach_comments_when_store_without_edit", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const plainRoot = createRoot();
  const removableRoot = createRoot();
  const plain = await attachComments({
    drawBody,
    root: plainRoot,
    store: createStore([LOADED]),
    docId: DOC_ID,
  });
  detachers.push(plain.detach);
  // 実行・検証: load・save だけ
  const plainBubble = openBubble(plainRoot);
  expect(plainBubble.querySelector(".mdmark-comment-icon-button")).toBeNull();
  plain.detach();
  // 実行・検証: remove も持つ
  const removable = await attachComments({
    drawBody,
    root: removableRoot,
    store: { ...createStore([LOADED]), remove: vi.fn(async () => {}) },
    docId: DOC_ID,
  });
  detachers.push(removable.detach);
  const buttons = openBubble(removableRoot).querySelectorAll<HTMLElement>(
    ".mdmark-comment-icon-button",
  );
  expect(buttons).toHaveLength(1);
  expect(buttons[0]?.getAttribute("aria-label")).toBe("削除");
});

// マーカーの最後のコメントを削除するとマーカーを削除して吹き出しを閉じ、ブロックへフォーカスを移す（正常系）
test("test_attach_comments_when_removed_last", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const remove = vi.fn<NonNullable<MdmarkCommentStore["remove"]>>(() =>
    Promise.resolve(),
  );
  const store = { ...createStore([LOADED]), remove };
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  const bubble = openBubble(root);
  // 実行
  bubble.querySelector<HTMLElement>('[data-action="remove"]')?.click();
  bubble.querySelector<HTMLElement>(".is-danger")?.click();
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector("mark.mdmark-comment-mark")).toBeNull();
  });
  expect(remove).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledWith({ docId: DOC_ID, id: "c1" });
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
  const paragraph = root.querySelector("p");
  expect(paragraph?.getAttribute("tabindex")).toBe("-1");
  expect(document.activeElement).toBe(paragraph);
});

// 再読み込みするとマーカーをもう一度付け、開いている吹き出しを閉じる（正常系）
test("test_attach_comments_when_reloaded", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot(TWO_PARAGRAPHS);
  const store = createStore([LOADED]);
  store.load.mockResolvedValueOnce([LOADED]).mockResolvedValueOnce([SECOND]);
  const controller = await attachComments({
    root,
    store,
    docId: DOC_ID,
    drawBody,
  });
  detachers.push(controller.detach);
  openBubble(root);
  // 実行
  await controller.reload();
  // 検証
  expect(markTexts(root)).toEqual(["手順の数"]);
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
});

// 余白のマーカーを配置したとき、再読み込みするともう一度付けたマーカーの数に余白のマーカーをもう一度配置する（正常系）
test("test_attach_comments_when_reloaded_with_margin", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot(TWO_PARAGRAPHS);
  root.className = "mdmark-content";
  const store = createStore();
  store.load
    .mockResolvedValueOnce([LOADED])
    .mockResolvedValueOnce([LOADED, SECOND]);
  const controller = await attachComments({
    drawBody,
    root,
    store,
    docId: DOC_ID,
    margin: true,
  });
  detachers.push(controller.detach);
  await nextFrame();
  await nextFrame();
  const before = document.querySelectorAll(
    ".mdmark-comment-margin .mdmark-comment-marker",
  ).length;
  // 実行
  await controller.reload();
  await nextFrame();
  await nextFrame();
  // 検証
  expect(before).toBe(1);
  expect(
    document.querySelectorAll(".mdmark-comment-margin .mdmark-comment-marker"),
  ).toHaveLength(2);
});

// 再読み込みしても記載している入力欄は残す（正常系）
test("test_attach_comments_when_reloaded_with_form", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const controller = await attachComments({
    drawBody,
    root,
    store: createStore(),
    docId: DOC_ID,
  });
  detachers.push(controller.detach);
  const form = await openForm(root);
  type({ form, body: BODY });
  // 実行
  await controller.reload();
  // 検証
  expect(document.querySelector(".mdmark-comment-form")).toBe(form);
  expect(form.querySelector("textarea")?.value).toBe(BODY);
});

// 再読み込みできないとマーカーを残して元のエラーで reject する（異常系）
test("test_attach_comments_when_reload_rejected", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createRoot();
  const store = createStore([LOADED]);
  const error = new Error("network");
  const controller = await attachComments({
    root,
    store,
    docId: DOC_ID,
    drawBody,
  });
  detachers.push(controller.detach);
  store.load.mockRejectedValueOnce(error);
  // 実行・検証
  await expect(controller.reload()).rejects.toBe(error);
  expect(markTexts(root)).toEqual(["導入の手順"]);
  expect(loggedText(spy)).toContain("load");
  expect(loggedText(spy)).toContain(DOC_ID);
});

// 次の reload か detach の後に届いた再読み込みの結果を描かない（正常系）
test("test_attach_comments_when_reload_superseded", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot(TWO_PARAGRAPHS);
  const store = createStore();
  const controller = await attachComments({
    root,
    store,
    docId: DOC_ID,
    drawBody,
  });
  detachers.push(controller.detach);
  const second = deferred<StoredComment[]>();
  const third = deferred<StoredComment[]>();
  store.load
    .mockReturnValueOnce(second.promise)
    .mockReturnValueOnce(third.promise);
  // 実行: 2 回目を待たせたまま 3 回目を呼び、3 回目を先に返却してから 2 回目を返却する
  const secondReload = controller.reload();
  const thirdReload = controller.reload();
  third.resolve([LOADED]);
  await thirdReload;
  second.resolve([SECOND]);
  await secondReload;
  // 検証
  expect(markTexts(root)).toEqual(["導入の手順"]);
  // 準備: 別の範囲で、再読み込みを待たせたまま削除する
  const otherRoot = createRoot();
  const otherStore = createStore();
  const other = await attachComments({
    drawBody,
    root: otherRoot,
    store: otherStore,
    docId: DOC_ID,
  });
  const pending = deferred<StoredComment[]>();
  otherStore.load.mockReturnValueOnce(pending.promise);
  // 実行
  const reload = other.reload();
  other.detach();
  pending.resolve([LOADED]);
  // 検証
  await expect(reload).resolves.toBeUndefined();
  expect(otherRoot.querySelector("mark.mdmark-comment-mark")).toBeNull();
});

// マーカーへ移ってフォーカスと data-focused を付け、次の focus で前の強調を解除する（正常系）
test("test_attach_comments_when_focused", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot(TWO_PARAGRAPHS);
  const reveal = vi.fn();
  const scrollIntoView = vi
    .spyOn(Element.prototype, "scrollIntoView")
    .mockImplementation(() => {});
  const controller = await attachComments({
    drawBody,
    root,
    store: createStore([LOADED, SECOND]),
    docId: DOC_ID,
    reveal,
  });
  detachers.push(controller.detach);
  const [first, next] = root.querySelectorAll<HTMLElement>(
    "mark.mdmark-comment-mark",
  );
  // 実行・検証: c1 へ移る
  controller.focus("c1");
  expect(document.activeElement).toBe(first);
  expect(first?.hasAttribute("data-focused")).toBe(true);
  expect(reveal).toHaveBeenCalledWith(first);
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(first);
  // 実行・検証: c2 へ移ると前の強調を解除する
  controller.focus("c2");
  expect(first?.hasAttribute("data-focused")).toBe(false);
  expect(next?.hasAttribute("data-focused")).toBe(true);
  // 実行・検証: 無い id では何もしない
  controller.focus("無い");
  expect(next?.hasAttribute("data-focused")).toBe(true);
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
});

/** 2 列の表の HTML（見出しの行と本文の行） */
const TABLE_HTML =
  "<table><thead><tr><th>名前</th><th>説明</th></tr></thead><tbody><tr><td>導入の手順</td><td>手順を整える</td></tr></tbody></table>";

/** 表の全ての行の子の要素名を並べる */
const rowChildren = (table: HTMLTableElement): string[][] => {
  return [...table.rows].map((row) =>
    [...row.children].map((child) => child.tagName),
  );
};

// 表のセルの文字を選ぶと、ボタンを表の直後に配置し、行の子に入れない（正常系）
test("test_attach_comments_when_table_cell_selected", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot(TABLE_HTML);
  detachers.push(
    (
      await attachComments({
        root,
        store: createStore(),
        docId: DOC_ID,
        drawBody,
      })
    ).detach,
  );
  const table = root.querySelector("table");
  const header = root.querySelector("th");
  const cell = root.querySelector("td");
  if (!table || !header || !cell) {
    throw new Error("表が無い");
  }
  for (const target of [cell, header]) {
    // 実行・検証
    await expectButtonAfterTable({ table, target });
  }
});

/** セルの文字を選び、ボタンが表の直後にあり、行の子がセルだけで、選んだ文字の下に出ることを確認してから選びを解く */
const expectButtonAfterTable = async ({
  table,
  target,
}: {
  table: HTMLTableElement;
  target: HTMLTableCellElement;
}): Promise<void> => {
  select({ element: target, start: 0, end: 2 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  const button = visibleButton();
  expect(button?.parentElement?.tagName).not.toBe("TR");
  expect(table.nextElementSibling).toBe(button);
  expect(rowChildren(table)).toEqual([
    ["TH", "TH"],
    ["TD", "TD"],
  ]);
  const selected = window.getSelection()?.getRangeAt(0).getBoundingClientRect();
  expect(Number.parseFloat(button?.style.top ?? "")).toBeGreaterThanOrEqual(
    selected?.bottom ?? Number.NaN,
  );
  window.getSelection()?.removeAllRanges();
  document.dispatchEvent(new Event("selectionchange"));
  await vi.waitFor(() => {
    expect(visibleButton()).toBeUndefined();
  });
};

// root が表の中の要素でも、ボタンを表の直後に配置し、detach で削除する（正常系）
test("test_attach_comments_when_root_in_table", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const holder = createRoot(TABLE_HTML);
  const table = holder.querySelector("table");
  const root = holder.querySelector("tbody");
  const cell = holder.querySelector("td");
  if (!table || !root || !cell) {
    throw new Error("表が無い");
  }
  const { detach } = await attachComments({
    drawBody,
    root,
    store: createStore(),
    docId: DOC_ID,
  });
  // 実行
  select({ element: cell, start: 0, end: 2 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  // 検証
  expect(table.nextElementSibling).toBe(visibleButton());
  expect(rowChildren(table)).toEqual([
    ["TH", "TH"],
    ["TD", "TD"],
  ]);
  // 実行
  detach();
  // 検証
  expect(document.querySelector(".mdmark-comment-add")).toBeNull();
});

// onQuote を指定すると、ボタンで入力欄を開かずに選んだ箇所で onQuote を 1 回呼ぶ（正常系）
test("test_attach_comments_when_quote_handler", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const store = createStore();
  const onQuote = vi.fn();
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody, onQuote }))
      .detach,
  );
  const paragraph = root.querySelector("p");
  if (!paragraph) {
    throw new Error("段落が無い");
  }
  select({ element: paragraph, start: 0, end: 5 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  const button = document.querySelector<HTMLElement>(".mdmark-comment-add");
  // 実行
  button?.click();
  button?.click();
  await settle();
  // 検証
  expect(onQuote).toHaveBeenCalledTimes(1);
  expect(onQuote).toHaveBeenCalledWith({
    quote: "導入の手順",
    prefix: "",
    suffix: "を整える。",
  });
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  expect(button?.hidden).toBe(true);
  expect(store.save).not.toHaveBeenCalled();
});

// onQuote を呼んだ後に選択を解除して同じ範囲を選び直すと、ボタンをまた出す（正常系）
test("test_attach_comments_when_quote_reselected", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const store = createStore();
  const onQuote = vi.fn();
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody, onQuote }))
      .detach,
  );
  const paragraph = root.querySelector("p");
  if (!paragraph) {
    throw new Error("段落が無い");
  }
  select({ element: paragraph, start: 0, end: 5 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  visibleButton()?.click();
  window.getSelection()?.removeAllRanges();
  document.dispatchEvent(new Event("selectionchange"));
  await settle();
  // 実行
  select({ element: paragraph, start: 0, end: 5 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  visibleButton()?.click();
  await settle();
  // 検証
  expect(onQuote).toHaveBeenCalledTimes(2);
});

/** 選んだ箇所のボタンの指定を、指定の件数だけ並べる */
const selectionActions = (count: number) =>
  Array.from({ length: count }, (...[, i]) => ({
    id: `a${String(i)}`,
    label: `ボタン ${String(i)}`,
    icon: "x",
    svg: '<svg aria-hidden="true" width="16" height="16"></svg>',
  }));

/** 隠れていない選んだ箇所のボタンの並びを返却する（無ければ `undefined`） */
const visibleActions = (): HTMLElement | undefined => {
  const actions = document.querySelector<HTMLElement>(
    ".mdmark-selection-actions",
  );
  return actions && !actions.hidden ? actions : undefined;
};

/** 選んだ箇所のボタンを付けて段落の文字を選び、コメントのボタンと並びの位置を返却する */
const showSelectionActions = async ({
  width,
  html,
  count,
  onSelectionAction,
  range,
}: {
  width: number;
  count: number;
  html?: string;
  range: (text: string) => [number, number];
  onSelectionAction?: (detail: {
    id: string;
    quote: string;
    prefix: string;
    suffix: string;
  }) => void;
}) => {
  await page.viewport(width, 800);
  addStyles();
  const { attachComments } = await loadComments();
  const root = createRoot(html);
  const store = createStore();
  detachers.push(
    (
      await attachComments({
        drawBody,
        root,
        store,
        docId: DOC_ID,
        selectionActions: selectionActions(count),
        onSelectionAction,
      })
    ).detach,
  );
  const paragraph = root.querySelector("p");
  if (!paragraph) {
    throw new Error("段落が無い");
  }
  const [start, end] = range(paragraph.textContent);
  select({ element: paragraph, start, end });
  await vi.waitFor(() => {
    expect(visibleActions()).toBeDefined();
  });
  const button = visibleButton();
  const actions = visibleActions();
  if (!button || !actions) {
    throw new Error("ボタンが出ない");
  }
  return { root, store, button, actions };
};

// ボタンの右に 4px 空けて選んだ箇所のボタンを並べる（正常系）
test("test_attach_comments_when_selection_actions", async () => {
  // 準備・実行
  const { button, actions } = await showSelectionActions({
    width: 1280,
    count: 2,
    range: () => [0, 5],
  });
  // 検証
  expect(button.nextElementSibling).toBe(actions);
  expect(actions.hasAttribute("data-wrapped")).toBe(false);
  const buttonRect = button.getBoundingClientRect();
  const actionsRect = actions.getBoundingClientRect();
  expect(actionsRect.left).toBeCloseTo(buttonRect.right + 4, 0);
  expect(actionsRect.top).toBeCloseTo(buttonRect.top, 0);
  // 実行
  window.getSelection()?.removeAllRanges();
  document.dispatchEvent(new Event("selectionchange"));
  // 検証
  await vi.waitFor(() => {
    expect(button.hidden).toBe(true);
    expect(actions.hidden).toBe(true);
  });
});

// 右端を超えるときはボタンと並びをまとめて左へずらす（正常系）
test("test_attach_comments_when_selection_actions_shifted", async () => {
  // 準備・実行
  const { button, actions } = await showSelectionActions({
    width: 1280,
    count: 2,
    html: '<p style="text-align: right">導入の手順を整える。</p>',
    range: (text) => [text.length - 5, text.length],
  });
  // 検証
  const buttonRect = button.getBoundingClientRect();
  const actionsRect = actions.getBoundingClientRect();
  expect(actionsRect.right).toBeLessThanOrEqual(window.innerWidth - 8);
  expect(actionsRect.left - buttonRect.right).toBeCloseTo(4, 0);
});

// 1 行に収まらないときはボタンの下に折り返して並べる（正常系）
test("test_attach_comments_when_selection_actions_wrapped", async () => {
  // 準備・実行
  const { button, actions } = await showSelectionActions({
    width: 390,
    count: 18,
    range: () => [0, 5],
  });
  // 検証
  expect(actions.hasAttribute("data-wrapped")).toBe(true);
  const buttonRect = button.getBoundingClientRect();
  const actionsRect = actions.getBoundingClientRect();
  expect(actionsRect.top).toBeCloseTo(buttonRect.bottom + 4, 0);
  expect(actionsRect.left).toBeCloseTo(8, 0);
  expect(actionsRect.right).toBeLessThanOrEqual(window.innerWidth - 8);
});

// 選んだ箇所のボタンを押すと入力欄を開かずに 1 回だけ呼ぶ（正常系）
test("test_attach_comments_when_selection_action_pressed", async () => {
  // 準備
  const onSelectionAction = vi.fn();
  const { store, button, actions } = await showSelectionActions({
    width: 1280,
    count: 2,
    range: () => [0, 5],
    onSelectionAction,
  });
  const action = actions.querySelector<HTMLElement>('[data-action-id="a1"]');
  // 実行
  action?.click();
  action?.click();
  await settle();
  // 検証
  expect(onSelectionAction).toHaveBeenCalledTimes(1);
  expect(onSelectionAction).toHaveBeenCalledWith({
    id: "a1",
    quote: "導入の手順",
    prefix: "",
    suffix: "を整える。",
  });
  expect(button.hidden).toBe(true);
  expect(actions.hidden).toBe(true);
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  expect(store.save).not.toHaveBeenCalled();
  expect(window.getSelection()?.toString()).toBe("導入の手順");
});

// 付け終える前に選んだ文字にも、付け終えた直後にボタンと選んだ箇所のボタンを出す（正常系）
test("test_attach_comments_when_selected_before_attach", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const paragraph = root.querySelector("p");
  if (!paragraph) {
    throw new Error("段落が無い");
  }
  select({ element: paragraph, start: 0, end: 5 });
  // 選んだときの selectionchange を、付ける前に済ませる
  await settle();
  // 実行
  const { detach } = await attachComments({
    drawBody,
    root,
    store: createStore(),
    docId: DOC_ID,
    selectionActions: selectionActions(1),
  });
  detachers.push(detach);
  // 検証
  expect(visibleButton()).toBeDefined();
  expect(visibleActions()).toBeDefined();
});

/** 外側のボタンをページに配置する */
const createOutside = (): HTMLButtonElement => {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "外側";
  document.body.append(button);
  roots.push(button);
  return button;
};

/** ポインターで押す（`pointerdown` と `click` を送信する） */
const press = (element: HTMLElement | null | undefined): void => {
  if (!element) throw new Error("押す要素が無い");
  element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  element.click();
};

/** フォーカスのある要素でキーを押す */
const pressKey = ({
  key,
  element = document.activeElement,
}: {
  key: string;
  element?: Element | null;
}): void => {
  element?.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
};

/** `LOADED` と同じ箇所の 2 件目のコメント */
const SAME_PLACE: StoredComment = { ...LOADED, id: "c3", body: "二つ目" };

/** 最初の吹き出しを開き、1 件目の本文を書き換えて、吹き出しと本文の欄を返却する */
const editFirst = (
  root: HTMLElement,
): { bubble: HTMLElement; field: () => HTMLTextAreaElement | null } => {
  const bubble = openBubble(root);
  bubble.querySelector<HTMLElement>('[data-action="edit"]')?.click();
  const field = () => bubble.querySelector("textarea");
  type({ form: bubble, body: "書き込みかけ" });
  return { bubble, field };
};

// 入力欄を外側の押下で閉じ、記載した本文があれば確認する（正常系）
test("test_attach_comments_when_form_pressed_outside", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const confirm = vi
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  const root = createRoot();
  const outside = createOutside();
  detachers.push(
    (
      await attachComments({
        root,
        store: createStore(),
        docId: DOC_ID,
        drawBody,
      })
    ).detach,
  );
  // 実行・検証: 未入力
  await openForm(root);
  press(outside);
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  expect(confirm).not.toHaveBeenCalled();
  expect(document.activeElement?.classList.contains("mdmark-comment-add")).toBe(
    false,
  );
  // 実行・検証: 記載した本文を破棄しない
  window.getSelection()?.removeAllRanges();
  await settle();
  const form = await openForm(root);
  type({ form, body: BODY });
  press(outside);
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(document.querySelector(".mdmark-comment-form")).toBe(form);
  expect(form.querySelector("textarea")?.value).toBe(BODY);
  expect(document.activeElement).toBe(form.querySelector("textarea"));
  // 実行・検証: 破棄する
  press(outside);
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
});

// 保存を待つ間は、どの操作でも入力欄を閉じない（正常系）
test("test_attach_comments_when_saving", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const root = createRoot();
  const outside = createOutside();
  const pending = deferred<StoredComment>();
  const store = createStore();
  store.save.mockReturnValue(pending.promise);
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  const form = await openForm(root);
  type({ form, body: BODY });
  submit(form);
  // 実行
  form.querySelector<HTMLElement>('[data-action="cancel"]')?.click();
  pressKey({ key: "Escape", element: form.querySelector("textarea") });
  press(outside);
  // 検証
  expect(document.querySelector(".mdmark-comment-form")).toBe(form);
  expect(confirm).not.toHaveBeenCalled();
  pending.resolve({ ...LOADED, body: BODY });
  await vi.waitFor(() => {
    expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  });
});

// 書き換えた編集欄を、ほかのマーカーと閉じるボタンで離れるときに確認する（正常系）
test("test_attach_comments_when_edit_left_by_marker", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const root = createRoot(TWO_PARAGRAPHS);
  const store = {
    ...createStore([LOADED, SECOND]),
    update: vi.fn(() => Promise.resolve()),
  };
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  const { bubble, field } = editFirst(root);
  const other = root.querySelectorAll<HTMLElement>(
    "mark.mdmark-comment-mark",
  )[1];
  const leaves = [
    () => {
      pressKey({ key: "Enter", element: other ?? null });
    },
    () => {
      press(bubble.querySelector<HTMLElement>(".mdmark-comment-close"));
    },
  ];
  for (const [index, leave] of leaves.entries()) {
    // 実行
    leave();
    // 検証
    expect(confirm).toHaveBeenCalledTimes(index + 1);
    expect(document.querySelector(".mdmark-comment-bubble")).toBe(bubble);
    expect(field()?.value).toBe("書き込みかけ");
  }
});

// 再読み込みしても、書き換えた編集欄を確認なしに残す（正常系）
test("test_attach_comments_when_reloaded_with_edit", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const root = createRoot();
  const store = {
    ...createStore([LOADED, SAME_PLACE]),
    update: vi.fn(() => Promise.resolve()),
  };
  const controller = await attachComments({
    root,
    store,
    docId: DOC_ID,
    drawBody,
  });
  detachers.push(controller.detach);
  const { bubble, field } = editFirst(root);
  store.load.mockResolvedValueOnce([
    LOADED,
    { ...SAME_PLACE, body: "読み込んだ二つ目" },
  ]);
  // 実行
  await controller.reload();
  // 検証
  expect(confirm).not.toHaveBeenCalled();
  expect(document.querySelector(".mdmark-comment-bubble")).toBe(bubble);
  expect(field()?.value).toBe("書き込みかけ");
  expect(document.activeElement).toBe(field());
  expect(bubble.textContent).toContain("読み込んだ二つ目");
  const mark = root.querySelector("mark.mdmark-comment-mark");
  expect(mark?.getAttribute("aria-expanded")).toBe("true");
  // 実行・検証: 編集欄、吹き出しの順に閉じる
  pressKey({ key: "Escape" });
  pressKey({ key: "Escape" });
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
  expect(mark?.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(mark);
});

// 編集中のコメントが再読み込みの結果に無い（異常系）
test("test_attach_comments_when_reloaded_without_edited", async () => {
  // 準備
  const { attachComments } = await loadComments();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const root = createRoot();
  const update = vi.fn(() => Promise.resolve());
  const store = { ...createStore([LOADED]), update };
  const controller = await attachComments({
    root,
    store,
    docId: DOC_ID,
    drawBody,
  });
  detachers.push(controller.detach);
  const { bubble, field } = editFirst(root);
  store.load.mockResolvedValueOnce([]);
  await controller.reload();
  // 実行・検証: 保存を押す
  submit(bubble);
  await vi.waitFor(() => {
    expect(
      bubble.querySelector('[role="alert"]:not([hidden])')?.textContent,
    ).toContain("コメントを保存できませんでした。");
  });
  expect(update).not.toHaveBeenCalled();
  expect(field()?.value).toBe("書き込みかけ");
  // 実行・検証: キャンセルを押す
  bubble.querySelector<HTMLElement>('[data-action="cancel-edit"]')?.click();
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
  const paragraph = root.querySelector("p");
  expect(paragraph?.getAttribute("tabindex")).toBe("-1");
  expect(document.activeElement).toBe(paragraph);
});

// 修正を待つ間に再読み込みする（正常系）
test("test_attach_comments_when_reloaded_while_updating", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const pending = deferred<undefined>();
  const store = {
    ...createStore([LOADED]),
    update: vi.fn(() => pending.promise),
  };
  const controller = await attachComments({
    root,
    store,
    docId: DOC_ID,
    drawBody,
  });
  detachers.push(controller.detach);
  const { bubble } = editFirst(root);
  submit(bubble);
  // 実行
  await controller.reload();
  // 検証
  expect(document.querySelector(".mdmark-comment-bubble")).toBe(bubble);
  // 実行・検証: 解決した後と、開き直した後
  pending.resolve(undefined);
  await vi.waitFor(() => {
    expect(bubble.querySelector(".mdmark-comment-body")?.textContent).toBe(
      "書き込みかけ",
    );
  });
  bubble.querySelector<HTMLElement>(".mdmark-comment-close")?.click();
  expect(
    openBubble(root).querySelector(".mdmark-comment-body")?.textContent,
  ).toBe("書き込みかけ");
});

// 閉じた要素の中の表のマーカーを、開いた直後の見出し行の高さに合わせて出す（正常系）
test("test_attach_comments_when_focused_in_table", async () => {
  // 準備
  addStyles();
  const { attachComments } = await loadComments();
  const { attachStickyRows } = await import(
    "../../../../src/table/table-sticky.interact.ts"
  );
  const rows = Array.from(
    { length: 60 },
    (...[, index]) =>
      `<tr><td>${index === 29 ? "導入の手順を整える。" : "本文"}</td></tr>`,
  ).join("");
  const root = createRoot(
    `<div style="display: none"><table><thead><tr><th>名前</th></tr></thead><tbody>${rows}</tbody></table></div><div style="height: 5000px"></div>`,
  );
  root.className = "mdmark";
  const closed = root.querySelector<HTMLElement>("div");
  detachers.push(attachStickyRows(root));
  const controller = await attachComments({
    drawBody,
    root,
    store: createStore([LOADED]),
    docId: DOC_ID,
    reveal: () => {
      if (closed) {
        closed.style.display = "";
      }
    },
  });
  detachers.push(controller.detach);
  await nextFrames();
  window.scrollTo(0, document.documentElement.scrollHeight);
  // 実行
  controller.focus("c1");
  // 検証
  const mark = root.querySelector("mark.mdmark-comment-mark");
  expect(document.activeElement).toBe(mark);
  await vi.waitFor(() => {
    expect(headBottomOf(root)).toBeGreaterThan(0);
    expect(mark?.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      headBottomOf(root) - 1,
    );
  });
});

// 吹き出しと入力欄のフォーカスを記録し、付け直した後のマーカーとブロックへ戻す（正常系）
test("test_attach_comments_when_focus_restored", async () => {
  // 準備
  const { attachComments } = await loadComments();
  /** `open` で開いた枠のフォーカスを記録して解除し、同じコメントで付け直して戻した後の、本文の要素 */
  const reattach = async (
    open: (root: HTMLElement) => Promise<unknown>,
  ): Promise<HTMLElement> => {
    const root = createRoot();
    const options = {
      root,
      store: createStore([LOADED]),
      docId: DOC_ID,
      drawBody,
    };
    const before = await attachComments(options);
    await open(root);
    const record = before.captureFocus();
    before.detach();
    window.getSelection()?.removeAllRanges();
    const after = await attachComments(options);
    detachers.push(after.detach);
    // 実行
    if (record) {
      after.restoreFocus(record);
    }
    return root;
  };
  /** マーカーを押して吹き出しを開く */
  const openBubble = (root: HTMLElement): Promise<void> => {
    root.querySelector<HTMLElement>("mark.mdmark-comment-mark")?.click();
    expect(document.activeElement?.matches(".mdmark-comment-bubble")).toBe(
      true,
    );
    return Promise.resolve();
  };
  /** マーカーの後ろの文字を選んで入力欄を開く */
  const openQuoteForm = async (root: HTMLElement): Promise<void> => {
    const rest = document.createRange();
    const node = root.querySelector("p")?.lastChild;
    if (!node) {
      throw new Error("選ぶ文字が無い");
    }
    rest.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(rest);
    document.dispatchEvent(new Event("selectionchange"));
    await vi.waitFor(() => {
      expect(visibleButton()).toBeDefined();
    });
    visibleButton()?.click();
    expect(document.activeElement?.localName).toBe("textarea");
  };
  const bubble = await reattach(openBubble);
  // 検証
  expect(document.activeElement).toBe(
    bubble.querySelector("mark.mdmark-comment-mark"),
  );
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
  const form = await reattach(openQuoteForm);
  expect(document.activeElement).toBe(form.querySelector("p"));
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
});

// 吹き出しと箇所が見つからないコメントの一覧の本文を、指定した関数で描く（正常系）
test("test_attach_comments_when_body_drawn", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const second: StoredComment = { ...LOADED, id: "c3", body: "2 件目" };
  let stored = [LOADED, second, ORPHAN];
  const store = {
    ...createStore(),
    load: vi.fn(() => Promise.resolve(stored)),
    update: vi.fn(() => Promise.resolve()),
  };
  const draw = vi.fn((body: string) => `<em>${escapeHtml(body)}</em>`);
  const controller = await attachComments({
    root,
    store,
    docId: DOC_ID,
    drawBody: draw,
  });
  detachers.push(controller.detach);
  const bodiesIn = (parent: ParentNode | null): string[] =>
    [...(parent?.querySelectorAll(".mdmark-comment-body") ?? [])].map(
      (body) => body.innerHTML,
    );
  // 実行・検証
  root.querySelector<HTMLElement>("mark.mdmark-comment-mark")?.click();
  const bubble = document.querySelector(".mdmark-comment-bubble");
  expect(bodiesIn(bubble)).toEqual([
    `<em>${LOADED.body}</em>`,
    "<em>2 件目</em>",
  ]);
  expect(bodiesIn(root.querySelector(".mdmark-comment-orphans"))).toEqual([
    `<em>${ORPHAN.body}</em>`,
  ]);
  // 実行・検証: 編集中に別のコメントの本文を変えて再読み込みする
  bubble?.querySelector<HTMLElement>('[data-action="edit"]')?.click();
  const field = bubble?.querySelector("textarea");
  if (!field) {
    throw new Error("本文の欄が無い");
  }
  field.value = "書き換えた本文";
  stored = [LOADED, { ...second, body: "変わった本文" }, ORPHAN];
  await controller.reload();
  expect(draw).toHaveBeenCalledWith("変わった本文");
  expect(bodiesIn(document.querySelector(".mdmark-comment-bubble"))).toEqual([
    "<em>変わった本文</em>",
  ]);
});

/** 要素の中の最初と最後の文字のセクション */
const textsOf = (element: Element): [Text, Text] => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    nodes.push(walker.currentNode as Text);
  }
  const first = nodes[0];
  const last = nodes.at(-1);
  if (!first || !last) {
    throw new Error("選ぶ文字が無い");
  }
  return [first, last];
};

/** 要素の先頭の文字から、もう 1 つの要素の末尾の文字までを選び、ボタンが出るまで待って返却する */
const selectAcross = async ({
  from,
  to,
}: {
  from: Element | null;
  to: Element | null;
}): Promise<HTMLElement> => {
  if (!from || !to) {
    throw new Error("選ぶ要素が無い");
  }
  const [first] = textsOf(from);
  const [, last] = textsOf(to);
  window.getSelection()?.setBaseAndExtent(first, 0, last, last.length);
  document.dispatchEvent(new Event("selectionchange"));
  const button = await waitForButton();
  return button;
};

/** 開いている入力欄に本文を記載して保存し、入力欄が閉じるまで待つ */
const saveForm = async (): Promise<void> => {
  const form = document.querySelector<HTMLElement>(".mdmark-comment-form");
  if (!form) {
    throw new Error("入力欄が開かない");
  }
  type({ form, body: "新しいコメント" });
  submit(form);
  await vi.waitFor(() => {
    expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  });
};

/** 保存したコメントを `load` が返却する、読み込みと保存の関数 */
const createKeepingStore = (initial: StoredComment[] = []) => {
  const saved = [...initial];
  return {
    saved,
    load: vi.fn(() => Promise.resolve([...saved])),
    save: vi.fn(({ comment }: { comment: Omit<StoredComment, "id"> }) => {
      const stored = { id: `s${String(saved.length + 1)}`, ...comment };
      saved.push(stored);
      return Promise.resolve(stored);
    }),
  };
};

/** 範囲の中のマーカー */
const marksIn = (root: ParentNode): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("mark.mdmark-comment-mark"),
];

/** マーカーの文字をつなぐ */
const markedText = (root: ParentNode): string =>
  marksIn(root)
    .map((mark) => mark.textContent)
    .join("");

/** 行ごとに分けないコードブロックを持つ文書 */
const CODE_HTML =
  '<p>設定の <code>theme</code> に記載する。</p><div class="mdmark-code"><pre><code>const a = 1;\nconst b = 2;</code></pre></div>';

/** コードブロックの文字 */
const CODE_TEXT = "const a = 1;\nconst b = 2;";

/** コードの中身を、同じ文字の色分けに置き換える */
const paintCode = async (root: HTMLElement): Promise<void> => {
  const { paintSyntax } = await loadSyntaxPaint();
  paintSyntax({
    root,
    paint: () => {
      const code = root.querySelector("pre code");
      if (code) {
        code.innerHTML =
          "<span>const</span> a = <span>1</span>;\n<span>const</span> b = <span>2</span>;";
      }
    },
  });
};

// 文中のコードとコードブロックの文字に付け、再読み込みしても同じ箇所に付く（正常系）
test("test_attach_comments_when_code_selected", async () => {
  // 準備
  const { attachComments } = await loadComments();
  for (const { selector, quote } of [
    { selector: "p code", quote: "theme" },
    { selector: "pre", quote: CODE_TEXT },
  ]) {
    const root = createRoot(CODE_HTML);
    const store = createKeepingStore();
    const controller = await attachComments({
      root,
      store,
      docId: DOC_ID,
      drawBody,
    });
    detachers.push(controller.detach);
    const target = root.querySelector(selector);
    // 実行
    const button = await selectAcross({ from: target, to: target });
    expect(button.previousElementSibling).toBe(
      selector === "pre"
        ? root.querySelector(".mdmark-code")
        : root.querySelector("p"),
    );
    button.click();
    await saveForm();
    // 検証
    expect(store.saved[0]?.quote).toBe(quote);
    expect(markedText(root)).toBe(quote.replace("\n", ""));
    await controller.reload();
    expect(markedText(root)).toBe(quote.replace("\n", ""));
    expect(root.querySelector("pre")?.textContent).toBe(CODE_TEXT);
    controller.detach();
  }
});

// 複数の段落と複数のセルに付け、表の構造を変えない（正常系）
test("test_attach_comments_when_across_blocks", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot(
    "<p>一つ目</p>\n<p>二つ目</p>\n<table>\n<tbody>\n<tr>\n<td>甲</td>\n<td>乙</td>\n</tr>\n<tr>\n<td>丙</td>\n<td>丁</td>\n</tr>\n</tbody>\n</table>",
  );
  detachers.push(
    (
      await attachComments({
        root,
        store: createKeepingStore(),
        docId: DOC_ID,
        drawBody,
      })
    ).detach,
  );
  const [first, second] = [...root.querySelectorAll("p")];
  const cells = [...root.querySelectorAll("td")];
  // 実行・検証: 段落
  const paragraphButton = await selectAcross({
    from: first ?? null,
    to: second ?? null,
  });
  expect(paragraphButton.previousElementSibling).toBe(second);
  paragraphButton.click();
  await saveForm();
  // 実行・検証: セル
  const cellButton = await selectAcross({
    from: cells[1] ?? null,
    to: cells[2] ?? null,
  });
  expect(cellButton.previousElementSibling).toBe(root.querySelector("table"));
  cellButton.click();
  await saveForm();
  // 検証
  expect(markedText(root)).toBe("一つ目二つ目乙丙");
  expect(
    root.querySelector(":is(table, tbody, tr) > mark, div > mark"),
  ).toBeNull();
  expect(
    marksIn(root).filter((mark) => mark.hasAttribute("tabindex")),
  ).toHaveLength(2);
});

/** `テーマの変数` に付いたコメント */
const THEME: StoredComment = {
  id: "c1",
  quote: "テーマの変数",
  prefix: "",
  suffix: "で変える",
  body: "一つ目",
};

// 既にあるマーカーの中で始まる選びに付け、吹き出しに範囲ごとに並べる（正常系）
test("test_attach_comments_when_overlapped", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot("<p>テーマの変数で変える</p>");
  const store = createKeepingStore([THEME]);
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  const [node, last] = textsOf(root);
  // 実行: `変数で変える` を選んで保存する
  window.getSelection()?.setBaseAndExtent(node, 4, last, last.length);
  document.dispatchEvent(new Event("selectionchange"));
  (await waitForButton()).click();
  await saveForm();
  // 検証
  expect(store.saved[1]?.quote).toBe("変数で変える");
  expect(store.saved[1]?.prefix.endsWith("テーマの")).toBe(true);
  const marks = marksIn(root);
  expect(marks.map((mark) => mark.textContent)).toEqual([
    "テーマの",
    "変数",
    "で変える",
  ]);
  marks[1]?.click();
  const bubble = document.querySelector(".mdmark-comment-bubble");
  expect(
    bubble?.querySelector(".mdmark-comment-head .mdmark-comment-quote")
      ?.textContent,
  ).toBe("コメント 2 件");
  expect(bubble?.querySelectorAll("section")).toHaveLength(2);
});

/** 文中のコードを含む一文に付いたコメント */
const SENTENCE: StoredComment = {
  id: "c1",
  quote: "設定の theme に記載する。",
  prefix: "",
  suffix: "",
  body: "一文へのコメント",
};

// 3 つ目のマーカーの押下で同じ吹き出しを開き、閉じたら最初のマーカーへ戻す（正常系）
test("test_attach_comments_when_secondary_mark_pressed", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot("<p>設定の <code>theme</code> に記載する。</p>");
  detachers.push(
    (
      await attachComments({
        root,
        store: createStore([SENTENCE]),
        docId: DOC_ID,
        drawBody,
      })
    ).detach,
  );
  const marks = marksIn(root);
  // 実行
  marks[2]?.click();
  // 検証
  const bubble = document.querySelector<HTMLElement>(".mdmark-comment-bubble");
  expect(Number.parseFloat(bubble?.style.left ?? "")).toBeCloseTo(
    Math.max(marks[2]?.getBoundingClientRect().left ?? 0, 8),
    0,
  );
  expect(marks[0]?.getAttribute("aria-expanded")).toBe("true");
  pressKey({ key: "Escape" });
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
  expect(document.activeElement).toBe(marks[0]);
});

// 移れたかを返却する（正常系）
test("test_attach_comments_when_focus_result", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const { detach, focus } = await attachComments({
    root,
    store: createStore([LOADED, ORPHAN]),
    docId: DOC_ID,
    drawBody,
  });
  // 実行・検証
  expect(["c1", "c2", "無い"].map(focus)).toEqual([true, false, false]);
  detach();
  expect(focus("c1")).toBe(false);
});

/** コードブロックの全体に付いたコメント */
const CODE_COMMENT: StoredComment = {
  id: "c1",
  quote: CODE_TEXT,
  prefix: "",
  suffix: "",
  body: "コードへのコメント",
};

// 色分けの後に load を呼ばずに付け直し、フォーカスと強調を保つ（正常系）
test("test_attach_comments_when_syntax_painted", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot(`${CODE_HTML}<div style="height: 3000px"></div>`);
  const store = createStore([CODE_COMMENT]);
  const { detach, focus } = await attachComments({
    root,
    store,
    docId: DOC_ID,
    drawBody,
  });
  detachers.push(detach);
  focus("c1");
  window.scrollTo(0, 40);
  // 実行
  await paintCode(root);
  // 検証
  expect(store.load).toHaveBeenCalledTimes(1);
  const marks = marksIn(root);
  expect(markedText(root)).toBe(CODE_TEXT.replace("\n", ""));
  expect(root.querySelector("pre span mark")).not.toBeNull();
  expect(document.activeElement).toBe(marks[0]);
  expect(marks.every((mark) => mark.hasAttribute("data-focused"))).toBe(true);
  expect(window.scrollY).toBe(40);
  window.scrollTo(0, 0);
});

// 色分けの後も編集欄と新規の入力欄と吹き出しのフォーカスを保つ（正常系）
test("test_attach_comments_when_syntax_painted_with_edit", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const attach = async () => {
    const root = createRoot(CODE_HTML);
    const store = {
      ...createStore([CODE_COMMENT]),
      update: vi.fn(() => Promise.resolve()),
    };
    const { detach } = await attachComments({
      root,
      store,
      docId: DOC_ID,
      drawBody,
    });
    detachers.push(detach);
    return { root, store, detach };
  };
  // 実行・検証: (a) 書き換えた本文
  const edited = await attach();
  const { field } = editFirst(edited.root);
  await paintCode(edited.root);
  expect(field()?.value).toBe("書き込みかけ");
  expect(document.activeElement).toBe(field());
  expect(marksIn(edited.root)[0]?.getAttribute("aria-expanded")).toBe("true");
  edited.detach();
  // 実行・検証: (c) 「編集」のボタンのフォーカス
  const opened = await attach();
  const button = openBubble(opened.root).querySelector<HTMLElement>(
    '[data-action="edit"]',
  );
  button?.focus();
  await paintCode(opened.root);
  expect(button?.isConnected).toBe(true);
  expect(document.activeElement).toBe(button);
  opened.detach();
  // 実行・検証: (b) 新規の入力欄
  const { root, store } = await attach();
  const pre = root.querySelector("pre");
  (await selectAcross({ from: pre, to: pre })).click();
  const form = document.querySelector<HTMLElement>(".mdmark-comment-form");
  if (!form) {
    throw new Error("入力欄が開かない");
  }
  type({ form, body: "記載した本文" });
  await paintCode(root);
  expect(form.isConnected).toBe(true);
  expect(document.activeElement).toBe(form.querySelector("textarea"));
  submit(form);
  await vi.waitFor(() => {
    expect(store.save).toHaveBeenCalledTimes(1);
  });
  expect(store.save.mock.calls[0]?.[0].comment).toEqual({
    quote: CODE_TEXT,
    prefix: "設定の theme に記載する。",
    suffix: "",
    body: "記載した本文",
  });
});

// 並びがスクロールし、中に操作できる要素が無い場合のみ、並びを Tab で止める（正常系）
test("test_attach_comments_when_bubble_scrolled", async () => {
  // 準備
  const { attachComments } = await loadComments();
  addStyles();
  const long = "長い本文\n".repeat(80);
  const edits = {
    update: () => Promise.resolve(),
    remove: () => Promise.resolve(),
  };
  for (const { body, functions, stops } of [
    { body: long, functions: {}, stops: true },
    { body: long, functions: edits, stops: false },
    { body: "短い本文", functions: {}, stops: false },
  ]) {
    const root = createRoot();
    const { detach } = await attachComments({
      root,
      store: { ...createStore([{ ...LOADED, body }]), ...functions },
      docId: DOC_ID,
      drawBody: (value) => `<p style="white-space: pre">${value}</p>`,
    });
    detachers.push(detach);
    // 実行
    const list = openBubble(root).querySelector(".mdmark-comment-groups");
    // 検証
    expect(list?.getAttribute("tabindex")).toBe(stops ? "0" : null);
    expect(list?.getAttribute("role")).toBe(stops ? "group" : null);
    expect(list?.getAttribute("aria-label")).toBe(
      stops ? "コメントの一覧" : null,
    );
    detach();
  }
});

// 付け直しても、箇所が見つからないコメントの一覧を重複させない（正常系）
test("test_attach_comments_when_orphans_reattached", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot();
  const { detach, reload } = await attachComments({
    root,
    store: createKeepingStore([ORPHAN, LOADED]),
    docId: DOC_ID,
    drawBody,
  });
  detachers.push(detach);
  const lists = () => root.querySelectorAll(".mdmark-comment-orphans").length;
  const paragraph = root.querySelector("p");
  // 実行・検証
  (await selectAcross({ from: paragraph, to: paragraph })).click();
  await saveForm();
  expect(lists()).toBe(1);
  await reload();
  expect(lists()).toBe(1);
  await paintCode(root);
  expect(lists()).toBe(1);
});

// マーカーの中の文字を選ぶ操作では吹き出しを開かず、開いた吹き出しを閉じてボタンを出す（正常系）
test("test_attach_comments_when_selected_in_mark", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot("<p>テーマの変数で変える</p>");
  const store = createStore([THEME]);
  detachers.push(
    (await attachComments({ root, store, docId: DOC_ID, drawBody })).detach,
  );
  const [mark] = marksIn(root);
  const press = (detail: number): void => {
    mark?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail }));
  };
  const bubble = (): Element | null =>
    document.querySelector(".mdmark-comment-bubble");
  // 実行・検証: ダブルクリックの 1 回目
  press(1);
  expect(bubble()).not.toBeNull();
  // 実行・検証: 2 回目で文字を選ぶ
  const [node] = textsOf(root);
  window.getSelection()?.setBaseAndExtent(node, 0, node, 3);
  press(2);
  await waitForButton();
  expect(bubble()).toBeNull();
  // 実行・検証: 余白のマーカーと同じ、スクリプトの押下では選びがあっても開く
  mark?.click();
  expect(bubble()).not.toBeNull();
});

// 次のブロックの先頭で終わる選びでは、配置したボタン自体が範囲に入っても、ボタンを出し続ける（正常系）
test("test_attach_comments_when_triple_clicked", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot("<p>一つ目</p><p>二つ目</p>");
  detachers.push(
    (
      await attachComments({
        root,
        store: createStore(),
        docId: DOC_ID,
        drawBody,
      })
    ).detach,
  );
  const [first, second] = [...root.querySelectorAll("p")];
  if (!first || !second) {
    throw new Error("段落が無い");
  }
  // 実行
  window.getSelection()?.setBaseAndExtent(textsOf(first)[0], 0, second, 0);
  // 検証
  expect((await waitForButton()).previousElementSibling).toBe(first);
  document.dispatchEvent(new Event("selectionchange"));
  await nextFrames(2);
  expect(visibleButton()?.previousElementSibling).toBe(first);
});

// 押す前から選択がある場合の 1 回のクリックでは、吹き出しを開いてボタンを隠す（正常系）
test("test_attach_comments_when_pressed_with_selection", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot("<p>テーマの変数で変える</p>");
  detachers.push(
    (
      await attachComments({
        root,
        store: createStore([THEME]),
        docId: DOC_ID,
        drawBody,
      })
    ).detach,
  );
  await selectAcross({ from: root, to: root });
  const [mark] = marksIn(root);
  // 実行
  mark?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  mark?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  // 検証
  expect(document.querySelector(".mdmark-comment-bubble")).not.toBeNull();
  expect(visibleButton()).toBeUndefined();
});

// マーカーの中の文字を選んだ状態で再読み込みしても、選択と入力欄の位置を保つ（正常系）
test("test_attach_comments_when_reloaded_with_selection", async () => {
  // 準備
  const { attachComments } = await loadComments();
  const root = createRoot("<p>テーマの変数で変える</p>");
  const { detach, reload } = await attachComments({
    root,
    store: createStore([THEME]),
    docId: DOC_ID,
    drawBody,
  });
  detachers.push(detach);
  const [node] = textsOf(root);
  window.getSelection()?.setBaseAndExtent(node, 4, node, 6);
  document.dispatchEvent(new Event("selectionchange"));
  await waitForButton();
  // 実行・検証: ボタンのみを出している
  await reload();
  const button = await waitForButton();
  expect(window.getSelection()?.toString()).toBe("変数");
  // 実行・検証: 入力欄を開いている
  button.click();
  const form = document.querySelector<HTMLElement>(".mdmark-comment-form");
  const { left, top } = form?.getBoundingClientRect() ?? {};
  await reload();
  document.dispatchEvent(new Event("scroll"));
  expect(form?.isConnected).toBe(true);
  expect(form?.getBoundingClientRect()).toMatchObject({ left, top });
  expect(left).toBeGreaterThan(8);
});
