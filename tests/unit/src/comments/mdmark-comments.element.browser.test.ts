import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type * as MdmarkCommentsElementModule from "../../../../src/comments/mdmark-comments.element.ts";
import type {
  FetchHead,
  ImportIconModule,
} from "../../../../src/inline-icons.ts";
import { unchecked } from "../../../unchecked.ts";
import { addStyles } from "../../helpers/dom.ts";
import { loadSource } from "../../helpers/lazy.ts";
import { LONG_LIMIT } from "../../helpers/limits.ts";
import { settlePart } from "../../helpers/part-modules.ts";

/** コメントのカスタム要素を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadElement = () =>
  loadSource(
    import.meta.glob<typeof MdmarkCommentsElementModule>(
      "../../../../src/comments/mdmark-comments.element.ts",
    ),
  );

/** 部品のモジュールを読み込む処理を読み込む */
const loadPartModules = () => import("../../../../src/part-modules.ts");

/** コメントの部品のモジュールを読み込む */
const loadComments = () => import("../../../../src/comments/index.ts");

// 読み込む関数を指定しないアイコンの読み込み（`<mdmark-comments>` からの呼び出し）は、Lucide のモジュールの読み込みを失敗させ、外部へ通信しない
vi.mock(import("../../../../src/inline-icons.ts"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    findIconNode: (options) =>
      original.findIconNode(
        options.importModule === undefined
          ? {
              ...options,
              importModule: () =>
                Promise.reject(
                  new TypeError("Failed to fetch dynamically imported module"),
                ),
            }
          : options,
      ),
  };
});

const TEXT = "導入の手順を整える。";

const elements: HTMLElement[] = [];

beforeAll(async () => {
  addStyles();
  // コメントの部品の初回の読み込みを、各テストの待ちに含めない
  await loadComments();
  const { defineCommentsElement } = await loadElement().catch(() => ({
    defineCommentsElement: undefined,
  }));
  defineCommentsElement?.(customElements);
});

beforeEach(async () => {
  const { clearPartModules, partModuleLoaders, setPartModuleLoader } =
    await loadPartModules();
  clearPartModules();
  partModuleLoaders.clear();
  setPartModuleLoader({ name: "comments", loader: loadComments });
});

afterEach(() => {
  for (const element of elements.splice(0)) {
    element.remove();
  }
  window.getSelection()?.removeAllRanges();
});

/** `導入の手順` に付いたコメント */
const comment = () => ({
  id: "c-1",
  quote: "導入の手順",
  prefix: "",
  suffix: "を整える。",
  body: "手順の数を 3 にする",
});

/** 型 MdmarkCommentsElement のプロパティを持つ要素 */
type CommentsElement = HTMLElement & {
  comments?: unknown;
  editable?: unknown;
  removable?: unknown;
  externalForm?: unknown;
  matchIgnore?: unknown;
  selectionActions?: unknown;
  /** その `id` のコメントのマーカーへ移り、移れたかを返却する */
  focusComment?: (id: string) => Promise<boolean>;
};

/** `導入の手順を整える。` の `p` を持つ <mdmark-comments> をページに配置する */
const createComments = (): CommentsElement => {
  const element: CommentsElement = document.createElement("mdmark-comments");
  element.innerHTML = `<p>${TEXT}</p>`;
  document.body.append(element);
  elements.push(element);
  return element;
};

/** 付け終えるまで待つ（部品のモジュールの読み込みを含む） */
const flush = () => settlePart("comments");

/** 段落の最初の 5 文字（`導入の手順`）を選び、コメントのボタンを押して入力欄を返却する */
const openForm = async (element: HTMLElement): Promise<HTMLElement> => {
  const textNode = element.querySelector("p")?.firstChild;
  if (!textNode) {
    throw new Error("選ぶ文字が無い");
  }
  const range = document.createRange();
  range.setStart(textNode, 0);
  range.setEnd(textNode, 5);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  await vi.waitFor(() => {
    const button = document.querySelector<HTMLElement>(".mdmark-comment-add");
    expect(button && !button.hidden).toBe(true);
  });
  document.querySelector<HTMLElement>(".mdmark-comment-add")?.click();
  const form = document.querySelector<HTMLElement>(".mdmark-comment-form");
  if (!form) {
    throw new Error("入力欄が開かない");
  }
  return form;
};

