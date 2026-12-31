import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { FOCUS_MS } from "../../../../src/map/band.ts";
import type { MapFlowHandle } from "../../../../src/map/flow-view.ts";
import type * as LayoutModule from "../../../../src/map/layout.ts";
import type { MapState } from "../../../../src/map/state.ts";
import {
  arrayOf,
  defined,
  isNumber,
  isString,
  objectOf,
} from "../../../../src/shared/narrow.logic.ts";
import { checked } from "../../../checked.ts";
import { unchecked } from "../../../unchecked.ts";
import { valueAt } from "../../../value-at.ts";
import {
  addStyles,
  createRootFromHtml,
  removeRoots,
} from "../../helpers/dom.ts";
import { runSteps } from "../../helpers/layout-steps.ts";
import {
  CONFIG,
  DATA,
  enlargeMap,
  FLOW,
  mapRange,
  mapViewportOf,
} from "../../helpers/map.ts";
import { renderDoc } from "../../helpers/render.ts";
import { createSignal } from "../../helpers/signal.ts";

// 配置と並べる処理の呼び出しを数えられるようにする（既定は実際の処理を呼ぶ）
vi.mock("../../../../src/map/layout.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof LayoutModule>();
  const separate: unknown = Reflect.get(actual, "separateWires");
  return {
    ...actual,
    layoutMap: vi.fn(actual.layoutMap),
    separateWires: vi.fn((layout: { wires: unknown[] }): unknown =>
      typeof separate === "function"
        ? Reflect.apply(separate, actual, [layout])
        : { wires: layout.wires, crowded: 0 },
    ),
  };
});

/** 構成図を付ける処理を読み込む（実装が無い間は各テストが個別に失敗する） */
const loadFlowView = () => import("../../../../src/map/flow-view.ts");
const loadLayout = () => import("../../../../src/map/layout.ts");
const loadSpec = () => import("../../../../src/map/spec.ts");
const loadConfig = () => import("../../../../src/config.ts");

const handles: Array<{
  destroy: () => void;
  locate?: MapFlowHandle["locate"];
}> = [];

afterEach(() => {
  for (const handle of handles.splice(0)) handle.destroy();
  removeRoots();
  states.clear();
  history.replaceState(null, "", location.pathname);
  vi.restoreAllMocks();
});

/** 図の状態の記録（`attachMap` の `hooks.states` の代わり。鍵は図の番号の文字） */
const states = new Map<string, Partial<MapState>>();

/** 保った 1 つ目の図の状態 */
const saved = () => states.get("1") ?? {};

/** 構成図を描いて付ける */
const setUp = async ({
  search = "",
  mermaid = FLOW,
}: {
  search?: string;
  mermaid?: string;
} = {}) => {
  history.replaceState(null, "", `${location.pathname}${search}`);
  const { attachMapFlow } = await loadFlowView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid, data: DATA }) }).html,
  );
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  const handle = runSteps(
    attachMapFlow({
      range,
      config: resolveConfig({ config: { map: CONFIG } }),
      options: { args: parseMapArgs("").args, states },
    }),
  );
  handles.push(handle);
  return root;
};

// グループを閉じる（正常系）
test("test_attach_map_flow_when_toggle", async () => {
  // 準備
  const root = await setUp();
  // 実行
  root
    .querySelector<HTMLButtonElement>('button[aria-label="データを閉じる"]')
    ?.click();
  // 検証
  expect(
    root
      .querySelector('[data-group="store"]')
      ?.classList.contains("map-closed-group"),
  ).toBe(true);
  expect(saved().collapsed).toEqual(["store"]);
});

// 線を押す（正常系）
test("test_attach_map_flow_when_select_wire", async () => {
  // 準備
  const root = await setUp();
  const wire = root.querySelector<SVGElement>(
    '.map-wire-hit[data-wire="mount->marker"]',
  ) as SVGElement;
  const press = () => {
    const box = wire.getBoundingClientRect();
    const point = {
      bubbles: true,
      pointerId: 1,
      button: 0,
      clientX: box.x + box.width / 2,
      clientY: box.y + box.height / 2,
    };
    wire.dispatchEvent(new PointerEvent("pointerdown", point));
    window.dispatchEvent(new PointerEvent("pointerup", point));
  };
  // 実行
  press();
  // 検証
  expect(saved().selected).toEqual(["mount", "marker"]);
  press();
  expect(saved().selected).toEqual([]);
});

// Esc（正常系）
test("test_attach_map_flow_when_escape", async () => {
  // 準備
  const root = await setUp({ search: "?map-1=read" });
  const figure = root.querySelector("figure") as HTMLElement;
  // 実行
  figure.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  // 検証
  expect(saved().entered).toBe("lib");
  expect(location.search).toBe("?map-1=lib");
});

// 選んだ線と指した線の印（正常系）
test("test_attach_map_flow_when_packets", async () => {
  // 準備
  const root = await setUp();
  const packetsOn = (wire: string) =>
    root.querySelectorAll(`.map-packet[data-wire="${wire}"]`).length;
  const node = root.querySelector<HTMLElement>(
    '.mdmark-diagram-node[data-node="mount"] .mdmark-diagram-node-kind',
  ) as HTMLElement;
  const press = (target: Element) => {
    const box = target.getBoundingClientRect();
    const point = {
      bubbles: true,
      pointerId: 1,
      button: 0,
      clientX: box.x + box.width / 2,
      clientY: box.y + box.height / 2,
    };
    target.dispatchEvent(new PointerEvent("pointerdown", point));
    window.dispatchEvent(new PointerEvent("pointerup", point));
  };
  // 実行・検証: 選ぶ
  press(node);
  expect(packetsOn("mount->marker")).toBeGreaterThan(0);
  // 選択を解く
  press(
    root.querySelector<HTMLElement>(
      '.mdmark-diagram-node[data-node="mount"] .mdmark-diagram-node-kind',
    ) as HTMLElement,
  );
  expect(root.querySelectorAll(".map-packet")).toHaveLength(0);
  // 線を指す
  const hit = root.querySelector<SVGElement>(
    '.map-wire-hit[data-wire="marker->data"]',
  ) as SVGElement;
  hit.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
  expect(packetsOn("marker->data")).toBeGreaterThan(0);
  expect(
    [...root.querySelectorAll(".map-packet")].every(
      (item) => item.getAttribute("data-wire") === "marker->data",
    ),
  ).toBe(true);
  hit.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
  expect(root.querySelectorAll(".map-packet")).toHaveLength(0);
});

// 中へ入る手順の後の手順（正常系）
test("test_attach_map_flow_when_walk_leaves_group", async () => {
  // 準備
  const root = await setUp();
  // 実行
  root.querySelectorAll<HTMLElement>(".map-band-seg")[2]?.click();
  // 検証
  expect(root.querySelector(".map-group-title.is-current")?.textContent).toBe(
    "配置",
  );
  // 実行・検証: 左の矢印のボタンで手順 2 に移ると、案内を始めた全体の図に戻る
  root
    .querySelector<HTMLButtonElement>('button[data-band="step"][data-dir="-1"]')
    ?.click();
  expect(
    root.querySelector('[role="slider"]')?.getAttribute("aria-valuenow"),
  ).toBe("2");
  expect(root.querySelector(".map-group-title.is-current")).toBeNull();
});

// 案内でグループに入る・出るときも倍率の文字を保つ（正常系）
test("test_attach_map_flow_when_walk_keeps_zoom", async () => {
  // 準備
  const root = await setUp();
  const viewport = root.querySelector(
    ".mdmark-diagram-viewport",
  ) as HTMLElement;
  const zoomText = () =>
    root.querySelector('[data-tool="fit"]')?.textContent ?? "";
  const tool = (name: string) =>
    root.querySelector<HTMLButtonElement>(`[data-tool="${name}"]`);
  // 手順へ移った後、図を移す時間（FOCUS_MS）より長く待ってから倍率の文字を読む
  const walk = async () => {
    const texts: string[] = [];
    for (const index of [0, 2, 0]) {
      root.querySelectorAll<HTMLElement>(".map-band-seg")[index]?.click();
      // 発生しないこと・変わらないことの確認のため、固定時間待つ
      await new Promise((resolve) => setTimeout(resolve, FOCUS_MS + 100));
      texts.push(zoomText());
    }
    return texts;
  };
  for (let i = 0; i < 5; i++) tool("in")?.click();
  const zoomed = zoomText();
  // 実行
  const zoomedTexts = await walk();
  tool("fit")?.click();
  const fitTexts = await walk();
  // 検証
  expect(zoomed).not.toBe("100%");
  expect(zoomedTexts).toEqual([zoomed, zoomed, zoomed]);
  expect(fitTexts).toEqual(["100%", "100%", "100%"]);
  expect(viewport.hasAttribute("data-at-fit")).toBe(true);
});

// 外から図を移す（正常系）
test("test_attach_map_flow_when_follow", async () => {
  // 準備
  const root = await setUp();
  const { zoomControlOf } = await import(
    "../../../../src/shared/zoom.interact.ts"
  );
  const handle = checked({
    value: handles.at(-1),
    is: (
      value: unknown,
    ): value is {
      follow: (nodes: string[]) => void;
      resumeFollow: () => void;
    } =>
      typeof valueAt({ value, path: ["follow"] }) === "function" &&
      typeof valueAt({ value, path: ["resumeFollow"] }) === "function",
  });
  const viewport = root.querySelector(
    ".mdmark-diagram-viewport",
  ) as HTMLElement;
  const zoom = zoomControlOf(viewport);
  if (!zoom) {
    throw new Error("拡大・縮小が付いていない");
  }
  const centerRect = vi.spyOn(zoom, "centerRect").mockImplementation(() => {});
  // 実行
  handle.follow(["mount", "marker"]);
  viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
  handle.follow(["mount", "marker"]);
  handle.resumeFollow();
  handle.follow(["mount", "marker"]);
  // 検証
  expect(centerRect).toHaveBeenCalledTimes(2);
});

