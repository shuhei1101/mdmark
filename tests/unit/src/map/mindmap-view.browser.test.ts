import { afterEach, expect, test, vi } from "vitest";
import type * as StateModule from "../../../../src/map/state.ts";
import type { MapState } from "../../../../src/map/state.ts";
import { writeMapState } from "../../../../src/map/state.ts";
import { recordAt } from "../../../value-at.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { countLayouts, runSteps } from "../../helpers/layout-steps.ts";
import {
  enlargeMap,
  MINDMAP,
  MINDMAP_DATA,
  MINDMAP_LAYOUT_DATA,
  MINDMAP_WALK_DATA,
  mapRange,
  mapViewportOf,
} from "../../helpers/map.ts";
import { renderDoc } from "../../helpers/render.ts";

/** マインドマップを付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadMindmapView = () => import("../../../../src/map/mindmap-view.ts");
const loadMindmap = () => import("../../../../src/map/mindmap.ts");
const loadSpec = () => import("../../../../src/map/spec.ts");
const loadConfig = () => import("../../../../src/config.ts");

// 状態を書く処理は元の処理のまま呼び、渡した引数を記録する
vi.mock("../../../../src/map/state.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof StateModule>();
  return { ...actual, writeMapState: vi.fn(actual.writeMapState) };
});

const handles: Array<{ destroy: () => void }> = [];

afterEach(() => {
  for (const handle of handles.splice(0)) handle.destroy();
  removeRoots();
  states.clear();
  vi.restoreAllMocks();
  vi.mocked(writeMapState).mockClear();
  history.replaceState(null, "", location.pathname);
});

/** `writeMapState` に渡した引数の並び */
const writes = () => vi.mocked(writeMapState).mock.calls.map(([call]) => call);

/** 図の状態の記録（`attachMap` の `hooks.states` の代わり。鍵は図の番号の文字） */
const states = new Map<string, Partial<MapState>>();

/** 保った 1 つ目の図の状態 */
const saved = () => states.get("1") ?? {};

/** マインドマップを描いて付ける。`width` を指定すると、その幅の置き場所に描く。`args` はマーカーの引数、`config` は設定 */
const setUp = async ({
  data = MINDMAP_DATA,
  width,
  options = {},
}: {
  data?: string;
  width?: number;
  options?: { mermaid?: string; args?: string; config?: object };
} = {}) => {
  const { attachMapMindmap } = await loadMindmapView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({
      markdown: mapRange({ mermaid: options.mermaid ?? MINDMAP, data }),
    }).html,
  );
  if (width !== undefined) root.style.width = `${String(width)}px`;
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  handles.push(
    runSteps(
      attachMapMindmap({
        range,
        config: resolveConfig({ config: options.config ?? {} }),
        options: {
          args: parseMapArgs(options.args ?? "").args,
          states,
        },
      }),
    ),
  );
  return root;
};

/** 項目の要素 */
const itemOf = ({ root, key }: { root: HTMLElement; key: string }) =>
  root.querySelector<HTMLElement>(
    `.map-mindmap-item[data-node="${CSS.escape(key)}"]`,
  );

/** 項目の押せる要素 */
const hitOf = ({ root, key }: { root: HTMLElement; key: string }) =>
  itemOf({ root, key })?.querySelector<HTMLElement>(
    ".mdmark-diagram-node-hit",
  ) ?? null;

/** 項目の開閉のボタン */
const toggleOf = ({ root, key }: { root: HTMLElement; key: string }) =>
  root.querySelector<HTMLButtonElement>(
    `[data-mindmap-toggle="${CSS.escape(key)}"]`,
  );

/** 図の枠の中のキー操作 */
const pressKey = ({ target, key }: { target: Element | null; key: string }) =>
  target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

// 木の配置で描く（正常系）
test("test_attach_map_mindmap", async () => {
  // 準備・実行
  const root = await setUp();
  // 検証
  expect(
    root.querySelectorAll(
      'figure.mdmark-diagram[data-diagram="map"] .map-mindmap-item',
    ),
  ).toHaveLength(14);
  expect(root.querySelector('[data-arrange="tidy"]')).not.toBeNull();
  expect(
    itemOf({ root, key: "a1" })?.querySelector(".mdmark-diagram-info"),
  ).not.toBeNull();
  expect(
    itemOf({ root, key: "人手が足りない" })?.querySelector(
      ".mdmark-diagram-info",
    ),
  ).not.toBeNull();
  expect(
    root.querySelector<HTMLButtonElement>('[data-tool="reset"]')?.disabled,
  ).toBe(true);
  expect(root.querySelector('[data-tool="back"]')).toBeNull();
});