// 指定したコメントにマーカーを付ける（正常系）
test("test_attach_now", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  // 実行
  element.comments = [comment()];
  await flush();
  // 検証
  await vi.waitFor(() => {
    expect(element.querySelector("mark.mdmark-comment-mark")?.textContent).toBe(
      "導入の手順",
    );
  });
  expect(element.querySelector("p")?.textContent).toBe(TEXT);
});

// 保存をイベントで送信し、入力欄を閉じて表示を変えない（正常系）
test("test_attach_now_when_saved", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  element.comments = [];
  await flush();
  const saves = vi.fn();
  element.addEventListener("mdmark-comment-save", (event) => {
    saves((event as CustomEvent).detail);
  });
  const form = await openForm(element);
  const field = form.querySelector("textarea");
  if (field) {
    field.value = "手順の数を <b>3</b> にする";
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // 実行
  form.querySelector<HTMLButtonElement>(".is-primary")?.click();
  await flush();
  // 検証
  expect(saves).toHaveBeenCalledTimes(1);
  expect(saves).toHaveBeenCalledWith({
    quote: "導入の手順",
    prefix: "",
    suffix: "を整える。",
    body: "手順の数を <b>3</b> にする",
  });
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  expect(element.querySelector("mark.mdmark-comment-mark")).toBeNull();
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

// 誤った指定は本文を残して通知ブロックを配置する（異常系）
test("test_attach_now_when_invalid", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  // 実行
  const assign = () => {
    element.comments = "c-1";
  };
  expect(assign).not.toThrow();
  await flush();
  // 検証
  const notice = element.firstElementChild;
  expect(notice?.classList.contains("mdmark-notice")).toBe(true);
  expect(notice?.innerHTML).toContain("この箇所を表示できません");
  expect(notice?.innerHTML).toContain("<code>comments</code>");
  expect(element.querySelector(":scope > p")?.textContent).toBe(TEXT);
});

/** 段落の最初の 5 文字（`導入の手順`）を選び、コメントのボタンが出るまで待って返却する */
const selectQuote = async (element: HTMLElement): Promise<HTMLElement> => {
  const textNode = element.querySelector("p")?.firstChild;
  if (!textNode) {
    throw new Error("選ぶ文字が無い");
  }
  const range = document.createRange();
  range.setStart(textNode, 0);
  range.setEnd(textNode, 5);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  await vi.waitFor(() => {
    const button = document.querySelector<HTMLElement>(".mdmark-comment-add");
    expect(button && !button.hidden).toBe(true);
  });
  const button = document.querySelector<HTMLElement>(".mdmark-comment-add");
  if (!button) {
    throw new Error("コメントのボタンが無い");
  }
  return button;
};

// externalForm のときは入力欄を開かずに選んだ箇所を 1 回送信する（正常系）
test("test_attach_now_when_external_form", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  element.externalForm = true;
  element.comments = [];
  await flush();
  const quotes = vi.fn();
  const saves = vi.fn();
  element.addEventListener("mdmark-comment-quote", (event) => {
    quotes((event as CustomEvent).detail);
  });
  element.addEventListener("mdmark-comment-save", saves);
  const button = await selectQuote(element);
  // 実行
  button.click();
  button.click();
  await flush();
  // 検証
  expect(quotes).toHaveBeenCalledTimes(1);
  expect(quotes).toHaveBeenCalledWith({
    quote: "導入の手順",
    prefix: "",
    suffix: "を整える。",
  });
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  expect(saves).not.toHaveBeenCalled();
});

// 真偽値でない externalForm は通知ブロックを配置する（異常系）
test("test_attach_now_when_external_form_invalid", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  // 実行
  const assign = () => {
    element.externalForm = "yes";
    element.comments = [];
  };
  expect(assign).not.toThrow();
  await flush();
  // 検証
  const notice = element.firstElementChild;
  expect(notice?.classList.contains("mdmark-notice")).toBe(true);
  expect(notice?.innerHTML).toContain("<code>externalForm</code>");
  expect(element.querySelector(":scope > p")?.textContent).toBe(TEXT);
});

