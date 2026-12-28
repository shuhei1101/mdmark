import { afterEach, expect, test, vi } from "vitest";
import type {
  DiffHtmlRenderer,
  DiffMarkdownRenderer,
} from "../../../../src/diff/panel.ts";
import type { DiffRevision, DiffSource } from "../../../../src/diff/source.ts";
import { paramDefinitionOf } from "../../../definitions.ts";
import {
  createRoot as createDocumentRoot,
  removeRoots,
} from "../../helpers/dom.ts";
import { paramsOf, paramText } from "../../helpers/params.ts";

/** 差分を付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPanel = () => import("../../../../src/diff/panel.ts");

/** セクションの操作を読み込む（H1 のセクションの中の差分を確認する） */
const loadSections = () =>
  import("../../../../src/section/section.interact.ts");

/** 通知ブロックの処理を読み込む（差分の通知ブロックを期待値にする） */
const loadNotice = () => import("../../../../src/shared/notice.part.ts");

// 差分を開いている間に隠した要素に付ける属性
const HIDDEN_ATTRIBUTE = "data-mdmark-diff-hidden";

// 新しい順に並べた 3 つのリビジョン
const REVISIONS: DiffRevision[] = [
  { id: "r3", at: "2026-10-20T02:05:00Z", label: "追加する" },
  { id: "r2", at: "2026-10-19T07:40:00Z", label: "件数を修正する" },
  { id: "r1", at: "2026-10-18T00:12:00Z", label: "初版" },
];

// リビジョンごとの本文
const CONTENTS: Record<string, string> = {
  r1: "# ガイド\n差分を色分けして読み込む。\n",
  r2: "# ガイド\n変更を色分けして読み込む。\n",
  r3: "# ガイド\n変更を色分けして読み込む。\n追加する行\n",
};

/** `content` が受けた引数 */
type ContentCall = { docId: string; revisionId: string };

/** 呼ばれた引数を記録する取り出し元 */
type RecordingSource = DiffSource & {
  revisionsCalls: string[];
  contentCalls: ContentCall[];
};

/** 呼ばれた引数を記録し、本文をすぐに返却する取り出し元を作る */
const createSource = ({
  override = {},
  revisions = REVISIONS,
}: {
  override?: Partial<DiffSource>;
  revisions?: DiffRevision[];
} = {}): RecordingSource => {
  const revisionsCalls: string[] = [];
  const contentCalls: ContentCall[] = [];
  return {
    revisionsCalls,
    contentCalls,
    revisions: (docId) => {
      revisionsCalls.push(docId);
      return Promise.resolve(revisions);
    },
    content: (target) => {
      contentCalls.push(target);
      return Promise.resolve(CONTENTS[target.revisionId] ?? "");
    },
    ...override,
  };
};

const roots: HTMLElement[] = [];
const detaches: (() => void)[] = [];

/** 見出しと段落を描いた、描く先の要素をページに配置する */
const createRoot = (): HTMLElement => {
  const root = document.createElement("div");
  root.className = "mdmark";
  root.innerHTML = "<h1>ガイド</h1><p>段落</p>";
  document.body.append(root);
  roots.push(root);
  return root;
};

/** 差分を付け、後始末のために削除する関数を記録する */
const attachTracked = async ({
  root,
  source,
  renderHtml = (html) => ({ html, attach: () => () => {} }),
}: {
  root: HTMLElement;
  source: DiffSource;
  renderHtml?: DiffHtmlRenderer;
}): Promise<() => void> => {
  const { attachDiff } = await loadPanel();
  const detach = attachDiff({ root, source, docId: "guide", renderHtml });
  detaches.push(detach);
  return detach;
};

/** 「変更表示」のボタンを押す */
const clickToggle = (root: HTMLElement): void => {
  const toggle = root.querySelector<HTMLButtonElement>(".mdmark-diff-toggle");
  if (toggle === null) {
    throw new Error("変更表示のボタンが無い");
  }
  toggle.click();
};

