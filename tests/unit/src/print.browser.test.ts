import { afterEach, expect, test } from "vitest";
import { defined } from "../../../src/shared/narrow.logic.ts";
import {
  createRoot as createDocumentRoot,
  removeRoots,
} from "../helpers/dom.ts";
import { INTERACTION_SETTINGS } from "../helpers/interact.ts";

/** 印刷の処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadPrint = () => import("../../../src/print.ts");

/** 記法の操作を付ける処理を読み込む */
const loadInteract = () => import("../../../src/interact.ts");

// 詳細を持つ行の表、2 つの中身のタブ、閉じたセクションを持つ文書
const SYNTAX_MARKDOWN = [
  "| 名前 | 値 |",
  "| --- | --- |",
  "| a | 1 |",
  "",
  '<!-- row-detail: {"at": 1} -->',
  "",
  "詳細",
  "",
  "<!-- /row-detail -->",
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
  "## 閉じる",
  "",
  '<!-- section: {"open": false} -->',
  "",
  "本文",
  "",
].join("\n");

// 閉じた折り畳みと、開いた折り畳みを 1 つずつ持つ HTML
const DETAILS_HTML =
  '<details id="closed"><summary>s</summary>b</details><details id="opened" open><summary>s</summary>b</details>';

const detachers: Array<() => void> = [];

/** 折り畳みを持つ描く先の要素を作る */
const createRoot = (): HTMLElement => {
  const root = document.createElement("div");
  root.innerHTML = DETAILS_HTML;
  return root;
};

/** 印刷の受け取りを付け、後始末のために削除する関数を記録する */
const attachTracked = async ({
  root,
  isEnabled,
}: {
  root: HTMLElement;
  isEnabled: () => boolean;
}): Promise<() => void> => {
  const { attachPrint } = await loadPrint();
  const detach = attachPrint({ root, isEnabled });
  detachers.push(detach);
  return detach;
};

/** 要素の中の折り畳みを id で返却する */
const findDetails = ({
  root,
  id,
}: {
  root: HTMLElement;
  id: string;
}): HTMLDetailsElement => {
  const details = root.querySelector<HTMLDetailsElement>(`#${id}`);
  if (!details) {
    throw new Error(`折り畳みが無い: ${id}`);
  }
  return details;
};

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
});

// 印刷の前に閉じた折り畳みを開き、後に開いたものだけをもう一度閉じる（正常系）
test("test_attach_print", async () => {
  // 準備
  const root = createRoot();
  await attachTracked({ root, isEnabled: () => true });
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(findDetails({ root, id: "closed" }).open).toBe(true);
  expect(findDetails({ root, id: "opened" }).open).toBe(true);
  // 実行
  window.dispatchEvent(new Event("afterprint"));
  // 検証
  expect(findDetails({ root, id: "closed" }).open).toBe(false);
  expect(findDetails({ root, id: "opened" }).open).toBe(true);
});

// 印刷の機能がオフなら開かない（正常系）
test("test_attach_print_when_disabled", async () => {
  // 準備
  const root = createRoot();
  await attachTracked({ root, isEnabled: () => false });
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(findDetails({ root, id: "closed" }).open).toBe(false);
});

// 削除した後は受け取らない（正常系）
test("test_attach_print_when_detached", async () => {
  // 準備
  const root = createRoot();
  const detach = await attachTracked({ root, isEnabled: () => true });
  detach();
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(findDetails({ root, id: "closed" }).open).toBe(false);
});