// 幅が小数の名前を 1 行で描く（正常系）
test("test_attach_map_mindmap_when_fractional_width", async () => {
  // 準備
  addStyles();
  const key = "人手が足りない";
  const probe = itemOf({
    root: await setUp({ data: MINDMAP_DATA, width: 1280 }),
    key,
  }) as HTMLElement;
  probe.style.width = "";
  const width = probe.getBoundingClientRect().width;
  const fraction = width - Math.floor(width);
  // 名前の右の余白を足して、描いた幅の小数を .4 にする
  const extra = fraction <= 0.4 ? 0.4 - fraction : 1.4 - fraction;
  const padding =
    Number.parseFloat(getComputedStyle(probe).paddingInlineEnd) + extra;
  for (const handle of handles.splice(0)) handle.destroy();
  removeRoots();
  const style = document.createElement("style");
  style.textContent = `.map-mindmap-item[data-node="${key}"] { padding-inline-end: ${String(padding)}px; }`;
  document.head.append(style);
  try {
    // 実行
    const root = await setUp({ data: MINDMAP_DATA, width: 1280 });
    // 検証
    const item = itemOf({ root, key }) as HTMLElement;
    const name = item.querySelector(".mdmark-diagram-node-name") as HTMLElement;
    const placedWidth = item.getBoundingClientRect().width;
    const placedNameHeight = name.getBoundingClientRect().height;
    item.style.width = "";
    const measuredWidth = item.getBoundingClientRect().width;
    const lineHeight = name.getBoundingClientRect().height;
    expect(measuredWidth - Math.floor(measuredWidth)).toBeCloseTo(0.4, 1);
    expect(placedWidth).toBeGreaterThanOrEqual(measuredWidth);
    expect(placedNameHeight).toBe(lineHeight);
  } finally {
    style.remove();
  }
});

// 縮小した図で、項目の幅を図の中の大きさで測る（正常系）
test("test_attach_map_mindmap_when_scaled", async () => {
  // 準備
  addStyles();
  const style = document.createElement("style");
  style.textContent =
    ".mdmark-map { transform: scale(0.5); transform-origin: 0 0; }";
  document.head.append(style);
  try {
    // 実行
    const root = await setUp({ data: MINDMAP_DATA, width: 1280 });
    // 検証
    const item = itemOf({ root, key: "人手が足りない" }) as HTMLElement;
    const name = item.querySelector(".mdmark-diagram-node-name") as HTMLElement;
    const placedWidth = item.offsetWidth;
    const placedNameHeight = name.offsetHeight;
    item.style.width = "";
    expect(placedWidth).toBeGreaterThanOrEqual(item.offsetWidth);
    expect(placedNameHeight).toBe(name.offsetHeight);
  } finally {
    style.remove();
  }
});

// 枝を閉じる（正常系）
test("test_attach_map_mindmap_when_toggled", async () => {
  // 準備
  const root = await setUp();
  // 実行
  toggleOf({ root, key: "体制" })?.click();
  // 検証
  expect(saved().collapsed).toEqual(["体制"]);
  expect(itemOf({ root, key: "人手が足りない" })).toBeNull();
  expect(saved().selected ?? []).toEqual([]);
  expect(document.activeElement).toBe(toggleOf({ root, key: "体制" }));
});

