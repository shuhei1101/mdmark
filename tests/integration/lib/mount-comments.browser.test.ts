import { afterEach, expect, inject, test, vi } from "vitest";
import type { MdmarkCommentStore } from "../../../src/comments/spec.ts";
import type * as IndexModule from "../../../src/index.ts";
import type {
  MdmarkComment,
  MdmarkCommentsHandle,
} from "../../../src/index.ts";
import { unchecked } from "../../unchecked.ts";
import { preloadParts } from "../part-modules.ts";
import {
  commentOn,
  createKeepingStore,
  expectNoCommentButton,
  expectRangesMarked,
  RANGE_HTML,
  rangesIn,
  selectBetween,
} from "./comment-selection.ts";

type Built = typeof IndexModule;

const DOC_ID = "panel-setup";
const BODY = "手順の数を <b>3</b> にする";

/** `quote` が `導入の手順` のコメントを作る */
const comment = ({
  id,
  quote = "導入の手順",
}: {
  id: string;
  quote?: string;
}): MdmarkComment => {
  return { id, quote, prefix: "", suffix: "", body: `本文 ${id}` };
};

const elements: HTMLElement[] = [];
const handles: MdmarkCommentsHandle[] = [];
let stylesheetLoaded: Promise<void> | undefined;
let built: Promise<Built> | undefined;

/** ビルドした配布物のファイルを、テスト用の開発サーバーが配る URL にする */
const distUrl = (file: string): string => {
  return `/@fs${inject("builtRoot")}/dist/${file}`;
};

/** 部品のモジュールを 404 にして配る、ビルドした配布物のファイルの URL にする */
const blockedDistUrl = (file: string): string => {
  return `/fixtures/dist/blocked${inject("builtRoot")}/dist/${file}`;
};

/** ビルドした CSS を 1 度だけ読み込む */
const loadStylesheet = (): Promise<void> => {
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
  return stylesheetLoaded;
};

/** ビルドした JS を 1 度だけ読み込み、CSS と合わせて使用できる状態にする */
const loadBuilt = async (): Promise<Built> => {
  await loadStylesheet();
  built ??= import(/* @vite-ignore */ distUrl("index.js"));
  await preloadParts(["comments.js"]);
  return built;
};

/** `導入の手順を整える。` の段落を持つ、コメントを付けられる範囲の要素と、その外の段落をページに配置する */
const createHost = (): { el: HTMLElement; outside: HTMLElement } => {
  const el = document.createElement("div");
  el.innerHTML = "<p>導入の手順を整える。</p>";
  const outside = document.createElement("p");
  outside.textContent = "要素の外の段落";
  document.body.append(el, outside);
  elements.push(el, outside);
  return { el, outside };
};

/** 読み込みと保存の関数。`save` は受けた下書きに `id: "c1"` を追加して返却する */
const createStore = (loaded: MdmarkComment[] = []) => {
  return {
    load: vi.fn<MdmarkCommentStore["load"]>(() => Promise.resolve(loaded)),
    save: vi.fn(
      (target: {
        docId: string;
        comment: Omit<MdmarkComment, "id">;
      }): Promise<MdmarkComment> =>
        Promise.resolve({ id: "c1", ...target.comment }),
    ),
  };
};

/** コメントを付けられるようにし、後始末のために戻り値を記録する */
const mountCommentsTracked = async ({
  el,
  store,
}: {
  el: HTMLElement;
  store: MdmarkCommentStore;
}): Promise<MdmarkCommentsHandle> => {
  const { mountComments } = await loadBuilt();
  const handle = await mountComments({ el, store, docId: DOC_ID });
  handles.push(handle);
  return handle;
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
  const text = element.firstChild;
  if (!text) {
    throw new Error("選ぶ文字が無い");
  }
  const range = document.createRange();
  range.setStart(text, start);
  range.setEnd(text, end);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
};

