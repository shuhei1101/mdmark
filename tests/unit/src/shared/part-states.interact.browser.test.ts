import { afterEach, expect, test } from "vitest";
import type * as PartStatesInteractModule from "../../../../src/shared/part-states.interact.ts";
import type { PartStates } from "../../../../src/shared/part-states.interact.ts";
import { createRootFromHtml, removeRoots } from "../../helpers/dom.ts";

/** 部品の開閉の記録を読み込む（実装が無い間は各テストが個別に失敗する。ファイルが無いと Vite の解決が失敗してテストファイルごと落ちるため、URL で読み込む） */
const loadPartStates = (): Promise<typeof PartStatesInteractModule> =>
  import(
    /* @vite-ignore */ new URL(
      "../../../../src/shared/part-states.interact.ts",
      import.meta.url,
    ).href
  );

const detachers: Array<() => void> = [];

afterEach(() => {
  for (const detach of detachers.splice(0)) {
    detach();
  }
  removeRoots();
});

/** ファイルツリーの部品 1 つの HTML */
const TREE_HTML = '<div class="mdmark-tree"><ul></ul></div>';

/** 中身の `id` を持つセクションの HTML */
const sectionHtml = ({ id, body }: { id: string; body: string }): string => {
  return `<div class="mdmark-section-body" id="${id}">${body}</div>`;
};

/** `details` の `toggle` を待つ */
const nextToggle = (details: HTMLDetailsElement): Promise<unknown> => {
  return new Promise((resolve) => {
    details.addEventListener("toggle", resolve, { once: true });
  });
};

/** `details` の `summary` を押し、`toggle` を待つ */
const clickSummary = async (details: HTMLDetailsElement): Promise<void> => {
  const toggled = nextToggle(details);
  details.querySelector("summary")?.click();
  await toggled;
};

/** 描いた要素の中の最初の `details` を返却する（無ければ例外） */
const firstDetails = (root: HTMLElement): HTMLDetailsElement => {
  const details = root.querySelector<HTMLDetailsElement>("details");
  if (!details) {
    throw new Error("details が無い");
  }
  return details;
};

// 囲むセクションとその中の順番で鍵を作る（正常系）
test("test_part_key", async () => {
  // 準備
  const { partKey } = await loadPartStates();
  const root = createRootFromHtml(
    TREE_HTML +
      sectionHtml({ id: "section-a", body: TREE_HTML + TREE_HTML }) +
      sectionHtml({ id: "section-b", body: TREE_HTML }),
  );
  const trees = [...root.querySelectorAll("div.mdmark-tree")];
  // 実行
  const keys = trees.map((part) =>
    partKey({ root, part, kind: "tree", inner: "app/src" }),
  );
  // 検証
  expect(keys).toEqual([
    "tree||0|app/src",
    "tree|section-a|0|app/src",
    "tree|section-a|1|app/src",
    "tree|section-b|0|app/src",
  ]);
});

// 入れ子のセクションの中の部品は外側のセクションの順番に数えない（正常系）
test("test_part_key_when_nested_section", async () => {
  // 準備
  const { partKey } = await loadPartStates();
  const root = createRootFromHtml(
    sectionHtml({
      id: "section-a",
      body:
        TREE_HTML +
        sectionHtml({ id: "section-a-1", body: TREE_HTML }) +
        TREE_HTML,
    }),
  );
  const trees = [...root.querySelectorAll("div.mdmark-tree")];
  const third = trees[2];
  if (!third) {
    throw new Error("3 つ目のツリーが無い");
  }
  // 実行
  const key = partKey({ root, part: third, kind: "tree" });
  // 検証
  expect(key).toBe("tree|section-a|1");
});

// マーカーが同じ記録の開閉を返却する（正常系）
test("test_start_open", async () => {
  // 準備
  const { startOpen } = await loadPartStates();
  const states: PartStates = new Map([["k", { open: true, marker: "closed" }]]);
  // 実行
  const open = startOpen({
    states,
    key: "k",
    marker: "closed",
    markerOpen: false,
  });
  // 検証
  expect(open).toBe(true);
});

// マーカーが変わった要素と記録の無い要素はマーカーのとおり（正常系）
test("test_start_open_when_marker_changed", async () => {
  // 準備
  const { startOpen } = await loadPartStates();
  const states: PartStates = new Map([
    ["k", { open: false, marker: "closed" }],
  ]);
  // 実行
  const changed = startOpen({
    states,
    key: "k",
    marker: "open",
    markerOpen: true,
  });
  const missing = startOpen({
    states,
    key: "j",
    marker: "",
    markerOpen: false,
  });
  // 検証
  expect(changed).toBe(true);
  expect(missing).toBe(false);
});

// 最後の開閉を書き込む（正常系）
test("test_record_open", async () => {
  // 準備
  const { recordOpen } = await loadPartStates();
  const states: PartStates = new Map();
  // 実行
  recordOpen({ states, key: "k", open: true, marker: "closed" });
  recordOpen({ states, key: "k", open: false, marker: "closed" });
  // 検証
  expect(states.get("k")).toEqual({ open: false, marker: "closed" });
});

/** 閉じた details の範囲と、開いた折りたたみの注意書きを並べた HTML */
const DETAILS_HTML =
  '<details class="mdmark-collapsible"><summary>手順</summary><p>手順の段落</p></details>' +
  '<details class="markdown-alert markdown-alert-note" open><summary class="markdown-alert-title">詳細</summary><p>詳細の段落</p></details>';