// matchIgnore で除外して比べた箇所にマーカーを付ける（正常系）
test("test_attach_now_when_match_ignored", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  element.innerHTML = "<p>手順を整える。</p><p>導入の 手順を「整える」。</p>";
  // 実行
  element.matchIgnore = "「」";
  element.comments = [
    {
      id: "c-1",
      quote: "手順",
      prefix: "導入の",
      suffix: "を整える",
      body: "",
    },
  ];
  await flush();
  // 検証
  const [first, second] = element.querySelectorAll("p");
  await vi.waitFor(() => {
    expect(second?.querySelector("mark.mdmark-comment-mark")?.textContent).toBe(
      "手順",
    );
  });
  expect(first?.querySelector("mark.mdmark-comment-mark")).toBeNull();
});

// 文字列でない matchIgnore は通知ブロックを配置する（異常系）
test("test_attach_now_when_match_ignore_invalid", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  // 実行
  const assign = () => {
    element.matchIgnore = 1;
    element.comments = [];
  };
  expect(assign).not.toThrow();
  await flush();
  // 検証
  const notice = element.firstElementChild;
  expect(notice?.classList.contains("mdmark-notice")).toBe(true);
  expect(notice?.innerHTML).toContain("<code>matchIgnore</code>");
});

// 取り除くとマーカーを削除する（正常系）
test("test_disconnected_callback", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  element.comments = [comment()];
  await flush();
  await vi.waitFor(() => {
    expect(element.querySelector("mark.mdmark-comment-mark")).not.toBeNull();
  });
  // 実行
  element.remove();
  // 検証
  expect(element.querySelector("mark.mdmark-comment-mark")).toBeNull();
  expect(element.querySelector("p")?.innerHTML).toBe(TEXT);
});

// 未登録なら登録し、登録済みなら何もしない（正常系）
test("test_define_comments_element", async () => {
  // 準備
  const { defineCommentsElement, MdmarkCommentsElement } = await loadElement();
  const define = vi.fn();
  const registered: Array<CustomElementConstructor | undefined> = [
    undefined,
    class extends HTMLElement {},
  ];
  const registry = unchecked<CustomElementRegistry>({
    get: vi.fn(() => registered.shift()),
    define,
  });
  // 実行
  defineCommentsElement(registry);
  defineCommentsElement(registry);
  // 検証
  expect(define).toHaveBeenCalledTimes(1);
  expect(define).toHaveBeenCalledWith("mdmark-comments", MdmarkCommentsElement);
});

/** 構造を 1 つ持つ Lucide のアイコンのモジュール */
const ICON_MODULE = { default: [["path", { d: "M1 1" }]] };

/** 選んだ箇所のボタンの指定（`checkSelectionActions` の `actions` の 1 件） */
const selectionAction = ({ index, icon }: { index: number; icon: string }) => ({
  id: `a${String(index)}`,
  label: `ボタン ${String(index)}`,
  icon,
  index,
});

// まとめたアイコンは読み込まず、まとめていない名前は 1 回だけ読み込む（正常系）
test("test_resolve_action_icons", async () => {
  // 準備
  const { resolveActionIcons } = await loadElement();
  const importModule = vi.fn<ImportIconModule>(() =>
    Promise.resolve(ICON_MODULE),
  );
  const fetchHead = vi.fn<FetchHead>(() => Promise.resolve(new Response(null)));
  // 実行
  const result = await resolveActionIcons({
    limit: LONG_LIMIT,
    actions: [
      selectionAction({ index: 0, icon: "message-circle-question" }),
      selectionAction({ index: 1, icon: "sailboat" }),
      selectionAction({ index: 2, icon: "sailboat" }),
    ],
    importModule,
    fetchHead,
  });
  // 検証
  expect(
    result.buttons.map((button) => button.svg?.startsWith("<svg")),
  ).toEqual([true, true, true]);
  expect(result.buttons.map((button) => button.id)).toEqual(["a0", "a1", "a2"]);
  expect(importModule).toHaveBeenCalledTimes(1);
  expect(importModule.mock.calls[0]?.[0]).toMatch(/\/sailboat\.mjs$/);
  expect(result.missing).toEqual([]);
});