// 指の押下ではノードを動かさず、受け取りを残さない（正常系）
test("test_attach_map_flow_when_drag_cancelled", async () => {
  // 準備
  const root = await setUp();
  const node = root.querySelector<HTMLElement>(
    '[data-node="mount"]',
  ) as HTMLElement;
  const before = node.style.cssText;
  const box = node.getBoundingClientRect();
  const point = (dy: number) => ({
    bubbles: true,
    pointerId: 1,
    button: 0,
    pointerType: "touch",
    clientX: box.x + 4,
    clientY: box.y + 4 + dy,
  });
  // 実行: 指で押して下へ 40px・80px 動かして離す
  node.dispatchEvent(new PointerEvent("pointerdown", point(0)));
  window.dispatchEvent(new PointerEvent("pointermove", point(40)));
  const afterMove = root.querySelector<HTMLElement>('[data-node="mount"]')
    ?.style.cssText;
  window.dispatchEvent(new PointerEvent("pointermove", point(80)));
  window.dispatchEvent(new PointerEvent("pointerup", point(80)));
  // 検証
  expect(saved().positions?.["mount"]).toBeUndefined();
  expect(afterMove).toBe(before);
  expect(
    root.querySelector<HTMLElement>('[data-node="mount"]')?.style.cssText,
  ).toBe(before);
});

// リンク先を持つノードを動かしたときは開かず、動かさずに押すと開く（正常系）
test("test_attach_map_flow_when_node_link", async () => {
  // 準備
  const root = await setUp({
    search: "",
    mermaid: `${FLOW}  click mount "https://example.com/spec"\n`,
  });
  // document まで届いた click と図が止めたかを記録し、記録した後はテストのページを移らないようにする
  const prevented: boolean[] = [];
  const check = (event: MouseEvent) => {
    prevented.push(event.defaultPrevented);
    event.preventDefault();
  };
  document.addEventListener("click", check);
  const node = () =>
    root.querySelector<HTMLElement>('[data-node="mount"]') as HTMLElement;
  const kind = () =>
    node().querySelector<HTMLElement>(
      ".mdmark-diagram-node-kind",
    ) as HTMLElement;
  const before = node().style.cssText;
  const box = kind().getBoundingClientRect();
  const point = (dx: number) => ({
    bubbles: true,
    pointerId: 1,
    button: 0,
    pointerType: "mouse",
    clientX: box.x + 4 + dx,
    clientY: box.y + 4,
  });
  try {
    // 実行: 種類の行を 40px ドラッグして離し、続けて動かさずに押す
    kind().dispatchEvent(new PointerEvent("pointerdown", point(0)));
    window.dispatchEvent(new PointerEvent("pointermove", point(40)));
    window.dispatchEvent(new PointerEvent("pointerup", point(40)));
    const dragged = new MouseEvent("click", {
      ...point(40),
      cancelable: true,
    });
    kind().dispatchEvent(dragged);
    const moved = node().style.cssText;
    kind().dispatchEvent(new PointerEvent("pointerdown", point(40)));
    window.dispatchEvent(new PointerEvent("pointerup", point(40)));
    // 押すとノードを選んで描き直すため、描き直した後のリンクを押す
    const link = node().querySelector<HTMLAnchorElement>(
      "a.mdmark-diagram-node-link",
    ) as HTMLAnchorElement;
    link.dispatchEvent(
      new MouseEvent("click", { ...point(40), cancelable: true }),
    );
    // 検証
    expect(moved).not.toBe(before);
    expect(dragged.defaultPrevented).toBe(true);
    expect(prevented).toEqual([false]);
    expect(link.getAttribute("href")).toBe("https://example.com/spec");
  } finally {
    document.removeEventListener("click", check);
  }
});

// リンク先を持たないノードは、ノードを覆う押せる要素でキー操作を受ける（正常系）
test("test_attach_map_flow_when_node_hit_keys", async () => {
  // 準備
  const root = await setUp();
  const node = () =>
    root.querySelector<HTMLElement>('[data-node="data"]') as HTMLElement;
  const hit = () =>
    node().querySelector<HTMLElement>(
      ":scope > .mdmark-diagram-node-hit",
    ) as HTMLElement;
  const left = () => Number.parseFloat(node().style.left);
  const before = left();
  // 実行: 押せる要素にフォーカスして Enter、続けて Alt + →
  hit().focus();
  hit().dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  const selected = node().hasAttribute("data-selected");
  const label = hit().getAttribute("aria-label");
  hit().dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      altKey: true,
      bubbles: true,
    }),
  );
  // 検証
  expect(selected).toBe(true);
  expect(label?.endsWith("（選択中）")).toBe(true);
  expect(left()).toBe(before + 8);
  expect(document.activeElement).toBe(hit());
  // 説明のマーカーは押せる要素とは別の要素で、フォーカスするとツールチップが開く
  const info = node().querySelector<HTMLButtonElement>(
    "button.mdmark-diagram-info",
  ) as HTMLButtonElement;
  expect(hit().contains(info)).toBe(false);
  info.focus();
  const tip = root.querySelector<HTMLElement>(
    `#${CSS.escape(info.getAttribute("aria-describedby") ?? "")}`,
  );
  expect(tip?.hidden).toBe(false);
});

// 並べた線が矩形に入るときは間を広げて配置し直す（正常系）
test("test_attach_map_flow_when_crowded", async () => {
  // 準備
  const layout = await loadLayout();
  const layoutMap = vi.mocked(layout.layoutMap);
  const separateWires = vi.mocked(
    unchecked<{
      separateWires: (value: { wires: Array<{ id: string }> }) => unknown;
    }>(layout).separateWires,
  );
  layoutMap.mockClear();
  separateWires.mockClear();
  const marked: Array<[number, number]> = [
    [3, 3],
    [3, 7],
  ];
  const original = separateWires.getMockImplementation();
  // 2 回目以降（広げて配置し直した後と、描いた後に測り直したとき）は印の点の線を返す
  separateWires
    .mockImplementation((value) => ({
      wires: value.wires.map((...[wire, index]) =>
        index === 0 ? { ...wire, points: marked } : wire,
      ),
      crowded: 0,
    }))
    .mockImplementationOnce((value) => ({ wires: value.wires, crowded: 16 }));
  onTestFinished(() => {
    if (original) separateWires.mockImplementation(original);
  });
  // 実行
  const root = await setUp();
  // 検証
  expect(layoutMap.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(
    (
      layoutMap.mock.calls[1]?.[0]?.options satisfies
        | { spread?: number | undefined }
        | undefined
    )?.spread,
  ).toBe(16);
  const first = valueAt({
    value: layoutMap.mock.results[1]?.value,
    path: ["wires", 0, "id"],
  });
  const band = root.querySelector(
    `.map-wire-hit[data-wire="${CSS.escape(typeof first === "string" ? first : "")}"] .map-wire-hit-segment`,
  );
  // 印の点の区間（3,3）〜（3,7）を幅 14px で囲む帯
  expect(
    ["x", "y", "width", "height"].map((name) => band?.getAttribute(name)),
  ).toEqual(["-4", "-4", "14", "18"]);
});

/** 絶対配置でない子要素 */
const inFlowChildren = (element: Element): Element[] =>
  [...element.children].filter((child) => {
    const style = getComputedStyle(child);
    return (
      !["absolute", "fixed"].includes(style.position) &&
      style.display !== "none"
    );
  });

/**
 * 選んだノードの中身の上端と下端を、上下の枠線と余白を除いた内側の上端・下端から、指定した量だけ外へずらした位置に描かれたことにする。
 * 最初の子要素のマージンの上端が内側の上端より `above` 上、最後の子要素のマージンの下端が内側の下端より `below` 下になる
 */
const placeContent = ({
  selector,
  margins: { above, below },
}: {
  selector: string;
  margins: { above: number; below: number };
}) => {
  // 差し替える前の getBoundingClientRect（差し替えた後に prototype から呼ぶと差し替えた関数になる）
  const original: unknown = Reflect.get(
    Element.prototype,
    "getBoundingClientRect",
  );
  const rectOf = (element: Element): DOMRect => {
    const rect: unknown =
      typeof original === "function"
        ? Reflect.apply(original, element, [])
        : undefined;
    if (!(rect instanceof DOMRect)) {
      throw new TypeError("getBoundingClientRect が DOMRect を返却しない");
    }
    return rect;
  };
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const rect = rectOf(this);
      const node = this.parentElement;
      if (!node?.matches(selector)) return rect;
      const children = inFlowChildren(node);
      const first = children[0] === this;
      const last = children.at(-1) === this;
      if (!first && !last) return rect;
      const box = rectOf(node);
      const nodeStyle = getComputedStyle(node);
      const style = getComputedStyle(this);
      const innerTop =
        box.top +
        Number.parseFloat(nodeStyle.borderTopWidth) +
        Number.parseFloat(nodeStyle.paddingTop);
      const innerBottom =
        box.bottom -
        Number.parseFloat(nodeStyle.borderBottomWidth) -
        Number.parseFloat(nodeStyle.paddingBottom);
      // 動かさない側の端は、動かした端を越えない位置に配置する（CSS を読み込まない環境では、子要素がノードの矩形の外に描かれることがある）
      const placedTop = innerTop - above + Number.parseFloat(style.marginTop);
      const placedBottom =
        innerBottom + below - Number.parseFloat(style.marginBottom);
      const top = first ? placedTop : Math.min(rect.top, placedBottom);
      const bottom = last ? placedBottom : Math.max(rect.bottom, placedTop);
      return new DOMRect(rect.left, top, rect.width, bottom - top);
    },
  );
};