/** `ラベルの文字` を持つ label が指す select を返却する */
const findSelect = ({
  root,
  labelText,
}: {
  root: HTMLElement;
  labelText: string;
}): HTMLSelectElement => {
  const label = [...root.querySelectorAll("label")].find(
    (candidate) => candidate.textContent.trim() === labelText,
  );
  const select = label && root.querySelector(`#${CSS.escape(label.htmlFor)}`);
  if (!(select instanceof HTMLSelectElement)) {
    throw new Error(`select が無い: ${labelText}`);
  }
  return select;
};

/** 差分の行の文字を、上から順に返却する */
const lineTexts = (root: HTMLElement): string[] => {
  return [...root.querySelectorAll(".mdmark-diff-line")].map(
    (line) => line.textContent,
  );
};

/** 保留した `content` の呼び出し */
type Pending = { revisionId: string; resolve: (text: string) => void };

/** `content` が結果を返却するのを保留して、呼ばれた順に記録する取り出し元を作る */
const createPendingSource = (): { source: DiffSource; pending: Pending[] } => {
  const pending: Pending[] = [];
  const source: DiffSource = {
    revisions: () => Promise.resolve(REVISIONS),
    content: ({ revisionId }) =>
      new Promise<string>((resolve) => {
        pending.push({ revisionId, resolve });
      }),
  };
  return { source, pending };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const detach of detaches.splice(0)) {
    detach();
  }
  for (const root of roots.splice(0)) {
    root.remove();
  }
  removeRoots();
  for (const band of document.querySelectorAll(".mdmark-diff-minimap")) {
    band.remove();
  }
});

// 開くと一覧と 2 つの本文を取り出して差分を描く（正常系）
test("test_attach_diff", async () => {
  // 準備
  const root = createRoot();
  const source = createSource();
  // 実行
  await attachTracked({ root, source });
  expect(source.revisionsCalls).toEqual([]);
  clickToggle(root);
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector(".mdmark-diff-line")).not.toBeNull();
  });
  expect(source.revisionsCalls).toEqual(["guide"]);
  expect(source.contentCalls.map((call) => call.revisionId).sort()).toEqual([
    "r2",
    "r3",
  ]);
  expect(source.contentCalls.every((call) => call.docId === "guide")).toBe(
    true,
  );
  expect(root.querySelector("p")?.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(true);
  expect(root.querySelector("h1")?.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(false);
});

// 前をもう一度選ぶと後の選択を修正して再描画する（正常系）
test("test_attach_diff_when_reselected", async () => {
  // 準備
  const root = createRoot();
  const source = createSource();
  await attachTracked({ root, source });
  clickToggle(root);
  await vi.waitFor(() => {
    expect(root.querySelector(".mdmark-diff-line")).not.toBeNull();
  });
  source.contentCalls.length = 0;
  // 実行
  const before = findSelect({ root, labelText: "前のリビジョン" });
  before.value = "r1";
  before.dispatchEvent(new Event("change", { bubbles: true }));
  // 検証
  await vi.waitFor(() => {
    expect(source.contentCalls.map((call) => call.revisionId).sort()).toEqual([
      "r1",
      "r3",
    ]);
  });
  const after = findSelect({ root, labelText: "後のリビジョン" });
  const r1 = [...after.options].find((option) => option.value === "r1");
  expect(r1?.disabled).toBe(true);
});

