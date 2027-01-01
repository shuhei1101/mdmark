import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { MdmarkMarkArgs } from "../../../src/extensions.ts";
import type { MdmarkAlias } from "../../../src/knowledge/aliases.ts";
import type * as MountModule from "../../../src/mount.ts";
import type { MountHandle, MountOptions } from "../../../src/mount.ts";
import type { PartName } from "../../../src/part-modules.ts";
import {
  arrayOf,
  isString,
  objectOf,
} from "../../../src/shared/narrow.logic.ts";
import { checked, errorOf } from "../../checked.ts";
import { unchecked } from "../../unchecked.ts";
import { INQUIRY_COUNT_TEXT, wrapHtml } from "../helpers/charts.ts";
import { restoreClipboard, stubClipboard } from "../helpers/clipboard.ts";
import { STRENGTH_TEXT, wrapDirective } from "../helpers/diagrams.ts";
import { addStyles } from "../helpers/dom.ts";
import { LONG_LIMIT } from "../helpers/limits.ts";
import { enlargeMap, mapViewportOf } from "../helpers/map.ts";
import {
  countCopies,
  countImageDialogs,
  countMediaDialogs,
} from "../helpers/operate-once.ts";
import {
  drawnParam,
  paramMarkdown,
  paramOutput,
  paramsOf,
  paramText,
  paramTitle,
  setParam,
} from "../helpers/params.ts";
import { settlePart } from "../helpers/part-modules.ts";
import {
  appendReading,
  nextPaint,
  pageAnchor,
  readAt,
  topOf,
} from "../helpers/reading.ts";
import { createSignal, isSettled } from "../helpers/signal.ts";
import { widenViewport } from "../helpers/viewport.ts";

/** 描く処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMount = () => import("../../../src/mount.ts");

// 閉じた折り畳みを 1 つ持つ文書
const DETAILS_MARKDOWN = "<details><summary>s</summary>b</details>\n";

// 絞り込みを持つ表の文書
const TABLE_MARKDOWN = [
  '<!-- table: {"kind": "data", "columns": {"名前": {"filter": {}}}} -->',
  "",
  "| 名前 | 値 |",
  "| --- | --- |",
  "| a | 1 |",
  "",
  "<!-- /table -->",
  "",
].join("\n");

// タブを持つ文書
const TABS_MARKDOWN = [
  "<!-- tabs -->",
  "",
  "### A",
  "",
  "a",
  "",
  "### B",
  "",
  "b",
  "",
  "<!-- /tabs -->",
  "",
].join("\n");

const elements: HTMLElement[] = [];
const handles: MountHandle[] = [];

/** 描く先の要素を作り、ページに配置する */
const createElement = (): HTMLElement => {
  const el = document.createElement("div");
  document.body.append(el);
  elements.push(el);
  return el;
};

/** 要素に文書を描き、後始末のために戻り値を記録する */
const mountTracked = async ({
  el,
  opts,
}: {
  el: HTMLElement;
  opts: MountOptions;
}): Promise<MountHandle> => {
  const { mount } = await loadMount();
  const handle = mount({ el, ...opts });
  handles.push(handle);
  return handle;
};

/** 要素の中の折り畳みを返却する */
const findDetails = (el: HTMLElement): HTMLDetailsElement => {
  const details = el.querySelector("details");
  if (!details) {
    throw new Error("details が描かれていない");
  }
  return details;
};

/** 印刷の前のイベントを送信する */
const sendBeforePrint = (): void => {
  window.dispatchEvent(new Event("beforeprint"));
};

afterEach(() => {
  vi.restoreAllMocks();
  restoreClipboard();
  for (const handle of handles.splice(0)) {
    handle.destroy();
  }
  for (const el of elements.splice(0)) {
    el.remove();
  }
  history.replaceState(null, "", location.pathname + location.search);
});

// 要素に本文を描き、class を付ける（正常系）
test("test_mount", async () => {
  // 準備
  const el = createElement();
  // 実行
  const handle = await mountTracked({ el, opts: { markdown: "# 見出し" } });
  // 検証
  expect(el.classList.contains("mdmark")).toBe(true);
  expect(el.querySelector("h1")?.textContent).toBe("見出し");
  expect(typeof handle.update).toBe("function");
  expect(typeof handle.destroy).toBe("function");
});

// update で本文だけを再描画する（正常系）
test("test_mount_when_updated", async () => {
  // 準備
  const el = createElement();
  const handle = await mountTracked({ el, opts: { markdown: "# A" } });
  // 実行
  handle.update({ markdown: "# B" });
  // 検証
  const headings = el.querySelectorAll(".mdmark-content h1");
  expect(headings).toHaveLength(1);
  expect(headings[0]?.textContent).toBe("B");
  expect(el.classList.contains("mdmark")).toBe(true);
});

// update で再描画しても、最初に指定したエイリアスで下線を付ける（正常系）
test("test_mount_when_aliases_updated", async () => {
  // 準備
  const el = createElement();
  const aliases: MdmarkAlias[] = [
    {
      alias_type: "command",
      id: "unit-test",
      name: "単体テスト",
      aliases: [],
      description: "ライブラリ本体の単体テストを実行する",
      command: "npm run test:unit",
    },
  ];
  const handle = await mountTracked({
    el,
    opts: {
      markdown: "単体テストを実行する。",
      aliases,
    },
  });
  // 実行
  handle.update({ markdown: "もう一度単体テストを実行する。" });
  // 検証
  expect(el.querySelectorAll(".mdmark-term-wrap")).toHaveLength(1);
  expect(el.querySelector(".mdmark-term-tip code")?.textContent).toBe(
    "npm run test:unit",
  );
  expect(el.querySelector("button.mdmark-term-tip-copy")).not.toBeNull();
});

// 選んだテーマを描く先の属性に付け、update でも保ち、destroy で削除する（正常系）
test("test_mount_when_color_theme", async () => {
  // 準備
  const el = createElement();
  const handle = await mountTracked({
    el,
    opts: {
      markdown: "# A",
      config: { colorTheme: "theme-slate" },
    },
  });
  const afterMount = el.getAttribute("data-mdmark-color-theme");
  // 実行
  handle.update({ markdown: "# B" });
  const afterUpdate = el.getAttribute("data-mdmark-color-theme");
  handle.destroy();
  // 検証
  expect(afterMount).toBe("theme-slate");
  expect(afterUpdate).toBe("theme-slate");
  expect(el.hasAttribute("data-mdmark-color-theme")).toBe(false);
});

// 知らないテーマの名前と省いたときは dev-swiss を付ける（正常系）
test("test_mount_when_color_theme_unknown", async () => {
  // 準備
  const unknownEl = createElement();
  const omittedEl = createElement();
  // 実行
  await mountTracked({
    el: unknownEl,
    opts: {
      markdown: "# A",
      config: { colorTheme: "sepia" },
    },
  });
  await mountTracked({ el: omittedEl, opts: { markdown: "# A" } });
  // 検証
  expect(unknownEl.getAttribute("data-mdmark-color-theme")).toBe("dev-swiss");
  expect(omittedEl.getAttribute("data-mdmark-color-theme")).toBe("dev-swiss");
});

// destroy で片付け、その後の update と 2 回目の destroy は何もしない（正常系）
test("test_mount_when_destroyed", async () => {
  // 準備
  const el = createElement();
  const handle = await mountTracked({ el, opts: { markdown: "# A" } });
  // 実行
  handle.destroy();
  // 検証
  expect(() => {
    handle.update({ markdown: "# B" });
    handle.destroy();
  }).not.toThrow();
  expect(el.innerHTML).toBe("");
  expect(el.classList.contains("mdmark")).toBe(false);
});

// 同じ要素へもう一度描くと、前の描画を片付けてから描く（正常系）
test("test_mount_when_remounted", async () => {
  // 準備
  const el = createElement();
  const first = await mountTracked({ el, opts: { markdown: "# A" } });
  await mountTracked({ el, opts: { markdown: "# B" } });
  // 実行
  first.update({ markdown: "# C" });
  // 検証
  expect(el.querySelectorAll(":scope > .mdmark-content")).toHaveLength(1);
  expect(el.querySelector(".mdmark-content h1")?.textContent).toBe("B");
});

// page のマーカーの明暗・テーマ・目次の出し方を設定より優先し、update でもう一度決める（正常系）
test("test_mount_when_page_marker", async () => {
  // 準備
  const el = createElement();
  const config = {
    colorScheme: "dark",
    colorTheme: "theme-paper",
    "side-toc": { mode: "hover" },
  };
  const markdown = [
    '<!-- page: {"scheme": "light", "theme": "theme-slate", "toc": {"mode": "fixed"}} -->',
    "",
    "## 導入",
    "",
    "段落",
    "",
    "## 使用方法",
    "",
    "段落",
    "",
  ].join("\n");
  // 実行
  const handle = await mountTracked({ el, opts: { markdown, config } });
  const marked = {
    light: el.classList.contains("mdmark-theme-light"),
    dark: el.classList.contains("mdmark-theme-dark"),
    theme: el.getAttribute("data-mdmark-color-theme"),
    tocMode: el.querySelector(".mdmark-side-toc")?.getAttribute("data-mode"),
  };
  handle.update({ markdown: "## 導入\n\n段落\n\n## 使用方法\n\n段落\n" });
  // 検証
  expect(marked).toEqual({
    light: true,
    dark: false,
    theme: "theme-slate",
    tocMode: "fixed",
  });
  expect(el.classList.contains("mdmark-theme-dark")).toBe(true);
  expect(el.classList.contains("mdmark-theme-light")).toBe(false);
  expect(el.getAttribute("data-mdmark-color-theme")).toBe("theme-paper");
  expect(el.querySelector(".mdmark-side-toc")?.getAttribute("data-mode")).toBe(
    "hover",
  );
});

// destroy で mount が付けた明暗の class を削除する（正常系）
test("test_mount_when_color_scheme_destroyed", async () => {
  // 準備
  const el = createElement();
  const handle = await mountTracked({
    el,
    opts: {
      markdown: "段落\n",
      config: { colorScheme: "dark" },
    },
  });
  // 実行
  handle.destroy();
  // 検証
  expect(el.classList.contains("mdmark-theme-dark")).toBe(false);
  expect(el.classList.contains("mdmark-theme-light")).toBe(false);
});

// 文書のマーカーで印刷の機能を解除すると、印刷の前に折り畳みを開かない（正常系）
test("test_mount_when_print_disabled_by_mark", async () => {
  // 準備
  const el = createElement();
  await mountTracked({
    el,
    opts: {
      markdown: `<!-- features: {"print": false} -->\n\n${DETAILS_MARKDOWN}`,
    },
  });
  // 実行
  sendBeforePrint();
  // 検証
  expect(findDetails(el).open).toBe(false);
});

// update で再描画した文書のマーカーが印刷の機能に有効になる（正常系）
test("test_mount_when_updated_with_print_mark", async () => {
  // 準備
  const el = createElement();
  const handle = await mountTracked({ el, opts: { markdown: "段落\n" } });
  handle.update({
    markdown: `<!-- features: {"print": false} -->\n\n${DETAILS_MARKDOWN}`,
  });
  // 実行
  sendBeforePrint();
  // 検証
  expect(findDetails(el).open).toBe(false);
});

// 再描画すると前の操作を削除し、新しい本文に操作を付ける（正常系）
test("test_mount_when_updated_with_syntax", async () => {
  // 準備
  const el = createElement();
  const handle = await mountTracked({ el, opts: { markdown: TABLE_MARKDOWN } });
  el.querySelector<HTMLButtonElement>("button.mdmark-filter")?.click();
  const removeSpy = vi.spyOn(document, "removeEventListener");
  // 実行
  handle.update({ markdown: TABS_MARKDOWN });
  // 検証
  const types = removeSpy.mock.calls.map(([type]) => type);
  expect(types).toContain("pointerdown");
  expect(types).toContain("keydown");
  expect(el.querySelector('[role="tablist"]')).not.toBeNull();
});

/** 範囲で記載した拡張のマーカーを持つ文書 */
const definitionMarkdown = (json: string): string => {
  return [
    "前の段落",
    "",
    "<!-- greet -->",
    "",
    "```json",
    json,
    "```",
    "",
    "<!-- /greet -->",
    "",
    "後ろの段落",
    "",
  ].join("\n");
};

// 範囲の部品の定義を schema と draw に指定し、定義の JSON を文書に残さない（正常系）
test("test_mount_when_extension_definition", async () => {
  // 準備
  const { registerExtension, resetExtensions } = await import(
    "../../../src/extensions.ts"
  );
  resetExtensions();
  const received: unknown[] = [];
  const load = vi.fn(() =>
    Promise.resolve({
      draw({ slot, value }: { slot: HTMLElement; value: MdmarkMarkArgs }) {
        const { definition } = value satisfies { definition?: unknown };
        received.push(definition);
        const { title, items } = checked({
          value: definition,
          is: objectOf({
            required: { title: isString, items: arrayOf(isString) },
          }),
        });
        slot.textContent = `${title} ${String(items.length)}`;
      },
    }),
  );
  registerExtension({ name: "greet", directive: "greet", load });
  const el = createElement();
  try {
    // 実行
    await mountTracked({
      el,
      opts: {
        markdown: definitionMarkdown(
          '{"title": "段取り", "items": ["a", "b", "c"]}',
        ),
      },
    });
    // 検証
    await vi.waitFor(() => {
      expect(el.textContent).toContain("段取り 3");
    });
    expect(received).toEqual([{ title: "段取り", items: ["a", "b", "c"] }]);
    expect(el.innerHTML).not.toContain('"items"');
    expect(load).toHaveBeenCalledTimes(1);
  } finally {
    resetExtensions();
  }
});