type Overrides = Record<string, { size?: { h: number } | undefined }>;

/** 1 回目の配置の結果のノードかグループの高さと、2 回目の配置に指定した大きさの上書きの高さ */
const measuredHeights = async (id: string) => {
  const layout = await loadLayout();
  const { results, calls } = vi.mocked(layout.layoutMap).mock;
  const isPlaced = arrayOf(
    objectOf({ required: { id: isString, h: isNumber } }),
  );
  const first = checked({
    value: results[0]?.value ?? { nodes: [], groups: [] },
    is: objectOf({ required: { nodes: isPlaced, groups: isPlaced } }),
  });
  const second: {
    overrides: Overrides;
  } = calls[1]?.[0]?.options ?? { overrides: {} };
  const placed = [...first.nodes, ...first.groups].find(
    (item) => item.id === id,
  );
  return { before: placed?.h, after: second.overrides[id]?.size?.h };
};

/** 配置の呼び出しの記録を削除する */
const clearLayoutCalls = async () => {
  const layout = await loadLayout();
  vi.mocked(layout.layoutMap).mockClear();
};

// 閉じたグループの中身を測る（正常系）
test("test_attach_map_flow_when_closed_group_measured", async () => {
  // 準備（store を閉じた状態を保ち、閉じたグループの中身が入る高さをノードの高さより 10px 大きくする）
  await clearLayoutCalls();
  states.set("1", { collapsed: ["store"] });
  placeContent({
    selector: '.map-closed-group[data-group="store"]',
    margins: {
      above: 0,
      below: 10,
    },
  });
  // 実行
  await setUp();
  // 検証
  const { before, after } = await measuredHeights("store");
  expect(before).toBeDefined();
  expect(after).toBe((before ?? 0) + 10);
});

// 中身が下の余白にかかるノードを高くする（正常系）
test("test_attach_map_flow_when_content_in_bottom_padding", async () => {
  // 準備（mount の名前の下端を下の余白へ 6px 食い込ませ、scrollHeight はあふれていない値にする）
  await clearLayoutCalls();
  placeContent({
    selector: '[data-node="mount"]',
    margins: { above: 0, below: 6 },
  });
  const original = defined(
    Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight"),
  );
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(
    function (this: Element) {
      return this.matches('[data-node="mount"]')
        ? (this as HTMLElement).clientHeight
        : Number(original.get?.call(this));
    },
  );
  // 実行
  await setUp();
  // 検証
  const { before, after } = await measuredHeights("mount");
  expect(before).toBeDefined();
  expect(after).toBe((before ?? 0) + 6);
});

/** 四角のノードだけを持つ図 */
const RECT_FLOW = "flowchart LR\n  a[受付] --> b[検査]\n";

// 中身が下の余白より上にあるノードは高くしない（正常系）
test("test_attach_map_flow_when_content_above_bottom_padding", async () => {
  // 準備（全てのノードの中身の下端を、内側の下端より 2px 上にする）
  await clearLayoutCalls();
  placeContent({
    selector: ".mdmark-diagram-node",
    margins: { above: 0, below: -2 },
  });
  // 実行
  await setUp({ mermaid: RECT_FLOW });
  // 検証
  const layout = await loadLayout();
  expect(vi.mocked(layout.layoutMap)).toHaveBeenCalledTimes(1);
});

// 中身を上下の中央に配置するノードを 1 回で高くする（正常系）
test("test_attach_map_flow_when_centered_content_overflows", async () => {
  // 準備（mount の名前を、内側の上端と下端からそれぞれ 10px はみ出させる）
  await clearLayoutCalls();
  placeContent({
    selector: '[data-node="mount"]',
    margins: { above: 10, below: 10 },
  });
  // 実行
  await setUp();
  // 検証
  const { before, after } = await measuredHeights("mount");
  expect(before).toBeDefined();
  expect(after).toBe((before ?? 0) + 20);
});

// 閉じたグループの中のノードを指す手順（正常系）
test("test_attach_map_flow_when_walk_into_closed_group", async () => {
  // 準備（store を閉じた状態を保ち、store の中の index と、そこから出る線を指す手順だけの案内にする）
  states.set("1", { collapsed: ["store"] });
  const { attachMapFlow } = await loadFlowView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const data = JSON.stringify({
    version: 1,
    walkthroughs: [
      {
        title: "索引を読む",
        text: "",
        nodes: ["index", "data"],
        edges: ["index->data"],
      },
    ],
  });
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid: FLOW, data }) }).html,
  );
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  handles.push(
    runSteps(
      attachMapFlow({
        range,
        config: resolveConfig({ config: { map: CONFIG } }),
        options: {
          args: parseMapArgs("").args,
          states,
        },
      }),
    ),
  );
  // 実行
  root.querySelectorAll<HTMLElement>(".map-band-seg")[0]?.click();
  // 検証
  expect(
    root
      .querySelector('.map-closed-group[data-group="store"]')
      ?.classList.contains("map-dim"),
  ).toBe(false);
  expect(
    root
      .querySelector('.mdmark-diagram-wire[data-wire="store->data"]')
      ?.classList.contains("map-dim"),
  ).toBe(false);
  expect(
    root.querySelectorAll('.map-packet[data-wire="store->data"]').length,
  ).toBeGreaterThan(0);
});

// 隠した種類の行を中身に数えない（正常系）
test("test_attach_map_flow_when_kind_row_hidden", async () => {
  // 準備（描いた文書の CSS と同じく押せる要素を絶対配置にして種類の行を隠し、表示している中身の下端を内側の下端より 2px 上にする）
  await clearLayoutCalls();
  const style = document.createElement("style");
  style.textContent =
    ".mdmark-diagram-node-hit { position: absolute; } .mdmark-diagram-node-kind { display: none; }";
  document.head.append(style);
  onTestFinished(() => {
    style.remove();
  });
  placeContent({
    selector: ".mdmark-diagram-node",
    margins: { above: 0, below: -2 },
  });
  // 実行
  await setUp({ mermaid: RECT_FLOW });
  // 検証
  const layout = await loadLayout();
  expect(vi.mocked(layout.layoutMap)).toHaveBeenCalledTimes(1);
});

/** 名前の幅を測る構成図（半角を含む名前の種類の行を持つノードと、pill の形状の種類のノード） */
const MEASURED_FLOW = `flowchart LR
  doc["文書の Markdown"]:::step
  user(["利用側のページ"]):::outside
  short["abcd"]:::step
  both["利用側のページ"]:::step
  class both outside
  doc --> user
  user --> short
  short --> both
`;

/** 描いた文書の CSS を当てて、名前の幅を測る構成図（既定は `MEASURED_FLOW`）を描いて付ける */
const setUpMeasured = async (mermaid = MEASURED_FLOW) => {
  addStyles();
  const { attachMapFlow } = await loadFlowView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({
      markdown: mapRange({ mermaid, data: '{"version": 1}' }),
    }).html,
  );
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  const handle = runSteps(
    attachMapFlow({
      range,
      config: resolveConfig({ config: { map: CONFIG } }),
      options: { args: parseMapArgs("").args, states },
    }),
  );
  handles.push(handle);
  return { root, handle };
};

/** 描いたノードの幅と、名前の文字の幅と高さ */
const nodeBox = ({ root, id }: { root: HTMLElement; id: string }) => {
  const node = root.querySelector<HTMLElement>(
    `.mdmark-diagram-node[data-node="${id}"]`,
  ) as HTMLElement;
  const name = node.querySelector(".mdmark-diagram-node-name") as HTMLElement;
  // 名前の要素はノードの幅に伸びるため、文字の範囲を測る
  const range = document.createRange();
  range.selectNodeContents(name);
  const rect = range.getBoundingClientRect();
  return {
    width: node.getBoundingClientRect().width,
    nameWidth: rect.width,
    nameHeight: rect.height,
  };
};

// 描くフォントで測った名前の幅で配置する（正常系）
test("test_attach_map_flow_when_measured_name", async () => {
  // 準備・実行
  const { root } = await setUpMeasured();
  // 検証（名前が 1 行で、ノードの幅が名前の幅に左右の余白と枠線を加えた幅）
  for (const [id, padLeft] of [
    ["doc", 10],
    ["user", 16],
  ] as const) {
    const box = nodeBox({ root, id });
    expect(box.nameHeight, id).toBeLessThanOrEqual(14 * 1.35 + 0.5);
    expect(
      Math.abs(box.width - (box.nameWidth + padLeft + 28 + 3)),
      id,
    ).toBeLessThanOrEqual(1);
  }
});