// Lucide に無い名前は svg を付けずに missing に入れる（異常系）
test("test_resolve_action_icons_when_not_found", async () => {
  // 準備
  const { resolveActionIcons } = await loadElement();
  const importModule = vi.fn<ImportIconModule>(() => {
    return Promise.reject(
      new TypeError("Failed to fetch dynamically imported module"),
    );
  });
  const fetchHead = vi.fn<FetchHead>(() =>
    Promise.resolve(new Response(null, { status: 404 })),
  );
  // 実行
  const result = await resolveActionIcons({
    limit: LONG_LIMIT,
    actions: [selectionAction({ index: 2, icon: "no-such-icon" })],
    importModule,
    fetchHead,
  });
  // 検証
  expect(result.buttons[0]).not.toHaveProperty("svg");
  expect(result.missing).toEqual([{ index: 2, name: "no-such-icon" }]);
});

// 404 でなく読み込めない名前は missing に入れずに console.error に出す（異常系）
test("test_resolve_action_icons_when_offline", async () => {
  // 準備
  const { resolveActionIcons } = await loadElement();
  const importModule = vi.fn<ImportIconModule>(() => {
    return Promise.reject(
      new TypeError("Failed to fetch dynamically imported module"),
    );
  });
  const fetchHead = vi.fn<FetchHead>(() => {
    return Promise.reject(new TypeError("Failed to fetch"));
  });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  // 実行
  const result = await resolveActionIcons({
    limit: LONG_LIMIT,
    actions: [selectionAction({ index: 0, icon: "sailboat" })],
    importModule,
    fetchHead,
  });
  // 検証
  expect(result.buttons[0]).not.toHaveProperty("svg");
  expect(result.missing).toEqual([]);
  expect(error.mock.calls.flat().join(" ")).toMatch(/sailboat\.mjs/);
  error.mockRestore();
});

/** `AI に質問` の選んだ箇所のボタンの指定 */
const ASK = { id: "ask", label: "AI に質問", icon: "message-circle-question" };

/** 段落の最初の 5 文字（`導入の手順`）を選ぶ */
const selectHead = (element: HTMLElement): void => {
  const textNode = element.querySelector(":scope > p")?.firstChild;
  if (!textNode) {
    throw new Error("選ぶ文字が無い");
  }
  const range = document.createRange();
  range.setStart(textNode, 0);
  range.setEnd(textNode, 5);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
};

/** 隠れていない選んだ箇所のボタン */
const visibleActions = (): HTMLButtonElement[] =>
  [...document.querySelectorAll<HTMLElement>(".mdmark-selection-actions")]
    .filter((row) => !row.hidden)
    .flatMap((row) => [
      ...row.querySelectorAll<HTMLButtonElement>(
        "button.mdmark-selection-action",
      ),
    ]);

/** 要素の先頭から並ぶ通知ブロックの `code` の文字 */
const noticeNames = (element: HTMLElement): string[] =>
  [...element.children]
    .filter((child) => child.classList.contains("mdmark-notice"))
    .map((notice) => notice.querySelector("code")?.textContent ?? "");

// 選んだ箇所のボタンを並べ、押すと入力欄を開かずに 1 回送信する（正常系）
test("test_attach_now_when_selection_action_pressed", async () => {
  // 準備
  const element = createComments();
  const actions: unknown[] = [];
  const saves: unknown[] = [];
  element.addEventListener("mdmark-selection-action", (event) => {
    actions.push((event as CustomEvent).detail);
  });
  element.addEventListener("mdmark-comment-save", (event) => {
    saves.push((event as CustomEvent).detail);
  });
  element.selectionActions = [ASK];
  element.comments = [];
  await flush();
  // 実行
  selectHead(element);
  await vi.waitFor(() => {
    expect(visibleActions()).toHaveLength(1);
  });
  const [button] = visibleActions();
  button?.click();
  button?.click();
  // 検証
  const add = document.querySelector(".mdmark-comment-add");
  expect(add?.nextElementSibling?.matches(".mdmark-selection-actions")).toBe(
    true,
  );
  expect(button?.dataset["actionId"]).toBe("ask");
  expect(button?.querySelector("svg")).not.toBeNull();
  expect(actions).toEqual([
    { id: "ask", quote: "導入の手順", prefix: "", suffix: "を整える。" },
  ]);
  expect(document.querySelector(".mdmark-comment-form")).toBeNull();
  expect(saves).toEqual([]);
});