// 範囲の部品の定義を JSON として読み込めないときは、schema も load も呼ばず記載の警告にする（異常系）
test("test_mount_when_extension_definition_invalid", async () => {
  // 準備
  const { registerExtension, resetExtensions } = await import(
    "../../../src/extensions.ts"
  );
  resetExtensions();
  const load = vi.fn(() => Promise.resolve({ draw: () => {} }));
  const validate = vi.fn(() => ({ value: { options: {} } }));
  registerExtension({
    name: "greet",
    directive: "greet",
    load,
    schema: { "~standard": { version: 1, vendor: "test", validate } },
  });
  const el = createElement();
  try {
    // 実行
    await mountTracked({
      el,
      opts: {
        markdown: definitionMarkdown('{"title": "段取り",'),
      },
    });
    // 検証
    await vi.waitFor(() => {
      expect(el.querySelector(".mdmark-syntax-warning")).not.toBeNull();
    });
    const warning = el.querySelector(".mdmark-syntax-warning")?.textContent;
    expect(warning).toContain("greet");
    expect(load).not.toHaveBeenCalled();
    expect(validate).not.toHaveBeenCalled();
    expect(el.textContent).toContain("前の段落");
    expect(el.textContent).toContain("後ろの段落");
  } finally {
    resetExtensions();
  }
});

/** 手元の mermaid 12.3.0 の ES モジュール（依存の mermaid の dist） */
const MERMAID_URL = "/node_modules/mermaid/dist/mermaid.esm.min.mjs";

/** mermaid の図を描き終えるまでの待ちの上限（全件を並べて実行すると、5MB の mermaid のモジュールの読み込みに 10 秒を超えることがある） */
const MERMAID_WAIT_MS = 60_000;

/** pie の mermaid のコードブロックを 1 つ持つ文書（map が描く種類は map の図になる） */
const MERMAID_MARKDOWN = [
  "```mermaid",
  "pie",
  "  title 予定",
  '  "設計" : 3',
  '  "実装" : 5',
  "```",
  "",
].join("\n");

// mermaid のコードブロックを図にし、再描画する前と片付けで mermaid の図を削除する（正常系）
test("test_mount_when_mermaid", async () => {
  // 準備
  addStyles();
  const el = createElement();
  const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
  const config = { mermaid: { url: MERMAID_URL } };
  const handle = await mountTracked({
    el,
    opts: {
      markdown: MERMAID_MARKDOWN,
      config,
    },
  });
  await vi.waitFor(
    () => {
      expect(
        el.querySelectorAll('figure.mdmark-diagram[data-diagram="mermaid"]'),
      ).toHaveLength(1);
    },
    { timeout: MERMAID_WAIT_MS },
  );
  const beforeUpdate = disconnect.mock.calls.length;
  // 実行
  handle.update({ markdown: MERMAID_MARKDOWN });
  const afterUpdate = disconnect.mock.calls.length;
  handle.destroy();
  // 検証
  expect(afterUpdate).toBeGreaterThan(beforeUpdate);
  expect(disconnect.mock.calls.length).toBeGreaterThan(afterUpdate);
  expect(el.innerHTML).toBe("");
});

// 機能 mermaid をオフにした設定では mermaid を読み込まない（正常系）
test("test_mount_when_mermaid_disabled", async () => {
  // 準備
  const el = createElement();
  const config = {
    features: { mermaid: false },
    mermaid: { url: `${MERMAID_URL}?disabled` },
  };
  // 実行
  await mountTracked({ el, opts: { markdown: MERMAID_MARKDOWN, config } });
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
  await new Promise((resolve) => setTimeout(resolve, 200));
  // 検証
  const requested = performance
    .getEntriesByType("resource")
    .filter((entry) => entry.name.includes("mermaid.esm.min.mjs?disabled"));
  expect(requested).toHaveLength(0);
  expect(el.querySelector("div.mdmark-code")).not.toBeNull();
});

// 取り出し元を指定すると見出しの後ろに差分を開くボタンを配置し、片付けると取り除く（正常系）
test("test_mount_when_diff_source", async () => {
  // 準備
  const el = createElement();
  const revisionsCalls: string[] = [];
  const diffSource = {
    revisions: (docId: string) => {
      revisionsCalls.push(docId);
      return Promise.resolve([]);
    },
    content: () => Promise.resolve(""),
  };
  // 実行
  const handle = await mountTracked({
    el,
    opts: {
      markdown: "# 見出し\n\n本文",
      docId: "guide",
      diffSource,
    },
  });
  // 検証
  const content = el.querySelector(".mdmark-content");
  const next = content?.querySelector("h1")?.nextElementSibling;
  expect(
    next?.matches(".mdmark-diff-toggle") ||
      next?.querySelector(".mdmark-diff-toggle"),
  ).toBeTruthy();
  const toggle = content?.querySelector(".mdmark-diff-toggle");
  const sectionBody = content?.querySelector('[id="section-見出し"]');
  if (!toggle || !sectionBody) {
    throw new Error("差分を開くボタンかセクションの中身が無い");
  }
  expect(
    toggle.compareDocumentPosition(sectionBody) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(revisionsCalls).toEqual([]);
  handle.destroy();
  expect(el.querySelector(".mdmark-diff-toggle")).toBeNull();
});

// 取り出し元を指定して docId が無いと投げる（異常系）
test("test_mount_when_diff_source_without_doc_id", async () => {
  // 準備
  const el = createElement();
  el.innerHTML = "<p>前の中身</p>";
  const diffSource = {
    revisions: () => Promise.resolve([]),
    content: () => Promise.resolve(""),
  };
  const { mount } = await loadMount();
  // 実行・検証
  expect(() => mount({ el, markdown: "# 見出し", diffSource })).toThrow(
    TypeError,
  );
  expect(el.innerHTML).toBe("<p>前の中身</p>");
});

// コメントの読み込みと保存の関数を指定して docId が無いと投げる（異常系）
test("test_mount_when_comment_store_without_doc_id", async () => {
  // 準備
  const el = createElement();
  el.innerHTML = "<p>前の中身</p>";
  const commentStore = {
    load: () => Promise.resolve([]),
    save: () =>
      Promise.resolve({
        id: "c1",
        quote: "a",
        prefix: "",
        suffix: "",
        body: "b",
      }),
  };
  const { mount } = await loadMount();
  // 実行・検証
  expect(() => mount({ el, markdown: "# 見出し", commentStore })).toThrow(
    TypeError,
  );
  expect(el.innerHTML).toBe("<p>前の中身</p>");
});

// 差分の埋め込んだ HTML のプレビューで、図の部品を文書と同じく図に描く（正常系）
test("test_mount_when_diff_html_has_chart", async () => {
  // 準備
  const el = createElement();
  const chart = (text: string) =>
    `# 見出し\n\n${wrapHtml({ html: `<mdmark-chart>\n${text}\n</mdmark-chart>` })}\n`;
  const contents: Record<string, string> = {
    r1: chart(INQUIRY_COUNT_TEXT),
    r2: chart(INQUIRY_COUNT_TEXT.replace("124", "130")),
  };
  const diffSource = {
    revisions: () =>
      Promise.resolve([
        { id: "r2", at: "2026-10-19T07:40:00Z" },
        { id: "r1", at: "2026-10-18T00:12:00Z" },
      ]),
    content: ({ revisionId }: { revisionId: string }) =>
      Promise.resolve(contents[revisionId] ?? ""),
  };
  await mountTracked({
    el,
    opts: { markdown: "# 見出し", docId: "guide", diffSource },
  });
  // 実行: 差分を開き、「プレビュー」を押す
  el.querySelector<HTMLButtonElement>(".mdmark-diff-toggle")?.click();
  await vi.waitFor(() => {
    expect(el.querySelector('[data-view="rendered"]')).not.toBeNull();
  });
  el.querySelector<HTMLButtonElement>('[data-view="rendered"]')?.click();
  // 検証: 前と後に図の要素があり、定義の JSON の文字がプレビューに出ない
  const sides = el.querySelector(".mdmark-diff-sides");
  expect(sides?.querySelectorAll(".mdmark-diff-side")).toHaveLength(2);
  expect(sides?.querySelectorAll('figure[data-diagram="chart"]')).toHaveLength(
    2,
  );
  expect(sides?.textContent).not.toContain('"series"');
});

// 差分のプレビューの図も文書と同じく拡大でき、前と後で id が重ならない（正常系）
test("test_mount_when_diff_preview_zoomed", async () => {
  // 準備
  addStyles();
  const el = createElement();
  el.style.width = "600px";
  const chart = (text: string) =>
    `# 見出し\n\n${wrapHtml({ html: `<mdmark-chart>\n${text}\n</mdmark-chart>` })}\n`;
  const contents: Record<string, string> = {
    r1: chart(INQUIRY_COUNT_TEXT),
    r2: chart(INQUIRY_COUNT_TEXT.replace("124", "130")),
  };
  const diffSource = {
    revisions: () =>
      Promise.resolve([
        { id: "r2", at: "2026-10-19T07:40:00Z" },
        { id: "r1", at: "2026-10-18T00:12:00Z" },
      ]),
    content: ({ revisionId }: { revisionId: string }) =>
      Promise.resolve(contents[revisionId] ?? ""),
  };
  await mountTracked({
    el,
    opts: { markdown: "# 見出し", docId: "guide", diffSource },
  });
  el.querySelector<HTMLButtonElement>(".mdmark-diff-toggle")?.click();
  await vi.waitFor(() => {
    expect(el.querySelector('[data-view="rendered"]')).not.toBeNull();
  });
  el.querySelector<HTMLButtonElement>('[data-view="rendered"]')?.click();
  const sides = el.querySelectorAll<HTMLElement>(".mdmark-diff-side");
  const after = sides[1] as HTMLElement;
  const zoomText = () =>
    after.querySelector('button[aria-label^="倍率"]')?.textContent ?? "";
  await vi.waitFor(() => {
    expect(zoomText()).toMatch(/%$/);
  });
  const fitted = Number.parseInt(zoomText(), 10);
  // 実行: 後の側の図の拡大のボタンを押す
  after.querySelector<HTMLButtonElement>('button[aria-label="拡大"]')?.click();
  // 検証: 後の側の図の倍率が上がり、id に重なりが無い
  expect(Number.parseInt(zoomText(), 10)).toBeGreaterThan(fitted);
  const ids = [...el.querySelectorAll("[id]")].map((element) => element.id);
  expect(new Set(ids).size).toBe(ids.length);
  const viewport = after.querySelector(
    '[role="group"][aria-roledescription="図"]',
  );
  const labelId = viewport?.getAttribute("aria-labelledby") ?? "";
  expect(after.querySelector(`#${CSS.escape(labelId)}`)).not.toBeNull();
});

// 見出しのある文書に右側の目次を配置し、記法の操作を本文の列に付ける（正常系）
test("test_mount_when_side_toc", async () => {
  // 準備
  const el = createElement();
  // 実行
  await mountTracked({
    el,
    opts: {
      markdown: `# 手引き\n\n## 導入\n\n${TABLE_MARKDOWN}`,
    },
  });
  // 検証
  expect(el.children).toHaveLength(3);
  expect(el.children[0]?.matches("div.mdmark-content")).toBe(true);
  expect(
    el.children[1]?.matches('aside.mdmark-side-toc[data-mode="hover"]'),
  ).toBe(true);
  expect(el.children[2]?.matches("button.mdmark-back-to-top")).toBe(true);
  const content = el.querySelector(".mdmark-content");
  expect(content?.querySelector("th button")).not.toBeNull();
  expect(content?.querySelector(".mdmark-section-toggle")).not.toBeNull();
});

// 再描画しても右側の目次を 1 つだけ配置し、ピン止めを保つ（正常系）
test("test_mount_when_side_toc_kept_on_update", async () => {
  // 準備
  const el = createElement();
  const handle = await mountTracked({
    el,
    opts: {
      markdown: "# A\n\n## X",
      config: { "side-toc": { mode: "hover" } },
    },
  });
  el.querySelector<HTMLButtonElement>(".mdmark-side-toc-pin")?.click();
  // 実行
  handle.update({ markdown: "# B\n\n## C" });
  // 検証
  const asides = el.querySelectorAll("aside.mdmark-side-toc");
  expect(asides).toHaveLength(1);
  expect(asides[0]?.hasAttribute("data-pinned")).toBe(true);
  const hrefs = [...el.querySelectorAll(".mdmark-side-toc-list a")].map(
    (link) => link.getAttribute("href"),
  );
  expect(hrefs).toEqual(["#b", "#c"]);
});

/** セクションの ID の中身の要素を返却する */
const sectionBody = ({
  el,
  id,
}: {
  el: HTMLElement;
  id: string;
}): HTMLElement => {
  const body = el.querySelector<HTMLElement>(`[id="section-${id}"]`);
  if (!body) {
    throw new Error(`セクションの中身が無い: ${id}`);
  }
  return body;
};

// 閉じた補足の中に注意を持つ文書
const SECTIONS_MARKDOWN = [
  "## 概要",
  "",
  "概要の段落",
  "",
  "## 補足",
  "",
  '<!-- section: {"open": false} -->',
  "",
  "補足の段落",
  "",
  "### 注意",
  "",
  "注意の段落",
  "",
].join("\n");

// update で描き直しても読者が開閉したセクションの開閉を保ち、#ID で開き直さない（正常系）
test("test_mount_when_sections_kept_on_update", async () => {
  // 準備
  history.replaceState(null, "", "#注意");
  const el = createElement();
  const handle = await mountTracked({
    el,
    opts: { markdown: SECTIONS_MARKDOWN },
  });
  for (const id of ["概要", "補足"]) {
    el.querySelector<HTMLButtonElement>(
      `[aria-controls="section-${id}"]`,
    )?.click();
  }
  const updated = `${SECTIONS_MARKDOWN.replace("概要の段落", "書き換えた概要の段落")}\n## 付録\n\n付録の段落\n`;
  // 実行
  handle.update({ markdown: updated });
  // 検証: 読者が閉じた概要と補足は閉じたまま、追加した付録は開く
  expect(sectionBody({ el, id: "概要" }).getAttribute("hidden")).toBe(
    "until-found",
  );
  expect(sectionBody({ el, id: "補足" }).getAttribute("hidden")).toBe(
    "until-found",
  );
  expect(sectionBody({ el, id: "付録" }).hasAttribute("hidden")).toBe(false);
  // 検証: もう一度 mount すると覚えた開閉を捨て、#注意 で補足を開く
  handle.destroy();
  await mountTracked({ el, opts: { markdown: updated } });
  expect(sectionBody({ el, id: "概要" }).hasAttribute("hidden")).toBe(false);
  expect(sectionBody({ el, id: "補足" }).hasAttribute("hidden")).toBe(false);
});

// update で描き直しても読者が開閉した部品の開閉を保ち、もう一度 mount すると捨てる（正常系）
test("test_mount_when_parts_kept_on_update", async () => {
  // 準備
  const markdown = [
    "| 名前 | 値 |",
    "| --- | --- |",
    "| a | 1 |",
    "| b | 2 |",
    "",
    '<!-- row-detail: {"at": 2} -->',
    "",
    "詳細の段落",
    "",
    "<!-- /row-detail -->",
    "",
    '<!-- details: {"title": "手順"} -->',
    "",
    "手順の段落",
    "",
    "<!-- /details -->",
    "",
  ].join("\n");
  const el = createElement();
  const handle = await mountTracked({ el, opts: { markdown } });
  el.querySelector<HTMLButtonElement>("button.mdmark-row-toggle")?.click();
  const details = el.querySelector<HTMLDetailsElement>(
    "details.mdmark-collapsible",
  );
  details?.querySelector("summary")?.click();
  await new Promise((resolve) =>
    details?.addEventListener("toggle", resolve, { once: true }),
  );
  const updated = markdown
    .replace("詳細の段落", "書き換えた詳細の段落")
    .replace("手順の段落", "書き換えた手順の段落");
  // 実行
  handle.update({ markdown: updated });
  // 検証: 読者が開いた行の詳細と details は開いたまま
  expect(
    el
      .querySelector<HTMLElement>("tr.mdmark-row-detail")
      ?.hasAttribute("hidden"),
  ).toBe(false);
  expect(
    el.querySelector<HTMLDetailsElement>("details.mdmark-collapsible")?.open,
  ).toBe(true);
  // 検証: もう一度 mount すると覚えた開閉を捨てる
  handle.destroy();
  await mountTracked({ el, opts: { markdown: updated } });
  expect(
    el
      .querySelector<HTMLElement>("tr.mdmark-row-detail")
      ?.hasAttribute("hidden"),
  ).toBe(true);
  expect(
    el.querySelector<HTMLDetailsElement>("details.mdmark-collapsible")?.open,
  ).toBe(false);
});

// 機能をオフにすると右側の目次を配置せず、本文を列に包まない（正常系）
test("test_mount_when_side_toc_off", async () => {
  // 準備
  const el = createElement();
  // 実行
  await mountTracked({
    el,
    opts: {
      markdown:
        '<!-- features: {"side-toc": false} -->\n\n# 手引き\n\n## 導入\n',
    },
  });
  // 検証
  expect(el.querySelector("aside.mdmark-side-toc")).toBeNull();
  expect(el.querySelector("div.mdmark-content")).toBeNull();
  expect(el.querySelector(":scope > h1")).not.toBeNull();
});

// 先頭へ戻るボタンを描く先の要素の子の末尾に配置し、再描画しても 1 つだけ配置する（正常系）
test("test_mount_when_back_to_top", async () => {
  // 準備
  const el = createElement();
  const handle = await mountTracked({
    el,
    opts: { markdown: "# 手引き\n\n## 導入\n" },
  });
  const afterMount = el.lastElementChild;
  // 実行
  handle.update({ markdown: "# B" });
  const afterUpdate = el.lastElementChild;
  const countAfterUpdate = el.querySelectorAll(".mdmark-back-to-top").length;
  handle.destroy();
  // 検証
  expect(afterMount?.matches("button.mdmark-back-to-top[hidden]")).toBe(true);
  expect(afterUpdate?.matches("button.mdmark-back-to-top[hidden]")).toBe(true);
  expect(countAfterUpdate).toBe(1);
  expect(el.querySelector(".mdmark-back-to-top")).toBeNull();
});

// 機能をオフにすると先頭へ戻るボタンを配置しない（正常系）
test("test_mount_when_back_to_top_off", async () => {
  // 準備
  const el = createElement();
  // 実行
  await mountTracked({
    el,
    opts: {
      markdown: '<!-- features: {"back-to-top": false} -->\n\n# 手引き\n',
    },
  });
  // 検証
  expect(el.querySelector("button.mdmark-back-to-top")).toBeNull();
});

/** 通知ブロックの処理を読み込む（blocks で本文を取り出せない通知ブロックを期待値にする） */
const loadNotice = () => import("../../../src/shared/notice.part.ts");

// 新しい順に並べた 2 つのリビジョン（後 r2・前 r1）
const DIFF_REVISIONS = [
  { id: "r2", at: "2026-10-19T07:40:00Z" },
  { id: "r1", at: "2026-10-18T00:12:00Z" },
];

/** 追加の色で包まれたブロックの最初の段落の文字を、上から順に返却する */
const addedParagraphs = (el: HTMLElement): (string | undefined)[] => {
  return [...el.querySelectorAll('div.mdmark-diff-block[data-kind="add"]')].map(
    (block) => block.querySelector("p")?.textContent ?? undefined,
  );
};

// open では描いた時点で差分を開き、update の後も開いたままにする（正常系）
test("test_mount_when_diff_mode_open", async () => {
  // 準備
  const el = createElement();
  const revisionsCalls: string[] = [];
  const diffSource = {
    revisions: (docId: string) => {
      revisionsCalls.push(docId);
      return Promise.resolve(DIFF_REVISIONS);
    },
    content: () => Promise.resolve(""),
  };
  const expanded = () =>
    el.querySelector(".mdmark-diff-toggle")?.getAttribute("aria-expanded");
  // 実行
  const handle = await mountTracked({
    el,
    opts: {
      markdown: "# 見出し",
      docId: "guide",
      diffSource,
      diffMode: "open",
    },
  });
  // 検証: 押さずに取り出し元が呼ばれ、開いている
  await vi.waitFor(() => {
    expect(revisionsCalls).toEqual(["guide"]);
  });
  expect(expanded()).toBe("true");
  // 実行
  handle.update({ markdown: "# 次" });
  // 検証: 再描画しても開いたままで、取り出し元をもう一度呼ぶ
  await vi.waitFor(() => {
    expect(revisionsCalls).toEqual(["guide", "guide"]);
  });
  expect(expanded()).toBe("true");
});

// diffControls が false なら、ボタンと選択を出さずに描いた時点で差分を出し、真偽値でない値はボタンを出す（正常系）
test("test_mount_when_diff_controls_hidden", async () => {
  // 準備
  const recording = () => {
    const revisionsCalls: string[] = [];
    const contentCalls: string[] = [];
    const contents: Record<string, string> = {
      r1: "# 見出し\n\n前の段落\n",
      r2: "# 見出し\n\n後の段落\n",
    };
    return {
      revisionsCalls,
      contentCalls,
      source: {
        revisions: (docId: string) => {
          revisionsCalls.push(docId);
          return Promise.resolve(DIFF_REVISIONS);
        },
        content: (target: { docId: string; revisionId: string }) => {
          contentCalls.push(target.revisionId);
          return Promise.resolve(contents[target.revisionId] ?? "");
        },
      },
    };
  };
  const hidden = recording();
  const invalid = recording();
  const hiddenEl = createElement();
  const invalidEl = createElement();
  // 実行
  await mountTracked({
    el: hiddenEl,
    opts: {
      markdown: "# 見出し",
      docId: "guide",
      diffSource: hidden.source,
      diffControls: false,
    },
  });
  await mountTracked({
    el: invalidEl,
    opts: {
      markdown: "# 見出し",
      docId: "guide",
      diffSource: invalid.source,
      diffControls: unchecked<boolean>("no"),
    },
  });
  // 検証
  await vi.waitFor(() => {
    expect(hiddenEl.querySelector(".mdmark-diff-line")).not.toBeNull();
  });
  expect(hiddenEl.querySelector(".mdmark-diff-toggle")).toBeNull();
  expect(hiddenEl.querySelector("select")).toBeNull();
  expect([...hidden.contentCalls].sort()).toEqual(["r1", "r2"]);
  expect(invalidEl.querySelector(".mdmark-diff-toggle")).not.toBeNull();
  expect(invalid.revisionsCalls).toEqual([]);
});

// blocks ではボタンを配置せず、取り出した 2 つの本文で色分けして再描画する（正常系）
test("test_mount_when_diff_blocks", async () => {
  // 準備
  const el = createElement();
  const before = `# 見出し\n\n既存の段落\n\n${TABLE_MARKDOWN}`;
  const after = `${before}\n追加した段落\n`;
  const contents: Record<string, string> = { r1: before, r2: after };
  const revisionsCalls: string[] = [];
  const contentCalls: { docId: string; revisionId: string }[] = [];
  const diffSource = {
    revisions: (docId: string) => {
      revisionsCalls.push(docId);
      return Promise.resolve(DIFF_REVISIONS);
    },
    content: (target: { docId: string; revisionId: string }) => {
      contentCalls.push(target);
      return Promise.resolve(contents[target.revisionId] ?? "");
    },
  };
  // 実行
  await mountTracked({
    el,
    opts: {
      markdown: after,
      docId: "guide",
      diffSource,
      diffMode: "blocks",
    },
  });
  // 検証: 取り出しを終えた後に、追加した段落が追加の色で包まれる
  await vi.waitFor(() => {
    expect(addedParagraphs(el)).toEqual(["追加した段落"]);
  });
  expect(el.querySelector(".mdmark-diff-toggle")).toBeNull();
  expect(revisionsCalls).toEqual(["guide"]);
  expect(contentCalls.map((call) => call.revisionId).sort()).toEqual([
    "r1",
    "r2",
  ]);
  // 検証: 記法の操作が色分けした本文に付いている
  expect(el.querySelector("button.mdmark-filter")).not.toBeNull();
});

// blocks で mount の直後に描き直す 2 回目の描画でも #ID へ移る（正常系）
test("test_mount_when_diff_blocks_with_hash", async () => {
  // 準備
  history.replaceState(null, "", "#注意");
  const scrolled: Element[] = [];
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (
    this: Element,
  ) {
    scrolled.push(this);
  });
  const el = createElement();
  const after = `${SECTIONS_MARKDOWN}\n追加した段落\n`;
  const contents: Record<string, string> = {
    r1: SECTIONS_MARKDOWN,
    r2: after,
  };
  const diffSource = {
    revisions: () => Promise.resolve(DIFF_REVISIONS),
    content: (target: { docId: string; revisionId: string }) =>
      Promise.resolve(contents[target.revisionId] ?? ""),
  };
  // 実行
  await mountTracked({
    el,
    opts: {
      markdown: after,
      docId: "guide",
      diffSource,
      diffMode: "blocks",
    },
  });
  // 検証: 2 回目の描画の後も補足が開き、その描画の注意へ移る
  await vi.waitFor(() => {
    expect(addedParagraphs(el)).toEqual(["追加した段落"]);
  });
  expect(sectionBody({ el, id: "補足" }).hasAttribute("hidden")).toBe(false);
  expect(scrolled.at(-1)).toBe(el.querySelector('[id="注意"]'));
});