// 描いた名前の行数が見積もりより多いノードを、描いた行数の高さにする（正常系）
test("test_attach_map_flow_when_name_wraps_more_lines", async () => {
  // 準備・実行
  await clearLayoutCalls();
  const { root } = await setUpMeasured(`flowchart LR
  a["設定<br>loadSettingsValue readSettingsValue saveSettingsValue findSettingsValue copySettingsValue"]
  b["短い<br>名前"]
  a --> b
`);
  const { layoutMap, leafHeight } = await loadLayout();
  const placed = checked({
    value: vi.mocked(layoutMap).mock.results[0]?.value,
    is: objectOf({
      required: {
        nodes: arrayOf(
          objectOf({ required: { id: isString, lines: arrayOf(isString) } }),
        ),
      },
    }),
  });
  const estimated = defined(placed.nodes.find((node) => node.id === "a")).lines
    .length;
  const boxOf = (id: string) => {
    const node = root.querySelector<HTMLElement>(
      `.mdmark-diagram-node[data-node="${id}"]`,
    ) as HTMLElement;
    const name = node.querySelector(".mdmark-diagram-node-name") as HTMLElement;
    return {
      height: node.offsetHeight,
      lines: Math.round(
        name.offsetHeight /
          Number.parseFloat(getComputedStyle(name).lineHeight),
      ),
    };
  };
  // 検証
  const long = boxOf("a");
  expect(long.lines).toBeGreaterThan(estimated);
  expect(Math.abs(long.height - leafHeight(long.lines))).toBeLessThanOrEqual(1);
  expect(boxOf("b")).toEqual({ height: leafHeight(2), lines: 2 });
  // 検証: 測り直しても変わらない
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });
  expect(boxOf("a")).toEqual(long);
  expect(boxOf("b").lines).toBe(2);
});

// 名前の要素が 1 行より高く伸びても、名前が 1 行のノードを高くしない（正常系）
test("test_attach_map_flow_when_name_element_stretched", async () => {
  // 準備
  const style = document.createElement("style");
  style.textContent = ".mdmark-diagram-node-name { min-height: 36px; }";
  document.head.append(style);
  onTestFinished(() => {
    style.remove();
  });
  // 実行
  const { root } = await setUpMeasured('flowchart LR\n  a["短い名前"]\n');
  // 検証
  const { leafHeight } = await loadLayout();
  expect(
    root.querySelector<HTMLElement>('.mdmark-diagram-node[data-node="a"]')
      ?.offsetHeight,
  ).toBe(leafHeight(1));
});

// 最初の種類が pill でないノードは pill の左の余白で見積もらない（正常系）
test("test_attach_map_flow_when_first_kind_not_pill", async () => {
  // 準備・実行（both は種類 step・outside の順に持ち、step の形状で描く）
  const { root } = await setUpMeasured();
  // 検証（左の余白 10px・右の余白 28px・枠線 3px）
  const box = nodeBox({ root, id: "both" });
  expect(
    Math.abs(box.width - (box.nameWidth + 10 + 28 + 3)),
  ).toBeLessThanOrEqual(1);
});

// 書体を読み込み終えた後に測り直す（正常系）
test("test_attach_map_flow_when_fonts_ready", async () => {
  // 準備（書体の読み込みを終えていない状態で 2 つの範囲を描き、1 つを片付ける）
  let resolveReady: (fonts: FontFaceSet) => void = () => undefined;
  const ready = new Promise<FontFaceSet>((resolve) => {
    resolveReady = resolve;
  });
  vi.spyOn(document.fonts, "ready", "get").mockReturnValue(ready);
  const kept = await setUpMeasured();
  const destroyed = await setUpMeasured();
  destroyed.handle.destroy();
  const before = nodeBox({ root: destroyed.root, id: "short" }).width;
  // 実行（名前の 1 文字を 20px と測るようにしてから読み込みを終える）
  vi.spyOn(
    CanvasRenderingContext2D.prototype,
    "measureText",
  ).mockImplementation((text: string) =>
    unchecked<TextMetrics>({ width: Array.from(text).length * 20 }),
  );
  resolveReady(document.fonts);
  await ready;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  // 検証（abcd は 4 × 20 + 10 + 28 + 3 = 121px で配置し直す。片付けた範囲は描き直さない）
  expect(nodeBox({ root: kept.root, id: "short" }).width).toBeCloseTo(121, 0);
  expect(nodeBox({ root: destroyed.root, id: "short" }).width).toBe(before);
});

// 書体を読み込み終えた後の再配置は、タイトルの行の数の再計測まで次のフレームを待たずに終える（正常系）
test("test_attach_map_flow_when_fonts_ready_rewraps_title", async () => {
  // 準備（書体の読み込みを終えていない状態で、折り返す長いタイトルのグループを描く）
  const fonts = createSignal<FontFaceSet>();
  vi.spyOn(document.fonts, "ready", "get").mockReturnValue(fonts.promise);
  const { root } = await setUpMeasured(
    `flowchart LR\n  subgraph g["${"長".repeat(40)}"]\n    a[A]\n  end\n`,
  );
  const sizes = () =>
    [
      ".mdmark-diagram-stage",
      '.map-group[data-group="g"]',
      '.mdmark-diagram-node[data-node="a"]',
    ].map((selector) => {
      const { width, height } = (
        root.querySelector(selector) as HTMLElement
      ).getBoundingClientRect();
      return { width, height };
    });
  const before = sizes();
  // 実行（名前の幅とタイトルの文字の大きさを変えてから、読み込みを終える）
  vi.spyOn(
    CanvasRenderingContext2D.prototype,
    "measureText",
  ).mockImplementation((text: string) =>
    unchecked<TextMetrics>({ width: Array.from(text).length * 20 }),
  );
  const style = document.createElement("style");
  style.textContent = ".map-group-title { font-size: 24px !important; }";
  document.head.append(style);
  onTestFinished(() => {
    style.remove();
  });
  const after = fonts.promise.then(sizes);
  fonts.resolve(document.fonts);
  const drawn = await after;
  // 検証
  for (let frame = 0; frame < 2; frame += 1)
    await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(drawn).toEqual(sizes());
  expect(drawn).not.toEqual(before);
});

/** 補足を指定して構成図を描き、文書と同じく記載の警告とともに付ける */
const setUpWithData = async ({
  data,
  mermaid = FLOW,
  after = "",
}: {
  data: string;
  mermaid?: string;
  /** 範囲の後ろに記載する文 */
  after?: string;
}) => {
  addStyles();
  const { attachMap } = await import("../../../../src/map/index.ts");
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: `${mapRange({ mermaid, data })}${after}` }).html,
  );
  const detach = attachMap({
    root,
    config: resolveConfig({ config: { map: CONFIG } }),
    hooks: {
      states,
    },
  });
  handles.push({ destroy: detach });
  return root;
};

/** 描いた文書の中で CSS 変数を色にした計算値 */
const resolvedColor = ({
  root,
  variable,
}: {
  root: HTMLElement;
  variable: string;
}): string => {
  const probe = document.createElement("span");
  probe.style.color = `var(${variable})`;
  root.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
};

// 計画した変更を描く（正常系）
test("test_attach_map_flow_when_changes", async () => {
  // 準備
  const data = JSON.stringify({
    version: 1,
    changes: {
      user: { type: "added" },
      frame: { type: "removed" },
      "mount->marker": { type: "removed" },
      data: { type: "moved" },
    },
  });
  // 実行
  const root = await setUpWithData({ data });
  // 検証
  const node = (id: string) =>
    root.querySelector<HTMLElement>(`.mdmark-diagram-node[data-node="${id}"]`);
  expect(node("user")?.classList.contains("map-change-added")).toBe(true);
  expect(node("user")?.querySelector(".mdmark-map-change")).not.toBeNull();
  expect(node("frame")?.classList.contains("map-change-removed")).toBe(true);
  expect(node("frame")?.querySelector(".mdmark-map-change")).not.toBeNull();
  expect(node("data")?.querySelector(".mdmark-map-change")).toBeNull();
  const warnings = [...root.querySelectorAll(".mdmark-syntax-warning li")];
  expect(
    warnings.filter((item) => item.textContent.includes("changes.data")),
  ).toHaveLength(1);
  const name = node("frame")?.querySelector<HTMLElement>(
    ".mdmark-diagram-node-name",
  ) as HTMLElement;
  expect(getComputedStyle(name).textDecorationLine).toContain("line-through");
  const removed = resolvedColor({
    root,
    variable: "--mdmark-color-diff-del-sign",
  });
  const paths = root.querySelectorAll<SVGPathElement>(
    '.mdmark-diagram-wires path[data-wire="mount->marker"]',
  );
  expect(paths.length).toBeGreaterThan(0);
  for (const path of paths) {
    expect(getComputedStyle(path).stroke).toBe(removed);
    expect(getComputedStyle(path).strokeDasharray).not.toBe("none");
  }
});

// 一覧の表示のボタンと書き出すボタン（正常系）
test("test_attach_map_flow_when_list", async () => {
  // 準備
  const root = await setUpWithData({ data: DATA });
  root
    .querySelector<HTMLButtonElement>('button[aria-label="表示の操作を開く"]')
    ?.click();
  // 実行
  const list = root.querySelector<HTMLButtonElement>('[data-tool="list"]');
  const exporter = root.querySelector<HTMLButtonElement>(
    '[data-tool="export"]',
  );
  // 検証
  expect(list?.getAttribute("aria-pressed")).toBe("false");
  expect(exporter?.getAttribute("aria-expanded")).toBe("false");
  list?.click();
  expect(
    root.querySelector('.mdmark-diagram-viewport [role="tree"]'),
  ).not.toBeNull();
});