// 項目を選ぶ（正常系）
test("test_attach_map_mindmap_when_selected", async () => {
  // 準備
  const root = await setUp();
  // 実行・検証: 押せる要素で選ぶ
  hitOf({ root, key: "体制" })?.click();
  expect(saved().selected).toEqual(["体制"]);
  expect(
    root.querySelector<HTMLButtonElement>('[data-tool="reset"]')?.disabled,
  ).toBe(false);
  // 実行・検証: 選んだ項目の名前の文字で選択を解除する
  const nameOf = (key: string) =>
    itemOf({ root, key })?.querySelector<HTMLElement>(
      ".mdmark-diagram-node-name",
    );
  nameOf("体制")?.click();
  expect(saved().selected).toEqual([]);
  // 実行・検証: 名前の文字で選ぶ
  nameOf("予算")?.click();
  expect(saved().selected).toEqual(["予算"]);
  // 実行・検証: 文字を選んだ状態の名前の文字では選ばない
  const budgetName = nameOf("予算") as HTMLElement;
  getSelection()?.selectAllChildren(budgetName);
  expect(String(getSelection())).not.toBe("");
  nameOf("体制")?.click();
  expect(saved().selected).toEqual(["予算"]);
  getSelection()?.removeAllRanges();
  // 実行・検証: Enter で選ぶ
  const hit = hitOf({ root, key: "利用者を増やす" });
  hit?.focus();
  pressKey({ target: hit, key: "Enter" });
  expect(saved().selected).toEqual(["利用者を増やす"]);
  // 実行・検証: Esc で選択を解除する
  pressKey({ target: hitOf({ root, key: "利用者を増やす" }), key: "Escape" });
  expect(saved().selected).toEqual([]);
  // 実行・検証: 選んでいない Esc では図を変えない
  pressKey({ target: root.querySelector("figure"), key: "Escape" });
  expect(root.querySelectorAll(".map-mindmap-item")).toHaveLength(14);
});

// 補足の layout と同じ文字のキー（正常系）
test("test_attach_map_mindmap_when_layout", async () => {
  // 準備
  const parsed = recordAt({ value: JSON.parse(MINDMAP_LAYOUT_DATA), path: [] });
  const data = {
    ...parsed,
    notes: {
      ...recordAt({ value: parsed, path: ["notes"] }),
      課題: { text: "どちらの課題か決まらない" },
    },
  };
  // 実行
  const root = await setUp({ data: JSON.stringify(data) });
  const { parseMindmap } = await loadMindmap();
  const issues = parseMindmap(MINDMAP).items.filter(
    (item) => item.label === "課題",
  );
  // 検証
  const purpose = itemOf({ root, key: "a1" });
  expect(purpose?.style.getPropertyValue("--map-mindmap-color")).toContain(
    "purple",
  );
  expect(purpose?.classList.contains("map-mindmap-filled")).toBe(true);
  expect(toggleOf({ root, key: "予算" })?.getAttribute("aria-expanded")).toBe(
    "false",
  );
  for (const item of issues) {
    expect(
      itemOf({ root, key: item.stateKey })?.querySelector(
        ".mdmark-diagram-info",
      ) ?? null,
    ).toBeNull();
  }
});

// 同じ文字の項目の状態のキー（正常系）
test("test_attach_map_mindmap_when_same_label_collapsed", async () => {
  // 準備
  const root = await setUp();
  const { parseMindmap } = await loadMindmap();
  const [first, second] = parseMindmap(MINDMAP).items.filter(
    (item) => item.label === "課題",
  );
  // 実行
  toggleOf({ root, key: first?.stateKey ?? "" })?.click();
  // 検証
  expect(saved().collapsed).toEqual([first?.stateKey]);
  expect(
    toggleOf({ root, key: second?.stateKey ?? "" })?.getAttribute(
      "aria-expanded",
    ),
  ).toBe("true");
});

// 案内（正常系）
test("test_attach_map_mindmap_when_walked", async () => {
  // 準備
  const root = await setUp({ data: MINDMAP_WALK_DATA });
  const { parseMindmap } = await loadMindmap();
  const issue = parseMindmap(MINDMAP).items.find(
    (item) => item.label === "課題",
  );
  // 実行
  for (let i = 0; i < 2; i += 1)
    root
      .querySelector<HTMLButtonElement>('[data-band="step"][data-dir="1"]')
      ?.click();
  // 検証
  const items = [...root.querySelectorAll<HTMLElement>(".map-mindmap-item")];
  expect(items).toHaveLength(14);
  const kept = new Set(["root", "体制", issue?.stateKey, "人手が足りない"]);
  for (const item of items) {
    expect(item.classList.contains("map-dim")).toBe(
      !kept.has(item.dataset["node"]),
    );
  }
});