// 印刷の前に閉じたセクション・行の詳細・タブの中身を出し、後に戻す（正常系）
test("test_attach_print_when_syntax", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { root, features } = createDocumentRoot(SYNTAX_MARKDOWN);
  detachers.push(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  defined(root.querySelectorAll<HTMLElement>('[role="tab"]')[1]).click();
  await attachTracked({ root, isEnabled: () => true });
  const section = root.querySelector<HTMLElement>('[id="section-閉じる"]');
  const detail = root.querySelector<HTMLElement>("tr.mdmark-row-detail");
  const panels = [...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(section?.hasAttribute("hidden")).toBe(false);
  expect(detail?.hasAttribute("hidden")).toBe(false);
  for (const panel of panels) {
    expect(panel.hasAttribute("hidden")).toBe(false);
  }
  // 実行
  window.dispatchEvent(new Event("afterprint"));
  // 検証
  expect(section?.getAttribute("hidden")).toBe("until-found");
  expect(detail?.hasAttribute("hidden")).toBe(true);
  expect(defined(panels[0]).hasAttribute("hidden")).toBe(true);
  expect(defined(panels[1]).hasAttribute("hidden")).toBe(false);
});

// 印刷の前にファイルツリーの閉じたフォルダを開き、後にもう一度閉じる（正常系）
test("test_attach_print_when_tree", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { root, features } = createDocumentRoot(
    [
      '<!-- tree: {"depth": 1} -->',
      "",
      "```tree",
      "app/",
      "└── src/",
      "    └── index.ts",
      "```",
      "",
    ].join("\n"),
  );
  detachers.push(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  await attachTracked({ root, isEnabled: () => true });
  const button = [
    ...root.querySelectorAll<HTMLElement>(".mdmark-tree-toggle"),
  ].find((candidate) => candidate.textContent.trim() === "src/");
  const list = button?.closest("li")?.querySelector<HTMLElement>(":scope > ul");
  expect(button?.getAttribute("aria-expanded")).toBe("false");
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(list?.hasAttribute("hidden")).toBe(false);
  expect(button?.getAttribute("aria-expanded")).toBe("true");
  // 実行
  window.dispatchEvent(new Event("afterprint"));
  // 検証
  expect(list?.getAttribute("hidden")).toBe("until-found");
  expect(button?.getAttribute("aria-expanded")).toBe("false");
});

// 2 行目を畳んだコードブロックと、入れ子の注意書きを閉じた文書
const FOLDED_MARKDOWN = [
  '<!-- code: {"fold": [2]} -->',
  "",
  "```yaml",
  "a:",
  "  b:",
  "    c: 1",
  "    d: 2",
  "  e: 3",
  "```",
  "",
  "> [!NOTE]-",
  "> 外の本文",
  ">",
  "> > [!TIP]-",
  "> > 内の本文",
  "",
].join("\n");

// 印刷の前にコードブロックの畳んだ行を開き、後にもう一度畳む（正常系）
test("test_attach_print_when_code_folded", async () => {
  // 準備
  const { attachInteractions } = await loadInteract();
  const { root, features } = createDocumentRoot(FOLDED_MARKDOWN);
  detachers.push(
    attachInteractions({
      root,
      features,
      ...INTERACTION_SETTINGS,
      placement: "top",
    }),
  );
  await attachTracked({ root, isEnabled: () => true });
  const lines = [...root.querySelectorAll<HTMLElement>(".mdmark-code-line")];
  const inner = root.querySelector<HTMLDetailsElement>(
    "details.markdown-alert-note details.markdown-alert-tip",
  );
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  for (const line of lines.slice(2)) {
    expect(line.hasAttribute("hidden")).toBe(false);
  }
  expect(inner?.open).toBe(true);
  // 実行
  window.dispatchEvent(new Event("afterprint"));
  // 検証
  const toggle = lines[1]?.querySelector<HTMLElement>(".mdmark-code-fold");
  expect(toggle?.getAttribute("aria-expanded")).toBe("false");
  expect(lines[2]?.hasAttribute("hidden")).toBe(true);
  expect(lines[3]?.hasAttribute("hidden")).toBe(true);
  expect(inner?.open).toBe(false);
});

/** 絞り込みに一致する畳んだ行 */
const FOLDED_ROW =
  '<tr class="mdmark-tree-row" data-tree-folded hidden><td>畳んだ行</td></tr>';

/** 絞り込みに一致しない行と、表示している一致なしの行 */
const UNMATCHED_ROWS =
  '<tr class="mdmark-tree-row" hidden><td>一致しない行</td></tr><tr class="mdmark-table-empty"><td>一致する行がありません</td></tr>';

/** 行ごとの `hidden` の有無 */
const hiddenRows = (root: HTMLElement): boolean[] =>
  [...root.querySelectorAll("tr")].map((row) => row.hasAttribute("hidden"));

// 一致する畳んだ行のみを開いて一致なしの行を隠し、印刷の後に戻す（正常系）
test("test_attach_print_when_filtered_tree", async () => {
  // 準備
  const root = document.createElement("div");
  root.innerHTML = `<table>${FOLDED_ROW}${UNMATCHED_ROWS}</table><table>${UNMATCHED_ROWS}</table>`;
  await attachTracked({ root, isEnabled: () => true });
  const before = hiddenRows(root);
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(hiddenRows(root)).toEqual([false, true, true, true, false]);
  // 実行
  window.dispatchEvent(new Event("afterprint"));
  // 検証
  expect(hiddenRows(root)).toEqual(before);
});

// 印刷の機能がオフなら、畳んだ階層の行と隠した見本を開かない（正常系）
test("test_attach_print_when_tree_disabled", async () => {
  // 準備
  const root = document.createElement("div");
  root.innerHTML = `<div class="mdmark-tree-layout is-example-hidden"><table>${FOLDED_ROW}</table><aside class="mdmark-tree-example" hidden></aside></div>`;
  await attachTracked({ root, isEnabled: () => false });
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(hiddenRows(root)).toEqual([true]);
  expect(root.querySelector("aside")?.hidden).toBe(true);
});

// 階層の表の行の詳細にあるほかの表の、一致なしの行を隠さない（正常系）
test("test_attach_print_when_nested_table_empty", async () => {
  // 準備
  const root = document.createElement("div");
  root.innerHTML = `<table>${FOLDED_ROW}<tr class="mdmark-row-detail"><td><table>${UNMATCHED_ROWS}</table></td></tr></table>`;
  await attachTracked({ root, isEnabled: () => true });
  // 実行
  window.dispatchEvent(new Event("beforeprint"));
  // 検証
  expect(
    root.querySelector(".mdmark-table-empty")?.hasAttribute("hidden"),
  ).toBe(false);
});