// Mermaid の色の指定と view: collapsed を図に適用する（正常系）
test("test_attach_map_flow_when_mermaid_styles", async () => {
  // 準備
  const { attachMapFlow } = await loadFlowView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const mermaid = [
    "flowchart LR",
    "  A --> B",
    "  subgraph g [まとめ]",
    "    C --> D",
    "  end",
    "  style A fill:#f9f",
    "  linkStyle 0 stroke:#d33",
    "  g@{ view: collapsed }",
  ].join("\n");
  const root = createRootFromHtml(
    renderDoc({ markdown: `\`\`\`mermaid\n${mermaid}\n\`\`\`\n` }).html,
  );
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  // 実行
  handles.push(
    runSteps(
      attachMapFlow({
        range,
        config: resolveConfig({ config: { map: CONFIG } }),
        options: {
          args: parseMapArgs("").args,
          states,
        },
      }),
    ),
  );
  // 検証
  const nodeA = root.querySelector<HTMLElement>('[data-node="A"]');
  expect(nodeA?.style.getPropertyValue("--map-node-fill").trim()).toBe("#f9f");
  const wire = root.querySelector<SVGPathElement>(
    'path.mdmark-diagram-wire[data-wire="A->B"]',
  );
  expect(wire?.style.stroke).toBe("rgb(221, 51, 51)");
  expect(
    root
      .querySelector('[data-group="g"]')
      ?.classList.contains("map-closed-group"),
  ).toBe(true);
});

// 設定の塗り方と色合い（正常系）
test("test_attach_map_flow_when_packet_style", async () => {
  // 準備: map.packets を指定して描く
  const { attachMapFlow } = await loadFlowView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid: FLOW, data: DATA }) }).html,
  );
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  handles.push(
    runSteps(
      attachMapFlow({
        range,
        config: resolveConfig({
          config: {
            map: { ...CONFIG, packets: { fill: "glow", palette: "vivid" } },
          },
        }),
        options: { args: parseMapArgs("").args, states },
      }),
    ),
  );
  const node = root.querySelector<HTMLElement>(
    '.mdmark-diagram-node[data-node="mount"] .mdmark-diagram-node-kind',
  ) as HTMLElement;
  const box = node.getBoundingClientRect();
  const point = {
    bubbles: true,
    pointerId: 1,
    button: 0,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  };
  // 実行: mount を押して選ぶ
  node.dispatchEvent(new PointerEvent("pointerdown", point));
  window.dispatchEvent(new PointerEvent("pointerup", point));
  // 検証
  expect(root.querySelector('[data-packet-palette="vivid"]')).not.toBeNull();
  const packets = root.querySelectorAll(".map-packet");
  expect(packets.length).toBeGreaterThan(0);
  for (const packet of packets) {
    expect(packet.getAttribute("data-fill")).toBe("glow");
  }
});

// 利用側のテーマで印の色を上書きする（正常系）
test("test_attach_map_flow_when_packet_color_overridden", async () => {
  // 準備: 描いた文書の CSS を当て、描く先の .mdmark に印の灰色の変数を書く
  addStyles();
  const { attachMapFlow } = await loadFlowView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid: FLOW, data: DATA }) }).html,
  );
  const doc = root.querySelector<HTMLElement>(".mdmark") ?? root;
  doc.style.setProperty("--mdmark-map-packet-gray", "rgb(1, 2, 3)");
  const range = root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement;
  handles.push(
    runSteps(
      attachMapFlow({
        range,
        config: resolveConfig({ config: { map: CONFIG } }),
        options: {
          args: parseMapArgs("").args,
          states,
        },
      }),
    ),
  );
  const node = root.querySelector<HTMLElement>(
    '.mdmark-diagram-node[data-node="mount"] .mdmark-diagram-node-kind',
  ) as HTMLElement;
  const box = node.getBoundingClientRect();
  const point = {
    bubbles: true,
    pointerId: 1,
    button: 0,
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  };
  // 実行: 色を持たない mount を押して選ぶ
  node.dispatchEvent(new PointerEvent("pointerdown", point));
  window.dispatchEvent(new PointerEvent("pointerup", point));
  // 検証: mount から出る線の印の縁が、.mdmark に書いた色
  const shape = root.querySelector(
    '.map-packet[data-wire^="mount-"] :is(circle, rect, polygon)',
  ) as SVGElement;
  expect(shape).not.toBeNull();
  expect(getComputedStyle(shape).stroke).toBe("rgb(1, 2, 3)");
});

// 区間をノードの端の外へ動かす（正常系）
test("test_attach_map_flow_when_wire_moved_beyond_edge", async () => {
  // 準備: 左下の a の右の辺から出て、右上の c の下の辺に入る L 字の線。拡大して表示する枠を横にスクロールできるようにする
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  const data = JSON.stringify({
    version: 1,
    layout: {
      a: { pos: { x: 0, y: 200 } },
      c: { pos: { x: 280, y: 0 } },
      x: { pos: { x: 520, y: 100 } },
      "a->c": { ends: { from: { side: "right" }, to: { side: "bottom" } } },
    },
  });
  const root = await setUpWithData({
    data,
    mermaid: `flowchart LR
  a[左下] --> c[右上]
  x[つながらない]
`,
  });
  for (let i = 0; i < 3; i++) {
    root.querySelector<HTMLButtonElement>('[data-tool="in"]')?.click();
  }
  const viewport = root.querySelector(
    ".mdmark-diagram-viewport",
  ) as HTMLElement;
  const before = viewport.scrollLeft;
  // 縦の区間の帯（高さが幅より大きい帯）
  const band = [
    ...root.querySelectorAll(
      '.map-wire-hit[data-wire="a->c"] .map-wire-hit-segment',
    ),
  ].find((item) => {
    const rect = item.getBoundingClientRect();
    return rect.height > rect.width;
  }) as Element;
  const nodeC = root.querySelector('.mdmark-diagram-node[data-node="c"]');
  const box = band.getBoundingClientRect();
  const right = (nodeC as Element).getBoundingClientRect().right;
  const start = {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    button: 0,
    pointerType: "mouse",
    clientX: box.x + box.width / 2,
    clientY: box.y + box.height / 2,
  };
  const end = { ...start, clientX: right + 60 };
  // 実行: 縦の区間を c の右端より右へドラッグする
  band.dispatchEvent(new PointerEvent("pointerdown", start));
  window.dispatchEvent(new PointerEvent("pointermove", end));
  window.dispatchEvent(new PointerEvent("pointerup", end));
  // 検証
  // 動かした区間のずらしを保つ。描いた線の端は c の右の辺
  expect(saved().wireShifts?.["a->c"]?.length).toBe(1);
  const path = root.querySelector(
    'path.mdmark-diagram-wire[data-wire="a->c"]',
  ) as SVGPathElement;
  const ends = [
    ...(path.getAttribute("d") ?? "").matchAll(/([\d.]+)[ ,]([\d.]+)/g),
  ];
  const last = defined(ends.at(-1));
  const c = root.querySelector(
    '.mdmark-diagram-node[data-node="c"]',
  ) as HTMLElement;
  expect(Number(last[1])).toBe(c.offsetLeft + c.offsetWidth);
  expect(viewport.scrollLeft).toBe(before);
});

/** 要素の左上の近くを押し、`dx` px だけ右へ動かして離す（イベントは要素から window まで伝わる） */
const pressAndRelease = ({
  element,
  dx,
}: {
  element: Element;
  dx: number;
}): void => {
  const box = element.getBoundingClientRect();
  const point = (offset: number) => ({
    bubbles: true,
    pointerId: 1,
    button: 0,
    clientX: box.right - 6 + offset,
    clientY: box.bottom - 6,
  });
  element.dispatchEvent(new PointerEvent("pointerdown", point(0)));
  element.dispatchEvent(new PointerEvent("pointermove", point(dx)));
  element.dispatchEvent(new PointerEvent("pointerup", point(dx)));
};

/** 描いた図のノード `id` の位置 */
const nodePosition = ({
  root,
  id,
}: {
  root: HTMLElement;
  id: string;
}): [number, number] => {
  const node = root.querySelector<HTMLElement>(`[data-node="${id}"]`);
  return [
    Number.parseFloat(node?.style.left ?? "NaN"),
    Number.parseFloat(node?.style.top ?? "NaN"),
  ];
};

// 動かさずに押しても移動のボタンとメニューを出さない（正常系）
test("test_attach_map_flow_when_click_without_drag", async () => {
  // 準備
  const root = await setUp();
  const node = root.querySelector('[data-node="data"]') as HTMLElement;
  const group = root.querySelector<HTMLElement>('[data-group="read"]');
  const corner = group?.querySelector<HTMLElement>(".map-group-resize");
  const segment = root.querySelector<HTMLElement>(".map-wire-hit-segment");
  const before = nodePosition({ root, id: "data" });
  const width = group?.getBoundingClientRect().width;
  // 実行: ノード・グループの角・線の区間を 2px だけ動かして離す
  pressAndRelease({ element: node, dx: 2 });
  if (corner) {
    pressAndRelease({ element: corner, dx: 2 });
  }
  if (segment) {
    pressAndRelease({ element: segment, dx: 2 });
  }
  // 検証: 移動のボタンも popover のメニューも無く、位置と大きさが変わらない
  expect(corner).not.toBeNull();
  expect(segment).not.toBeNull();
  expect(root.querySelector(".map-move")).toBeNull();
  expect(document.querySelector("[popover]")).toBeNull();
  expect(nodePosition({ root, id: "data" })).toEqual(before);
  expect(group?.getBoundingClientRect().width).toBe(width);
});