// blocks で update した後に届いた古い取り出しの結果で再描画しない（正常系）
test("test_mount_when_diff_blocks_stale", async () => {
  // 準備: 呼ばれた順に記録し、合図で返却する取り出し元
  const el = createElement();
  const pending: { revisionId: string; resolve: (text: string) => void }[] = [];
  const diffSource = {
    revisions: () => Promise.resolve(DIFF_REVISIONS),
    content: ({ revisionId }: { revisionId: string }) =>
      new Promise<string>((resolve) => {
        pending.push({ revisionId, resolve });
      }),
  };
  const base = "# 見出し\n\n最初の段落\n";
  const first = `${base}\n一回目の追加\n`;
  const second = `${base}\n二回目の追加\n`;
  /** 記録した呼び出しに、前は共通の本文、後は指定した本文を返却する */
  const answer = ({
    calls,
    afterText,
  }: {
    calls: typeof pending;
    afterText: string;
  }) => {
    for (const call of calls) {
      call.resolve(call.revisionId === "r1" ? base : afterText);
    }
  };
  const handle = await mountTracked({
    el,
    opts: {
      markdown: first,
      docId: "guide",
      diffSource,
      diffMode: "blocks",
    },
  });
  await vi.waitFor(() => {
    expect(pending).toHaveLength(2);
  });
  // 実行: 1 回目の本文を待たせたまま update し、2 回目を先に返却してから 1 回目を返却する
  handle.update({ markdown: second });
  await vi.waitFor(() => {
    expect(pending).toHaveLength(4);
  });
  answer({ calls: pending.slice(2), afterText: second });
  await vi.waitFor(() => {
    expect(addedParagraphs(el)).toEqual(["二回目の追加"]);
  });
  answer({ calls: pending.slice(0, 2), afterText: first });
  // 発生しないこと・変わらないことの確認のため、固定時間待つ
  await new Promise((resolve) => setTimeout(resolve, 50));
  // 検証
  expect(addedParagraphs(el)).toEqual(["二回目の追加"]);
});

// blocks で本文を取り出せなければ、色分けせずに通知ブロックを先頭に配置する（異常系）
test("test_mount_when_diff_blocks_failed", async () => {
  // 準備
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const { renderNotice } = await loadNotice();
  const el = createElement();
  const error = new Error("本文を返却できない");
  const diffSource = {
    revisions: () => Promise.resolve(DIFF_REVISIONS),
    content: () => {
      return Promise.reject(error);
    },
  };
  // 実行: 例外を投げない
  await mountTracked({
    el,
    opts: {
      markdown: "# 見出し\n\n本文",
      docId: "guide",
      diffSource,
      diffMode: "blocks",
    },
  });
  // 検証
  await vi.waitFor(() => {
    expect(el.querySelector(".mdmark-notice")).not.toBeNull();
  });
  const content = el.querySelector(".mdmark-content");
  expect(
    content?.innerHTML.startsWith(
      renderNotice({ name: "guide", source: "diff-blocks" }),
    ),
  ).toBe(true);
  expect(el.querySelector(".mdmark-diff-block")).toBeNull();
  expect(consoleError.mock.calls.flat()).toContain(error);
});

/** 差分のブロックの種類ごとに、包んだ段落の文字を上から順に返却する */
const blockParagraphs = ({
  el,
  kind,
}: {
  el: HTMLElement;
  kind: "add" | "del";
}): (string | undefined)[] => {
  return [
    ...el.querySelectorAll(`div.mdmark-diff-block[data-kind="${kind}"]`),
  ].map((block) => block.querySelector("p")?.textContent ?? undefined);
};