// 最初に根を表示する枠に入れる（正常系）
test("test_attach_map_mindmap_when_initial_scroll", async () => {
  // 準備
  addStyles();
  const centerX = (rect: DOMRect) => rect.left + rect.width / 2;
  const centerY = (rect: DOMRect) => rect.top + rect.height / 2;
  const measure = (root: HTMLElement) => {
    const viewport = root.querySelector(
      ".mdmark-diagram-viewport",
    ) as HTMLElement;
    const rootItem = itemOf({ root, key: "root" }) as HTMLElement;
    return {
      viewport,
      box: viewport.getBoundingClientRect(),
      item: rootItem.getBoundingClientRect(),
    };
  };
  // 実行
  const tidy = await setUp({ data: MINDMAP_DATA, width: 390 });
  const tidyMeasured = measure(tidy);
  const radial = await setUp({
    data: MINDMAP_DATA,
    width: 390,
    options: {
      args: '{"arrange": "radial"}',
    },
  });
  const radialMeasured = measure(radial);
  // 検証
  expect(tidyMeasured.viewport.scrollLeft).toBe(0);
  expect(
    Math.abs(centerY(tidyMeasured.item) - centerY(tidyMeasured.box)),
  ).toBeLessThan(2);
  expect(tidy.querySelector("figure")?.dataset["fitMin"]).toBe("1");
  expect(radialMeasured.viewport.scrollLeft).toBeGreaterThan(0);
  expect(
    Math.abs(centerX(radialMeasured.item) - centerX(radialMeasured.box)),
  ).toBeLessThan(2);
  expect(radial.querySelector("figure")?.dataset["fitMin"]).toBe("1");
});

// 強調する項目の枝を開き、表示する枠に入れて開閉の状態として保つ（正常系）
test("test_attach_map_mindmap_when_focused", async () => {
  // 準備
  addStyles();
  const mermaid = MINDMAP.replace(
    "    )予算(\n      課題",
    "    )予算(\n      b2[課題]",
  );
  // 実行
  const root = await setUp({
    data: MINDMAP_LAYOUT_DATA,
    width: 390,
    options: {
      mermaid,
      args: '{"focus": "b2"}',
    },
  });
  // 検証
  expect(toggleOf({ root, key: "予算" })?.getAttribute("aria-expanded")).toBe(
    "true",
  );
  expect(root.querySelectorAll(".map-dim")).toHaveLength(0);
  const issue = itemOf({ root, key: "b2" }) as HTMLElement;
  expect(issue).not.toBeNull();
  const box = (
    root.querySelector(".mdmark-diagram-viewport") as HTMLElement
  ).getBoundingClientRect();
  const rect = issue.getBoundingClientRect();
  expect(rect.left).toBeGreaterThanOrEqual(box.left);
  expect(rect.right).toBeLessThanOrEqual(box.right);
  expect(rect.top).toBeGreaterThanOrEqual(box.top);
  expect(rect.bottom).toBeLessThanOrEqual(box.bottom);
  const [first] = writes();
  expect(first).toBeDefined();
  expect(first?.state.collapsed).not.toContain("予算");
  expect(first?.state.entered).toBeUndefined();
  expect(first?.urlState).toBe(false);
});

// 全ての枝を閉じる（正常系）
test("test_attach_map_mindmap_when_collapse_all", async () => {
  // 準備
  const root = await setUp();
  const { parseMindmap } = await loadMindmap();
  const issue = parseMindmap(MINDMAP).items.find(
    (item) => item.label === "課題",
  );
  // 実行
  root.querySelector<HTMLButtonElement>('[data-tool="collapseAll"]')?.click();
  // 検証
  expect(root.querySelectorAll(".map-mindmap-item")).toHaveLength(5);
  expect(saved().collapsed).toContain(issue?.stateKey);
  // 実行・検証: 「体制」を開くと、2 レイヤー目の「課題」は閉じたまま
  toggleOf({ root, key: "体制" })?.click();
  expect(itemOf({ root, key: issue?.stateKey ?? "" })).not.toBeNull();
  expect(itemOf({ root, key: "担当の割り当て" })).not.toBeNull();
  expect(itemOf({ root, key: "人手が足りない" })).toBeNull();
});