/** 隠れていないコメントのボタンを返却する（無ければ `undefined`） */
const visibleButton = (): HTMLElement | undefined => {
  const button = document.querySelector<HTMLElement>(".mdmark-comment-add");
  return button && !button.hidden ? button : undefined;
};

/** 少し待つ（出ないことを確認する前に、選びの受け取りが動き終わるのを待つ） */
const settle = (): Promise<void> => {
  return new Promise((resolve) => setTimeout(resolve, 100));
};

/** 段落の文字を選び、ボタンを押して入力欄を開き、本文を記載する */
const openFormAndType = async ({
  el,
  body,
}: {
  el: Element;
  body: string;
}): Promise<Element> => {
  const paragraph = el.querySelector("p");
  if (!paragraph) {
    throw new Error("段落が無い");
  }
  select({ element: paragraph, start: 0, end: 5 });
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  visibleButton()?.click();
  const form = document.querySelector(".mdmark-comment-form");
  const field = form?.querySelector("textarea");
  if (!form || !field) {
    throw new Error("入力欄が開かない");
  }
  field.value = body;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  return form;
};

/** 入力欄の保存のボタンを押す */
const submit = (form: Element): void => {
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
  for (const handle of handles.splice(0)) {
    handle.destroy();
  }
  for (const el of elements.splice(0)) {
    el.remove();
  }
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
});