// 比較元を指定すると、取り出し元なしで変えたブロックを色分けして描く（正常系）
test("test_mount_when_base_markdown", async () => {
  // 準備
  const el = createElement();
  // 実行: 空行どうしで合わないよう、共通の段落 C を 2 行にする
  await mountTracked({
    el,
    opts: {
      markdown: "A\n\nB\n\nC1\nC2\n",
      baseMarkdown: "A\n\nC1\nC2\n\nD\n",
    },
  });
  // 検証
  expect(blockParagraphs({ el, kind: "add" })).toEqual(["B"]);
  expect(blockParagraphs({ el, kind: "del" })).toEqual(["D"]);
  expect(el.querySelector(".mdmark-diff-toggle")).toBeNull();
});

// 比較元が本文と同じなら色分けしない（正常系）
test("test_mount_when_base_markdown_same", async () => {
  // 準備
  const el = createElement();
  // 実行
  await mountTracked({
    el,
    opts: { markdown: "# A\n", baseMarkdown: "# A\n" },
  });
  // 検証
  expect(el.querySelector(".mdmark-diff-block")).toBeNull();
});

// update で比較元を差し替え、省くと前の比較元のまま、null で削除する（正常系）
test("test_mount_when_base_replaced", async () => {
  // 準備
  const el = createElement();
  const handle = await mountTracked({
    el,
    opts: {
      markdown: "A\n",
      baseMarkdown: "A\n\nB\n",
    },
  });
  // 実行・検証: 比較元を差し替える
  handle.update({ markdown: "A\n\nC\n", baseMarkdown: "A\n" });
  expect(blockParagraphs({ el, kind: "add" })).toEqual(["C"]);
  // 実行・検証: 省くと前の比較元のまま
  handle.update({ markdown: "A\n\nD\n" });
  expect(blockParagraphs({ el, kind: "add" })).toEqual(["D"]);
  // 実行・検証: null で削除する
  handle.update({ markdown: "A\n\nD\n", baseMarkdown: null });
  expect(el.querySelector(".mdmark-diff-block")).toBeNull();
});

// 比較元と取り出し元を両方渡すと、色分けに比較元を使用し、取り出し元は差分を開く UI にだけ使用する（正常系）
test("test_mount_when_base_with_diff_source", async () => {
  // 準備
  const calls: string[] = [];
  const diffSource = {
    revisions: (docId: string) => {
      calls.push(`revisions:${docId}`);
      return Promise.resolve(DIFF_REVISIONS);
    },
    content: ({ revisionId }: { revisionId: string }) => {
      calls.push(`content:${revisionId}`);
      return Promise.resolve("");
    },
  };
  const blocksEl = createElement();
  const buttonEl = createElement();
  const options = {
    markdown: "A\n\nB\n",
    baseMarkdown: "A\n",
    docId: "guide",
    diffSource,
  };
  // 実行
  await mountTracked({
    el: blocksEl,
    opts: { ...options, diffMode: "blocks" },
  });
  await mountTracked({
    el: buttonEl,
    opts: { ...options, diffMode: "button" },
  });
  // 検証
  await vi.waitFor(() => {
    expect(blockParagraphs({ el: blocksEl, kind: "add" })).toEqual(["B"]);
    expect(blockParagraphs({ el: buttonEl, kind: "add" })).toEqual(["B"]);
  });
  expect(buttonEl.querySelector(".mdmark-diff-toggle")).not.toBeNull();
  expect(calls).toEqual([]);
});

// 比較元が文字列でも null でもないと投げる（異常系）
test("test_mount_when_base_not_string", async () => {
  // 準備
  const { mount } = await loadMount();
  const el = createElement();
  el.innerHTML = "<p>前の中身</p>";
  const updated = createElement();
  const handle = await mountTracked({ el: updated, opts: { markdown: "# A" } });
  // 実行・検証: mount
  expect(() =>
    mount({ el, markdown: "# A", baseMarkdown: unchecked<string>(1) }),
  ).toThrow(TypeError);
  expect(() =>
    mount({ el, markdown: "# A", baseMarkdown: unchecked<string>(1) }),
  ).toThrow("baseMarkdown");
  expect(el.innerHTML).toBe("<p>前の中身</p>");
  // 実行・検証: update
  expect(() => {
    handle.update({ markdown: "# B", baseMarkdown: unchecked<string>(1) });
  }).toThrow(TypeError);
  expect(() => {
    handle.update({ markdown: "# B", baseMarkdown: unchecked<string>(1) });
  }).toThrow("baseMarkdown");
  expect(updated.querySelector("h1")?.textContent).toBe("A");
});

// 列の表示の通知が関数でないと投げる（異常系）
test("test_mount_when_columns_callback_not_function", async () => {
  // 準備
  const { mount } = await loadMount();
  const el = createElement();
  el.innerHTML = "<p>前の中身</p>";
  const opts = {
    markdown: "# A",
    onColumnsChange: unchecked<MountOptions["onColumnsChange"]>("x"),
  };
  // 実行・検証
  expect(() => mount({ el, ...opts })).toThrow(TypeError);
  expect(() => mount({ el, ...opts })).toThrow("onColumnsChange");
  expect(el.innerHTML).toBe("<p>前の中身</p>");
});

// 列の表示を切り替えると通知し、描いたときと update では通知しない（正常系）
test("test_mount_when_columns_changed", async () => {
  // 準備
  const el = createElement();
  const markdown = [
    '<!-- table: {"kind": "data", "columns": {"説明": {"hidden": true}}} -->',
    "",
    "| 名前 | 状態 | 説明 |",
    "| --- | --- | --- |",
    "| a | 完了 | 一つ目 |",
    "",
    "<!-- /table -->",
    "",
  ].join("\n");
  const onColumnsChange = vi.fn();
  const handle = await mountTracked({
    el,
    opts: { markdown, onColumnsChange },
  });
  // 実行・検証: 描いたときと update では呼ばない
  handle.update({ markdown });
  expect(onColumnsChange).not.toHaveBeenCalled();
  // 実行: テーブル設定で `状態` を目のアイコンで隠す
  el.querySelector<HTMLButtonElement>(
    "button.mdmark-table-settings-toggle",
  )?.click();
  el.querySelectorAll<HTMLButtonElement>(
    ".mdmark-table-settings button.mdmark-table-settings-eye",
  )[1]?.click();
  // 検証
  expect(onColumnsChange).toHaveBeenCalledTimes(1);
  expect(onColumnsChange).toHaveBeenCalledWith({
    tableIndex: 0,
    hidden: ["状態", "説明"],
  });
});

// 再生の開始の指定が関数でないと投げる（異常系）
test("test_mount_when_media_autoplay_not_function", async () => {
  // 準備
  const { mount } = await loadMount();
  const el = createElement();
  el.innerHTML = "<p>前の中身</p>";
  const opts = {
    markdown: "# A",
    mediaAutoplay: unchecked<MountOptions["mediaAutoplay"]>(false),
  };
  // 実行・検証
  expect(() => mount({ el, ...opts })).toThrow(TypeError);
  expect(() => mount({ el, ...opts })).toThrow("mediaAutoplay");
  expect(el.innerHTML).toBe("<p>前の中身</p>");
});

// 再生の開始の指定を記法の操作へ指定し、update の後も同じ関数を呼ぶ（正常系）
test("test_mount_when_media_autoplay", async () => {
  // 準備
  const el = createElement();
  const markdown = [
    "| 手順 | 操作 |",
    "| --- | --- |",
    "| 1 | ![素材 1](m1.mp4) |",
    "",
  ].join("\n");
  let played = 0;
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => {
    played += 1;
    return Promise.resolve();
  });
  const mediaAutoplay = vi.fn(() => false);
  const handle = await mountTracked({ el, opts: { markdown, mediaAutoplay } });
  // 実行・検証: 描いたときと update では呼ばない
  handle.update({ markdown });
  expect(mediaAutoplay).not.toHaveBeenCalled();
  // 実行
  el.querySelector<HTMLButtonElement>("button.mdmark-media-open")?.click();
  // 検証
  expect(mediaAutoplay).toHaveBeenCalledTimes(1);
  const video = el.querySelector("dialog.mdmark-media-modal video");
  expect(video).not.toBeNull();
  expect(video?.hasAttribute("autoplay")).toBe(false);
  expect(played).toBe(0);
});

/** 自動再生の動画・再生のボタン・画像・コードブロックを持つ本文 */
const MEDIA_MARKDOWN = [
  "![自動再生](auto.mp4){autoplay width=80}",
  "",
  "![操作の様子](demo.mp4){modal}",
  "",
  "![グラフ](chart.png)",
  "",
  "```ts",
  "const a = 1;",
  "```",
  "",
].join("\n");

/** `play` を、呼ばれた回数を記録する関数に差し替える */
const stubPlay = () =>
  vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(() => Promise.resolve());

// 描いた結果の中にも再生の開始の指定を適用し、1 回の操作を 1 回のみ処理する（正常系）
test("test_mount_when_markdown_preview_media", async () => {
  // 準備
  addStyles();
  const play = stubPlay();
  const mediaAutoplay = vi.fn(() => false);
  const el = createElement();
  await mountTracked({
    el,
    opts: {
      markdown: `\`\`\`\`markdown\n${MEDIA_MARKDOWN}\`\`\`\`\n`,
      mediaAutoplay,
    },
  });
  const preview = el.querySelector<HTMLElement>(".mdmark-code-preview");
  if (preview === null) {
    throw new Error("描いた結果が無い");
  }
  // 実行・検証: 自動再生の動画が画面に入る
  preview.querySelector('video[src="auto.mp4"]')?.scrollIntoView();
  await vi.waitFor(() => {
    expect(mediaAutoplay).toHaveBeenCalledTimes(1);
  });
  expect(play).not.toHaveBeenCalled();
  // 実行・検証: 再生のボタン・画像・コピーのボタンを押す
  expect(await countMediaDialogs(preview)).toBe(1);
  expect(mediaAutoplay).toHaveBeenCalledTimes(2);
  expect(play).not.toHaveBeenCalled();
  expect(await countImageDialogs(preview)).toBe(1);
  expect(await countCopies(preview)).toBe(1);
});

// 左右に並べる差分の中にも再生の開始の指定を適用し、1 回の操作を 1 回のみ処理する（正常系）
test("test_mount_when_side_by_side_media", async () => {
  // 準備
  addStyles();
  await widenViewport();
  const play = stubPlay();
  const mediaAutoplay = vi.fn(() => false);
  const el = createElement();
  el.style.width = "1280px";
  const contents: Record<string, string> = {
    r1: `前の段落\n\n${MEDIA_MARKDOWN}`,
    r2: `後の段落\n\n${MEDIA_MARKDOWN}`,
  };
  await mountTracked({
    el,
    opts: {
      markdown: "本文",
      docId: "guide",
      diffMode: "side-by-side",
      diffControls: false,
      mediaAutoplay,
      diffSource: {
        revisions: () =>
          Promise.resolve([
            { id: "r2", at: "2026-10-19T07:40:00Z" },
            { id: "r1", at: "2026-10-18T00:12:00Z" },
          ]),
        content: ({ revisionId }) =>
          Promise.resolve(contents[revisionId] ?? ""),
      },
    },
  });
  // 実行・検証: 前の列と後の列の自動再生の動画が画面に入る
  await vi.waitFor(() => {
    expect(mediaAutoplay).toHaveBeenCalledTimes(2);
  });
  expect(play).not.toHaveBeenCalled();
  const after = el.querySelectorAll(".mdmark-diff-pair-col")[1];
  if (after === undefined) {
    throw new Error("後の列が無い");
  }
  // 実行・検証: 再生のボタン・画像・コピーのボタンを押す
  expect(await countMediaDialogs(after)).toBe(1);
  expect(mediaAutoplay).toHaveBeenCalledTimes(3);
  expect(play).not.toHaveBeenCalled();
  expect(await countImageDialogs(after)).toBe(1);
  expect(await countCopies(after)).toBe(1);
});

// 設定でオフの機能を本文のマーカーでオンにした場合も、左右に並べる差分の中で操作できる（正常系）
test("test_mount_when_side_by_side_feature_marker", async () => {
  // 準備
  addStyles();
  await widenViewport();
  const played: HTMLMediaElement[] = [];
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    played.push(this);
    return Promise.resolve();
  });
  const el = createElement();
  el.style.width = "1280px";
  const contentOf = (word: string): string =>
    `<!-- features: {"media": true} -->\n\n${word}の段落\n\n${MEDIA_MARKDOWN}`;
  const contents: Record<string, string> = {
    r1: contentOf("前"),
    r2: contentOf("後"),
  };
  // 実行
  await mountTracked({
    el,
    opts: {
      markdown: contentOf("後"),
      config: { features: { media: false } },
      docId: "guide",
      diffMode: "side-by-side",
      diffControls: false,
      diffSource: {
        revisions: () =>
          Promise.resolve([
            { id: "r2", at: "2026-10-19T07:40:00Z" },
            { id: "r1", at: "2026-10-18T00:12:00Z" },
          ]),
        content: ({ revisionId }) =>
          Promise.resolve(contents[revisionId] ?? ""),
      },
    },
  });
  // 検証: 前の列と後の列の動画が、読み込みと再生を始める
  /** 前の列と後の列の、自動再生の動画 */
  const videosOf = () => [
    ...el.querySelectorAll<HTMLVideoElement>(
      '.mdmark-diff-pair-col video[src="auto.mp4"]',
    ),
  ];
  await vi.waitFor(() => {
    expect(videosOf()).toHaveLength(2);
    expect(new Set(played)).toEqual(new Set(videosOf()));
  });
  expect(played).toHaveLength(2);
  for (const video of videosOf()) {
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(video.hasAttribute("autoplay")).toBe(true);
  }
  // 実行・検証: 後の列の再生のボタンを押す
  const after = el.querySelectorAll(".mdmark-diff-pair-col")[1];
  if (after === undefined) {
    throw new Error("後の列が無い");
  }
  expect(await countMediaDialogs(after)).toBe(1);
});