// 待つ間にもう一度選ぶと、前の待ちの結果を描かない（正常系）
test("test_attach_diff_when_stale", async () => {
  // 準備
  const root = createRoot();
  const { source, pending } = createPendingSource();
  await attachTracked({ root, source });
  clickToggle(root);
  await vi.waitFor(() => {
    expect(pending).toHaveLength(2);
  });
  const first = [...pending];
  // 実行: 1 回目の本文を返却しないままもう一度選び、2 回目を先に返却する
  const before = findSelect({ root, labelText: "前のリビジョン" });
  before.value = "r1";
  before.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() => {
    expect(pending).toHaveLength(4);
  });
  for (const call of pending.slice(2)) {
    call.resolve(CONTENTS[call.revisionId] ?? "");
  }
  await vi.waitFor(() => {
    expect(lineTexts(root).some((text) => text.includes("差分"))).toBe(true);
  });
  const settled = lineTexts(root);
  for (const call of first) {
    call.resolve(CONTENTS[call.revisionId] ?? "");
  }
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
  await new Promise((resolve) => setTimeout(resolve, 50));
  // 検証
  expect(lineTexts(root)).toEqual(settled);
});

// 待ちが 1 秒・2 秒を過ぎると読み込み中と回る表示を出す（正常系）
test("test_attach_diff_when_loading", async () => {
  // 準備
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const root = createRoot();
  const source = createSource({
    override: {
      revisions: () => new Promise<DiffRevision[]>(() => {}),
    },
  });
  await attachTracked({ root, source });
  // 実行
  clickToggle(root);
  await vi.advanceTimersByTimeAsync(500);
  const early = root.textContent;
  await vi.advanceTimersByTimeAsync(600);
  const afterOneSecond = root.textContent;
  const spinnerAtOneSecond = root.querySelector(".mdmark-diff-spinner");
  await vi.advanceTimersByTimeAsync(1000);
  const spinner = root.querySelector(".mdmark-diff-spinner");
  // 検証
  expect(early).not.toContain("変更を読み込んでいます");
  expect(afterOneSecond).toContain("変更を読み込んでいます");
  expect(spinnerAtOneSecond).toBeNull();
  expect(spinner).not.toBeNull();
  expect(spinner?.getAttribute("aria-hidden")).toBe("true");
});

// 一覧を取り出せないと通知ブロックを出す（異常系）
test("test_attach_diff_when_revisions_rejected", async () => {
  // 準備
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const { renderNotice } = await loadNotice();
  const error = new Error("一覧を返却できない");
  const root = createRoot();
  const source = createSource({
    override: {
      revisions: () => Promise.reject(error),
    },
  });
  await attachTracked({ root, source });
  // 実行
  clickToggle(root);
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector(".mdmark-notice")).not.toBeNull();
  });
  expect(root.innerHTML).toContain(
    renderNotice({ name: "guide", source: "diff-revisions" }),
  );
  const args = consoleError.mock.calls.flat();
  expect(args).toContain(error);
  expect(args.some((arg) => String(arg).includes("revisions"))).toBe(true);
  expect(args.some((arg) => String(arg).includes("guide"))).toBe(true);
  expect(source.contentCalls).toEqual([]);
});

// 本文を取り出せないと選択を残して通知ブロックを出す（異常系）
test("test_attach_diff_when_content_rejected", async () => {
  // 準備
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const { renderNotice } = await loadNotice();
  const error = new Error("本文を返却できない");
  const root = createRoot();
  const source = createSource({
    override: {
      content: ({ revisionId }) => {
        if (revisionId === "r2") {
          return Promise.reject(error);
        }
        return Promise.resolve(CONTENTS[revisionId] ?? "");
      },
    },
  });
  await attachTracked({ root, source });
  // 実行
  clickToggle(root);
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector(".mdmark-notice")).not.toBeNull();
  });
  expect(root.innerHTML).toContain(
    renderNotice({
      name: "2026/10/19 16:40 件数を修正する",
      source: "diff-content",
    }),
  );
  expect(root.querySelector("select")).not.toBeNull();
  expect(root.querySelector(".mdmark-diff-line")).toBeNull();
  const args = consoleError.mock.calls.flat();
  expect(args).toContain(error);
  expect(args.some((arg) => String(arg).includes("content"))).toBe(true);
  expect(args.some((arg) => String(arg).includes("r2"))).toBe(true);
});