// 誤った指定は通知ブロックを配置し、正しい指定のボタンだけを並べる（異常系）
test("test_attach_now_when_selection_actions_invalid", async () => {
  // 準備
  const element = createComments();
  // 実行
  expect(() => {
    element.selectionActions = [
      { label: "id の無い指定", icon: "trash-2" },
      ASK,
    ];
  }).not.toThrow();
  element.comments = [];
  await flush();
  selectHead(element);
  // 検証
  await vi.waitFor(() => {
    expect(visibleActions()).toHaveLength(1);
  });
  expect(noticeNames(element)).toEqual(["selectionActions[0].id"]);
  expect(visibleActions()[0]?.dataset["actionId"]).toBe("ask");
});

// 両方の誤りは comments・selectionActions の順に通知ブロックを配置し、操作を付けない（異常系）
test("test_attach_now_when_comments_and_selection_actions_invalid", async () => {
  // 準備
  const element = createComments();
  // 実行
  element.comments = "c-1";
  element.selectionActions = "ask";
  await flush();
  selectHead(element);
  await flush();
  // 検証
  expect(noticeNames(element)).toEqual(["comments", "selectionActions"]);
  const add = document.querySelector<HTMLElement>(".mdmark-comment-add");
  expect(add === null || add.hidden).toBe(true);
});

// もう一度代入すると代入した指定の並びにする（正常系）
test("test_attach_now_when_selection_actions_reassigned", async () => {
  // 準備
  const element = createComments();
  element.selectionActions = [ASK];
  element.comments = [];
  await flush();
  // 実行
  element.selectionActions = [
    { id: "translate", label: "翻訳", icon: "chevron-right" },
    ASK,
  ];
  await Promise.resolve();
  await flush();
  selectHead(element);
  // 検証
  await vi.waitFor(() => {
    expect(visibleActions()).toHaveLength(2);
  });
  expect(visibleActions().map((button) => button.dataset["actionId"])).toEqual([
    "translate",
    "ask",
  ]);
});

// Lucide に無いアイコンの名前は記載の警告を配置し、label の先頭の 1 文字を出す（異常系）
test("test_attach_now_when_selection_action_icon_missing", async () => {
  // 準備
  vi.spyOn(window, "fetch").mockImplementation(() =>
    Promise.resolve(new Response(null, { status: 404 })),
  );
  const element = createComments();
  element.selectionActions = [
    { id: "ask", label: "AI に質問", icon: "no-such-icon" },
  ];
  element.comments = [];
  // 実行
  await vi.waitFor(() => {
    expect(
      element.firstElementChild?.classList.contains("mdmark-syntax-warning"),
    ).toBe(true);
  });
  selectHead(element);
  // 検証
  expect(element.firstElementChild?.querySelector("code")?.textContent).toBe(
    "selectionActions[0].icon",
  );
  await vi.waitFor(() => {
    expect(visibleActions()).toHaveLength(1);
  });
  const [button] = visibleActions();
  expect(button?.textContent).toBe("A");
  expect(button?.querySelector("svg")).toBeNull();
  vi.restoreAllMocks();
});

/** 読み込みを終えるまで待つ選んだ箇所のアイコン（配布物にまとめていない名前） */
const WAITING_ACTION = { id: "ask", label: "AI に質問", icon: "sailboat" };

/** 選んだ箇所のアイコンの読み込みを、返却した関数を呼ぶまで終わらせない */
const holdIcons = (): (() => void) => {
  const waiting: Array<() => void> = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(window, "fetch").mockImplementation(
    () =>
      new Promise((...[, reject]) => {
        waiting.push(() => {
          reject(new TypeError("Failed to fetch"));
        });
      }),
  );
  return () => {
    for (const finish of waiting.splice(0)) {
      finish();
    }
  };
};

/** `導入の手順` と `整える` に付いた 2 件のコメント */
const twoComments = () => [
  comment(),
  { id: "c-2", quote: "整える", prefix: "を", suffix: "。", body: "確認" },
];

/** コメントのマーカー */
const marksIn = (element: HTMLElement): HTMLElement[] => [
  ...element.querySelectorAll<HTMLElement>("mark.mdmark-comment-mark"),
];