// 押した開閉を記録し、もう一度付けると記録の開閉で始める（正常系）
test("test_attach_details_states", async () => {
  // 準備
  const { attachDetailsStates } = await loadPartStates();
  const states: PartStates = new Map();
  const first = createRootFromHtml(DETAILS_HTML);
  const detachFirst = attachDetailsStates({ root: first, states });
  for (const details of first.querySelectorAll<HTMLDetailsElement>("details")) {
    await clickSummary(details);
  }
  detachFirst();
  first.remove();
  const root = createRootFromHtml(DETAILS_HTML);
  // 実行
  detachers.push(attachDetailsStates({ root, states }));
  // 検証
  const [collapsible, callout] =
    root.querySelectorAll<HTMLDetailsElement>("details");
  expect(collapsible?.open).toBe(true);
  expect(callout?.open).toBe(false);
});

// summary を押さずに変わった開閉は記録しない（正常系）
test("test_attach_details_states_when_not_clicked", async () => {
  // 準備
  const { attachDetailsStates } = await loadPartStates();
  const states: PartStates = new Map();
  const root = createRootFromHtml(
    '<details class="mdmark-collapsible"><summary>手順</summary><p>手順の段落</p></details>',
  );
  detachers.push(attachDetailsStates({ root, states }));
  const details = firstDetails(root);
  // 実行
  const toggled = nextToggle(details);
  details.open = true;
  await toggled;
  // 検証
  expect(states.size).toBe(0);
});

// open 属性が記録したときと変わった details はマーカーのとおり（正常系）
test("test_attach_details_states_when_marker_changed", async () => {
  // 準備
  const { attachDetailsStates } = await loadPartStates();
  const states: PartStates = new Map();
  const first = createRootFromHtml(
    '<details class="mdmark-collapsible"><summary>注意</summary><p>注意の段落</p></details>',
  );
  const detachFirst = attachDetailsStates({ root: first, states });
  await clickSummary(firstDetails(first));
  await clickSummary(firstDetails(first));
  detachFirst();
  first.remove();
  const root = createRootFromHtml(
    '<details class="mdmark-collapsible" open><summary>注意</summary><p>注意の段落</p></details>',
  );
  // 実行
  detachers.push(attachDetailsStates({ root, states }));
  // 検証
  expect(firstDetails(root).open).toBe(true);
});

/** 見出しより前の閉じたフロントマターの折りたたみと、その後ろの閉じた details の範囲を並べた HTML */
const FRONTMATTER_HTML =
  '<details class="mdmark-collapsible mdmark-frontmatter"><summary>フロントマター</summary><p>値</p></details>' +
  '<details class="mdmark-collapsible"><summary>手順</summary><p>手順の段落</p></details>';

// フロントマターの折りたたみを別の種類として記録し、details の範囲の順番に数えない（正常系）
test("test_attach_details_states_when_frontmatter", async () => {
  // 準備
  const { attachDetailsStates } = await loadPartStates();
  const states: PartStates = new Map();
  const first = createRootFromHtml(FRONTMATTER_HTML);
  const detachFirst = attachDetailsStates({ root: first, states });
  await clickSummary(firstDetails(first));
  detachFirst();
  first.remove();
  const root = createRootFromHtml(FRONTMATTER_HTML);
  // 実行
  detachers.push(attachDetailsStates({ root, states }));
  // 検証
  const [frontmatter, collapsible] =
    root.querySelectorAll<HTMLDetailsElement>("details");
  expect(frontmatter?.open).toBe(true);
  expect(collapsible?.open).toBe(false);
  expect([...states.keys()]).toEqual(["frontmatter||0"]);
});

// collapse で折りたたみに入れた表の開閉も記録する（正常系）
test("test_attach_details_states_when_table_collapse", async () => {
  // 準備
  const { attachDetailsStates } = await loadPartStates();
  const states: PartStates = new Map();
  const html =
    '<details class="mdmark-table-details"><summary>表</summary><p>表の中身</p></details>';
  const first = createRootFromHtml(html);
  const detachFirst = attachDetailsStates({ root: first, states });
  await clickSummary(firstDetails(first));
  detachFirst();
  first.remove();
  const root = createRootFromHtml(html);
  // 実行
  detachers.push(attachDetailsStates({ root, states }));
  // 検証
  expect(root.querySelector<HTMLDetailsElement>("details")?.open).toBe(true);
  expect([...states.keys()]).toEqual(["details||0"]);
});

// ID の代わりに鍵を持つセクションでも、同じ鍵を作る（正常系）
test.each([
  { name: "ID なし", attributes: "" },
  { name: "ID あり", attributes: ' id="mdmark-section-1"' },
])("test_part_key_when_section_without_id ($name)", async ({ attributes }) => {
  // 準備
  const { partKey } = await loadPartStates();
  const root = createRootFromHtml(
    `<div class="mdmark-section-body"${attributes} data-section-key="section-a">${TREE_HTML}</div>`,
  );
  // 実行
  const key = partKey({
    root,
    part: root.querySelector(".mdmark-tree") as HTMLElement,
    kind: "tree",
  });
  // 検証
  expect(key).toBe("tree|section-a|0");
});

// data-section-key を id より優先する（正常系）
test("test_section_key_of", async () => {
  // 準備
  const { sectionKeyOf } = await loadPartStates();
  const plain = document.createElement("div");
  plain.id = "section-a";
  const keyed = document.createElement("div");
  keyed.id = "mdmark-section-1";
  keyed.dataset["sectionKey"] = "section-b";
  // 実行・検証
  expect(sectionKeyOf(plain)).toBe("section-a");
  expect(sectionKeyOf(keyed)).toBe("section-b");
});