// 削除すると配置した要素を取り除き、本文を戻す（正常系）
test("test_attach_diff_when_detached", async () => {
  // 準備
  const root = createRoot();
  const source = createSource();
  const detach = await attachTracked({ root, source });
  clickToggle(root);
  await vi.waitFor(() => {
    expect(root.querySelector(".mdmark-diff-line")).not.toBeNull();
  });
  // 実行
  detach();
  // 検証
  expect(root.querySelector(".mdmark-diff-toggle")).toBeNull();
  expect(root.querySelector(".mdmark-diff")).toBeNull();
  expect(root.querySelector(".mdmark-diff-line")).toBeNull();
  expect(root.querySelector("p")?.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(false);
  expect(document.querySelector(".mdmark-diff-minimap")).toBeNull();
});

// H1 のセクションでは見出しとセクションの中身の間に配置し、開いている間は右側の目次も隠し、閉じてもセクションの開閉を変えない（正常系）
test("test_attach_diff_when_h1_section", async () => {
  // 準備
  const { attachSections } = await loadSections();
  const { attachDiff } = await loadPanel();
  const { root } = createDocumentRoot(
    [
      "# 手引き",
      "",
      "手引きの段落",
      "",
      "## 導入",
      "",
      '<!-- section: {"open": false} -->',
      "",
      "導入の段落",
      "",
    ].join("\n"),
  );
  detaches.push(attachSections({ root, sections: true, rowDetails: true }));
  const aside = document.createElement("aside");
  document.body.append(aside);
  roots.push(aside);
  const source = createSource({ override: {}, revisions: REVISIONS.slice(1) });
  detaches.push(
    attachDiff({
      root,
      source,
      docId: "guide",
      renderHtml: (html) => ({ html, attach: () => () => {} }),
      hideWith: [aside],
    }),
  );
  const toggle = root.querySelector<HTMLButtonElement>(".mdmark-diff-toggle");
  const h1 = root.querySelector("h1");
  const outer = root.querySelector<HTMLElement>('[id="section-手引き"]');
  const inner = root.querySelector<HTMLElement>('[id="section-導入"]');
  if (toggle === null || h1 === null || outer === null || inner === null) {
    throw new Error("見出し・ボタン・セクションの中身のどれかが無い");
  }
  // 実行
  toggle.click();
  // 検証
  expect(h1.compareDocumentPosition(toggle)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(toggle.compareDocumentPosition(outer)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(outer.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(true);
  expect(aside.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(true);
  toggle.click();
  expect(outer.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(false);
  expect(aside.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(false);
  expect(inner.getAttribute("hidden")).toBe("until-found");
});

// もう一度選んだ本文の待ちが 1 秒・2 秒を過ぎると、前の差分に替えて読み込み中と回る表示を出す（正常系）
test("test_attach_diff_when_content_loading", async () => {
  // 準備
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const root = createRoot();
  const source = createSource({
    override: {
      content: ({ revisionId }) =>
        revisionId === "r1"
          ? new Promise<string>(() => {})
          : Promise.resolve(CONTENTS[revisionId] ?? ""),
    },
  });
  await attachTracked({ root, source });
  clickToggle(root);
  await vi.advanceTimersByTimeAsync(0);
  expect(root.querySelector(".mdmark-diff-line")).not.toBeNull();
  // 実行: 前の欄で、本文を返却しない r1 を選ぶ
  const before = findSelect({ root, labelText: "前のリビジョン" });
  before.value = "r1";
  before.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.advanceTimersByTimeAsync(500);
  const early = root.querySelector(".mdmark-diff-line");
  await vi.advanceTimersByTimeAsync(600);
  const afterOneSecond = root.querySelector(".mdmark-diff-result")?.textContent;
  const lineAtOneSecond = root.querySelector(".mdmark-diff-line");
  const spinnerAtOneSecond = root.querySelector(".mdmark-diff-spinner");
  await vi.advanceTimersByTimeAsync(1000);
  const spinner = root.querySelector(".mdmark-diff-spinner");
  // 検証
  expect(early).not.toBeNull();
  expect(afterOneSecond).toContain("変更を読み込んでいます");
  expect(lineAtOneSecond).toBeNull();
  expect(spinnerAtOneSecond).toBeNull();
  expect(root.querySelector(".mdmark-diff-summary")?.textContent).toBe("");
  expect(spinner?.getAttribute("aria-hidden")).toBe("true");
  expect(root.querySelector("select")).not.toBeNull();
});

/** 埋め込んだ HTML の範囲を 1 つ持つ本文。表のセルの件数を引数で変える */
const tableDocument = (count: number): string => {
  return `# ガイド\n<!-- html -->\n\`\`\`html\n<table><tr><td>${String(count)}</td></tr></table>\n\`\`\`\n<!-- /html -->\n`;
};

// プレビューの前と後に操作を付け、再選択と閉じるで削除する（正常系）
test("test_attach_diff_when_preview_attached", async () => {
  // 準備
  const contents: Record<string, string> = {
    r3: tableDocument(150),
    r2: tableDocument(120),
    r1: tableDocument(100),
  };
  const source = createSource({
    override: {
      content: ({ revisionId }) => Promise.resolve(contents[revisionId] ?? ""),
    },
  });
  const attached: HTMLElement[] = [];
  const detached: HTMLElement[] = [];
  const root = createRoot();
  await attachTracked({
    root,
    source,
    renderHtml: (html) => ({
      html,
      attach: (element) => {
        attached.push(element);
        return () => {
          detached.push(element);
        };
      },
    }),
  });
  // 実行: 開く
  clickToggle(root);
  await vi.waitFor(() => {
    expect(attached).toHaveLength(2);
  });
  // 検証: 前と後のプレビューの中身に 1 回ずつ付き、まだ削除されていない
  const sides = root.querySelectorAll(".mdmark-diff-side");
  expect(sides).toHaveLength(2);
  expect(attached.every((element) => root.contains(element))).toBe(true);
  expect(sides[0]?.contains(attached[0] ?? null)).toBe(true);
  expect(sides[1]?.contains(attached[1] ?? null)).toBe(true);
  expect(detached).toHaveLength(0);
  // 実行: 前をもう一度選ぶ
  const before = findSelect({ root, labelText: "前のリビジョン" });
  before.value = "r1";
  before.dispatchEvent(new Event("change", { bubbles: true }));
  // 検証: 前の 2 つが削除され、新しい 2 つが付く
  await vi.waitFor(() => {
    expect(attached).toHaveLength(4);
  });
  expect(detached).toEqual(attached.slice(0, 2));
  // 実行: 閉じる
  clickToggle(root);
  // 検証: 全て削除される
  expect(detached).toHaveLength(4);
});

// id と、それを指す属性に頭を付ける（正常系）
test("test_scope_ids", async () => {
  // 準備
  const { scopeIds } = await loadPanel();
  const root = document.createElement("div");
  root.innerHTML =
    '<figure><figcaption id="d-1-title">タイトル</figcaption><div aria-labelledby="d-1-title" aria-describedby="outside"><svg><line marker-end="url(#d-1-arrow)"></line><marker id="d-1-arrow"></marker></svg></div></figure>';
  document.body.append(root);
  roots.push(root);
  // 実行
  scopeIds({ root, prefix: "p-1-before-" });
  // 検証
  expect(root.querySelector("figcaption")?.id).toBe("p-1-before-d-1-title");
  expect(root.querySelector("marker")?.id).toBe("p-1-before-d-1-arrow");
  const labelled = root.querySelector("div");
  expect(labelled?.getAttribute("aria-labelledby")).toBe(
    "p-1-before-d-1-title",
  );
  expect(labelled?.getAttribute("aria-describedby")).toBe("outside");
  expect(root.querySelector("line")?.getAttribute("marker-end")).toBe(
    "url(#p-1-before-d-1-arrow)",
  );
});

// open では配置した時点で開き、押すと閉じる（正常系）
test("test_attach_diff_when_open", async () => {
  // 準備
  const root = createRoot();
  const source = createSource({ override: {}, revisions: REVISIONS.slice(1) });
  const { attachDiff } = await loadPanel();
  // 実行: 押さずに、配置した時点で開く
  const detach = attachDiff({
    root,
    source,
    docId: "guide",
    renderHtml: (html) => ({ html, attach: () => () => {} }),
    open: true,
  });
  detaches.push(detach);
  // 検証: 押す前に取り出し元が呼ばれ、開いた状態で差分が出る
  await vi.waitFor(() => {
    expect(root.querySelector(".mdmark-diff-line")).not.toBeNull();
  });
  expect(source.revisionsCalls).toEqual(["guide"]);
  expect(source.contentCalls.map((call) => call.revisionId).sort()).toEqual([
    "r1",
    "r2",
  ]);
  const toggle = root.querySelector(".mdmark-diff-toggle");
  expect(toggle?.getAttribute("aria-expanded")).toBe("true");
  expect(root.querySelector("p")?.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(true);
  // 実行: 押すと閉じる
  clickToggle(root);
  // 検証
  expect(toggle?.getAttribute("aria-expanded")).toBe("false");
  expect(root.querySelector("p")?.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(false);
});

/** Markdown の行ごとに、元の行番号を持つ見出し（`id` 付き）か段落の HTML にする偽物の描き方 */
const fakeRenderMarkdown = (markdown: string): string =>
  markdown
    .split("\n")
    .map((...[line, index]) =>
      line === ""
        ? ""
        : line.startsWith("# ")
          ? `<h1 id="heading-${String(index)}" data-source-line="${String(index)}">${line.slice(2)}</h1>`
          : `<p data-source-line="${String(index)}">${line}</p>`,
    )
    .join("");

/** `fakeRenderMarkdown` で描き、操作を付けない関数の組 */
const fakeMarkdownRenderer: DiffMarkdownRenderer = {
  render: (markdown) => ({
    html: fakeRenderMarkdown(markdown),
    features: {},
    paramDefinitions: [],
  }),
  attach: () => () => {},
};

// controls が false なら、ボタンと選択を配置せずに配置した時点で差分を描く（正常系）
test("test_attach_diff_when_controls_hidden", async () => {
  // 準備
  const root = createRoot();
  const source = createSource();
  const { attachDiff } = await loadPanel();
  // 実行
  const detach = attachDiff({
    root,
    source,
    docId: "guide",
    renderHtml: (html) => ({ html, attach: () => () => {} }),
    markdownRenderer: fakeMarkdownRenderer,
    controls: false,
  });
  detaches.push(detach);
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector(".mdmark-diff-line")).not.toBeNull();
  });
  expect(root.querySelector(".mdmark-diff-toggle")).toBeNull();
  expect(root.querySelector("select")).toBeNull();
  expect(source.contentCalls.map((call) => call.revisionId).sort()).toEqual([
    "r2",
    "r3",
  ]);
  expect(root.querySelector("p")?.hasAttribute(HIDDEN_ATTRIBUTE)).toBe(true);
});

// layout が side-by-side なら、行の代わりに左右に並べる差分を描く（正常系）
test("test_attach_diff_when_side_by_side", async () => {
  // 準備: 本文の見出しは、偽物の描き方の見出しと同じ `id` を持つ
  const root = createRoot();
  root.querySelector("h1")?.setAttribute("id", "heading-0");
  const source = createSource({ override: {}, revisions: REVISIONS.slice(1) });
  const { attachDiff } = await loadPanel();
  // 実行
  const detach = attachDiff({
    root,
    source,
    docId: "guide",
    renderHtml: (html) => ({ html, attach: () => () => {} }),
    markdownRenderer: fakeMarkdownRenderer,
    controls: false,
    layout: "side-by-side",
  });
  detaches.push(detach);
  // 検証
  await vi.waitFor(() => {
    expect(root.querySelector("div.mdmark-diff-pair")).not.toBeNull();
  });
  expect(root.querySelector("div.mdmark-diff-pair-stacked")).not.toBeNull();
  expect(root.querySelector(".mdmark-diff-line")).toBeNull();
  expect(document.querySelector(".mdmark-diff-minimap")).toBeNull();
  const panelId =
    root.querySelector(".mdmark-diff[id^='mdmark-diff-panel-']")?.id ?? "";
  expect(panelId).not.toBe("");
  const stackedIds = [
    ...root.querySelectorAll("div.mdmark-diff-pair-stacked [id]"),
  ].map((element) => element.id);
  expect(stackedIds.length).toBeGreaterThan(0);
  for (const id of stackedIds) {
    expect(id.startsWith(`${panelId}-stacked-`)).toBe(true);
  }
  for (const [side, column] of [
    ...root.querySelectorAll(".mdmark-diff-pair-col"),
  ].entries()) {
    const ids = [...column.querySelectorAll(".mdmark-diff-pair-cell [id]")].map(
      (element) => element.id,
    );
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(
        id.startsWith(`${panelId}-${side === 0 ? "before" : "after"}-`),
      ).toBe(true);
    }
  }
  const allIds = [...document.querySelectorAll("[id]")].map(
    (element) => element.id,
  );
  expect(new Set(allIds).size).toBe(allIds.length);
});

// 左右に並べる本文の動画の読み込みと自動再生を遅らせ、自分で操作を付ける範囲にする（正常系）
test("test_attach_diff_when_side_by_side_media", async () => {
  // 準備
  const root = createRoot();
  const source = createSource({
    override: {
      content: ({ revisionId }) =>
        Promise.resolve(`${revisionId === "r2" ? "後" : "前"}の段落\n動画`),
    },
    revisions: REVISIONS.slice(1),
  });
  /** 1 行目を段落、2 行目を自動再生の動画の図にする偽物の描き方 */
  const renderMarkdown = (markdown: string): string =>
    `<p data-source-line="0">${markdown.split("\n")[0] ?? ""}</p><figure class="mdmark-figure mdmark-media" data-source-line="1"><video src="a.mp4" controls autoplay muted preload="metadata"></video></figure>`;
  const attached: { name: string; separate: boolean }[] = [];
  const { attachDiff } = await loadPanel();
  // 実行
  detaches.push(
    attachDiff({
      root,
      source,
      docId: "guide",
      renderHtml: (html) => ({ html, attach: () => () => {} }),
      markdownRenderer: {
        render: (markdown) => ({
          html: renderMarkdown(markdown),
          features: { media: true },
          paramDefinitions: [],
        }),
        attach: ({ root: layout }) => {
          attached.push({
            name: layout.className,
            separate: layout.hasAttribute("data-mdmark-separate-range"),
          });
          return () => {};
        },
      },
      controls: false,
      layout: "side-by-side",
    }),
  );
  await vi.waitFor(() => {
    expect(root.querySelector("div.mdmark-diff-pair")).not.toBeNull();
  });
  // 検証
  expect(root.querySelectorAll("div.mdmark-diff-pair video")).toHaveLength(2);
  expect(
    root.querySelectorAll("div.mdmark-diff-pair-stacked video"),
  ).toHaveLength(1);
  for (const video of root.querySelectorAll("video")) {
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.hasAttribute("data-autoplay-pending")).toBe(true);
    expect(video.hasAttribute("autoplay")).toBe(false);
  }
  expect(attached).toEqual([
    { name: "mdmark-diff-pair", separate: true },
    { name: "mdmark-diff-pair-stacked", separate: true },
  ]);
});

// 並べた 2 つの本文のどちらかでオンの機能で、操作を付ける（正常系）
test("test_attach_diff_when_side_by_side_features_differ", async () => {
  // 準備
  const root = createRoot();
  const featuresOf: Record<string, Record<string, boolean>> = {
    前: { media: true, tabs: false, code: false },
    後: { media: false, tabs: false, code: true },
  };
  const source = createSource({
    override: {
      content: ({ revisionId }) =>
        Promise.resolve(revisionId === "r2" ? "後" : "前"),
    },
    revisions: REVISIONS.slice(1),
  });
  const attached: { name: string; features: Record<string, boolean> }[] = [];
  const { attachDiff } = await loadPanel();
  // 実行
  detaches.push(
    attachDiff({
      root,
      source,
      docId: "guide",
      renderHtml: (html) => ({ html, attach: () => () => {} }),
      markdownRenderer: {
        render: (markdown) => ({
          html: fakeRenderMarkdown(markdown),
          features: featuresOf[markdown] ?? {},
          paramDefinitions: [],
        }),
        attach: ({ root: layout, features }) => {
          attached.push({ name: layout.className, features });
          return () => {};
        },
      },
      controls: false,
      layout: "side-by-side",
    }),
  );
  // 検証
  const features = { media: true, tabs: false, code: true };
  await vi.waitFor(() => {
    expect(attached).toEqual([
      { name: "mdmark-diff-pair", features },
      { name: "mdmark-diff-pair-stacked", features },
    ]);
  });
});

// 左右に並べる本文の操作できる部品に、前と後の定義をつないだ並びの番号を付ける（正常系）
test("test_attach_diff_when_side_by_side_param", async () => {
  // 準備: 1 行目を段落、2 行目以降を操作できる部品の代わりの空の要素にする偽物の描き方
  const root = createRoot();
  const contents: Record<string, string> = {
    r1: "前の段落\nA\nB",
    r2: "後の段落\nC",
  };
  const source = createSource({
    override: {
      content: ({ revisionId }) => Promise.resolve(contents[revisionId] ?? ""),
    },
    revisions: REVISIONS.slice(1),
  });
  const titlesOf = (markdown: string): string[] =>
    markdown.split("\n").slice(1);
  const attached: { name: string; titles: string[] }[] = [];
  const { attachDiff } = await loadPanel();
  // 実行
  detaches.push(
    attachDiff({
      root,
      source,
      docId: "guide",
      renderHtml: (html) => ({ html, attach: () => () => {} }),
      markdownRenderer: {
        render: (markdown) => ({
          html: [
            `<p data-source-line="0">${markdown.split("\n")[0] ?? ""}</p>`,
            ...titlesOf(markdown).map(
              (...[title, index]) =>
                `<div class="mdmark-param" data-source-line="${String(index + 1)}">${title}</div>`,
            ),
          ].join(""),
          features: {},
          paramDefinitions: titlesOf(markdown).map((title) =>
            paramDefinitionOf(paramText({ title, base: 10 })),
          ),
        }),
        attach: ({ root: layout, paramDefinitions }) => {
          attached.push({
            name: layout.className,
            titles: paramDefinitions.map((definition) => definition.title),
          });
          return () => {};
        },
      },
      controls: false,
      layout: "side-by-side",
    }),
  );
  await vi.waitFor(() => {
    expect(root.querySelector("div.mdmark-diff-pair")).not.toBeNull();
  });
  // 検証
  const indexes = [...root.querySelectorAll(".mdmark-diff-pair-col")].map(
    (column) => paramsOf(column).map((param) => param.dataset["paramIndex"]),
  );
  expect(indexes).toEqual([["0", "1"], ["2"]]);
  const titles = ["A", "B", "C"];
  expect(attached).toEqual([
    { name: "mdmark-diff-pair", titles },
    { name: "mdmark-diff-pair-stacked", titles },
  ]);
});