/** 付け直しを終えて、マーカーが `count` 個になるまで待つ */
const waitMarks = async ({
  element,
  count,
}: {
  element: HTMLElement;
  count: number;
}): Promise<void> => {
  await vi.waitFor(() => {
    expect(marksIn(element)).toHaveLength(count);
  });
  await flush();
};

/** 要素の外に配置した、フォーカスを持つボタン */
const focusOutside = (): HTMLButtonElement => {
  const button = document.createElement("button");
  document.body.append(button);
  elements.push(button);
  button.focus();
  return button;
};

// 付け直しの後に、対応するマーカーへフォーカスを戻す（正常系）
test("test_attach_now_when_focused", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  element.comments = twoComments();
  await waitMarks({ element, count: 2 });
  const [first] = marksIn(element);
  first?.focus();
  // 実行
  element.comments = twoComments();
  await flush();
  await waitMarks({ element, count: 2 });
  // 検証
  expect(first?.isConnected).toBe(false);
  expect(document.activeElement).toBe(marksIn(element)[0]);
  // 実行: 読み込みを終える前に、続けて 2 回代入する
  const release = holdIcons();
  element.selectionActions = [WAITING_ACTION];
  element.comments = twoComments();
  await flush();
  expect(marksIn(element)).toHaveLength(0);
  element.comments = twoComments();
  await flush();
  release();
  await waitMarks({ element, count: 2 });
  // 検証
  expect(document.activeElement).toBe(marksIn(element)[0]);
  // 実行: フォーカスを持つマーカーのコメントを除く
  element.selectionActions = undefined;
  element.comments = twoComments().slice(1);
  await flush();
  await waitMarks({ element, count: 1 });
  // 検証
  expect(document.activeElement).toBe(marksIn(element)[0]);
  vi.restoreAllMocks();
});

// 待つ間に別の要素へ移した後は、前の記録を次の代入で使用しない（正常系）
test("test_attach_now_when_focus_left", async () => {
  // 準備
  await loadElement();
  for (const isReassigned of [false, true]) {
    const element = createComments();
    element.comments = twoComments();
    await waitMarks({ element, count: 2 });
    marksIn(element)[0]?.focus();
    const release = holdIcons();
    element.selectionActions = [WAITING_ACTION];
    await flush();
    const outside = focusOutside();
    if (isReassigned) {
      element.comments = twoComments();
      await flush();
    } else {
      release();
      await waitMarks({ element, count: 2 });
      expect(document.activeElement).toBe(outside);
    }
    outside.blur();
    // 実行
    element.comments = twoComments();
    await flush();
    release();
    await waitMarks({ element, count: 2 });
    // 検証
    expect(document.activeElement).toBe(document.body);
    vi.restoreAllMocks();
    element.remove();
  }
});

// 本文を Markdown で出し、編集欄とイベントには入力した文字のままの値を使用する（正常系）
test("test_attach_now_when_markdown_body", async () => {
  // 準備
  await loadElement();
  const body = "**a** [b](id:X)";
  const element = createComments();
  element.editable = true;
  element.comments = [{ ...comment(), body }];
  await flush();
  await waitMarks({ element, count: 1 });
  const edited = vi.fn();
  element.addEventListener("mdmark-comment-edit", (event) => {
    edited(unchecked<CustomEvent<{ body: string }>>(event).detail.body);
  });
  // 実行・検証
  marksIn(element)[0]?.click();
  const bubble = document.querySelector(".mdmark-comment-bubble");
  const shown = bubble?.querySelector(".mdmark-comment-body");
  expect(shown?.innerHTML).toContain("<strong>a</strong>");
  expect(shown?.innerHTML).not.toContain("<a");
  expect(shown?.textContent).toBe("a b");
  const press = (selector: string): void => {
    bubble?.querySelector<HTMLElement>(selector)?.click();
  };
  press('[data-action="edit"]');
  expect(bubble?.querySelector("textarea")?.value).toBe(body);
  press('button[type="submit"]');
  expect(edited).toHaveBeenCalledWith(body);
});

/** `focusComment` を呼ぶ（実装が無い間は各テストが個別に失敗する） */
const moveTo = ({
  element,
  id,
}: {
  element: CommentsElement;
  id: string;
}): Promise<boolean> => {
  if (element.focusComment === undefined) {
    throw new Error("focusComment がありません");
  }
  return element.focusComment(id);
};