// 全画面のモーダルを開いたまま元の図を描き直しても、ツールチップの id が重ならない（正常系）
test("test_attach_map_flow_when_fullscreen_redrawn", async () => {
  // 準備
  const root = await setUp();
  root.querySelector<HTMLButtonElement>('[data-tool="fullscreen"]')?.click();
  const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
  expect(dialog).not.toBeNull();
  // 実行: モーダルを開いたまま、モーダルと元の図のグループをそれぞれ閉じて描き直す
  const closers = () => [
    ...document.querySelectorAll<HTMLButtonElement>(
      'button[aria-label="データを閉じる"]',
    ),
  ];
  closers()
    .find((button) => button.closest("dialog") !== null)
    ?.click();
  closers()
    .find((button) => button.closest("dialog") === null)
    ?.click();
  // 検証
  const ids = [...document.querySelectorAll("[id]")].map(
    (element) => element.id,
  );
  expect(ids.filter((...[id, at]) => ids.indexOf(id) !== at)).toEqual([]);
  const modalTips = [
    ...(dialog as HTMLDialogElement).querySelectorAll(
      ".mdmark-diagram-tip[id]",
    ),
  ];
  expect(modalTips.length).toBeGreaterThan(0);
  for (const tip of modalTips)
    expect(tip.id.startsWith("map-1-modal")).toBe(true);
});

// 改行を持つ名前のノードの選択（正常系）
test("test_attach_map_flow_when_selected_name_has_line_break", async () => {
  // 準備
  const root = await setUp({
    mermaid: 'flowchart LR\n  a["名前の一<br>名前の二"] --> b[B]\n',
  });
  const hit = () =>
    root.querySelector<HTMLElement>(
      '[data-node="a"] > .mdmark-diagram-node-hit',
    ) as HTMLElement;
  // 実行
  hit().focus();
  hit().dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  // 検証
  expect(hit().getAttribute("aria-label")).toBe("名前の一 名前の二（選択中）");
});

// 見積もりと描いた行の数が違うタイトル（正常系）
test("test_attach_map_flow_when_group_title_lines_measured", async () => {
  // 準備・実行: 2 つ目の行が、単語の切れ目で折り返す長い英単語 2 つのグループと、2 行のグループ
  const { root } = await setUpMeasured(
    [
      "flowchart LR",
      '  subgraph g["受付<br>Subscription Notifications"]',
      "    a[A]",
      "  end",
      '  subgraph h["注文を受け付ける<br>サブシステム"]',
      "    b[B]",
      "  end",
    ].join("\n"),
  );
  // 検証
  for (const [id, inner] of [
    ["g", "a"],
    ["h", "b"],
  ] as const) {
    const group = root.querySelector(`[data-group="${id}"]`) as HTMLElement;
    const title = group.querySelector(".map-group-title") as HTMLElement;
    const bar = group.querySelector(".map-group-bar") as HTMLElement;
    const range = document.createRange();
    range.selectNodeContents(title);
    const text = range.getBoundingClientRect();
    const lines = Math.round(text.height / 18);
    expect(lines).toBeGreaterThanOrEqual(2);
    expect(bar.getBoundingClientRect().height).toBe(
      Math.max(36, 12 + 18 * lines),
    );
    const node = root.querySelector(`[data-node="${inner}"]`) as HTMLElement;
    expect(node.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      text.bottom,
    );
  }
});

/** グループのタイトルの行の高さ・描いたタイトルの行の数・文字の下端 */
const titleOf = ({ root, id }: { root: HTMLElement; id: string }) => {
  const group = root.querySelector(`[data-group="${id}"]`) as HTMLElement;
  const range = document.createRange();
  range.selectNodeContents(
    group.querySelector(".map-group-title") as HTMLElement,
  );
  const text = range.getBoundingClientRect();
  return {
    height: Number.parseFloat(
      getComputedStyle(group).getPropertyValue("--map-group-title-height"),
    ),
    lines: Math.round(text.height / 18),
    bottom: text.bottom,
  };
};

// 改行を持たない長いタイトル（正常系）
test("test_attach_map_flow_when_long_title_measured", async () => {
  // 準備・実行
  const { root } = await setUpMeasured(
    [
      "flowchart LR",
      `  subgraph g["${"長".repeat(40)}"]`,
      "    a[A]",
      "  end",
      '  subgraph h["短い"]',
      "    b[B]",
      "  end",
    ].join("\n"),
  );
  // 検証
  const long = titleOf({ root, id: "g" });
  expect(long.lines).toBeGreaterThanOrEqual(2);
  expect(long.height).toBe(12 + 18 * long.lines);
  expect(
    root.querySelector('[data-node="a"]')?.getBoundingClientRect().top,
  ).toBeGreaterThan(long.bottom);
  const short = titleOf({ root, id: "h" });
  expect(short.height).toBe(36);
});

// 見積もりと描いた行の数が違うタイトルを、上限の回数までに合わせる（正常系）
test("test_attach_map_flow_when_title_estimate_differs", async () => {
  const TITLES = [
    { title: "長".repeat(12), width: 1, lines: 2 },
    { title: "短い枠", width: 40, lines: 1 },
  ];
  for (const { title, width, lines } of TITLES) {
    // 準備: 1 文字の幅を、描く幅と違う値で測る
    const measure = vi
      .spyOn(CanvasRenderingContext2D.prototype, "measureText")
      .mockImplementation((text: string) =>
        unchecked<TextMetrics>({
          width: text === "A" ? 10 : Array.from(text).length * width,
        }),
      );
    await clearLayoutCalls();
    // 実行
    const { root } = await setUpMeasured(
      `flowchart LR\n  subgraph g["${title}"]\n    a[A]\n  end\n`,
    );
    // 検証
    const drawn = titleOf({ root, id: "g" });
    expect(drawn.lines).toBe(lines);
    expect(drawn.height).toBe(Math.max(36, 12 + 18 * lines));
    const { layoutMap } = await loadLayout();
    expect(vi.mocked(layoutMap).mock.calls.length).toBeLessThanOrEqual(4);
    measure.mockRestore();
  }
});

// 変えた高さを、開閉の後にもう一度付けても保つ（正常系）
test("test_attach_map_flow_when_height_restored", async () => {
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
  first.querySelector<HTMLButtonElement>('[data-group-toggle="lib"]')?.click();
  const again = await attachAgain();
  // 検証
  expect(Number.parseFloat(changed)).toBeGreaterThan(initial);
  expect(mapViewportOf(again).style.height).toBe(changed);
  expect(
    again.querySelector('.map-closed-group[data-group="lib"]'),
  ).not.toBeNull();
  // 実行: 新規の記録で付ける
  states.clear();
  const plain = await attachAgain();
  // 検証
  expect(mapViewportOf(plain).clientHeight).toBe(initial);
});

// 案内の間に高さを変えても、案内で中へ入ったグループを保たない（正常系）
test("test_attach_map_flow_when_height_changed_in_walk", async () => {
  // 準備: 「配置」の中へ入る手順へ進む
  addStyles();
  const root = await setUp();
  root.querySelectorAll<HTMLElement>(".map-band-seg")[2]?.click();
  expect(root.querySelector(".map-group-title.is-current")?.textContent).toBe(
    "配置",
  );
  // 実行
  const changed = enlargeMap(root);
  // 検証
  expect(saved().height).toBe(Number.parseFloat(changed));
  expect(saved().entered).toBeUndefined();
});

// 描いているか、閉じたグループの中か、入ったグループの外かを返却する（正常系）
test("test_attach_map_flow_when_located", async () => {
  // 準備
  const mermaid = `flowchart LR
  a
  subgraph g1 [外]
    subgraph g2 [内]
      c
    end
  end
`;
  const root = await setUp({ mermaid });
  const handle = defined(handles.at(-1));
  /** `a`・`c`・`x` の場所 */
  const places = () => ["a", "c", "x"].map((id) => handle.locate?.(id));
  // 実行
  const opened = places();
  for (const id of ["g2", "g1"]) {
    root.querySelector<HTMLElement>(`[data-group-toggle="${id}"]`)?.click();
  }
  const closed = places();
  root.querySelector<HTMLElement>('[data-group-toggle="g1"]')?.click();
  root.querySelector<HTMLElement>('[data-group-toggle="g2"]')?.click();
  root.querySelector<HTMLElement>('[data-group-enter="g1"]')?.click();
  const entered = places();
  // 検証
  const unknown = { kind: "unknown" };
  expect(opened).toEqual([{ kind: "shown" }, { kind: "shown" }, unknown]);
  expect(closed).toEqual([
    { kind: "shown" },
    { kind: "inside", group: "g1" },
    unknown,
  ]);
  expect(entered).toEqual([{ kind: "outside" }, { kind: "shown" }, unknown]);
});