// どの描き方でも、離れた動画の読み込みを遅らせる（正常系）
test("test_mount_when_media_deferred", async () => {
  // 準備
  const markdown = [
    ...Array.from({ length: 400 }, () => "段落"),
    "![操作](demo.mp4){autoplay}",
  ].join("\n\n");
  const { renderForMount } = await loadMount();
  /** 描いた動画の、読み込みと自動再生の属性 */
  const stateOf = (el: HTMLElement) => {
    const video = el.querySelector("figure.mdmark-media video");
    return {
      preload: video?.getAttribute("preload"),
      autoplay: video?.hasAttribute("autoplay"),
      src: video?.getAttribute("src"),
    };
  };
  const plain = createElement();
  const colored = createElement();
  const rendered = createElement();
  const updated = createElement();
  // 実行
  await mountTracked({ el: plain, opts: { markdown } });
  await mountTracked({
    el: colored,
    opts: { markdown, baseMarkdown: "前の本文\n" },
  });
  await mountTracked({
    el: rendered,
    opts: await renderForMount({ markdown }),
  });
  const handle = await mountTracked({ el: updated, opts: { markdown: "a" } });
  handle.update({ markdown });
  // 検証
  for (const el of [plain, colored, rendered, updated]) {
    expect(stateOf(el)).toEqual({
      preload: "none",
      autoplay: false,
      src: "demo.mp4",
    });
  }
});

// 読み込みと保存の関数の update・remove が関数でないと投げる（異常系）
test("test_mount_when_comment_store_edit_invalid", async () => {
  // 準備
  const { mount } = await loadMount();
  const el = createElement();
  el.innerHTML = "<p>前の中身</p>";
  const commentStore = unchecked<MountOptions["commentStore"]>({
    load: () => [],
    save: () => ({
      id: "c1",
      quote: "a",
      prefix: "",
      suffix: "",
      body: "b",
    }),
    update: 1,
  });
  // 実行・検証
  expect(() =>
    mount({ el, markdown: "# A", docId: "guide", commentStore }),
  ).toThrow(TypeError);
  expect(() =>
    mount({ el, markdown: "# A", docId: "guide", commentStore }),
  ).toThrow("commentStore");
  expect(el.innerHTML).toBe("<p>前の中身</p>");
});

/** 部品のモジュールを読み込む処理を読み込む */
const loadPartModules = () => import("../../../src/part-modules.ts");

/** 代役のコメントのモジュールが呼ばれたことを記録する場所（グローバル） */
declare global {
  var __mdmarkMountCommentsTest:
    | { reload: number; focus: string[] }
    | undefined;
}

// reloadComments・focusComment を今の描画の部品に任せ、destroy の後は呼ばない（正常系）
test("test_mount_when_comments_delegated", async () => {
  // 準備
  const recorder = { reload: 0, focus: [] satisfies string[] };
  globalThis.__mdmarkMountCommentsTest = recorder;
  const { clearPartModules, partModuleLoaders, setPartModuleLoader } =
    await loadPartModules();
  clearPartModules();
  const url = URL.createObjectURL(
    new Blob(
      [
        `const rec = globalThis.__mdmarkMountCommentsTest;
export async function attachComments() {
  return {
    detach: () => {},
    reload: async () => { rec.reload += 1; },
    focus: (id) => { rec.focus.push(id); },
  };
}`,
      ],
      { type: "text/javascript" },
    ),
  );
  setPartModuleLoader({
    name: "comments",
    loader: () => import(/* @vite-ignore */ url),
  });
  try {
    const el = createElement();
    const handle = await mountTracked({
      el,
      opts: {
        markdown: "本文",
        config: { features: { comments: true } },
        docId: "guide",
        commentStore: { load: () => Promise.resolve([]), save: vi.fn() },
      },
    });
    // 実行
    await handle.reloadComments();
    handle.focusComment("c1");
    handle.destroy();
    await handle.reloadComments();
    handle.focusComment("c1");
    // 検証
    expect(recorder.reload).toBe(1);
    expect(recorder.focus).toEqual(["c1"]);
  } finally {
    clearPartModules();
    partModuleLoaders.clear();
    URL.revokeObjectURL(url);
    globalThis.__mdmarkMountCommentsTest = undefined;
  }
});

// 文字列・null・undefined は経由する（正常系）
test("test_check_base_markdown", async () => {
  // 準備
  const checkBaseMarkdown: typeof MountModule.checkBaseMarkdown = (
    await loadMount()
  ).checkBaseMarkdown;
  // 実行・検証
  for (const value of ["# A", "", null, undefined]) {
    expect(() => {
      checkBaseMarkdown(value);
    }).not.toThrow();
  }
});

// それ以外は投げる（異常系）
test("test_check_base_markdown_when_invalid", async () => {
  // 準備
  const checkBaseMarkdown: typeof MountModule.checkBaseMarkdown = (
    await loadMount()
  ).checkBaseMarkdown;
  // 実行・検証
  for (const value of [1, {}]) {
    expect(() => {
      checkBaseMarkdown(value);
    }).toThrow(TypeError);
    expect(() => {
      checkBaseMarkdown(value);
    }).toThrow("baseMarkdown");
  }
});

/** 根の要素に `data-ran` を付ける `js` の範囲のコード */
const RANGE_SCRIPT_CODE =
  'export default (root) => { root.dataset.ran = "1"; };';

// 描くたびに範囲のスクリプトを動かし、再描画する前と `destroy` で範囲の `destroy` を呼ぶ（正常系）
test("test_mount_when_range_scripts", async () => {
  // 準備
  const { setEmbeddedHtmlScripts } = await import(
    "../../../src/html-scripts.ts"
  );
  let destroyed = 0;
  setEmbeddedHtmlScripts(
    new Map([
      [
        `${RANGE_SCRIPT_CODE}\n`,
        () => (root: HTMLElement) => {
          root.dataset["ran"] = "1";
          return () => {
            destroyed += 1;
          };
        },
      ],
    ]),
  );
  const el = createElement();
  const markdown = [
    "<!-- html -->",
    "",
    "```html",
    "<p>範囲</p>",
    "```",
    "",
    "```js",
    RANGE_SCRIPT_CODE,
    "```",
    "",
    "<!-- /html -->",
    "",
  ].join("\n");
  try {
    // 実行・検証: 描いた後に動く
    const handle = await mountTracked({
      el,
      opts: {
        markdown,
        config: { features: { "html-scripts": true } },
      },
    });
    await vi.waitFor(() => {
      expect(
        el.querySelector<HTMLElement>("div.mdmark-html")?.dataset["ran"],
      ).toBe("1");
    });
    // 実行・検証: 再描画する前に呼ぶ
    handle.update({ markdown });
    expect(destroyed).toBe(1);
    await vi.waitFor(() => {
      expect(
        el.querySelector<HTMLElement>("div.mdmark-html")?.dataset["ran"],
      ).toBe("1");
    });
    // 実行・検証: 片付けで呼ぶ
    handle.destroy();
    expect(destroyed).toBe(2);
  } finally {
    setEmbeddedHtmlScripts(undefined);
  }
});

// 外観の指定を持つ範囲の外の図も map の図で描き、mermaid を読み込まない（正常系）
test(
  "test_mount_when_plain_mermaid_styled",
  async () => {
    // 準備: map の部品のモジュールはソースから読み込み、mermaid のモジュールの読み込みを記録する
    addStyles();
    const { clearPartModules, partModuleLoaders, setPartModuleLoader } =
      await import("../../../src/part-modules.ts");
    clearPartModules();
    setPartModuleLoader({
      name: "map",
      loader: () => import("../../../src/map/index.ts"),
    });
    const mermaidLoads: string[] = [];
    setPartModuleLoader({
      name: "mermaid",
      loader: () => {
        mermaidLoads.push("mermaid");
        return import(/* @vite-ignore */ MERMAID_URL);
      },
    });
    const el = createElement();
    const markdown = [
      "```mermaid",
      "flowchart LR",
      "  A --> B",
      "  style A fill:#f9f",
      "```",
      "",
      "```mermaid",
      "sequenceDiagram",
      "  A->>B: 送る",
      "```",
      "",
    ].join("\n");
    const config = { mermaid: { url: MERMAID_URL } };
    const counts = () => [
      el.querySelectorAll('figure.mdmark-diagram[data-diagram="mermaid"]')
        .length,
      el.querySelectorAll('figure.mdmark-diagram[data-diagram="map"]').length,
    ];
    // 実行
    const handle = await mountTracked({ el, opts: { markdown, config } });
    await vi.waitFor(
      () => {
        expect(counts()).toEqual([0, 2]);
      },
      {
        timeout: MERMAID_WAIT_MS,
      },
    );
    handle.update({ markdown });
    await vi.waitFor(
      () => {
        expect(counts()).toEqual([0, 2]);
      },
      {
        timeout: MERMAID_WAIT_MS,
      },
    );
    // 検証
    expect(counts()).toEqual([0, 2]);
    expect(mermaidLoads).toEqual([]);
    handle.destroy();
    expect(counts()).toEqual([0, 0]);
    clearPartModules();
    partModuleLoaders.clear();
  },
  MERMAID_WAIT_MS * 2 + 30_000,
);

/** 代役の部品のモジュールが呼ばれたことを記録する場所 */
type Recorder = { attached: Element[]; detached: number };

/** 代役の部品のモジュールが書き込む記録の配置場所（グローバル） */
declare global {
  var __mdmarkMountTest: Recorder | undefined;
}

/** attachView が呼ばれた要素と削除した回数を記録する、ビューの代役のモジュールのコード */
const VIEW_MODULE_CODE = `
const rec = globalThis.__mdmarkMountTest;
export function drawView() { return () => {}; }
export function attachView(view) {
  rec.attached.push(view);
  return () => { rec.detached += 1; };
}
`;

/** ビューのマーカーを持つ文書 */
const VIEW_MARKDOWN = [
  '<!-- view: {"board": {"group": {"column": "状態"}}} -->',
  "",
  "| タイトル | 状態 |",
  "| --- | --- |",
  "| a | 未着手 |",
  "",
  "<!-- /view -->",
  "",
].join("\n");

/** attachComments が受けた root を記録する、コメントの代役のモジュールのコード */
const COMMENTS_MODULE_CODE = `
const rec = globalThis.__mdmarkMountTest;
export async function attachComments({ root }) {
  rec.attached.push(root);
  return {
    detach: () => { rec.detached += 1; },
    reload: async () => {},
    focus: () => {},
  };
}
`;

/** 部品の代役のモジュールを登録して `run` を実行し、後始末をする */
const withStubPart = async ({
  part,
  run,
}: {
  part: { name: PartName; code: string };
  run: (record: Recorder) => Promise<void>;
}): Promise<void> => {
  const record: Recorder = { attached: [], detached: 0 };
  globalThis.__mdmarkMountTest = record;
  const { clearPartModules, partModuleLoaders, setPartModuleLoader } =
    await loadPartModules();
  clearPartModules();
  partModuleLoaders.clear();
  const url = URL.createObjectURL(
    new Blob([part.code], { type: "text/javascript" }),
  );
  setPartModuleLoader({
    name: part.name,
    loader: () => import(/* @vite-ignore */ url),
  });
  try {
    await run(record);
  } finally {
    for (const handle of handles.splice(0)) {
      handle.destroy();
    }
    clearPartModules();
    partModuleLoaders.clear();
    URL.revokeObjectURL(url);
    globalThis.__mdmarkMountTest = undefined;
  }
};

// ビューの部品と、描いた結果の中の入れ子の mount が描き終えるまで whenDrawn が解決しない（正常系）
test("test_mount_when_drawn_awaited", async () => {
  await withStubPart({
    part: { name: "view", code: VIEW_MODULE_CODE },
    run: async (record) => {
      // 準備
      const { partModuleLoaders } = await loadPartModules();
      const load = partModuleLoaders.get("view");
      const gate = createSignal();
      partModuleLoaders.set("view", async () => {
        await gate.promise;
        return load?.() ?? {};
      });
      const el = createElement();
      const handle = await mountTracked({
        el,
        opts: {
          markdown: `${VIEW_MARKDOWN}\n\`\`\`\`markdown\n${VIEW_MARKDOWN}\`\`\`\`\n`,
        },
      });
      // 実行
      const drawn = handle.whenDrawn();
      // 検証
      expect(await isSettled(drawn)).toBe(false);
      gate.resolve();
      await expect(drawn).resolves.toBeUndefined();
      const views = [...el.querySelectorAll("div.mdmark-view")];
      expect(views.map((view) => record.attached.includes(view))).toEqual([
        true,
        true,
      ]);
      expect(views[1]?.closest(".mdmark-code-preview")).not.toBeNull();
    },
  });
});

// 待つ間に destroy すると whenDrawn が解決する（正常系）
test("test_mount_when_drawn_awaited_after_destroy", async () => {
  await withStubPart({
    part: { name: "view", code: VIEW_MODULE_CODE },
    run: async () => {
      // 準備
      const { partModuleLoaders } = await loadPartModules();
      partModuleLoaders.set("view", () => new Promise(() => {}));
      const handle = await mountTracked({
        el: createElement(),
        opts: { markdown: VIEW_MARKDOWN },
      });
      const drawn = handle.whenDrawn();
      // 実行
      handle.destroy();
      // 検証
      await expect(drawn).resolves.toBeUndefined();
      await expect(handle.whenDrawn()).resolves.toBeUndefined();
    },
  });
});

// ビューのマーカーがあると部品を付け、再描画すると前の部品を削除する（正常系）
test("test_mount_when_view_marked", async () => {
  await withStubPart({
    part: { name: "view", code: VIEW_MODULE_CODE },
    run: async (record) => {
      // 準備
      const el = createElement();
      // 実行
      const handle = await mountTracked({
        el,
        opts: { markdown: VIEW_MARKDOWN },
      });
      await settlePart("view");
      await vi.waitFor(() => {
        expect(record.attached).toHaveLength(1);
      });
      // 検証
      expect(record.attached[0]).toBe(el.querySelector("div.mdmark-view"));
      expect(record.detached).toBe(0);
      // 実行
      handle.update({ markdown: "マーカーの無い文書\n" });
      // 検証
      await vi.waitFor(() => {
        expect(record.detached).toBe(1);
      });
    },
  });
});