// クエリと記録の中へ入った状態を使用しない（正常系）
test("test_attach_map_mindmap_when_entered_recorded", async () => {
  // 準備
  history.replaceState(null, "", `${location.pathname}?map-1=n9`);
  states.set("1", { entered: "体制" });
  const replaceState = vi.spyOn(history, "replaceState");
  // 実行
  const root = await setUp({
    data: MINDMAP_DATA,
    options: {
      config: { map: { url_state: true } },
    },
  });
  const drawn = root.querySelectorAll(".map-mindmap-item").length;
  toggleOf({ root, key: "体制" })?.click();
  // 検証
  expect(drawn).toBe(14);
  expect(writes().length).toBeGreaterThan(0);
  for (const call of writes()) {
    expect(call.state.entered).toBeUndefined();
    expect(call.urlState).toBe(false);
  }
  expect(replaceState).not.toHaveBeenCalled();
});

// 項目の数が増えても、レイアウトの計算の回数が増えない（正常系）
test("test_attach_map_mindmap_when_many_items", async () => {
  // 準備
  const { attachMapMindmap } = await loadMindmapView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const attachItems = async (count: number) => {
    const items = Array.from(
      { length: count - 1 },
      (...[, index]) => `    項目 ${String(index + 1)}\n`,
    ).join("");
    const root = createRootFromHtml(
      renderDoc({
        markdown: mapRange({ mermaid: `mindmap\n  root\n${items}` }),
      }).html,
    );
    const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
    const { result, layouts } = await countLayouts(() =>
      runSteps(
        attachMapMindmap({
          range,
          config: resolveConfig({}),
          options: { args: parseMapArgs("").args, states: new Map() },
        }),
      ),
    );
    handles.push(result);
    expect(root.querySelectorAll(".map-mindmap-item")).toHaveLength(count);
    return layouts;
  };
  // 実行
  const few = await attachItems(4);
  const many = await attachItems(20);
  // 検証
  expect(many - few).toBeLessThan(16);
});

// 変えた高さを、開閉の後にもう一度付けても保つ（正常系）
test("test_attach_map_mindmap_when_height_restored", async () => {
  // 準備
  addStyles();
  /** 付けた図を片付け、同じ範囲をもう一度付ける */
  const attachAgain = async () => {
    for (const handle of handles.splice(0)) handle.destroy();
    removeRoots();
    return setUp();
  };
  const first = await attachAgain();
  const initial = mapViewportOf(first).clientHeight;
  // 実行
  const changed = enlargeMap(first);
  first
    .querySelector<HTMLButtonElement>('[data-mindmap-toggle="体制"]')
    ?.click();
  const again = await attachAgain();
  // 検証
  expect(Number.parseFloat(changed)).toBeGreaterThan(initial);
  expect(mapViewportOf(again).style.height).toBe(changed);
  expect(toggleOf({ root: again, key: "体制" })?.ariaExpanded).toBe("false");
  // 実行: 新規の記録で付ける
  states.clear();
  const plain = await attachAgain();
  // 検証
  expect(mapViewportOf(plain).clientHeight).toBe(initial);
});

// 付け直しても、focus の祖先を読者が閉じた状態を保つ（正常系）
test("test_attach_map_mindmap_when_reattached", async () => {
  // 準備（根の下の「予算」の中の「課題」へ focus する）
  const mermaid = [
    "mindmap",
    "  根",
    "    予算",
    "      課題",
    "    日程",
    "      会議",
    "",
  ].join("\n");
  const attach = (focus: string) =>
    setUp({
      data: '{"version": 1}',
      options: { mermaid, args: JSON.stringify({ focus }) },
    });
  const first = await attach("課題");
  expect(itemOf({ root: first, key: "課題" })).not.toBeNull();
  toggleOf({ root: first, key: "予算" })?.click();
  expect(itemOf({ root: first, key: "課題" })).toBeNull();
  handles.pop()?.destroy();
  // 実行・検証（同じ focus）
  const same = await attach("課題");
  expect(itemOf({ root: same, key: "課題" })).toBeNull();
  toggleOf({ root: same, key: "日程" })?.click();
  expect(itemOf({ root: same, key: "会議" })).toBeNull();
  handles.pop()?.destroy();
  // 実行・検証（別の枝の focus）
  const changed = await attach("会議");
  expect(itemOf({ root: changed, key: "会議" })).not.toBeNull();
  expect(itemOf({ root: changed, key: "課題" })).toBeNull();
});