/** 記録を共有して、同じ番号の図を付け直す */
const createReattach = async () => {
  const { attachMapFlow } = await loadFlowView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const kept = new Map<string, Partial<MapState>>();
  let before: { destroy: () => void } | undefined;
  return ({ focus, data }: { focus: string; data: string }) => {
    before?.destroy();
    const root = createRootFromHtml(
      renderDoc({ markdown: mapRange({ mermaid: FLOW, data }) }).html,
    );
    before = runSteps(
      attachMapFlow({
        range: root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement,
        config: resolveConfig({ config: { map: CONFIG } }),
        options: {
          args: parseMapArgs(JSON.stringify({ focus })).args,
          states: kept,
        },
      }),
    );
    handles.push(before);
    const press = (selector: string) =>
      root.querySelector<HTMLButtonElement>(selector)?.click();
    return {
      root,
      leave: () => {
        for (let count = 0; count < 5; count += 1) press('[data-tool="back"]');
      },
      open: (title: string) => press(`button[aria-label="${title}を開く"]`),
      closed: () =>
        [...root.querySelectorAll<HTMLElement>(".map-closed-group")].map(
          (group) => group.dataset["group"],
        ),
      outside: () =>
        root.querySelector<HTMLButtonElement>('[data-tool="back"]')
          ?.disabled === true,
    };
  };
};

/** 閉じて始めるグループを持つ補足 */
const collapsedData = (ids: string[]): string =>
  JSON.stringify({
    version: 1,
    layout: Object.fromEntries(ids.map((id) => [id, { collapsed: true }])),
  });

// 付け直した時に、変わった指定のみを適用する（正常系）
test("test_attach_map_flow_when_spec_changed", async () => {
  // 準備（外へ戻って store を開く）
  const attach = await createReattach();
  const first = attach({ focus: "read", data: collapsedData(["store"]) });
  expect(first.outside()).toBe(false);
  first.leave();
  first.open("データ");
  expect([first.outside(), first.closed()]).toEqual([true, []]);
  // 実行・検証（同じ範囲）
  const same = attach({ focus: "read", data: collapsedData(["store"]) });
  expect([same.outside(), same.closed()]).toEqual([true, []]);
  // 実行・検証（閉じる指定が増えた範囲）
  const folded = attach({
    focus: "read",
    data: collapsedData(["store", "place"]),
  });
  expect([folded.outside(), folded.closed()]).toEqual([true, ["place"]]);
  // 実行・検証（focus が変わった範囲）
  const entered = attach({
    focus: "lib",
    data: collapsedData(["store", "place"]),
  });
  expect(entered.outside()).toBe(false);
  expect(location.search).toBe("?map-1=lib");
});

/** 描いたラベルとノードの矩形が、1px を超えて重なる組 */
const overlappedLabels = (root: HTMLElement): string[] => {
  const nodes = [
    ...root.querySelectorAll<HTMLElement>(".mdmark-diagram-node[data-node]"),
  ];
  return [
    ...root.querySelectorAll<HTMLElement>(".mdmark-diagram-label"),
  ].flatMap((label) => {
    const a = label.getBoundingClientRect();
    return nodes.flatMap((node) => {
      const b = node.getBoundingClientRect();
      const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return width > 1 && height > 1
        ? [
            `${String(label.dataset["wire"])} と ${String(node.dataset["node"])}`,
          ]
        : [];
    });
  });
};

// 動かした後もラベルをノードに重ねない（正常系）
test("test_attach_map_flow_when_label_moved", async () => {
  // 準備
  addStyles();
  const root = await setUp({
    mermaid: [
      "flowchart TB",
      "  a[送信元] -->|検査した補足を渡す| b[送信先]",
      "  c[動かすノード]",
      "",
    ].join("\n"),
  });
  const labelOf = () =>
    root.querySelector<HTMLElement>(".mdmark-diagram-label");
  const nodeOf = (id: string) =>
    root.querySelector<HTMLElement>(
      `[data-node="${id}"] .mdmark-diagram-node-hit`,
    ) as HTMLElement;
  expect(labelOf()).not.toBeNull();
  // 実行（線の途中の横へ、ノードを近づける）
  for (let count = 0; count < 20; count += 1) {
    const label = labelOf()?.getBoundingClientRect();
    const node = nodeOf("c").getBoundingClientRect();
    if (!label) break;
    const key =
      node.top + node.height / 2 < label.top + label.height / 2 - 12
        ? "ArrowDown"
        : "ArrowLeft";
    nodeOf("c").dispatchEvent(
      new KeyboardEvent("keydown", { key, altKey: true, bubbles: true }),
    );
    // 検証
    expect(overlappedLabels(root)).toEqual([]);
  }
  // 実行（線の区間を動かす）
  const segment = root.querySelector<SVGElement>(
    '.map-wire-hit[data-wire="a->b"] .map-wire-hit-segment',
  ) as SVGElement;
  segment.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      altKey: true,
      bubbles: true,
    }),
  );
  // 検証
  expect(overlappedLabels(root)).toEqual([]);
});

/** 要素の内側の、四隅に近い 4 点と中央 */
const innerPoints = (element: Element): Array<[number, number]> => {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  const [l, r, t, b] = [left + 3, right - 3, top + 3, bottom - 3];
  return [
    [l, t],
    [r, t],
    [l, b],
    [r, b],
    [(l + r) / 2, (t + b) / 2],
  ];
};

// 線が通る 1 行のタイトルの行の要素を全て押せるようにする（正常系）
test("test_attach_map_flow_when_wire_crosses_title", async () => {
  // 準備・実行
  const wired = await setUpMeasured(
    [
      "flowchart LR",
      "  start[受付] --> check[検査]",
      "  start --> reject[差し戻し]",
      "  start --> urgent[至急]",
      "  subgraph inner[内側]",
      "    store[(保存)] --> done[完了]",
      "    done --> store",
      "  end",
      "  check --> store",
      "  urgent --> done",
      "  done --> notice[通知先]",
    ].join("\n"),
  );
  const widths = await setUpMeasured(
    [
      "flowchart LR",
      "  subgraph s[短]",
      "    a[A]",
      "  end",
      `  subgraph l[${"長".repeat(9)}]`,
      "    b[B]",
      "  end",
    ].join("\n"),
  );
  // 検証
  for (const { root } of [wired, widths]) {
    for (const group of root.querySelectorAll<HTMLElement>(
      ".map-group:not(.map-closed-group)",
    )) {
      const head = group.querySelector(".map-group-head") as HTMLElement;
      for (const target of head.children) {
        target.scrollIntoView({ block: "center", inline: "center" });
        for (const [x, y] of innerPoints(target)) {
          expect(target.contains(document.elementFromPoint(x, y))).toBe(true);
        }
      }
      const title = head
        .querySelector(".map-group-title")
        ?.getBoundingClientRect();
      expect(title?.width).toBeGreaterThanOrEqual(24);
      expect(title?.height).toBeGreaterThanOrEqual(24);
      expect(
        group.getBoundingClientRect().right -
          head.getBoundingClientRect().right,
      ).toBeGreaterThanOrEqual(24);
    }
  }
  expect(titleOf({ root: widths.root, id: "l" }).lines).toBe(2);
});

// 種類ごとの計測で再配置する（正常系）
test("test_attach_map_flow_when_extension_measures", async () => {
  // 準備
  const { attachMapFlow } = await loadFlowView();
  const { parseMapArgs } = await loadSpec();
  const { resolveConfig } = await loadConfig();
  const { parseFlowchart } = await import("../../../../src/map/flowchart.ts");
  const root = createRootFromHtml(
    renderDoc({ markdown: mapRange({ mermaid: FLOW, data: DATA }) }).html,
  );
  const overrides = vi.fn(() => ({}));
  const measure = vi.fn(() => false).mockReturnValueOnce(true);
  const forget = vi.fn();
  // 実行
  handles.push(
    runSteps(
      attachMapFlow({
        range: root.querySelector<HTMLElement>(".mdmark-map") as HTMLElement,
        config: resolveConfig({ config: { map: CONFIG } }),
        options: {
          args: parseMapArgs("").args,
          states,
          extension: {
            chart: parseFlowchart(FLOW),
            overrides,
            measure,
            forget,
          },
        },
      }),
    ),
  );
  // 検証
  expect(measure).toHaveBeenCalledTimes(2);
  expect(overrides).toHaveBeenCalledTimes(2);
  expect(forget).not.toHaveBeenCalled();
  // 実行: グループを閉じる
  root
    .querySelector<HTMLButtonElement>('button[aria-label="データを閉じる"]')
    ?.click();
  // 検証
  expect(forget).toHaveBeenCalled();
});

// 値の要素を残し、出力しない要素を取り除く（正常系）
test("test_terms_of", async () => {
  // 準備
  const { termsOf } = await loadFlowView();
  const { renderMarkdownValue } = await import(
    "../../../../src/markdown-value/markdown-value.part.ts"
  );
  const value = renderMarkdownValue({
    markdown: '**"値"** の [例](https://example.com/)\\\n次の行',
  });
  const range = document.createElement("div");
  range.dataset["mapTerms"] = JSON.stringify({
    a: value,
    b: "<img src=x onerror=alert(1)>",
    c: 1,
  });
  // 実行
  const terms = termsOf(range);
  // 検証
  const innerOf = (html: string | undefined): string => {
    const host = document.createElement("div");
    host.innerHTML = html ?? "";
    return host.innerHTML;
  };
  expect(innerOf(terms?.["a"])).toBe(innerOf(value));
  expect(terms?.["b"]).toBe("");
  expect(terms).not.toHaveProperty("c");
  expect(termsOf(document.createElement("div"))).toBeUndefined();
});

const ROUND_TRIP = `flowchart LR
  a[画面] -->|送る| b[サーバー]
  b -->|返す| a
`;