// 右側の目次が無くても、コメントの機能では本文を列に包む（正常系）
test("test_mount_when_comments_without_side_toc", async () => {
  await withStubPart({
    part: { name: "comments", code: COMMENTS_MODULE_CODE },
    run: async (record) => {
      // 準備
      addStyles();
      const el = createElement();
      // 実行
      const handle = await mountTracked({
        el,
        opts: {
          markdown: "見出しの無い段落\n",
          config: { features: { comments: true } },
          commentStore: {
            load: () => Promise.resolve([]),
            save: ({ comment }) => Promise.resolve({ ...comment, id: "c1" }),
          },
          docId: "doc",
        },
      });
      await settlePart("comments");
      await vi.waitFor(() => {
        expect(record.attached).toHaveLength(1);
      });
      // 検証
      const content = el.firstElementChild as HTMLElement;
      expect(content.matches("div.mdmark-content")).toBe(true);
      expect(record.attached[0]).toBe(content);
      // 実行
      const margin = document.createElement("div");
      margin.className = "mdmark-comment-margin";
      margin.style.height = "20px";
      content.after(margin);
      // 検証
      const contentRect = content.getBoundingClientRect();
      const marginRect = margin.getBoundingClientRect();
      expect(marginRect.top).toBeCloseTo(contentRect.top, 0);
      expect(marginRect.left).toBeGreaterThan(contentRect.right);
      // 実行
      handle.destroy();
      // 検証
      expect(el.childNodes).toHaveLength(0);
    },
  });
});

// 描いた結果の中に外の文書の操作を二重に付けない（正常系）
test("test_mount_when_markdown_preview", async () => {
  // 準備
  const markdown = [
    "````markdown",
    "```ts",
    "if (ok) {",
    "  run();",
    "}",
    "```",
    "",
    "本文[^1]",
    "",
    "[^1]: 脚注",
    "````",
    "",
  ].join("\n");
  const el = createElement();
  const handle = await mountTracked({ el, opts: { markdown } });
  /** 描いた結果の中の開閉のボタンを 1 回押し、押す前と後の状態を返却する */
  const pressFold = () => {
    const preview = el.querySelector(".mdmark-code-preview") as HTMLElement;
    const fold = preview.querySelector(
      "button.mdmark-code-fold",
    ) as HTMLButtonElement;
    const before = fold.getAttribute("aria-expanded");
    fold.click();
    return {
      before,
      after: fold.getAttribute("aria-expanded"),
      hidden: preview.querySelectorAll(".mdmark-code-line[hidden]").length,
      copies: preview.querySelectorAll("button.mdmark-code-copy").length,
      raws: el.querySelectorAll("button.mdmark-code-raw").length,
    };
  };
  // 実行
  const first = pressFold();
  handle.update({ markdown });
  const second = pressFold();
  handle.destroy();
  // 検証: どちらの時点でも 1 回だけ切り替わり、ボタンは 1 つずつ
  for (const result of [first, second]) {
    expect(result).toEqual({
      before: "true",
      after: "false",
      hidden: 1,
      copies: 1,
      raws: 1,
    });
  }
  expect(el.querySelector(".mdmark-code-preview")).toBeNull();
});

// URL の #ID が描いた結果の中の見出しと同じでも、描いた結果の中へは移らない（正常系）
test("test_mount_when_markdown_preview_hash", async () => {
  // 準備
  history.replaceState(null, "", "#見出し");
  const markdown = [
    "## 見出し",
    "",
    "本文",
    "",
    "```markdown",
    "## 見出し",
    "",
    "| 名前 |",
    "| --- |",
    "| a |",
    "```",
    "",
  ].join("\n");
  const scrolled: Element[] = [];
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (
    this: Element,
  ) {
    scrolled.push(this);
  });
  const el = createElement();
  // 実行
  await mountTracked({ el, opts: { markdown } });
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  // 検証: 描いた結果はあり、移った要素は全て描いた結果の外
  const preview = el.querySelector(".mdmark-code-preview") as HTMLElement;
  expect(preview.querySelector("h2")).not.toBeNull();
  expect(scrolled.filter((element) => preview.contains(element))).toEqual([]);
});

/** 書き出しと同じ処理で、Markdown を描いた結果と純粋な Markdown を作る */
const renderedOf = async ({
  markdown,
  config = {},
}: {
  markdown: string;
  config?: MountOptions["config"];
}) => {
  const { renderDocument } = await import("../../../src/render/index.ts");
  const { resolveConfig } = await import("../../../src/config.ts");
  const { toPureMarkdown } = await import(
    "../../../src/markdown/pure-markdown.ts"
  );
  const result = renderDocument({
    markdown,
    config: resolveConfig({ config }),
  });
  const rendered = {
    html: result.html,
    features: result.features,
    page: result.page,
    paramDefinitions: result.paramDefinitions,
    extensionDefinitions: result.extensionDefinitions,
  };
  const pure = await toPureMarkdown({ markdown, config });
  return { rendered, pureMarkdown: pure.markdown };
};

// 描いた結果から描くページの設定・表・タブを持つ文書
const RENDERED_MARKDOWN = [
  '<!-- page: {"scheme": "dark"} -->',
  "",
  "# 手引き",
  "",
  TABLE_MARKDOWN,
  TABS_MARKDOWN,
].join("\n");

// 描いた結果を要素に入れ、Markdown から描いたときと同じ HTML と操作にする（正常系）
test("test_mount_with_rendered", async () => {
  // 準備
  const writeText = vi.fn<(text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  stubClipboard(writeText);
  const fromMarkdown = createElement();
  const fromRendered = createElement();
  const { rendered, pureMarkdown } = await renderedOf({
    markdown: RENDERED_MARKDOWN,
  });
  try {
    // 実行
    await mountTracked({
      el: fromMarkdown,
      opts: { markdown: RENDERED_MARKDOWN },
    });
    await mountTracked({ el: fromRendered, opts: { rendered, pureMarkdown } });
    // 検証
    // 表・タブ・見出しの文字の要素の id はページの中の通し番号を持つため、番号を除いて比べる
    const content = (el: HTMLElement) =>
      el
        .querySelector(".mdmark-content")
        ?.innerHTML.replaceAll(
          /(mdmark-(?:table|tabs|heading-label))-\d+/g,
          "$1-n",
        );
    expect(content(fromRendered)).toBeDefined();
    expect(content(fromRendered)).toBe(content(fromMarkdown));
    expect(fromRendered.classList.contains("mdmark-theme-dark")).toBe(true);
    const sortButton =
      fromRendered.querySelector<HTMLButtonElement>("thead th button");
    expect(sortButton).not.toBeNull();
    const copy = fromRendered.querySelector<HTMLButtonElement>(
      'button[data-markdown="copy"]',
    );
    copy?.click();
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText).toHaveBeenCalledWith(pureMarkdown);
  } finally {
    restoreClipboard();
  }
});

// 描いた結果の paramDefinitions で操作できる部品を付ける（正常系）
test("test_mount_with_rendered_param", async () => {
  // 準備
  const el = createElement();
  const { rendered, pureMarkdown } = await renderedOf({
    markdown: wrapDirective({ directive: "param", json: STRENGTH_TEXT }),
  });
  // 実行
  await mountTracked({ el, opts: { rendered, pureMarkdown } });
  const slider = el.querySelector<HTMLInputElement>('input[type="range"]');
  const before = el.querySelector("output")?.textContent;
  if (!slider) {
    throw new Error("スライダーが描かれていない");
  }
  slider.value = String(Number(slider.max));
  slider.dispatchEvent(new Event("input", { bubbles: true }));
  // 検証
  expect(rendered.paramDefinitions).toHaveLength(1);
  expect(el.querySelector("output")?.textContent).not.toBe(before);
});

// pureMarkdown が無いとき、Markdown のコピーとエクスポートのボタンを配置しない（正常系）
test("test_mount_when_rendered_without_pure_markdown", async () => {
  // 準備
  const el = createElement();
  const config = { features: { "markdown-buttons": true } };
  const { rendered } = await renderedOf({
    markdown: "# 手引き\n\n## 導入\n",
    config,
  });
  // 実行
  await mountTracked({ el, opts: { rendered, config } });
  // 検証
  expect(el.querySelector(".mdmark-side-toc")).not.toBeNull();
  expect(el.querySelector('button[data-markdown="copy"]')).toBeNull();
});

// markdown も rendered も無いときと、rendered を baseMarkdown と一緒に指定したときに TypeError を投げる（異常系）
test("test_mount_when_rendered_invalid", async () => {
  // 準備
  const { mount } = await loadMount();
  const empty = createElement();
  const mixed = createElement();
  const { rendered } = await renderedOf({ markdown: "# 手引き\n" });
  // 実行・検証
  const thrownBy = (run: () => unknown): unknown => {
    try {
      run();
    } catch (error) {
      return error;
    }
    return undefined;
  };
  const emptyError = thrownBy(() =>
    mount({ el: empty, ...({} satisfies MountOptions) }),
  );
  const mixedError = thrownBy(() =>
    mount({
      el: mixed,
      ...({ rendered, baseMarkdown: "# 前\n" } satisfies MountOptions),
    }),
  );
  expect(emptyError).toBeInstanceOf(TypeError);
  expect(errorOf(emptyError).message).toMatch(/markdown/);
  expect(errorOf(emptyError).message).toMatch(/rendered/);
  expect(mixedError).toBeInstanceOf(TypeError);
  expect(errorOf(mixedError).message).toMatch(/rendered/);
  expect(errorOf(mixedError).message).toMatch(/baseMarkdown/);
  expect(empty.innerHTML).toBe("");
  expect(mixed.innerHTML).toBe("");
});

// 描いた結果の 5 つの項目と純粋な Markdown を返却し、元の Markdown のマーカーを残さない（正常系）
test("test_render_for_mount", async () => {
  // 準備
  const { renderForMount } = await loadMount();
  const markdown = [
    "# 文書",
    "",
    "<!-- 原本だけの目印 -->",
    "",
    '<!-- features: {"print": false} -->',
    "",
    '<!-- table: {"kind": "data"} -->',
    "",
    "| a | b |",
    "| --- | --- |",
    "| 1 | 2 |",
    "",
    "<!-- /table -->",
    "",
    wrapDirective({ directive: "param", json: STRENGTH_TEXT }),
    "",
  ].join("\n");
  // 実行
  const { rendered, pureMarkdown } = await renderForMount({ markdown });
  // 検証
  expect(Object.keys(rendered).sort()).toEqual([
    "extensionDefinitions",
    "features",
    "html",
    "page",
    "paramDefinitions",
  ]);
  expect(rendered.features["print"]).toBe(false);
  expect(rendered.paramDefinitions).toHaveLength(1);
  for (const text of [rendered.html, pureMarkdown]) {
    expect(text).not.toContain("原本だけの目印");
    expect(text).not.toContain("<!-- table");
  }
});

// 文字列でない Markdown は TypeError（異常系）
test("test_render_for_mount_when_not_string", async () => {
  // 準備
  const { renderForMount } = await loadMount();
  // 実行・検証
  await expect(
    renderForMount({ markdown: unchecked<string>(null) }),
  ).rejects.toBeInstanceOf(TypeError);
});

// 設定の code.wrap を折り返しの切り替えの既定に渡し、update でも同じ値を使用する（正常系）
test("test_mount_when_code_wrap_given", async () => {
  // 準備
  const el = createElement();
  const markdown = ["```ts", "const a = 1;", "```", ""].join("\n");
  const handle = await mountTracked({
    el,
    opts: {
      markdown,
      config: { code: { wrap: true } } satisfies MountOptions["config"],
    },
  });
  const states = (): [boolean, string | null] => {
    const pre = el.querySelector(".mdmark-code pre");
    const toggle = el.querySelector(".mdmark-code-wrap-toggle");
    return [
      pre?.classList.contains("mdmark-code-wrap") ?? false,
      toggle?.getAttribute("aria-pressed") ?? null,
    ];
  };
  const first = states();
  // 実行
  handle.update({ markdown });
  // 検証
  expect(first).toEqual([true, "true"]);
  expect(states()).toEqual([true, "true"]);
});

/** 閉じたセクション・details の範囲・組の無いタブ・表を持つ文書 */
const DOCUMENT_STATE_MARKDOWN = [
  "## 概要",
  "",
  '<!-- section: {"open": false} -->',
  "",
  "概要の段落",
  "",
  '<!-- details: {"title": "手順"} -->',
  "",
  "手順の段落",
  "",
  "<!-- /details -->",
  "",
  "<!-- tabs -->",
  "",
  "### A",
  "",
  "a",
  "",
  "### B",
  "",
  "b",
  "",
  "<!-- /tabs -->",
  "",
  '<!-- table: {"kind": "data"} -->',
  "",
  "| 名前 | 値 |",
  "| --- | --- |",
  "| a | 10 |",
  "| b | 2 |",
  "| c | 33 |",
  "",
  "<!-- /table -->",
  "",
].join("\n");

/** セクションと details を開き、2 つ目のタブを押し、表を値の降順に並べる */
const operateDocumentState = async (el: HTMLElement): Promise<void> => {
  el.querySelector<HTMLButtonElement>(
    '[aria-controls="section-概要"]',
  )?.click();
  const details = el.querySelector<HTMLDetailsElement>(
    "details.mdmark-collapsible",
  );
  details?.querySelector("summary")?.click();
  await new Promise((resolve) =>
    details?.addEventListener("toggle", resolve, { once: true }),
  );
  [...el.querySelectorAll<HTMLElement>('[role="tab"]')]
    .find((tab) => tab.textContent === "B")
    ?.click();
  el.querySelectorAll("thead th")[1]
    ?.querySelector<HTMLButtonElement>(".mdmark-sort")
    ?.click();
};

/** 表の値の列の文字 */
const valueTexts = (el: HTMLElement): string[] => {
  return [...el.querySelectorAll("tbody tr")].map(
    (row) => row.querySelectorAll("td")[1]?.textContent ?? "",
  );
};

/** sessionStorage の文書の状態のキー */
const documentStateKeys = (): string[] => {
  return Object.keys(sessionStorage).filter((key) =>
    key.startsWith("mdmark-document-state:"),
  );
};