// 付け終えた後は、呼んだ時点で移る（正常系）
test("test_focus_comment", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  element.comments = [comment()];
  await waitMarks({ element, count: 1 });
  // 実行
  const moved = moveTo({ element, id: "c-1" });
  // 検証
  const [mark] = marksIn(element);
  expect(document.activeElement).toBe(mark);
  expect(mark?.hasAttribute("data-focused")).toBe(true);
  expect(await moved).toBe(true);
});

// 代入の直後に呼ぶと、最後の付け直しの後に移る（正常系）
test("test_focus_comment_when_assigned", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  const release = holdIcons();
  element.selectionActions = [WAITING_ACTION];
  element.comments = [comment()];
  // 実行
  const moved = moveTo({ element, id: "c-2" });
  await flush();
  element.comments = twoComments();
  await flush();
  focusOutside();
  release();
  // 検証
  expect(await moved).toBe(true);
  expect(document.activeElement).toBe(marksIn(element)[1]);
  vi.restoreAllMocks();
});

// 移れない場合は false で解決する（異常系）
test("test_focus_comment_when_not_moved", async () => {
  // 準備
  await loadElement();
  const { setPartModuleLoader } = await loadPartModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const outside = focusOutside();
  const attached = createComments();
  attached.comments = [comment()];
  await waitMarks({ element: attached, count: 1 });
  const invalid = createComments();
  invalid.comments = "コメント";
  const detached = createComments();
  detached.comments = [comment()];
  detached.remove();
  // 実行・検証
  expect(await moveTo({ element: attached, id: "無い" })).toBe(false);
  expect(await moveTo({ element: createComments(), id: "c-1" })).toBe(false);
  expect(await moveTo({ element: invalid, id: "c-1" })).toBe(false);
  expect(await moveTo({ element: detached, id: "c-1" })).toBe(false);
  // 実行・検証: 部品のモジュールを読み込めない
  const { clearPartModules } = await loadPartModules();
  clearPartModules();
  setPartModuleLoader({
    name: "comments",
    loader: () => Promise.reject(new Error("読み込めない")),
  });
  const failed = createComments();
  failed.comments = [comment()];
  expect(await moveTo({ element: failed, id: "c-1" })).toBe(false);
  expect(document.activeElement).toBe(outside);
  vi.restoreAllMocks();
});

// 待つ間の次の呼び出しと取り除きで、前の要求を false で解決する（正常系）
test("test_focus_comment_when_superseded", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  element.comments = twoComments();
  // 実行・検証: 続けて呼ぶ
  const first = moveTo({ element, id: "c-1" });
  const second = moveTo({ element, id: "c-2" });
  expect(await Promise.all([first, second])).toEqual([false, true]);
  expect(document.activeElement).toBe(marksIn(element)[1]);
  // 実行・検証: 取り除く
  const removed = createComments();
  removed.comments = [comment()];
  const waiting = moveTo({ element: removed, id: "c-1" });
  removed.remove();
  expect(await waiting).toBe(false);
});

// 閉じた details の中のマーカーへ、開いてから移る（正常系）
test("test_focus_comment_when_closed", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  element.innerHTML = `<details><summary>外</summary><details><summary>中</summary><p>${TEXT}</p></details></details>`;
  element.comments = [comment()];
  // 実行・検証
  expect(await moveTo({ element, id: "c-1" })).toBe(true);
  expect(
    [...element.querySelectorAll("details")].map(({ open }) => open),
  ).toEqual([true, true]);
  expect(document.activeElement).toBe(marksIn(element)[0]);
});

// 移れない場合は、付け直しの前のフォーカスを戻す（異常系）
test("test_focus_comment_when_missing_with_focus", async () => {
  // 準備
  await loadElement();
  const element = createComments();
  element.comments = [comment()];
  await waitMarks({ element, count: 1 });
  marksIn(element)[0]?.focus();
  // 実行
  element.comments = [comment()];
  const moved = await moveTo({ element, id: "無い" });
  // 検証
  expect(moved).toBe(false);
  const [mark] = marksIn(element);
  expect(document.activeElement).toBe(mark);
  expect(mark?.hasAttribute("data-focused")).toBe(false);
});