// 往復の線を 1 本で描き、指すと両方の向き、案内では手順が指す線の向きに印を流す（正常系）
test("test_attach_map_flow_when_round_trip", async () => {
  // 準備
  const root = await setUpWithData({
    mermaid: ROUND_TRIP,
    data: JSON.stringify({
      version: 1,
      walkthroughs: [
        { title: "返す", text: "返す", nodes: ["a", "b"], edges: ["b->a"] },
        { title: "両方", text: "両方", nodes: ["a", "b"] },
      ],
    }),
  });
  // 検証: 1 本の線
  const wires = root.querySelectorAll("path.mdmark-diagram-wire");
  expect(wires).toHaveLength(1);
  const hit = root.querySelector('.map-wire-hit[data-wire="a->b"]') as Element;
  hit.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
  const packets = root.querySelectorAll('.map-packet[data-wire="a->b"]').length;
  hit.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
  expect(packets).toBeGreaterThan(0);
  root.querySelector<HTMLElement>('[data-band="step"][data-dir="1"]')?.click();
  const directed = root.querySelectorAll(
    '.map-packet[data-wire="a->b"]',
  ).length;
  expect(directed).toBeGreaterThan(0);
  expect(directed * 2).toBe(packets);
});

// 線の区間を動かした後も、往復の線をまとめたまま描く（正常系）
test("test_attach_map_flow_when_round_trip_moved", async () => {
  // 準備
  states.set("1", {
    wireShifts: { "a->b": [{ segment: 0, offset: 6 }] },
  });
  // 実行
  const root = await setUp({ mermaid: ROUND_TRIP });
  // 検証
  expect(root.querySelectorAll("path.mdmark-diagram-wire")).toHaveLength(1);
});

// 補足の ends を指定した往復の線はまとめない（正常系）
test("test_attach_map_flow_when_round_trip_ends", async () => {
  // 準備・実行
  const root = await setUpWithData({
    mermaid: ROUND_TRIP,
    data: JSON.stringify({
      version: 1,
      layout: { "b->a": { ends: { to: { side: "top" } } } },
    }),
  });
  // 検証
  expect(root.querySelectorAll("path.mdmark-diagram-wire")).toHaveLength(2);
});

// 描いて測った文字の範囲に形状を合わせ、線の端を輪郭につなぐ（正常系）
test("test_attach_map_flow_when_shapes", async () => {
  // 準備
  addStyles();
  const { isInsideOutline } = await import(
    "../../../../src/map/node-outline.ts"
  );
  // 実行
  const root = await setUp({
    mermaid: "flowchart LR\n  a[受付] --> b{過去 1 年以内に購入した会員か}\n",
  });
  // 検証
  const node = root.querySelector<HTMLElement>(
    '[data-node="b"]',
  ) as HTMLElement;
  const rect = {
    x: Number.parseFloat(node.style.left),
    y: Number.parseFloat(node.style.top),
    w: Number.parseFloat(node.style.width),
    h: Number.parseFloat(node.style.height),
  };
  const shape = { shape: "diam" as const, w: rect.w, h: rect.h };
  const name = node.querySelector(".mdmark-diagram-node-name") as HTMLElement;
  const range = document.createRange();
  range.selectNodeContents(name);
  const text = range.getBoundingClientRect();
  const box = node.getBoundingClientRect();
  const zoom = box.width / rect.w;
  const middle = (box.left + box.width / 2 - text.left - text.width / 2) / zoom;
  expect(Math.abs(middle)).toBeLessThanOrEqual(1);
  for (const [px, py] of [
    [text.left, text.top],
    [text.right, text.top],
    [text.left, text.bottom],
    [text.right, text.bottom],
  ] as const)
    expect(
      isInsideOutline({
        node: shape,
        point: [(px - box.left) / zoom, (py - box.top) / zoom],
      }),
    ).toBe(true);
  const wire = root.querySelector("path.mdmark-diagram-wire");
  const last = [
    ...(wire?.getAttribute("d") ?? "").matchAll(/([\d.]+)[ ,]([\d.]+)/g),
  ].at(-1);
  expect(Number(last?.[1])).toBeCloseTo(rect.x, 0);
  expect(Number(last?.[2])).toBeCloseTo(rect.y + rect.h / 2, 0);
});

// 往復の線の、後に記載した線の注記の戻るリンクも、まとめた線の帯を指す（正常系）
test("test_attach_map_flow_when_round_trip_annotation", async () => {
  // 準備・実行
  const root = await setUpWithData({
    mermaid: ROUND_TRIP,
    data: JSON.stringify({
      version: 1,
      notes: { "b->a": { annotations: ["cond"] } },
    }),
    after: "\n※[cond]: 失敗した場合を除く。\n",
  });
  // 検証
  const back = root.querySelector(".mdmark-notes .mdmark-fn-back");
  const id = back?.getAttribute("href")?.slice(1) ?? "";
  expect(
    root
      .querySelector(`#${CSS.escape(id)}`)
      ?.closest(".map-wire-hit")
      ?.getAttribute("data-wire"),
  ).toBe("a->b");
});

// 形状の内側に入った始めの折れ点を除いた線の、押せる範囲の区間の番号（正常系）
test("test_attached_wires_when_head_dropped", async () => {
  // 準備: ひし形の右の辺から出て、輪郭の内側で折れる線
  const { attachedWires } = await loadFlowView();
  // 左上が (0, 0)、幅 160・高さ 100 のひし形
  const node = {
    id: "a",
    x: 0,
    y: 0,
    w: 160,
    h: 100,
    lines: ["判定"],
    faded: false,
    ancestors: [],
    outline: {
      shape: "diam" as const,
      marks: { info: false, badge: false },
      nameWidth: 100,
      wireAt: 50,
    },
  };
  const layout = { width: 400, height: 100, nodes: [node], groups: [] };
  const wire = {
    id: "a->b",
    from: "a",
    to: "b",
    label: undefined,
    merged: undefined,
  };
  const points: Array<[number, number]> = [
    [160, 52],
    [140, 52],
    [140, 46],
    [200, 46],
  ];
  // 実行
  const [attached] = attachedWires({
    layout: { ...layout, wires: [] },
    wires: [{ ...wire, points }],
  });
  // 検証: 残った先頭の区間は、動かす処理が参照する線の区間の番号を持つ
  const dropped = points.length - defined(attached).points.length;
  expect(dropped).toBeGreaterThan(0);
  expect(attached?.firstSegment).toBe(dropped);
});

/** 線の縦の区間の帯を、右へ `dx` px ドラッグする */
const dragVertical = ({
  root,
  wire,
  dx,
}: {
  root: HTMLElement;
  wire: string;
  dx: number;
}): { from: number; to: number } => {
  const verticalOf = (): Element =>
    defined(
      [
        ...root.querySelectorAll(
          `.map-wire-hit[data-wire="${wire}"] .map-wire-hit-segment[data-axis="y"]`,
        ),
      ].sort(
        (...[a, b]) =>
          b.getBoundingClientRect().height - a.getBoundingClientRect().height,
      )[0],
    );
  const centerOf = (): { x: number; y: number } => {
    const box = verticalOf().getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const { x, y } = centerOf();
  const base = {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    button: 0,
    pointerType: "mouse",
    clientY: y,
  };
  verticalOf().dispatchEvent(
    new PointerEvent("pointerdown", { ...base, clientX: x }),
  );
  for (const rate of [0.8, 1])
    window.dispatchEvent(
      new PointerEvent("pointermove", { ...base, clientX: x + dx * rate }),
    );
  window.dispatchEvent(
    new PointerEvent("pointerup", { ...base, clientX: x + dx }),
  );
  return { from: x, to: centerOf().x };
};

// 同じ区間を続けて動かしても、前に動かした距離を保つ（正常系）
test("test_attach_map_flow_when_wire_moved_repeatedly", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  addStyles();
  const root = await setUp({
    mermaid: "flowchart LR\n  a[A] --> b[B]\n  a --> c[C]\n",
  });
  // 実行
  const first = dragVertical({ root, wire: "a->c", dx: 8 });
  const second = dragVertical({ root, wire: "a->c", dx: 8 });
  // 検証
  expect(first.to - first.from).toBeCloseTo(8, 0);
  expect(second.from).toBeCloseTo(first.to, 0);
  expect(second.to - second.from).toBeCloseTo(8, 0);
});

// 線を動かし始めたときと離した後に、図の枠へ通知する（正常系）
test("test_attach_map_flow_when_move_notified", async () => {
  // 準備
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => {});
  addStyles();
  const { DIAGRAM_MOVE_EVENT } = await import(
    "../../../../src/diagram/label-overflow.interact.ts"
  );
  const root = await setUp({
    mermaid: "flowchart LR\n  a[A] --> b[B]\n  a --> c[C]\n",
  });
  const phases: unknown[] = [];
  root.addEventListener(
    DIAGRAM_MOVE_EVENT,
    (event) => {
      if (event instanceof CustomEvent) phases.push(event.detail);
    },
    { capture: true },
  );
  // 実行: ドラッグと、Alt + 矢印キー
  dragVertical({ root, wire: "a->c", dx: 8 });
  const dragged = phases.splice(0);
  root
    .querySelector<HTMLElement>('[data-node="b"] .mdmark-diagram-node-hit')
    ?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        altKey: true,
        bubbles: true,
      }),
    );
  // 検証
  expect(dragged).toEqual([{ phase: "start" }, { phase: "end" }]);
  expect(phases).toEqual([{ phase: "start" }, { phase: "end" }]);
});