// 文書のキーで、読者が変えた状態を描き直した mount で戻す（正常系）
test("test_mount_when_document_key", async () => {
  // 準備
  sessionStorage.clear();
  const el = createElement();
  const handle = await mountTracked({
    el,
    opts: {
      markdown: DOCUMENT_STATE_MARKDOWN,
      documentKey: "guide.md",
    },
  });
  await operateDocumentState(el);
  handle.destroy();
  // 実行
  await mountTracked({
    el,
    opts: {
      markdown: DOCUMENT_STATE_MARKDOWN,
      documentKey: "guide.md",
    },
  });
  // 検証
  expect(sectionBody({ el, id: "概要" }).hasAttribute("hidden")).toBe(false);
  expect(
    el.querySelector<HTMLDetailsElement>("details.mdmark-collapsible")?.open,
  ).toBe(true);
  expect(
    el.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
  ).toBe("B");
  expect(valueTexts(el)).toEqual(["33", "10", "2"]);
  expect(documentStateKeys()).toHaveLength(1);
  sessionStorage.clear();
});

// 文書のキーが無ければ保たない（正常系）
test("test_mount_when_document_key_omitted", async () => {
  for (const documentKey of [undefined, ""]) {
    // 準備
    sessionStorage.clear();
    const el = createElement();
    const options = {
      markdown: DOCUMENT_STATE_MARKDOWN,
      ...(documentKey === undefined ? {} : { documentKey }),
    };
    const handle = await mountTracked({ el, opts: options });
    await operateDocumentState(el);
    handle.destroy();
    // 実行
    await mountTracked({ el, opts: options });
    // 検証
    expect(sectionBody({ el, id: "概要" }).getAttribute("hidden")).toBe(
      "until-found",
    );
    expect(
      el.querySelector<HTMLDetailsElement>("details.mdmark-collapsible")?.open,
    ).toBe(false);
    expect(
      el.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
    ).toBe("A");
    expect(valueTexts(el)).toEqual(["10", "2", "33"]);
    expect(sessionStorage.length).toBe(0);
  }
});

/** グループ `lib` を持つ map の構成図・pie の mermaid の図・再生バーを持つ動画を持つ文書 */
const MAP_STATE_MARKDOWN = [
  "<!-- map -->",
  "",
  "```mermaid",
  "flowchart LR",
  "  subgraph lib [ライブラリ]",
  "    A[読み取り] --> B[描画]",
  "  end",
  "```",
  "",
  "<!-- /map -->",
  "",
  "```mermaid",
  "pie",
  '  "犬" : 3',
  '  "猫" : 2',
  "```",
  "",
  "![素材](clip.mp4)",
  "",
].join("\n");

/** map の部品をソースから読み込み、mermaid は手元のモジュールから読み込む */
const useLocalParts = async (): Promise<void> => {
  addStyles();
  const { clearPartModules, setPartModuleLoader } = await import(
    "../../../src/part-modules.ts"
  );
  clearPartModules();
  setPartModuleLoader({
    name: "map",
    loader: () => import("../../../src/map/index.ts"),
  });
  setPartModuleLoader({
    name: "mermaid",
    loader: () => import(/* @vite-ignore */ MERMAID_URL),
  });
};

/** map の図・mermaid の図・動画を描き終えるまで待つ */
const waitParts = async (el: HTMLElement): Promise<void> => {
  await vi.waitFor(
    () => {
      expect(el.querySelector('[data-group-toggle="lib"]')).not.toBeNull();
      expect(
        el.querySelector(
          'figure.mdmark-diagram[data-diagram="mermaid"] .mdmark-diagram-resize',
        ),
      ).not.toBeNull();
      expect(el.querySelector(".mdmark-media-resize")).not.toBeNull();
    },
    { timeout: MERMAID_WAIT_MS },
  );
};

/** map の図の lib を閉じ、mermaid の図の高さと動画の幅をキーで変えて、変えた後の値を返す */
const operateMapState = async (
  el: HTMLElement,
): Promise<{ height: string; mapHeight: string; width: string }> => {
  const mapHeight = enlargeMap(el);
  el.querySelector<HTMLButtonElement>(
    '[data-group-toggle="lib"][aria-expanded="true"]',
  )?.click();
  await vi.waitFor(() => {
    expect(
      el.querySelector('.map-closed-group[data-group="lib"]'),
    ).not.toBeNull();
  });
  const resize = el.querySelector<HTMLElement>(
    'figure.mdmark-diagram[data-diagram="mermaid"] .mdmark-diagram-resize',
  );
  resize?.focus();
  await userEvent.keyboard("{ArrowDown}{ArrowDown}");
  const media = el.querySelector<HTMLElement>(".mdmark-media-resize");
  media?.focus();
  await userEvent.keyboard("{ArrowUp}");
  return {
    height:
      el.querySelector<HTMLElement>(
        'figure.mdmark-diagram[data-diagram="mermaid"] .mdmark-diagram-viewport',
      )?.style.height ?? "",
    mapHeight,
    width:
      el
        .querySelector<HTMLElement>("figure.mdmark-media")
        ?.style.getPropertyValue("--mdmark-image-width") ?? "",
  };
};

// 文書のキーで map の図・図の高さ・動画の幅を戻す（正常系）
test(
  "test_mount_when_document_key_restores_map_and_sizes",
  async () => {
    // 準備
    sessionStorage.clear();
    await useLocalParts();
    const config = { mermaid: { url: MERMAID_URL } };
    const keyed = {
      markdown: MAP_STATE_MARKDOWN,
      config,
      documentKey: "guide.md",
    };
    const el = createElement();
    const first = await mountTracked({ el, opts: keyed });
    await waitParts(el);
    const changed = await operateMapState(el);
    first.destroy();
    // 実行
    await mountTracked({ el, opts: keyed });
    await waitParts(el);
    // 検証
    expect(
      el.querySelector('.map-closed-group[data-group="lib"]'),
    ).not.toBeNull();
    expect(mapViewportOf(el).style.height).toBe(changed.mapHeight);
    expect(changed.height).not.toBe("");
    expect(
      el.querySelector<HTMLElement>(
        'figure.mdmark-diagram[data-diagram="mermaid"] .mdmark-diagram-viewport',
      )?.style.height,
    ).toBe(changed.height);
    expect(
      el
        .querySelector<HTMLElement>("figure.mdmark-media")
        ?.style.getPropertyValue("--mdmark-image-width"),
    ).toBe(changed.width);
    const keys = Object.keys(sessionStorage);
    expect(
      keys.filter((key) =>
        /^mdmark-(map|diagram-height|media-width):/.test(key),
      ),
    ).toEqual([]);
    expect(documentStateKeys()).toHaveLength(1);
    // 準備: 文書のキーを省いて同じ操作をする
    sessionStorage.clear();
    const plain = { markdown: MAP_STATE_MARKDOWN, config };
    const other = createElement();
    const second = await mountTracked({ el: other, opts: plain });
    await waitParts(other);
    const initial = mapViewportOf(other).clientHeight;
    await operateMapState(other);
    second.destroy();
    // 実行
    await mountTracked({ el: other, opts: plain });
    await waitParts(other);
    // 検証
    expect(
      other.querySelector('.map-closed-group[data-group="lib"]'),
    ).toBeNull();
    expect(mapViewportOf(other).clientHeight).toBe(initial);
    expect(sessionStorage.length).toBe(0);
  },
  MERMAID_WAIT_MS * 4,
);

// 文書のキーを省いても update では図の開閉と高さを保つ（正常系）
test("test_mount_when_update_keeps_map_without_document_key", async () => {
  // 準備
  sessionStorage.clear();
  await useLocalParts();
  const markdown = MAP_STATE_MARKDOWN.split("```mermaid\npie")[0] ?? "";
  const el = createElement();
  const handle = await mountTracked({ el, opts: { markdown } });
  await settlePart("map");
  await vi.waitFor(() => {
    expect(
      el.querySelector('[data-group-toggle="lib"][aria-expanded="true"]'),
    ).not.toBeNull();
  });
  const changed = enlargeMap(el);
  el.querySelector<HTMLButtonElement>(
    '[data-group-toggle="lib"][aria-expanded="true"]',
  )?.click();
  await vi.waitFor(() => {
    expect(
      el.querySelector('.map-closed-group[data-group="lib"]'),
    ).not.toBeNull();
  });
  // 実行
  handle.update({ markdown });
  // 検証
  await vi.waitFor(() => {
    expect(
      el.querySelector('.map-closed-group[data-group="lib"]'),
    ).not.toBeNull();
  });
  expect(mapViewportOf(el).style.height).toBe(changed);
  expect(sessionStorage.length).toBe(0);
});

// sessionStorage を使用できなければ状態を保たずに描く（異常系）
test("test_mount_when_document_key_storage_unavailable", async () => {
  // 準備
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
    throw new DOMException("denied", "SecurityError");
  });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const el = createElement();
  // 実行
  await mountTracked({
    el,
    opts: {
      markdown: DOCUMENT_STATE_MARKDOWN,
      documentKey: "guide.md",
    },
  });
  // 検証
  expect(el.querySelector("h2")?.textContent).toContain("概要");
  expect(warn).toHaveBeenCalled();
});

/** 印刷の後のイベントを送信する */
const sendAfterPrint = (): void => {
  window.dispatchEvent(new Event("afterprint"));
};

/** 値の短い 24 列の表の Markdown */
const WIDE_TABLE_MARKDOWN = [
  `|${Array.from({ length: 24 }, (...[, index]) => ` 列${String(index + 1)} |`).join("")}`,
  `|${" --- |".repeat(24)}`,
  `|${Array.from({ length: 24 }, (...[, index]) => ` v${String(index + 1)} |`).join("")}`,
  "",
].join("\n");

/** 閉じた `details` の中に 24 列の表を持つ Markdown */
const CLOSED_TABLE_MARKDOWN = [
  "<details>",
  "<summary>s</summary>",
  "",
  WIDE_TABLE_MARKDOWN,
  "</details>",
  "",
].join("\n");

/** 要素の中の表ごとの、印刷に必要な幅（付いていなければ `undefined`） */
const printWidths = (el: HTMLElement): Array<string | undefined> =>
  [
    ...el.querySelectorAll<HTMLTableElement>(".mdmark-table-scroll > table"),
  ].map((table) => table.dataset["printWidth"]);

// 閉じた範囲を開いた後に表を測り、destroy の後は測らない（正常系）
test("test_mount_when_table_printed", async () => {
  // 準備
  addStyles();
  const el = createElement();
  const handle = await mountTracked({
    el,
    opts: { markdown: `${CLOSED_TABLE_MARKDOWN}\n${WIDE_TABLE_MARKDOWN}` },
  });
  const count = document.adoptedStyleSheets.length;
  // 実行
  sendBeforePrint();
  const printing = printWidths(el);
  sendAfterPrint();
  const printed = printWidths(el);
  handle.destroy();
  sendBeforePrint();
  // 検証
  expect(printing).toHaveLength(2);
  expect(Number(printing[0])).toBeGreaterThan(600);
  expect(printing[0]).toBe(printing[1]);
  expect(printed).toEqual([undefined, undefined]);
  expect(document.adoptedStyleSheets).toHaveLength(count);
});

// 機能 print がオフでも表を測る（正常系）
test("test_mount_when_table_printed_without_print_feature", async () => {
  // 準備
  addStyles();
  const el = createElement();
  await mountTracked({
    el,
    opts: {
      markdown: `${DETAILS_MARKDOWN}\n${WIDE_TABLE_MARKDOWN}`,
      config: { features: { print: false } },
    },
  });
  // 実行
  sendBeforePrint();
  // 検証
  expect(Number(printWidths(el)[0])).toBeGreaterThan(600);
  expect(findDetails(el).open).toBe(false);
  // 実行
  sendAfterPrint();
});

// update の後も、2 つの文を比べる範囲の中の閉じた範囲を開いてから表を測る（正常系）
test("test_mount_when_updated_compare_printed", async () => {
  // 準備
  addStyles();
  const el = createElement();
  const markdown = [
    "<!-- compare -->",
    "",
    "### 前",
    "",
    WIDE_TABLE_MARKDOWN,
    CLOSED_TABLE_MARKDOWN,
    "### 後",
    "",
    WIDE_TABLE_MARKDOWN,
    CLOSED_TABLE_MARKDOWN,
    "<!-- /compare -->",
    "",
  ].join("\n");
  const handle = await mountTracked({ el, opts: { markdown } });
  handle.update({ markdown });
  const opened = () =>
    [...el.querySelectorAll("details")].map((details) => details.open);
  // 実行
  sendBeforePrint();
  // 検証
  expect(opened()).toEqual([true, true]);
  expect(printWidths(el)).toHaveLength(4);
  expect(printWidths(el)).not.toContain(undefined);
  // 実行
  sendAfterPrint();
  // 検証
  expect(opened()).not.toContain(true);
  expect(printWidths(el).filter((width) => width !== undefined)).toEqual([]);
});

/** `<!-- html -->` の範囲の中に操作できる部品を記載した文書を作る */
const htmlParamMarkdown = (target: { title: string; base: number }): string =>
  wrapHtml({ html: `<mdmark-param>\n${paramText(target)}\n</mdmark-param>` });

/** リビジョンの本文を返却する、差分の指定 */
const diffOptionsOf = (contents: { r1: string; r2: string }) => ({
  markdown: contents.r2,
  docId: "guide",
  diffSource: {
    revisions: () => Promise.resolve(DIFF_REVISIONS),
    content: ({ revisionId }: { revisionId: string }) =>
      Promise.resolve(revisionId === "r1" ? contents.r1 : contents.r2),
  },
});

/** 要素の中の部品のスライダーを順に 7 にし、部品ごとに、タイトルとグラフが描いている値と `base` を返却する。動かす前の部品の今の値が既定のままかも確認する */
const operateParams = (root: ParentNode) =>
  paramsOf(root).map((param) => {
    expect(paramOutput(param)).toBe("5");
    setParam({ param, value: 7 });
    expect(paramOutput(param)).toBe("7");
    return { title: paramTitle(param), ...drawnParam(param) };
  });