// 利用側の要素の中の文字を選んでコメントを保存し、マーカーを付け、片付ける（正常系）
test("test_normal", async () => {
  // 準備
  const { el, outside } = createHost();
  const store = createStore();
  const handle = await mountCommentsTracked({ el, store });
  // 検証
  expect(store.load).toHaveBeenCalledTimes(1);
  expect(store.load).toHaveBeenCalledWith({ docId: DOC_ID });
  // 実行
  select({ element: outside, start: 0, end: 3 });
  await settle();
  // 検証
  expect(visibleButton()).toBeUndefined();
  // 実行
  const form = await openFormAndType({ el, body: BODY });
  submit(form);
  // 検証
  await vi.waitFor(() => {
    expect(el.querySelector("mark.mdmark-comment-mark")).not.toBeNull();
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
  const mark = el.querySelector<HTMLElement>("mark.mdmark-comment-mark");
  expect(mark?.textContent).toBe("導入の手順");
  // 実行
  mark?.click();
  // 検証
  const bubble = document.querySelector(".mdmark-comment-bubble");
  expect(bubble?.querySelector(".mdmark-comment-body")?.textContent).toBe(BODY);
  expect(bubble?.querySelector("b")).toBeNull();
  // 実行
  handle.destroy();
  select({ element: el.querySelector("p") as Element, start: 0, end: 3 });
  await settle();
  // 検証
  expect(el.querySelector("mark")).toBeNull();
  expect(el.textContent).toBe("導入の手順を整える。");
  expect(visibleButton()).toBeUndefined();
});

// load が返却したコメントの箇所に、呼んだ時点でマーカーを付ける（正常系）
test("test_normal_when_loaded", async () => {
  // 準備
  const { el } = createHost();
  const store = createStore([
    comment({ id: "c1" }),
    comment({ id: "c2", quote: "無い文字" }),
  ]);
  // 実行
  await mountCommentsTracked({ el, store });
  // 検証
  expect(el.querySelector("mark.mdmark-comment-mark")?.textContent).toBe(
    "導入の手順",
  );
  const orphans = el.querySelector(".mdmark-comment-orphans");
  expect(orphans?.textContent).toContain("無い文字");
  expect(el.querySelectorAll("mark.mdmark-comment-mark")).toHaveLength(1);
});

// save が reject すると、入力欄と本文を残して通知を出し、マーカーを付けない（異常系）
test("test_error_when_save_rejected", async () => {
  // 準備
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const { el } = createHost();
  const store = createStore();
  store.save.mockRejectedValue(new Error("network"));
  await mountCommentsTracked({ el, store });
  const form = await openFormAndType({ el, body: BODY });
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
  expect(el.querySelector("mark")).toBeNull();
  expect(spy).toHaveBeenCalledTimes(1);
  expect(loggedText(spy)).toContain("save");
  expect(loggedText(spy)).toContain(DOC_ID);
  expect(loggedText(spy)).toContain("network");
});

// load が reject すると、マーカーを付けずに解決し、新しいコメントは付けられる（異常系）
test("test_error_when_load_rejected", async () => {
  // 準備
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const { el } = createHost();
  const store = createStore();
  store.load.mockRejectedValue(new Error("network"));
  // 実行
  await mountCommentsTracked({ el, store });
  // 検証
  expect(el.querySelector("mark")).toBeNull();
  expect(spy).toHaveBeenCalledTimes(1);
  expect(loggedText(spy)).toContain("load");
  expect(loggedText(spy)).toContain(DOC_ID);
  expect(loggedText(spy)).toContain("network");
  // 実行
  const form = await openFormAndType({ el, body: BODY });
  submit(form);
  // 検証
  await vi.waitFor(() => {
    expect(el.querySelector("mark.mdmark-comment-mark")).not.toBeNull();
  });
  expect(store.save).toHaveBeenCalledTimes(1);
});

// store が save を持たないとき、docId が空のとき、matchIgnore が文字列でないときに、el を書き換えずに TypeError を投げる（異常系）
test("test_error_when_arguments_invalid", async () => {
  // 準備
  const { mountComments } = await loadBuilt();
  const { el } = createHost();
  const before = el.innerHTML;
  const loadOnly = { load: vi.fn(() => Promise.resolve([])) };
  const store = createStore();
  // 実行・検証
  expect(() =>
    mountComments({ el, store: unchecked<never>(loadOnly), docId: DOC_ID }),
  ).toThrow(TypeError);
  expect(() =>
    mountComments({ el, store: unchecked<never>(loadOnly), docId: DOC_ID }),
  ).toThrow("store");
  expect(() => mountComments({ el, store, docId: "" })).toThrow(TypeError);
  expect(() => mountComments({ el, store, docId: "" })).toThrow("docId");
  expect(() =>
    mountComments({
      el,
      store,
      docId: DOC_ID,
      matchIgnore: unchecked<never>(1),
    }),
  ).toThrow(TypeError);
  expect(() =>
    mountComments({
      el,
      store,
      docId: DOC_ID,
      matchIgnore: unchecked<never>(1),
    }),
  ).toThrow("matchIgnore");
  expect(loadOnly.load).not.toHaveBeenCalled();
  expect(store.load).not.toHaveBeenCalled();
  expect(el.innerHTML).toBe(before);
});

// コメントの部品のモジュールを読み込めないと、el を書き換えずに reject する（異常系）
test("test_error_when_module_unavailable", async () => {
  // 準備
  await loadStylesheet();
  const blocked: Built = unchecked(
    await import(/* @vite-ignore */ blockedDistUrl("index.js")),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { el } = createHost();
  const before = el.innerHTML;
  const store = createStore();
  // 実行
  const mounting = blocked.mountComments({ el, store, docId: DOC_ID });
  // 検証
  await expect(mounting).rejects.toBeDefined();
  expect(store.load).not.toHaveBeenCalled();
  expect(el.innerHTML).toBe(before);
  // 実行
  select({ element: el.querySelector("p") as Element, start: 0, end: 5 });
  await settle();
  // 検証
  expect(visibleButton()).toBeUndefined();
});

/** 表のセルと表の幅と高さを、行ごとに並べる */
const tableBoxes = (table: HTMLTableElement): string[] => {
  const size = (element: Element) => {
    const { width, height } = element.getBoundingClientRect();
    return `${String(width)}x${String(height)}`;
  };
  return [
    size(table),
    ...[...table.rows].flatMap((row) => [...row.cells].map(size)),
  ];
};

// 表のセルの文字を選んでコメントのボタンを出しても、セルと表の幅と高さを変えない（正常系）
test("test_normal_when_table_cell_selected", async () => {
  // 準備
  const el = document.createElement("div");
  el.innerHTML =
    "<table><thead><tr><th>名前</th><th>説明</th></tr></thead><tbody><tr><td>導入の手順</td><td>手順を整える</td></tr></tbody></table>";
  document.body.append(el);
  elements.push(el);
  await mountCommentsTracked({ el, store: createStore() });
  const table = el.querySelector("table");
  const cell = el.querySelector("td");
  if (!table || !cell) {
    throw new Error("表が無い");
  }
  const before = tableBoxes(table);
  // 実行
  select({ element: cell, start: 0, end: 2 });
  // 検証
  await vi.waitFor(() => {
    expect(visibleButton()).toBeDefined();
  });
  expect(tableBoxes(table)).toEqual(before);
  // 実行
  window.getSelection()?.removeAllRanges();
  // 検証
  await vi.waitFor(() => {
    expect(visibleButton()).toBeUndefined();
  });
  expect(tableBoxes(table)).toEqual(before);
});

/** `手順を整える。` と `導入の 手順を「整える」。` の段落を持つ要素をページに配置する */
const createMatchHost = (): HTMLElement => {
  const el = document.createElement("div");
  el.innerHTML = "<p>手順を整える。</p><p>導入の 手順を「整える」。</p>";
  document.body.append(el);
  elements.push(el);
  return el;
};

// opts.matchIgnore を指定すると、空白と指定した文字を除外して比べ、同じ文が複数ある本文で正しい箇所にマーカーを付ける（正常系（空白と指定した文字を除外して比べる））
test("test_normal_when_match_ignored", async () => {
  // 準備
  const { mountComments } = await loadBuilt();
  const loaded: MdmarkComment[] = [
    { id: "c1", quote: "手順", prefix: "導入の", suffix: "を整える", body: "" },
    { id: "c2", quote: "「」", prefix: "", suffix: "", body: "" },
  ];
  const ignored = createMatchHost();
  const plain = createMatchHost();
  // 実行
  handles.push(
    await mountComments({
      el: ignored,
      store: createStore(loaded),
      docId: DOC_ID,
      matchIgnore: "「」",
    }),
    await mountComments({
      el: plain,
      store: createStore(loaded),
      docId: DOC_ID,
    }),
  );
  // 検証
  const [firstP, secondP] = ignored.querySelectorAll(":scope > p");
  expect(firstP?.querySelector("mark")).toBeNull();
  expect(secondP?.querySelector("mark.mdmark-comment-mark")?.textContent).toBe(
    "手順",
  );
  expect(ignored.querySelectorAll("mark.mdmark-comment-mark")).toHaveLength(1);
  const ignoredOrphans = ignored.querySelector(".mdmark-comment-orphans");
  expect(ignoredOrphans?.textContent).toContain("箇所が見つからないコメント");
  expect(ignoredOrphans?.textContent).toContain("「」");
  expect(plain.querySelector("mark")).toBeNull();
  const plainOrphans = plain.querySelector(".mdmark-comment-orphans");
  expect(plainOrphans?.textContent).toContain("手順");
  expect(plainOrphans?.textContent).toContain("「」");
  for (const el of [ignored, plain]) {
    expect(
      [...el.querySelectorAll(":scope > p")].map((p) => p.textContent),
    ).toEqual(["手順を整える。", "導入の 手順を「整える」。"]);
  }
});

/** Markdown のコメントの本文 */
const MARKDOWN_BODY = "**3 つ**にする <b>x</b>\n\n- [例](https://example.com/)";

// 吹き出しと一覧の本文を、mount で描いた文書のコメントと同じ Markdown の表示で出す（正常系（Markdown のコメントの本文））
test("test_normal_when_comment_markdown_body", async () => {
  // 準備
  const { mount } = await loadBuilt();
  const store = createStore([
    { ...comment({ id: "c1" }), body: MARKDOWN_BODY },
    { ...comment({ id: "c2", quote: "古い手順" }), body: MARKDOWN_BODY },
  ]);
  const { el } = createHost();
  const drawn = document.createElement("div");
  document.body.append(drawn);
  elements.push(drawn);
  /** 吹き出しを開いて、吹き出しと一覧の本文の HTML を読む */
  const readBodies = async (root: HTMLElement): Promise<string[]> => {
    const mark = await vi.waitFor(() => {
      const found = root.querySelector<HTMLElement>("mark.mdmark-comment-mark");
      if (!found) {
        throw new Error("マーカーが無い");
      }
      return found;
    });
    mark.click();
    const bodies = [".mdmark-comment-bubble", ".mdmark-comment-orphans"].map(
      (selector) => {
        const body = document.querySelector(`${selector} .mdmark-comment-body`);
        return body?.innerHTML ?? "";
      },
    );
    return bodies;
  };
  // 実行
  const handle = await mountCommentsTracked({ el, store });
  const own = await readBodies(el);
  // 検証
  for (const html of own) {
    const body = document.createElement("div");
    body.innerHTML = html;
    expect(body.querySelector("strong")?.textContent).toBe("3 つ");
    expect(
      body.querySelector('[role="listitem"] a')?.getAttribute("href"),
    ).toBe("https://example.com/");
    expect(body.textContent).toContain("<b>x</b>");
    expect(body.querySelector("b")).toBeNull();
  }
  // 実行・検証: destroy の後は残らない
  handle.destroy();
  expect(document.querySelector(".mdmark-comment-bubble")).toBeNull();
  expect(document.querySelector(".mdmark-comment-orphans")).toBeNull();
  // 実行・検証: mount の同じコメントと同じ HTML
  const document_ = mount({
    el: drawn,
    markdown: "導入の手順を整える。\n",
    config: { features: { comments: true } },
    docId: DOC_ID,
    commentStore: store,
  });
  await vi.waitFor(() => {
    expect(drawn.querySelector(".mdmark-comment-orphans")).not.toBeNull();
  });
  expect(await readBodies(drawn)).toEqual(own);
  document_.destroy();
});

// 利用側の要素でも、コード・複数のブロック・マーカーの中から始まる文字に付け、片付けると元の HTML に戻す（正常系（コード・複数のブロック・重なる範囲にコメントを付ける））
test("test_normal_when_comment_range_extended", async () => {
  // 準備
  const { el } = createHost();
  el.innerHTML = `${RANGE_HTML}<p>前の文字<button type="button">押す</button></p>`;
  const before = el.innerHTML;
  const store = createKeepingStore();
  const handle = await mountCommentsTracked({ el, store });
  // 実行: 4 通りの文字を選んで保存する
  for (const [index, { from, to, body, texts }] of rangesIn(el).entries()) {
    await commentOn({ from, to, body });
    // 検証
    expect(store.save).toHaveBeenCalledTimes(index + 1);
    const quote = store.saved[index]?.quote ?? "";
    for (const text of texts) {
      expect(quote, body).toContain(text);
    }
  }
  expectRangesMarked(el);
  // 実行・検証: ボタンの文字を選ぶ
  const button = el.querySelector("p > button") as Element;
  selectBetween({
    from: { element: button, text: "押す" },
    to: { element: button, text: "押す" },
  });
  await expectNoCommentButton("button の文字");
  // 実行・検証: 片付けて、もう一度付ける
  handle.destroy();
  expect(el.innerHTML).toBe(before);
  const again = await mountCommentsTracked({ el, store });
  expectRangesMarked(el);
  again.destroy();
  expect(el.innerHTML).toBe(before);
});