// 左右に並べる差分の中の操作できる部品を、その部品を描いた本文の定義で再描画する（正常系）
test("test_mount_when_side_by_side_param", async () => {
  // 準備: 部品 D は、2 つの文を比べる範囲の 1 つ目の文の中に記載する
  const contentOf = (base: number): string =>
    [
      paramMarkdown({ title: "A", base }),
      "変えない段落",
      "",
      paramMarkdown({ title: "B", base: 30 }),
      htmlParamMarkdown({ title: "C", base: 40 }),
      "<!-- compare -->",
      "",
      "### 現状",
      "",
      paramMarkdown({ title: "D", base: 50 }),
      "### 今後",
      "",
      "部品の無い文",
      "",
      "<!-- /compare -->",
      "",
    ].join("\n");
  const el = createElement();
  // 実行
  await mountTracked({
    el,
    opts: {
      ...diffOptionsOf({ r1: contentOf(10), r2: contentOf(20) }),
      diffMode: "side-by-side",
      diffControls: false,
    },
  });
  await vi.waitFor(() => {
    expect(el.querySelector(".mdmark-diff-pair")).not.toBeNull();
  });
  const layouts = [
    ...el.querySelectorAll(".mdmark-diff-pair-col, .mdmark-diff-pair-stacked"),
  ];
  // 検証: 前の列・後の列・狭い幅の並び
  const shared = [
    { title: "B", value: 7, base: 30 },
    { title: "C", value: 7, base: 40 },
    { title: "D", value: 7, base: 50 },
  ];
  const before = { title: "A", value: 7, base: 10 };
  const after = { title: "A", value: 7, base: 20 };
  expect(layouts.map(operateParams)).toEqual([
    [before, ...shared],
    [after, ...shared],
    [before, after, ...shared],
  ]);
});

/** 差し込んだ削除したブロックの中の部品のタイトル */
const deletedParams = (el: HTMLElement): string[] =>
  [...el.querySelectorAll('.mdmark-diff-block[data-kind="del"]')]
    .flatMap(paramsOf)
    .map(paramTitle);

// ブロックの色分けで、削除したブロックの中の部品と残した部品を、それぞれ自分の定義で再描画する（正常系）
test("test_mount_when_diff_blocks_param", async () => {
  // 準備
  const kept = [
    "変えない段落",
    "",
    paramMarkdown({ title: "B", base: 30 }),
    "もう 1 つの段落",
    "",
    htmlParamMarkdown({ title: "C", base: 40 }),
  ].join("\n");
  const el = createElement();
  // 実行
  await mountTracked({
    el,
    opts: {
      ...diffOptionsOf({
        r1: `${paramMarkdown({ title: "A", base: 10 })}\n${kept}`,
        r2: kept,
      }),
      diffMode: "blocks",
    },
  });
  await vi.waitFor(() => {
    expect(deletedParams(el)).toEqual(["A"]);
  });
  // 検証
  expect(operateParams(el)).toEqual([
    { title: "A", value: 7, base: 10 },
    { title: "B", value: 7, base: 30 },
    { title: "C", value: 7, base: 40 },
  ]);
});

// 比較元と比べた本文の部品と、比較元を解除した本文の部品を、自分の定義で再描画する（正常系）
test("test_mount_when_base_markdown_param", async () => {
  // 準備
  const markdown = `変えない段落\n\n${paramMarkdown({ title: "B", base: 60 })}`;
  const baseMarkdown = [
    paramMarkdown({ title: "A", base: 10 }),
    "変えない段落",
    "",
    paramMarkdown({ title: "B", base: 30 }),
  ].join("\n");
  const el = createElement();
  // 実行
  const handle = await mountTracked({ el, opts: { markdown, baseMarkdown } });
  // 検証
  expect(deletedParams(el)).toEqual(["A"]);
  expect(operateParams(el)).toEqual([
    { title: "A", value: 7, base: 10 },
    { title: "B", value: 7, base: 60 },
  ]);
  // 実行
  handle.update({ markdown, baseMarkdown: null });
  // 検証
  expect(operateParams(el)).toEqual([{ title: "B", value: 7, base: 60 }]);
});

// 改行の指定を update の後も適用する（正常系）
test("test_mount_when_breaks_updated", async () => {
  // 準備
  const el = createElement();
  // 実行・検証
  const handle = await mountTracked({
    el,
    opts: { markdown: "一行目\n二行目\n", breaks: true },
  });
  expect(el.querySelectorAll("p br")).toHaveLength(1);
  handle.update({ markdown: "三行目\n四行目\n" });
  expect(el.querySelector("p")?.textContent).toContain("三行目");
  expect(el.querySelectorAll("p br")).toHaveLength(1);
});

/** 閉じたセクションの中に見出しを持つ文書 */
const CLOSED_SECTION = [
  "## 詳細",
  "",
  '<!-- section: {"open": false} -->',
  "",
  "### 手順",
  "",
  "本文",
  "",
].join("\n");

/** `#手順` を開いた状態で、移動の呼び出しを記録する */
const openAtHash = () => {
  history.replaceState(null, "", `${location.pathname}#手順`);
  return vi
    .spyOn(Element.prototype, "scrollIntoView")
    .mockImplementation(() => {});
};

/** セクション「詳細」が閉じているか */
const isDetailClosed = (el: HTMLElement): boolean =>
  el.querySelector(".mdmark-section-body")?.hasAttribute("hidden") === true;

// 見出しの ID を付けず、# を追わず、右側の目次を付けない（正常系）
test("test_mount_when_heading_ids_off", async () => {
  // 準備
  const scroll = openAtHash();
  const el = createElement();
  const check = () => {
    expect(el.querySelector(":is(h1, h2, h3)[id]")).toBeNull();
    expect(isDetailClosed(el)).toBe(true);
    expect(scroll).not.toHaveBeenCalled();
    expect(el.querySelector(".mdmark-side-toc")).toBeNull();
  };
  // 実行・検証
  const handle = await mountTracked({
    el,
    opts: {
      markdown: CLOSED_SECTION,
      config: { "side-toc": { mode: "hover" } },
      headingIds: false,
    },
  });
  check();
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  check();
  handle.update({ markdown: CLOSED_SECTION });
  check();
});

// 描いた結果の HTML は書き換えず、# を追わない扱いのみを適用する（正常系）
test("test_mount_when_rendered_with_heading_ids_off", async () => {
  // 準備
  const { renderDocument } = await import("../../../src/render/index.ts");
  const { resolveConfig } = await import("../../../src/config.ts");
  const scroll = openAtHash();
  const config = { "side-toc": { mode: "hover" } } as const;
  const rendered = renderDocument({
    markdown: CLOSED_SECTION,
    config: resolveConfig({ config }),
  });
  const el = createElement();
  // 実行
  await mountTracked({
    el,
    opts: { markdown: "", config, rendered, headingIds: false },
  });
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  // 検証
  expect(el.querySelector('h3[id="手順"]')).not.toBeNull();
  expect(el.querySelector(".mdmark-side-toc")).not.toBeNull();
  expect(isDetailClosed(el)).toBe(true);
  expect(scroll).not.toHaveBeenCalled();
});

// 改行と見出しの ID の指定を、描いた結果・比較元・左右に並べる差分に引き継ぐ（正常系）
test("test_mount_when_render_flags_inherited", async () => {
  // 準備
  const document_ = (word: string) => `## 見出し\n\n${word}\n二行目\n`;
  const flags = { breaks: true, headingIds: false };
  const check = ({ parts, count }: { parts: Element[]; count: number }) => {
    expect(parts).toHaveLength(count);
    for (const part of parts) {
      expect(part.querySelector("p br")).not.toBeNull();
      expect(part.querySelectorAll("p br")).toHaveLength(
        part.querySelectorAll("p").length,
      );
      expect(part.querySelector("h2")).not.toBeNull();
      expect(part.querySelector("h2[id]")).toBeNull();
    }
  };
  // 実行・検証（言語 markdown のコードブロック）
  const preview = createElement();
  await mountTracked({
    el: preview,
    opts: {
      markdown: `\`\`\`markdown\n${document_("一行目")}\`\`\`\n`,
      ...flags,
    },
  });
  check({
    parts: [...preview.querySelectorAll(".mdmark-code-preview")],
    count: 1,
  });
  // 実行・検証（比較元と比べた色分け）
  const compared = createElement();
  await mountTracked({
    el: compared,
    opts: {
      markdown: document_("変えた行"),
      baseMarkdown: document_("一行目"),
      ...flags,
    },
  });
  check({ parts: [compared], count: 1 });
  // 実行・検証（左右に並べる差分）
  const paired = createElement();
  paired.style.width = "1280px";
  const contents: Record<string, string> = {
    r1: document_("一行目"),
    r2: document_("変えた行"),
  };
  await mountTracked({
    el: paired,
    opts: {
      markdown: document_("変えた行"),
      docId: "guide",
      diffMode: "side-by-side",
      diffControls: false,
      diffSource: {
        revisions: () =>
          Promise.resolve([
            { id: "r2", at: "2026-10-19T07:40:00Z" },
            { id: "r1", at: "2026-10-18T00:12:00Z" },
          ]),
        content: ({ revisionId }) =>
          Promise.resolve(contents[revisionId] ?? ""),
      },
      ...flags,
    },
  });
  await vi.waitFor(() => {
    expect(paired.querySelectorAll(".mdmark-diff-pair-col p")).toHaveLength(2);
  });
  check({
    parts: [...paired.querySelectorAll(".mdmark-diff-pair-col")],
    count: 2,
  });
});

// 左右に並べる差分の中でも、headingIds が false なら # を追わない（正常系）
test.each([
  { name: "false", headingIds: false, followed: false },
  { name: "省く", headingIds: undefined, followed: true },
])(
  "test_mount_when_side_by_side_hash_with_heading_ids ($name)",
  async ({ headingIds, followed }) => {
    // 準備（閉じた行の詳細を持つ 2 つのリビジョン）
    const document_ = (word: string) =>
      [
        "| 名前 | 値 |",
        "| --- | --- |",
        "| a | 1 |",
        "",
        '<!-- row-detail: {"at": 1} -->',
        "",
        "詳細の段落",
        "",
        "<!-- /row-detail -->",
        "",
        word,
        "",
      ].join("\n");
    const contents: Record<string, string> = {
      r1: document_("前の本文"),
      r2: document_("後の本文"),
    };
    const el = createElement();
    el.style.width = "1280px";
    await mountTracked({
      el,
      opts: {
        markdown: document_("後の本文"),
        docId: "guide",
        diffMode: "side-by-side",
        diffControls: false,
        diffSource: {
          revisions: () => Promise.resolve(DIFF_REVISIONS),
          content: ({ revisionId }) =>
            Promise.resolve(contents[revisionId] ?? ""),
        },
        headingIds,
      },
    });
    await vi.waitFor(() => {
      expect(
        el.querySelectorAll(".mdmark-diff-pair-col .mdmark-row-toggle"),
      ).toHaveLength(2);
    });
    const rows = [
      ...el.querySelectorAll<HTMLElement>(
        ".mdmark-diff-pair-col tr.mdmark-row-detail",
      ),
    ];
    const isOpen = (row: HTMLElement) => !row.hidden;
    const target = rows[1]?.id ?? "";
    expect(target).not.toBe("");
    expect(rows.some(isOpen)).toBe(false);
    // 実行
    history.replaceState(null, "", `${location.pathname}#${target}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    // 検証
    expect(rows.some(isOpen)).toBe(followed);
  },
);

// 真偽値でない指定では、前の描画を残して投げる（異常系）
test.each([
  { name: "breaks", options: { breaks: "true" } },
  { name: "headingIds", options: { headingIds: 0 } },
])(
  "test_mount_when_render_flags_invalid ($name)",
  async ({ name, options }) => {
    // 準備
    const { mount } = await loadMount();
    const el = createElement();
    await mountTracked({ el, opts: { markdown: "# 前の文書" } });
    // 実行
    const again = () =>
      mount({
        el,
        markdown: "# 次の文書",
        ...unchecked<MountOptions>(options),
      });
    // 検証
    expect(again).toThrow(TypeError);
    expect(again).toThrow(name);
    expect(el.querySelector("h1")?.textContent).toBe("前の文書");
  },
);

/** 段落とノードの数を指定した map の図の文書 */
const mapDocument = (nodes: number): string =>
  [
    "図の前の段落",
    "",
    "<!-- map -->",
    "",
    "```mermaid",
    "flowchart TB",
    ...Array.from(
      { length: nodes },
      (...[, index]) => `  n${String(index)} --> n${String(index + 1)}`,
    ),
    "```",
    "",
    "<!-- /map -->",
    "",
  ].join("\n");

/** map の図を描いた文書の後ろの段落を、画面の上端で読んでいる状態にする */
const readBelowMap = async () => {
  addStyles();
  const { loadPartModule, setPartModuleLoader } = await import(
    "../../../src/part-modules.ts"
  );
  setPartModuleLoader({
    name: "map",
    loader: () => import("../../../src/map/index.ts"),
  });
  await loadPartModule({ limit: LONG_LIMIT, name: "map" });
  const el = createElement();
  const handle = await mountTracked({ el, opts: { markdown: mapDocument(2) } });
  await settlePart("map");
  await vi.waitFor(() => {
    expect(el.querySelector("figure.mdmark-diagram")).not.toBeNull();
  });
  const { paragraph, remove } = appendReading({ parent: document.body });
  onTestFinished(() => {
    remove();
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  readAt(paragraph);
  return { el, handle, paragraph, before: topOf(paragraph) };
};

// update で再描画しても、読んでいる段落の位置を保つ（正常系）
test.each([
  { name: "同じ本文", updates: [2] },
  { name: "高くなる本文", updates: [5] },
  { name: "続けて 2 回", updates: [2, 5] },
])("test_mount_when_updated_reading_below ($name)", async ({ updates }) => {
  // 準備
  const { el, handle, paragraph, before } = await readBelowMap();
  // 実行
  for (const nodes of updates) handle.update({ markdown: mapDocument(nodes) });
  await nextPaint();
  // 検証
  expect(el.querySelector("figure.mdmark-diagram")).not.toBeNull();
  expect(Math.abs(topOf(paragraph) - before)).toBeLessThanOrEqual(1);
  expect(pageAnchor()).toBe("");
});

// update の直後に片付けても、overflow-anchor を戻し、片付けた高さの分を補正しない（正常系）
test("test_mount_when_destroyed_after_update", async () => {
  // 準備
  const { handle } = await readBelowMap();
  const scroll = vi.spyOn(document.documentElement, "scrollTo");
  // 実行
  handle.update({ markdown: mapDocument(2) });
  handle.destroy();
  const before = window.scrollY;
  await nextPaint();
  // 検証
  expect(pageAnchor()).toBe("");
  expect(window.scrollY).toBe(before);
  for (const [options] of scroll.mock.calls)
    expect(options).toMatchObject({ top: before });
});
